import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { gradeBet, settledPayoutCents } from "./betting/grade";
import type { FinalScore, Market, Side } from "./betting/types";
import type { Db } from "./db";
import { bet, game, line, player } from "./db/schema";
import { MAX_LINE_AGE } from "./odds/pace";

export const STARTING_BANKROLL_CENTS = 100_000;
export const MIN_STAKE_CENTS = 100;
/** Below this, counting open bets, a player can start over. */
export const BROKE_BELOW_CENTS = 10_000;

export type Offer = {
  gameId: string;
  market: Market;
  side: Side;
  /** The number and price the player was shown. */
  point: number | null;
  price: number;
};

export type PlaceBetResult =
  | { ok: true; bankrollCents: number }
  | { ok: false; reason: "stake" | "started" | "unavailable" | "duplicate" | "funds" }
  | { ok: false; reason: "moved"; point: number | null; price: number; fairProb: number };

export async function placeBet(
  db: Db,
  userId: string,
  offer: Offer & { stakeCents: number },
  now = new Date(),
): Promise<PlaceBetResult> {
  const { gameId, market, side, stakeCents } = offer;
  // Whole dollars keep stakes easy to compare.
  if (!Number.isSafeInteger(stakeCents) || stakeCents < MIN_STAKE_CENTS || stakeCents % 100) {
    return { ok: false, reason: "stake" };
  }

  return inTransaction(db, async (tx, fail) => {
    const [row] = await tx
      .select({ game, line })
      .from(game)
      .leftJoin(
        line,
        and(eq(line.gameId, game.id), eq(line.market, market), eq(line.side, side)),
      )
      .where(eq(game.id, gameId));

    if (!row) return { ok: false, reason: "unavailable" };
    if (row.game.status !== "scheduled" || row.game.startsAt <= now) {
      return { ok: false, reason: "started" };
    }
    const current = row.line;
    if (!current || now.getTime() - current.updatedAt.getTime() > MAX_LINE_AGE) {
      return { ok: false, reason: "unavailable" };
    }
    // Never fill a bet at odds the player didn't see.
    if (current.point !== offer.point || current.price !== offer.price) {
      const { point, price, fairProb } = current;
      return { ok: false, reason: "moved", point, price, fairProb };
    }

    const [placed] = await tx
      .insert(bet)
      .values({
        id: crypto.randomUUID(),
        userId,
        gameId,
        market,
        side,
        point: current.point,
        price: current.price,
        fairProb: current.fairProb,
        stakeCents,
        placedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: bet.id });
    if (!placed) return { ok: false, reason: "duplicate" };

    // One statement checks and spends, so two quick bets can't use the same money.
    const [paid] = await tx
      .update(player)
      .set({ bankrollCents: sql`${player.bankrollCents} - ${stakeCents}` })
      .where(and(eq(player.userId, userId), gte(player.bankrollCents, stakeCents)))
      .returning({ bankrollCents: player.bankrollCents });
    if (!paid) return fail({ ok: false, reason: "funds" });

    return { ok: true, bankrollCents: paid.bankrollCents };
  });
}

/** Grades every open bet on a game and pays out. Safe to run twice. */
export async function settleGame(
  db: Db,
  gameId: string,
  outcome: FinalScore | "void",
  now = new Date(),
): Promise<number> {
  return db.transaction(async (tx) => {
    // Only one run can move a game out of "scheduled", so nobody gets paid twice.
    const [settled] = await tx
      .update(game)
      .set(
        outcome === "void"
          ? { status: "void", settledAt: now }
          : { status: "final", settledAt: now, ...outcome },
      )
      .where(and(eq(game.id, gameId), eq(game.status, "scheduled")))
      .returning({ id: game.id });
    if (!settled) return 0;

    const open = await tx
      .select()
      .from(bet)
      .where(and(eq(bet.gameId, gameId), eq(bet.status, "open")))
      .for("update");

    // Bets with the same result and payout share one update.
    const groups = new Map<string, { status: "won" | "lost" | "push" | "void"; payoutCents: number; ids: string[] }>();
    const owed = new Map<string, number>();
    for (const b of open) {
      const status = outcome === "void" ? "void" : gradeBet(b, outcome);
      const payoutCents = settledPayoutCents(status, b.stakeCents, b.price);
      const key = `${status}:${payoutCents}`;
      const group = groups.get(key) ?? { status, payoutCents, ids: [] };
      group.ids.push(b.id);
      groups.set(key, group);
      if (payoutCents > 0) owed.set(b.userId, (owed.get(b.userId) ?? 0) + payoutCents);
    }

    for (const { status, payoutCents, ids } of groups.values()) {
      await tx
        .update(bet)
        .set({ status, payoutCents, settledAt: now })
        .where(inArray(bet.id, ids));
    }
    // A fixed order stops two games settling at once from deadlocking.
    for (const [userId, amount] of [...owed].sort(([a], [b]) => (a < b ? -1 : 1))) {
      await tx
        .update(player)
        .set({ bankrollCents: sql`${player.bankrollCents} + ${amount}` })
        .where(eq(player.userId, userId));
    }
    return open.length;
  });
}

export function isBroke(bankrollCents: number, openStakeCents: number): boolean {
  return bankrollCents + openStakeCents < BROKE_BELOW_CENTS;
}

/** Gives a broke player a fresh bankroll. Their record and score stay. */
export async function startOver(db: Db, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ bankrollCents: player.bankrollCents })
      .from(player)
      .where(eq(player.userId, userId))
      .for("update");
    if (!row || !isBroke(row.bankrollCents, await openStakeCents(tx, userId))) return false;
    await tx
      .update(player)
      .set({ bankrollCents: STARTING_BANKROLL_CENTS, restarts: sql`${player.restarts} + 1` })
      .where(eq(player.userId, userId));
    return true;
  });
}

export async function openStakeCents(db: Pick<Db, "select">, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${bet.stakeCents}), 0)` })
    .from(bet)
    .where(and(eq(bet.userId, userId), eq(bet.status, "open")));
  return Number(row.total);
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Runs a transaction where `fail` undoes everything and returns its value. */
async function inTransaction<T>(
  db: Db,
  run: (tx: Tx, fail: (value: T) => never) => Promise<T>,
): Promise<T> {
  class Undo extends Error {
    constructor(readonly value: T) {
      super("Transaction undone");
    }
  }
  try {
    return await db.transaction((tx) =>
      run(tx, (value) => {
        throw new Undo(value);
      }),
    );
  } catch (error) {
    if (error instanceof Undo) return error.value;
    throw error;
  }
}
