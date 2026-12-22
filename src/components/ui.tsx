import Link from "next/link";
import type { ComponentProps } from "react";
import { APP_NAME } from "@/lib/brand";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

const button =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-4 font-bold transition-colors disabled:opacity-60";
export const primaryButton = cx(button, "bg-green text-on-green hover:not-disabled:bg-ink hover:not-disabled:text-paper");
export const plainButton = cx(button, "border border-edge bg-card hover:not-disabled:bg-wash");
export const textLink = "font-semibold text-green underline decoration-1 underline-offset-3 hover:decoration-2";
/** Someone's name next to their pick. */
export const personLink =
  "text-green underline decoration-green/40 decoration-1 underline-offset-3 hover:decoration-green";
export const card = "rounded-xl border border-rule bg-card";

export function Brand({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-lg font-extrabold tracking-tight whitespace-nowrap font-stretch-[118%]"
    >
      {APP_NAME}
    </Link>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<"input"> & { id: string }) {
  return (
    <div>
      <label htmlFor={input.id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <input
        {...input}
        aria-describedby={hint ? `${input.id}-hint` : undefined}
        className="h-12 w-full rounded-lg border border-edge bg-card px-3 text-base"
      />
      {hint && (
        <p id={`${input.id}-hint`} className="mt-1.5 text-sm text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Links that switch what a page shows. Joined tabs are for two views of the same thing. */
export function Tabs({
  label,
  items,
  joined,
}: {
  label: string;
  items: { href: string; name: string; current: boolean }[];
  joined?: boolean;
}) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
      <ul className={cx("flex w-max", joined ? "rounded-full border border-edge bg-card p-0.5" : "gap-2")}>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={cx(
                "flex min-h-11 items-center rounded-full px-4 font-semibold whitespace-nowrap transition-colors",
                !joined && "border",
                joined && (item.current ? "bg-wash" : "text-soft hover:text-ink"),
                !joined && (item.current ? "border-ink bg-ink text-paper" : "border-edge hover:bg-wash"),
              )}
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-rule/50", className)} />;
}

export function Loading({ rows = 3, height = "h-40" }: { rows?: number; height?: string }) {
  return (
    <div className="grid gap-3">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={height} />
      ))}
    </div>
  );
}
