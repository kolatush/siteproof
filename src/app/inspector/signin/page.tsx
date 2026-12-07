import { SignIn } from "@/components/SignIn";
import { BgRot } from "@/components/BgRot";
import { ROT } from "@/lib/backgrounds";
import { inspectorIdleSeconds } from "@/lib/auth";
import { mins } from "@/domain/settings";

export const metadata = { title: "Inspector sign-in" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ timeout?: string }> }) {
  const t = (await searchParams).timeout;
  const idle = mins(Math.round((await inspectorIdleSeconds()) / 60));
  return <div className="wrap phone"><div className="phone-login"><BgRot imgs={ROT.inspector} />{t ? <div className="alert err">You were signed out after {idle} without activity.</div> : null}<SignIn kind="inspector" idleText={idle} /></div></div>;
}
