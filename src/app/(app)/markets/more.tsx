"use client";

import { useState, type ReactNode } from "react";

/** Rows that stay out of the way until someone asks for them. */
export function More({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && children}
      <li className="border-t border-rule">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-11 w-full text-left text-sm font-semibold text-soft hover:text-ink"
        >
          {open ? "Show fewer" : `Show ${count} more`}
        </button>
      </li>
    </>
  );
}
