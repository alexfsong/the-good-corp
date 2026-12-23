import Link from "next/link";
import { Banknote } from "@/components/banknote";
import { Brand, cx, primaryButton } from "@/components/ui";

const FACTS = [
  {
    title: "Real odds",
    text: "Spreads, totals and moneylines from across US sportsbooks, on real games.",
  },
  {
    title: "Markets",
    text: "Buy shares in who wins it all, and sell when the price is right. Super Bowl, NBA title, even the White House.",
  },
  {
    title: "Your friends' picks",
    text: "Send one link. Once your friends join, you see each other's picks on every game.",
  },
  {
    title: "A score for ball knowledge",
    text: "Your wins against what the odds expected. Betting big or sticking to safe favorites won't raise it.",
  },
];

export default function LandingPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <header className="flex items-center justify-between py-3">
        <Brand href="/" />
        <Link href="/login" className="inline-flex min-h-11 items-center px-2 font-semibold">
          Log in
        </Link>
      </header>

      <main className="flex-1">
        <section className="grid items-center gap-8 pt-6 pb-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 lg:pt-16 lg:pb-20">
          <div>
            <h1 className="text-5xl font-extrabold font-stretch-[122%] sm:text-6xl xl:text-7xl">
              Do you know ball?
            </h1>
            <p className="mt-5 max-w-[34ch] text-lg text-soft sm:text-xl">
              Bet on real games with paper money, see what your friends are picking, and find out who
              actually knows ball.
            </p>
            <Link href="/signup" className={cx(primaryButton, "mt-7 min-h-13 px-6 text-lg")}>
              Get your $1,000
            </Link>
          </div>
          <Banknote className="h-auto w-full -rotate-2 drop-shadow-[0_18px_24px_rgb(6_16_10/0.18)]" />
        </section>

        <section aria-label="How it works" className="border-t border-rule py-10">
          <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
            {FACTS.map((fact) => (
              <li key={fact.title}>
                <h2 className="text-xl">{fact.title}</h2>
                <p className="mt-2 max-w-[42ch] text-soft">{fact.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-rule py-6 text-sm text-soft">
        Paper money only. You can&apos;t deposit, cash out or win prizes.
      </footer>
    </div>
  );
}
