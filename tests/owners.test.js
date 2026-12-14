import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { historyFromData } from "../history.js";
import { ownershipProblems, peopleRecords, ownersIn, franchiseOwners, yearsLabel } from "../owners.js";

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const H = historyFromData(read("history.json"));
const O = read("owners.json");
// Every season each franchise played in history.json, plus the current Sleeper season.
const played = {};
for (const g of [...H.games.regular, ...H.games.playoff]) for (const f of [g.a, g.b]) (played[f] ??= new Set()).add(g.year);
const seasonsByFid = Object.fromEntries(Object.entries(played).map(([f, ys]) => [f, [...ys, 2026]]));

describe("data/owners.json", () => {
  it("has exactly one owner on file for every franchise-season played", () => {
    expect(ownershipProblems(O, seasonsByFid)).toEqual([]);
  });

  it("catches a gap and an overlap", () => {
    const gap = { people: { a: "A", b: "B" }, franchises: { "0001": [{ from: 2015, to: 2016, owners: ["a"] }, { from: 2018, owners: ["b"] }] } };
    expect(ownershipProblems(gap, { "0001": [2015, 2016, 2017, 2018] })).toEqual(["0001 2017: no owner"]);
    const overlap = { people: { a: "A", b: "B" }, franchises: { "0001": [{ from: 2015, to: 2017, owners: ["a"] }, { from: 2017, owners: ["b"] }] } };
    expect(ownershipProblems(overlap, { "0001": [2017] })).toEqual(["0001 2017: 2 stints overlap"]);
    const unknown = { people: {}, franchises: { "0001": [{ from: 2015, owners: ["zz"] }] } };
    expect(ownershipProblems(unknown, { "0001": [2015] })).toEqual(["0001 from 2015: unknown person zz"]);
  });

  it("credits every title to whoever held the team that year", () => {
    const people = peopleRecords(H, O);
    expect(people.reduce((n, p) => n + p.titles, 0)).toBe(H.seasons.filter((s) => s.champion).length);
    const champ = (y) => ownersIn(O, H.seasons.find((s) => s.year === y).champion, y);
    expect(champ(2016)).toEqual(["jared"]);
    expect(champ(2025)).toEqual(["martya"]);
    expect(people.find((p) => p.id === "martya").titleYears).toEqual([2025]);
  });

  it("splits a franchise's record between its owners", () => {
    const people = peopleRecords(H, O);
    const rows = franchiseOwners(H, O, "0008", people);
    expect(rows.map((r) => r.owners[0])).toEqual(["mattc", "mikek", "willb", "daltonb", "martya"]);
    const team = H.list.find((t) => t.id === "0008");
    expect(rows.reduce((n, r) => n + r.w, 0)).toBe(team.w);
    expect(rows.reduce((n, r) => n + r.l, 0)).toBe(team.l);
  });

  it("labels year spans", () => {
    expect(yearsLabel(2015, 2016)).toBe("2015–16");
    expect(yearsLabel(2017, null)).toBe("2017–");
    expect(yearsLabel(2015, 2015)).toBe("2015");
  });
});
