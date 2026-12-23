import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth";
import { getDb } from "./db";
import { ensurePlayer } from "./players";

export type Viewer = {
  id: string;
  username: string;
  bankrollCents: number;
  restarts: number;
  inviteCode: string;
  /** Admins say who won, which pays everyone's shares. */
  isAdmin: boolean;
};

/** The signed-in player, or null. Looked up once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const requestHeaders = await headers();
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const { user } = session;
  const player = await ensurePlayer(await getDb(), user.id);
  return {
    id: user.id,
    username: user.displayUsername ?? user.username ?? user.name,
    bankrollCents: player.bankrollCents,
    restarts: player.restarts,
    inviteCode: player.inviteCode,
    // The login name, since only that is unique.
    isAdmin: isAdmin(user.username),
  };
});

export async function requireViewer(): Promise<Viewer> {
  return (await getViewer()) ?? redirect("/login");
}

/** ADMINS lists usernames, such as "alex,sam". */
function isAdmin(username: string | null | undefined): boolean {
  const admins = process.env.ADMINS?.split(",").map((name) => name.trim().toLowerCase());
  return Boolean(username && admins?.includes(username.toLowerCase()));
}
