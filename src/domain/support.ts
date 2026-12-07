import { and, asc, desc, eq, lt } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { fail } from "@/lib/errors";
import { audit, notify, notifyAdmins, type User } from "./common";
import { getProject, requireCap } from "./guards";

/* Support tickets. A case is raised in the app by an owner, contractor or inspector, or logged by an admin
   from another channel (email, phone call, WhatsApp, walk-in, social media). Every admin role works the queue.
   Each priority has a first-reply and a resolution target. Requesters never see internal notes.
   A resolved ticket closes by itself after REOPEN_DAYS unless the requester replies, which reopens it. */

export const CHANNELS = { platform: "SiteProof app", email: "Email", phone: "Phone call", whatsapp: "WhatsApp", walkin: "Walk-in or site visit", social: "Social media" } as const;
export const CATEGORIES = {
  payments: "Payments and escrow", inspections: "Inspections and reports", disputes: "Disputes", account: "Account and sign-in",
  project: "Project setup and plans", technical: "Technical problem", complaint: "Complaint", other: "Other",
} as const;
/** [label, first reply within hours, resolve within hours] */
export const PRIORITIES = { urgent: ["Urgent", 1, 8], high: ["High", 4, 24], normal: ["Normal", 8, 72], low: ["Low", 24, 120] } as const;
export const STATUSES = { open: "Open", progress: "In progress", waiting: "Waiting on requester", resolved: "Resolved", closed: "Closed" } as const;
export const REQUESTER_KINDS = { owner: "Owner", contractor: "Contractor", inspector: "Inspector", external: "Not on SiteProof" } as const;
export const REOPEN_DAYS = 7;

export type Channel = keyof typeof CHANNELS;
export type Category = keyof typeof CATEGORIES;
export type Priority = keyof typeof PRIORITIES;
export type Status = keyof typeof STATUSES;
export type Ticket = typeof schema.tickets.$inferSelect;
export type TicketMessage = typeof schema.ticketMessages.$inferSelect;

export const ticketNo = (t: { seq: number }) => `TKT-${String(t.seq).padStart(4, "0")}`;
export const isOpen = (t: { status: string }) => t.status !== "resolved" && t.status !== "closed";
export function targets(t: Pick<Ticket, "createdAt" | "priority">) {
  const [, r, d] = PRIORITIES[t.priority];
  return { respond: new Date(t.createdAt.getTime() + r * 3_600_000), resolve: new Date(t.createdAt.getTime() + d * 3_600_000) };
}
export function late(t: Ticket, now = new Date()) {
  const g = targets(t);
  return { respond: !t.firstResponseAt && isOpen(t) && now > g.respond, resolve: isOpen(t) && now > g.resolve };
}

const clean = (s: string) => s.trim();
const SYS = "SiteProof";
const label = (u: User) => u.name;
const reqName = (t: Ticket) => t.requesterName + (t.requesterKind === "external" ? "" : ` (${t.requesterKind})`);

function check(subject: string, category: string, priority: string, body: string) {
  if (clean(subject).length < 4) fail("Add a short subject");
  if (!(category in CATEGORIES)) fail("Choose what it is about");
  if (!(priority in PRIORITIES)) fail("Choose a priority");
  if (clean(body).length < 10) fail("Describe the problem in a sentence or two");
}

async function lockTicket(tx: Tx, id: string) {
  const [t] = await tx.select().from(schema.tickets).where(eq(schema.tickets.id, id)).for("update");
  if (!t) fail("Ticket not found");
  return t!;
}
async function msg(tx: Tx, t: Ticket, m: { author?: User | null; label?: string; kind: "public" | "internal" | "system"; body: string; fromRequester?: boolean; via?: string | null }) {
  await tx.insert(schema.ticketMessages).values({
    ticketId: t.id, authorId: m.author?.id ?? null, authorLabel: m.label ?? (m.author ? label(m.author) : SYS), kind: m.kind, body: m.body,
    fromRequester: !!m.fromRequester, via: m.via ?? null,
  });
  await tx.update(schema.tickets).set({ updatedAt: new Date() }).where(eq(schema.tickets.id, t.id));
}
async function tellRequester(tx: Tx, t: Ticket, text: string) {
  if (t.requesterKind === "external" || !t.requesterId) return;
  await notify(tx, t.requesterId, text, t.requesterKind === "inspector" ? ["Push", "Email"] : ["WhatsApp", "Email"]);
}
async function tellSupport(tx: Tx, t: Ticket, text: string) {
  if (t.assigneeId) {
    const [a] = await tx.select().from(schema.users).where(eq(schema.users.id, t.assigneeId));
    if (a && a.status === "active") return notify(tx, a.id, text, ["Email"]);
  }
  await notifyAdmins(tx, "any", text);
}
const viaFor = (t: Ticket) => (t.requesterKind === "external" ? `${CHANNELS[t.channel].toLowerCase()} to ${t.requesterContact ?? "the requester"}` : null);

/* ---------- Requesters: owners, contractors and inspectors ---------- */
type Requester = User & { kind: "owner" | "contractor" | "inspector" };
function requester(u: User | null): Requester {
  if (!u || !["owner", "contractor", "inspector"].includes(u.kind)) fail("Sign in to contact support");
  if (u!.status === "disabled") fail("This account is disabled");
  return u as Requester;
}
async function ownProject(u: Requester, projectId?: string | null) {
  if (!projectId) return null;
  const p = await getProject(db, projectId);
  const mine = u.kind === "owner" ? p.ownerId === u.id : u.kind === "contractor" ? p.contractorId === u.id
    : (await db.select().from(schema.inspections).where(and(eq(schema.inspections.projectId, p.id), eq(schema.inspections.inspectorId, u.id)))).length > 0;
  if (!mine) fail("Project not found");
  return p;
}

export async function raiseTicket(actor: User | null, input: { subject: string; category: string; priority?: string; projectId?: string | null; body: string }) {
  const u = requester(actor);
  const priority = input.priority || "normal";
  check(input.subject, input.category, priority, input.body);
  const p = await ownProject(u, input.projectId);
  return db.transaction(async (tx) => {
    const [t] = await tx.insert(schema.tickets).values({
      channel: "platform", category: input.category, priority: priority as Priority, requesterKind: u.kind, requesterId: u.id, requesterName: u.name,
      requesterContact: u.phone ?? u.email, projectId: p?.id ?? null, subject: clean(input.subject),
    }).returning();
    await msg(tx, t, { author: u, kind: "public", body: clean(input.body), fromRequester: true });
    const no = ticketNo(t), [pl, h] = PRIORITIES[t.priority];
    await audit(tx, u, "Support ticket raised", `${no} · ${CATEGORIES[input.category as Category]} · ${pl} · ${t.subject}`, p?.id);
    await notifyAdmins(tx, "any", `New support ticket ${no} from ${reqName(t)}: ${t.subject} (${pl}). Reply within ${h} h.`);
    await tellRequester(tx, t, `We got your support ticket ${no}: ${t.subject}. We'll reply within ${h} hours.`);
    return t;
  });
}

export async function requesterReply(actor: User | null, ticketId: string, body: string) {
  const u = requester(actor);
  if (clean(body).length < 2) fail("Write your reply first");
  return db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.requesterId !== u.id) fail("Ticket not found");
    if (t.status === "closed") fail("This ticket is closed. Raise a new ticket if you need more help.");
    const reopen = t.status === "resolved";
    await msg(tx, t, { author: u, kind: "public", body: clean(body), fromRequester: true });
    if (reopen || t.status === "waiting") {
      await tx.update(schema.tickets).set({ status: "progress", resolvedAt: null }).where(eq(schema.tickets.id, t.id));
      if (reopen) await msg(tx, t, { label: u.name, kind: "system", body: "Reopened by the requester." });
    }
    await audit(tx, u, reopen ? "Support ticket reopened" : "Support reply from requester", ticketNo(t), t.projectId);
    await tellSupport(tx, t, `${u.name} replied on ${ticketNo(t)} (${t.subject})${reopen ? " and reopened it" : ""}: ${clean(body)}`);
    return reopen;
  });
}

export async function requesterClose(actor: User | null, ticketId: string) {
  const u = requester(actor);
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.requesterId !== u.id) fail("Ticket not found");
    if (t.status !== "resolved") fail("You can close a ticket once SiteProof has resolved it");
    await tx.update(schema.tickets).set({ status: "closed", closedAt: new Date() }).where(eq(schema.tickets.id, t.id));
    await msg(tx, t, { label: u.name, kind: "system", body: "Closed by the requester." });
    await audit(tx, u, "Support ticket closed", ticketNo(t), t.projectId);
  });
}

/* ---------- Admins ---------- */
export async function logTicket(actor: User | null, input: {
  channel: string; requesterKind: string; requesterId?: string | null; name?: string; contact?: string; projectId?: string | null;
  category: string; priority: string; subject: string; body: string; assignToMe?: boolean;
}) {
  const a = requireCap(actor, "support");
  if (!(input.channel in CHANNELS) || input.channel === "platform") fail("Choose the channel it came from");
  check(input.subject, input.category, input.priority, input.body);
  let req: { kind: string; id: string | null; name: string; contact: string | null };
  if (input.requesterKind === "external") {
    if (clean(input.name ?? "").length < 2) fail("Add the requester's name");
    if (clean(input.contact ?? "").length < 5) fail("Add a phone number or email to reply to");
    req = { kind: "external", id: null, name: clean(input.name!), contact: clean(input.contact!) };
  } else {
    if (!["owner", "contractor", "inspector"].includes(input.requesterKind)) fail("Choose who raised it");
    const [u] = input.requesterId ? await db.select().from(schema.users).where(and(eq(schema.users.id, input.requesterId), eq(schema.users.kind, input.requesterKind as "owner"))) : [];
    if (!u) fail("Choose who raised it");
    req = { kind: u!.kind, id: u!.id, name: u!.name, contact: u!.phone ?? u!.email };
  }
  const p = input.projectId ? await getProject(db, input.projectId) : null;
  return db.transaction(async (tx) => {
    const [t] = await tx.insert(schema.tickets).values({
      channel: input.channel as Channel, category: input.category, priority: input.priority as Priority, requesterKind: req.kind, requesterId: req.id,
      requesterName: req.name, requesterContact: req.contact, projectId: p?.id ?? null, subject: clean(input.subject), loggedBy: a.id,
      assigneeId: input.assignToMe ? a.id : null, status: input.assignToMe ? "progress" : "open",
    }).returning();
    const how = CHANNELS[t.channel].toLowerCase();
    await msg(tx, t, { kind: "system", body: `Logged by ${a.name} from ${how} on behalf of ${reqName(t)}.` });
    await msg(tx, t, { label: req.name, kind: "public", body: clean(input.body), fromRequester: true });
    if (input.assignToMe) await msg(tx, t, { kind: "system", body: `Assigned to ${a.name}.` });
    const no = ticketNo(t);
    await audit(tx, a, "Support case logged", `${no} · ${CHANNELS[t.channel]} · ${reqName(t)} · ${t.subject}`, p?.id);
    await tellRequester(tx, t, `SiteProof logged your ${how} about "${t.subject}" as ticket ${no}. You can follow it in the app under Support.`);
    if (!input.assignToMe) await notifyAdmins(tx, "any", `Support case ${no} logged from ${how} by ${a.name}: ${t.subject}. Nobody is assigned yet.`);
    return t;
  });
}

export async function updateTicket(actor: User | null, ticketId: string, change: { assigneeId?: string | null; priority?: string; category?: string; status?: string }) {
  const a = requireCap(actor, "support");
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    const set: Partial<Ticket> = {}, notes: string[] = [];
    if (change.assigneeId !== undefined && (change.assigneeId || null) !== t.assigneeId) {
      let who = "nobody";
      if (change.assigneeId) {
        const [x] = await tx.select().from(schema.users).where(and(eq(schema.users.id, change.assigneeId), eq(schema.users.kind, "admin")));
        if (!x || x.status !== "active") fail("Choose an active admin");
        who = x!.name;
        if (x!.id !== a.id) await notify(tx, x!.id, `${a.name} assigned support ticket ${ticketNo(t)} to you: ${t.subject} (${PRIORITIES[t.priority][0]}).`, ["Email"]);
        if (t.status === "open") set.status = "progress";
      }
      set.assigneeId = change.assigneeId || null;
      notes.push(change.assigneeId ? `Assigned to ${who}.` : "Unassigned.");
    }
    if (change.priority && change.priority !== t.priority) {
      if (!(change.priority in PRIORITIES)) fail("Choose a priority");
      notes.push(`Priority changed from ${PRIORITIES[t.priority][0]} to ${PRIORITIES[change.priority as Priority][0]}.`);
      set.priority = change.priority as Priority;
    }
    if (change.category && change.category !== t.category) {
      if (!(change.category in CATEGORIES)) fail("Choose a topic");
      notes.push(`Topic changed from ${CATEGORIES[t.category as Category] ?? t.category} to ${CATEGORIES[change.category as Category]}.`);
      set.category = change.category;
    }
    if (change.status && change.status !== t.status && change.status !== set.status) {
      if (!["open", "progress", "waiting"].includes(change.status)) fail("Use Resolve or Close for those");
      if (!isOpen(t)) fail("Reopen the ticket first");
      notes.push(`Status changed from ${STATUSES[t.status]} to ${STATUSES[change.status as Status]}.`);
      set.status = change.status as Status;
    }
    if (!notes.length) fail("Nothing changed");
    await tx.update(schema.tickets).set(set).where(eq(schema.tickets.id, t.id));
    for (const n of notes) await msg(tx, t, { author: a, kind: "system", body: n });
    await audit(tx, a, "Support ticket updated", `${ticketNo(t)} · ${notes.join(" ")}`, t.projectId);
  });
}

/** Reply to the requester (or add an internal note). "wait" marks the ticket as waiting on the requester. */
export async function adminReply(actor: User | null, ticketId: string, body: string, opts: { internal?: boolean; wait?: boolean } = {}) {
  const a = requireCap(actor, "support");
  if (clean(body).length < 2) fail("Write the reply first");
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.status === "closed") fail("Reopen the ticket first");
    if (opts.internal) {
      await msg(tx, t, { author: a, kind: "internal", body: clean(body) });
      await audit(tx, a, "Support note added", ticketNo(t), t.projectId);
      return;
    }
    await msg(tx, t, { author: a, kind: "public", body: clean(body), via: viaFor(t) });
    await tx.update(schema.tickets).set({
      status: opts.wait ? "waiting" : "progress", resolvedAt: null, firstResponseAt: t.firstResponseAt ?? new Date(), assigneeId: t.assigneeId ?? a.id,
    }).where(eq(schema.tickets.id, t.id));
    await audit(tx, a, "Support reply sent", `${ticketNo(t)}${opts.wait ? " · waiting on requester" : ""}`, t.projectId);
    await tellRequester(tx, t, `SiteProof support replied on ${ticketNo(t)} (${t.subject}): ${clean(body)}`);
  });
}

/** Resolve with a resolution message that goes to the requester. They can reply within REOPEN_DAYS to reopen it. */
export async function resolveTicket(actor: User | null, ticketId: string, resolution: string) {
  const a = requireCap(actor, "support");
  if (clean(resolution).length < 10) fail("Write the resolution for the requester first");
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (!isOpen(t)) fail("This ticket is already resolved or closed");
    await msg(tx, t, { author: a, kind: "public", body: clean(resolution), via: viaFor(t) });
    await msg(tx, t, { author: a, kind: "system", body: "Resolved." });
    await tx.update(schema.tickets).set({ status: "resolved", resolvedAt: new Date(), firstResponseAt: t.firstResponseAt ?? new Date(), assigneeId: t.assigneeId ?? a.id })
      .where(eq(schema.tickets.id, t.id));
    await audit(tx, a, "Support ticket resolved", `${ticketNo(t)} · ${clean(resolution)}`, t.projectId);
    await tellRequester(tx, t, `SiteProof resolved your ticket ${ticketNo(t)} (${t.subject}): ${clean(resolution)} Not fixed? Reply in the app within ${REOPEN_DAYS} days to reopen it.`);
  });
}

export async function closeTicket(actor: User | null, ticketId: string) {
  const a = requireCap(actor, "support");
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.status === "closed") fail("This ticket is already closed");
    await tx.update(schema.tickets).set({ status: "closed", closedAt: new Date() }).where(eq(schema.tickets.id, t.id));
    await msg(tx, t, { author: a, kind: "system", body: "Closed." });
    await audit(tx, a, "Support ticket closed", ticketNo(t), t.projectId);
  });
}

export async function reopenTicket(actor: User | null, ticketId: string) {
  const a = requireCap(actor, "support");
  await db.transaction(async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (isOpen(t)) fail("This ticket is already open");
    await tx.update(schema.tickets).set({ status: "progress", resolvedAt: null, closedAt: null }).where(eq(schema.tickets.id, t.id));
    await msg(tx, t, { author: a, kind: "system", body: "Reopened." });
    await audit(tx, a, "Support ticket reopened", ticketNo(t), t.projectId);
  });
}

/** Close tickets resolved more than REOPEN_DAYS ago. Safe to run often; called when the queue is read and by the daily scan. */
export async function closeStale(now = new Date()) {
  const cut = new Date(now.getTime() - REOPEN_DAYS * 86_400_000);
  return db.transaction(async (tx) => {
    const ts = await tx.select().from(schema.tickets).where(and(eq(schema.tickets.status, "resolved"), lt(schema.tickets.resolvedAt, cut)));
    for (const t of ts) {
      await tx.update(schema.tickets).set({ status: "closed", closedAt: now }).where(eq(schema.tickets.id, t.id));
      await msg(tx, t, { kind: "system", body: `Closed automatically ${REOPEN_DAYS} days after it was resolved.` });
    }
    return ts.length;
  });
}

/* ---------- Reads ---------- */
export async function myTickets(u: User) {
  await closeStale();
  return db.select().from(schema.tickets).where(eq(schema.tickets.requesterId, u.id)).orderBy(desc(schema.tickets.createdAt));
}
export async function allTickets() {
  await closeStale();
  return db.select().from(schema.tickets).orderBy(asc(schema.tickets.createdAt));
}
/** A ticket and its messages. Requesters only get their own ticket, without internal notes. */
export async function ticketFor(u: User, id: string) {
  const [t] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, id));
  if (!t) return null;
  const admin = u.kind === "admin";
  if (!admin && t.requesterId !== u.id) return null;
  const ms = await db.select().from(schema.ticketMessages).where(eq(schema.ticketMessages.ticketId, t.id)).orderBy(asc(schema.ticketMessages.seq));
  return { t, messages: admin ? ms : ms.filter((m) => m.kind !== "internal") };
}
