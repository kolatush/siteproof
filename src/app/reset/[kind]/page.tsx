import { notFound } from "next/navigation";
import { Reset } from "@/components/Reset";
import { BgRot } from "@/components/BgRot";
import { ROT } from "@/lib/backgrounds";

export const metadata = { robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor", "admin", "inspector"].includes(kind)) notFound();
  if (kind === "inspector") return <div className="wrap phone"><div className="phone-login"><BgRot imgs={ROT.inspector} /><Reset kind={kind} /></div></div>;
  return <div className="wrap auth"><div className="loginbg rot"><BgRot imgs={ROT[kind]} /><Reset kind={kind} /></div></div>;
}
