import { z } from "zod";
import type { Credits, OddsSource } from "./source";

const BASE_URL = "https://api.the-odds-api.com/v4";

/**
 * US sportsbooks that price whole seasons, plus exchanges, where most election
 * betting happens. Ten bookmakers cost the same as one region.
 */
const OUTRIGHT_BOOKMAKERS = [
  "fanduel", "draftkings", "betmgm", "betrivers", "espnbet",
  "betonlineag", "bovada", "betfair_ex_uk", "smarkets", "matchbook",
];

const oddsResponse = z.array(
  z.object({
    id: z.string(),
    commence_time: z.iso.datetime({ offset: true }),
    home_team: z.string().nullish(),
    away_team: z.string().nullish(),
    bookmakers: z.array(
      z.object({
        key: z.string(),
        markets: z.array(
          z.object({
            key: z.string(),
            outcomes: z.array(
              z.object({
                name: z.string(),
                price: z.number(),
                point: z.number().nullish(),
              }),
            ),
          }),
        ),
      }),
    ),
  }),
);

const scoresResponse = z.array(
  z.object({
    id: z.string(),
    completed: z.boolean(),
    home_team: z.string().nullable(),
    away_team: z.string().nullable(),
    scores: z
      .array(z.object({ name: z.string(), score: z.string().nullable() }))
      .nullable(),
  }),
);

export class OddsApiError extends Error {
  constructor(
    readonly kind: "key" | "credits" | "busy" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

/** Client for https://the-odds-api.com. Docs: https://the-odds-api.com/liveapi/guides/v4/ */
export function theOddsApi(apiKey: string, fetcher: typeof fetch = fetch): OddsSource {
  async function get(path: string, params: Record<string, string>) {
    const url = new URL(`${BASE_URL}${path}`);
    url.search = new URLSearchParams(params).toString();

    let response: Response;
    try {
      response = await fetcher(url, {
        // Not in the address, where the key could end up in logs.
        headers: { "x-api-key": apiKey },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : "network error";
      throw new OddsApiError("unavailable", `Couldn't reach The Odds API (${reason})`);
    }

    if (!response.ok) throw await readError(response);
    return { body: await response.json(), credits: readCredits(response.headers) };
  }

  return {
    isSample: false,

    async fetchOdds(sportKey) {
      const { body, credits } = await get(`/sports/${sportKey}/odds`, {
        regions: "us",
        markets: "h2h,spreads,totals",
        oddsFormat: "american",
        dateFormat: "iso",
      });
      const events = oddsResponse.parse(body).flatMap((event) =>
        event.home_team && event.away_team
          ? [
              {
                id: event.id,
                homeTeam: event.home_team,
                awayTeam: event.away_team,
                startsAt: new Date(event.commence_time),
                bookmakers: event.bookmakers,
              },
            ]
          : [],
      );
      return { events, credits };
    },

    async fetchScores(sportKey) {
      const { body, credits } = await get(`/sports/${sportKey}/scores`, {
        daysFrom: "3",
        dateFormat: "iso",
      });
      const events = scoresResponse.parse(body).flatMap((event) =>
        event.home_team && event.away_team
          ? [
              {
                id: event.id,
                homeTeam: event.home_team,
                awayTeam: event.away_team,
                completed: event.completed,
                scores: readScores(event.scores),
              },
            ]
          : [],
      );
      return { events, credits };
    },

    async fetchOutrights(key) {
      const { body, credits } = await get(`/sports/${key}/odds`, {
        bookmakers: OUTRIGHT_BOOKMAKERS.join(","),
        markets: "outrights",
        oddsFormat: "american",
        dateFormat: "iso",
      });
      const events = oddsResponse.parse(body).map((event) => ({
        startsAt: new Date(event.commence_time),
        bookmakers: event.bookmakers,
      }));
      return { events, credits };
    },
  };
}

function readScores(
  scores: { name: string; score: string | null }[] | null,
): Record<string, number> | null {
  if (!scores) return null;
  const result: Record<string, number> = {};
  for (const { name, score } of scores) {
    if (score === null || !/^\d+$/.test(score.trim())) return null;
    result[name] = Number(score);
  }
  return result;
}

function readCredits(headers: Headers): Credits | null {
  const remaining = Number(headers.get("x-requests-remaining") ?? NaN);
  const used = Number(headers.get("x-requests-used") ?? NaN);
  if (!Number.isFinite(remaining) || !Number.isFinite(used)) return null;
  // The provider can report fractions. Round against ourselves.
  return { remaining: Math.floor(remaining), used: Math.ceil(used) };
}

async function readError(response: Response): Promise<OddsApiError> {
  const body = await response.json().catch(() => null);
  const code = typeof body?.error_code === "string" ? body.error_code : "";
  if (code === "OUT_OF_USAGE_CREDITS") {
    return new OddsApiError("credits", "The Odds API is out of credits until the 1st");
  }
  if (response.status === 401 || response.status === 403) {
    return new OddsApiError("key", `The Odds API rejected the key (${code || response.status})`);
  }
  if (response.status === 429) {
    return new OddsApiError("busy", "The Odds API is rate limiting us");
  }
  return new OddsApiError("unavailable", `The Odds API returned ${code || response.status}`);
}
