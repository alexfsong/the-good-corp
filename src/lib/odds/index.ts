import { getDb } from "../db";
import { openQuestions, type Question } from "../questions";
import { enabledSports } from "../sports";
import { sampleSource } from "./sample";
import type { OddsSource } from "./source";
import { checkPrice, refreshOdds, refreshQuestion, refreshScores } from "./sync";
import { theOddsApi } from "./the-odds-api";

/** Real odds when there's a key, made-up ones when there isn't. */
export function getOddsSource(): OddsSource {
  const key = process.env.ODDS_API_KEY?.trim();
  return key ? theOddsApi(key) : sampleSource();
}

/**
 * Fetches odds and prices and grades finished games wherever that's due. Returns
 * false if nothing was.
 *
 * Don't call this while rendering a page. Next also renders pages to prefetch
 * them, and cuts off network requests as soon as that's done.
 */
export async function refreshEverything(): Promise<boolean> {
  const context = await getContext();
  const results = [];
  for (const sport of context.sports) {
    results.push(await refreshScores(context, sport), await refreshOdds(context, sport));
  }
  for (const question of openQuestions(new Date())) {
    results.push(await refreshQuestion(context, question));
  }
  return results.some((result) => result !== "skipped");
}

/** Gets a question's latest prices for someone about to trade. Returns whether it did. */
export async function getLatestPrice(question: Question): Promise<boolean> {
  return (await checkPrice(await getContext(), question)) === "updated";
}

async function getContext() {
  return { db: await getDb(), source: getOddsSource(), sports: enabledSports() };
}
