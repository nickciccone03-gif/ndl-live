// Derived numbers for team and rivalry pages (DESIGN.md 6.3). No DOM and no fetches: everything comes from
// loadLeague (standings.js) and loadHistory (history.js) results, so vitest and node can check it.

const pct = (w, l, t) => (w + l + t ? (w + t / 2) / (w + l + t) : null);
const result = (a, b) => (a > b ? "W" : a < b ? "L" : "T");

/** Each team's rank by a stat, highest first (1 = best). Ties share the better rank. */
export function ranksBy(teams, key) {
  const values = teams.map((t) => t[key] ?? -Infinity);
  return Object.fromEntries(teams.map((t, i) => [t.id, 1 + values.filter((v) => v > values[i]).length]));
}

/** A roster's finished weeks: opponent, both scores and the result. `weeks` is loadLeague's `weeks`. */
export function teamWeeks(weeks, rosterId) {
  return Object.entries(weeks).map(([w, pairs]) => {
    const game = pairs.find((g) => g.some((s) => s.team.id === rosterId));
    if (!game) return { week: Number(w), bye: true };
    const me = game.find((s) => s.team.id === rosterId), opp = game.find((s) => s !== me);
    return { week: Number(w), opp: opp?.team ?? null, pts: me.points, oppPts: opp?.points ?? null, res: opp ? result(me.points, opp.points) : null, game: pairs.indexOf(game) };
  }).sort((a, b) => a.week - b.week);
}

/** Every game between two franchises, regular season and championship bracket, oldest first, from a's side. */
function meetings(H, a, b) {
  return [...H.games.regular, ...H.games.playoff]
    .filter((g) => (g.a === a && g.b === b) || (g.a === b && g.b === a))
    .map((g) => {
      const mine = g.a === a;
      return { year: g.year, week: g.week, kind: g.kind, pts: mine ? g.ap : g.bp, oppPts: mine ? g.bp : g.ap, res: result(mine ? g.ap : g.bp, mine ? g.bp : g.ap) };
    })
    .sort((x, y) => x.year - y.year || x.week - y.week);
}

/** The rivalry from a's side: records, averages, biggest wins, streaks and the game log (newest first). */
export function rivalry(H, a, b) {
  const games = meetings(H, a, b);
  const tally = (list) => ({ w: list.filter((g) => g.res === "W").length, l: list.filter((g) => g.res === "L").length, t: list.filter((g) => g.res === "T").length });
  const regular = tally(games.filter((g) => g.kind === "R")), playoff = tally(games.filter((g) => g.kind !== "R")), all = tally(games);
  const biggest = (res) => games.filter((g) => g.res === res).map((g) => ({ ...g, margin: Math.abs(g.pts - g.oppPts) })).sort((x, y) => y.margin - x.margin)[0] ?? null;
  const longest = (res) => {
    let best = 0, run = 0;
    for (const g of games) { run = g.res === res ? run + 1 : 0; best = Math.max(best, run); }
    return best;
  };
  let current = null;
  if (games.length) {
    const last = games.at(-1).res;
    let n = 0;
    for (let i = games.length - 1; i >= 0 && games[i].res === last; i--) n++;
    current = { res: last, games: n };
  }
  const sum = (k) => games.reduce((s, g) => s + g[k], 0);
  return {
    a, b, games: games.length, all, regular, playoff, pct: pct(all.w, all.l, all.t),
    avgFor: games.length ? sum("pts") / games.length : null, avgAgainst: games.length ? sum("oppPts") / games.length : null,
    biggestWin: biggest("W"), biggestLoss: biggest("L"), longestWin: longest("W"), longestLoss: longest("L"), current,
    log: [...games].reverse(),
  };
}

/** One row per season, newest first: the name it played under, record, points, seed and finish. */
export function teamSeasons(H, fid) {
  return H.seasons.map((s) => {
    const games = H.games.regular.filter((g) => g.year === s.year && (g.a === fid || g.b === fid));
    let w = 0, l = 0, t = 0, pf = 0, pa = 0;
    for (const g of games) {
      const mine = g.a === fid, p = mine ? g.ap : g.bp, o = mine ? g.bp : g.ap;
      pf += p; pa += o; p > o ? w++ : p < o ? l++ : t++;
    }
    return { year: s.year, nameThen: s.franchises?.[fid] ?? null, w, l, t, pf, pa, games: games.length, pct: pct(w, l, t),
      seed: s.seeds?.[fid] ?? null, finish: s.finishes?.[fid] ?? null, live: !!s.live };
  }).filter((r) => r.games).sort((a, b) => b.year - a.year);
}

/** Owns (best record, at least `min` games), Owned by (worst) and Most played, against every opponent. */
export function rivalsOf(H, fid, min = 5) {
  const rows = Object.keys(H.managers).filter((id) => id !== fid).map((id) => rivalry(H, fid, id)).filter((r) => r.games);
  const eligible = rows.filter((r) => r.games >= min);
  const byPct = [...eligible].sort((x, y) => y.pct - x.pct || y.games - x.games);
  return { owns: byPct[0] ?? null, ownedBy: byPct.at(-1) ?? null, mostPlayed: [...rows].sort((x, y) => y.games - x.games || y.pct - x.pct)[0] ?? null, all: rows };
}

/** The record-book lists and how each names its holder (the same lists the Records screen shows). */
export const RECORD_LISTS = [
  ["high", "High score", (r) => r.who], ["low", "Low score", (r) => r.who], ["blowout", "Blowout", (r) => r.win], ["close", "Closest win", (r) => r.win],
  ["winStreak", "Win streak", (r) => r.who], ["lossStreak", "Losing streak", (r) => r.who], ["titleGame", "Title-game score", (r) => r.who],
  ["seasonPf", "Most PF in a season", (r) => r.who], ["seasonLowPf", "Fewest PF in a season", (r) => r.who],
  ["bestSeason", "Best season", (r) => r.who], ["worstSeason", "Worst season", (r) => r.who], ["lastPlace", "Last-place finishes", (r) => r.who],
];

/** Every top-10 record-book entry a franchise holds, best placing first. */
export function teamRecords(H, fid) {
  const out = [];
  for (const [key, label, holder] of RECORD_LISTS) {
    (H.records[key] ?? []).forEach((r, i) => { if (holder(r) === fid) out.push({ key, label, rank: i + 1, row: r }); });
  }
  return out.sort((a, b) => a.rank - b.rank);
}
