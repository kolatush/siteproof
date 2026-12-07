import { ContractorShell } from "@/components/ContractorShell";
import { RequesterSupport } from "@/components/Support";
import { myTickets, ticketFor } from "@/domain/support";
import { requireUser } from "@/lib/session";
import { projectsForContractor } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support" };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const c = await requireUser("contractor");
  const id = (await searchParams).t;
  const [tickets, projects, open] = await Promise.all([myTickets(c), projectsForContractor(c.id), id ? ticketFor(c, id) : null]);
  return <ContractorShell title="Support" current="/contractor/support"><RequesterSupport base="/contractor/support" tickets={tickets} open={open} projects={projects} /></ContractorShell>;
}
