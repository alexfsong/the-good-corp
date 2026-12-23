import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  like,
  lt,
  ne,
  notLike,
  or,
  sql,
} from "drizzle-orm";
import { openStakeCents } from "./bets";
import { ballKnowledge, MIN_RANKED_PICKS, type PickStats } from "./betting/score";
import type { ShareSide } from "./betting/shares";
import type { Line, Market, Side } from "./betting/types";
import type { Db } from "./db";
import {
  bet,
  feed,
  game,
  holding,
  line,
  outcome,
  player,
  question,
  user,
  type BetStatus,
} from "./db/schema";
import { listFriends, toPerson, type Person } from "./friends";
import { HOUR, MAX_LINE_AGE } from "./odds/pace";
import { SAMPLE_PREFIX } from "./odds/sample";
import { lastFetchedBy, type OddsSource } from "./odds/source";
import { findQuestion, QUESTIONS, storedId, type Question } from "./questions";
import { sharesWorthCents } from "./trades";

/** How far ahead the board looks. Books post lines weeks early that nobody needs yet. */
const BOARD_WINDOW = 8 * 24 * HOUR;

export type Pick = {
  id: string;
  person: Person;
  gameId: string;
  market: Market;
  side: Side;
  point: number | null;
  price: number;
  stakeCents: number;
};

export type BoardGame = {
  id: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  startsAt: Date;
  lines: Line[];
  yours: Pick[];
  friends: Pick[];
};

/** This source's upcoming games in one sport, with current lines and picks by you and your friends. */
export async function getBoard(
  db: Db,
  viewer: Person,
  sportKey: string,
  source: OddsSource,
  now: Date,
): Promise<BoardGame[]> {
  const games = await db
    .select()
    .from(game)
    .where(
      and(
        eq(game.sport, sportKey),
        eq(game.status, "scheduled"),
        (source.isSample ? like : notLike)(game.id, `${SAMPLE_PREFIX}%`),
        gt(game.startsAt, now),
        lt(game.startsAt, new Date(now.getTime() + BOARD_WINDOW)),
      ),
    )
    .orderBy(asc(game.startsAt), asc(game.id));
  if (games.length === 0) return [];

  const gameIds = games.map((g) => g.id);
  const people = [viewer, ...(await listFriends(db, viewer.id))];
  const [lines, picks] = await Promise.all([
    db
      .select()
      .from(line)
      .where(
        and(
          inArray(line.gameId, gameIds),
          gt(line.updatedAt, new Date(now.getTime() - MAX_LINE_AGE)),
        ),
      ),
    db
      .select()
      .from(bet)
      .where(and(inArray(bet.gameId, gameIds), inArray(bet.userId, people.map((p) => p.id))))
      .orderBy(asc(bet.placedAt)),
  ]);

  const byId = new Map(people.map((p) => [p.id, p]));
  const linesByGame = Map.groupBy(lines, (l) => l.gameId);
  const picksByGame = Map.groupBy(
    picks.map((b): Pick => ({ ...b, person: byId.get(b.userId)! })),
    (pick) => pick.gameId,
  );

  return games
    .map((g) => {
      const all = picksByGame.get(g.id) ?? [];
      return {
        ...g,
        lines: linesByGame.get(g.id) ?? [],
        yours: all.filter((p) => p.person.id === viewer.id),
        friends: all.filter((p) => p.person.id !== viewer.id),
      };
    })
    .filter((g) => g.lines.length > 0 || g.yours.length > 0 || g.friends.length > 0);
}

/** When this sport's odds last came in from this source, and whether the latest try failed. */
export async function getOddsStatus(
  db: Db,
  sportKey: string,
  source: OddsSource,
): Promise<{ fetchedAt: Date | null; failed: boolean }> {
  const [row] = await db.select().from(feed).where(eq(feed.key, `odds:${sportKey}`));
  return { fetchedAt: lastFetchedBy(source, row), failed: Boolean(row?.error) };
}

export type PickWithGame = Pick & {
  status: BetStatus;
  payoutCents: number | null;
  placedAt: Date;
  settledAt: Date | null;
  game: {
    sport: string;
    homeTeam: string;
    awayTeam: string;
    startsAt: Date;
    homeScore: number | null;
    awayScore: number | null;
  };
};

/** Picks by these people, newest first. */
export async function getPicks(
  db: Db,
  userIds: string[],
  options: { limit: number; open?: boolean },
): Promise<PickWithGame[]> {
  if (userIds.length === 0) return [];
  const isOpen = eq(bet.status, "open");
  const rows = await db
    .select({
      bet,
      game,
      person: { id: user.id, username: user.username, displayUsername: user.displayUsername },
    })
    .from(bet)
    .innerJoin(game, eq(game.id, bet.gameId))
    .innerJoin(user, eq(user.id, bet.userId))
    .where(
      and(
        inArray(bet.userId, userIds),
        options.open === undefined ? undefined : options.open ? isOpen : sql`not ${isOpen}`,
      ),
    )
    // Open picks by what's on next, everything else by what happened last.
    .orderBy(
      ...(options.open
        ? [asc(game.startsAt), asc(bet.placedAt)]
        : options.open === false
          ? [desc(bet.settledAt), desc(bet.placedAt)]
          : [desc(bet.placedAt)]),
    )
    .limit(options.limit);
  return rows.map((row) => ({ ...row.bet, person: toPerson(row.person), game: row.game }));
}

export type Shares = {
  person: Person;
  outcomeId: string;
  name: string;
  /** Chance of winning at the latest prices. Zero once bookmakers stop offering it. */
  chance: number;
  question: Question;
  side: ShareSide;
  shares: number;
  costCents: number;
  profitCents: number;
  boughtAt: Date;
  closedAt: Date | null;
  /** How the last of them went. Null while they still have some. */
  ending: "sold" | "paid" | "void" | null;
};

/** Shares these people have or had, latest first. */
export async function getShares(
  db: Db,
  userIds: string[],
  options: { limit: number; open?: boolean },
): Promise<Shares[]> {
  if (userIds.length === 0) return [];
  const isOpen = gt(holding.shares, 0);
  const rows = await db
    .select({
      holding,
      outcome,
      question,
      person: { id: user.id, username: user.username, displayUsername: user.displayUsername },
    })
    .from(holding)
    .innerJoin(outcome, eq(outcome.id, holding.outcomeId))
    .innerJoin(question, eq(question.id, outcome.questionId))
    .innerJoin(user, eq(user.id, holding.userId))
    .where(
      and(
        inArray(holding.userId, userIds),
        options.open === undefined ? undefined : options.open ? isOpen : sql`not ${isOpen}`,
      ),
    )
    .orderBy(desc(options.open === false ? holding.closedAt : holding.boughtAt))
    .limit(options.limit);
  return rows.flatMap((row) => {
    const details = findQuestion(row.question.id);
    if (!details) return [];
    const { closedAt } = row.holding;
    const heldToTheEnd = closedAt && closedAt.getTime() === row.question.settledAt?.getTime();
    return {
      ...row.holding,
      person: toPerson(row.person),
      name: row.outcome.name,
      chance: row.outcome.chance,
      question: details,
      ending: !closedAt
        ? null
        : !heldToTheEnd
          ? "sold"
          : row.question.status === "void"
            ? "void"
            : "paid",
    };
  });
}

/** Bets and shares together: the latest first, or the latest to finish. */
export async function getActivity(
  db: Db,
  userIds: string[],
  { limit, finished }: { limit: number; finished?: boolean },
): Promise<(PickWithGame | Shares)[]> {
  const options = { limit, open: finished ? false : undefined };
  const [picks, shares] = await Promise.all([
    getPicks(db, userIds, options),
    getShares(db, userIds, options),
  ]);
  const time = (item: PickWithGame | Shares) => {
    if ("game" in item) return (finished && item.settledAt) || item.placedAt;
    return (finished && item.closedAt) || item.boughtAt;
  };
  return [...picks, ...shares].sort((a, b) => +time(b) - +time(a)).slice(0, limit);
}

/** How long a question stays up after it's settled. */
const SETTLED_WINDOW = 14 * 24 * HOUR;

export type QuestionCard = {
  /** The stored id. */
  id: string;
  question: Question;
  status: "open" | "settled" | "void";
  /** The name of the winner, once it's settled. */
  winner: string | null;
  settledAt: Date | null;
  /** When the prices are from. Null until the first ones arrive. */
  updatedAt: Date | null;
  failed: boolean;
  /** Likeliest first. */
  outcomes: { id: string; name: string; chance: number; yours: Shares | null }[];
  friends: Shares[];
};

/** Every question that's open or just settled, with this source's prices and your and your friends' shares. */
export async function getQuestions(
  db: Db,
  viewer: Person,
  source: OddsSource,
  now: Date,
): Promise<QuestionCard[]> {
  const ids = QUESTIONS.map((q) => storedId(q, source.isSample));
  const friends = await listFriends(db, viewer.id);
  const [stored, outcomes, feeds, yours, theirs] = await Promise.all([
    db.select().from(question).where(inArray(question.id, ids)),
    db
      .select()
      .from(outcome)
      .where(inArray(outcome.questionId, ids))
      .orderBy(desc(outcome.chance), asc(outcome.name)),
    db.select().from(feed).where(like(feed.key, "question:%")),
    getShares(db, [viewer.id], { limit: 500, open: true }),
    getShares(db, friends.map((f) => f.id), { limit: 500, open: true }),
  ]);

  return QUESTIONS.flatMap((details): QuestionCard[] => {
    const id = storedId(details, source.isSample);
    const row = stored.find((q) => q.id === id);
    const isOver = row?.settledAt && now.getTime() - row.settledAt.getTime() > SETTLED_WINDOW;
    if (isOver || (!row && now >= details.closesAt)) return [];

    const names = outcomes.filter((o) => o.questionId === id);
    return [
      {
        id,
        question: details,
        status: row?.status ?? "open",
        winner: names.find((o) => o.id === row?.winnerId)?.name ?? null,
        settledAt: row?.settledAt ?? null,
        updatedAt: names[0]?.updatedAt ?? null,
        failed: Boolean(feeds.find((f) => f.key === `question:${details.id}`)?.error),
        outcomes: names.map((o) => ({
          ...o,
          yours: yours.find((s) => s.outcomeId === o.id) ?? null,
        })),
        friends: theirs.filter((s) => names.some((o) => o.id === s.outcomeId)),
      },
    ];
  });
}

/** Made or lost so far on shares sold or paid out, for everyone who has any. */
async function getShareProfits(db: Db, userIds: string[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: holding.userId, cents: sql`sum(${holding.profitCents})`.mapWith(Number) })
    .from(holding)
    .where(
      and(
        inArray(holding.userId, userIds),
        or(isNotNull(holding.closedAt), ne(holding.profitCents, 0)),
      ),
    )
    .groupBy(holding.userId);
  return new Map(rows.map((row) => [row.userId, row.cents]));
}

export type Record = PickStats & { pushes: number; profitCents: number; score: number };

function toRecord(row: {
  graded: number;
  wins: number;
  pushes: number;
  expected: number;
  variance: number;
  profitCents: number;
}): Record {
  return { ...row, score: ballKnowledge(row) };
}

export const EMPTY_RECORD = toRecord({
  graded: 0,
  wins: 0,
  pushes: 0,
  expected: 0,
  variance: 0,
  profitCents: 0,
});

/** Win-loss records per person and sport, straight from their picks. */
async function getRecordRows(db: Db, userIds: string[]) {
  if (userIds.length === 0) return [];
  const graded = sql`${bet.status} in ('won', 'lost')`;
  const number = (query: ReturnType<typeof sql>) => sql`coalesce(${query}, 0)`.mapWith(Number);
  return db
    .select({
      userId: bet.userId,
      sport: game.sport,
      graded: number(sql`count(*) filter (where ${graded})`),
      wins: number(sql`count(*) filter (where ${bet.status} = 'won')`),
      pushes: number(sql`count(*) filter (where ${bet.status} = 'push')`),
      expected: number(sql`sum(${bet.fairProb}) filter (where ${graded})`),
      variance: number(sql`sum(${bet.fairProb} * (1 - ${bet.fairProb})) filter (where ${graded})`),
      profitCents: number(
        sql`sum(${bet.payoutCents} - ${bet.stakeCents}) filter (where ${bet.status} <> 'open')`,
      ),
    })
    .from(bet)
    .innerJoin(game, eq(game.id, bet.gameId))
    .where(inArray(bet.userId, userIds))
    .groupBy(bet.userId, game.sport);
}

function sum(rows: Awaited<ReturnType<typeof getRecordRows>>): Record {
  return toRecord(
    rows.reduce(
      (total, row) => ({
        graded: total.graded + row.graded,
        wins: total.wins + row.wins,
        pushes: total.pushes + row.pushes,
        expected: total.expected + row.expected,
        variance: total.variance + row.variance,
        profitCents: total.profitCents + row.profitCents,
      }),
      { graded: 0, wins: 0, pushes: 0, expected: 0, variance: 0, profitCents: 0 },
    ),
  );
}

export type Standing = { person: Person; record: Record; rank: number | null };

/**
 * You and your friends. Knowledge ranks only people with enough graded picks,
 * and lists the rest below by how close they are. Shares count toward profit
 * across all sports.
 */
export async function getLeaderboard(
  db: Db,
  viewer: Person,
  options: { sport?: string; by: "knowledge" | "profit" },
): Promise<Standing[]> {
  const people = [viewer, ...(await listFriends(db, viewer.id))];
  const ids = people.map((p) => p.id);
  const [rows, shares] = await Promise.all([
    getRecordRows(db, ids),
    getShareProfits(db, options.sport ? [] : ids),
  ]);
  const standings = people.map((person) => {
    const record = sum(
      rows.filter((r) => r.userId === person.id && (!options.sport || r.sport === options.sport)),
    );
    const profitCents = record.profitCents + (shares.get(person.id) ?? 0);
    return {
      person: { id: person.id, username: person.username },
      record: { ...record, profitCents },
    };
  });

  const isRanked = ({ person, record }: { person: Person; record: Record }) =>
    options.by === "knowledge"
      ? record.graded >= MIN_RANKED_PICKS
      : record.graded > 0 || shares.has(person.id);
  const value = ({ record }: { record: Record }) =>
    options.by === "knowledge" ? record.score : record.profitCents;
  standings.sort(
    (a, b) =>
      Number(isRanked(b)) - Number(isRanked(a)) ||
      (isRanked(a) ? value(b) - value(a) : 0) ||
      b.record.graded - a.record.graded ||
      a.person.username.localeCompare(b.person.username),
  );

  let rank = 0;
  return standings.map((standing, index) => {
    if (!isRanked(standing)) return { ...standing, rank: null };
    // Equal values share a rank.
    if (index === 0 || value(standings[index - 1]) !== value(standing)) rank = index + 1;
    return { ...standing, rank };
  });
}

export type Profile = {
  bankrollCents: number;
  /** Open bets, and what their shares would sell for. */
  inPlayCents: number;
  restarts: number;
  /** Profit includes shares. */
  overall: Record;
  bySport: { sport: string; record: Record }[];
};

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const [rows, [money], stakes, shares, shareProfits] = await Promise.all([
    getRecordRows(db, [userId]),
    db.select().from(player).where(eq(player.userId, userId)),
    openStakeCents(db, userId),
    sharesWorthCents(db, userId),
    getShareProfits(db, [userId]),
  ]);
  const overall = sum(rows);
  return {
    bankrollCents: money?.bankrollCents ?? 0,
    inPlayCents: stakes + shares,
    restarts: money?.restarts ?? 0,
    overall: {
      ...overall,
      profitCents: overall.profitCents + (shareProfits.get(userId) ?? 0),
    },
    bySport: rows
      .filter((row) => row.graded > 0)
      .map((row) => ({ sport: row.sport, record: sum([row]) }))
      .sort((a, b) => b.record.graded - a.record.graded),
  };
}
