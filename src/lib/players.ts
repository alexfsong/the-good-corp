import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { STARTING_BANKROLL_CENTS } from "./bets";
import type { Db } from "./db";
import { player } from "./db/schema";

/** Gives a new account its paper money and invite link. Safe to call again. */
export async function ensurePlayer(db: Db, userId: string) {
  const find = () => db.select().from(player).where(eq(player.userId, userId));
  const [existing] = await find();
  if (existing) return existing;

  const inviteCode = randomBytes(9).toString("base64url");
  const [created] = await db
    .insert(player)
    .values({ userId, bankrollCents: STARTING_BANKROLL_CENTS, inviteCode })
    .onConflictDoNothing()
    .returning();
  return created ?? (await find())[0];
}
