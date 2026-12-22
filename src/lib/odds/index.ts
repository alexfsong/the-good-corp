import { getDb } from "../db";
import { enabledSports } from "../sports";
import { sampleSource } from "./sample";
import type { OddsSource } from "./source";
import { refreshOdds, refreshScores } from "./sync";
import { theOddsApi } from "./the-odds-api";

/** Real odds when there's a key, sample games when there isn't. */
export function getOddsSource(): OddsSource {
  const key = process.env.ODDS_API_KEY?.trim();
  return key ? theOddsApi(key) : sampleSource();
}

/**
 * Fetches odds and grades finished games wherever that's due. Returns false if
 * nothing was.
 *
 * Don't call this while rendering a page. Next also renders pages to prefetch
 * them, and cuts off network requests as soon as that's done.
 */
export async function refreshEverything(): Promise<boolean> {
  const sports = enabledSports();
  const context = { db: await getDb(), source: getOddsSource(), sports };
  let changed = false;
  for (const sport of sports) {
    const results = [await refreshScores(context, sport), await refreshOdds(context, sport)];
    changed ||= results.some((result) => result !== "skipped");
  }
  return changed;
}
