// League history: MFL seasons from data/history.json plus the current Sleeper season, keyed by MFL franchise id.
// No DOM, so node can check it too.
import { rankByBylaws } from "./standings.js";
const API = "https://api.sleeper.app/v1";
const get = (path) => fetch(API + path).then((r) => {
  if (!r.ok) throw new Error(`Sleeper ${r.status} on ${path}`);
  return r.json();
});
const pct = (w, l, t) => (w + l + t ? (w + t / 2) / (w + l + t) : null);

/** Loads both sources. `source` is where data/history.json is served, or its parsed contents (node reads the file). */
export async function loadHistory(leagueId, source = "data/history.json") {
  const h = typeof source === "string" ? await (await fetch(source)).json() : source;
  const live = await sleeperSeason(leagueId, h).catch((e) => { console.error(e); return null; });
  return build(h, live);
}

/** The Sleeper season's finished regular-season games, playoff results and trades, with rosters turned into franchises. */
async function sleeperSeason(leagueId, h) {
  const [league, users, rosters, bracket] = await Promise.all([get(`/league/${leagueId}`), get(`/league/${leagueId}/users`),
    get(`/league/${leagueId}/rosters`), get(`/league/${leagueId}/winners_bracket`).catch(() => [])]);
  const year = Number(league.season), s = league.settings;
  const franchiseOf = Object.fromEntries(Object.entries(h.managers).map(([fid, m]) => [m.sleeperRoster, fid]));
  const user = Object.fromEntries(users.map((u) => [u.user_id, u]));
  const owners = Object.fromEntries(rosters.map((r) => {
    const u = user[r.owner_id];
    return [franchiseOf[r.roster_id], { name: u?.metadata?.team_name || u?.display_name, username: u?.display_name ?? "",
      avatar: u?.metadata?.avatar || (u?.avatar ? `https://sleepercdn.com/avatars/thumbs/${u.avatar}` : null) }];
  }));
  const lastRegular = s.playoff_week_start - 1, scored = s.last_scored_leg ?? 0;
  const weeks = Array.from({ length: Math.min(scored, lastRegular) }, (_, i) => i + 1);
  const games = [];
  const weekly = await Promise.all(weeks.map((w) => get(`/league/${leagueId}/matchups/${w}`)));
  weeks.forEach((w, i) => {
    const g = {};
    for (const e of weekly[i]) if (e.matchup_id != null) (g[e.matchup_id] ??= []).push(e);
    for (const [a, b] of Object.values(g)) if (a && b) games.push([year, w, franchiseOf[a.roster_id], a.points, null, franchiseOf[b.roster_id], b.points, null]);
  });
  const { seeds, playoffGames, finishes, seedsDiffer } = await liveSeasonPlayoffs({ leagueId, year, s, scored, lastRegular, weekly, bracket, franchiseOf, rosters });
  games.push(...playoffGames);
  const txWeeks = Array.from({ length: 19 }, (_, i) => i);
  const tx = (await Promise.all(txWeeks.map((w) => get(`/league/${leagueId}/transactions/${w}`).catch(() => [])))).flat();
  const seen = new Set(), trades = [], moves = [];
  // Waiver claims, free-agent pickups and commissioner moves: one row per transaction, by Sleeper roster id.
  for (const t of tx) {
    if (t.type === "trade" || t.status !== "complete" || seen.has(t.transaction_id)) continue;
    seen.add(t.transaction_id);
    for (const r of t.roster_ids ?? []) moves.push({ roster: r, type: t.type, ts: t.created, week: t.leg ?? null,
      adds: Object.entries(t.adds ?? {}).filter(([, x]) => x === r).map(([pid]) => pid),
      drops: Object.entries(t.drops ?? {}).filter(([, x]) => x === r).map(([pid]) => pid),
      bid: t.type === "waiver" ? t.settings?.waiver_bid ?? 0 : null });
  }
  for (const t of tx) {
    if (t.type !== "trade" || t.status !== "complete" || seen.has(t.transaction_id)) continue;
    seen.add(t.transaction_id);
    const [ra, rb] = t.roster_ids;
    const gave = (from) => [
      ...Object.entries(t.drops ?? {}).filter(([, r]) => r === from).map(([pid]) => ({ sleeper: pid })),
      ...(t.draft_picks ?? []).filter((p) => p.previous_owner_id === from).map((p) => ({ pick: { year: Number(p.season), round: p.round, from: franchiseOf[p.roster_id] } })),
      ...(t.waiver_budget ?? []).filter((b) => b.sender === from).map((b) => ({ faab: b.amount })),
    ];
    trades.push({ year, ts: Math.round(t.created / 1000), teams: [franchiseOf[ra], franchiseOf[rb]], gave: [gave(ra), gave(rb)] });
  }
  // Playoffs once Sleeper's bracket has them: p 1 is the title game.
  const final = bracket.find((m) => m.p === 1);
  const champion = final?.w ? franchiseOf[final.w] : null, runnerUp = final?.l ? franchiseOf[final.l] : null;
  return { year, owners, games, trades, moves, lastRegular, completedWeeks: weeks.length, champion, runnerUp, finished: !!final?.w, seeds, finishes, seedsDiffer };
}

/**
 * The Sleeper season's playoffs, as the MFL seasons record them. Seeds: the top `playoff_teams` of the final regular
 * season standings by the bylaws (not Sleeper's bracket, which doesn't re-seed), once every regular week is scored.
 * Games: the championship bracket's games with both teams set and the week scored ("F" for the title game, "P" else).
 * Finishes once the title game is decided: champion, runner-up, semifinal (lost the round before), playoffs, missed.
 */
async function liveSeasonPlayoffs({ leagueId, year, s, scored, lastRegular, weekly, bracket, franchiseOf, rosters }) {
  if (scored < lastRegular) return { seeds: {}, playoffGames: [], finishes: undefined, seedsDiffer: null };
  const teams = rosters.map((r) => ({ id: r.roster_id, w: 0, l: 0, t: 0, pf: 0, aw: 0, al: 0, at: 0, h2h: {} }));
  const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
  for (const week of weekly) {
    const entries = week.filter((e) => e.matchup_id != null);
    for (const a of entries) {
      const t = byId[a.roster_id], b = entries.find((o) => o !== a && o.matchup_id === a.matchup_id);
      if (!t || !b) continue;
      for (const o of entries) if (o !== a) a.points > o.points ? t.aw++ : a.points < o.points ? t.al++ : t.at++;
      t.pf += a.points;
      const h = (t.h2h[b.roster_id] ??= { w: 0, l: 0, t: 0 });
      if (a.points > b.points) { t.w++; h.w++; } else if (a.points < b.points) { t.l++; h.l++; } else { t.t++; h.t++; }
    }
  }
  for (const t of teams) { t.pct = pct(t.w, t.l, t.t); t.allPct = pct(t.aw, t.al, t.at); }
  rankByBylaws(teams);
  const field = s.playoff_teams ?? 6;
  const main = (bracket ?? []).filter((g) => g.p == null || g.p === 1), rounds = Math.max(0, ...main.map((g) => g.r));
  // Seeds follow the teams the bracket seats (its round-1 games and the teams placed straight into round 2), since
  // those are the games played, numbered in standings order. The bylaws' field is the top `field` of the standings;
  // when Sleeper's bracket seats different teams, `seedsDiffer` names both sides so the season page can say so.
  const bylaws = teams.slice(0, field).map((t) => t.id);
  const seated = [...new Set([...main.filter((g) => g.r === 1).flatMap((g) => [g.t1, g.t2]),
    ...main.filter((g) => g.r === 2).flatMap((g) => [g.t1_from ? null : g.t1, g.t2_from ? null : g.t2])].filter((id) => id != null))];
  const fieldIds = seated.length === field ? teams.map((t) => t.id).filter((id) => seated.includes(id)) : bylaws;
  const seeds = Object.fromEntries(fieldIds.map((id, i) => [franchiseOf[id], i + 1]).filter(([fid]) => fid));
  const sleeperIn = fieldIds.filter((id) => !bylaws.includes(id)), bylawsIn = bylaws.filter((id) => !fieldIds.includes(id));
  const seedsDiffer = sleeperIn.length ? { seated: sleeperIn.map((id) => franchiseOf[id]), bylaws: bylawsIn.map((id) => franchiseOf[id]) } : null;

  const start = s.playoff_week_start, playoffGames = [];
  const playoffWeeks = main.map((g) => start + g.r - 1).filter((w, i, a) => w <= scored && a.indexOf(w) === i);
  const points = Object.fromEntries(await Promise.all(playoffWeeks.map(async (w) => [w,
    Object.fromEntries(((await get(`/league/${leagueId}/matchups/${w}`).catch(() => [])) ?? []).map((e) => [e.roster_id, e.points]))])));
  for (const g of main) {
    const w = start + g.r - 1, p = points[w];
    if (g.t1 == null || g.t2 == null || !p || p[g.t1] == null || p[g.t2] == null) continue;
    playoffGames.push([year, w, franchiseOf[g.t1], p[g.t1], null, franchiseOf[g.t2], p[g.t2], null, g.p === 1 ? "F" : "P"]);
  }

  const final = main.find((g) => g.p === 1);
  let finishes;
  if (final?.w != null) {
    const semis = new Set(main.filter((g) => g.r === rounds - 1 && g.l != null).map((g) => franchiseOf[g.l]));
    finishes = Object.fromEntries(Object.values(franchiseOf).map((fid) => [fid, fid === franchiseOf[final.w] ? "champion" : fid === franchiseOf[final.l] ? "runnerUp"
      : semis.has(fid) ? "semifinal" : fid in seeds ? "playoffs" : "missed"]));
  }
  return { seeds, playoffGames, finishes, seedsDiffer };
}

/** History from data/history.json alone, without the live Sleeper season (for tests and offline checks). */
export const historyFromData = (h) => build(h, null);

function build(h, live) {
  const seasons = h.seasons.filter((s) => !s.offseasonOnly);
  const games = [...h.games, ...(live?.games ?? [])];
  const trades = [...h.trades, ...(live?.trades ?? [])].sort((a, b) => a.ts - b.ts);
  if (live) seasons.push({ year: live.year, name: "The NDL", live: !live.finished, lastRegular: live.lastRegular, completedWeeks: live.completedWeeks,
    champion: live.champion, runnerUp: live.runnerUp, seeds: live.seeds ?? {}, seedsFrom: "standings", seedsDiffer: live.seedsDiffer ?? null, ...(live.finishes ? { finishes: live.finishes } : {}) });

  // Managers are franchises, named as they are on Sleeper today.
  const ids = Object.keys(h.managers);
  const owner = (id) => live?.owners[id] ?? { name: h.managers[id]?.name ?? id, username: h.managers[id]?.username ?? "", avatar: null };
  const managers = Object.fromEntries(ids.map((id) => [id, { id, ...owner(id),
    w: 0, l: 0, t: 0, pf: 0, pa: 0, games: 0, seasons: new Set(), playoffs: 0, finals: 0, titles: 0, byes: 0,
    pw: 0, pl: 0, h2h: {}, trades: 0, partners: {}, picksOut: 0, picksIn: 0, playersOut: 0, playersIn: 0 }]));
  const m = (id) => managers[id];

  const regular = [], playoff = [];
  for (const g of games) {
    const [year, week, a, ap, , b, bp, , kind] = g;
    if (!m(a) || !m(b) || ap == null || bp == null) continue;
    const row = { year, week, a, ap, b, bp, kind: kind ?? "R" };
    (row.kind === "R" ? regular : playoff).push(row);
    for (const [x, xp, y, yp] of [[a, ap, b, bp], [b, bp, a, ap]]) {
      const t = m(x), hh = (t.h2h[y] ??= { w: 0, l: 0, t: 0, pf: 0, pa: 0, games: 0, pw: 0, pl: 0 });
      const res = xp > yp ? "w" : xp < yp ? "l" : "t";
      hh[res]++; hh.games++; hh.pf += xp; hh.pa += yp;
      if (row.kind === "R") { t[res]++; t.games++; t.pf += xp; t.pa += yp; t.seasons.add(year); }
      else { if (res === "w") { t.pw++; hh.pw++; } if (res === "l") { t.pl++; hh.pl++; } }
    }
  }
  for (const s of seasons) {
    for (const [id, seed] of Object.entries(s.seeds ?? {})) { if (!m(id)) continue; m(id).playoffs++; if (seed <= 2) m(id).byes++; }
    for (const id of [s.champion, s.runnerUp]) if (m(id)) m(id).finals++;
    if (m(s.champion)) m(s.champion).titles++;
  }

  // Trades: each side's count, partners and what went each way (picks and players).
  for (const t of trades) {
    const [a, b] = t.teams;
    if (!m(a) || !m(b)) continue;
    t.gave.forEach((assets, i) => {
      const from = m(t.teams[i]), to = m(t.teams[1 - i]);
      for (const x of assets) {
        if (x.pick) { from.picksOut++; to.picksIn++; }
        else if (x.player || x.sleeper) { from.playersOut++; to.playersIn++; }
      }
    });
    for (const [x, y] of [[a, b], [b, a]]) { m(x).trades++; m(x).partners[y] = (m(x).partners[y] ?? 0) + 1; }
  }

  const years = seasons.map((s) => s.year);
  const list = Object.values(managers).map((t) => {
    const yearsIn = t.seasons.size;
    const tradeYears = new Set(trades.filter((x) => x.teams.includes(t.id)).map((x) => x.year));
    return { ...t, seasons: yearsIn, pct: pct(t.w, t.l, t.t), avgPf: t.games ? t.pf / t.games : null, avgPa: t.games ? t.pa / t.games : null,
      perSeason: t.trades / Math.max(1, years.length), tradeYears: tradeYears.size,
      partners: Object.entries(t.partners).map(([id, count]) => ({ id, count })).sort((x, y) => y.count - x.count) };
  }).sort((a, b) => b.titles - a.titles || (b.pct ?? 0) - (a.pct ?? 0));

  // Record book: single games from the regular season and the championship bracket; seasons are regular season only.
  const all = [...regular, ...playoff];
  const scores = all.flatMap((g) => [{ ...g, who: g.a, pts: g.ap, opp: g.b, oppPts: g.bp }, { ...g, who: g.b, pts: g.bp, opp: g.a, oppPts: g.ap }]);
  const margins = all.map((g) => g.ap >= g.bp ? { ...g, win: g.a, lose: g.b, wp: g.ap, lp: g.bp, margin: g.ap - g.bp } : { ...g, win: g.b, lose: g.a, wp: g.bp, lp: g.ap, margin: g.bp - g.ap });
  const seasonRows = [];
  for (const s of seasons) {
    const per = {};
    for (const g of regular.filter((g) => g.year === s.year)) for (const [x, xp, yp] of [[g.a, g.ap, g.bp], [g.b, g.bp, g.ap]]) {
      const r = (per[x] ??= { year: s.year, who: x, w: 0, l: 0, t: 0, pf: 0, games: 0 });
      r.games++; r.pf += xp; xp > yp ? r.w++ : xp < yp ? r.l++ : r.t++;
    }
    for (const r of Object.values(per)) seasonRows.push({ ...r, pct: pct(r.w, r.l, r.t), live: !!s.live });
  }
  // dir -1: largest first; 1: smallest first.
  const top = (rows, key, dir = -1, k = 10) => [...rows].sort((a, b) => (a[key] - b[key]) * dir).slice(0, k);
  const done = seasonRows.filter((r) => !r.live);

  // Records ported from Dynasty Command's buildLeagueRecords (services/api/src/history/league-records.ts):
  // streaks, last-place finishes, title-game scores, and low scores that leave out empty-lineup zeros.
  const streaks = Object.keys(managers).map((id) => {
    const mine = regular.filter((g) => g.a === id || g.b === id).sort((x, y) => x.year - y.year || x.week - y.week)
      .map((g) => ({ year: g.year, week: g.week, res: g.a === id ? (g.ap > g.bp ? "W" : g.ap < g.bp ? "L" : "T") : (g.bp > g.ap ? "W" : g.bp < g.ap ? "L" : "T") }));
    const best = { W: { length: 0, from: null, to: null }, L: { length: 0, from: null, to: null } };
    let run = 0, kind = null, start = null;
    for (const g of mine) {
      if (g.res === kind) run++; else { kind = g.res === "T" ? null : g.res; run = kind ? 1 : 0; start = g; }
      if (kind && run > best[kind].length) best[kind] = { length: run, from: start, to: g };
    }
    return { who: id, win: best.W, loss: best.L };
  });
  // A finished season's last place: the playoff seeds first, the rest by win % then points (the order Season pages use).
  const lastPlace = {};
  for (const s of seasons.filter((x) => !x.live && x.finishes)) {
    const rows = seasonRows.filter((r) => r.year === s.year && !(r.who in (s.seeds ?? {}))).sort((a, b) => a.pct - b.pct || a.pf - b.pf);
    if (rows[0]) (lastPlace[rows[0].who] ??= []).push(s.year);
  }
  const titleScores = scores.filter((g) => g.kind === "F");
  const emptyZeros = scores.filter((g) => g.kind === "R" && g.pts === 0).length;
  const records = {
    high: top(scores, "pts"), low: top(scores.filter((g) => g.pts > 0), "pts", 1), emptyZeros,
    winStreak: streaks.filter((s) => s.win.length).sort((a, b) => b.win.length - a.win.length).slice(0, 10).map((s) => ({ who: s.who, ...s.win })),
    lossStreak: streaks.filter((s) => s.loss.length).sort((a, b) => b.loss.length - a.loss.length).slice(0, 10).map((s) => ({ who: s.who, ...s.loss })),
    titleGame: top(titleScores, "pts"),
    lastPlace: Object.entries(lastPlace).map(([who, years]) => ({ who, count: years.length, years })).sort((a, b) => b.count - a.count || Math.max(...b.years) - Math.max(...a.years)),
    blowout: top(margins, "margin"), close: top(margins.filter((g) => g.margin > 0), "margin", 1),
    seasonPf: top(done, "pf"), seasonLowPf: top(done, "pf", 1),
    bestSeason: [...done].sort((a, b) => b.pct - a.pct || b.pf - a.pf).slice(0, 10),
    worstSeason: [...done].sort((a, b) => a.pct - b.pct || a.pf - b.pf).slice(0, 10),
  };

  const drafts = h.drafts.map((d) => ({ ...d, player: d.player === "0000" ? { id: d.player, name: "Pick not used", pos: "" } : { id: d.player, ...(h.players[d.player] ?? { name: d.player, pos: "" }) } }));
  // Per-player regular seasons on each franchise and each franchise's best starts, MFL seasons only (data/history.json).
  const rosterScores = (h.rosterScores ?? []).map(([year, fid, pid, games, played, starts, pts, startPts]) => ({ year, fid, pid, games, played, starts, pts, startPts }));
  const bestStarts = (h.bestStarts ?? []).map(([year, week, fid, pid, pts]) => ({ year, week, fid, pid, pts }));
  return { managers, list, seasons: [...seasons].sort((a, b) => b.year - a.year), records, drafts, trades, players: h.players, rosterScores, bestStarts,
    built: h.built, live: live ? { year: live.year, completedWeeks: live.completedWeeks } : null, regularGames: regular.length, playoffGames: playoff.length,
    games: { regular, playoff }, liveError: !live, moves: (live?.moves ?? []).sort((a, b) => b.ts - a.ts) };
}
