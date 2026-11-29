import { notFound } from "next/navigation";
import { Reset } from "@/components/Reset";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["owner", "contractor", "admin", "inspector"].includes(kind)) notFound();
  return <div className="wrap auth"><Reset kind={kind} /></div>;
}
