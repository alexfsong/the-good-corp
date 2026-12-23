"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { cx } from "./ui";

/** Slides up from the bottom on phones, sits in the middle on wider screens. */
export function SlipDialog({
  ref,
  labelledBy,
  children,
}: {
  ref: RefObject<HTMLDialogElement | null>;
  labelledBy: string;
  children: ReactNode;
}) {
  // Pages stay mounted after you leave them, so close the slip on the way out.
  useLayoutEffect(() => {
    const element = ref.current;
    return () => element?.close();
  }, [ref]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onClick={(event) => {
        // A click on the dialog itself is a click on the backdrop.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-card p-0 text-ink sm:m-auto sm:max-w-md sm:rounded-2xl"
    >
      {children}
    </dialog>
  );
}

/** A whole number, with buttons for common amounts. */
export function AmountField({
  id,
  label,
  isMoney,
  max,
  available,
  choices,
  value,
  onChange,
}: {
  id: string;
  label: string;
  isMoney?: boolean;
  max: number;
  /** The most there is, in words. */
  available: string;
  choices: { name: string; value: number }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <label htmlFor={id} className="mt-5 mb-1.5 block font-semibold">
        {label}
      </label>
      <div className="flex items-center rounded-lg border border-edge bg-paper focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-green">
        {isMoney && (
          <span aria-hidden className="pl-3 text-xl font-bold text-soft">
            $
          </span>
        )}
        <input
          id={id}
          value={value}
          onChange={(event) =>
            onChange(event.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9))
          }
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={`${id}-available`}
          className={cx(
            "h-13 w-full min-w-0 bg-transparent text-xl font-bold outline-none",
            isMoney ? "px-1.5" : "px-3",
          )}
        />
        <span id={`${id}-available`} className="shrink-0 pr-3 text-sm text-soft">
          of {available}
        </span>
      </div>
      <div className="mt-2 grid auto-cols-fr grid-flow-col gap-2">
        {choices.map((choice) => (
          <button
            key={choice.name}
            type="button"
            disabled={choice.value < 1 || choice.value > max}
            aria-pressed={value === String(choice.value)}
            onClick={() => onChange(String(choice.value))}
            className={cx(
              "min-h-11 rounded-lg border font-semibold disabled:opacity-40",
              value === String(choice.value)
                ? "border-green bg-wash"
                : "border-edge hover:not-disabled:bg-wash",
            )}
          >
            {choice.name}
          </button>
        ))}
      </div>
    </>
  );
}

/** A message that goes away by itself. */
export function useToast() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 6_000);
    return () => clearTimeout(timer);
  }, [message]);
  return [message, setMessage] as const;
}

export function Toast({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md md:bottom-6"
    >
      {message && (
        <p className="rounded-xl bg-green px-4 py-3 font-semibold text-on-green shadow-lg">{message}</p>
      )}
    </div>
  );
}
