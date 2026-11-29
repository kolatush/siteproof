import { ContractorShell } from "@/components/ContractorShell";
import { Notes } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor } from "@/lib/queries";

export default async function Page() {
  const c = await requireUser("contractor");
  return <ContractorShell title="Alerts" current="/contractor/alerts"><section className="card"><Notes notes={await notesFor(c.id, 100)} /></section></ContractorShell>;
}
