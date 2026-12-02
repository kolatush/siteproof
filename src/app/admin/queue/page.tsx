import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { requireAdmin } from "@/lib/adminGuard";
import { adminData } from "@/lib/adminData";

export const metadata = { title: "Work queue" };

export default async function Page() {
  const a = await requireAdmin();
  const { queue } = await adminData(a);
  return (
    <AdminShell a={a} title="Work queue" current="/admin/queue">
      <section className="card"><h2>Work queue</h2><p className="sm mute">Everything waiting on you, oldest first. Each item opens where you act on it.</p>
        {queue.length ? queue.map((q) => <div className="q" key={q.k}><div><b>{q.title}</b><div className="sm mute">{q.sub}</div></div><div className="acts"><Link className="btn act" href={q.href}>Open</Link></div></div>) : <p className="mute">All clear. Nothing needs you right now.</p>}
      </section>
    </AdminShell>
  );
}
