import type { ReactNode } from "react";
import { Shell } from "./ui";
import { Bell } from "./Bell";
import { requireUser } from "@/lib/session";
import { projectsForContractor } from "@/lib/queries";

export async function ContractorShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  const u = await requireUser("contractor");
  const ids = (await projectsForContractor(u.id)).map((p) => p.id);
  return (
    <Shell title={title} label="Contractor" kind="contractor" current={current}
      bell={<Bell userId={u.id} projectIds={ids} who="contractor" allHref="/contractor/alerts" />}
      menu={[["/contractor", "Dashboard", need || undefined], ["/contractor/dates", "Project dates"], ["/contractor/alerts", "Alerts"], ["/contractor/profile", "My profile"]]}>
      {children}
    </Shell>
  );
}
