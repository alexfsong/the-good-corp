import type { Bookmaker } from "./consensus";

/** A game with every bookmaker's prices, as the odds provider lists it. */
export type OddsEvent = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  startsAt: Date;
  bookmakers: Bookmaker[];
};

export type ScoreEvent = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  completed: boolean;
  /** Points by full team name. Null before the game starts. */
  scores: Record<string, number> | null;
};

/** Who could win something, such as the Super Bowl. */
export type OutrightEvent = {
  /** When it's decided, though the provider sometimes gives the next game instead. */
  startsAt: Date;
  bookmakers: Bookmaker[];
};

export type Credits = { remaining: number; used: number };

export interface OddsSource {
  /** True for made-up games and markets, which the app labels. */
  readonly isSample: boolean;
  fetchOdds(sportKey: string): Promise<{ events: OddsEvent[]; credits: Credits | null }>;
  fetchScores(sportKey: string): Promise<{ events: ScoreEvent[]; credits: Credits | null }>;
  fetchOutrights(key: string): Promise<{ events: OutrightEvent[]; credits: Credits | null }>;
}

/**
 * When this source last filled a feed. Made-up games don't count once there's
 * an odds key, so every sport switches to real ones right away.
 */
export function lastFetchedBy(
  source: OddsSource,
  feed: { fetchedAt: Date | null; sample: boolean | null } | undefined,
): Date | null {
  return feed?.sample === source.isSample ? feed.fetchedAt : null;
}
