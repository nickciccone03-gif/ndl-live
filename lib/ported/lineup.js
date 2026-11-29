// Slot eligibility ported from Dynasty Command: services/api/src/lineup/source.ts (slotEligibility, fantasyPositions,
// eligibleSlots), plus the best-lineup call this site makes with the solver. No link back.
import { solveLineup } from "./optimize.js";

/** Slot type → Sleeper fantasy positions it accepts. Anything else (IDP, unknown) is gated rather than guessed. */
export const slotEligibility = {
  QB: ["QB"], RB: ["RB"], WR: ["WR"], TE: ["TE"], K: ["K"], DEF: ["DEF"],
  FLEX: ["RB", "WR", "TE"], WRRB_FLEX: ["RB", "WR"], REC_FLEX: ["WR", "TE"], SUPER_FLEX: ["QB", "RB", "WR", "TE"],
};

const normalizePosition = (p) => {
  const v = String(p).trim().toUpperCase();
  return v === "DST" || v === "D/ST" ? "DEF" : v || null;
};

/** Sleeper fantasy positions, normalized; eligibility never falls back to a display position when a list exists. */
export function fantasyPositions(player) {
  const list = Array.isArray(player?.fantasy_positions) ? player.fantasy_positions.filter((p) => typeof p === "string") : [];
  const values = list.length ? list : typeof player?.pos === "string" && player.pos ? [player.pos] : [];
  return [...new Set(values.map(normalizePosition).filter(Boolean))];
}

/** Starting slots keyed by position, e.g. ["QB","RB","RB"] → [{ key: "QB#0", type: "QB", accepts, flexible }…]. */
export function starterSlots(slotTypes) {
  return slotTypes.map((type, i) => ({ key: `${type}#${i}`, type, accepts: slotEligibility[type] ?? [], flexible: (slotEligibility[type]?.length ?? 0) > 1 }));
}

/**
 * The best possible lineup from a side's whole roster that week (starters and bench) by points scored, with how many
 * points it leaves on the bench. `players` maps id → { pos, fantasy_positions }. Players without a known position
 * can't be placed, so `unplaced` counts them and callers can say the number may be short.
 */
export function bestLineup(side, slotTypes, players) {
  const slots = starterSlots(slotTypes);
  const all = [...side.starters, ...side.bench].filter((x) => x.id && x.id !== "0");
  const currentSlot = new Map(side.starters.map((x, i) => [x.id, slots[i]?.key ?? null]));
  let unplaced = 0;
  const candidates = all.map((x) => {
    const positions = fantasyPositions(players?.[x.id]);
    if (!positions.length) unplaced++;
    return { id: x.id, points: x.points ?? 0, kickoff: null, currentSlot: currentSlot.get(x.id) ?? null,
      eligible: slots.filter((s) => s.accepts.some((p) => positions.includes(p))).map((s) => s.key) };
  });
  const picked = solveLineup({ slots, fixed: new Map(), candidates });
  const points = new Map(all.map((x) => [x.id, x.points ?? 0]));
  const lineup = slots.map((s) => ({ slot: s.type, id: picked.get(s.key), points: picked.get(s.key) ? points.get(picked.get(s.key)) : 0 }));
  const total = lineup.reduce((n, x) => n + (x.points ?? 0), 0);
  const actual = side.starters.reduce((n, x) => n + (x.points ?? 0), 0);
  return { lineup, total, actual, left: Math.max(0, total - actual), unplaced };
}
