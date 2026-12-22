import Link from "next/link";
import { card, cx, personLink } from "@/components/ui";
import { MARKETS, oppositeSide, sidesFor, type Line, type Market, type Side } from "@/lib/betting/types";
import { describePick } from "@/lib/describe";
import { formatPrice, formatSpread } from "@/lib/format";
import type { BoardGame } from "@/lib/queries";
import { sportByKey } from "@/lib/sports";
import { shortTeam, splitTeam } from "@/lib/teams";
import { OddsButton, type SlipGame } from "./bet-slip";

const HEADINGS: Record<Market, string> = {
  spread: "Spread",
  total: "Total",
  moneyline: "Moneyline",
};

const columns =
  "grid grid-cols-[minmax(0,1fr)_repeat(3,clamp(3.35rem,17.4vw,4.25rem))] gap-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(3,6rem)] sm:gap-2 lg:grid-cols-[minmax(0,1fr)_repeat(3,5.25rem)]";

export function GameCard({ game, day, time }: { game: BoardGame; day: string; time: string }) {
  const slipGame: SlipGame = {
    id: game.id,
    sport: game.sport,
    homeTeam: game.homeTeam,
    awayTeam: game.awayTeam,
    when: `${day}, ${time}`,
  };

  return (
    <article className={cx(card, "p-3 sm:p-4")} aria-label={`${game.awayTeam} at ${game.homeTeam}`}>
      <div className={cx(columns, "mb-2 text-sm text-soft")}>
        <p className="whitespace-nowrap max-[359px]:font-stretch-[78%]">{time}</p>
        {MARKETS.map((market) => (
          <p key={market} aria-hidden className="text-center text-xs sm:text-sm">
            {HEADINGS[market]}
          </p>
        ))}
      </div>

      <div className="grid gap-1.5 sm:gap-2">
        {([0, 1] as const).map((row) => (
          <div key={row} className={columns}>
            <TeamName fullName={row === 0 ? game.awayTeam : game.homeTeam} sport={game.sport} />
            {MARKETS.map((market) => (
              <Price key={market} game={game} slipGame={slipGame} market={market} side={sidesFor(market)[row]} />
            ))}
          </div>
        ))}
      </div>

      {game.friends.length > 0 && (
        <ul
          aria-label="Friends' picks"
          className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-2.5 text-sm"
        >
          {game.friends.map((pick) => (
            <li key={pick.id}>
              <Link href={`/u/${pick.person.username}`} className={personLink}>
                {pick.person.username}
              </Link>{" "}
              <strong className="font-semibold">{describePick(pick, game)}</strong>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function TeamName({ fullName, sport }: { fullName: string; sport: string }) {
  const { place, nickname } = splitTeam(fullName);
  const [name, detail] = sportByKey(sport)?.college ? [place, nickname] : [nickname, place];
  return (
    <p className="self-center leading-tight font-bold wrap-break-word max-[359px]:text-sm max-[359px]:font-stretch-[78%]">
      {name}
      <span className="block truncate text-xs font-normal text-soft sm:text-sm">{detail}</span>
    </p>
  );
}

function Price({
  game,
  slipGame,
  market,
  side,
}: {
  game: BoardGame;
  slipGame: SlipGame;
  market: Market;
  side: Side;
}) {
  const box = "flex min-h-13 flex-col items-center justify-center rounded-lg text-sm leading-tight";
  const yours = game.yours.find((pick) => pick.market === market);

  if (yours?.side === side) {
    return (
      <div className={cx(box, "bg-green text-on-green")}>
        <span className="sr-only">Your pick: </span>
        <PriceText line={yours} game={game} />
      </div>
    );
  }

  const line = game.lines.find((l) => l.market === market && l.side === side);
  if (!line) {
    return (
      <div className={cx(box, "border border-rule text-soft")}>
        <span aria-hidden>–</span>
        <span className="sr-only">No {HEADINGS[market].toLowerCase()} right now</span>
      </div>
    );
  }

  // One pick per market, so the other side closes once you've picked.
  if (yours?.side === oppositeSide(side)) {
    return (
      <div className={cx(box, "border border-rule text-soft")}>
        <PriceText line={line} game={game} />
      </div>
    );
  }

  return (
    <OddsButton
      game={slipGame}
      line={{
        market,
        side,
        point: line.point,
        price: line.price,
        fairProb: line.fairProb,
      }}
      className={cx(box, "border border-edge transition-colors hover:bg-wash active:bg-wash")}
    >
      <PriceText line={line} game={game} />
    </OddsButton>
  );
}

/** The numbers on a button. Screen readers also hear whose they are, as in "Bills +3.5 −110". */
function PriceText({ line, game }: { line: Omit<Line, "fairProb">; game: BoardGame }) {
  const price = formatPrice(line.price);
  const team = shortTeam(line.side === "home" ? game.homeTeam : game.awayTeam, game.sport);
  const over = line.side === "over";

  if (line.market === "moneyline") {
    return (
      <span className="text-base font-bold">
        <span className="sr-only">{team} to win </span>
        {price}
      </span>
    );
  }
  return (
    <>
      <span className="text-base font-bold">
        <span className="sr-only">{line.market === "spread" ? team : over ? "Over" : "Under"} </span>
        {line.market === "spread" ? formatSpread(line.point ?? 0) : `${over ? "O" : "U"} ${line.point}`}
      </span>{" "}
      <span className="text-xs opacity-85">{price}</span>
    </>
  );
}
