"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "./ui";

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {paths}
  </svg>
);

const LINKS = [
  {
    href: "/games",
    name: "Games",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3v18M5.8 5.5c3.6 3.4 3.6 9.6 0 13M18.2 5.5c-3.6 3.4-3.6 9.6 0 13" />
      </>,
    ),
  },
  {
    href: "/markets",
    name: "Markets",
    icon: icon(<path d="M3 17l6-6 4 4 8-8.5M15 6h6v6" />),
  },
  {
    href: "/friends",
    name: "Friends",
    icon: icon(
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.1.8 3.5 2.7 3.5 5.4" />
      </>,
    ),
  },
  {
    href: "/leaderboard",
    name: "Leaders",
    icon: icon(<path d="M3 20h18M5 20v-7h4.5v7M9.5 20V5h5v15M14.5 20V10H19v10" />),
  },
  {
    href: "/you",
    name: "You",
    icon: icon(
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5c.6-4 3.7-6.5 7.5-6.5s6.9 2.5 7.5 6.5" />
      </>,
    ),
  },
];

/** Tabs along the bottom on phones, links across the top on wider screens. */
export function Nav({ placement }: { placement: "top" | "bottom" }) {
  return <NavLinks placement={placement} current={usePathname()} />;
}

export function NavLinks({
  placement,
  current,
}: {
  placement: "top" | "bottom";
  current?: string;
}) {
  const top = placement === "top";
  return (
    <nav
      aria-label="Main"
      className={
        top
          ? "hidden md:block"
          : "fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      }
    >
      <ul className={top ? "flex gap-1" : "grid grid-cols-5"}>
        {LINKS.map((link) => {
          const active = current === link.href;
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center font-semibold transition-colors",
                  top
                    ? "min-h-11 rounded-full px-4"
                    : "min-h-15 flex-col justify-center gap-0.5 text-xs",
                  active ? (top ? "bg-wash" : "text-green") : "text-soft hover:text-ink",
                )}
              >
                {!top && link.icon}
                {link.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
