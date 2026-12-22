import { describe, expect, it } from "vitest";
import { shortTeam, splitTeam } from "@/lib/teams";
import { parseSports } from "@/lib/sports";

describe("team names", () => {
  it("splits one-word and two-word nicknames", () => {
    expect(splitTeam("Kansas City Chiefs")).toEqual({ place: "Kansas City", nickname: "Chiefs" });
    expect(splitTeam("Portland Trail Blazers")).toEqual({ place: "Portland", nickname: "Trail Blazers" });
    expect(splitTeam("Alabama Crimson Tide")).toEqual({ place: "Alabama", nickname: "Crimson Tide" });
    // The odds service spells this one both ways.
    for (const nickname of ["Ragin' Cajuns", "Ragin Cajuns"]) {
      expect(splitTeam(`Louisiana ${nickname}`)).toEqual({ place: "Louisiana", nickname });
    }
    expect(splitTeam("Arsenal")).toEqual({ place: "", nickname: "Arsenal" });
  });

  it("uses the nickname for pros and the school for college", () => {
    expect(shortTeam("Boston Celtics", "basketball_nba")).toBe("Celtics");
    expect(shortTeam("Ohio State Buckeyes", "americanfootball_ncaaf")).toBe("Ohio State");
  });
});

describe("sports setting", () => {
  it("falls back to the default when empty or unrecognised", () => {
    expect(parseSports(undefined).map((s) => s.slug)).toEqual(["nfl", "nba"]);
    expect(parseSports("  ").map((s) => s.slug)).toEqual(["nfl", "nba"]);
    expect(parseSports("cricket").map((s) => s.slug)).toEqual(["nfl", "nba"]);
    expect(parseSports("NHL, nfl").map((s) => s.slug)).toEqual(["nhl", "nfl"]);
  });
});
