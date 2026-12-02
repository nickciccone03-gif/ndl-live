import { describe, expect, it } from "vitest";
import { playoffScenarios, exactMarks, weeksLeft } from "../scenarios.js";

// Four teams, two playoff spots, one bye, one week left: A (3-0) v D (0-3), B (2-1) v C (1-2). B and C split no
// games yet (B won their only meeting); A and B haven't met, so an A–B tie on record goes to points.
const team = (id, w, l, h2h = {}) => ({ id, w, l, t: 0, h2h });
const teams = [team(1, 3, 0), team(2, 2, 1, { 3: { w: 1, l: 0, t: 0 } }), team(3, 1, 2, { 2: { w: 0, l: 1, t: 0 } }), team(4, 0, 3)];
const schedule = new Map([[4, [[1, 4], [2, 3]]]]);
const run = () => playoffScenarios(teams, schedule, { field: 2, byes: 1 });

describe("playoff scenarios", () => {
  it("settles what no result can change", () => {
    const s = run();
    expect(s.teams.get(1).playoffs).toBe("in");
    expect(s.teams.get(4).playoffs).toBe("out");
  });

  it("clinches with a win, and never counts a tie points could break", () => {
    const s = run();
    // B beats C: B 3-1 is in and C 1-3 is out. C beats B: both 2-2 with the series 1-1, so points decide.
    expect(s.teams.get(2).clinch).toEqual([[{ winner: 2, loser: 3 }]]);
    expect(s.teams.get(3).out).toEqual([[{ winner: 2, loser: 3 }]]);
    expect(s.teams.get(2).out).toEqual([]);
    expect(s.teams.get(3).clinch).toEqual([]);
  });

  it("finds a bye that needs another team's result", () => {
    // A wins: 4-0, alone on top. Or C beats B: B can't reach A's 3 wins.
    expect(run().teams.get(1).clinchBye).toEqual([[{ winner: 1, loser: 4 }], [{ winner: 3, loser: 2 }]]);
  });

  it("locks an exact seed only when nothing is left to points", () => {
    const s = run();
    // B wins alone could leave A and B both 3-1 (no meeting, so points); B is the 2 seed only if A wins too.
    expect(s.teams.get(2).seeds).toEqual([{ seed: 2, paths: [[{ winner: 2, loser: 3 }, { winner: 1, loser: 4 }]] }]); // own result first
    expect(s.teams.get(1).seeds.find((k) => k.seed === 1).paths).toEqual([[{ winner: 1, loser: 4 }], [{ winner: 3, loser: 2 }]]);
  });

  it("gives clinch marks the race and standings use, and ignores weeks already played", () => {
    const d = { teams, completed: 3, lastRegular: 4 };
    const marks = exactMarks(d, new Map([[3, [[1, 2]]], ...schedule]), 2, 1);
    expect([...marks]).toEqual([[1, "playoffs"], [2, null], [3, null], [4, "eliminated"]]);
    expect([...weeksLeft(new Map([[3, []], [4, []], [5, []]]), 3, 4).keys()]).toEqual([4]);
  });
});

describe("seed odds", () => {
  it("shows a team's two most likely finishes, never Out for a team that's in, and Locked alone", async () => {
    const { topSeeds } = await import("../scenarios.js");
    expect(topSeeds({ playoffs: null }, [0, 0.3, 0.37, 0.33], 3)).toEqual([{ label: "3 seed", value: "37%" }, { label: "Out", value: "33%", out: true }]);
    expect(topSeeds({ playoffs: "in" }, [0.1, 0.3, 0.2, 0.4], 3).map((x) => x.label)).toEqual(["2 seed", "3 seed"]);
    expect(topSeeds({ playoffs: "in", lockedSeed: 1 }, [1, 0, 0, 0], 3)).toEqual([{ label: "1 seed", value: "Locked", locked: true }]);
    expect(topSeeds({ playoffs: null }, null, 3)).toEqual([]);
  });
});

describe("playoff odds grid row", () => {
  it("shows every seed and Out, bolds the likeliest, and never says 0 or 100 from a simulation", async () => {
    const { seedRow } = await import("../scenarios.js");
    const r = seedRow([0, 0.003, 0.37, 0.627], 3, null, new Set([2, 3, 4]));
    expect(r.map((c) => (c.cmp ?? "") + c.text)).toEqual(["·", "<1", "37", "63"]);
    // Nothing known to be impossible (no exact math yet): a 0 share reads "<1%", never a dot.
    expect(seedRow([0, 0.4, 0.6, 0], 3).map((c) => (c.cmp ?? "") + c.text)).toEqual(["<1", "40", "60", "<1"]);
    expect(r.map((c) => c.top)).toEqual([false, false, false, true]);
    expect(seedRow([0.996, 0.004, 0, 0], 3, null, new Set([1, 2])).map((c) => (c.cmp ?? "") + c.text)).toEqual([">99", "<1", "·", "·"]);
  });

  it("says <1% for a finish the exact math allows but the simulation never drew, and a dot only when it can't happen", async () => {
    const { seedRow } = await import("../scenarios.js");
    expect(seedRow([0, 0.4, 0.6, 0], 3, null, new Set([1, 2, 3])).map((c) => (c.cmp ?? "") + c.text)).toEqual(["<1", "40", "60", "·"]);
  });

  it("reads IN in a locked seed and nothing else", async () => {
    const { seedRow } = await import("../scenarios.js");
    expect(seedRow([0.9, 0.1, 0, 0], 3, 1).map((c) => c.text)).toEqual(["IN", "·", "·", "·"]);
  });
});
