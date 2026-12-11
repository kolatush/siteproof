import { OwnerShell } from "@/components/OwnerShell";
import { NewProjectForm } from "@/components/NewProjectForm";
import { requireUser } from "@/lib/session";
import { PAYMENT_MODELS, PLANS, STAGE_TEMPLATES, extraMilestoneKobo, type PlanKey } from "@/lib/config";
import { planNow } from "@/domain/settings";
import { OWNER_WAITING } from "@/domain/projects";

export const metadata = { title: "Start a new project" };

export default async function Page() {
  const o = await requireUser("owner");
  if (o.status !== "active") return <OwnerShell title="Start a new project" current="/owner/projects/new"><section className="card"><h2>Your account is being checked</h2><p className="sm">{OWNER_WAITING}</p></section></OwnerShell>;
  const live = await Promise.all(Object.keys(PLANS).filter((k) => !PLANS[k as PlanKey].hidden).map(async (k) => [k, await planNow(k as PlanKey)] as const));
  const plans = live.map(([key, p]) => ({ key, name: p.name, who: p.who, setup: p.setupKobo, per: p.perInspectionKobo, max: p.maxMilestones, extra: extraMilestoneKobo(p), div: p.extraDivisor }));
  return <OwnerShell title="Start a new project" current="/owner/projects/new"><NewProjectForm templates={STAGE_TEMPLATES} plans={plans} models={(["escrow", "advance"] as const).map((key) => ({ key, ...PAYMENT_MODELS[key] }))} /></OwnerShell>;
}
