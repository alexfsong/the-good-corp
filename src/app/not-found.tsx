import Link from "next/link";
import { Brand, cx, primaryButton } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4">
      <header className="py-3">
        <Brand href="/" />
      </header>
      <main className="pt-6 pb-16 sm:pt-14">
        <h1 className="text-4xl">There&apos;s nothing here</h1>
        <p className="mt-3 text-soft">The link may be old or mistyped.</p>
        <Link href="/games" className={cx(primaryButton, "mt-7")}>
          Go to games
        </Link>
      </main>
    </div>
  );
}
