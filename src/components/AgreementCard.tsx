import { ActionForm, Submit } from "./ActionForm";
import { Chip } from "./ui";
import { emailAgreementAction } from "@/app/actions";
import { agreementName, agreementRef, agreementsOf, archiveBase, isAgreed, projectFolder, storageSettings, type Agreement } from "@/domain/agreements";
import type { Project } from "@/domain/common";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { when } from "@/lib/format";

const href = (p: Project, v?: number) => `/api/agreements?project=${p.id}${v ? `&v=${v}` : ""}`;

/* The three-party agreement for a project: download the PDF any time (owner, contractor, admins), email a copy, earlier versions. */
export async function AgreementCard({ p, who }: { p: Project; who: "owner" | "contractor" | "admin" }) {
  const vs: Agreement[] = await agreementsOf(p.id), last = vs[0];
  const head = <div className="row between"><h2>Project agreement</h2>{last ? <Chip c="done">Accepted · version {last.version}</Chip> : <Chip c="todo">Draft</Chip>}</div>;
  if (!last) return (
    <section className="card">{head}
      <p className="sm">{p.status === "submitted" ? "SiteProof hasn't accepted the project yet." : isAgreed(p) ? "Preparing the agreement." : "Waiting for the contractor to join and accept."} The agreement between the owner, the contractor and SiteProof becomes final when all three have accepted. SiteProof then emails the PDF to the owner and the contractor.</p>
      {p.status !== "rejected" ? <a className="btn alt" href={href(p)}>Download draft (PDF)</a> : null}
    </section>
  );
  let archived: string | null = null;
  if (who === "admin") {
    const s = await storageSettings();
    if (s.provider === "gdrive") {
      const [f] = await db.select().from(schema.archiveFiles).where(eq(schema.archiveFiles.itemKey, `${p.id}/agreement/${last.version}`));
      archived = f ? `Google Drive · ${[...archiveBase(s), projectFolder(s, p), "Agreements"].join(" › ")}` : "Waiting to be copied to Google Drive";
    }
  }
  return (
    <section className="card">{head}
      <p className="sm mute">Between the owner, the contractor and SiteProof. Download it here any time.</p>
      <div className="kv"><span>Reference</span><b className="num">{agreementRef(p.code)}</b></div>
      <div className="kv"><span>Current version</span><span className="sm">Version {last.version} · {when(last.createdAt)} · {last.reason}</span></div>
      <div className="kv"><span>Emailed as PDF to</span><span className="sm">{last.emailedTo.map((e) => e.split(" (")[0]).join(", ") || "–"}</span></div>
      <div className="kv"><span>Fingerprint</span><span className="sm num" title={`SHA-256 ${last.hash}`}>{last.hash.slice(0, 16)}…</span></div>
      {archived ? <div className="kv"><span>Archived copy</span><span className="sm">{archived}</span></div> : null}
      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn act" href={href(p, last.version)} download={agreementName(p.code, last.version)}>Download agreement (PDF)</a>
        {who !== "admin" ? <ActionForm action={emailAgreementAction} hidden={{ projectId: p.id }}><Submit cls="alt">Email me a copy</Submit></ActionForm> : null}
      </div>
      {vs.length > 1 ? (
        <details style={{ marginTop: 10 }}><summary className="sm">Earlier versions ({vs.length - 1})</summary>
          {vs.slice(1).map((v) => <div className="kv" key={v.id}><span className="sm">Version {v.version} · {when(v.createdAt)} · {v.reason}</span><a className="btn alt small" href={href(p, v.version)}>PDF</a></div>)}
        </details>
      ) : null}
    </section>
  );
}
