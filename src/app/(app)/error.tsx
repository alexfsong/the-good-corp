"use client";

import { useEffect } from "react";
import { cx, primaryButton } from "@/components/ui";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="py-10">
      <h1 className="text-3xl">Something broke on our end</h1>
      <p className="mt-3 max-w-prose text-soft">
        Your paper money and picks are safe. Try again, and if it keeps happening, come back in a few
        minutes.
      </p>
      <button type="button" onClick={() => retry()} className={cx(primaryButton, "mt-6")}>
        Try again
      </button>
    </div>
  );
}
