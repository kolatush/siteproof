import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { TwoStepSignIn } from "@/components/AdminSignIn";
import { BgRot } from "@/components/BgRot";
import { ROT } from "@/lib/backgrounds";
import { DEMO } from "@/lib/demo";
import { inspectorIdleSeconds } from "@/lib/auth";
import { mins } from "@/domain/settings";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ step?: string; timeout?: string }> }) {
  const { kind } = await params;
  if (kind !== "owner" && kind !== "contractor") notFound();
  const sp = await searchParams;
  const step = sp.step === "code" && (await cookies()).get("sp_pending") ? "code" : "password";
  const notice = sp.timeout ? `You were signed out after ${mins(Math.round((await inspectorIdleSeconds()) / 60))} without activity. Sign in again.` : undefined;
  return <div className="wrap auth"><div className={`loginbg${ROT[kind] ? " rot" : ""}`}>{ROT[kind] ? <BgRot imgs={ROT[kind]} /> : null}<TwoStepSignIn kind={kind} step={step} demoCode={DEMO ? "1" : undefined} notice={notice} /></div></div>;
}
