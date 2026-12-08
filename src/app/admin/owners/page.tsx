import { AdminShell } from "@/components/AdminShell";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Chip, Clip } from "@/components/ui";
import { approveOwnerAction } from "@/app/actions";
import { requireAdmin } from "@/lib/adminGuard";
import { usersOfKind } from "@/lib/queries";
import { when } from "@/lib/format";

export const metadata = { title: "Owner approvals" };

export default async function Page() {
  const a = await requireAdmin("kyc");
  const owners = await usersOfKind("owner");
  return (
    <AdminShell a={a} title="Owner approvals" current="/admin/owners">
      <section className="card"><div className="scroll"><table className="stack list"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th><th>Identity</th><th>Status</th><th /></tr></thead><tbody>
        {owners.map((o) => (
          <tr key={o.id}>
            <td data-l="Name" className="g"><Clip t={o.name} /></td>
            <td data-l="Email" className="sm g"><Clip t={o.email} /></td>
            <td data-l="Phone" className="sm num">{o.phone}</td>
            <td data-l="Joined" className="sm num">{when(o.createdAt)}</td>
            <td data-l="Identity" className="sm">{o.ninVerified ? "NIN ✓" : "NIN ✗"} · {o.bvnVerified ? "BVN ✓" : "BVN ✗"}</td>
            <td data-l="Status"><Chip c={o.status === "active" ? "done" : "act"}>{o.status === "active" ? "Approved" : o.status === "pending" ? "Waiting for approval" : o.status}</Chip></td>
            <td>{o.status === "pending" ? <ActionForm action={approveOwnerAction} hidden={{ id: o.id }}><Submit small>Approve owner</Submit></ActionForm> : null}</td>
          </tr>
        ))}
      </tbody></table></div></section>
    </AdminShell>
  );
}
