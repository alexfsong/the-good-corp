/** A real minus sign lines up with "+" and doesn't break across lines. */
const MINUS = "\u2212";

function dollars(cents: number): string {
  const amount = Math.abs(cents) / 100;
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  });
}

/** $25 or $22.73 */
export function formatMoney(cents: number): string {
  return cents < 0 ? MINUS + dollars(cents) : dollars(cents);
}

/** The price of a share: 27¢ */
export function formatCents(cents: number): string {
  return `${cents}¢`;
}

/** 1 share or 1,250 shares */
export function formatShares(shares: number): string {
  return shares === 1 ? "1 share" : `${shares.toLocaleString("en-US")} shares`;
}

/** +$22.73 or −$25 */
export function formatProfit(cents: number): string {
  return cents > 0 ? `+${dollars(cents)}` : formatMoney(cents);
}

function signed(value: number): string {
  return value < 0 ? `${MINUS}${-value}` : `+${value}`;
}

/** American odds: −110 or +150 */
export function formatPrice(price: number): string {
  return signed(price);
}

/** A spread: +3.5, −3 or PK when neither side gets points */
export function formatSpread(point: number): string {
  return point === 0 ? "PK" : signed(point);
}

export function formatPercent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export const DEFAULT_TIME_ZONE = "America/New_York";

/** The time zone comes from a cookie, so check it before using it. */
export function parseTimeZone(value: string | undefined): string {
  if (!value) return DEFAULT_TIME_ZONE;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** 1:00 PM, with a space that never wraps */
export function formatTime(date: Date, timeZone: string): string {
  return date
    .toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" })
    .replace(/\s/, "\u00a0");
}

/** Today, Tomorrow, or Sunday, Jan 10 */
export function formatDay(date: Date, timeZone: string, now: Date): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  if (day(date) === day(now)) return "Today";
  // Count in calendar days, since the day clocks change isn't 24 hours long.
  const [year, month, dayOfMonth] = day(now).split("-").map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, dayOfMonth + 1)).toISOString().slice(0, 10);
  if (day(date) === tomorrow) return "Tomorrow";
  return date.toLocaleDateString("en-US", {
    timeZone,
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/** Jan 10 */
export function formatDate(date: Date, timeZone: string): string {
  return date.toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric" });
}

/** Feb 14, or Nov 7, 2028 when that's more than a year off */
export function formatDeadline(date: Date, timeZone: string, now: Date): string {
  const isFar = date.getTime() - now.getTime() > 365 * 24 * 3_600_000;
  return date.toLocaleDateString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: isFar ? "numeric" : undefined,
  });
}

/** just now, 12 min ago, 3 hours ago */
export function formatAgo(date: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
