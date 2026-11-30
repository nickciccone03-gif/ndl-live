import { describe, expect, it } from "vitest";
import { playerSeason, groupRanks, pickInventory, teamMoves, tradeLedger, finishStrip, groupOf, franchiseLeaders, seasonLeaders, draftRecord, withLiveSeason } from "../derive.js";

// Two weeks of a two-team league, in loadLeague's `weeks` shape.
const A = { id: 1 }, B = { id: 2 };
const side = (team, starters, bench = []) => ({ team, points: starters.reduce((s, x) => s + x.points, 0), starters, bench });
const weeks = {
  1: [[side(A, [{ id: "q1", points: 20 }, { id: "r1", points: 10 }], [{ id: "r2", points: 5 }]), side(B, [{ id: "q2", points: 15 }, { id: "r3", points: 30 }])]],
  2: [[side(A, [{ id: "q1", points: 25 }, { id: "r2", points: 8 }], [{ id: "r1", points: 2 }]), side(B, [{ id: "q2", points: 18 }, { id: "r3", points: 1 }])]],
};
const P = { q1: { pos: "QB" }, q2: { pos: "QB" }, r1: { pos: "RB" }, r2: { pos: "RB" }, r3: { pos: "CB", fantasy_positions: ["CB", "RB"] } };

describe("playerSeason", () => {
  const s = playerSeason(weeks, 1);
  it("counts bench and start points while rostered, and starts apart", () => {
    expect(s.r1).toMatchObject({ points: 12, games: 2, starts: 1, startPts: 10, ppg: 6 });
    expect(s.q1).toMatchObject({ points: 45, starts: 2 });
    expect(s.q2).toBeUndefined();
  });
  it("averages over games he scored in, not weeks rostered", () => {
    const w = { 1: [[side(A, [{ id: "z", points: 0 }])]], 2: [[side(A, [{ id: "z", points: 12 }])]] };
    expect(playerSeason(w, 1).z).toMatchObject({ games: 2, played: 1, ppg: 12 });
  });
});

describe("groupRanks", () => {
  const g = groupRanks(weeks, [1, 2], P);
  it("sums started points by group and ranks them", () => {
    expect(g[1].QB).toEqual({ points: 45, rank: 1 });
    expect(g[1].RB).toEqual({ points: 18, rank: 2 });
    expect(g[2].RB).toEqual({ points: 31, rank: 1 });
  });
  it("groups a two-way player by his first fantasy group", () => expect(groupOf(P.r3)).toBe("RB"));
});

describe("pickInventory", () => {
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const traded = [{ season: "2027", round: 1, roster_id: 1, owner_id: 12, previous_owner_id: 1 }, { season: "2028", round: 2, roster_id: 3, owner_id: 1 }];
  const inv = pickInventory(traded, ids, 4, ["2027", "2028", "2029"]);
  it("accounts for every pick exactly once", () => expect(ids.reduce((s, id) => s + inv[id].held.length, 0)).toBe(144));
  it("moves traded picks to their holder", () => {
    expect(inv[12].held).toContainEqual({ season: "2027", round: 1, from: 1 });
    expect(inv[1].away).toEqual([{ season: "2027", round: 1, to: 12 }]);
    expect(inv[1].held).toContainEqual({ season: "2028", round: 2, from: 3 });
    expect(inv[1].held.length).toBe(12);
  });
});

describe("teamMoves", () => {
  const moves = [{ roster: 1, type: "waiver", week: 2, adds: ["r2"], drops: [], bid: 7, ts: 2 }, { roster: 1, type: "free_agent", week: 1, adds: ["r1"], drops: ["x"], bid: null, ts: 1 },
    { roster: 2, type: "waiver", week: 1, adds: ["r3"], drops: [], bid: 40, ts: 3 }];
  const m = teamMoves(moves, 1, weeks);
  it("totals FAAB and adds for one roster", () => expect(m).toMatchObject({ faabSpent: 7, adds: 2, claims: 1 }));
  it("counts an added player's points from the week he was added", () => {
    expect(m.rows[0].since[0]).toEqual({ id: "r2", pts: 8, games: 1 });
    expect(m.best).toEqual({ id: "r1", pts: 12, games: 2 });
  });
});

describe("tradeLedger and finishStrip", () => {
  const H = {
    trades: [{ year: 2024, ts: 1, teams: ["A", "B"], gave: [[{ player: "p1" }], [{ faab: 5 }]] }, { year: 2025, ts: 2, teams: ["C", "A"], gave: [[{ player: "p2" }], []] }],
    seasons: [{ year: 2024, seeds: { A: 2 }, finishes: { A: "champion" } }, { year: 2025, seeds: {}, finishes: {} }],
    games: { regular: [{ year: 2024, week: 1, a: "A", ap: 90, b: "B", bp: 100, kind: "R" }, { year: 2025, week: 1, a: "A", ap: 120, b: "B", bp: 100, kind: "R" }], playoff: [] },
    managers: { A: {}, B: {} },
  };
  it("reads each trade from the franchise's side, newest first", () => {
    expect(tradeLedger(H, "A")).toEqual([{ year: 2025, ts: 2, partner: "C", got: [{ player: "p2" }], sent: [] }, { year: 2024, ts: 1, partner: "B", got: [{ faab: 5 }], sent: [{ player: "p1" }] }]);
  });
  it("lists finishes oldest first with the points rank", () => {
    expect(finishStrip(H, "A")).toEqual([{ year: 2024, seed: 2, finish: "champion", pfRank: 2 }, { year: 2025, seed: null, finish: null, pfRank: 1 }]);
  });
});

describe("franchise greats and draft record", () => {
  const H = {
    rosterScores: [
      { year: 2023, fid: "A", pid: "p1", games: 14, played: 13, starts: 12, pts: 200, startPts: 180 },
      { year: 2024, fid: "A", pid: "p1", games: 14, played: 14, starts: 14, pts: 250, startPts: 250 },
      { year: 2024, fid: "A", pid: "p2", games: 10, played: 9, starts: 2, pts: 90, startPts: 20 },
      { year: 2024, fid: "B", pid: "p2", games: 4, played: 4, starts: 4, pts: 60, startPts: 60 },
    ],
    drafts: [{ year: 2023, round: 1, pick: 3, franchise: "A", player: { id: "p1", name: "One" } }, { year: 2024, round: 2, pick: 1, franchise: "A", player: { id: "p2", name: "Two" } },
      { year: 2026, round: 1, pick: 5, franchise: "A", player: { id: "p9", name: "Rookie" } }],
  };
  it("sums a player's seasons on one franchise only", () => {
    const l = franchiseLeaders(H, "A").find((x) => x.pid === "p2");
    expect(l).toMatchObject({ pts: 90, startPts: 20, games: 10, starts: 2, years: [2024] });
    expect(franchiseLeaders(H, "A").find((x) => x.pid === "p1")).toMatchObject({ pts: 450, startPts: 430, years: [2023, 2024] });
  });
  it("finds each season's top scorer", () => expect(seasonLeaders(H, "A").map((r) => [r.year, r.pid])).toEqual([[2024, "p1"], [2023, "p1"]]));
  it("credits a pick with what he scored for the drafting team, and marks seasons not scored yet", () => {
    const d = draftRecord(H, "A");
    expect(d.map((x) => [x.player.id, x.pts, x.seasons, x.scored])).toEqual([["p9", 0, 0, false], ["p2", 90, 1, true], ["p1", 450, 2, true]]);
  });
});

describe("withLiveSeason", () => {
  const H = { rosterScores: [{ year: 2025, fid: "A", pid: "m1", games: 14, played: 14, starts: 14, pts: 100, startPts: 100 }], bestStarts: [{ year: 2025, week: 3, fid: "A", pid: "m1", pts: 22 }] };
  const live = withLiveSeason(H, weeks, 1, "A", 2026, { q1: "m1" });
  it("adds this season's rows under MFL ids where linked, Sleeper ids otherwise", () => {
    expect(franchiseLeaders(live, "A").find((x) => x.pid === "m1")).toMatchObject({ pts: 145, startPts: 145, years: [2025, 2026] });
    expect(live.rosterScores.find((r) => r.pid === "s:r1")).toMatchObject({ year: 2026, pts: 12, starts: 1 });
  });
  it("ranks live single starts with history", () => expect(live.bestStarts.filter((x) => x.fid === "A").slice(0, 2).map((x) => [x.pid, x.pts])).toEqual([["m1", 25], ["m1", 22]]));
});
