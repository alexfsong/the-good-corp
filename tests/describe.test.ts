import { describe, expect, it } from "vitest";
import { gradeBet } from "@/lib/betting/grade";
import type { Market, Side } from "@/lib/betting/types";
import { describePick, winCondition } from "@/lib/describe";
import {
  formatAgo,
  formatDay,
  formatMoney,
  formatPrice,
  formatProfit,
  formatSpread,
  formatTime,
  parseTimeZone,
} from "@/lib/format";

const nfl = {
  sport: "americanfootball_nfl",
  homeTeam: "Kansas City Chiefs",
  awayTeam: "Buffalo Bills",
};
const cbb = { sport: "basketball_ncaab", homeTeam: "Duke Blue Devils", awayTeam: "Michigan Wolverines" };
const pick = (market: Market, side: Side, point: number | null) => ({ market, side, point });

describe("describing picks", () => {
  it("names the pick the way a bettor would", () => {
    expect(describePick(pick("spread", "away", 3.5), nfl)).toBe("Bills +3.5");
    expect(describePick(pick("spread", "home", -3), nfl)).toBe("Chiefs \u22123");
    expect(describePick(pick("spread", "home", 0), nfl)).toBe("Chiefs PK");
    expect(describePick(pick("total", "over", 47.5), nfl)).toBe("Over 47.5");
    expect(describePick(pick("moneyline", "away", null), cbb)).toBe("Michigan to win");
  });

  it("explains what has to happen", () => {
    const cases: [Market, Side, number | null, string][] = [
      ["spread", "home", -3.5, "You win if the Chiefs win by 4 or more."],
      ["spread", "home", -3, "You win if the Chiefs win by 4 or more. If they win by exactly 3, you get your money back."],
      ["spread", "away", 3.5, "You win if the Bills win, or lose by 3 or fewer."],
      ["spread", "away", 3, "You win if the Bills win, or lose by 2 or fewer. If they lose by exactly 3, you get your money back."],
      ["spread", "away", 1.5, "You win if the Bills win, or lose by 1."],
      ["spread", "away", 1, "You win if the Bills win or tie. If they lose by exactly 1, you get your money back."],
      ["spread", "away", 0, "You win if the Bills win. A tie gets your money back."],
      ["moneyline", "home", null, "You win if the Chiefs win. A tie gets your money back."],
      ["total", "over", 47.5, "You win if the teams score 48 or more combined."],
      ["total", "under", 47, "You win if the teams score 46 or fewer combined. Exactly 47 gets your money back."],
    ];
    for (const [market, side, point, text] of cases) {
      expect(winCondition(pick(market, side, point), nfl)).toBe(text);
    }
    expect(winCondition(pick("spread", "away", 4.5), cbb)).toBe(
      "You win if Michigan wins, or loses by 4 or fewer.",
    );
    expect(winCondition(pick("moneyline", "home", null), cbb)).toBe("You win if Duke wins.");
  });

  it("promises exactly what grading pays, for every line and margin", () => {
    // Reads the sentence back as a rule and compares it with how the bet is really graded.
    for (let point = -10; point <= 10; point += 0.5) {
      const text = winCondition(pick("spread", "home", point), nfl);
      for (let margin = -14; margin <= 14; margin++) {
        const result = gradeBet(pick("spread", "home", point), { homeScore: 20 + margin, awayScore: 20 });
        const by = text.match(/win by (\d+) or more/);
        const loseBy = text.match(/lose by (\d+)/);
        const said = by
          ? margin >= Number(by[1])
          : margin > 0 ||
            (margin === 0 && (/or tie/.test(text) || Boolean(loseBy))) ||
            (margin < 0 && Boolean(loseBy) && -margin <= Number(loseBy![1]));
        expect(said, `${text} margin ${margin}`).toBe(result === "won");
        const back = text.match(/(win|lose) by exactly (\d+)/);
        const saidPush = back
          ? margin === (back[1] === "win" ? Number(back[2]) : -Number(back[2]))
          : /tie gets/.test(text) && margin === 0;
        expect(saidPush, `${text} margin ${margin}`).toBe(result === "push");
      }
    }
  });
});

describe("formatting", () => {
  it("writes money and odds", () => {
    expect(formatMoney(100_000)).toBe("$1,000");
    expect(formatMoney(2273)).toBe("$22.73");
    expect(formatMoney(2270)).toBe("$22.70");
    expect(formatProfit(2273)).toBe("+$22.73");
    expect(formatProfit(-2500)).toBe("\u2212$25");
    expect(formatProfit(0)).toBe("$0");
    expect(formatPrice(-110)).toBe("\u2212110");
    expect(formatPrice(150)).toBe("+150");
    expect(formatSpread(-6.5)).toBe("\u22126.5");
  });

  it("uses the viewer's calendar, not the server's", () => {
    const now = new Date("2027-01-10T04:30:00Z"); // 11:30 PM on the 9th in New York
    const game = new Date("2027-01-10T18:00:00Z");
    expect(formatDay(game, "America/New_York", now)).toBe("Tomorrow");
    expect(formatDay(game, "Europe/London", now)).toBe("Today");
    expect(formatDay(new Date("2027-01-17T18:00:00Z"), "America/New_York", now)).toBe("Sunday, Jan 17");
    expect(formatTime(game, "America/New_York")).toBe("1:00\u00a0PM");
    // The night the clocks go forward.
    const spring = new Date("2027-03-14T04:30:00Z");
    expect(formatDay(new Date("2027-03-14T17:00:00Z"), "America/New_York", spring)).toBe("Tomorrow");
  });

  it("falls back when the time zone cookie is nonsense", () => {
    expect(parseTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(parseTimeZone("not/a-zone")).toBe("America/New_York");
    expect(parseTimeZone(undefined)).toBe("America/New_York");
  });

  it("says how long ago", () => {
    const now = new Date("2027-01-10T12:00:00Z");
    const ago = (minutes: number) => formatAgo(new Date(now.getTime() - minutes * 60_000), now);
    expect([0, 1, 59, 60, 180, 1440, 5000].map(ago)).toEqual([
      "just now", "1 min ago", "59 min ago", "1 hour ago", "3 hours ago", "1 day ago", "3 days ago",
    ]);
  });
});
