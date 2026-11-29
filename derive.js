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

/** A week's four marks from its paired games: high and low score, closest game, biggest blowout. */
export function weekRecap(pairs) {
  const sides = pairs.flatMap((g, i) => g.map((s) => ({ ...s, game: i, opp: g.find((o) => o !== s) ?? null })));
  const games = pairs.filter((g) => g.length === 2).map((g, i) => {
    const [a, b] = g[0].points >= g[1].points ? g : [g[1], g[0]];
    return { game: i, win: a, lose: b, margin: a.points - b.points };
  });
  if (!sides.length) return null;
  const by = (list, f, dir) => [...list].sort((x, y) => (f(x) - f(y)) * dir)[0] ?? null;
  return { high: by(sides, (s) => s.points, -1), low: by(sides, (s) => s.points, 1), closest: by(games, (g) => g.margin, 1), blowout: by(games, (g) => g.margin, -1) };
}

/** The bracket as it would be seeded from current ranks (bylaws: 6 teams, 1 and 2 on bye, 3 v 6 and 4 v 5). */
export function seedPreview(teams, playoffTeams = 6, byes = 2) {
  const seeded = [...teams].sort((a, b) => a.rank - b.rank).slice(0, playoffTeams);
  const field = seeded.slice(byes);
  const games = [];
  for (let i = 0; i < field.length / 2; i++) games.push([field[i], field[field.length - 1 - i]]);
  return { byes: seeded.slice(0, byes), games, out: [...teams].sort((a, b) => a.rank - b.rank).slice(playoffTeams) };
}

/** A finished season's table: the playoff seeds in seed order, then the rest by win % then points (stated as such). */
export function seasonTable(H, year) {
  const s = H.seasons.find((x) => x.year === year);
  if (!s) return null;
  const rows = Object.keys(H.managers).map((fid) => {
    const r = teamSeasons(H, fid).find((x) => x.year === year);
    return r ? { fid, ...r } : null;
  }).filter(Boolean);
  const seeded = rows.filter((r) => r.seed).sort((a, b) => a.seed - b.seed);
  const rest = rows.filter((r) => !r.seed).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0) || b.pf - a.pf);
  return { seeded, rest };
}

/** The championship bracket's games for a season, grouped by week in order. */
export function seasonBracket(H, year) {
  const games = H.games.playoff.filter((g) => g.year === year);
  const weeks = [...new Set(games.map((g) => g.week))].sort((a, b) => a - b);
  return weeks.map((w) => ({ week: w, games: games.filter((g) => g.week === w) }));
}

/** A season's four marks: high and low score (no empty-lineup zeros), closest game and biggest blowout. */
export function seasonMarks(H, year) {
  const all = [...H.games.regular, ...H.games.playoff].filter((g) => g.year === year);
  if (!all.length) return null;
  const scores = all.flatMap((g) => [{ ...g, who: g.a, pts: g.ap, opp: g.b, oppPts: g.bp }, { ...g, who: g.b, pts: g.bp, opp: g.a, oppPts: g.ap }]);
  const margins = all.map((g) => g.ap >= g.bp ? { ...g, win: g.a, lose: g.b, wp: g.ap, lp: g.bp, margin: g.ap - g.bp } : { ...g, win: g.b, lose: g.a, wp: g.bp, lp: g.ap, margin: g.bp - g.ap });
  const by = (list, k, dir) => [...list].sort((x, y) => (x[k] - y[k]) * dir)[0] ?? null;
  return { high: by(scores, "pts", -1), low: by(scores.filter((s) => s.pts > 0), "pts", 1), closest: by(margins.filter((m) => m.margin > 0), "margin", 1), blowout: by(margins, "margin", -1) };
}

/**
 * Whether Sleeper's winners bracket seats the same teams the bylaws would (the top `playoffTeams` by the league's
 * standings). Round-1 games plus round-2 teams placed directly (byes, no t1_from/t2_from) are Sleeper's field;
 * placement games (p set) are ignored.
 */
export function bracketAgrees(bracket, teams, playoffTeams = 6) {
  const main = (bracket ?? []).filter((g) => g.p == null);
  const sleeper = new Set([
    ...main.filter((g) => g.r === 1).flatMap((g) => [g.t1, g.t2]),
    ...main.filter((g) => g.r === 2).flatMap((g) => [g.t1_from ? null : g.t1, g.t2_from ? null : g.t2]),
  ].filter((id) => id != null));
  const rules = new Set([...teams].sort((a, b) => a.rank - b.rank).slice(0, playoffTeams).map((t) => t.id));
  const sleeperIn = [...sleeper].filter((id) => !rules.has(id)), bylawsIn = [...rules].filter((id) => !sleeper.has(id));
  return { ok: !sleeperIn.length && !bylawsIn.length, sleeperIn, bylawsIn };
}
