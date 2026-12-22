export type Sport = {
  /** The Odds API's key. */
  key: string;
  slug: string;
  name: string;
  /** Hours from kickoff to a likely final score. We don't ask for scores before then. */
  hoursToFinal: number;
  college?: boolean;
};

export const ALL_SPORTS: Sport[] = [
  { key: "americanfootball_nfl", slug: "nfl", name: "NFL", hoursToFinal: 3.5 },
  { key: "basketball_nba", slug: "nba", name: "NBA", hoursToFinal: 2.6 },
  { key: "icehockey_nhl", slug: "nhl", name: "NHL", hoursToFinal: 2.75 },
  {
    key: "americanfootball_ncaaf",
    slug: "cfb",
    name: "College football",
    hoursToFinal: 3.75,
    college: true,
  },
  {
    key: "basketball_ncaab",
    slug: "cbb",
    name: "College basketball",
    hoursToFinal: 2.25,
    college: true,
  },
  { key: "baseball_mlb", slug: "mlb", name: "MLB", hoursToFinal: 3.25 },
];

const DEFAULT_SLUGS = ["nfl", "nba"];

/** Reads SPORTS from the environment, such as "nfl,nba,nhl". Each sport uses extra odds credits. */
export function parseSports(value: string | undefined): Sport[] {
  const slugs = value
    ?.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const wanted = slugs?.length ? slugs : DEFAULT_SLUGS;
  const sports = wanted.flatMap((slug) => {
    const sport = ALL_SPORTS.find((s) => s.slug === slug);
    return sport ? [sport] : [];
  });
  return sports.length ? sports : ALL_SPORTS.filter((s) => DEFAULT_SLUGS.includes(s.slug));
}

export function enabledSports(): Sport[] {
  return parseSports(process.env.SPORTS);
}

export function sportByKey(key: string): Sport | undefined {
  return ALL_SPORTS.find((s) => s.key === key);
}
