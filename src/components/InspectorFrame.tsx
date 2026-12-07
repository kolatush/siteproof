import type { ReactNode } from "react";
import { InspectorApp } from "./InspectorApp";
import { inspectorIdleSeconds } from "@/lib/auth";

/** Inspector app frame with the inactivity limit set by the Super admin (Configuration > Sign-in and timeouts). */
export async function InspectorFrame({ children }: { children: ReactNode }) {
  return <InspectorApp idleSeconds={await inspectorIdleSeconds()}>{children}</InspectorApp>;
}
