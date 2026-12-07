import Link from "next/link";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { InspectorFrame } from "@/components/InspectorFrame";
import { RequesterSupport } from "@/components/Support";
import { myTickets, ticketFor } from "@/domain/support";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support" };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const i = await requireUser("inspector");
  const id = (await searchParams).t;
  const visits = await db.select({ p: schema.inspections.projectId }).from(schema.inspections).where(eq(schema.inspections.inspectorId, i.id));
  const ids = [...new Set(visits.map((v) => v.p))];
  const [tickets, projects, open] = await Promise.all([myTickets(i), ids.length ? db.select().from(schema.projects).where(inArray(schema.projects.id, ids)) : [], id ? ticketFor(i, id) : null]);
  return (
    <InspectorFrame>
      {open ? null : <p><Link href="/inspector">← All visits</Link></p>}
      <RequesterSupport base="/inspector/support" tickets={tickets} open={open} projects={projects} push />
    </InspectorFrame>
  );
}
