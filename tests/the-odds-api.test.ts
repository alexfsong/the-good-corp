import { describe, expect, it } from "vitest";
import { OddsApiError, theOddsApi } from "@/lib/odds/the-odds-api";

// Shapes follow https://the-odds-api.com/liveapi/guides/v4/
const oddsBody = [
  {
    id: "bda33adca828c09dc3cac3a856aef176",
    sport_key: "americanfootball_nfl",
    sport_title: "NFL",
    commence_time: "2027-01-10T18:00:00Z",
    home_team: "Tampa Bay Buccaneers",
    away_team: "Dallas Cowboys",
    bookmakers: [
      {
        key: "fanduel",
        title: "FanDuel",
        last_update: "2027-01-09T13:33:18Z",
        markets: [
          {
            key: "h2h",
            last_update: "2027-01-09T13:33:18Z",
            outcomes: [
              { name: "Dallas Cowboys", price: 240 },
              { name: "Tampa Bay Buccaneers", price: -303 },
            ],
          },
          {
            key: "totals",
            outcomes: [
              { name: "Over", price: -110, point: 52.5 },
              { name: "Under", price: -110, point: 52.5 },
            ],
          },
        ],
      },
    ],
  },
];
const scoresBody = [
  {
    id: "a",
    sport_key: "basketball_nba",
    commence_time: "2027-01-10T03:10:38Z",
    completed: true,
    home_team: "Sacramento Kings",
    away_team: "Oklahoma City Thunder",
    scores: [
      { name: "Sacramento Kings", score: "113" },
      { name: "Oklahoma City Thunder", score: "103" },
    ],
    last_update: "2027-01-10T05:18:19Z",
  },
  {
    id: "b",
    sport_key: "basketball_nba",
    commence_time: "2027-01-11T01:10:00Z",
    completed: false,
    home_team: "Los Angeles Lakers",
    away_team: "Utah Jazz",
    scores: null,
    last_update: null,
  },
];

function respond(body: unknown, init: ResponseInit = {}) {
  const calls: { url: URL; headers: Headers }[] = [];
  const fetcher = (async (url: URL, options?: RequestInit) => {
    calls.push({ url: new URL(url), headers: new Headers(options?.headers) });
    return new Response(JSON.stringify(body), init);
  }) as unknown as typeof fetch;
  return { calls, api: theOddsApi("secret-key", fetcher) };
}

describe("The Odds API client", () => {
  it("asks for three US markets in American odds and reads the credits", async () => {
    const { api, calls } = respond(oddsBody, {
      headers: { "x-requests-remaining": "497", "x-requests-used": "3" },
    });
    const { events, credits } = await api.fetchOdds("americanfootball_nfl");
    expect(calls[0].url.pathname).toBe("/v4/sports/americanfootball_nfl/odds");
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      regions: "us",
      markets: "h2h,spreads,totals",
      oddsFormat: "american",
      dateFormat: "iso",
    });
    expect(credits).toEqual({ remaining: 497, used: 3 });
    expect(events[0]).toMatchObject({
      homeTeam: "Tampa Bay Buccaneers",
      startsAt: new Date("2027-01-10T18:00:00Z"),
    });
  });

  it("asks ten bookmakers who'll win it all, which costs one credit", async () => {
    // Season-long markets have no teams of their own.
    const [event] = oddsBody;
    const market = {
      key: "outrights",
      outcomes: [
        { name: "Dallas Cowboys", price: 900 },
        { name: "Tampa Bay Buccaneers", price: -120 },
      ],
    };
    const body = [
      { ...event, home_team: null, away_team: null, bookmakers: [{ key: "fanduel", markets: [market] }] },
    ];
    const { api, calls } = respond(body, {
      headers: { "x-requests-remaining": "496", "x-requests-used": "4" },
    });
    const { events, credits } = await api.fetchOutrights("americanfootball_nfl_super_bowl_winner");
    expect(calls[0].url.pathname).toBe("/v4/sports/americanfootball_nfl_super_bowl_winner/odds");
    const { bookmakers, ...params } = Object.fromEntries(calls[0].url.searchParams);
    expect(params).toEqual({ markets: "outrights", oddsFormat: "american", dateFormat: "iso" });
    expect(new Set(bookmakers.split(",")).size).toBe(10);
    expect(credits).toEqual({ remaining: 496, used: 4 });
    expect(events).toEqual([
      { startsAt: new Date("2027-01-10T18:00:00Z"), bookmakers: [{ key: "fanduel", markets: [market] }] },
    ]);
  });

  it("reads finished and upcoming scores", async () => {
    const { api, calls } = respond(scoresBody);
    const { events, credits } = await api.fetchScores("basketball_nba");
    expect(calls[0].url.searchParams.get("daysFrom")).toBe("3");
    expect(credits).toBeNull();
    expect(events[0]).toMatchObject({
      completed: true,
      scores: { "Sacramento Kings": 113, "Oklahoma City Thunder": 103 },
    });
    expect(events[1]).toMatchObject({ completed: false, scores: null });
  });

  it("tells a bad key from running out of credits", async () => {
    const fail = async (body: unknown, status: number) => {
      const { api } = respond(body, { status });
      return api.fetchOdds("americanfootball_nfl").catch((e: OddsApiError) => e.kind);
    };
    expect(await fail({ message: "x", error_code: "OUT_OF_USAGE_CREDITS" }, 401)).toBe("credits");
    expect(await fail({ message: "x", error_code: "INVALID_KEY" }, 401)).toBe("key");
    expect(await fail({ message: "x", error_code: "EXCEEDED_FREQ_LIMIT" }, 429)).toBe("busy");
    expect(await fail("<html>", 502)).toBe("unavailable");
  });

  it("sends the key in a header, never in the address", async () => {
    const { api, calls } = respond([]);
    await api.fetchOdds("americanfootball_nfl");
    await api.fetchScores("americanfootball_nfl");
    await api.fetchOutrights("americanfootball_nfl_super_bowl_winner");
    expect(calls).toHaveLength(3);
    for (const { url, headers } of calls) {
      expect(headers.get("x-api-key")).toBe("secret-key");
      expect(url.href).not.toContain("secret-key");
    }
  });

  it("says so when the service can't be reached", async () => {
    const broken = theOddsApi("secret-key", async () => {
      throw new TypeError("fetch failed");
    });
    const error = await broken.fetchOdds("americanfootball_nfl").catch((e) => e);
    expect(error).toMatchObject({ kind: "unavailable" });
    expect(String(error)).toContain("Couldn't reach The Odds API");
  });
});
