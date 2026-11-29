import { db, schema } from "@/db";
import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip } from "@/components/ui";
import { inviteInspectorAction, validateInspectorAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { can } from "@/lib/rbac";
import { when } from "@/lib/format";

export const metadata = { title: "Inspectors" };
const ST: Record<string, [string, string]> = { invited: ["Invite sent", "todo"], pending: ["Waiting for validation", "act"], active: ["Active", "done"], disabled: ["Disabled", "hold"] };

export default async function Page() {
  const a = await requireAdmin("inspectors");
  const full = can(a.adminRole, "inspectorPrivate"), onboard = can(a.adminRole, "onboard");
  const [users, profs, ins] = await Promise.all([db.select().from(schema.users), db.select().from(schema.inspectorProfiles), db.select().from(schema.inspections)]);
  const list = users.filter((u) => u.kind === "inspector").sort((x, y) => x.name.localeCompare(y.name));
  return (
    <AdminShell a={a} title="Inspectors" current="/admin/inspectors">
      {!full ? <section className="card"><p className="sm mute">Credentials, home address, bank details, guarantor and NIN are visible to the Super admin only.</p></section> : null}
      <section className="card"><div className="scroll"><table className="stack"><thead><tr><th>Inspector</th><th>Type</th><th>Status</th><th className="r">Jobs</th><th className="r">On time</th>{full ? <th>Private details</th> : null}<th /></tr></thead><tbody>
        {list.map((u) => {
          const p = profs.find((x) => x.userId === u.id), mine = ins.filter((x) => x.inspectorId === u.id && x.submittedAt);
          const ontime = mine.filter((x) => x.submittedAt! <= x.deadline).length;
          return (
            <tr key={u.id}>
              <td data-l="Inspector">{u.name}<div className="sm mute">{u.username ? "@" + u.username : u.email}</div></td>
              <td data-l="Type" className="sm">{p?.inspectorType}{p?.corenNumber ? ` · COREN ${p.corenNumber}` : ""}</td>
              <td data-l="Status"><Chip c={ST[u.status][1]}>{ST[u.status][0]}</Chip></td>
              <td data-l="Jobs" className="r num">{mine.length}</td>
              <td data-l="On time" className="r num">{mine.length ? Math.round((ontime / mine.length) * 100) + "%" : "–"}</td>
              {full ? <td data-l="Private" className="sm">{p?.residentialAddress ?? "–"}<div>{p?.bankName} {p?.bankAccount}</div><div>Guarantor: {p?.guarantorName} {p?.guarantorPhone}</div><div>NIN {p?.nin ?? "–"}</div></td> : null}
              <td>{u.status === "pending" && onboard ? <ActionForm action={validateInspectorAction} hidden={{ id: u.id }}><Submit small>Validate</Submit></ActionForm> : null}</td>
            </tr>
          );
        })}
      </tbody></table></div></section>
      {onboard ? (
        <section className="card"><h2>Onboard an inspector</h2><p className="sm mute">We email a 6-digit invite code. They choose a username and password, submit their details, and can sign in once you validate them.</p>
          <ActionForm action={inviteInspectorAction}>
            <div className="grid2">
              <div className="field"><label htmlFor="iname">Full name</label><input id="iname" name="name" required /></div>
              <div className="field"><label htmlFor="iemail">Email</label><input id="iemail" name="email" type="email" required /></div>
              <div className="field"><label htmlFor="iphone">Phone</label><input id="iphone" name="phone" type="tel" required /></div>
              <div className="field"><label htmlFor="itype">Type</label><select id="itype" name="type"><option>COREN-registered engineer</option><option>Experienced builder</option><option>Quantity surveyor</option></select></div>
              <div className="field"><label htmlFor="icoren">COREN number (engineers)</label><input id="icoren" name="coren" /></div>
              <div className="field"><label htmlFor="igname">Guarantor's name</label><input id="igname" name="gname" required /></div>
              <div className="field"><label htmlFor="igphone">Guarantor's phone</label><input id="igphone" name="gphone" type="tel" required /></div>
            </div>
            <Submit>Create profile and email invite</Submit>
          </ActionForm>
        </section>
      ) : null}
      <p className="sm mute">Updated {when(new Date())}</p>
    </AdminShell>
  );
}
