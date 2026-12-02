/* Background photos (from SiteProof) for sign-in pages and admin areas. */
const n9 = (p: string) => Array.from({ length: 9 }, (_, i) => `/img/bg/${p}-${i + 1}.webp`);

/** Sign-in backgrounds by account type. */
export const ROT: Record<string, string[]> = {
  admin: n9("adm"),
  owner: ["/img/bg/owner-login.webp"],
  contractor: ["/img/bg/con-2.webp", "/img/login/web-contractor.jpg", "/img/contractor-1.jpg", "/img/hero-build.jpg"],
  inspector: ["/img/bg/con-1.webp", "/img/inspector-1.jpg", "/img/inspector-2.jpg", "/img/login/app-login.jpg"],
};
/** Faint background behind each admin role's pages. */
export const ADMIN_BG: Record<string, string[]> = {
  super: n9("own"),
  project: ["/img/bg/adm-proj.webp"],
  finance: ["/img/bg/adm-proj.webp", "/img/bg/adm-fin.webp"],
};
/** Faint animated background behind the owner and contractor pages. */
export const AREA_BG: Record<string, string[]> = {
  owner: ["/img/bg/owner-area-slow.webp"],
  contractor: ["/img/bg/contractor-area-slow.webp"],
};
