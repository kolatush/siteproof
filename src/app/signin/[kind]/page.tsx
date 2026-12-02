import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { DEMO } from "@/lib/demo";
import { SignIn } from "@/components/SignIn";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ step?: string }> }) {
  const { kind } = await params;
  const step = (await searchParams).step === "code" && (await cookies()).get("sp_pending") ? "code" : "password";
  if (!["owner", "contractor"].includes(kind)) notFound();
  return <div className="wrap auth"><div className="loginbg" style={{ backgroundImage: `url(/img/login/web-${kind}.jpg)` }}><SignIn kind={kind} step={step} demo={DEMO} /></div></div>;
}
