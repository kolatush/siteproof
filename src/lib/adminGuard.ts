import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "./session";
import { can, type Cap } from "./rbac";

export async function requireAdmin(cap?: Cap | Cap[]) {
  const a = await requireUser("admin");
  const caps = cap ? (Array.isArray(cap) ? cap : [cap]) : [];
  if (caps.length && !caps.some((c) => can(a.adminRole, c))) notFound();
  return a;
}
