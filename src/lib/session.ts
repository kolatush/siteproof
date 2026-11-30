import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { userForToken } from "./auth";
import type { User } from "@/domain/common";

export const COOKIE = "sp_session";

export async function currentUser(touch = true): Promise<User | null> {
  const jar = await cookies();
  return userForToken(jar.get(COOKIE)?.value, touch);
}

export async function requireUser(kind: User["kind"]): Promise<User> {
  const u = await currentUser();
  if (!u || u.kind !== kind) redirect(kind === "inspector" ? "/inspector/signin" : kind === "admin" ? "/admin/signin" : `/signin/${kind}`);
  return u;
}

export async function setSessionCookie(token: string, inspector: boolean) {
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
    ...(inspector ? {} : { maxAge: 14 * 86_400 }), // inspector cookie ends with the browser session
  });
}
