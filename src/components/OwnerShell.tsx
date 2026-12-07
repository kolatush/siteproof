import type { ReactNode } from "react";
import { Shell } from "./ui";
import { Bell } from "./Bell";
import { BgRot } from "./BgRot";
import { AREA_BG } from "@/lib/backgrounds";
import { requireUser } from "@/lib/session";
import { notesFor, projectsForOwner, stagesFor } from "@/lib/queries";

/* Same menu as the prototype's owner area. */
export async function OwnerShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  const u = await requireUser("owner");
  const ps = await projectsForOwner(u.id), ids = ps.map((p) => p.id);
  const alerts = (await notesFor(u.id, 999)).length;
  let n = need;
  if (n === undefined) {
    const ss = await stagesFor(ids);
    n = ps.filter((p) => p.scheduleStatus === "submitted").length + ss.filter((s) => s.status === "report").length;
  }
  const mine = ps[0] ? `/owner/projects/${ps[0].id}` : "/owner/projects/new";
  return (
    <>
    <BgRot imgs={AREA_BG.owner} cls="areabg" />
    <Shell title={title} label="My SiteProof" kind="owner" current={current}
      bell={<Bell userId={u.id} projectIds={ids} who="owner" allHref="/owner/alerts" />}
      menu={[["/owner", "Dashboard", n || undefined], [mine, "My project"], ["/owner/payments", "Payments and fees"], ["/owner/alerts", "Alerts", alerts || undefined, true], ["/owner/documents", "Documents"], ["/owner/support", "Support"], ["/owner/profile", "My profile"], ["---", "1"], ["/owner/projects/new", "Start a new project", "+", true]]}>
      {children}
    </Shell>
    </>
  );
}
