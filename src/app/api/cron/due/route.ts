import { dueScan } from "@/domain/reports";
import { autoArchive } from "@/domain/agreements";
import { closeStale } from "@/domain/support";

/* Daily due-date alerts. Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const sent = await dueScan();
  await autoArchive(); // daily copy of new reports, photos and receipts to the archive, when connected
  const closed = await closeStale(); // resolved support tickets nobody reopened
  return Response.json({ sent, closed });
}
