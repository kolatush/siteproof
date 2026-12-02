import { notFound } from "next/navigation";
import { SignIn } from "@/components/SignIn";
import { BgRot } from "@/components/BgRot";
import { ROT } from "@/lib/backgrounds";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor"].includes(kind)) notFound();
  return <div className="wrap auth"><div className={`loginbg${ROT[kind] ? " rot" : ""}`}>{ROT[kind] ? <BgRot imgs={ROT[kind]} /> : null}<SignIn kind={kind} /></div></div>;
}
