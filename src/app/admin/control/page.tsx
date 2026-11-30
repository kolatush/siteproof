import { redirect } from "next/navigation";

/** Control merged into Accounts and admins. */
export default function Page() { redirect("/admin/accounts?tab=admins"); }
