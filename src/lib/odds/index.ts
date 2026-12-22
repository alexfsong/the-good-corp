import { getDb } from "../db";
import { enabledSports, type Sport } from "../sports";
import { sampleSource } from "./sample";
import type { OddsSource } from "./source";
import { refreshOdds, refreshScores } from "./sync";
import { theOddsApi } from "./the-odds-api";

/** Real odds when there's a key, sample games when there isn't. */
export function getOddsSource(): OddsSource {
  const key = process.env.ODDS_API_KEY?.trim();
  return key ? theOddsApi(key) : sampleSource();
}

async function context() {
  return { db: await getDb(), source: getOddsSource(), sports: enabledSports() };
}

/** Updates a sport's odds if they're due, then grades anything that has finished. */
export async function refreshSport(sport: Sport): Promise<void> {
  const ctx = await context();
  await refreshOdds(ctx, sport);
  await refreshScores(ctx);
}

export async function gradeFinishedGames(): Promise<void> {
  await refreshScores(await context());
}

export async function refreshEverything(): Promise<void> {
  const ctx = await context();
  await refreshScores(ctx);
  for (const sport of ctx.sports) await refreshOdds(ctx, sport);
}
