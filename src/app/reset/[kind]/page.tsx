import { notFound } from "next/navigation";
import { Reset } from "@/components/Reset";

export const metadata = { robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor", "admin", "inspector"].includes(kind)) notFound();
  if (kind === "inspector") return <div className="wrap phone"><div className="phone-login"><Reset kind={kind} /></div></div>;
  return <div className="wrap auth"><div className="loginbg" style={{ backgroundImage: `url(/img/login/web-${kind}.jpg)` }}><Reset kind={kind} /></div></div>;
}
