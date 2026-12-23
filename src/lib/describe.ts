import type { ShareSide } from "./betting/shares";
import type { Market, Side } from "./betting/types";
import { formatSpread } from "./format";
import type { Question } from "./questions";
import { sportByKey } from "./sports";
import { shortTeam } from "./teams";

type PickOn = { market: Market; side: Side; point: number | null };
type Matchup = { sport: string; homeTeam: string; awayTeam: string };
export type Contender = { name: string; question: Pick<Question, "prize" | "sport"> };

function pickedTeam(side: Side, game: Matchup): string {
  return shortTeam(side === "home" ? game.homeTeam : game.awayTeam, game.sport);
}

/** "Bills +3.5", "Over 47.5" or "Bills to win" */
export function describePick({ market, side, point }: PickOn, game: Matchup): string {
  switch (market) {
    case "moneyline":
      return `${pickedTeam(side, game)} to win`;
    case "spread":
      return `${pickedTeam(side, game)} ${formatSpread(point ?? 0)}`;
    case "total":
      return `${side === "over" ? "Over" : "Under"} ${point}`;
  }
}

/** "Bills at Chiefs" */
export function describeGame(game: Matchup): string {
  return `${pickedTeam("away", game)} at ${pickedTeam("home", game)}`;
}

/** "Bills 24, Chiefs 27" */
export function describeScore(
  game: Matchup & { homeScore: number | null; awayScore: number | null },
): string {
  return `${pickedTeam("away", game)} ${game.awayScore}, ${pickedTeam("home", game)} ${game.homeScore}`;
}

/** Spells out what has to happen for a pick to win, for anyone new to spreads. */
export function winCondition({ market, side, point }: PickOn, game: Matchup): string {
  // Schools are singular ("Michigan wins"), pro teams plural ("the Lions win").
  const college = sportByKey(game.sport)?.college;
  const team = college ? pickedTeam(side, game) : `the ${pickedTeam(side, game)}`;
  const win = college ? "wins" : "win";
  const lose = college ? "loses" : "lose";
  const canTie = game.sport === "americanfootball_nfl";
  const number = point ?? 0;
  const isWhole = Number.isInteger(number);

  if (market === "total") {
    const over = side === "over";
    const needed = over ? Math.floor(number) + 1 : Math.ceil(number) - 1;
    const range = over ? `${needed} or more` : `${needed} or fewer`;
    const push = isWhole ? ` Exactly ${number} gets your money back.` : "";
    return `You win if the teams score ${range} combined.${push}`;
  }

  if (market === "moneyline" || number === 0) {
    const push = canTie ? " A tie gets your money back." : "";
    return `You win if ${team} ${win}.${push}`;
  }

  if (number < 0) {
    const push = isWhole ? ` If they win by exactly ${-number}, you get your money back.` : "";
    return `You win if ${team} ${win} by ${Math.floor(-number) + 1} or more.${push}`;
  }

  const closest = Math.ceil(number) - 1;
  const push = isWhole ? ` If they lose by exactly ${number}, you get your money back.` : "";
  if (closest === 0) {
    const tie = canTie ? (college ? " or ties" : " or tie") : "";
    return `You win if ${team} ${win}${tie}.${push}`;
  }
  return `You win if ${team} ${win}, or ${lose} by ${closest === 1 ? "1" : `${closest} or fewer`}.${push}`;
}

/** "49ers" for a pro team, "Georgia" for a school, the full name for a person */
export function contenderName({ name, question }: Contender): string {
  return question.sport ? shortTeam(name, question.sport) : name;
}

/** "49ers to win the Super Bowl" or "49ers not to win the Super Bowl" */
export function describeShares(side: ShareSide, contender: Contender): string {
  const { prize } = contender.question;
  return `${contenderName(contender)} ${side === "yes" ? "to win" : "not to win"} ${prize}`;
}

/** What has to happen for a share to pay: "the 49ers win the Super Bowl" */
export function shareCondition(side: ShareSide, contender: Contender): string {
  const { sport, prize } = contender.question;
  const name = contenderName(contender);
  // Pro teams are plural ("the Lions win"). Schools and people aren't ("Michigan wins").
  const plural = sport !== undefined && !sportByKey(sport)?.college;
  const [win, not] = plural ? ["win", "don't win"] : ["wins", "doesn't win"];
  return `${plural ? `the ${name}` : name} ${side === "yes" ? win : not} ${prize}`;
}
