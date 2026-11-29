import { notFound } from "next/navigation";
import { SignIn } from "@/components/SignIn";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor", "admin"].includes(kind)) notFound();
  return <div className="wrap auth"><SignIn kind={kind} /></div>;
}
