import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip } from "@/components/ui";
import { createAdminAction, setAdminDisabledAction, setAdminRoleAction } from "@/app/actions";
import { ADMIN_ROLES } from "@/lib/rbac";
import { usersOfKind } from "@/lib/queries";
import { when } from "@/lib/format";
import type { User } from "@/domain/common";

/** Admins and roles: the old Control page, now a tab of Accounts and admins (Super admin only). */
export async function AdminsPanel({ a }: { a: User }) {
  const admins = await usersOfKind("admin");
  const roles = Object.entries(ADMIN_ROLES);
  return (
    <>
      <section className="card"><h2>Admins</h2>
        <div className="scroll"><table className="stack list"><thead><tr><th>Admin</th><th>Email</th><th>Role</th><th>Last sign-in</th><th>Status</th><th /></tr></thead><tbody>
          {admins.map((u) => (
            <tr key={u.id}>
              <td data-l="Admin">{u.name}{u.id === a.id ? <span className="mute"> (you)</span> : null}</td>
              <td data-l="Email" className="sm g"><Clip t={u.email} /></td>
              <td data-l="Role">{u.id === a.id ? ADMIN_ROLES[u.adminRole!].title : (
                <ActionForm action={setAdminRoleAction} hidden={{ id: u.id }}><div className="row"><select aria-label={`Role for ${u.name}`} name="role" defaultValue={u.adminRole!} style={{ width: "auto" }}>{roles.map(([k, r]) => <option key={k} value={k}>{r.title}</option>)}</select><Submit small cls="alt">Save</Submit></div></ActionForm>)}</td>
              <td data-l="Last sign-in" className="sm">{when(u.lastSignInAt) || "Never"}</td>
              <td data-l="Status"><Chip c={u.status === "active" ? "done" : "hold"}>{u.status === "active" ? "Active" : "Disabled"}</Chip></td>
              <td>{u.id === a.id ? null : <ActionForm action={setAdminDisabledAction} hidden={{ id: u.id, disabled: u.status === "active" ? "1" : "0" }}><Submit small cls={u.status === "active" ? "warn" : "alt"}>{u.status === "active" ? "Disable" : "Re-enable"}</Submit></ActionForm>}</td>
            </tr>
          ))}
        </tbody></table></div>
      </section>
      <section className="card"><h2>Add an admin</h2>
        <ul className="sm">{roles.map(([k, r]) => <li key={k}><b>{r.title}:</b> {k === "super" ? "everything, including accepting projects, onboarding inspectors and managing admins." : k === "project" ? "projects, inspections and inspectors, and verifies payments out (advances, releases, payouts)." : "verifies escrow funding (which starts a stage), confirms payments out after a Project admin verifies them, and sees financial reports."}</li>)}</ul>
        <ActionForm action={createAdminAction}>
          <div className="grid2">
            <div className="field"><label htmlFor="aname">Full name</label><input id="aname" name="name" required /></div>
            <div className="field"><label htmlFor="aemail">Work email</label><input id="aemail" name="email" type="email" required /></div>
            <div className="field"><label htmlFor="arole">Role</label><select id="arole" name="role">{roles.map(([k, r]) => <option key={k} value={k}>{r.title}</option>)}</select></div>
          </div>
          <p className="sm mute">They set their password with "Forgot password" on the admin sign-in page.</p>
          <Submit>Create admin</Submit>
        </ActionForm>
      </section>
    </>
  );
}
