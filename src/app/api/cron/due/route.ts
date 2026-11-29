import { dueScan } from "@/domain/reports";

/* Daily due-date alerts. Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  return Response.json({ sent: await dueScan() });
}
