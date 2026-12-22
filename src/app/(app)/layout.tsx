import { Suspense } from "react";
import { AutoRefresh, TimeZone } from "@/components/live";
import { Nav, NavLinks } from "@/components/nav";
import { Brand } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { requireViewer } from "@/lib/session";
import { getTimeZone } from "@/lib/time-zone";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-rule bg-paper">
        <div className="mx-auto grid h-15 max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4">
          <div>
            <Brand href="/games" />
          </div>
          <Suspense fallback={<NavLinks placement="top" />}>
            <Nav placement="top" />
          </Suspense>
          <div className="col-start-3 justify-self-end">
            <Suspense fallback={<span className="block h-8.5 w-18 rounded-sm bg-rule/50" />}>
              <Bankroll />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-28 md:pb-16">{children}</main>
      <Suspense fallback={<NavLinks placement="bottom" />}>
        <Nav placement="bottom" />
      </Suspense>
      <AutoRefresh />
      <Suspense>
        <ViewerTimeZone />
      </Suspense>
    </>
  );
}

/** Your paper money, framed like the edge of a note. */
async function Bankroll() {
  const viewer = await requireViewer();
  return (
    <p className="rounded-sm border border-green px-2.5 py-1 font-extrabold text-green outline outline-offset-2 outline-green/50">
      <span className="sr-only">Paper money: </span>
      {formatMoney(viewer.bankrollCents)}
    </p>
  );
}

async function ViewerTimeZone() {
  return <TimeZone current={await getTimeZone()} />;
}
