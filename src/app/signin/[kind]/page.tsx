import { notFound } from "next/navigation";
import { SignIn } from "@/components/SignIn";
import { BgRot, ROT } from "@/components/BgRot";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor"].includes(kind)) notFound();
  return <div className="wrap auth"><div className={`loginbg${kind === "contractor" ? " rot" : ""}`}>{kind === "contractor" ? <BgRot imgs={ROT.contractor} /> : null}<SignIn kind={kind} /></div></div>;
}
