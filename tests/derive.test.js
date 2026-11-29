import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { historyFromData } from "../history.js";
import { ranksBy, teamWeeks, rivalry, teamSeasons, rivalsOf, teamRecords } from "../derive.js";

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
