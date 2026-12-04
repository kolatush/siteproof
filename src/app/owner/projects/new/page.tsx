import { OwnerShell } from "@/components/OwnerShell";
import { NewProjectForm } from "@/components/NewProjectForm";
import { requireUser } from "@/lib/session";
import { PAYMENT_MODELS, PLANS, STAGE_TEMPLATES, extraMilestoneKobo } from "@/lib/config";

export const metadata = { title: "Start a new project" };

export default async function Page() {
  await requireUser("owner");
  const plans = Object.entries(PLANS).filter(([, p]) => !p.hidden).map(([key, p]) => ({ key, name: p.name, who: p.who, setup: p.setupKobo, per: p.perInspectionKobo, max: p.maxMilestones, extra: extraMilestoneKobo(p), div: p.extraDivisor }));
  return <OwnerShell title="Start a new project" current="/owner/projects/new"><NewProjectForm templates={STAGE_TEMPLATES} plans={plans} models={(["escrow", "advance"] as const).map((key) => ({ key, ...PAYMENT_MODELS[key] }))} /></OwnerShell>;
}
