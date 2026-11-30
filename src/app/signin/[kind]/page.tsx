import { notFound } from "next/navigation";
import { SignIn } from "@/components/SignIn";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor"].includes(kind)) notFound();
  return <div className="wrap auth"><div className="loginbg" style={{ backgroundImage: `url(/img/login/web-${kind}.jpg)` }}><SignIn kind={kind} /></div></div>;
}
