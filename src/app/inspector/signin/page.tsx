import { SignIn } from "@/components/SignIn";

export const metadata = { title: "Inspector sign-in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ timeout?: string }> }) {
  const t = (await searchParams).timeout;
  return <div className="wrap phone"><div className="phone-login">{t ? <div className="alert err">You were signed out after a minute without activity.</div> : null}<SignIn kind="inspector" /></div></div>;
}
