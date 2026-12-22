import { refreshEverything } from "@/lib/odds";

export const maxDuration = 60;

/**
 * Daily catch-up, scheduled in vercel.json, so games get graded even if nobody
 * opens the app. Vercel sends CRON_SECRET with the request.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  await refreshEverything();
  return Response.json({ ok: true });
}
