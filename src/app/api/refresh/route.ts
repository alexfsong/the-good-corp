import { getAuth } from "@/lib/auth";
import { refreshEverything } from "@/lib/odds";

export const maxDuration = 60;

/** Open pages call this every minute. It only spends odds credits when an update is due. */
export async function POST(request: Request) {
  const session = await (await getAuth()).api.getSession({ headers: request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });
  return Response.json({ changed: await refreshEverything() });
}
