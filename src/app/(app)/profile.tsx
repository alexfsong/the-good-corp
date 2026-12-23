import { Fragment, type ReactNode } from "react";
import { PickList } from "@/components/pick-row";
import { card, cx } from "@/components/ui";
import { MIN_RANKED_PICKS, verdict } from "@/lib/betting/score";
import { getDb } from "@/lib/db";
import { formatMoney, formatProfit } from "@/lib/format";
import type { Person } from "@/lib/friends";
import { getActivity, getPicks, getProfile, getShares, type Record } from "@/lib/queries";
import { sportByKey } from "@/lib/sports";

/** Someone's score, record and picks. Callers check that the viewer may see it. */
export async function Profile({
  person,
  isViewer,
  timeZone,
}: {
  person: Person;
  isViewer: boolean;
  timeZone: string;
}) {
  const db = await getDb();
  const now = new Date();
  const [profile, open, shares, finished] = await Promise.all([
    getProfile(db, person.id),
    getPicks(db, [person.id], { limit: 100, open: true }),
    getShares(db, [person.id], { limit: 100, open: true }),
    getActivity(db, [person.id], { limit: 50, finished: true }),
  ]);
  const { overall } = profile;

  return (
    <div className="mt-6 grid gap-10">
      <section className={cx(card, "p-5 sm:p-7")}>
        <Score record={overall} name={isViewer ? null : person.username} />
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-rule pt-5 sm:grid-cols-4">
          <Fact name="Paper money">{formatMoney(profile.bankrollCents)}</Fact>
          <Fact name="In picks and shares">{formatMoney(profile.inPlayCents)}</Fact>
          <Fact name="Profit">
            <span className={cx(overall.profitCents < 0 && "text-red")}>
              {formatProfit(overall.profitCents)}
            </span>
          </Fact>
          <Fact name={overall.pushes > 0 ? "Won, lost, pushed" : "Won, lost"}>
            {overall.wins}–{overall.graded - overall.wins}
            {overall.pushes > 0 && `–${overall.pushes}`}
          </Fact>
        </dl>
        {profile.restarts > 0 && (
          <p className="mt-4 text-sm text-soft">
            Ran out of paper money and started over{" "}
            {profile.restarts === 1 ? "once" : `${profile.restarts} times`}.
          </p>
        )}
      </section>

      {profile.bySport.length > 1 && (
        <section>
          <h2 className="mb-3 text-xl">By sport</h2>
          <dl className={cx(card, "grid grid-cols-[minmax(0,1fr)_auto] px-4")}>
            {profile.bySport.map(({ sport, record }, index) => (
              <Fragment key={sport}>
                <dt className={cx("py-3", index > 0 && "border-t border-rule")}>
                  <span className="font-bold">{sportByKey(sport)?.name ?? sport}</span>
                  <span className="block text-sm text-soft">{wins(record)}</span>
                </dt>
                <dd className={cx("py-3 text-right", index > 0 && "border-t border-rule")}>
                  {record.graded >= MIN_RANKED_PICKS ? (
                    <span className="text-2xl font-extrabold">{record.score}</span>
                  ) : (
                    <span className="text-sm text-soft">{verdict(record.score, record.graded)}</span>
                  )}
                </dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl">Open picks</h2>
        {open.length > 0 ? (
          <PickList picks={open} label="Open picks" timeZone={timeZone} now={now} />
        ) : (
          <p className="text-soft">Nothing open right now.</p>
        )}
      </section>

      {shares.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl">Shares</h2>
          <PickList picks={shares} label="Shares" timeZone={timeZone} now={now} />
        </section>
      )}

      {finished.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl">Finished picks</h2>
          <PickList picks={finished} label="Finished picks" timeZone={timeZone} now={now} />
        </section>
      )}
    </div>
  );
}

function wins(record: Record): string {
  return `Won ${record.wins} of ${record.graded}, odds expected ${record.expected.toFixed(1)}`;
}

function Score({ record, name }: { record: Record; name: string | null }) {
  const ranked = record.graded >= MIN_RANKED_PICKS;
  return (
    <>
      <div className="flex items-end gap-4">
        {ranked && (
          <p className="text-7xl leading-none font-extrabold text-green font-stretch-[112%]">
            <span className="sr-only">Ball knowledge </span>
            {record.score}
          </p>
        )}
        <div className={cx(ranked && "pb-1")}>
          <p aria-hidden={ranked} className="text-sm text-soft">
            Ball knowledge
          </p>
          <p className="text-2xl font-bold">{verdict(record.score, record.graded)}</p>
        </div>
      </div>
      {ranked && <Scale score={record.score} />}
      {record.graded > 0 && (
        <p className="mt-4 max-w-prose">
          {name ? `${name} has` : "You've"} won {record.wins} of {record.graded} graded{" "}
          {record.graded === 1 ? "pick" : "picks"}. The odds expected {record.expected.toFixed(1)}.
        </p>
      )}
    </>
  );
}

/** Where a score sits, with the odds in the middle. */
function Scale({ score }: { score: number }) {
  return (
    <div aria-hidden className="mt-5">
      <div className="relative h-2.5 rounded-full bg-wash">
        <span className="absolute inset-y-[-4px] left-1/2 w-0.5 -translate-x-1/2 bg-edge" />
        <span
          className="absolute top-1/2 size-5 -translate-1/2 rounded-full border-3 border-card bg-green"
          style={{ left: `clamp(10px, ${score}%, calc(100% - 10px))` }}
        />
      </div>
      <div className="mt-2.5 grid grid-cols-3 text-sm text-soft">
        <span>Worse</span>
        <span className="text-center">The odds</span>
        <span className="text-right">Better</span>
      </div>
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-soft">{name}</dt>
      <dd className="mt-0.5 text-xl font-bold">{children}</dd>
    </div>
  );
}
