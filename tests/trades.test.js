import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { historyFromData } from "../history.js";
import { pickDraft, draftedId, lastDraftYear } from "../trades.js";

describe("what a traded pick became", () => {
  const H = { drafts: [
    { year: 2021, round: 1, pick: 2, franchise: "0007", from: "0010", player: { id: "15281", name: "Ja'Marr Chase" } },
    { year: 2021, round: 1, pick: 3, franchise: "0010", from: "0003", player: { id: "0000", name: "Pick not used" } },
  ] };

  it("finds the selection by the pick's original franchise or by its slot", () => {
    expect(draftedId(pickDraft(H, { year: 2021, round: 1, from: "0010" }))).toBe("15281");
    expect(draftedId(pickDraft(H, { year: 2021, round: 1, slot: 2 }))).toBe("15281");
  });

  it("tells a pick not used from a draft not on file", () => {
    expect(pickDraft(H, { year: 2021, round: 1, from: "0003" })).not.toBeNull();
    expect(draftedId(pickDraft(H, { year: 2021, round: 1, from: "0003" }))).toBeNull();
    expect(pickDraft(H, { year: 2027, round: 1, from: "0003" })).toBeNull();
    expect(lastDraftYear(H)).toBe(2021);
  });

  it("traces every traded pick in the real history to a selection, unless its draft is still to come", () => {
    const real = historyFromData(JSON.parse(fs.readFileSync(new URL("../data/history.json", import.meta.url), "utf8")));
    expect(real.drafts.every((d) => d.from)).toBe(true);
    const last = lastDraftYear(real);
    for (const t of real.trades) for (const x of t.gave.flat()) {
      if (!x.pick) continue;
      if (x.pick.year <= last) expect(pickDraft(real, x.pick), JSON.stringify(x.pick)).not.toBeNull();
    }
    // A known one: the 2021 1.02, Team Mikey D's original pick, was Ja'Marr Chase, drafted by franchise 0007.
    expect(pickDraft(real, { year: 2021, round: 1, from: "0010" })).toMatchObject({ pick: 2, franchise: "0007" });
  });
});
