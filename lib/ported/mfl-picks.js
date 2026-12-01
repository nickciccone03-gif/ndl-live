// Ported from Dynasty Command: services/api/src/normalizers/mfl-picks.ts (parseMflPickToken, the round ledger,
// resolveCurrentPickOrigins and sameOrderOrigins) with its owner-confirmed 2017 slots. No link back.
//
// MFL documents two trade tokens: `FP_0005_2018_2` is franchise 0005's original 2018 round-2 pick (one-based round),
// while `DP_02_05` is the current draft's round 3, pick 6 (both zero-based). Current-year tokens omit the original
// franchise, so it is reconstructed from each franchise's pick holdings when the order was set. Anything not uniquely
// supported by that evidence stays unresolved, and a season whose evidence contradicts itself resolves nothing.

/** Owner-confirmed original franchise of slots ownership can't separate (two teams that swapped whole rounds). */
export const confirmedDraftSlots = [
  { league: "43527", season: 2017, slot: 1, original: "0005", reason: "Pink Tacos' own pick (last in 2016 at 3-10). It held both first-rounders; Just The Tip held both slots in rounds 2-4." },
  { league: "43527", season: 2017, slot: 12, original: "0007", reason: "Just The Tip's own pick (9-4 in 2016)." },
];
export const confirmedSlotOrigins = (league, season, list = confirmedDraftSlots) =>
  new Map(list.filter((c) => c.league === league && c.season === season).map((c) => [c.slot, c.original]));

export const currentPickKey = (round, slot) => `${round}:${slot}`;

export function parseMflPickToken(token, season) {
  const future = /^FP_(\d{4})_(\d{4})_(\d+)$/.exec(token);
  if (future) return { kind: "future", originalFranchise: future[1], season: Number(future[2]), round: Number(future[3]) };
  const current = /^DP_(\d+)_(\d+)$/.exec(token);
  if (current) return { kind: "current", season, round: Number(current[1]) + 1, slot: Number(current[2]) + 1 };
  return null;
}

/** Assign single candidates and remove assigned originals elsewhere until nothing changes. */
function propagate(state, basis) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const [slot, candidates] of state.candidates) {
      if (state.assigned.has(slot) || candidates.size !== 1) continue;
      const [original] = candidates;
      state.assigned.set(slot, { original, basis });
      for (const [other, set] of state.candidates) if (other !== slot) set.delete(original);
      changed = true;
    }
  }
}

function roundState(round, season, franchises, moves, selections) {
  const holderOf = new Map([...franchises].map((f) => [f, f]));
  for (const move of moves) {
    const token = parseMflPickToken(move.token, move.season);
    if (token?.kind !== "future" || token.season !== season || token.round !== round) continue;
    // A move from a team that did not hold the pick means the available history is incomplete.
    if (!franchises.has(token.originalFranchise) || holderOf.get(token.originalFranchise) !== move.from || !franchises.has(move.to)) return null;
    holderOf.set(token.originalFranchise, move.to);
  }
  const chains = new Map();
  for (const move of moves) {
    const token = parseMflPickToken(move.token, move.season);
    if (token?.kind !== "current" || move.season !== season || token.round !== round) continue;
    chains.set(token.slot, [...(chains.get(token.slot) ?? []), move]);
  }
  const holderAtOrder = new Map();
  for (const [slot, chain] of chains) {
    if (chain.some((move, i) => i > 0 && move.from !== chain[i - 1].to)) return null;
    holderAtOrder.set(slot, chain[0].from);
  }
  const selectedBySlot = new Map();
  for (const sel of selections) {
    if (sel.round !== round) continue;
    if (selectedBySlot.has(sel.slot) && selectedBySlot.get(sel.slot) !== sel.franchise) return null;
    selectedBySlot.set(sel.slot, sel.franchise);
    const chain = chains.get(sel.slot);
    // A missing transfer to the selecting team makes the ownership ledger incomplete.
    if (chain && chain.at(-1).to !== sel.franchise) return null;
    if (!holderAtOrder.has(sel.slot)) holderAtOrder.set(sel.slot, sel.franchise);
  }
  const candidates = new Map(), slotsByHolder = new Map();
  for (const [slot, holder] of holderAtOrder) {
    const held = [...holderOf].filter(([, cur]) => cur === holder).map(([orig]) => orig);
    if (!held.length) return null;
    candidates.set(slot, new Set(held));
    slotsByHolder.set(holder, (slotsByHolder.get(holder) ?? 0) + 1);
  }
  for (const [holder, count] of slotsByHolder) if (count > [...holderOf.values()].filter((cur) => cur === holder).length) return null;
  return { round, holderOf, candidates, assigned: new Map() };
}

/**
 * The original franchise of each current-year pick slot for one MFL season, as Map "round:slot" →
 * { original, basis }. `moves` ({ token, from, to, timestamp, season }) must include every pick trade in the series
 * up to and including `season`; `selections` ({ round, slot, franchise }) are that season's draft results.
 */
export function resolveCurrentPickOrigins({ season, franchises: list, moves: raw, selections, draftType = null, confirmed = new Map() }) {
  const franchises = new Set(list);
  const moves = [...raw].sort((a, b) => a.timestamp - b.timestamp);
  const rounds = new Set(selections.map((s) => s.round));
  for (const move of moves) {
    const token = parseMflPickToken(move.token, move.season);
    if (token?.kind === "current" && move.season === season) rounds.add(token.round);
  }
  const states = [];
  for (const round of [...rounds].sort((a, b) => a - b)) {
    const state = roundState(round, season, franchises, moves, selections);
    if (!state) return new Map();
    propagate(state, "pick_ledger");
    states.push(state);
  }
  if (draftType === "SAME") return sameOrderOrigins(states, franchises.size, confirmed);

  const originalBySlot = new Map();
  for (const state of states) for (const [slot, { original }] of state.assigned) {
    const known = originalBySlot.get(slot);
    if (known && known !== original) return new Map();
    originalBySlot.set(slot, original);
  }
  const collect = () => { const r = new Map(); for (const s of states) for (const [slot, o] of s.assigned) r.set(currentPickKey(s.round, slot), o); return r; };
  const ledgerOnly = collect();
  const qualified = new Set(states.filter((state) => {
    const agreeing = new Set();
    for (const other of states) {
      if (other.round % 2 === state.round % 2) continue;
      for (const [slot, o] of state.assigned) if (other.assigned.get(slot)?.original === o.original) agreeing.add(slot);
    }
    return agreeing.size >= 2;
  }).map((s) => s.round));
  for (const state of states) {
    if (!qualified.has(state.round)) continue;
    for (const [slot, candidates] of state.candidates) {
      const original = originalBySlot.get(slot);
      if (state.assigned.has(slot) || !original || !candidates.has(original)) continue;
      candidates.clear(); candidates.add(original);
    }
    propagate(state, "draft_order");
  }
  const bySlot = new Map();
  for (const state of states) for (const [slot, { original }] of state.assigned) {
    if (bySlot.has(slot) && bySlot.get(slot) !== original) return ledgerOnly;
    bySlot.set(slot, original);
  }
  return collect();
}

/** Origins when MFL declares the same order every round: one original per slot across every round. */
function sameOrderOrigins(states, franchiseCount, confirmed) {
  const candidates = new Map();
  for (const state of states) for (const [slot, set] of state.candidates) {
    const known = candidates.get(slot);
    candidates.set(slot, known ? new Set([...known].filter((o) => set.has(o))) : new Set(set));
  }
  const order = new Map(), basis = new Map();
  for (const [slot, original] of confirmed) {
    if (!candidates.get(slot)?.has(original) || [...order.values()].includes(original)) return new Map();
    order.set(slot, original); basis.set(slot, "owner_confirmation");
  }
  const everyFranchiseHasASlot = candidates.size === franchiseCount;
  let changed = true;
  while (changed) {
    changed = false;
    const used = new Set(order.values());
    for (const [slot, set] of candidates) {
      if (order.has(slot)) continue;
      const open = [...set].filter((o) => !used.has(o));
      if (!open.length) return new Map();
      if (open.length === 1) { order.set(slot, open[0]); used.add(open[0]); changed = true; }
    }
    if (!everyFranchiseHasASlot) continue;
    for (const original of new Set([...candidates.values()].flatMap((s) => [...s]))) {
      if (used.has(original)) continue;
      const fits = [...candidates].filter(([slot, set]) => !order.has(slot) && set.has(original));
      if (fits.length === 1) { order.set(fits[0][0], original); used.add(original); changed = true; }
    }
  }
  const result = new Map();
  for (const state of states) for (const slot of state.candidates.keys()) {
    const original = order.get(slot), ledger = state.assigned.get(slot);
    if (ledger && original && ledger.original !== original) return new Map();
    if (original) result.set(currentPickKey(state.round, slot), ledger ?? { original, basis: basis.get(slot) ?? "draft_order" });
  }
  return result;
}
