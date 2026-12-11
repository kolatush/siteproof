import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";
import { readUpload } from "@/lib/storage";
import { can } from "@/lib/rbac";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

/* Serve an upload only to people allowed to see it:
   inspection media to the inspector, Project and Super admins, and the owner and contractor once published;
   inspector credentials to the inspector and the Super admin; an inspector's profile photo to the inspector and admins.
   Documents (PDF, Word) always download rather than open in the browser. */
const DOCS = new Set(["pdf", "doc", "docx"]);
function send(key: string, buf: Buffer) {
  const ext = key.split(".").pop()!;
  return new Response(new Uint8Array(buf), { headers: {
    "content-type": TYPES[ext] ?? "application/octet-stream", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff",
    "content-disposition": DOCS.has(ext) ? `attachment; filename="${key}"` : "inline",
  } });
}
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const u = await currentUser();
  if (!u) return new Response("Sign in", { status: 401 });
  const [m] = await db.select().from(schema.inspectionMedia).where(eq(schema.inspectionMedia.fileKey, key));
  if (!m) {
    const [c] = await db.select().from(schema.inspectorCredentials).where(eq(schema.inspectorCredentials.fileKey, key));
    const [ph] = c ? [] : await db.select().from(schema.inspectorProfiles).where(eq(schema.inspectorProfiles.photoKey, key));
    const ok = c ? u.id === c.userId || (u.kind === "admin" && can(u.adminRole, "inspectorPrivate"))
      : ph ? u.id === ph.userId || u.kind === "admin" : false;
    if (!c && !ph) return new Response("Not found", { status: 404 });
    if (!ok) return new Response("Not allowed", { status: 403 });
    const b = await readUpload(key);
    if (!b) return new Response("Not found", { status: 404 });
    return send(key, b);
  }
  const [ins] = await db.select().from(schema.inspections).where(eq(schema.inspections.id, m.inspectionId));
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, ins.projectId));
  const allowed = (u.kind === "admin" && can(u.adminRole, "project")) || u.id === ins.inspectorId || ((u.id === p.ownerId || u.id === p.contractorId) && ins.status === "published");
  if (!allowed) return new Response("Not allowed", { status: 403 });
  const buf = await readUpload(key);
  if (!buf) return new Response("Not found", { status: 404 });
  return send(key, buf);
}
