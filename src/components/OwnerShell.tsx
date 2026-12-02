import type { ReactNode } from "react";
import { Shell } from "./ui";
import { Bell } from "./Bell";
import { requireUser } from "@/lib/session";
import { projectsForOwner } from "@/lib/queries";

export async function OwnerShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  const u = await requireUser("owner");
  const ids = (await projectsForOwner(u.id)).map((p) => p.id);
  return (
    <Shell title={title} label="My SiteProof" kind="owner" current={current}
      bell={<Bell userId={u.id} projectIds={ids} who="owner" allHref="/owner/alerts" />}
      menu={[["/owner", "Dashboard", need || undefined], ["/owner/projects/new", "Start a new project"], ["/owner/alerts", "Alerts"], ["/owner/profile", "My profile"]]}>
      {children}
    </Shell>
  );
}
