// What a traded pick became: the draft selection made with it. No DOM.
//
// Picks are tied to selections by the draft slot's original franchise (draft.from, resolved at build time from MFL's
// FP_/DP_ trade tokens by scripts/build-history.mjs). A trade names a pick either by its original franchise
// ({ year, round, from }) or, once the order was set, by its slot ({ year, round, slot }). Trades show only this fact,
// not a winner: with picks and players moving this often, points can't fairly say who won a trade (owner's decision).

const index = new WeakMap();

/**
 * The selection made with a traded pick: { year, round, pick, franchise, from, player } (player as history.js shapes
 * it, { id, name, pos }, or the bare id in data/history.json; "0000" is a pick not used), or null when that draft
 * hasn't happened or isn't on file.
 */
export function pickDraft(H, pick) {
  let byKey = index.get(H);
  if (!byKey) {
    byKey = new Map();
    for (const d of H.drafts ?? []) {
      byKey.set(`${d.year}:${d.round}:s${d.pick}`, d);
      if (d.from) byKey.set(`${d.year}:${d.round}:f${d.from}`, d);
    }
    index.set(H, byKey);
  }
  return byKey.get(`${pick.year}:${pick.round}:${pick.slot ? `s${pick.slot}` : `f${pick.from}`}`) ?? null;
}

/** The player id a selection made, or null for a pick not used. */
export const draftedId = (d) => { const id = typeof d?.player === "object" ? d.player?.id : d?.player; return id && id !== "0000" ? String(id) : null; };

/** The last rookie draft on file; a traded pick for a later year hasn't been drafted yet. */
export const lastDraftYear = (H) => Math.max(0, ...(H.drafts ?? []).map((d) => d.year));
