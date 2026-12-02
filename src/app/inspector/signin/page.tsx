import { cookies } from "next/headers";
import { SignIn } from "@/components/SignIn";
import { DEMO } from "@/lib/demo";

export const metadata = { title: "Inspector sign-in" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ timeout?: string; step?: string }> }) {
  const q = await searchParams, t = q.timeout;
  const step = q.step === "code" && (await cookies()).get("sp_pending") ? "code" : "password";
  return <div className="wrap phone"><div className="phone-login">{t ? <div className="alert err">You were signed out after a minute without activity.</div> : null}<SignIn kind="inspector" step={step} demo={DEMO} /></div></div>;
}
