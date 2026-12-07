import { desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { DEMO } from "@/lib/demo";
import { when } from "@/lib/format";

export const metadata = { title: "Demo outbox" };
export const dynamic = "force-dynamic";

/* Test deployments only: every email, WhatsApp, SMS and push the mock providers "sent". Use it to read reset codes and invites. */
export default async function Page() {
  if (!DEMO) notFound();
  const rows = await db.select().from(schema.outbox).orderBy(desc(schema.outbox.createdAt)).limit(100);
  return (
    <div className="wrap" style={{ maxWidth: 900 }}>
      <h1 style={{ marginBottom: 6 }}>Demo outbox</h1>
      <p className="mute">Test site only. Shows every email, WhatsApp, SMS and push, newest first. Emails marked sent went out through the real provider; the rest were only logged. Reset codes and invite codes are here.</p>
      <section className="card">
        {rows.map((r) => (
          <div className="kv" key={r.id} style={{ alignItems: "start" }}>
            <span><span className="chip">{r.channel}</span> {r.status !== "logged" ? <span className="chip">{r.status}</span> : null} <b>{r.to}</b>{r.subject ? <span className="mute"> · {r.subject}</span> : null}<div className="sm" style={{ marginTop: 4 }}>{r.body}</div>{r.error ? <div className="sm mute" style={{ marginTop: 2 }}>Error: {r.error}</div> : null}{r.attachments?.length ? <div className="sm mute" style={{ marginTop: 2 }}>Attached: {r.attachments.join(", ")}</div> : null}</span>
            <span className="sm mute">{when(r.createdAt)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
