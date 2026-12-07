import { OwnerShell } from "@/components/OwnerShell";
import { RequesterSupport } from "@/components/Support";
import { myTickets, ticketFor } from "@/domain/support";
import { requireUser } from "@/lib/session";
import { projectsForOwner } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support" };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const o = await requireUser("owner");
  const id = (await searchParams).t;
  const [tickets, projects, open] = await Promise.all([myTickets(o), projectsForOwner(o.id), id ? ticketFor(o, id) : null]);
  return <OwnerShell title="Support" current="/owner/support"><RequesterSupport base="/owner/support" tickets={tickets} open={open} projects={projects} /></OwnerShell>;
}
