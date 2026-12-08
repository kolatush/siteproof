import { NewPassword, PasswordChanged } from "@/components/Reset";
import { resetLinkUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new password", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; done?: string }> }) {
  const { t = "", done } = await searchParams;
  if (done) return <div className="wrap auth"><PasswordChanged kind={["owner", "contractor", "admin", "inspector"].includes(done) ? done : "owner"} /></div>;
  const r = await resetLinkUser(t);
  const u = "user" in r ? r.user : undefined;
  return <div className="wrap auth"><NewPassword token={t} forName={u?.name} kind={u?.kind} error={u ? undefined : r.error} /></div>;
}
