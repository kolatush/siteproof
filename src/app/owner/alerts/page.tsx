import { OwnerShell } from "@/components/OwnerShell";
import { Notes } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { notesFor } from "@/lib/queries";

export default async function Page() {
  const o = await requireUser("owner");
  return <OwnerShell title="Alerts" current="/owner/alerts"><section className="card"><Notes notes={await notesFor(o.id, 100)} /></section></OwnerShell>;
}
