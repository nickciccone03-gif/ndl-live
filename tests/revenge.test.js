import { describe, expect, it } from "vitest";
import { revengeGames } from "../derive.js";

const NOW = Date.UTC(2026, 11, 1);
const day = 864e5;
const side = (roster, ...starters) => ({ team: { id: roster, name: `R${roster}` }, starters: starters.map(([id, points]) => ({ id, points })), bench: [] });
const rosterToFid = { 1: "0001", 2: "0002", 3: "0003" };

describe("revenge games", () => {
  it("flags a starter facing a team that traded him (by MFL or Sleeper id) in the last year, and not one it dropped", () => {
    const H = {
      trades: [
        { ts: (NOW - 20 * day) / 1000, teams: ["0002", "0003"], gave: [[{ sleeper: "s1" }], []] },        // 0002 traded s1 away
        { ts: (NOW - 400 * day) / 1000, teams: ["0002", "0003"], gave: [[{ player: "m9" }], []] },         // too long ago
      ],
      moves: [{ roster: 2, ts: NOW - 5 * day, drops: ["s2"], adds: [] }],                                 // 0002 dropped s2
    };
    const pairs = [[side(1, ["s1", 20], ["s2", 8], ["s9", 30]), side(2, ["x", 10])]];
    const r = revengeGames(pairs, H, { rosterToFid, toMfl: { s9: "m9" }, now: NOW });
    expect(r.get(0).map((x) => x.sid)).toEqual(["s1"]); // s2 was only dropped; s9's trade is over a year old
    expect(r.get(0)[0]).toMatchObject({ side: 0, fid: "0001", opp: "0002" });
  });

  it("leaves out defenses and a player moved on again since he left the opponent", () => {
    const H = {
      trades: [
        { ts: (NOW - 90 * day) / 1000, teams: ["0002", "0003"], gave: [[{ sleeper: "s1" }], []] },  // 0002 -> 0003
        { ts: (NOW - 30 * day) / 1000, teams: ["0003", "0001"], gave: [[{ sleeper: "s1" }], []] },  // 0003 -> 0001
      ],
      moves: [{ roster: 2, ts: NOW - 5 * day, drops: ["BUF"], adds: [] }],
    };
    expect(revengeGames([[side(1, ["s1", 20], ["BUF", 9]), side(2)]], H, { rosterToFid, now: NOW }).size).toBe(0);
  });

  it("ignores moves by teams other than this week's opponent, and moves after `now`", () => {
    const H = { trades: [{ ts: (NOW - day) / 1000, teams: ["0003", "0002"], gave: [[{ sleeper: "s1" }], []] }],
      moves: [{ roster: 2, ts: NOW + day, drops: ["s1"], adds: [] }] };
    expect(revengeGames([[side(1, ["s1", 5]), side(2)]], H, { rosterToFid, now: NOW }).size).toBe(0);
  });
});

describe("bench regret pairs", () => {
  it("pairs a bench player only with a starter whose slot he could have taken", async () => {
    const { weekBenchRegret } = await import("../derive.js");
    const P = { a: { pos: "WR" }, b: { pos: "TE" }, c: { pos: "RB" }, d: { pos: "TE" }, e: { pos: "RB" } };
    // Started WR a 2, TE b 10, RB c 1 at FLEX; benched TE d 20 and RB e 3. Best: TE d, b at FLEX, WR a.
    const me = { team: { id: 1 }, points: 13, starters: [{ id: "a", points: 2 }, { id: "b", points: 10 }, { id: "c", points: 1 }], bench: [{ id: "d", points: 20 }, { id: "e", points: 3 }] };
    const them = { team: { id: 2 }, points: 30, starters: [], bench: [] };
    const [r] = weekBenchRegret([[me, them]], ["WR", "TE", "FLEX"], P).filter((x) => x.team.id === 1);
    expect(r.moves.map((m) => [m.out?.id, m.in?.id, !!m.shuffle])).toEqual([["c", "d", false]]); // d (TE) can fill c's FLEX
    expect(r.cost).toBe(true);
  });
});
