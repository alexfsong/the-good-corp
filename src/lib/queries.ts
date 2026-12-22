import { and, asc, desc, eq, gt, inArray, like, lt, notLike, sql } from "drizzle-orm";
import { ballKnowledge, MIN_RANKED_PICKS, type PickStats } from "./betting/score";
import type { Line, Market, Side } from "./betting/types";
import type { Db } from "./db";
import { bet, feed, game, line, player, user, type BetStatus } from "./db/schema";
import { listFriends, toPerson, type Person } from "./friends";
import { HOUR, MAX_LINE_AGE } from "./odds/pace";
import { SAMPLE_PREFIX } from "./odds/sample";
import { lastFetchedBy, type OddsSource } from "./odds/source";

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
 * and lists the rest below by how close they are.
 */
export async function getLeaderboard(
  db: Db,
  viewer: Person,
  options: { sport?: string; by: "knowledge" | "profit" },
): Promise<Standing[]> {
  const people = [viewer, ...(await listFriends(db, viewer.id))];
  const rows = await getRecordRows(db, people.map((p) => p.id));
  const standings = people.map((person) => ({
    person: { id: person.id, username: person.username },
    record: sum(
      rows.filter((r) => r.userId === person.id && (!options.sport || r.sport === options.sport)),
    ),
  }));

  const isRanked = ({ record }: { record: Record }) =>
    options.by === "knowledge" ? record.graded >= MIN_RANKED_PICKS : record.graded > 0;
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
  openStakeCents: number;
  restarts: number;
  overall: Record;
  bySport: { sport: string; record: Record }[];
};

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const [rows, [money], [open]] = await Promise.all([
    getRecordRows(db, [userId]),
    db.select().from(player).where(eq(player.userId, userId)),
    db
      .select({ cents: sql`coalesce(sum(${bet.stakeCents}), 0)`.mapWith(Number) })
      .from(bet)
      .where(and(eq(bet.userId, userId), eq(bet.status, "open"))),
  ]);
  return {
    bankrollCents: money?.bankrollCents ?? 0,
    openStakeCents: open.cents,
    restarts: money?.restarts ?? 0,
    overall: sum(rows),
    bySport: rows
      .filter((row) => row.graded > 0)
      .map((row) => ({ sport: row.sport, record: sum([row]) }))
      .sort((a, b) => b.record.graded - a.record.graded),
  };
}
