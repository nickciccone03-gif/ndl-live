// Ported from Dynasty Command: services/api/src/lineup/optimize.ts (weekly-lineup-solver-v1), types removed.
// No link back; a fix there has to be ported again by hand.
/**
 * The weekly lineup solver: pure, no I/O. Fixed assignments (locked or frozen players) are kept exactly; the rest is a
 * maximum-weight bipartite assignment of movable candidates to open slots under a lexicographic integer objective:
 *
 *   1. fill as many open slots as possible (a complete lineup, even at a negative projection);
 *   2. maximize total weekly points (compared at 0.0001-point precision);
 *   3. keep as many of the current starters as possible;
 *   4. put later-kickoff players in flexible slots (late-swap flexibility);
 *   5. move as few players between slots as possible;
 *   6. break exact ties by stable IDs (inputs are sorted, so input order never matters).
 *
 * slots: [{ key, flexible }]; fixed: Map slotKey → playerId | null;
 * candidates: [{ id, eligible: slotKey[], points, kickoff: epoch ms | null, currentSlot: slotKey | null }]
 */
export const pointScale = 10_000;
const maxRank = 20, maxOpenSlots = 24, maxAbsPoints = 200;

/** Each tier's unit strictly exceeds the largest possible sum of every lower tier over `open` slots. */
export function tierWeights(open) {
  const stay = 1, timing = open * stay + 1, keep = open * (timing * maxRank + stay) + 1;
  const point = open * (keep + timing * maxRank + stay) + 1;
  const fill = open * (maxAbsPoints * pointScale * point * 2 + point) + 1;
  return { stay, timing, keep, point, fill };
}

/** Ranks distinct kickoffs 0 (earliest or unknown) upward. */
function kickoffRanks(candidates) {
  const times = [...new Set(candidates.flatMap((c) => c.kickoff === null ? [] : [c.kickoff]))].sort((a, b) => a - b);
  return (kickoff) => kickoff === null ? 0 : times.indexOf(kickoff) + 1;
}

/** Integer weight of placing one candidate in one slot; totals compare exactly as safe integers. */
export function edgeWeight(candidate, slot, rank, w) {
  const points = Math.max(-maxAbsPoints, Math.min(maxAbsPoints, candidate.points));
  const tie = (candidate.currentSlot !== null ? w.keep : 0) + (slot.flexible ? w.timing * Math.min(rank(candidate.kickoff), maxRank) : 0)
    + (candidate.currentSlot === slot.key ? w.stay : 0);
  return w.fill + Math.round(points * pointScale) * w.point + tie;
}

/** Open slots and the movable candidates competing for them, in a canonical order. */
function prepare(input) {
  const fixedPlayers = new Set([...input.fixed.values()].filter((id) => !!id));
  const open = input.slots.filter((slot) => !input.fixed.has(slot.key));
  const openKeys = new Set(open.map((slot) => slot.key));
  const candidates = input.candidates.filter((c) => !fixedPlayers.has(c.id) && c.eligible.some((key) => openKeys.has(key)))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { open, candidates, rank: kickoffRanks(candidates), w: tierWeights(open.length) };
}

/** Returns every slot's player (null when empty). Fixed slots are returned unchanged. */
export function solveLineup(input) {
  const result = new Map(input.slots.map((slot) => [slot.key, input.fixed.get(slot.key) ?? null]));
  const { open, candidates, rank, w } = prepare(input);
  if (!open.length || !candidates.length) return result;
  if (open.length > maxOpenSlots) throw new RangeError("Too many open lineup slots for exact weights.");
  // Min-cost flow: source → candidate → slot → sink, costs negated so the cheapest flow is the heaviest assignment.
  const source = 0, sink = 1, firstCandidate = 2, firstSlot = 2 + candidates.length, size = firstSlot + open.length;
  const graph = Array.from({ length: size }, () => []);
  const add = (from, to, cost) => {
    graph[from].push({ to, cap: 1, cost, rev: graph[to].length });
    graph[to].push({ to: from, cap: 0, cost: -cost, rev: graph[from].length - 1 });
  };
  candidates.forEach((candidate, i) => {
    add(source, firstCandidate + i, 0);
    open.forEach((slot, j) => { if (candidate.eligible.includes(slot.key)) add(firstCandidate + i, firstSlot + j, -edgeWeight(candidate, slot, rank, w)); });
  });
  open.forEach((_, j) => add(firstSlot + j, sink, 0));
  for (;;) {
    // Bellman-Ford shortest path; the residual graph never has a negative cycle under successive shortest paths.
    const dist = new Array(size).fill(Infinity), prev = new Array(size).fill(null);
    dist[source] = 0;
    for (let round = 0; round < size; round++) {
      let changed = false;
      for (let u = 0; u < size; u++) {
        if (dist[u] === Infinity) continue;
        graph[u].forEach((edge, index) => {
          if (edge.cap > 0 && dist[u] + edge.cost < dist[edge.to]) { dist[edge.to] = dist[u] + edge.cost; prev[edge.to] = [u, index]; changed = true; }
        });
      }
      if (!changed) break;
    }
    // Every augmenting path adds a filled slot, worth more than any points/tie difference, so it's always taken.
    if (dist[sink] === Infinity || dist[sink] >= 0) break;
    for (let v = sink; v !== source;) {
      const [u, index] = prev[v], edge = graph[u][index];
      edge.cap -= 1; graph[v][edge.rev].cap += 1; v = u;
    }
  }
  candidates.forEach((candidate, i) => {
    for (const edge of graph[firstCandidate + i]) {
      if (edge.to >= firstSlot && edge.cap === 0 && edge.cost < 0) result.set(open[edge.to - firstSlot].key, candidate.id);
    }
  });
  return result;
}
