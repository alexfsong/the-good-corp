import { and, eq, gt, inArray, isNull, like, lt, lte, or, sql } from "drizzle-orm";
import type { FinalScore } from "../betting/types";
import { settleGame } from "../bets";
import type { Db } from "../db";
import { bet, feed, game, holding, line, outcome, question, quota } from "../db/schema";
import { openQuestions, storedId, type Question } from "../questions";
import type { Sport } from "../sports";
import { settleQuestion } from "../trades";
import { consensusChances } from "./chances";
import { consensusLines } from "./consensus";
import {
  HOUR,
  shouldCheckPrice,
  shouldFetchOdds,
  shouldFetchQuestion,
  shouldFetchScores,
  type Quota,
} from "./pace";
import { SAMPLE_PREFIX } from "./sample";
import { lastFetchedBy, type Credits, type OddsSource, type ScoreEvent } from "./source";
import { OddsApiError } from "./the-odds-api";

/** A refresh that takes longer than this has died, so someone else may try. */
const LOCK_MS = 60_000;
/** Wait after a failure before trying again. */
const RETRY_MS = 5 * 60_000;
/** Scores are only available for three days. A game still ungraded after four gets refunded. */
const VOID_AFTER = 96 * HOUR;
/** Prices for something decided this long after a question closes belong to the next season. */
const SEASON_SLACK = 30 * 24 * HOUR;

type Context = { db: Db; source: OddsSource; sports: Sport[]; now?: Date };

/** "skipped" means it wasn't due yet, or someone else is already on it. */
export type RefreshResult = "updated" | "failed" | "skipped";

/** Refreshes one sport's odds if it's due. */
export async function refreshOdds(context: Context, sport: Sport): Promise<RefreshResult> {
  return runIfDue(context, `odds:${sport.key}`, shouldFetchOdds, (now) =>
    syncOdds(context, sport, now),
  );
}

/** Grades one sport if it has a finished game with open bets. */
export async function refreshScores(context: Context, sport: Sport): Promise<RefreshResult> {
  if (!(await hasGameToGrade(context.db, sport, context.now ?? new Date()))) return "skipped";
  return runIfDue(context, `scores:${sport.key}`, shouldFetchScores, (now) =>
    syncScores(context, sport, now),
  );
}

/** Refreshes one question's prices if they're due. */
export async function refreshQuestion(context: Context, item: Question): Promise<RefreshResult> {
  return runQuestion(context, item, shouldFetchQuestion);
}

/** Refreshes them right before a trade, unless credits are short. */
export async function checkPrice(context: Context, item: Question): Promise<RefreshResult> {
  return runQuestion(context, item, shouldCheckPrice);
}

async function runQuestion(context: Context, item: Question, isDue: IsDue): Promise<RefreshResult> {
  const now = context.now ?? new Date();
  if (now >= item.closesAt) return "skipped";
  const [stored] = await context.db
    .select({ status: question.status })
    .from(question)
    .where(eq(question.id, storedId(item, context.source.isSample)));
  if (stored && stored.status !== "open") return "skipped";
  return runIfDue(context, `question:${item.id}`, isDue, (startedAt) =>
    syncQuestion(context, item, startedAt),
  );
}

async function syncQuestion({ db, source }: Context, item: Question, now: Date) {
  const { events, credits } = await source.fetchOutrights(item.key);
  // Next season's prices can show up under the same key before this one is settled.
  const latest = item.closesAt.getTime() + SEASON_SLACK;
  const event = events.find((e) => e.startsAt.getTime() < latest);
  const chances = consensusChances(event?.bookmakers ?? []);
  // Bookmakers sometimes close everything for a while. The old prices stay up, too old to trade on.
  if (chances.length === 0) return credits;

  const questionId = storedId(item, source.isSample);
  await db.transaction(async (tx) => {
    await tx.insert(question).values({ id: questionId }).onConflictDoNothing();
    await tx
      .insert(outcome)
      .values(
        chances.map(({ key, name, chance }) => ({
          id: `${questionId}:${key}`,
          questionId,
          name,
          chance,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: outcome.id,
        set: { chance: sql`excluded.chance`, updatedAt: now },
      });
    await tx
      .update(outcome)
      .set({ chance: 0, updatedAt: now })
      .where(and(eq(outcome.questionId, questionId), lt(outcome.updatedAt, now)));
  });
  return credits;
}

async function syncOdds({ db, source }: Context, sport: Sport, now: Date) {
  const { events, credits } = await source.fetchOdds(sport.key);
  // Games already underway come back with live prices. We only take bets before the start.
  const upcoming = events.filter((event) => event.startsAt > now);
  if (!source.isSample) await refundSamples(db, now);

  await db.transaction(async (tx) => {
    const known = upcoming.length
      ? await tx
          .select()
          .from(game)
          .where(inArray(game.id, upcoming.map((event) => event.id)))
      : [];
    const knownById = new Map(known.map((g) => [g.id, g]));

    for (const event of upcoming) {
      const existing = knownById.get(event.id);
      if (existing && existing.status !== "scheduled") continue;
      // Neutral-site games sometimes swap home and away. Open bets are tied to
      // the sides we first saw, so keep those.
      const { homeTeam, awayTeam } = existing ?? event;

      await tx
        .insert(game)
        .values({ id: event.id, sport: sport.key, homeTeam, awayTeam, startsAt: event.startsAt })
        .onConflictDoUpdate({ target: game.id, set: { startsAt: event.startsAt } });

      const lines = consensusLines({ homeTeam, awayTeam, bookmakers: event.bookmakers });
      if (lines.length === 0) continue;
      await tx
        .insert(line)
        .values(lines.map((l) => ({ ...l, gameId: event.id, updatedAt: now })))
        .onConflictDoUpdate({
          target: [line.gameId, line.market, line.side],
          set: {
            point: sql`excluded.point`,
            price: sql`excluded.price`,
            fairProb: sql`excluded.fair_prob`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    // Anything the bookmakers took down is no longer on offer.
    await tx.delete(line).where(
      and(
        lt(line.updatedAt, now),
        inArray(
          line.gameId,
          tx
            .select({ id: game.id })
            .from(game)
            .where(and(eq(game.sport, sport.key), gt(game.startsAt, now))),
        ),
      ),
    );
  });
  return credits;
}

async function syncScores({ db, source }: Context, sport: Sport, now: Date) {
  const { events, credits } = await source.fetchScores(sport.key);
  const results = new Map(events.map((event) => [event.id, event]));

  const started = await db
    .select()
    .from(game)
    .where(
      and(eq(game.sport, sport.key), eq(game.status, "scheduled"), lte(game.startsAt, now)),
    );

  for (const g of started) {
    const result = results.get(g.id);
    const final = result && finalScore(result, g);
    if (final) {
      await settleGame(db, g.id, final, now);
    } else if (now.getTime() - g.startsAt.getTime() > VOID_AFTER) {
      await settleGame(db, g.id, "void", now);
    }
  }
  return credits;
}

function finalScore(
  result: ScoreEvent,
  stored: { homeTeam: string; awayTeam: string },
): FinalScore | null {
  if (!result.completed || !result.scores) return null;
  const homeScore = result.scores[stored.homeTeam] ?? result.scores[result.homeTeam];
  const awayScore = result.scores[stored.awayTeam] ?? result.scores[result.awayTeam];
  if (homeScore === undefined || awayScore === undefined) return null;
  return { homeScore, awayScore };
}

/** After switching from samples to real odds, hand back any paper money left on them. */
async function refundSamples(db: Db, now: Date) {
  const games = await db
    .selectDistinct({ id: bet.gameId })
    .from(bet)
    .where(and(like(bet.gameId, `${SAMPLE_PREFIX}%`), eq(bet.status, "open")));
  for (const { id } of games) await settleGame(db, id, "void", now);
  const questions = await db
    .selectDistinct({ id: outcome.questionId })
    .from(holding)
    .innerJoin(outcome, eq(outcome.id, holding.outcomeId))
    .where(and(like(outcome.questionId, `${SAMPLE_PREFIX}%`), gt(holding.shares, 0)));
  for (const { id } of questions) await settleQuestion(db, id, "void", now);
}

async function hasGameToGrade(db: Db, sport: Sport, now: Date): Promise<boolean> {
  const finishedBy = new Date(now.getTime() - sport.hoursToFinal * HOUR);
  const [row] = await db
    .select({ id: bet.id })
    .from(bet)
    .innerJoin(game, eq(game.id, bet.gameId))
    .where(
      and(
        eq(bet.status, "open"),
        eq(game.sport, sport.key),
        eq(game.status, "scheduled"),
        lte(game.startsAt, finishedBy),
      ),
    )
    .limit(1);
  return row !== undefined;
}

type IsDue = (input: {
  quota: Quota | null;
  sports: number;
  questions: number;
  lastFetchedAt: Date | null;
  now: Date;
}) => boolean;

/** Runs a paid job at most once per interval, even with many visitors arriving together. */
async function runIfDue(
  { db, source, sports, now = new Date() }: Context,
  key: string,
  isDue: IsDue,
  job: (now: Date) => Promise<Credits | null>,
): Promise<RefreshResult> {
  const [current] = await db.select().from(feed).where(eq(feed.key, key));
  const input = {
    quota: await readQuota(db),
    sports: sports.length,
    questions: openQuestions(now).length,
    now,
  };
  if (current?.lockedUntil && current.lockedUntil > now) return "skipped";
  if (!isDue({ ...input, lastFetchedAt: lastFetchedBy(source, current) })) return "skipped";

  const lockedUntil = new Date(now.getTime() + LOCK_MS);
  const [claimed] = await db
    .insert(feed)
    .values({ key, lockedUntil })
    .onConflictDoUpdate({
      target: feed.key,
      set: { lockedUntil },
      setWhere: or(isNull(feed.lockedUntil), lte(feed.lockedUntil, now)),
    })
    .returning();
  if (!claimed) return "skipped";
  // Someone may have finished a refresh between our first look and taking the lock.
  if (!isDue({ ...input, lastFetchedAt: lastFetchedBy(source, claimed) })) {
    await db.update(feed).set({ lockedUntil: null }).where(eq(feed.key, key));
    return "skipped";
  }

  try {
    const credits = await job(now);
    if (credits) await saveQuota(db, credits, now);
    await db
      .update(feed)
      .set({ fetchedAt: now, sample: source.isSample, lockedUntil: null, error: null })
      .where(eq(feed.key, key));
    return "updated";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`${key} failed: ${message}`);
    if (error instanceof OddsApiError && error.kind === "credits") {
      await saveQuota(db, { remaining: 0, used: input.quota?.used ?? 0 }, now);
    }
    await db
      .update(feed)
      .set({ lockedUntil: new Date(now.getTime() + RETRY_MS), error: message.slice(0, 500) })
      .where(eq(feed.key, key));
    return "failed";
  }
}

async function readQuota(db: Db): Promise<Quota | null> {
  const [row] = await db.select().from(quota).where(eq(quota.id, 1));
  return row ?? null;
}

async function saveQuota(db: Db, credits: Credits, now: Date) {
  const values = { ...credits, checkedAt: now };
  await db
    .insert(quota)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: quota.id, set: values });
}
