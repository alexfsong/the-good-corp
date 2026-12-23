import { and, desc, eq, gt, gte, lte, ne, sql } from "drizzle-orm";
import { PAYOUT_CENTS, sharePrices, shareWorthCents, type ShareSide } from "./betting/shares";
import type { Db } from "./db";
import { game, holding, outcome, player, question } from "./db/schema";
import { inTransaction, type Tx } from "./db/transaction";
import { FRESH_FOR, HOUR, MAX_LINE_AGE } from "./odds/pace";
import { findQuestion, type Question } from "./questions";
import { enabledSports } from "./sports";

export type Order = {
  outcomeId: string;
  side: ShareSide;
  shares: number;
  /** The price of one share when the player looked. */
  priceCents: number;
};

export type TradeResult =
  | { ok: true; bankrollCents: number }
  | { ok: false; reason: "shares" | "closed" | "unavailable" | "stale" | "opposite" | "funds" }
  | { ok: false; reason: "moved"; priceCents: number; chance: number };

type Refusal = Extract<TradeResult, { ok: false }>;

export async function buyShares(
  db: Db,
  userId: string,
  order: Order,
  now = new Date(),
): Promise<TradeResult> {
  const { outcomeId, side, shares, priceCents } = order;
  const costCents = shares * priceCents;
  if (!isCount(shares) || !isCount(costCents)) return { ok: false, reason: "shares" };

  return inTransaction<TradeResult>(db, async (tx, fail) => {
    const refusal = await checkOffer(tx, order, "buy", now);
    if (refusal) return refusal;

    // One statement checks and spends, so two quick trades can't use the same money.
    const [paid] = await tx
      .update(player)
      .set({ bankrollCents: sql`${player.bankrollCents} - ${costCents}` })
      .where(and(eq(player.userId, userId), gte(player.bankrollCents, costCents)))
      .returning({ bankrollCents: player.bankrollCents });
    if (!paid) return { ok: false, reason: "funds" };

    // Holding both sides only locks in a loss.
    const [opposite] = await tx
      .select({ shares: holding.shares })
      .from(holding)
      .where(
        and(
          eq(holding.userId, userId),
          eq(holding.outcomeId, outcomeId),
          ne(holding.side, side),
          gt(holding.shares, 0),
        ),
      );
    if (opposite) return fail({ ok: false, reason: "opposite" });

    await tx
      .insert(holding)
      .values({ userId, outcomeId, side, shares, costCents, boughtAt: now })
      .onConflictDoUpdate({
        target: [holding.userId, holding.outcomeId, holding.side],
        set: {
          shares: sql`${holding.shares} + excluded.shares`,
          costCents: sql`${holding.costCents} + excluded.cost_cents`,
          boughtAt: now,
          closedAt: null,
        },
      });
    return { ok: true, bankrollCents: paid.bankrollCents };
  });
}

export async function sellShares(
  db: Db,
  userId: string,
  order: Order,
  now = new Date(),
): Promise<TradeResult> {
  const { outcomeId, side, shares, priceCents } = order;
  if (!isCount(shares)) return { ok: false, reason: "shares" };

  return inTransaction<TradeResult>(db, async (tx, fail) => {
    const refusal = await checkOffer(tx, order, "sell", now);
    if (refusal) return refusal;

    // Money first, like buying, so two trades at once take turns instead of deadlocking.
    const cashCents = shares * priceCents;
    const [paid] = await tx
      .update(player)
      .set({ bankrollCents: sql`${player.bankrollCents} + ${cashCents}` })
      .where(eq(player.userId, userId))
      .returning({ bankrollCents: player.bankrollCents });

    const isTheirs = and(
      eq(holding.userId, userId),
      eq(holding.outcomeId, outcomeId),
      eq(holding.side, side),
    );
    const [held] = await tx.select().from(holding).where(isTheirs).for("update");
    if (!held || held.shares < shares) return fail({ ok: false, reason: "shares" });

    // Selling some takes the same part of what they all cost.
    const costCents = Math.round((held.costCents * shares) / held.shares);
    await tx
      .update(holding)
      .set({
        shares: held.shares - shares,
        costCents: held.costCents - costCents,
        profitCents: held.profitCents + cashCents - costCents,
        closedAt: held.shares === shares ? now : null,
      })
      .where(isTheirs);
    return { ok: true, bankrollCents: paid.bankrollCents };
  });
}

/** Why this trade can't go through at the price the player saw, or null if it can. */
async function checkOffer(
  tx: Tx,
  { outcomeId, side, priceCents }: Order,
  action: "buy" | "sell",
  now: Date,
): Promise<Refusal | null> {
  const [row] = await tx
    .select({ question, outcome })
    .from(outcome)
    .innerJoin(question, eq(question.id, outcome.questionId))
    .where(eq(outcome.id, outcomeId))
    // The question can't be settled while a trade is going through.
    .for("share", { of: question });
  const details = row && findQuestion(row.question.id);
  if (!details) return { ok: false, reason: "unavailable" };
  if (row.question.status !== "open" || now >= details.closesAt) {
    return { ok: false, reason: "closed" };
  }
  const { chance, updatedAt } = row.outcome;
  if (!(await isCurrent(tx, details, updatedAt, now))) return { ok: false, reason: "stale" };

  const prices = sharePrices(chance);
  if (!prices) return { ok: false, reason: "unavailable" };
  const price = prices[side][action];
  // Never fill a trade at a price the player didn't see.
  return price === priceCents ? null : { ok: false, reason: "moved", priceCents: price, chance };
}

/**
 * The app takes the other side of every trade, so a price from before the latest
 * games would be free money. It counts if it's minutes old, or if the league
 * hasn't played since.
 */
async function isCurrent(
  tx: Tx,
  { sport }: Question,
  updatedAt: Date,
  now: Date,
): Promise<boolean> {
  const age = now.getTime() - updatedAt.getTime();
  if (age <= FRESH_FOR) return true;
  if (age > MAX_LINE_AGE) return false;
  if (!sport) return true;
  // We only know the schedule of leagues whose games we show.
  const league = enabledSports().find((s) => s.key === sport);
  if (!league) return false;
  const [latest] = await tx
    .select({ startsAt: game.startsAt })
    .from(game)
    .where(and(eq(game.sport, sport), lte(game.startsAt, now)))
    .orderBy(desc(game.startsAt))
    .limit(1);
  // An hour on top, for overtime and for bookmakers to react.
  const settled = (league.hoursToFinal + 1) * HOUR;
  return !latest || updatedAt.getTime() - latest.startsAt.getTime() >= settled;
}

/**
 * Pays $1 for every share that turned out right. "void" hands back what the
 * shares cost. Safe to run twice.
 */
export async function settleQuestion(
  db: Db,
  questionId: string,
  winnerId: string | "void",
  now = new Date(),
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const isVoid = winnerId === "void";
    if (!isVoid) {
      const [winner] = await tx
        .select({ id: outcome.id })
        .from(outcome)
        .where(and(eq(outcome.id, winnerId), eq(outcome.questionId, questionId)));
      if (!winner) return false;
    }
    // Only one run can move a question out of "open", so nobody gets paid twice.
    const [settled] = await tx
      .update(question)
      .set({ status: isVoid ? "void" : "settled", winnerId: isVoid ? null : winnerId, settledAt: now })
      .where(and(eq(question.id, questionId), eq(question.status, "open")))
      .returning({ id: question.id });
    if (!settled) return false;

    const held = await tx
      .select({ holding })
      .from(holding)
      .innerJoin(outcome, eq(outcome.id, holding.outcomeId))
      .where(and(eq(outcome.questionId, questionId), gt(holding.shares, 0)))
      .for("update", { of: holding });

    const owed = new Map<string, number>();
    for (const { holding: h } of held) {
      const isRight = (h.side === "yes") === (h.outcomeId === winnerId);
      const cashCents = isVoid ? h.costCents : isRight ? h.shares * PAYOUT_CENTS : 0;
      if (cashCents > 0) owed.set(h.userId, (owed.get(h.userId) ?? 0) + cashCents);
      await tx
        .update(holding)
        .set({
          shares: 0,
          costCents: 0,
          profitCents: h.profitCents + cashCents - h.costCents,
          closedAt: now,
        })
        .where(
          and(
            eq(holding.userId, h.userId),
            eq(holding.outcomeId, h.outcomeId),
            eq(holding.side, h.side),
          ),
        );
    }
    // A fixed order stops this from deadlocking with a game that settles at the same time.
    for (const [userId, amount] of [...owed].sort(([a], [b]) => (a < b ? -1 : 1))) {
      await tx
        .update(player)
        .set({ bankrollCents: sql`${player.bankrollCents} + ${amount}` })
        .where(eq(player.userId, userId));
    }
    return true;
  });
}

/** What all of someone's shares would sell for at the latest prices. */
export async function sharesWorthCents(db: Pick<Db, "select">, userId: string): Promise<number> {
  const rows = await db
    .select({ side: holding.side, shares: holding.shares, chance: outcome.chance })
    .from(holding)
    .innerJoin(outcome, eq(outcome.id, holding.outcomeId))
    .where(and(eq(holding.userId, userId), gt(holding.shares, 0)));
  return rows.reduce((total, h) => total + h.shares * shareWorthCents(h.side, h.chance), 0);
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}
