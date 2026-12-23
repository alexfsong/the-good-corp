import { SAMPLE_PREFIX } from "./odds/sample";

/** A market people can buy shares in, such as who wins the Super Bowl. */
export type Question = {
  id: string;
  /** The Odds API's key. It stays the same every season, so our id has the year. */
  key: string;
  /** Completes "Who wins …?" and "49ers to win …". */
  prize: string;
  /** The league its teams play in. An election has none. */
  sport?: string;
  /** Trading stops here, before the deciding game or vote starts. */
  closesAt: Date;
};

/**
 * Each season gets its own entry. Add the next one after the last is decided, and
 * keep the old ones, because finished shares still need their names.
 */
export const QUESTIONS: Question[] = [
  {
    id: "super-bowl-2027",
    key: "americanfootball_nfl_super_bowl_winner",
    prize: "the Super Bowl",
    sport: "americanfootball_nfl",
    closesAt: new Date("2027-02-14T23:00:00Z"),
  },
  {
    id: "nba-2027",
    key: "basketball_nba_championship_winner",
    prize: "the NBA title",
    sport: "basketball_nba",
    closesAt: new Date("2027-06-19T00:30:00Z"),
  },
  {
    id: "college-football-2027",
    key: "americanfootball_ncaaf_championship_winner",
    prize: "the college football title",
    sport: "americanfootball_ncaaf",
    closesAt: new Date("2027-01-26T00:30:00Z"),
  },
  {
    id: "president-2028",
    key: "politics_us_presidential_election_winner",
    prize: "the 2028 election",
    closesAt: new Date("2028-11-07T11:00:00Z"),
  },
];

/** Questions still trading. */
export function openQuestions(now: Date): Question[] {
  return QUESTIONS.filter((question) => now < question.closesAt);
}

/** Made-up prices are stored under their own ids, so they never mix with real ones. */
export function storedId(question: Question, isSample: boolean): string {
  return isSample ? SAMPLE_PREFIX + question.id : question.id;
}

/** Finds a question by its stored id, or by the id of one of its outcomes. */
export function findQuestion(id: string): Question | undefined {
  const [stored] = id.split(":");
  const plain = stored.startsWith(SAMPLE_PREFIX) ? stored.slice(SAMPLE_PREFIX.length) : stored;
  return QUESTIONS.find((question) => question.id === plain);
}
