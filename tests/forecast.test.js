import { describe, expect, it } from "vitest";
import { simulateSeason, rankNdl, weeklySpread } from "../lib/ported/sim.js";
import { winProbability, normalCdf, pace, scoreStatLine, scoringCoefficients } from "../lib/ported/winprob.js";
import { parseEspnScoreboard, regulationSecondsRemaining } from "../lib/ported/schedule.js";
import { powerScores } from "../lib/ported/power.js";
import { hindsightOf } from "../lib/ported/hindsight.js";

describe("win probability", () => {
  it("is a symmetric normal approximation that settles when nothing is left", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6); // Abramowitz–Stegun is good to 1.5e-7
    expect(winProbability(10, 100) + winProbability(-10, 100)).toBeCloseTo(1, 6);
    expect(winProbability(10, 100)).toBeCloseTo(0.8413, 3);
    expect([winProbability(0.1, 0), winProbability(-0.1, 0), winProbability(0, 0)]).toEqual([1, 0, 0.5]);
  });
  it("paces a player by the regulation time left", () => {
    expect(pace("playing", 10, 20, 1800, false)).toBe(20);
    expect(pace("scheduled", 0, 15, 3600, true)).toBe(0);
    expect(pace("final", 12, 30, 0, false)).toBe(12);
  });
  it("scores a stat line with the league's coefficients", () => {
    const scoring = scoringCoefficients({ pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, ff: 0 });
    expect(scoring).not.toHaveProperty("ff");
    expect(scoreStatLine({ pass_yd: 250, pass_td: 2, pass_int: 1, rush_yd: 10 }, scoring)).toBeCloseTo(18, 9);
  });
});

describe("ESPN scoreboard", () => {
  const event = (state, period, clock, a = "KC", b = "WSH") => ({ date: "2026-11-29T18:00Z", status: { type: { name: "STATUS", state, completed: state === "post" }, period, clock, displayClock: "4:12" },
    competitions: [{ competitors: [{ team: { abbreviation: a }, score: "14" }, { team: { abbreviation: b }, score: "7" }] }] });
  it("reads phases, clocks and Sleeper team codes", () => {
    const g = parseEspnScoreboard({ week: { number: 12 }, events: [event("in", 3, 252)] }, 12);
    expect(g.get("WAS")).toMatchObject({ opponent: "KC", phase: "in_progress", period: 3, clock: "4:12", secondsRemaining: 1152, score: 7 });
    expect(regulationSecondsRemaining("in_progress", 5, 300)).toBe(0);
  });
  it("refuses another week or a malformed payload", () => {
    expect(parseEspnScoreboard({ week: { number: 11 }, events: [] }, 12)).toBeNull();
    expect(parseEspnScoreboard({ week: { number: 12 }, events: [{}] }, 12)).toBeNull();
  });
});

describe("matchupForecast byes", async () => {
  const { matchupForecast } = await import("../forecast.js");
  const games = new Map(Array.from({ length: 26 }, (_, i) => [`T${i}`, { team: `T${i}`, phase: "scheduled", secondsRemaining: 3600, kickoff: "2026-11-29T18:00:00Z" }]));
  const side = (id, team) => ({ team: { id }, points: 0, starters: [{ id: `p${id}`, points: 0 }], bench: [] });
  it("treats a team missing from a full scoreboard as a bye, so the game still gets a chance", () => {
    const players = { p1: { team: "T0" }, p2: { team: "BYE" } };
    const proj = new Map([["p1", 20], ["p2", 15]]);
    const [m] = matchupForecast([[side(1), side(2)]], players, games, proj);
    expect(m.sides[1].rows.p2.state).toBe("bye");
    expect(m.win[0]).toBeGreaterThan(0.5);
  });
});

describe("NDL ranking and bracket", () => {
  it("breaks a win tie on record among the tied teams before points", () => {
    // Teams 0 and 1 tie on wins; 1 beat 0, so 1 ranks first despite fewer points.
    const n = 2, meet = new Float64Array([0, 0, 1, 0]), met = new Float64Array([0, 1, 1, 0]);
    expect(rankNdl(n, [5, 5], meet, met, [900, 800], [0.5, 0.5])).toEqual([1, 0]);
  });
  it("re-seeds the semifinals: 1 plays the lowest seed left", () => {
    // Seeds 1–6 by wins; strengths make 6 and 4 win the quarterfinals. Re-seeded, 1 meets 6 and 2 meets 4, so the
    // final is 1 v 4. A fixed bracket would have sent 6 to play 2 and 6 to the final.
    const strength = [100, 50, 10, 90, 5, 80];
    const teams = strength.map((s, i) => ({ id: `s${i + 1}`, wins: 11 - i, losses: i, ties: 0, pointsFor: 1000, expected: [s, s, s] }));
    const odds = simulateSeason({ teams, weeks: [15, 16, 17], schedule: new Map(), playoffWeekStart: 15, playoffTeams: 6, byes: 2, spread: 0, strengthDoubt: 0, runs: 20, seed: 1, played: [] });
    expect(["s1", "s4", "s6"].map((id) => odds.get(id).final)).toEqual([1, 1, 0]);
    expect(odds.get("s1").title).toBe(1);
    expect([...odds.values()].reduce((n, o) => n + o.playoffs, 0)).toBe(6);
  });
  it("reads the weekly spread from the last three finished seasons", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ season: 2025, team: `t${i % 4}`, points: i % 2 ? 120 : 80 }));
    expect(weeklySpread(rows, 2026).basis).toBe("league_history");
    expect(weeklySpread(rows.slice(0, 4), 2026)).toEqual({ spread: 25, basis: "default" });
  });
});

describe("power and hindsight", () => {
  it("offsets projections to the league's scoring level without changing order", () => {
    const { offset, scores } = powerScores([{ projected: 150, scored: 120 }, { projected: 130, scored: 120 }], 0.5);
    expect(offset).toBe(20);
    expect(scores[0]).toBeGreaterThan(scores[1]);
  });
  it("counts would've-won and could've-lost games", () => {
    const h = hindsightOf([{ week: 1, best: 120, opponentBest: 110, opponentId: 2, result: "L", points: 90, against: 100 },
      { week: 2, best: 100, opponentBest: 130, opponentId: 3, result: "W", points: 95, against: 90 }], () => [105]);
    expect([h.wouldHaveWon.length, h.couldHaveLost.length, h.optimal.wins, h.optimal.losses]).toEqual([1, 1, 1, 1]);
  });
});

describe("season odds with a live week", async () => {
  const { seasonForecast } = await import("../forecast.js");
  // Twelve teams, one QB each, week 12 live with two regular weeks left and playoffs in 15–17 (the NDL's shape).
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const teams = ids.map((id) => ({ id, name: `T${id}`, w: 6, l: 5, t: 0, pf: 1300 + id * 10, games: 11 }));
  const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
  const players = Object.fromEntries(ids.map((id) => [`p${id}`, { pos: "QB", fantasy_positions: ["QB"] }]));
  const proj = new Map(ids.map((id) => [`p${id}`, 110 + id * 2]));
  const projByWeek = new Map([12, 13, 14, 15, 16, 17].map((w) => [w, proj]));
  const pairs = (w) => [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]].map(([a, b]) => [a, b].map((id) => ({ team: byId[id], points: 120 + ((id * w) % 7), starters: [], bench: [] })));
  const d = { league: { season: "2026", settings: { playoff_week_start: 15, playoff_teams: 6 } }, teams, byId, completed: 11, shown: 12, lastRegular: 14, slots: ["QB"],
    rosters: Object.fromEntries(ids.map((id) => [id, { players: [`p${id}`], starters: [`p${id}`], reserve: [], taxi: [] }])),
    weeks: Object.fromEntries([10, 11].map((w) => [w, pairs(w)])), matchups: pairs(12) };
  const schedule = new Map([13, 14].map((w) => [w, [[1, 3], [2, 4], [5, 7], [6, 8], [9, 11], [10, 12]]]));
  const odds = (final) => {
    const liveFinals = new Map(ids.map((id) => [id, 120])), liveSd = new Map(ids.map((id) => [id, 5]));
    liveFinals.set(5, final);
    return seasonForecast(d, null, players, projByWeek, schedule, { liveFinals, liveSd, runs: 3000 }).teams.find((t) => t.id === 5);
  };
  it("a bigger live final never lowers a team's title or playoff odds, and leaves its power alone", () => {
    const low = odds(90), high = odds(170);
    expect(high.title).toBeGreaterThanOrEqual(low.title);
    expect(high.playoffs).toBeGreaterThan(low.playoffs);
    expect(high.power).toBe(low.power);
  });
});
