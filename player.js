// A player's league history (the player page) and the league's player table (the Players tab). No DOM, so node can
// check it too. Regular seasons only (the owner's call): playoff weeks aren't in rosterScores and aren't added here.
//
// Sources: MFL weekly roster scores 2015–2025 (data/history.json rosterScores, by MFL player id), the live Sleeper
// season's weeks (d.weeks, by Sleeper id), the draft and trade logs, and Sleeper's transactions for this season.
import { playerSeason } from "./derive.js";
import { ownersIn } from "./owners.js";

/** This season, week by week, for one Sleeper player: which roster had him, his points, and whether he started. */
export function playerWeeks(weeks, sid, rosterToFid = {}) {
  if (!weeks || !sid) return [];
  return Object.entries(weeks).map(([w, pairs]) => {
    for (const side of pairs.flat()) {
      const st = side.starters.find((x) => x.id === sid), bn = st ? null : side.bench.find((x) => x.id === sid);
      if (st || bn) return { week: Number(w), fid: rosterToFid[side.team.id] ?? null, pts: (st ?? bn).points, started: !!st };
    }
    return { week: Number(w), fid: null, pts: null, started: false };
  }).sort((a, b) => a.week - b.week);
}

const nameThen = (H, fid, year) => H.seasons.find((s) => s.year === year)?.franchises?.[fid]?.trim() || H.managers[fid]?.name || fid;

/**
 * Everything the player page shows for one player.
 * `mfl`: his MFL id (null if he joined after MFL); `sid`: his Sleeper id (null if never linked).
 * `weeks` and `rosterToFid` cover the live season (the league's finished weeks, Sleeper roster id → franchise id).
 */
export function playerProfile({ H, O, mfl, sid, weeks = null, rosterToFid = {}, liveYear = null }) {
  const isHim = (x) => (mfl && x.player === mfl) || (sid && x.sleeper === sid);
  const trades = (H.trades ?? []).filter((t) => t.gave.some((side) => side.some(isHim))).map((t) => {
    const i = t.gave.findIndex((side) => side.some(isHim));
    return { kind: "trade", ts: t.ts, year: t.year, from: t.teams[i], to: t.teams[1 - i], teams: t.teams, gave: t.gave };
  });
  const moves = sid ? (H.moves ?? []).filter((m) => m.adds.includes(sid) || m.drops.includes(sid)).map((m) => ({
    kind: m.adds.includes(sid) ? (m.type === "waiver" ? "claimed" : "added") : "dropped", ts: m.ts / (m.ts > 1e11 ? 1000 : 1), week: m.week,
    year: liveYear, fid: rosterToFid[m.roster] ?? null, bid: m.bid })) : [];

  // One row per season per franchise: weeks rostered, played, starts, all points and started points.
  const rows = (H.rosterScores ?? []).filter((r) => (mfl && r.pid === mfl) || (sid && r.pid === `s:${sid}`))
    .map((r) => ({ year: r.year, fid: r.fid, games: r.games, played: r.played, starts: r.starts, pts: r.pts, startPts: r.startPts }));
  if (weeks && sid && liveYear && !rows.some((r) => r.year === liveYear)) {
    for (const [rid, fid] of Object.entries(rosterToFid)) {
      const s = playerSeason(weeks, Number(rid))[sid];
      if (s) rows.push({ year: liveYear, fid, games: s.games, played: s.played, starts: s.starts, pts: s.points, startPts: s.startPts, live: true });
    }
  }
  // Within a season, the team that traded him away (or dropped him) comes first.
  const leftAt = (fid, year) => Math.min(...[...trades.filter((t) => t.year === year && t.from === fid).map((t) => t.ts),
    ...moves.filter((m) => m.fid === fid && m.kind === "dropped").map((m) => m.ts), Infinity]);
  rows.sort((a, b) => a.year - b.year || leftAt(a.fid, a.year) - leftAt(b.fid, b.year));
  for (const r of rows) Object.assign(r, { owners: ownersIn(O, r.fid, r.year), name: r.live ? H.managers[r.fid]?.name ?? r.fid : nameThen(H, r.fid, r.year) });

  // Stints: back-to-back seasons on the same franchise under the same owners, credited to those owners.
  const stints = [];
  for (const r of rows) {
    const last = stints.at(-1);
    if (last && last.fid === r.fid && last.owners.join() === r.owners.join() && (last.to === r.year - 1 || last.to === r.year)) { last.to = r.year; last.rows.push(r); last.name = r.name; }
    else stints.push({ fid: r.fid, owners: r.owners, from: r.year, to: r.year, rows: [r], name: r.name });
  }
  const sum = (list) => {
    const games = list.reduce((n, r) => n + r.games, 0), starts = list.reduce((n, r) => n + r.starts, 0);
    const pts = list.reduce((n, r) => n + r.pts, 0), startPts = list.reduce((n, r) => n + r.startPts, 0);
    return { games, starts, pts, startPts, bench: pts - startPts, perStart: starts ? startPts / starts : null };
  };
  for (const s of stints) Object.assign(s, sum(s.rows), { live: s.rows.some((r) => r.live) });

  // Seasons for the career strip: each season's started points, split by franchise in the order he played for them.
  const years = [...new Set(rows.map((r) => r.year))];
  const seasons = years.map((y) => { const list = rows.filter((r) => r.year === y); return { year: y, live: list.some((r) => r.live), parts: list, ...sum(list) }; });
  const best = seasons.filter((s) => !s.live).sort((a, b) => b.startPts - a.startPts)[0] ?? null;

  // The timeline: trades, this season's adds and drops, his rookie-draft pick, and franchise changes no record explains
  // (MFL waiver and free-agent moves were never kept), newest first.
  const draft = mfl ? (H.drafts ?? []).find((d) => d.player?.id === mfl) ?? null : null;
  const gaps = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (a.fid === b.fid) continue;
    const explained = trades.some((t) => t.to === b.fid && t.year >= a.year && t.year <= b.year) || moves.some((m) => m.fid === b.fid && m.kind !== "dropped")
      || (draft && draft.franchise === b.fid && draft.year === b.year);
    if (!explained) gaps.push({ kind: "gap", year: b.year, from: a.fid, to: b.fid, ts: Date.UTC(b.year, a.year === b.year ? 9 : 7, 1) / 1000 });
  }
  const timeline = [...trades, ...moves, ...gaps, ...(draft ? [{ kind: "draft", year: draft.year, ts: Date.UTC(draft.year, 4, 1) / 1000, draft }] : [])]
    .sort((a, b) => b.ts - a.ts);

  return { rows, stints, seasons, best, total: sum(rows), draft, trades, moves, timeline,
    seasonsCount: years.length, teams: new Set(rows.map((r) => r.fid)).size, owners: new Set(stints.flatMap((s) => s.owners)).size };
}

/**
 * Every player who has scored in an NDL lineup: started points (regular seasons, this season so far included),
 * starts, seasons, times traded and teams played for. Keyed by MFL id where he has one, else "s:<Sleeper id>".
 */
export function playerTable(H, weeks = null, toMfl = {}, liveYear = null, rosterToFid = {}) {
  const by = {};
  const row = (pid) => (by[pid] ??= { pid, startPts: 0, starts: 0, games: 0, years: new Set(), fids: new Set(), live: { startPts: 0, starts: 0, games: 0 }, traded: 0, lastTrade: null });
  for (const r of H.rosterScores ?? []) {
    if (liveYear && r.year === liveYear) continue;
    const x = row(r.pid); x.startPts += r.startPts; x.starts += r.starts; x.games += r.games; x.years.add(r.year); x.fids.add(r.fid);
  }
  if (weeks && liveYear) for (const pairs of Object.values(weeks)) for (const side of pairs.flat()) {
    for (const [list, started] of [[side.starters, true], [side.bench, false]]) for (const p of list) {
      if (!p.id || p.id === "0") continue;
      const x = row(toMfl[p.id] ?? `s:${p.id}`);
      x.games++; x.live.games++; x.years.add(liveYear); x.fids.add(rosterToFid[side.team.id] ?? `r${side.team.id}`);
      if (started) { x.startPts += p.points; x.starts++; x.live.startPts += p.points; x.live.starts++; }
    }
  }
  for (const t of H.trades ?? []) for (const side of t.gave) for (const a of side) {
    const pid = a.player ?? (a.sleeper ? toMfl[a.sleeper] ?? `s:${a.sleeper}` : null);
    if (!pid) continue;
    const x = row(pid); x.traded++; x.lastTrade = Math.max(x.lastTrade ?? 0, t.year);
  }
  return Object.values(by).map((x) => ({ ...x, seasons: x.years.size, teams: x.fids.size, perStart: x.starts ? x.startPts / x.starts : null }));
}
