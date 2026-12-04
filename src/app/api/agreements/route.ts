import { agreementFile } from "@/domain/agreements";
import { UserError } from "@/lib/errors";
import { currentUser } from "@/lib/session";

/* Agreement PDF: ?project=<id>&v=<version>. Without v, the latest version (or a draft before all parties have accepted).
   The project's owner and contractor, and every admin, can download it. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, id = q.get("project") ?? "", v = q.get("v");
  if (!/^[0-9a-f-]{36}$/i.test(id) || (v && !/^\d{1,4}$/.test(v))) return new Response("Bad request", { status: 400 });
  try {
    const { body, name } = await agreementFile(await currentUser(), id, v ? Number(v) : undefined);
    return new Response(new Uint8Array(body), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof UserError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
