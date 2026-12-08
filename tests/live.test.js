import { describe, expect, it } from "vitest";
import { sideLeaders } from "../src/live.js";

const side = (pts) => ({ starters: Object.entries(pts).map(([id, points]) => ({ id, points })).concat([{ id: "0", points: 0 }]) });
const fc = (rows) => ({ rows: Object.fromEntries(Object.entries(rows).map(([id, [state, projection]]) => [id, { id, state, projection }])) });

describe("ticker leaders", () => {
  const s = side({ a: 0, b: 12.5, c: 4, d: 0, e: 0 });
  const f = fc({ a: ["scheduled", 20], b: ["final", 9], c: ["playing", 6], d: ["bye", null], e: ["scheduled", 7] });

  it("shows top scorers so far while live, then the best projection still to play, never a 0 for a player yet to play", () => {
    expect(sideLeaders(s, f, "live")).toEqual([{ id: "b", points: 12.5, proj: false }, { id: "c", points: 4, proj: false }]);
    expect(sideLeaders(s, f, "live", 3)).toEqual([{ id: "b", points: 12.5, proj: false }, { id: "c", points: 4, proj: false }, { id: "a", points: 20, proj: true }]);
  });
  it("shows the best projections before kickoff and leaves a bye out", () => {
    const zero = side({ a: 0, b: 0, c: 0, d: 0, e: 0 });
    expect(sideLeaders(zero, f, "soon", 5).map((x) => x.id)).toEqual(["a", "b", "e", "c"]);
  });
  it("shows top scorers once the week is final", () => {
    expect(sideLeaders(s, null, "final")).toEqual([{ id: "b", points: 12.5, proj: false }, { id: "c", points: 4, proj: false }]);
  });
  it("counts a 0 as not played yet when ESPN is unreachable", () => {
    const g = fc({ a: ["unknown", 20], b: ["unknown", 9], c: ["unknown", 6], d: ["unknown", 3], e: ["unknown", 7] });
    expect(sideLeaders(s, g, "live", 3)).toEqual([{ id: "b", points: 12.5, proj: false }, { id: "c", points: 4, proj: false }, { id: "a", points: 20, proj: true }]);
  });
});
