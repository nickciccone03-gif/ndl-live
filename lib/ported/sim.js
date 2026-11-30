// Ported from Dynasty Command: services/api/src/intelligence/season-sim.ts (generator, normals, seedFrom and the
// simulateSeason loop: one strength offset per team per run, then every team's score every week in a fixed order,
// so the draws don't depend on the strengths). Changed for this league: each simulated season is ranked with the
// order standings.js uses (win %, then record among the tied teams, then points, then all-play), and the bracket is
// the bylaws' re-seeded one (1 and 2 on bye; 3 v 6 and 4 v 5; then 1 plays the lowest seed left and 2 the highest).
// The median game, missed-games model and trade odds aren't ported. No link back.

/** mulberry32: small, fast and good enough for sampling; seeded so results reproduce. */
function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draws (Box–Muller), two per pair of uniforms. */
function normals(random) {
  let spare = null;
  return () => {
    if (spare !== null) { const value = spare; spare = null; return value; }
    const u = Math.max(random(), Number.EPSILON), v = random();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

/** A stable seed from text (FNV-1a), for seeding a run from the evidence it reads. */
export function seedFrom(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/**
 * Order teams the way standings.js does: win share; within a tie, win % in games among the tied teams (no games
 * counts as 0, as there), then points for, then all-play win %. Ties left after that keep their input order.
 */
export function rankNdl(n, share, meet, met, points, allPlay) {
  const order = Array.from({ length: n }, (_, i) => i);
  const groups = new Map();
  for (const i of order) { const k = share[i].toFixed(6); groups.set(k, [...groups.get(k) ?? [], i]); }
  const tie = new Float64Array(n);
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (const i of g) {
      let w = 0, games = 0;
      for (const j of g) if (j !== i) { w += meet[i * n + j]; games += met[i * n + j]; }
      tie[i] = games ? w / games : 0;
    }
  }
  return order.sort((a, b) => share[b] - share[a] || tie[b] - tie[a] || points[b] - points[a] || allPlay[b] - allPlay[a] || a - b);
}

/**
 * input: { teams: [{ id, wins, losses, ties, pointsFor, expected: number[] per entry of weeks }], weeks (remaining,
 * regular season first), schedule: Map week → [[idA, idB]…], playoffWeekStart, playoffTeams (6), byes (2), spread,
 * strengthDoubt, runs, seed, played: [{ week, a, b, ap, bp }] (this season's finished games, for tiebreakers) }.
 * Returns Map id → { playoffs, bye, final, title, wins, seeds[] } as shares of runs.
 */
export function simulateSeason(input) {
  const ids = input.teams.map((t) => t.id), n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const draw = normals(generator(input.seed));
  const regular = input.weeks.filter((w) => w < input.playoffWeekStart), playoff = input.weeks.filter((w) => w >= input.playoffWeekStart);
  const field = input.playoffTeams ?? 6, byes = input.byes ?? 2;
  const expected = (team, week) => input.teams[team].expected[input.weeks.indexOf(week)] ?? 0;

  // Head-to-head and all-play so far; each run adds its own weeks.
  const baseMeet = new Float64Array(n * n), baseMet = new Float64Array(n * n), baseAllW = new Float64Array(n), baseAllG = new Float64Array(n);
  const byWeek = new Map();
  for (const g of input.played ?? []) {
    const a = index.get(g.a), b = index.get(g.b);
    if (a === undefined || b === undefined) continue;
    const credit = g.ap > g.bp ? 1 : g.ap < g.bp ? 0 : 0.5;
    baseMeet[a * n + b] += credit; baseMeet[b * n + a] += 1 - credit; baseMet[a * n + b] += 1; baseMet[b * n + a] += 1;
    const wk = byWeek.get(g.week) ?? new Map(); wk.set(a, g.ap); wk.set(b, g.bp); byWeek.set(g.week, wk);
  }
  const allPlayWeek = (scores, wins, games) => {
    for (const [t, p] of scores) for (const [o, q] of scores) { if (o === t) continue; games[t] += 1; wins[t] += p > q ? 1 : p === q ? 0.5 : 0; }
  };
  for (const wk of byWeek.values()) allPlayWeek(wk, baseAllW, baseAllG);

  const count = { playoffs: new Float64Array(n), bye: new Float64Array(n), final: new Float64Array(n), title: new Float64Array(n), wins: new Float64Array(n) };
  const seeds = Array.from({ length: n }, () => new Float64Array(field + 1));
  const doubt = input.strengthDoubt > 0 ? input.strengthDoubt : 0;

  for (let run = 0; run < input.runs; run += 1) {
    const share = input.teams.map((t) => t.wins + t.ties / 2), points = input.teams.map((t) => t.pointsFor);
    const meet = baseMeet.slice(), met = baseMet.slice(), allW = baseAllW.slice(), allG = baseAllG.slice();
    const offset = doubt ? ids.map(() => doubt * draw()) : null;
    // The live week: its projected final plus only what's still to play (liveSd); no strength doubt, since most of it
    // is already scored. A team without a liveSd keeps the full weekly spread.
    const score = (week) => ids.map((_, t) => week === input.liveWeek && input.teams[t].liveSd != null
      ? expected(t, week) + input.teams[t].liveSd * draw()
      : expected(t, week) + (offset ? offset[t] : 0) + input.spread * draw());
    for (const week of regular) {
      const s = score(week);
      for (let t = 0; t < n; t += 1) points[t] += s[t];
      for (const [ha, hb] of input.schedule.get(week) ?? []) {
        const a = index.get(ha), b = index.get(hb);
        if (a === undefined || b === undefined) continue;
        const credit = s[a] > s[b] ? 1 : s[b] > s[a] ? 0 : 0.5;
        share[a] += credit; share[b] += 1 - credit;
        meet[a * n + b] += credit; meet[b * n + a] += 1 - credit; met[a * n + b] += 1; met[b * n + a] += 1;
      }
      allPlayWeek(s.map((p, t) => [t, p]), allW, allG);
    }
    const standing = rankNdl(n, share, meet, met, points, ids.map((_, t) => allG[t] ? allW[t] / allG[t] : 0));
    for (let t = 0; t < n; t += 1) count.wins[t] += share[t];
    standing.forEach((t, place) => { seeds[t][Math.min(place, field)] += 1; });
    const seeded = standing.slice(0, field);
    seeded.forEach((t, place) => { count.playoffs[t] += 1; if (place < byes) count.bye[t] += 1; });

    // The bylaws' bracket, one round a week; the higher seed advances on a tie.
    const seedOf = new Map(seeded.map((t, i) => [t, i + 1]));
    const play = (week, a, b) => { const s = week === undefined ? null : score(week); if (!s) return seedOf.get(a) < seedOf.get(b) ? a : b; return s[b] > s[a] ? b : s[a] > s[b] ? a : (seedOf.get(a) < seedOf.get(b) ? a : b); };
    const rest = seeded.slice(byes), quarters = [];
    for (let i = 0; i < rest.length / 2; i++) quarters.push([rest[i], rest[rest.length - 1 - i]]);
    const qWeek = playoff[0], sWeek = playoff[1], fWeek = playoff[2];
    const advanced = quarters.map(([a, b]) => play(qWeek, a, b)).sort((a, b) => seedOf.get(a) - seedOf.get(b));
    const semis = [[seeded[0], advanced.at(-1)], [seeded[1], advanced[0]]];
    const finalists = semis.map(([a, b]) => play(sWeek, a, b));
    finalists.forEach((t) => { count.final[t] += 1; });
    count.title[play(fWeek, finalists[0], finalists[1])] += 1;
  }
  const of = (v) => v / input.runs;
  return new Map(ids.map((id, t) => [id, { playoffs: of(count.playoffs[t]), bye: of(count.bye[t]), final: of(count.final[t]), title: of(count.title[t]),
    wins: of(count.wins[t]), seeds: [...seeds[t]].map(of) }]));
}

/** One standard deviation of weekly scores around each team's season average, from the league's last three seasons. */
export function weeklySpread(rows, currentSeason, fallback = 25) {
  const recent = rows.filter((r) => r.points != null && r.season >= currentSeason - 3 && r.season < currentSeason);
  const groups = new Map();
  for (const r of recent) groups.set(`${r.season}:${r.team}`, [...groups.get(`${r.season}:${r.team}`) ?? [], r.points]);
  let squares = 0, count = 0;
  for (const pts of groups.values()) {
    if (pts.length < 3) continue;
    const mean = pts.reduce((a, b) => a + b, 0) / pts.length;
    for (const v of pts) { squares += (v - mean) ** 2; count += 1; }
    count -= 1; // one degree of freedom per team-season mean
  }
  return count >= 30 ? { spread: Math.round(Math.sqrt(squares / count) * 10) / 10, basis: "league_history" } : { spread: fallback, basis: "default" };
}

/** Doubt about a team's true strength: Dynasty Command's fitted ±14 at NDL's 25.5-point weekly spread, scaled to this one. */
export const strengthDoubtFor = (spread) => spread.basis === "league_history" ? Math.round(spread.spread * 14 / 25.5 * 10) / 10 : 14;
