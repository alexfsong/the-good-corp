import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { startOverAction } from "@/app/actions";
import { Loading, plainButton, Skeleton, Tabs, textLink } from "@/components/ui";
import { isBroke, openStakeCents } from "@/lib/bets";
import { getDb } from "@/lib/db";
import { formatAgo, formatDay, formatMoney, formatTime } from "@/lib/format";
import { getOddsSource } from "@/lib/odds";
import { getBoard, getOddsStatus } from "@/lib/queries";
import { requireViewer } from "@/lib/session";
import { enabledSports } from "@/lib/sports";
import { getTimeZone } from "@/lib/time-zone";
import { BetSlipProvider } from "./bet-slip";
import { GameCard } from "./game-card";

export const metadata: Metadata = { title: "Games" };

type Props = PageProps<"/games">;

export default function GamesPage({ searchParams }: Props) {
  return (
    <>
      <h1 className="text-4xl">Games</h1>
      <Suspense
        fallback={
          <div className="mt-4 grid gap-6">
            <Skeleton className="h-11 w-40 rounded-full" />
            <Loading height="h-44" />
          </div>
        }
      >
        <Games searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Games({ searchParams }: { searchParams: Props["searchParams"] }) {
  const [viewer, timeZone, query] = await Promise.all([
    requireViewer(),
    getTimeZone(),
    searchParams,
  ]);
  const now = new Date();
  const db = await getDb();
  const source = getOddsSource();
  const sports = enabledSports();
  const sport = sports.find((s) => s.slug === query.sport) ?? sports[0];

  const [games, odds, openStake] = await Promise.all([
    getBoard(db, viewer, sport.key, source, now),
    getOddsStatus(db, sport.key, source),
    openStakeCents(db, viewer.id),
  ]);
  const days = Map.groupBy(games, (game) => formatDay(game.startsAt, timeZone, now));

  return (
    <div className="mt-3 grid gap-5">
      <Tabs
        label="Sport"
        items={sports.map((s) => ({
          href: `/games?sport=${s.slug}`,
          name: s.name,
          current: s === sport,
        }))}
      />

      {source.isSample && (
        <p className="rounded-xl bg-wash px-4 py-3">
          <strong>These are made-up games.</strong> Real ones show up once an odds key is set.
        </p>
      )}

      {isBroke(viewer.bankrollCents, openStake) && (
        <form action={startOverAction} className="flex flex-wrap items-center gap-3 rounded-xl bg-wash px-4 py-3">
          <p className="flex-1 basis-60">
            You&apos;re down to {formatMoney(viewer.bankrollCents)}. You can start over with $1,000.
            Your record stays, and your profile will show the restart.
          </p>
          <button type="submit" className={plainButton}>
            Start over
          </button>
        </form>
      )}

      <BetSlipProvider bankrollCents={viewer.bankrollCents}>
        {games.length === 0 ? (
          <NoGames sport={sport.name} {...odds} />
        ) : (
          <div className="grid gap-8">
            {[...days].map(([day, dayGames], index) => (
              <section key={day} aria-label={day}>
                <div className="mb-3 flex items-baseline justify-between gap-4">
                  <h2 className="text-xl">{day}</h2>
                  {index === 0 && odds.fetchedAt && (
                    <p className="text-sm text-soft">Odds from {formatAgo(odds.fetchedAt, now)}</p>
                  )}
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {dayGames.map((game) => (
                    <GameCard key={game.id} game={game} day={day} time={formatTime(game.startsAt, timeZone)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </BetSlipProvider>

      {openStake > 0 && (
        <p className="text-soft">
          You have {formatMoney(openStake)} in open picks.{" "}
          <Link href="/you" className={textLink}>
            See them
          </Link>
        </p>
      )}
    </div>
  );
}

function NoGames({
  sport,
  fetchedAt,
  failed,
}: {
  sport: string;
  fetchedAt: Date | null;
  failed: boolean;
}) {
  // Only the first visitor sees this, for the second or two the odds take to arrive.
  if (!fetchedAt && !failed) {
    return (
      <div>
        <p className="mb-3 text-soft">Getting the {sport} odds…</p>
        <Loading height="h-44" />
      </div>
    );
  }
  return (
    <div className="py-8">
      <h2 className="text-2xl">
        {failed ? `Couldn't get the ${sport} odds` : `No ${sport} games to bet on right now`}
      </h2>
      <p className="mt-2 max-w-prose text-soft">
        {failed
          ? "The odds service isn't answering. This page tries again every few minutes."
          : "New games appear about a week ahead, as soon as sportsbooks post odds."}
      </p>
    </div>
  );
}
