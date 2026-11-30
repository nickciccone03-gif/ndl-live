import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { historyFromData } from "../history.js";
import { ranksBy, teamWeeks, rivalry, teamSeasons, rivalsOf, teamRecords, weekPulse, weekLeaders, playoffWeek, bracketRounds, semisAgree } from "../derive.js";

// A three-team league, hand-built so every number below can be checked by eye.
const tiny = {
  managers: { A: {}, B: {}, C: {} },
  seasons: [{ year: 2024, franchises: { A: "Old A" }, seeds: { A: 1 }, finishes: { A: "champion", B: "runnerUp", C: "missed" } }, { year: 2025, seeds: {}, finishes: {} }],
  games: {
    regular: [
      { year: 2024, week: 1, a: "A", ap: 100, b: "B", bp: 90, kind: "R" },
      { year: 2024, week: 2, a: "B", ap: 80, b: "A", bp: 120, kind: "R" },
      { year: 2025, week: 1, a: "A", ap: 70, b: "B", bp: 110, kind: "R" },
      { year: 2025, week: 2, a: "A", ap: 95, b: "C", bp: 95, kind: "R" },
    ],
    playoff: [{ year: 2024, week: 16, a: "A", ap: 130, b: "B", bp: 129, kind: "F" }],
  },
  records: { high: [{ who: "A", pts: 130 }, { who: "B", pts: 129 }], lossStreak: [{ who: "C" }, { who: "A" }] },
};

describe("rivalry", () => {
  const r = rivalry(tiny, "A", "B");
  it("counts regular season and playoffs apart", () => {
    expect(r.regular).toEqual({ w: 2, l: 1, t: 0 });
    expect(r.playoff).toEqual({ w: 1, l: 0, t: 0 });
    expect(r.games).toBe(4);
  });
  it("finds the biggest win and loss and the streaks", () => {
    expect(r.biggestWin).toMatchObject({ year: 2024, week: 2, margin: 40 });
    expect(r.biggestLoss).toMatchObject({ year: 2025, week: 1, margin: 40 });
    expect(r.longestWin).toBe(3);
    expect(r.current).toEqual({ res: "L", games: 1 });
  });
  it("logs newest first, from the asking side", () => {
    expect(r.log[0]).toMatchObject({ year: 2025, week: 1, pts: 70, oppPts: 110, res: "L" });
    expect(rivalry(tiny, "B", "A").log[0]).toMatchObject({ pts: 110, res: "W" });
  });
  it("is empty for a pair that never met", () => {
    expect(rivalry(tiny, "B", "C")).toMatchObject({ games: 0, pct: null, current: null });
  });
});

describe("teamSeasons", () => {
  it("adds up each season, newest first, with the name it played under", () => {
    const rows = teamSeasons(tiny, "A");
    expect(rows.map((r) => r.year)).toEqual([2025, 2024]);
    expect(rows[1]).toMatchObject({ nameThen: "Old A", w: 2, l: 0, pf: 220, seed: 1, finish: "champion" });
    expect(rows[0]).toMatchObject({ w: 0, l: 1, t: 1 });
  });
});

describe("ranksBy and teamWeeks", () => {
  it("ranks highest first and shares ties", () => {
    expect(ranksBy([{ id: 1, pf: 10 }, { id: 2, pf: 30 }, { id: 3, pf: 10 }], "pf")).toEqual({ 1: 2, 2: 1, 3: 2 });
  });
  it("reads a roster's weeks from paired games", () => {
    const side = (id, points) => ({ team: { id }, points });
    const weeks = { 2: [[side(1, 90), side(2, 100)]], 1: [[side(2, 80), side(1, 99)]] };
    expect(teamWeeks(weeks, 1).map((w) => [w.week, w.res, w.opp.id])).toEqual([[1, "W", 2], [2, "L", 2]]);
  });
});

describe("rivalsOf and teamRecords", () => {
  it("picks owns and owned-by among opponents with enough games", () => {
    const r = rivalsOf(tiny, "A", 1);
    expect(r.owns.b).toBe("B");
    expect(r.mostPlayed.b).toBe("B");
  });
  it("lists the record-book entries a team holds", () => {
    expect(teamRecords(tiny, "A").map((e) => [e.key, e.rank])).toEqual([["high", 1], ["lossStreak", 2]]);
  });
});

// The real league: derived numbers must agree with history.js's own counts.
describe("against data/history.json", () => {
  const H = historyFromData(JSON.parse(fs.readFileSync(new URL("../data/history.json", import.meta.url), "utf8")));
  const ids = Object.keys(H.managers);
  it("every rivalry matches history.js's head-to-head", () => {
    for (const a of ids) for (const b of ids) if (a !== b) {
      const r = rivalry(H, a, b), h = H.managers[a].h2h[b] ?? { w: 0, l: 0, t: 0 };
      expect([r.all.w, r.all.l, r.all.t], `${a} v ${b}`).toEqual([h.w, h.l, h.t]);
    }
  });
  it("season lines add up to the all-time regular-season record", () => {
    for (const id of ids) {
      const rows = teamSeasons(H, id), m = H.list.find((t) => t.id === id);
      expect([rows.reduce((n, r) => n + r.w, 0), rows.reduce((n, r) => n + r.l, 0)], id).toEqual([m.w, m.l]);
    }
  });
  it("finishes give each finished season one champion and one runner-up", () => {
    for (const s of H.seasons.filter((x) => x.finishes)) {
      const f = Object.values(s.finishes);
      expect([f.filter((x) => x === "champion").length, f.filter((x) => x === "runnerUp").length], String(s.year)).toEqual([1, 1]);
    }
  });
});

describe("season helpers", async () => {
  const { weekRecap, seedPreview, seasonTable, seasonBracket, seasonMarks } = await import("../derive.js");
  it("recaps a week", () => {
    const side = (id, points) => ({ team: { id }, points });
    const r = weekRecap([[side(1, 120), side(2, 80)], [side(3, 101), side(4, 99)]]);
    expect([r.high.team.id, r.low.team.id, r.closest.win.team.id, r.blowout.margin]).toEqual([1, 2, 3, 40]);
  });
  it("seeds byes for 1 and 2, then 3 v 6 and 4 v 5", () => {
    const teams = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, rank: i + 1 }));
    const p = seedPreview(teams);
    expect([p.byes.map((t) => t.id), p.games.map((g) => g.map((t) => t.id)), p.out.length]).toEqual([[1, 2], [[3, 6], [4, 5]], 2]);
  });
  it("orders a season by seed, then win % and points", () => {
    const t = seasonTable(tiny, 2024);
    expect(t.seeded.map((r) => r.fid)).toEqual(["A"]);
    expect(t.rest.map((r) => r.fid)).toEqual(["B"]);
  });
  it("groups the bracket by week and marks a season", () => {
    expect(seasonBracket(tiny, 2024).map((w) => [w.week, w.games.length])).toEqual([[16, 1]]);
    const m = seasonMarks(tiny, 2024);
    expect([m.high.pts, m.closest.margin, m.blowout.margin]).toEqual([130, 1, 40]);
  });
  it("gives every real season six seeds and six others", () => {
    const H = historyFromData(JSON.parse(fs.readFileSync(new URL("../data/history.json", import.meta.url), "utf8")));
    for (const s of H.seasons.filter((x) => x.finishes)) {
      const t = seasonTable(H, s.year);
      expect([t.seeded.length, t.rest.length], String(s.year)).toEqual([6, 6]);
      expect(seasonBracket(H, s.year).flatMap((w) => w.games).length, String(s.year)).toBe(5);
    }
  });
});

describe("bracketAgrees", async () => {
  const { bracketAgrees } = await import("../derive.js");
  const teams = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, rank: i + 1 }));
  // The shape Sleeper served on 2026-11-29: round 1 games, byes as round-2 games with a fixed t1, placement games with p.
  const bracket = (r1) => [{ r: 1, m: 1, t1: r1[0], t2: r1[1] }, { r: 1, m: 2, t1: r1[2], t2: r1[3] },
    { r: 2, m: 3, t1: 2, t2: null }, { r: 2, m: 4, t1: 1, t2: null }, { r: 2, m: 5, p: 5, t1: null, t2: null },
    { r: 3, m: 6, p: 1, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } }];
  it("agrees when the field is the top six", () => {
    expect(bracketAgrees(bracket([3, 6, 4, 5]), teams)).toEqual({ ok: true, sleeperIn: [], bylawsIn: [] });
  });
  it("names who's in on Sleeper and who's in by the rules when they differ", () => {
    expect(bracketAgrees(bracket([3, 7, 4, 5]), teams)).toEqual({ ok: false, sleeperIn: [7], bylawsIn: [6] });
  });
});

describe("weekPulse and weekLeaders", () => {
  const A = { id: 1 }, B = { id: 2 }, C = { id: 3 }, D = { id: 4 };
  const s = (team, pts, ids) => ({ team, points: pts, starters: ids.map(([id, p]) => ({ id, points: p })) });
  const pairs = [[s(A, 120, [["a", 70], ["b", 50]]), s(B, 100, [["c", 60], ["d", 40]])], [s(C, 90, [["e", 90], ["0", 0]]), s(D, 89, [["f", 80], ["g", 9]])]];
  const side = (playing, toPlay) => ({ counts: { playing, toPlay } });
  const fc = [{ win: [0.9, 0.1], sides: [side(1, 0), side(0, 2)] }, { win: [0.55, 0.45], sides: [side(0, 0), side(0, 1)] }];
  it("finds the marks, the tightest live game and starters left", () => {
    const p = weekPulse(pairs, fc, [130, 120, 100, 90, 89]);
    expect(p.high.team).toBe(A); expect(p.low.team).toBe(D); expect(p.rank).toBe(2);
    expect(p.closest).toMatchObject({ game: 1, margin: 1 }); expect(p.blowout).toMatchObject({ game: 0, margin: 20 });
    expect(p.tightest.game).toBe(1); expect(p.left).toEqual({ playing: 1, toPlay: 3, total: 7 });
  });
  it("has no tightest game once every chance is decided", () => expect(weekPulse(pairs, [{ win: [1, 0], sides: [] }]).tightest).toBeNull());
  it("ranks starters by points", () => expect(weekLeaders(pairs, 3).map((x) => [x.id, x.team.id])).toEqual([["e", 3], ["f", 4], ["a", 1]]));
});

describe("playoffWeek and bracketRounds", () => {
  const T = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, { id, name: `T${id}` }]));
  const side = (id) => ({ team: T[id], points: 0, starters: [] });
  const bracket = [{ m: 1, r: 1, t1: 3, t2: 6 }, { m: 2, r: 1, t1: 4, t2: 5 }, { m: 3, r: 2, t1: 1, t2: null }, { m: 4, r: 2, t1: 2, t2: null },
    { m: 5, r: 2, p: 5, t1: null, t2: null }, { m: 6, r: 3, p: 1, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } }, { m: 7, r: 3, p: 3, t1_from: { l: 3 }, t2_from: { l: 4 } }];
  const d = { league: { settings: { playoff_week_start: 15 } }, bracket, byId: T, matchups: [[side(3), side(6)], [side(7), side(8)], [side(4), side(5)]] };
  it("keeps the bracket's games and finds the byes in round 1", () => {
    const p = playoffWeek(d, 15);
    expect(p).toMatchObject({ round: 1, rounds: 3, label: "Quarterfinals", games: [0, 2] });
    expect(p.byes.map((t) => t.id)).toEqual([1, 2]);
  });
  it("is null in the regular season and before Sleeper sets a round", () => {
    expect(playoffWeek(d, 14)).toBeNull();
    expect(playoffWeek({ ...d, matchups: [[side(7), side(8)]] }, 17)).toBeNull();
  });
  it("lists rounds with placeholders for sides not set yet, leaving placement games out", () => {
    const r = bracketRounds(d);
    expect(r.map((x) => [x.label, x.week, x.games.length])).toEqual([["Quarterfinals", 15, 2], ["Semifinals", 16, 2], ["Championship", 17, 1]]);
    expect(r[1].games[0]).toMatchObject({ a: { team: T[1] }, b: { from: "Winner" } });
  });
});

describe("semisAgree", () => {
  const T = Object.fromEntries([1, 2, 3, 4, 5, 6].map((id) => [id, { id, rank: id }]));
  const base = [{ m: 1, r: 1, t1: 3, t2: 6, w: 3 }, { m: 2, r: 1, t1: 4, t2: 5, w: 5 }];
  it("expects 1 v the lowest seed left and 2 v the highest", () => {
    const good = semisAgree({ byId: T, bracket: [...base, { m: 3, r: 2, t1: 1, t2: 5 }, { m: 4, r: 2, t1: 2, t2: 3 }] });
    expect(good).toEqual({ ok: true, expected: [[1, 5], [2, 3]] });
    expect(semisAgree({ byId: T, bracket: [...base, { m: 3, r: 2, t1: 1, t2: 3 }, { m: 4, r: 2, t1: 2, t2: 5 }] }).ok).toBe(false);
  });
  it("waits for both quarterfinals", () => expect(semisAgree({ byId: T, bracket: [{ ...base[0], w: null }, base[1], { m: 3, r: 2, t1: 1, t2: null }] })).toBeNull());
});
