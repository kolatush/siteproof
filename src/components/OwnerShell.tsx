import type { ReactNode } from "react";
import { Shell } from "./ui";

export function OwnerShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  return (
    <Shell title={title} label="My SiteProof" kind="owner" current={current}
      menu={[["/owner", "Dashboard", need || undefined], ["/owner/projects/new", "Start a new project"], ["/owner/alerts", "Alerts"], ["/owner/profile", "My profile"]]}>
      {children}
    </Shell>
  );
}
