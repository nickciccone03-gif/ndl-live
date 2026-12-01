import { bestLineup, fantasyPositions, slotEligibility } from "./lib/ported/lineup.js";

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

/**
 * A season's title game: champion and runner-up with their final scores and seeds, or null before it's played.
 * From the championship bracket's "F" game, so it matches the plates.
 */
export function seasonFinal(H, year) {
  const s = H.seasons.find((x) => x.year === year);
  const g = H.games.playoff.find((x) => x.year === year && x.kind === "F");
  if (!s?.champion || !g) return null;
  const champAt = g.a === s.champion ? "a" : "b", other = champAt === "a" ? "b" : "a";
  return { year, champion: s.champion, runnerUp: g[other], cp: g[`${champAt}p`], rp: g[`${other}p`],
    cseed: s.seeds?.[s.champion] ?? null, rseed: s.seeds?.[g[other]] ?? null, week: g.week };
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

// ---- Team pages, phase T1 (DESIGN.md 11): roster numbers, draft capital, moves, opponents, trades. ----

const GROUP_KEYS = ["QB", "RB", "WR", "TE", "K", "DEF"];
/** The fantasy group a player counts in: his position, else his first listed fantasy position that is a group (Travis Hunter is a CB who plays WR). */
export const groupOf = (p) => (GROUP_KEYS.includes(p?.pos) ? p.pos : p?.fantasy_positions?.find((x) => GROUP_KEYS.includes(x)) ?? null);

/**
 * Each player's season on one roster: points scored while on it (bench or start), weeks on it, starts, and points per
 * game played. A week he scored nothing (a bye, out injured) isn't a game, so it doesn't drag his average down.
 */
export function playerSeason(weeks, rosterId) {
  const out = {};
  for (const pairs of Object.values(weeks)) {
    const me = pairs.flat().find((s) => s.team.id === rosterId);
    if (!me) continue;
    for (const [list, started] of [[me.starters, true], [me.bench, false]]) for (const x of list) {
      if (!x.id || x.id === "0") continue;
      const r = (out[x.id] ??= { points: 0, games: 0, played: 0, starts: 0, startPts: 0 });
      r.points += x.points; r.games++; if (x.points !== 0) r.played++;
      if (started) { r.starts++; r.startPts += x.points; }
    }
  }
  for (const r of Object.values(out)) r.ppg = r.played ? r.points / r.played : null;
  return out;
}

/** Points each team got from its starters at each position group this season, and its rank of all teams (1 = most). */
export function groupRanks(weeks, teamIds, P) {
  const pts = Object.fromEntries(teamIds.map((id) => [id, Object.fromEntries(GROUP_KEYS.map((g) => [g, 0]))]));
  for (const pairs of Object.values(weeks)) for (const s of pairs.flat()) {
    if (!pts[s.team.id]) continue;
    for (const x of s.starters) { const g = groupOf(P?.[x.id]); if (g) pts[s.team.id][g] += x.points; }
  }
  const out = {};
  for (const id of teamIds) out[id] = Object.fromEntries(GROUP_KEYS.map((g) => [g, { points: pts[id][g], rank: 1 + teamIds.filter((o) => pts[o][g] > pts[id][g]).length }]));
  return out;
}

/**
 * Who holds every pick in `seasons` × rounds 1..`rounds`. Sleeper lists only picks that changed hands, so every other
 * pick is its original team's. Per team: picks it holds (with whose they were) and its own picks held elsewhere.
 */
export function pickInventory(tradedPicks, teamIds, rounds, seasons) {
  const moved = new Map(tradedPicks.map((p) => [`${p.season}|${p.round}|${p.roster_id}`, p.owner_id]));
  const out = Object.fromEntries(teamIds.map((id) => [id, { held: [], away: [] }]));
  for (const season of seasons) for (let round = 1; round <= rounds; round++) for (const orig of teamIds) {
    const owner = moved.get(`${season}|${round}|${orig}`) ?? orig;
    out[owner]?.held.push({ season, round, from: orig });
    if (owner !== orig) out[orig].away.push({ season, round, to: owner });
  }
  return out;
}

/** A roster's waiver and free-agent moves, newest first, with what each added player has scored for it since. */
export function teamMoves(moves, rosterId, weeks) {
  const mine = moves.filter((m) => m.roster === rosterId);
  const since = (pid, week) => {
    let pts = 0, games = 0;
    for (const [w, pairs] of Object.entries(weeks)) {
      if (week != null && Number(w) < week) continue;
      const me = pairs.flat().find((s) => s.team.id === rosterId);
      const x = me && [...me.starters, ...me.bench].find((y) => y.id === pid);
      if (x) { pts += x.points; games++; }
    }
    return { pts, games };
  };
  const rows = mine.map((m) => ({ ...m, since: m.adds.map((pid) => ({ id: pid, ...since(pid, m.week) })) }));
  const best = rows.flatMap((m) => m.since).filter((x) => x.games).sort((a, b) => b.pts - a.pts)[0] ?? null;
  return { rows, faabSpent: mine.reduce((s, m) => s + (m.bid ?? 0), 0), adds: mine.reduce((s, m) => s + m.adds.length, 0),
    claims: mine.filter((m) => m.type === "waiver").length, best };
}

/** A franchise's most recent trades, newest first: each as what it got and what it sent. */
export function tradeLedger(H, fid, n = 5) {
  return H.trades.filter((t) => t.teams.includes(fid)).slice().reverse().slice(0, n).map((t) => {
    const k = t.teams.indexOf(fid);
    return { year: t.year, ts: t.ts, partner: t.teams[1 - k], got: t.gave[1 - k], sent: t.gave[k] };
  });
}

/** Every finished season's finish for one franchise, oldest first, for the history strip. */
export function finishStrip(H, fid) {
  return teamSeasons(H, fid).filter((r) => !r.live).reverse().map((r) => {
    const field = H.games.regular.filter((g) => g.year === r.year);
    const pf = {};
    for (const g of field) { pf[g.a] = (pf[g.a] ?? 0) + g.ap; pf[g.b] = (pf[g.b] ?? 0) + g.bp; }
    return { year: r.year, seed: r.seed, finish: r.finish, pfRank: 1 + Object.values(pf).filter((v) => v > r.pf).length };
  });
}

// ---- Team pages, phase T2 (DESIGN.md 11): franchise greats and the draft record, from MFL weekly lineups. ----

/**
 * A franchise's players by points scored for it in MFL regular seasons: points while rostered (bench included) and
 * points started, with weeks, starts and the seasons he spent there.
 */
export function franchiseLeaders(H, fid) {
  const by = {};
  for (const r of H.rosterScores ?? []) {
    if (r.fid !== fid) continue;
    const x = (by[r.pid] ??= { pid: r.pid, pts: 0, startPts: 0, games: 0, starts: 0, years: [] });
    x.pts += r.pts; x.startPts += r.startPts; x.games += r.games; x.starts += r.starts; x.years.push(r.year);
  }
  return Object.values(by).map((x) => ({ ...x, years: x.years.sort((a, b) => a - b) }));
}

/** Each MFL season's top scorer for a franchise (points while rostered), newest first. */
export function seasonLeaders(H, fid) {
  const best = {};
  for (const r of H.rosterScores ?? []) if (r.fid === fid && (!best[r.year] || r.pts > best[r.year].pts)) best[r.year] = r;
  return Object.values(best).sort((a, b) => b.year - a.year);
}

/** Every pick a franchise made, with what the player scored for it from his draft year on (MFL seasons). */
export function draftRecord(H, fid) {
  const lastMfl = Math.max(0, ...(H.rosterScores ?? []).map((r) => r.year));
  // MFL records a pick that was passed or never made as player 0000; it stays in the list but scores nothing.
  return H.drafts.filter((d) => d.franchise === fid).map((d) => {
    const rows = (H.rosterScores ?? []).filter((r) => r.fid === fid && r.pid === d.player.id && r.year >= d.year);
    return { ...d, scored: d.year <= lastMfl && d.player.id !== "0000", pts: rows.reduce((s, r) => s + r.pts, 0), startPts: rows.reduce((s, r) => s + r.startPts, 0),
      seasons: rows.length, starts: rows.reduce((s, r) => s + r.starts, 0) };
  }).sort((a, b) => b.year - a.year || a.round - b.round || a.pick - b.pick);
}

// ---- Team pages, phase T3 (DESIGN.md 11): the live Sleeper season joined to MFL history through the player crosswalk. ----

/**
 * History with this season's Sleeper weeks added for one franchise: each player's season on the roster (as a
 * rosterScores row, keyed by his MFL id, or "s:<sleeper id>" for players new since MFL) and his single starts in
 * bestStarts. `toMfl` maps Sleeper player ids to MFL ids.
 */
export function withLiveSeason(H, weeks, rosterId, fid, year, toMfl) {
  const key = (sid) => toMfl[sid] ?? `s:${sid}`;
  const live = Object.entries(playerSeason(weeks, rosterId)).map(([sid, r]) => ({ year, fid, pid: key(sid), sid, games: r.games, played: r.played, starts: r.starts, pts: r.points, startPts: r.startPts }));
  const starts = [];
  for (const [w, pairs] of Object.entries(weeks)) {
    const me = pairs.flat().find((s) => s.team.id === rosterId);
    for (const x of me?.starters ?? []) if (x.id && x.id !== "0") starts.push({ year, week: Number(w), fid, pid: key(x.id), pts: x.points });
  }
  const best = [...(H.bestStarts ?? []).filter((x) => x.fid === fid), ...starts].sort((a, b) => b.pts - a.pts).slice(0, 10);
  return { ...H, rosterScores: [...(H.rosterScores ?? []).filter((r) => !(r.year === year && r.fid === fid)), ...live],
    bestStarts: [...(H.bestStarts ?? []).filter((x) => x.fid !== fid), ...best] };
}

// ---- Homepage (DESIGN.md 12, Fable's design): the week's pulse and leaders. ----

/**
 * The week in a few facts, from paired games (`pairs`) and, when live, each game's forecast (`fc`):
 * high and low score, closest game and biggest blowout by points, the game with the tightest win chance, starters
 * left, and where the high score ranks among `seasonScores` (every side's score this season, this week included).
 */
export function weekPulse(pairs, fc, seasonScores = []) {
  const sides = pairs.flatMap((g, i) => g.map((s) => ({ ...s, game: i })));
  if (!sides.length) return null;
  const games = pairs.map((g, i) => g.length === 2 ? (() => { const [a, b] = g[0].points >= g[1].points ? g : [g[1], g[0]]; return { game: i, win: a, lose: b, margin: a.points - b.points }; })() : null).filter(Boolean);
  const by = (list, f, dir) => [...list].sort((x, y) => (f(x) - f(y)) * dir)[0] ?? null;
  const high = by(sides, (s) => s.points, -1), low = by(sides, (s) => s.points, 1);
  const rank = high && high.points > 0 ? 1 + seasonScores.filter((p) => p > high.points + 1e-9).length : null;
  const open = (fc ?? []).map((f, i) => f?.win ? { game: i, win: f.win, gap: Math.abs(f.win[0] - 0.5) } : null).filter(Boolean).sort((a, b) => a.gap - b.gap)[0] ?? null;
  const counts = (fc ?? []).flatMap((f) => f?.sides ?? []).reduce((n, s) => ({ playing: n.playing + s.counts.playing, toPlay: n.toPlay + s.counts.toPlay }), { playing: 0, toPlay: 0 });
  const total = pairs.flat().reduce((n, s) => n + s.starters.filter((x) => x.id && x.id !== "0").length, 0);
  return { high, low, rank, closest: by(games.filter((g) => g.margin > 0), (g) => g.margin, 1), blowout: by(games, (g) => g.margin, -1),
    // A win chance under 99.5% either way is still a game; otherwise the tightest game is the closest by points.
    tightest: open && open.gap < 0.495 ? open : null, left: { playing: counts.playing, toPlay: counts.toPlay, total } };
}

/** The week's top starters by points, with the team each started for. */
export function weekLeaders(pairs, n = 5) {
  return pairs.flat().flatMap((s) => s.starters.filter((x) => x.id && x.id !== "0").map((x) => ({ id: x.id, points: x.points, team: s.team })))
    .sort((a, b) => b.points - a.points).slice(0, n);
}

/**
 * The week's duds: the starters who fell furthest short of their projection, worst first. `proj` maps a player id to
 * his projection; `done(id)` says whether his game is over (while the week is live, a player still to play hasn't
 * missed anything yet). Players with no projection, or who beat it, are left out.
 */
export function weekDuds(pairs, proj, done = () => true, n = 5) {
  if (!proj) return [];
  return pairs.flat().flatMap((s) => s.starters.filter((x) => x.id && x.id !== "0").map((x) => ({ id: x.id, points: x.points, team: s.team, proj: proj.get(x.id) ?? null })))
    .filter((x) => x.proj != null && x.proj > 0 && done(x.id) && x.points < x.proj)
    .map((x) => ({ ...x, miss: x.proj - x.points }))
    .sort((a, b) => b.miss - a.miss).slice(0, n);
}

/**
 * Bench regret for a finished week: for every team, the points its best possible lineup (the league's slots, filled
 * from that week's starters and bench) would have added, worst first. `moves` pair each bench player the best lineup
 * starts with a starter whose own slot he could have taken (`empty` for a slot left empty); a change that needs
 * others moved between slots is marked `shuffle`. `moves` are every change the best lineup makes,
 * biggest gain first: each bench player it starts, paired with the lowest-scoring starter it sits who could have
 * filled that player's slot (so a quarterback is never weighed against a defense). `out` is null when the slot was
 * empty. The moves' gains add up to `left`. `cost` marks a loss the best lineup would
 * have won against the opponent's actual score. `pairs` are the week's games, `players` maps id → position.
 */
export function weekBenchRegret(pairs, slots, players) {
  const out = [];
  pairs.forEach((g, k) => g.forEach((s, j) => {
    const b = bestLineup(s, slots, players), opp = g[1 - j] ?? null;
    const startedIds = new Set(s.starters.map((x) => x.id)), bestIds = new Set(b.lineup.map((x) => x.id).filter(Boolean));
    // The bench players the best lineup starts, and the lineup spots they'd take: each starter it sits (with the slot
    // he actually filled) and each slot left empty.
    const ins = b.lineup.filter((x) => x.id && !startedIds.has(x.id)).map((x) => ({ id: x.id, points: x.points ?? 0 })).sort((p, q) => q.points - p.points);
    const outs = s.starters.map((x, i) => ({ id: x?.id && x.id !== "0" ? x.id : null, points: x?.points ?? 0, slot: slots[i] }))
      .filter((x) => !x.id || !bestIds.has(x.id)).sort((p, q) => p.points - q.points);
    // A pair is a bench player who could have taken that starter's own slot. Kuhn's matching (best bench players
    // first, against the lowest-scoring spots first) pairs as many as possible; a reshuffle the best lineup needs that
    // no direct swap explains leaves a player unpaired rather than pairing a tight end with a defense.
    const can = (i, o) => fantasyPositions(players?.[i.id]).some((p) => (slotEligibility[o.slot] ?? []).includes(p));
    const pairOf = new Array(outs.length).fill(-1);
    const tryIn = (ii, seen) => {
      for (let oi = 0; oi < outs.length; oi++) {
        if (seen[oi] || !can(ins[ii], outs[oi])) continue;
        seen[oi] = true;
        if (pairOf[oi] < 0 || tryIn(pairOf[oi], seen)) { pairOf[oi] = ii; return true; }
      }
      return false;
    };
    ins.forEach((_, ii) => tryIn(ii, new Array(outs.length).fill(false)));
    const paired = new Set(pairOf.filter((ii) => ii >= 0));
    // What no direct swap explains is a reshuffle: the bench player in, the starter out, by moving others between
    // slots. Those pair up in order and are marked `shuffle`.
    const loneIns = ins.filter((_, ii) => !paired.has(ii)), loneOuts = outs.filter((o, oi) => pairOf[oi] < 0 && o.id);
    const moves = [
      ...outs.flatMap((o, oi) => pairOf[oi] < 0 ? [] : [{ in: ins[pairOf[oi]], out: o.id ? { id: o.id, points: o.points } : null, empty: !o.id }]),
      ...loneIns.map((x, i) => ({ in: x, out: loneOuts[i] ? { id: loneOuts[i].id, points: loneOuts[i].points } : null, empty: false, shuffle: true })),
      ...loneOuts.slice(loneIns.length).map((o) => ({ in: null, out: { id: o.id, points: o.points }, empty: false, shuffle: true })),
    ].map((m) => ({ ...m, gain: (m.in?.points ?? 0) - (m.out?.points ?? 0) })).filter((m) => m.shuffle || m.gain > 0.005).sort((p, q) => q.gain - p.gain);
    const lost = opp ? s.points < opp.points : false;
    out.push({ team: s.team, game: k, actual: s.points, best: b.total, left: b.left, unplaced: b.unplaced,
      moves,
      cost: !!opp && lost && b.total > opp.points, lostBy: lost ? opp.points - s.points : 0 });
  }));
  return out.sort((a, b) => b.left - a.left);
}

/**
 * Revenge games: a starter facing a team that traded him away within the last `days` (365), when that trade was his
 * last move. After a year he's one of his own team's; a player moved on again since (traded or dropped) isn't carrying
 * that grudge; a drop is roster churn, not a grudge (owner's rules, with Fable). Defenses don't count. `pairs` are the week's games (Sleeper roster ids, starters by
 * Sleeper id); `H` is loadHistory's result (trades since 2015 with MFL or Sleeper ids; this season's Sleeper drops in
 * H.moves, which only count as moving on again). Returns Map game index → [{ sid, side, points, fid, opp, ts (ms) }],
 * best scorer first.
 */
export function revengeGames(pairs, H, { rosterToFid, toMfl = {}, now = Date.now(), days = 365 } = {}) {
  const out = new Map();
  if (!H) return out;
  const since = now - days * 864e5;
  pairs.forEach((g, k) => {
    if (g.length !== 2) return;
    const found = [];
    g.forEach((side, j) => {
      const fid = rosterToFid[side.team.id], opp = rosterToFid[g[1 - j].team.id];
      if (!fid || !opp) return;
      for (const x of side.starters) {
        // Sleeper ids for defenses are team codes ("BUF").
        if (!x.id || x.id === "0" || /^[A-Z]{2,3}$/.test(x.id)) continue;
        const mfl = toMfl[x.id] ?? null, isHim = (a) => (a.sleeper && a.sleeper === x.id) || (mfl && a.player === mfl);
        // Every time any team let him go, up to now: traded away (either side of any trade) or dropped.
        const moves = [];
        for (const t of H.trades ?? []) {
          if (t.ts * 1000 > now) continue;
          t.gave.forEach((list, i) => { if (list.some(isHim)) moves.push({ how: "traded", ts: t.ts * 1000, by: t.teams[i] }); });
        }
        for (const m of H.moves ?? []) if (m.ts <= now && m.drops?.includes(x.id)) moves.push({ how: "dropped", ts: m.ts, by: rosterToFid[m.roster] });
        // Revenge only when his latest move was this opponent trading him away, within the window.
        const last = moves.sort((p, q) => q.ts - p.ts)[0];
        if (last && last.how === "traded" && last.by === opp && last.ts >= since) found.push({ sid: x.id, side: j, points: x.points ?? 0, fid, opp, ts: last.ts });
      }
    });
    if (found.length) out.set(k, found.sort((p, q) => q.points - p.points || q.ts - p.ts));
  });
  return out;
}

// ---- Homepage in playoff weeks (DESIGN.md 12): only the championship bracket's games, byes and a bracket strip. ----

const mainBracket = (bracket) => (bracket ?? []).filter((g) => g.p == null || g.p === 1);
const roundName = (r, rounds) => r === rounds ? "Championship" : r === rounds - 1 ? "Semifinals" : "Quarterfinals";

/**
 * A playoff week of the championship bracket: its round, the matchup indexes (into `d.matchups`) of the bracket's
 * games, and the teams on a bye. Null before the playoffs, or when Sleeper hasn't set this round's teams yet (the
 * page then shows every game).
 */
export function playoffWeek(d, w) {
  const start = d.league.settings.playoff_week_start;
  if (!start || w < start) return null;
  const main = mainBracket(d.bracket), rounds = Math.max(0, ...main.map((g) => g.r));
  const round = w - start + 1;
  if (!rounds || round > rounds) return null;
  const teams = new Set(main.filter((g) => g.r === round).flatMap((g) => [g.t1, g.t2]).filter((id) => id != null));
  const games = d.matchups.map((p, i) => p.some((s) => teams.has(s.team.id)) ? i : null).filter((i) => i != null);
  // A bye: a team placed straight into the next round (no from-link), when this round isn't the last.
  const byes = mainBracket(d.bracket).filter((g) => g.r === round + 1).flatMap((g) => [g.t1_from ? null : g.t1, g.t2_from ? null : g.t2]).filter((id) => id != null && !teams.has(id));
  if (!games.length && !byes.length) return null;
  return { round, rounds, label: roundName(round, rounds), games, byes: byes.map((id) => d.byId[id]).filter(Boolean) };
}

/** The championship bracket as rounds of games; a side not set yet says where it comes from. */
export function bracketRounds(d) {
  const main = mainBracket(d.bracket), rounds = Math.max(0, ...main.map((g) => g.r));
  const side = (id, from) => id != null ? { team: d.byId[id] ?? null } : { from: from ? (from.w != null ? "Winner" : "Loser") : "Winner" };
  return Array.from({ length: rounds }, (_, i) => i + 1).map((r) => ({
    round: r, label: roundName(r, rounds), week: d.league.settings.playoff_week_start + r - 1,
    games: main.filter((g) => g.r === r).sort((a, b) => a.m - b.m).map((g) => ({ m: g.m, a: side(g.t1, g.t1_from), b: side(g.t2, g.t2_from), winner: g.w ?? null })),
  }));
}

/**
 * The bylaws re-seed after the quarterfinals: seed 1 plays the lowest seed left and seed 2 the highest (seeds are the
 * standings rank). Once both quarterfinals have winners and Sleeper has set the semifinals, whether its pairings
 * match; null until then.
 */
export function semisAgree(d) {
  const main = mainBracket(d.bracket), qf = main.filter((g) => g.r === 1), sf = main.filter((g) => g.r === 2);
  if (qf.length !== 2 || qf.some((g) => g.w == null) || sf.length !== 2 || sf.some((g) => g.t1 == null || g.t2 == null)) return null;
  const rank = (id) => d.byId[id]?.rank ?? 99;
  const byes = sf.flatMap((g) => [g.t1_from ? null : g.t1, g.t2_from ? null : g.t2]).filter((id) => id != null && !qf.some((q) => q.w === id));
  const [one, two] = [...byes].sort((a, b) => rank(a) - rank(b));
  const left = qf.map((g) => g.w).sort((a, b) => rank(a) - rank(b));
  const expected = [[one, left[1]], [two, left[0]]];
  const has = (a, b) => sf.some((g) => (g.t1 === a && g.t2 === b) || (g.t1 === b && g.t2 === a));
  return { ok: expected.every(([a, b]) => has(a, b)), expected };
}
