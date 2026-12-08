import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminSignIn } from "@/components/AdminSignIn";
import { BgRot } from "@/components/BgRot";
import { ROT } from "@/lib/backgrounds";
import { currentUser } from "@/lib/session";
import { DEMO } from "@/lib/demo";
import { inspectorIdleSeconds } from "@/lib/auth";
import { mins } from "@/domain/settings";

export const dynamic = "force-dynamic";
// Unlisted: nothing on the public site links here, and search engines are asked not to index it.
export const metadata = { title: "SiteProof admin", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ step?: string; timeout?: string }> }) {
  const u = await currentUser(false);
  if (u?.kind === "admin") redirect("/admin");
  const sp = await searchParams;
  const step = sp.step === "code" && (await cookies()).get("sp_pending") ? "code" : "password";
  const notice = sp.timeout ? `You were signed out after ${mins(Math.round((await inspectorIdleSeconds()) / 60))} without activity. Sign in again.` : undefined;
  return <div className="wrap auth"><div className="loginbg rot"><BgRot imgs={ROT.admin} /><AdminSignIn step={step} demoCode={DEMO ? "1" : undefined} notice={notice} /></div></div>;
}
