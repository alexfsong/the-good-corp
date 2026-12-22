"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVAL = 60_000;

/** Pulls in new odds, picks and results every minute while someone is looking. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    function refreshIfDue() {
      if (document.visibilityState !== "visible" || Date.now() - last < INTERVAL) return;
      last = Date.now();
      router.refresh();
    }
    const timer = setInterval(refreshIfDue, 5_000);
    document.addEventListener("visibilitychange", refreshIfDue);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfDue);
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
