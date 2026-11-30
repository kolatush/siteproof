import type { ReactNode } from "react";
import { Shell } from "./ui";

export function ContractorShell({ title, current, children, need }: { title: string; current: string; children: ReactNode; need?: number }) {
  return (
    <Shell title={title} label="Contractor" kind="contractor" current={current}
      menu={[["/contractor", "Dashboard", need || undefined], ["/contractor/dates", "Project dates"], ["/contractor/alerts", "Alerts"], ["/contractor/profile", "My profile"]]}>
      {children}
    </Shell>
  );
}
