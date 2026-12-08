/* Where an alert in the bell opens (owners, contractors, admins). Pure, so it can be tested. */
export type Who = "owner" | "contractor" | "admin";
export type Proj = { id: string; code: string; name: string };
const HOME = { owner: "/owner", contractor: "/contractor", admin: "/admin" };

/** "Open payments" for /admin/payments, "Open the project" for a project page. */
export function pageLabel(href: string) {
  const seg = href.split(/[?#]/)[0].split("/").filter(Boolean);
  if (seg[1] === "projects" && seg[2]) return "Open the project";
  return seg[1] ? `Open ${seg[1].replace(/-/g, " ")}` : "Open dashboard";
}

/** The project an alert is about: its Project ID or name in the text (the longest name wins). */
export function noteProject(text: string, projs: Proj[]): Proj | null {
  let best: Proj | null = null;
  for (const p of projs) if ((text.includes(p.code) || (p.name && text.includes(p.name))) && (!best || p.name.length > best.name.length)) best = p;
  return best;
}

/** Where a click on an alert goes: the notice's own button when it points somewhere specific, otherwise the project
 *  it is about (a support ticket opens Support), otherwise its button, otherwise All alerts (or the admin dashboard). */
export function noteTarget(n: { text: string; href: string | null }, who: Who, projs: Proj[], allHref?: string): { href: string; label: string } {
  const specific = n.href && n.href !== HOME[who] && n.href.startsWith(`/${who}`) ? n.href : null;
  if (specific) return { href: specific, label: pageLabel(specific) };
  if (/\bTKT-\d+/.test(n.text)) return { href: `/${who}/support`, label: "Open support" };
  const p = noteProject(n.text, projs);
  if (p) return { href: `/${who}/projects/${p.id}`, label: `Open ${p.code}` };
  if (n.href) return { href: n.href, label: pageLabel(n.href) };
  return allHref ? { href: allHref, label: "Open All alerts" } : { href: HOME[who], label: "Open dashboard" };
}
