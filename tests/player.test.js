import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { historyFromData } from "../history.js";
import { peopleRecords } from "../owners.js";
import { playerProfile, playerTable, playerWeeks } from "../player.js";

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const H = historyFromData(read("history.json"));
const O = read("owners.json");

describe("player pages", () => {
  it("credits each stint to the owner then, under the team's name then, and orders moves newest first", () => {
    const p = playerProfile({ H, O, mfl: "13132", sid: "4035" }); // Alvin Kamara
    expect(p.draft).toMatchObject({ year: 2017, round: 1, pick: 11, franchise: "0007" });
    expect(p.stints[0]).toMatchObject({ fid: "0009", owners: ["jimi"], from: 2017, name: "Norristown Dynasty Daddy" });
    expect(p.trades).toHaveLength(7);
    const ts = p.timeline.map((e) => e.ts);
    expect(ts).toEqual([...ts].sort((a, b) => b - a));
    expect(p.timeline.at(-1).kind).toBe("draft");
    expect(Math.round(p.total.startPts)).toBe(1864); // through 2025: no live season in this history
  });

  it("marks a franchise change no trade or draft explains", () => {
    const p = playerProfile({ H, O, mfl: "0515", sid: "SEA" }); // Seahawks defense
    expect(p.timeline.filter((e) => e.kind === "gap").map((e) => [e.year, e.from, e.to])).toEqual([[2025, "0008", "0012"], [2024, "0002", "0008"]]);
  });

  it("counts a player's live weeks by roster", () => {
    const team = (id) => ({ id });
    const weeks = { 1: [[{ team: team(3), starters: [{ id: "9", points: 10 }], bench: [] }, { team: team(4), starters: [], bench: [{ id: "8", points: 2 }] }]],
      2: [[{ team: team(3), starters: [], bench: [{ id: "9", points: 4 }] }, { team: team(4), starters: [], bench: [] }]] };
    expect(playerWeeks(weeks, "9", { 3: "0001" })).toEqual([{ week: 1, fid: "0001", pts: 10, started: true }, { week: 2, fid: "0001", pts: 4, started: false }]);
    const t = playerTable({ rosterScores: [], trades: [] }, weeks, {}, 2026, { 3: "0001" });
    expect(t.find((r) => r.pid === "s:9")).toMatchObject({ startPts: 10, starts: 1, games: 2, teams: 1 });
  });

  it("ranks the all-time table by started points", () => {
    const top = playerTable(H).sort((a, b) => b.startPts - a.startPts).slice(0, 2).map((r) => H.players[r.pid].name);
    expect(top).toEqual(["Travis Kelce", "Patrick Mahomes"]);
  });
});

describe("owner records with a season in progress", () => {
  it("counts its games in records but no title, final or playoff trip from it", () => {
    const live = { ...H, seasons: H.seasons.map((s) => s.year === 2025 ? { ...s, live: true } : s) };
    const marty = peopleRecords(live, O).find((p) => p.id === "martya");
    expect(marty.titles).toBe(0);
    expect(marty.w + marty.l + marty.t).toBe(14);
    expect(marty.live?.year).toBe(2025);
    expect(marty.finishedCount).toBe(0);
  });
});
