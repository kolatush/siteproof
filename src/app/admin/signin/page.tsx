import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminSignIn } from "@/components/AdminSignIn";
import { currentUser } from "@/lib/session";
import { DEMO } from "@/lib/demo";

export const dynamic = "force-dynamic";
// Unlisted: nothing on the public site links here, and search engines are asked not to index it.
export const metadata = { title: "SiteProof admin", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const u = await currentUser(false);
  if (u?.kind === "admin") redirect("/admin");
  const step = (await searchParams).step === "code" && (await cookies()).get("sp_pending") ? "code" : "password";
  return <div className="wrap auth"><div className="loginbg" style={{ backgroundImage: "url(/img/login/web-admin.jpg)" }}><AdminSignIn step={step} demoCode={DEMO ? "1" : undefined} /></div></div>;
}
