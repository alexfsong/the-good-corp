import { decimalToAmerican } from "../betting/odds";
import type { Bookmaker } from "./consensus";
import type { OddsEvent, OddsSource } from "./source";

/**
 * Made-up games and markets so the app runs before anyone has an odds key. Teams
 * are real, but the matchups, prices and results are invented. The app labels them.
 */
export const SAMPLE_PREFIX = "sample-";

const HOUR = 3_600_000;
const GAME_LENGTH = 3 * HOUR;

/** Away, home, home spread, total, and hours after noon Eastern. */
type Matchup = [away: string, home: string, spread: number, total: number, hour: number];

const MATCHUPS: Record<string, Matchup[]> = {
  americanfootball_nfl: [
    ["Buffalo Bills", "Kansas City Chiefs", -2.5, 48.5, 1],
    ["Dallas Cowboys", "Philadelphia Eagles", -6.5, 45.5, 4.5],
    ["San Francisco 49ers", "Seattle Seahawks", 1.5, 43.5, 8.25],
  ],
  basketball_nba: [
    ["Boston Celtics", "New York Knicks", 2.5, 224.5, 7.5],
    ["Portland Trail Blazers", "Minnesota Timberwolves", -7.5, 219.5, 8],
    ["Los Angeles Lakers", "Golden State Warriors", -3.5, 231.5, 10],
  ],
  icehockey_nhl: [
    ["Toronto Maple Leafs", "Montreal Canadiens", 1.5, 6.5, 7],
    ["Vegas Golden Knights", "Colorado Avalanche", -1.5, 6.5, 9],
  ],
  americanfootball_ncaaf: [
    ["Alabama Crimson Tide", "Georgia Bulldogs", -3.5, 51.5, 3.5],
    ["Ohio State Buckeyes", "Michigan Wolverines", 9.5, 44.5, 0],
  ],
  basketball_ncaab: [
    ["Duke Blue Devils", "North Carolina Tar Heels", 1.5, 152.5, 6],
    ["Kansas Jayhawks", "Kentucky Wildcats", -2.5, 148.5, 8],
  ],
  baseball_mlb: [
    ["Boston Red Sox", "New York Yankees", -1.5, 8.5, 7],
    ["Los Angeles Dodgers", "San Diego Padres", 1.5, 7.5, 9.5],
  ],
};

/** Who's in each question, favorites first. */
const CONTENDERS: Record<string, string[]> = {
  americanfootball_nfl_super_bowl_winner: [
    "Kansas City Chiefs", "Philadelphia Eagles", "Buffalo Bills", "Detroit Lions",
    "Green Bay Packers", "Los Angeles Rams", "Dallas Cowboys", "New York Jets",
  ],
  basketball_nba_championship_winner: [
    "Boston Celtics", "New York Knicks", "Denver Nuggets", "Los Angeles Lakers",
    "Golden State Warriors", "Portland Trail Blazers", "Chicago Bulls",
  ],
  americanfootball_ncaaf_championship_winner: [
    "Ohio State Buckeyes", "Georgia Bulldogs", "Texas Longhorns", "Alabama Crimson Tide",
    "Michigan Wolverines", "Notre Dame Fighting Irish",
  ],
  // Real names would read like a real forecast.
  politics_us_presidential_election_winner: [
    "Candidate A", "Candidate B", "Candidate C", "Candidate D", "Candidate E", "Candidate F",
  ],
};

export function sampleSource(clock: () => Date = () => new Date()): OddsSource {
  return {
    isSample: true,

    async fetchOdds(sportKey) {
      const now = clock();
      const events = schedule(sportKey, now)
        .filter((g) => g.startsAt > now)
        .map((g) => ({ ...g.event, bookmakers: g.bookmakers }));
      return { events, credits: null };
    },

    async fetchScores(sportKey) {
      const now = clock();
      const events = schedule(sportKey, now).map((g) => {
        const completed = now.getTime() - g.startsAt.getTime() >= GAME_LENGTH;
        const { homeTeam, awayTeam } = g.event;
        const scores = completed
          ? { [homeTeam]: g.homeScore, [awayTeam]: g.awayScore }
          : null;
        return { id: g.event.id, homeTeam, awayTeam, completed, scores };
      });
      return { events, credits: null };
    },

    async fetchOutrights(key) {
      const now = clock();
      return { events: [{ startsAt: now, bookmakers: outrightBooks(key, now) }], credits: null };
    },
  };
}

/** Each contender gets about two thirds of the chance of the one before, moving a little every day. */
function outrightBooks(key: string, now: Date): Bookmaker[] {
  const random = seeded(key + now.toISOString().slice(0, 10));
  const weights = (CONTENDERS[key] ?? []).map((name, place) => ({
    name,
    weight: 0.68 ** place * (0.85 + random() * 0.3),
  }));
  const total = weights.reduce((sum, { weight }) => sum + weight, 0);
  return [1.15, 1.2, 1.25].map((cut, i) => ({
    key: `sample_book_${i}`,
    markets: [
      {
        key: "outrights",
        outcomes: weights.map(({ name, weight }) => ({
          name,
          price: decimalToAmerican(total / (weight * cut)),
        })),
      },
    ],
  }));
}

/** The same games every time for a given day, from three days back to four days ahead. */
function schedule(sportKey: string, now: Date) {
  const matchups = MATCHUPS[sportKey] ?? [];
  // Noon Eastern in winter. Close enough for sample games.
  const noon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 17);

  return [-3, -2, -1, 0, 1, 2, 3, 4].flatMap((offset) => {
    const dayStart = noon + offset * 24 * HOUR;
    const day = new Date(dayStart).toISOString().slice(0, 10);
    return matchups.map(([a, b, baseSpread, baseTotal, hour], index) => {
      const id = `${SAMPLE_PREFIX}${sportKey}-${day}-${index}`;
      const random = seeded(id);
      // Alternate who's at home so days don't look identical.
      const swap = random() < 0.5;
      const [awayTeam, homeTeam] = swap ? [b, a] : [a, b];
      const spread = (swap ? -baseSpread : baseSpread) + Math.round(random() * 4 - 2);
      const total = baseTotal + Math.round(random() * 4 - 2);
      const startsAt = new Date(dayStart + hour * HOUR);

      const swing = sportKey.startsWith("basketball") ? 24 : sportKey.startsWith("american") ? 28 : 5;
      const margin = Math.round(-spread + (random() - 0.5) * swing) || 1;
      const points = Math.max(Math.abs(margin), Math.round(total + (random() - 0.5) * swing));
      const homeScore = Math.round((points + margin) / 2);

      const event: Omit<OddsEvent, "bookmakers"> = { id, homeTeam, awayTeam, startsAt };
      return {
        event,
        startsAt,
        homeScore,
        awayScore: homeScore - margin,
        bookmakers: books(homeTeam, awayTeam, spread, total, random),
      };
    });
  });
}

function books(
  home: string,
  away: string,
  spread: number,
  total: number,
  random: () => number,
): Bookmaker[] {
  const juice = Math.round(random() * 6 - 3);
  const favorite = 110 + Math.round(Math.abs(spread) * 22);
  const underdog = Math.max(100, favorite - 22);
  const [homeMoneyline, awayMoneyline] =
    spread <= 0 ? [-favorite, underdog] : [underdog, -favorite];

  return [-2, 0, 2].map((shade, i) => ({
    key: `sample_book_${i}`,
    markets: [
      {
        key: "spreads",
        outcomes: [
          { name: home, price: -110 + juice + shade, point: spread },
          { name: away, price: -110 - juice - shade, point: -spread },
        ],
      },
      {
        key: "totals",
        outcomes: [
          { name: "Over", price: -110 - juice + shade, point: total },
          { name: "Under", price: -110 + juice - shade, point: total },
        ],
      },
      {
        key: "h2h",
        outcomes: [
          { name: home, price: homeMoneyline },
          { name: away, price: awayMoneyline },
        ],
      },
    ],
  }));
}

/** A small repeatable random generator (mulberry32) seeded from a string. */
function seeded(text: string): () => number {
  let state = 2166136261;
  for (const char of text) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
