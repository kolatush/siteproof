import type { ReactNode } from "react";
import { SecurityCard } from "./Security";
import { passwordChangedAt } from "@/lib/auth";
import { when } from "@/lib/format";
import type { User } from "@/domain/common";

/** "My profile" for every account: details, then password and sign-in. */
export async function ProfileBody({ u, sub, rows, note, photo }: { u: User; sub: string; rows: [string, ReactNode][]; note?: ReactNode; photo?: string | null }) {
  const changed = await passwordChangedAt(u.id);
  return (
    <div className="profwrap">
      <section className="card">
        {photo ? <div className="row" style={{ gap: 14, alignItems: "center", marginBottom: 6 }}><img className="avatar" src={`/api/files/${photo}`} alt={`${u.name}, profile photo`} /><div><h2>{u.name}</h2><p className="sm mute">{sub}</p></div></div>
          : <><h2>{u.name}</h2><p className="sm mute">{sub}</p></>}
        {rows.map(([k, v]) => <div className="kv" key={k}><span className="mute">{k}</span><span>{v || <span className="mute">Not provided</span>}</span></div>)}
        {note ? <p className="sm mute" style={{ marginTop: 10 }}>{note}</p> : null}
      </section>
      <SecurityCard signIn={u.kind === "inspector" ? ["Username", u.username ?? ""] : ["Sign-in email", u.email]} resetTo={u.email}
        changed={changed ? when(changed) : "Not changed since the account was set up"} twoStep={u.kind === "admin"} />
    </div>
  );
}
