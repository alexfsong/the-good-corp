import type { FinalScore, Market, Result, Side } from "./types";
import { payoutCents } from "./odds";

export function gradeBet(
  bet: { market: Market; side: Side; point: number | null },
  final: FinalScore,
): Result {
  const homeMargin = final.homeScore - final.awayScore;
  const total = final.homeScore + final.awayScore;
  let margin: number;

  switch (bet.side) {
    case "home":
      margin = homeMargin + (bet.point ?? 0);
      break;
    case "away":
      margin = -homeMargin + (bet.point ?? 0);
      break;
    case "over":
      margin = total - requirePoint(bet.point);
      break;
    case "under":
      margin = requirePoint(bet.point) - total;
      break;
  }

  if (margin > 0) return "won";
  if (margin < 0) return "lost";
  return "push";
}

/** What goes back to the bankroll when a bet is graded. */
export function settledPayoutCents(
  result: Result | "void",
  stakeCents: number,
  price: number,
): number {
  if (result === "won") return payoutCents(stakeCents, price);
  if (result === "lost") return 0;
  return stakeCents;
}

function requirePoint(point: number | null): number {
  if (point === null) throw new Error("A total bet needs a number to beat");
  return point;
}
