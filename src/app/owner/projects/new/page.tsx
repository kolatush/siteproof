import { OwnerShell } from "@/components/OwnerShell";
import { NewProjectForm } from "@/components/NewProjectForm";
import { requireUser } from "@/lib/session";
import { PLANS, STAGE_TEMPLATES } from "@/lib/config";
import { gbp } from "@/lib/format";

export const metadata = { title: "Start a new project" };

export default async function Page() {
  await requireUser("owner");
  const plans = Object.entries(PLANS).map(([key, p]) => ({ key, label: `${p.name}: ${gbp(p.setupPence)} setup + ${gbp(p.perInspectionPence)} per inspection` }));
  return <OwnerShell title="Start a new project" current="/owner/projects/new"><NewProjectForm templates={STAGE_TEMPLATES} plans={plans} /></OwnerShell>;
}
