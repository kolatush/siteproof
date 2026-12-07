import type { ReactNode } from "react";
import { Shell } from "./ui";
import { Bell } from "./Bell";
import { BgRot } from "./BgRot";
import { AREA_BG } from "@/lib/backgrounds";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForContractor, stagesFor } from "@/lib/queries";

/* Same menu as the prototype's contractor area. */
export async function ContractorShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  const u = await requireUser("contractor");
  const ps = (await projectsForContractor(u.id)).filter((p) => p.status === "active" || p.status === "complete"), ids = ps.map((p) => p.id);
  const dates = ps.filter((p) => p.paymentModel !== "advance" && (p.scheduleStatus === "draft" || p.scheduleStatus === "changes")).length;
  const advs = ps.filter((p) => p.paymentModel === "advance"), deals = advs.filter((p) => p.scheduleStatus === "draft" || p.scheduleStatus === "changes").length;
  const alerts = (await notesFor(u.id, 999)).length;
  let n = need;
  if (n === undefined) n = dates + deals + (await stagesFor(ids)).filter((s) => s.status === "funded").length;
  return (
    <>
    <BgRot imgs={AREA_BG.contractor} cls="areabg" />
    <Shell title={title} label={u.company || u.name} kind="contractor" current={current}
      bell={<Bell userId={u.id} projectIds={ids} who="contractor" allHref="/contractor/alerts" />}
      menu={[["/contractor", "Dashboard", n || undefined], ["/contractor/projects", "My projects", ps.length || undefined, true], ...(advs.length ? [["/contractor/proposal", "Stages to agree", deals || undefined, true] as [string, string, number | undefined, boolean]] : []), ["/contractor/dates", "Project dates", dates || undefined, true], ["/contractor/payments", "Payments"], ["/contractor/inspections", "Inspections"], ["/contractor/alerts", "Alerts", alerts || undefined, true], ["/contractor/support", "Support"], ["/contractor/profile", "My profile"]]}>
      {children}
    </Shell>
    </>
  );
}
