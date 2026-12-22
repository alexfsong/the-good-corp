export const MARKETS = ["spread", "total", "moneyline"] as const;
export type Market = (typeof MARKETS)[number];

export const SIDES = ["away", "home", "over", "under"] as const;
export type Side = (typeof SIDES)[number];

/** The price currently offered on one side of one market. */
export type Line = {
  market: Market;
  side: Side;
  /** Spread for the chosen team, or the total. Null for a moneyline. */
  point: number | null;
  /** American odds, such as -110 or 150. */
  price: number;
  /** The odds' own estimate of the chance this wins, with the house's cut removed. */
  fairProb: number;
};

export type FinalScore = { homeScore: number; awayScore: number };

export type Result = "won" | "lost" | "push";

export function sidesFor(market: Market): [Side, Side] {
  return market === "total" ? ["over", "under"] : ["away", "home"];
}

export function oppositeSide(side: Side): Side {
  switch (side) {
    case "home":
      return "away";
    case "away":
      return "home";
    case "over":
      return "under";
    case "under":
      return "over";
  }
}
