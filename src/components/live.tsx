"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVAL = 60_000;
/** Look again soon after opening, in case someone else's visit was already fetching a result. */
const SECOND_LOOK = 10_000;

/** Has the server fetch new odds and results, and says whether there was anything new. */
async function updateServer(): Promise<boolean> {
  try {
    const response = await fetch("/api/refresh", { method: "POST" });
    return response.ok && (await response.json()).changed;
  } catch {
    return false;
  }
}

/** Keeps odds, picks and results current while someone is looking. */
export function LiveUpdates() {
  const router = useRouter();
  useEffect(() => {
    let next = Date.now() + SECOND_LOOK;
    let left = false;

    // The page was just rendered, so only show it again if something changed.
    updateServer().then((changed) => {
      if (changed && !left) router.refresh();
    });

    async function updateIfDue() {
      if (document.visibilityState !== "visible" || Date.now() < next) return;
      next = Date.now() + INTERVAL;
      await updateServer();
      // Friends may have made picks too, so always show the latest.
      if (!left) router.refresh();
    }
    const timer = setInterval(updateIfDue, 5_000);
    document.addEventListener("visibilitychange", updateIfDue);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", updateIfDue);
    };
  }, [router]);
  return null;
}

/** Tells the server which time zone to show game times in. */
export function TimeZone({ current }: { current: string }) {
  const router = useRouter();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || zone === current) return;
    document.cookie = `tz=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [current, router]);
  return null;
}
