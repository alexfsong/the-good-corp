import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { Db } from "@/lib/db";
import { openLocalDb } from "@/lib/db/local";
import * as schema from "@/lib/db/schema";
import { player, user } from "@/lib/db/schema";
import { STARTING_BANKROLL_CENTS } from "@/lib/bets";
import { decimalToAmerican } from "@/lib/betting/odds";
import type { Bookmaker } from "@/lib/odds/consensus";
import type {
  Credits,
  OddsEvent,
  OddsSource,
  OutrightEvent,
  ScoreEvent,
} from "@/lib/odds/source";

export const NFL = "americanfootball_nfl";
export const START = new Date("2027-01-10T18:00:00Z");
export const hoursFrom = (date: Date, hours: number) => new Date(date.getTime() + hours * 3_600_000);

let shared: Promise<Db> | undefined;

/**
 * An empty database. Runs in memory by default. Set TEST_DATABASE_URL to use a
 * real server, which also exercises the tests about things happening at once.
 */
export async function testDb(): Promise<Db> {
  shared ??= process.env.TEST_DATABASE_URL
    ? openServer(process.env.TEST_DATABASE_URL)
    : openLocalDb();
  const db = await shared;
  await db.execute(sql`truncate "user", "game", "question", "feed", "quota" cascade`);
  return db;
}

async function openServer(url: string): Promise<Db> {
  if (!new URL(url).pathname.includes("test")) {
    throw new Error("TEST_DATABASE_URL gets wiped, so its database name must contain 'test'");
  }
  const db = drizzle(new Pool({ connectionString: url, max: 10 }), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}

export async function addPlayer(db: Db, id: string, bankrollCents = STARTING_BANKROLL_CENTS) {
  await db.insert(user).values({
    id,
    name: id,
    email: `${id}@example.com`,
    username: id.toLowerCase(),
    displayUsername: id,
  });
  await db.insert(player).values({ userId: id, bankrollCents, inviteCode: `invite-${id}` });
  return id;
}

/** One bookmaker offering all three markets. */
export function bookmaker(
  event: { homeTeam: string; awayTeam: string },
  prices: { spread?: number; total?: number; home?: number; away?: number; juice?: number } = {},
): Bookmaker {
  const { spread = -3.5, total = 47.5, home = -180, away = 150, juice = -110 } = prices;
  return {
    key: "book",
    markets: [
      {
        key: "h2h",
        outcomes: [
          { name: event.homeTeam, price: home },
          { name: event.awayTeam, price: away },
        ],
      },
      {
        key: "spreads",
        outcomes: [
          { name: event.homeTeam, price: juice, point: spread },
          { name: event.awayTeam, price: juice, point: -spread },
        ],
      },
      {
        key: "totals",
        outcomes: [
          { name: "Over", price: juice, point: total },
          { name: "Under", price: juice, point: total },
        ],
      },
    ],
  };
}

export function chiefsBills(overrides: Partial<OddsEvent> = {}): OddsEvent {
  const teams = { homeTeam: "Kansas City Chiefs", awayTeam: "Buffalo Bills" };
  return { id: "g1", ...teams, startsAt: START, bookmakers: [bookmaker(teams)], ...overrides };
}

/** Two bookmakers offering these chances, with no cut taken. */
export function outrights(chances: { [name: string]: number }, startsAt = START): OutrightEvent {
  const outcomes = Object.entries(chances).map(([name, chance]) => ({
    name,
    price: decimalToAmerican(1 / chance),
  }));
  const markets = [{ key: "outrights", outcomes }];
  return { startsAt, bookmakers: [{ key: "one", markets }, { key: "two", markets }] };
}

/** An odds source the test controls. */
export class FakeSource implements OddsSource {
  readonly isSample = false;
  odds: OddsEvent[] = [];
  scores: ScoreEvent[] = [];
  outrights: OutrightEvent[] = [];
  credits: Credits | null = { remaining: 19_000, used: 1_000 };
  error: Error | null = null;
  oddsCalls = 0;
  scoreCalls = 0;
  outrightCalls = 0;

  async fetchOdds() {
    this.oddsCalls++;
    if (this.error) throw this.error;
    return { events: this.odds, credits: this.credits };
  }

  async fetchScores() {
    this.scoreCalls++;
    if (this.error) throw this.error;
    return { events: this.scores, credits: this.credits };
  }

  async fetchOutrights() {
    this.outrightCalls++;
    if (this.error) throw this.error;
    return { events: this.outrights, credits: this.credits };
  }

  finish(event: OddsEvent, homeScore: number, awayScore: number) {
    this.scores.push({
      id: event.id,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      completed: true,
      scores: { [event.homeTeam]: homeScore, [event.awayTeam]: awayScore },
    });
  }
}
