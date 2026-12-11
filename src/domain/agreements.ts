/* Project agreements and the external document archive.
   - issueAgreement(): version 1 when all three parties have accepted, a new version whenever the agreed terms change.
     Each version is emailed as a PDF to the owner and the contractor (not to SiteProof: its copy is in the app and the archive).
   - agreementFile(): the PDF for anyone allowed to download it (the project's owner and contractor, and every admin).
   - Archive (Google Drive): the Super admin connects it and chooses what is copied; files are copied once each. */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, like, notLike, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { agreementPdf, type Terms } from "@/lib/agreementPdf";
import { fail } from "@/lib/errors";
import { fd, ngn } from "@/lib/format";
import { archiveMode, services, uploadBytes } from "@/lib/services";
import { DriveError } from "@/lib/services/gdrive";
import { N } from "@/lib/notices/catalog";
import { inAppText } from "@/lib/notices/render";
import { deliverNotice, whatsappTo } from "@/lib/notices/send";
import { audit, label, type Executor, type Project, type User } from "./common";
import { getProject, requireCap } from "./guards";
import { F, reveal } from "@/lib/crypto";

export type Agreement = typeof schema.agreements.$inferSelect;
export type StorageSettings = typeof schema.storageSettings.$inferSelect;

export const agreementRef = (code: string) => "SP-AGR-" + code.replace(/^SP-/, "");
export const agreementName = (code: string, version?: number) => `${agreementRef(code)}-${version ? "v" + version : "DRAFT"}.pdf`;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/* The advance payment model adds projects.payment_model and stages.advance_pct (migration 0012). Read them when present. */
let advCols: Promise<boolean> | null = null;
const hasAdvance = (x: Executor) => (advCols ??= x.execute(sql`select count(*)::int as n from information_schema.columns
  where (table_name = 'stages' and column_name = 'advance_pct') or (table_name = 'projects' and column_name = 'payment_model')`)
  .then((r) => Number((r.rows[0] as { n: number }).n) === 2).catch(() => false));

/** The terms as they stand now. */
export async function currentTerms(x: Executor, p: Project): Promise<Terms> {
  const [ss, o, c, sp] = await Promise.all([
    x.select().from(schema.stages).where(eq(schema.stages.projectId, p.id)).orderBy(asc(schema.stages.idx)),
    x.select().from(schema.users).where(eq(schema.users.id, p.ownerId)).then((r) => r[0]),
    p.contractorId ? x.select().from(schema.users).where(eq(schema.users.id, p.contractorId)).then((r) => r[0]) : null,
    p.acceptedBy ? x.select().from(schema.users).where(eq(schema.users.id, p.acceptedBy)).then((r) => r[0]) : null,
  ]);
  let model: Terms["model"] = "escrow"; const adv = new Map<string, number>();
  if (await hasAdvance(x)) {
    const pm = await x.execute(sql`select payment_model from projects where id = ${p.id}`);
    model = (pm.rows[0] as { payment_model?: string })?.payment_model === "advance" ? "advance" : "escrow";
    const ar = await x.execute(sql`select id, advance_pct from stages where project_id = ${p.id}`);
    for (const r of ar.rows as { id: string; advance_pct: number | null }[]) adv.set(r.id, Number(r.advance_pct ?? 0));
  }
  const dated = p.scheduleStatus === "approved";
  return {
    model, code: p.code, ref: agreementRef(p.code), name: p.name, address: p.address, pin: p.lat != null && p.lng != null ? [p.lat, p.lng] : null,
    plan: p.plan, escrow: p.escrow, extraMilestones: p.extraMilestones, setupKobo: p.setupKobo ?? undefined, perInspectionKobo: p.perInspectionKobo ?? undefined, geoRadiusM: p.geoRadiusM,
    start: dated ? p.startDate : null, end: dated ? p.endDate : null,
    owner: { name: o?.name ?? "", email: o?.email ?? "", phone: o?.phone ?? "", country: o?.country ?? "", idv: `NIN ${o?.ninVerified ? "verified" : "pending"}, BVN ${o?.bvnVerified ? "verified" : "pending"}` },
    contractor: {
      name: c?.name ?? p.contractorInviteName ?? "", company: c?.company ?? "", email: c?.email ?? p.contractorInviteEmail ?? "", phone: c?.phone ?? p.contractorInvitePhone ?? "",
      bank: c?.payoutBank && c.payoutAccount ? `${c.payoutBank} account ending ${(reveal(c.payoutAccount, F.payoutAccount) ?? "").slice(-4)}${c.payoutAccountName ? ` (${c.payoutAccountName})` : ""}` : "Added when the contractor joins",
      idv: c?.ninVerified ? "NIN verified" : "Pending",
    },
    stages: ss.map((s) => ({ n: s.idx + 1, name: s.name, means: s.completeMeans, amount: s.amount, adv: model === "advance" ? adv.get(s.id) ?? 0 : 0, start: dated ? s.plannedStart : null, end: dated ? s.plannedEnd : null })),
    sign: { owner: iso(p.ownerSignedAt ?? p.createdAt), contractor: iso(p.contractorSignedAt),
      sp: p.acceptedAt ? { by: sp ? label(sp) : "SiteProof (automatic on the owner's acceptance)", at: p.acceptedAt.toISOString() } : null },
  };
}
const termsKey = (t: Terms) => JSON.stringify([t.model, t.plan, t.escrow, t.start, t.end, t.stages.map((s) => [s.name, s.means, s.amount, s.adv, s.start, s.end])]);
function whyChanged(a: Terms, b: Terms) {
  const core = (t: Terms) => JSON.stringify(t.stages.map((s) => [s.name, s.means, s.amount, s.adv]));
  if (core(a) === core(b)) return a.start || a.stages.some((s) => s.start) ? "Project dates changed" : "Project dates agreed";
  return "Stages, prices or advances changed";
}
/** All three parties have accepted: SiteProof accepted the project and the contractor signed. */
export const isAgreed = (p: Project) => !!p.acceptedAt && !!p.contractorSignedAt && (p.status === "active" || p.status === "complete");

export const agreementsOf = (projectId: string) =>
  db.select().from(schema.agreements).where(eq(schema.agreements.projectId, projectId)).orderBy(desc(schema.agreements.version));

export const pdfOf = (a: Agreement) => agreementPdf(a.terms as Terms, { draft: false, version: a.version, issuedAt: a.createdAt, reason: a.reason, hash: a.hash, emailedTo: a.emailedTo });

/** Issue version 1, or a new version if the agreed terms changed. Safe to call any time; does nothing otherwise.
 *  Call it after the transaction that changed the project (contractor joined, dates approved, stages accepted). */
export async function issueAgreement(projectId: string, reason?: string): Promise<Agreement | null> {
  const made = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from projects where id = ${projectId} for update`);
    const p = await getProject(tx, projectId);
    if (!isAgreed(p)) return null;
    const t = await currentTerms(tx, p), key = termsKey(t);
    const [last] = await tx.select().from(schema.agreements).where(eq(schema.agreements.projectId, p.id)).orderBy(desc(schema.agreements.version)).limit(1);
    if (last && last.termsKey === key) return null;
    const version = (last?.version ?? 0) + 1;
    const why = reason ?? (last ? whyChanged(last.terms as Terms, t) : "Accepted by all three parties");
    const to = [{ id: p.ownerId, name: t.owner.name, email: t.owner.email, phone: t.owner.phone, role: "Owner" }, { id: p.contractorId!, name: t.contractor.company || t.contractor.name, email: t.contractor.email, phone: t.contractor.phone, role: "Contractor" }].filter((r) => r.email);
    const [a] = await tx.insert(schema.agreements).values({
      projectId: p.id, version, reason: why, terms: t, termsKey: key,
      hash: createHash("sha256").update(JSON.stringify(t) + "#" + version).digest("hex"),
      emailedTo: to.map((r) => `${r.name} (${r.role}, ${r.email})`),
    }).returning();
    const note = (r: (typeof to)[number]) => N.agreementIssued({ p, version, why, role: r.role === "Owner" ? "owner" : "contractor" });
    for (const r of to) await tx.insert(schema.notifications).values({ userId: r.id, ...inAppText(note(r)), channels: whatsappTo(r.phone) ? ["Email", "WhatsApp"] : ["Email"] });
    await audit(tx, null, version === 1 ? "Project agreement issued" : "Project agreement updated", `${agreementRef(p.code)} v${version} · ${why} · PDF emailed to the owner and contractor`, p.id);
    return { a, to, note, p };
  });
  if (!made) return null;
  const pdf = pdfOf(made.a), name = agreementName(made.p.code, made.a.version);
  for (const r of made.to)
    await deliverNotice(r, made.note(r), [{ filename: name, mime: "application/pdf", content: pdf }]);
  await autoArchive(made.p.id);
  return made.a;
}

const canSee = (u: User | null, p: Project) => !!u && u.status !== "disabled" && (u.kind === "admin" || (u.kind === "owner" && p.ownerId === u.id) || (u.kind === "contractor" && p.contractorId === u.id));

/** The PDF of a version (or a watermarked draft of the current terms when none is issued yet). Every download is logged. */
export async function agreementFile(u: User | null, projectId: string, version?: number) {
  const p = await getProject(db, projectId);
  if (!canSee(u, p)) fail("Project not found");
  let body: Buffer, name: string;
  if (version) {
    const [a] = await db.select().from(schema.agreements).where(and(eq(schema.agreements.projectId, p.id), eq(schema.agreements.version, version)));
    if (!a) fail("That version doesn't exist");
    body = pdfOf(a!); name = agreementName(p.code, version);
  } else {
    const [a] = await agreementsOf(p.id).limit(1);
    if (a) { body = pdfOf(a); name = agreementName(p.code, a.version); }
    else { body = agreementPdf(await currentTerms(db, p), { draft: true, issuedAt: new Date() }); name = agreementName(p.code); }
  }
  await audit(db, u, name.includes("DRAFT") ? "Draft agreement downloaded" : "Agreement downloaded", name, p.id);
  return { body, name };
}

/** Owner or contractor: email the latest version to themselves again. */
export async function emailAgreementCopy(u: User | null, projectId: string) {
  const p = await getProject(db, projectId);
  if (!u || (u.kind !== "owner" && u.kind !== "contractor") || !canSee(u, p)) fail("Project not found");
  const [a] = await agreementsOf(p.id).limit(1);
  if (!a) fail("The agreement isn't final yet. Download the draft instead.");
  await deliverNotice(u!, N.agreementCopy({ p, version: a!.version, role: u!.kind === "owner" ? "owner" : "contractor" }), [{ filename: agreementName(p.code, a!.version), mime: "application/pdf", content: pdfOf(a!) }]);
  await audit(db, u, "Agreement copy emailed", `${agreementName(p.code, a!.version)} to ${u!.email}`, p.id);
  return u!.email;
}

/* ---------- External archive (Super admin) ---------- */
export const ARCHIVE_FOLDERS: [string, string, string][] = [
  ["agreements", "Agreements", "Every version of the project agreement, as PDF"],
  ["reports", "Inspection reports", "Each published report"],
  ["photos", "Photos and videos", "GPS and time stamped site media from inspections"],
  ["payments", "Payments and fees", "Fee receipts and escrow references"],
];
export async function storageSettings(): Promise<StorageSettings> {
  const [s] = await db.select().from(schema.storageSettings).where(eq(schema.storageSettings.id, "main"));
  return s ?? (await db.insert(schema.storageSettings).values({ id: "main" }).onConflictDoNothing().returning())[0]
    ?? (await db.select().from(schema.storageSettings).where(eq(schema.storageSettings.id, "main")))[0];
}
export const archiveBase = (s: StorageSettings) => [s.space === "shared" ? s.spaceName : "My Drive", s.root];
export const projectFolder = (s: StorageSettings, p: Pick<Project, "code" | "name">) => (s.pattern === "code" ? p.code : `${p.code} ${p.name}`).replace(/[\\/:*?"<>|]/g, "-");

type Item = { key: string; folder: string; name: string; mime: string; upload?: string; load: () => Promise<Buffer | null> };
/** Everything that belongs in a project's archive folder. */
export async function archiveItems(p: Project): Promise<Item[]> {
  const items: Item[] = [];
  for (const a of await agreementsOf(p.id)) items.push({ key: `${p.id}/agreement/${a.version}`, folder: "agreements", name: agreementName(p.code, a.version), mime: "application/pdf", load: async () => pdfOf(a) });
  const [ss, ins] = await Promise.all([
    db.select().from(schema.stages).where(eq(schema.stages.projectId, p.id)),
    db.select().from(schema.inspections).where(and(eq(schema.inspections.projectId, p.id), eq(schema.inspections.status, "published"))),
  ]);
  const stageName = (id: string) => { const s = ss.find((x) => x.id === id); return s ? `Stage ${s.idx + 1} ${s.name}` : "Stage"; };
  const media = ins.length ? await db.select().from(schema.inspectionMedia).where(inArray(schema.inspectionMedia.inspectionId, ins.map((i) => i.id))) : [];
  for (const i of ins) {
    const kind = i.kind === "spot" ? "spot-check" : i.kind === "reinspect" ? "re-inspection" : "inspection";
    items.push({ key: `${p.id}/report/${i.id}`, folder: "reports", name: `${stageName(i.stageId)} - ${kind} report.txt`, mime: "text/plain",
      load: async () => Buffer.from([`${p.code} ${p.name}`, `${stageName(i.stageId)} - ${kind} report`, `Verdict: ${i.verdict ?? "-"}`, `Submitted: ${i.submittedAt?.toISOString() ?? "-"}`,
        `Published: ${i.publishedAt?.toISOString() ?? "-"}`, `Location: ${i.lat ?? "-"}, ${i.lng ?? "-"}`, "", i.notes ?? ""].join("\n")) });
    media.filter((m) => m.inspectionId === i.id).forEach((m, j) => items.push({ key: `${p.id}/media/${m.id}`, folder: "photos",
      name: `${stageName(i.stageId)} - ${m.kind} ${j + 1}.${m.fileKey.split(".").pop()}`, mime: m.kind === "video" ? "video/mp4" : "image/jpeg", upload: m.fileKey, load: () => readFile(m.fileKey) }));
  }
  const fees = await db.select().from(schema.fees).where(eq(schema.fees.projectId, p.id));
  for (const f of fees) items.push({ key: `${p.id}/fee/${f.id}`, folder: "payments", name: `${f.label}${f.ref ? " - " + f.ref : ""}.txt`, mime: "text/plain",
    load: async () => Buffer.from(`${p.code} ${p.name}\n${f.label}\n${ngn(f.amount)} ${f.currency}\nRef: ${f.ref ?? "-"}\nCharged: ${fd(f.createdAt.toISOString().slice(0, 10))}\n`) });
  const pays = await db.select().from(schema.payments).where(and(eq(schema.payments.projectId, p.id), eq(schema.payments.status, "confirmed")));
  for (const y of pays) items.push({ key: `${p.id}/payment/${y.id}`, folder: "payments", name: `${y.kind === "fund" ? "Escrow funding" : y.kind === "release" ? "Stage release" : y.kind === "payout" ? "Inspector payout" : "Payment"}${y.stageId ? " - " + stageName(y.stageId) : ""} - ${y.externalRef ?? y.id.slice(0, 8)}.txt`, mime: "text/plain",
    load: async () => Buffer.from(`${p.code} ${p.name}\n${y.kind} ${ngn(y.amount)}\nEscrow ref: ${y.externalRef ?? "-"}\nConfirmed: ${y.confirmedAt?.toISOString() ?? "-"}\n`) });
  return items;
}
async function readFile(key: string): Promise<Buffer | null> {
  const [row] = await db.select().from(schema.uploads).where(eq(schema.uploads.key, key));
  if (row) return uploadBytes(row);
  try { const fs = await import("node:fs/promises"), path = await import("node:path"); return await fs.readFile(path.join(process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"), key)); } catch { return null; }
}

/** Copy every file not yet in the archive. Returns how many were copied. */
export async function syncArchive(projectId?: string): Promise<number> {
  const s = await storageSettings();
  if (s.provider !== "gdrive") return 0;
  const ps = projectId ? [await getProject(db, projectId)] : await db.select().from(schema.projects);
  // Copies recorded while Drive was simulated were never really uploaded: send them for real once the key is set.
  if (archiveMode().live) await db.delete(schema.archiveFiles).where(like(schema.archiveFiles.externalRef, "GD-F-%"));
  const done = new Set((await db.select({ k: schema.archiveFiles.itemKey }).from(schema.archiveFiles)).map((r) => r.k));
  let n = 0;
  for (const p of ps) {
    for (const it of (await archiveItems(p)).filter((x) => s.folders.includes(x.folder) && !done.has(x.key))) {
      const content = await it.load();
      if (!content) continue;
      const folderName = ARCHIVE_FOLDERS.find(([k]) => k === it.folder)![1];
      let r: { ref: string };
      try { r = await services.archive.upload({ path: [...archiveBase(s), projectFolder(s, p), folderName], name: it.name, mime: it.mime, content }); }
      catch (e) {
        if (n) await db.update(schema.storageSettings).set({ lastSyncAt: new Date() }).where(eq(schema.storageSettings.id, "main"));
        if (e instanceof DriveError) fail(`${n ? `${n} file${n === 1 ? "" : "s"} copied, then Google Drive stopped: ` : ""}${e.message}`);
        throw e;
      }
      await db.insert(schema.archiveFiles).values({ projectId: p.id, itemKey: it.key, folder: it.folder, name: it.name, externalRef: r.ref }).onConflictDoNothing();
      n++;
    }
  }
  await db.update(schema.storageSettings).set({ lastSyncAt: new Date() }).where(eq(schema.storageSettings.id, "main"));
  if (s.offload) await offloadUploads();
  return n;
}

/* Free up app storage: once a photo or video is really in Drive and Drive's checksum matches ours,
   delete SiteProof's copy and keep the Drive file id. The app then streams it from Drive behind SiteProof sign-in. */
export async function offloadUploads(): Promise<number> {
  if (!archiveMode().live) return 0;
  const rows = await db.select({ key: schema.uploads.key, data: schema.uploads.data, ref: schema.archiveFiles.externalRef })
    .from(schema.archiveFiles)
    .innerJoin(schema.inspectionMedia, sql`${schema.archiveFiles.itemKey} = ${schema.archiveFiles.projectId}::text || '/media/' || ${schema.inspectionMedia.id}::text`)
    .innerJoin(schema.uploads, eq(schema.uploads.key, schema.inspectionMedia.fileKey))
    .where(and(isNotNull(schema.uploads.data), isNotNull(schema.archiveFiles.externalRef), notLike(schema.archiveFiles.externalRef, "GD-F-%")));
  let n = 0;
  for (const r of rows) {
    const buf = Buffer.from(r.data!, "base64");
    let remote: string | null = null;
    try { remote = await services.archive.md5(r.ref!); } catch (e) { console.error("Drive checksum failed", e); continue; }
    if (!remote || remote !== createHash("md5").update(buf).digest("hex")) continue;
    await db.update(schema.uploads).set({ data: null, driveId: r.ref, size: buf.length }).where(and(eq(schema.uploads.key, r.key), isNotNull(schema.uploads.data)));
    n++;
  }
  return n;
}

/** Copy files kept only in Drive back into SiteProof (before disconnecting Drive). */
export async function restoreUploads(): Promise<number> {
  const rows = await db.select({ key: schema.uploads.key, driveId: schema.uploads.driveId }).from(schema.uploads).where(and(isNull(schema.uploads.data), isNotNull(schema.uploads.driveId)));
  let n = 0;
  for (const r of rows) {
    let buf: Buffer | null = null;
    try { buf = await services.archive.download(r.driveId!); } catch (e) { if (!(e instanceof DriveError)) throw e; fail(`${n ? `${n} file${n === 1 ? "" : "s"} copied back, then ` : ""}Google Drive stopped: ${e.message}`); }
    if (!buf) return fail("Files kept only in Drive can't be copied back while the Google key is missing. Add GOOGLE_SERVICE_ACCOUNT_JSON in Vercel first.");
    await db.update(schema.uploads).set({ data: buf.toString("base64"), driveId: null, size: null }).where(eq(schema.uploads.key, r.key));
    n++;
  }
  return n;
}
/** Copy new files straight away when automatic copying is on. Never blocks the action that triggered it. */
export async function autoArchive(projectId?: string) {
  try { const s = await storageSettings(); if (s.provider === "gdrive" && s.autoCopy) await syncArchive(projectId); } catch (e) { console.error("Archive copy failed", e); }
}

export async function connectArchive(actor: User | null, input: { account: string; space: string; spaceName: string }) {
  const a = requireCap(actor, "storage");
  const account = input.account.trim().toLowerCase(), space = input.space === "my" ? "my" : "shared", spaceName = input.spaceName.trim() || "SiteProof Records";
  if (!/^\S+@\S+\.\S+$/.test(account)) fail("Enter the Google account that will own the archive");
  if (space === "shared" && spaceName.length < 2) fail("Name the Shared drive");
  const r = await services.archive.connect({ account, space, spaceName });
  if (!r.ok) fail(r.reason ?? "Google Drive didn't accept the connection");
  await storageSettings();
  await db.update(schema.storageSettings).set({ provider: "gdrive", account, space, spaceName, connectedBy: a.id, connectedAt: new Date(), updatedAt: new Date() }).where(eq(schema.storageSettings.id, "main"));
  await audit(db, a, "Document archive connected", `Google Drive · ${account} · ${space === "shared" ? `Shared drive "${spaceName}"` : "My Drive"} · ${r.ref}`);
  return syncArchive();
}

export async function saveArchiveSettings(actor: User | null, input: { root: string; pattern: string; folders: string[]; autoCopy: boolean; shareWithParties: boolean; offload?: boolean }) {
  const a = requireCap(actor, "storage");
  const s = await storageSettings(), root = input.root.trim();
  if (root.length < 2) fail("Name the archive folder");
  const folders = ARCHIVE_FOLDERS.map(([k]) => k).filter((k) => input.folders.includes(k));
  if (!folders.length) fail("Choose at least one thing to copy");
  const pattern = input.pattern === "code" ? "code" : "code-name", ch: string[] = [];
  if (root !== s.root) ch.push(`folder "${root}"`);
  if (pattern !== s.pattern) ch.push(`project folders named ${pattern === "code" ? "by Project ID" : "by Project ID and name"}`);
  for (const [k, l] of ARCHIVE_FOLDERS) if (folders.includes(k) !== s.folders.includes(k)) ch.push(`${l} ${folders.includes(k) ? "on" : "off"}`);
  if (input.autoCopy !== s.autoCopy) ch.push(`automatic copy ${input.autoCopy ? "on" : "off"}`);
  if (input.shareWithParties !== s.shareWithParties) ch.push(`read-only sharing with owner and contractor ${input.shareWithParties ? "on" : "off"}`);
  const offload = input.offload ?? s.offload;
  if (offload !== s.offload) ch.push(`free up app storage ${offload ? "on" : "off"}`);
  if (!ch.length) return "No changes to save";
  await db.transaction(async (tx) => {
    // A new folder or naming scheme means a fresh copy in the new place.
    if (root !== s.root || pattern !== s.pattern) await tx.delete(schema.archiveFiles);
    await tx.update(schema.storageSettings).set({ root, pattern, folders, autoCopy: input.autoCopy, shareWithParties: input.shareWithParties, offload, updatedAt: new Date() }).where(eq(schema.storageSettings.id, "main"));
    await audit(tx, a, "Archive settings changed", ch.join(" · "));
  });
  await autoArchive();
  return "Settings saved";
}

export async function disconnectArchive(actor: User | null) {
  const a = requireCap(actor, "storage");
  const s = await storageSettings();
  if (s.provider === "none") fail("The archive isn't connected");
  const back = await restoreUploads();
  await db.transaction(async (tx) => {
    await tx.delete(schema.archiveFiles);
    await tx.update(schema.storageSettings).set({ provider: "none", account: null, connectedBy: null, connectedAt: null, lastSyncAt: null, updatedAt: new Date() }).where(eq(schema.storageSettings.id, "main"));
    await audit(tx, a, "Document archive disconnected", `Google Drive · ${s.account}. Files already copied stay in Drive.${back ? ` ${back} file${back === 1 ? "" : "s"} kept only in Drive copied back into SiteProof first.` : ""}`);
  });
}

export async function copyArchiveNow(actor: User | null) {
  const a = requireCap(actor, "storage");
  const s = await storageSettings();
  if (s.provider !== "gdrive") fail("Connect Google Drive first");
  const n = await syncArchive();
  await audit(db, a, "Archive synced", `${n} file${n === 1 ? "" : "s"} copied`);
  return n;
}
