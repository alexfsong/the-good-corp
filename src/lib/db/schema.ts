import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { SHARE_SIDES } from "../betting/shares";
import { MARKETS, SIDES } from "../betting/types";

const time = (name: string) => timestamp(name, { withTimezone: true });
const cents = (name: string) => bigint(name, { mode: "number" });

/* Accounts. The auth library owns these four tables plus rate_limit. */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* The game. */

/** Paper money and invites, kept apart from the account so sign-in code can't touch it. */
export const player = pgTable(
  "player",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    bankrollCents: cents("bankroll_cents").notNull(),
    /** Times they went broke and started over. */
    restarts: integer("restarts").notNull().default(0),
    inviteCode: text("invite_code").notNull().unique(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [check("bankroll_not_negative", sql`${t.bankrollCents} >= 0`)],
);

export const friendship = pgTable(
  "friendship",
  {
    /** The pair is stored once, with the lower id first. */
    userA: text("user_a")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    userB: text("user_b")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestedBy: text("requested_by").notNull(),
    status: text("status", { enum: ["pending", "accepted"] }).notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userA, t.userB] }),
    index("friendship_user_b_idx").on(t.userB),
    check("friendship_ordered", sql`${t.userA} < ${t.userB}`),
  ],
);

export const game = pgTable(
  "game",
  {
    /** The odds provider's id for this event. */
    id: text("id").primaryKey(),
    sport: text("sport").notNull(),
    homeTeam: text("home_team").notNull(),
    awayTeam: text("away_team").notNull(),
    startsAt: time("starts_at").notNull(),
    status: text("status", { enum: ["scheduled", "final", "void"] })
      .notNull()
      .default("scheduled"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    settledAt: time("settled_at"),
  },
  (t) => [index("game_sport_start_idx").on(t.sport, t.status, t.startsAt)],
);

/** The current price on each side of each market. */
export const line = pgTable(
  "line",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    market: text("market", { enum: MARKETS }).notNull(),
    side: text("side", { enum: SIDES }).notNull(),
    point: doublePrecision("point"),
    price: integer("price").notNull(),
    fairProb: doublePrecision("fair_prob").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.market, t.side] })],
);

export const BET_STATUSES = ["open", "won", "lost", "push", "void"] as const;
export type BetStatus = (typeof BET_STATUSES)[number];

/** A bet keeps the number and price it was placed at, whatever the line does later. */
export const bet = pgTable(
  "bet",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id),
    market: text("market", { enum: MARKETS }).notNull(),
    side: text("side", { enum: SIDES }).notNull(),
    point: doublePrecision("point"),
    price: integer("price").notNull(),
    fairProb: doublePrecision("fair_prob").notNull(),
    stakeCents: cents("stake_cents").notNull(),
    status: text("status", { enum: BET_STATUSES }).notNull().default("open"),
    /** What came back to the bankroll. Null while open. */
    payoutCents: cents("payout_cents"),
    placedAt: time("placed_at").notNull().defaultNow(),
    settledAt: time("settled_at"),
  },
  (t) => [
    // One pick per market per game, so nobody can pad a score or hedge a pick.
    uniqueIndex("bet_one_per_market_idx").on(t.userId, t.gameId, t.market),
    index("bet_game_status_idx").on(t.gameId, t.status),
    index("bet_user_placed_idx").on(t.userId, t.placedAt),
    check("bet_stake_positive", sql`${t.stakeCents} > 0`),
  ],
);

/* Shares. "Market" already means spread, total or moneyline here, so each market people buy shares in is a question. */

/** A question from questions.ts, once it has prices. */
export const question = pgTable("question", {
  id: text("id").primaryKey(),
  status: text("status", { enum: ["open", "settled", "void"] })
    .notNull()
    .default("open"),
  /** The outcome that won. */
  winnerId: text("winner_id"),
  settledAt: time("settled_at"),
});

/** A team or person who could win. */
export const outcome = pgTable(
  "outcome",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id")
      .notNull()
      .references(() => question.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Zero once bookmakers stop offering it, which mostly means they're out. */
    chance: doublePrecision("chance").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (t) => [index("outcome_question_idx").on(t.questionId)],
);

/** Someone's shares. The row stays once they're gone, as the record of how it went. */
export const holding = pgTable(
  "holding",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    outcomeId: text("outcome_id")
      .notNull()
      .references(() => outcome.id),
    side: text("side", { enum: SHARE_SIDES }).notNull(),
    shares: bigint("shares", { mode: "number" }).notNull(),
    /** Paid for the shares they still have. */
    costCents: cents("cost_cents").notNull(),
    /** Made or lost on the shares they've sold or been paid for. */
    profitCents: cents("profit_cents").notNull().default(0),
    boughtAt: time("bought_at").notNull(),
    /** When the last share went. Null while they have some. */
    closedAt: time("closed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.outcomeId, t.side] }),
    index("holding_outcome_idx").on(t.outcomeId),
    check("holding_shares_not_negative", sql`${t.shares} >= 0`),
  ],
);

/* Odds bookkeeping. */

/** One row per job, such as "odds:basketball_nba". The lock stops two visitors paying for the same refresh. */
export const feed = pgTable("feed", {
  key: text("key").primaryKey(),
  fetchedAt: time("fetched_at"),
  /** Whether that was for made-up games. */
  sample: boolean("sample"),
  lockedUntil: time("locked_until"),
  error: text("error"),
});

/** Credits left at the odds provider. A single row. */
export const quota = pgTable("quota", {
  id: integer("id").primaryKey(),
  remaining: integer("remaining").notNull(),
  used: integer("used").notNull(),
  checkedAt: time("checked_at").notNull(),
});
