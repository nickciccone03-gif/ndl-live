// Playoff scenarios: exact, not simulated. Every win/loss result of the regular-season games left is enumerated
// (two weeks of six games is 4,096 outcomes), and each outcome is ranked the way the bylaws rank (standings.js,
// sim.js rankNdl): record, then win % in games among the tied teams, then points for, then all-play. Points are
// unknown for games not yet played, so a tie that head-to-head doesn't settle counts as "could go either way":
// a team clinches only if it's in whichever way those break, and is eliminated only if it's out whichever way.
// From that, each team's shortest lists of this week's results that clinch a place or knock it out. No DOM.

const MAX_GAMES = 16; // 65,536 outcomes; more than that and the page shows nothing rather than stall a phone
// Every combination of this week's results is searched (3^6 = 729 for six games, a few milliseconds), so a clinch
// that needs four or five results to go one way is still found. `maxTerms` caps it for tests.
const MAX_TERMS = Infinity;

/**
 * `teams`: standings.js teams (id, w, l, t, h2h: { oppId: { w, l, t } }), records through the finished weeks.
 * `schedule`: Map week → [[idA, idB]…] for the regular-season weeks left, this week first.
 * Returns null when there's nothing to enumerate, else { week, games: [[a, b]…] this week, teams: Map id →
 * { playoffs, bye, lockedSeed, seeds: [{ seed, paths: [cond] }], clinch: [cond], clinchBye: [cond], out: [cond] } }
 * where `playoffs` / `bye` are "in" | "out" | null today, `lockedSeed` is the seed no result can change, `seeds` are
 * the exact seeds this week's results can lock, and a cond is a list of { winner, loser } results this week, all of
 * which have to happen.
 */
export function playoffScenarios(teams, schedule, { field = 6, byes = 2, maxTerms = MAX_TERMS, withPaths = true, withSeedPaths = true, seedPathsUpTo = field } = {}) {
  const weeks = [...schedule.keys()].sort((a, b) => a - b);
  const games = weeks.flatMap((w) => (schedule.get(w) ?? []).map(([a, b]) => ({ week: w, a, b })));
  if (!games.length || games.length > MAX_GAMES) return null;
  const n = teams.length, ix = new Map(teams.map((t, i) => [t.id, i]));
  if (games.some((g) => !ix.has(g.a) || !ix.has(g.b))) return null;
  const now = games.filter((g) => g.week === weeks[0]).length;

  // What's settled: wins (ties as half) and head-to-head credit and games so far.
  const baseShare = teams.map((t) => t.w + t.t / 2);
  const baseMeet = new Float64Array(n * n), baseMet = new Float64Array(n * n);
  teams.forEach((t, i) => { for (const [opp, h] of Object.entries(t.h2h ?? {})) {
    const j = ix.get(Number(opp)) ?? ix.get(opp); if (j === undefined) continue;
    baseMeet[i * n + j] += h.w + h.t / 2; baseMet[i * n + j] += h.w + h.l + h.t;
  } });

  // status[o * n + t]: bit 0/1 playoffs in/out, bit 2/3 bye in/out (neither bit: depends on points).
  // lo/hi[o * n + t]: the team's best and worst possible seed in outcome o (equal when nothing is left to points).
  const total = 1 << games.length, status = new Uint8Array(total * n), lo = new Uint8Array(total * n), hi = new Uint8Array(total * n);
  const share = new Float64Array(n), meet = new Float64Array(n * n), met = new Float64Array(n * n);
  for (let o = 0; o < total; o++) {
    share.set(baseShare); meet.set(baseMeet); met.set(baseMet);
    games.forEach((g, k) => {
      const a = ix.get(g.a), b = ix.get(g.b), [w, l] = (o >> k) & 1 ? [a, b] : [b, a];
      share[w] += 1; meet[w * n + l] += 1; met[w * n + l] += 1; met[l * n + w] += 1;
    });
    for (let t = 0; t < n; t++) {
      let above = 0, h2hAbove = 0, open = 0;
      const group = [];
      for (let j = 0; j < n; j++) { if (share[j] > share[t]) above++; else if (share[j] === share[t]) group.push(j); }
      if (group.length > 1) {
        const pct = (i) => { let w = 0, g = 0; for (const j of group) if (j !== i) { w += meet[i * n + j]; g += met[i * n + j]; } return g ? w / g : 0; };
        const mine = pct(t);
        for (const j of group) if (j !== t) { const p = pct(j); if (p > mine + 1e-9) h2hAbove++; else if (Math.abs(p - mine) <= 1e-9) open++; }
      }
      const best = above + h2hAbove + 1, worst = best + open;
      status[o * n + t] = (worst <= field ? 1 : best > field ? 2 : 0) | (worst <= byes ? 4 : best > byes ? 8 : 0);
      lo[o * n + t] = best; hi[o * n + t] = worst;
    }
  }

  // Every condition on this week's games up to MAX_TERMS results, smallest first.
  const conds = [];
  const pick = (start, chosen) => {
    if (chosen.length) conds.push(chosen.slice());
    if (chosen.length === maxTerms) return;
    for (let k = start; k < now; k++) for (const v of [1, 0]) { chosen.push([k, v]); pick(k + 1, chosen); chosen.pop(); }
  };
  pick(0, []);
  conds.sort((x, y) => x.length - y.length);
  // `bit` is a status bit, or { seed } for "this exact seed whatever else happens".
  const holds = (cond, t, bit) => {
    let mask = 0, want = 0;
    for (const [k, v] of cond) { mask |= 1 << k; if (v) want |= 1 << k; }
    const seed = typeof bit === "object" ? bit.seed : 0;
    for (let o = 0; o < total; o++) {
      if ((o & mask) !== want) continue;
      const i = o * n + t;
      if (seed ? lo[i] !== seed || hi[i] !== seed : !(status[i] & bit)) return false;
    }
    return true;
  };
  // Whether a seed can be locked at all (some outcome leaves the team exactly there), so impossible seeds skip the search.
  const reachable = (t, seed) => { for (let o = 0; o < total; o++) if (lo[o * n + t] === seed && hi[o * n + t] === seed) return true; return false; };
  const results = (cond) => cond.map(([k, v]) => { const g = games[k]; return v ? { winner: g.a, loser: g.b } : { winner: g.b, loser: g.a }; });
  // The shortest conditions that guarantee `bit`, skipping any that contain a shorter one already found.
  const paths = (t, bit) => {
    const found = [];
    for (const c of conds) {
      if (found.some((f) => f.every(([k, v]) => c.some(([k2, v2]) => k2 === k && v2 === v)))) continue;
      if (holds(c, t, bit)) found.push(c);
    }
    return found;
  };

  const out = new Map();
  teams.forEach((team, t) => {
    const playoffs = holds([], t, 1) ? "in" : holds([], t, 2) ? "out" : null;
    const bye = holds([], t, 4) ? "in" : holds([], t, 8) ? "out" : null;
    // Own result first, then fewest results; a list that needs another team's game to go a certain way reads after.
    const mine = ([k]) => games[k].a === team.id || games[k].b === team.id;
    const own = (c) => c.some(mine) ? 0 : 1;
    // Within a path, the team's own result reads first ("Win vs X + Y win vs Z").
    const order = (list) => list.sort((x, y) => x.length - y.length || own(x) - own(y)).map((c) => results([...c].sort((p, q) => (mine(p) ? 0 : 1) - (mine(q) ? 0 : 1))));
    const lockedSeed = playoffs === "in" ? Array.from({ length: field }, (_, k) => k + 1).find((k) => holds([], t, { seed: k })) ?? null : null;
    // Every finish some outcome allows: seeds 1..field, and field + 1 for missing. The odds grid says "<1%" rather than
    // "·" for one the simulation never drew, since only the exact math can say never.
    const possible = new Set();
    for (let o = 0; o < total; o++) for (let r = lo[o * n + t]; r <= hi[o * n + t]; r++) possible.add(Math.min(r, field + 1));
    if (!withPaths) { out.set(team.id, { playoffs, bye, lockedSeed, possible, seeds: [], clinch: [], clinchBye: [], out: [] }); return; }
    const seeds = !withSeedPaths || playoffs === "out" || lockedSeed ? [] : Array.from({ length: Math.min(field, seedPathsUpTo) }, (_, k) => k + 1)
      .filter((k) => reachable(t, k)).map((k) => ({ seed: k, paths: order(paths(t, { seed: k })) })).filter((x) => x.paths.length);
    out.set(team.id, {
      playoffs, bye, lockedSeed, possible, seeds,
      clinch: playoffs ? [] : order(paths(t, 1)),
      clinchBye: bye || playoffs === "out" ? [] : order(paths(t, 4)),
      out: playoffs ? [] : order(paths(t, 2)),
    });
  });
  return { week: weeks[0], weeksLeft: weeks.length, games: games.filter((g) => g.week === weeks[0]).map((g) => [g.a, g.b]), teams: out };
}

/** The regular-season weeks still to play from a loaded schedule: after the last completed week, through the last regular one. */
export const weeksLeft = (schedule, completed, lastRegular) => new Map([...(schedule ?? [])].filter(([w]) => w > completed && w <= lastRegular));

const markCache = new WeakMap();
/**
 * Exact clinch marks from the enumeration, as clinch.js's clinchStatus returns them: "bye" | "playoffs" |
 * "eliminated" | null by team id. Null (use clinchStatus) when the schedule isn't loaded or no regular weeks are left.
 * The race, the Odds table and Standings use it, so none says ">99%" about a team the scenarios call clinched.
 */
export function exactMarks(d, schedule, field = 6, byes = 2) {
  if (!d || !schedule) return null;
  const key = `${d.completed}:${d.teams.map((t) => `${t.id}-${t.w}-${t.l}-${t.t}`).join(",")}`;
  const cached = markCache.get(schedule);
  if (cached?.key === key) return cached.marks;
  const s = playoffScenarios(d.teams, weeksLeft(schedule, d.completed, d.lastRegular), { field, byes, withPaths: false });
  const marks = s ? new Map(d.teams.map((t) => { const x = s.teams.get(t.id);
    return [t.id, x.playoffs === "out" ? "eliminated" : x.playoffs === "in" ? (x.bye === "in" ? "bye" : "playoffs") : null]; })) : null;
  markCache.set(schedule, { key, marks });
  return marks;
}

/** A simulated share as a label: never 100% or 0%, which only the exact enumeration can say. */
export const pct = (p) => p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;

/**
 * A team's two most likely finishes from the simulation's seed shares (`seeds[k]`: share of seasons finishing seed
 * k + 1; the last entry, missing the playoffs), most likely first: [{ label: "4 seed" | "Out", value: "37%" }]. Each
 * team's own spread, so two teams can share a seed among their options. A team the enumeration calls in never shows
 * Out; a seed no result can change shows alone as Locked. Empty without simulation odds.
 */
export function topSeeds(x, seeds, field) {
  if (x.lockedSeed) return [{ label: `${x.lockedSeed} seed`, value: "Locked", locked: true }];
  if (!seeds?.length) return [];
  return seeds.map((p, k) => ({ k, p })).filter(({ k, p }) => p > 0 && !(k >= field && x.playoffs === "in"))
    .sort((a, b) => b.p - a.p || a.k - b.k).slice(0, 2)
    .map(({ k, p }) => k >= field ? { label: "Out", value: pct(p), out: true } : { label: `${k + 1} seed`, value: pct(p) });
}

/**
 * One team's row of the Playoff odds grid: a cell per seed 1..field and one for missing the playoffs, from the
 * simulation's seed shares. Each cell is { text, cmp: "<" | ">" | null, pct, top, nil }: "37" (pct), "<1" or ">99"
 * (never 0 or 100 from a simulation), "·" only for a finish known to be impossible (`possible`: the set of seeds, and
 * field + 1 for missing, that can still happen; null when nothing is known, so every 0 share reads "<1"), or
 * "IN" in the seed the exact math has locked (the rest of that row then reads "·"). `top` marks the team's most likely
 * finish (its locked seed when it has one).
 */
export function seedRow(seeds, field, lockedSeed = null, possible = null) {
  const n = field + 1, s = Array.from({ length: n }, (_, k) => seeds?.[k] ?? 0);
  const top = lockedSeed ? lockedSeed - 1 : s.reduce((b, v, i) => v > s[b] ? i : b, 0);
  return s.map((p, k) => {
    if (lockedSeed) return k === lockedSeed - 1 ? { text: "IN", cmp: null, pct: false, top: true, nil: false } : { text: "·", cmp: null, pct: false, top: false, nil: true };
    // A dot only where it's known to be impossible; with nothing known (no exact math yet), a 0 share reads "<1%",
    // which is always true.
    if (!p && possible && !possible.has(k + 1)) return { text: "·", cmp: null, pct: false, top: false, nil: true };
    if (!p) return { text: "1", cmp: "<", pct: true, top: false, nil: false };
    if (p < 0.005) return { text: "1", cmp: "<", pct: true, top: k === top, nil: false };
    if (p >= 0.995) return { text: "99", cmp: ">", pct: true, top: k === top, nil: false };
    return { text: String(Math.round(p * 100)), cmp: null, pct: true, top: k === top, nil: false };
  });
}
