// node scripts/build-history.mjs: turns the saved MFL exports into data/history.json, the file the History page reads.
// Run scripts/pull-mfl.mjs first. Franchise ids are the same in both MFL leagues; managers.json ties each to its
// Sleeper roster so 2026 adds on.
import fs from "node:fs";
import path from "node:path";
import { SEASONS } from "./pull-mfl.mjs";
import { resolveCurrentPickOrigins, confirmedSlotOrigins } from "../lib/ported/mfl-picks.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (year, key) => {
  const f = path.join(ROOT, ".cache", "mfl", String(year), `${key}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const n = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
// Sleeper's 2026 league started May 28, 2026; MFL activity after that isn't the league's.
const SLEEPER_START = Date.UTC(2026, 4, 28) / 1000;

// MFL's team codes where they differ from Sleeper's, so a player reads the same on every page. FA and FA* are free agents.
const TEAM = { GBP: "GB", KCC: "KC", NEP: "NE", NOS: "NO", SFO: "SF", TBB: "TB", LVR: "LV", JAC: "JAX", SDC: "SD", RAM: "LAR", "FA*": "FA" };

const seasons = [], games = [], drafts = [], trades = [], players = {};
// Every player's regular season on each franchise (rosterScores) and each franchise's best single starts (bestStarts),
// from MFL's weekly lineups: points count while rostered, bench included, with starts and started points apart.
const rosterScores = [], starts = [];
const r2 = (x) => Math.round(x * 100) / 100;
const player = (year, id, pool) => {
  if (!id) return null;
  if (!players[id]) {
    const p = pool[id];
    // MFL names are "Last, First"; defenses are "Eagles, Philadelphia".
    const [last, first] = String(p?.name ?? "").split(", ");
    players[id] = p ? { name: p.position === "Def" ? last : [first, last].filter(Boolean).join(" "), pos: p.position === "Def" ? "DEF" : p.position, team: TEAM[p.team] ?? p.team } : { name: `Player ${id}`, pos: "", team: "" };
  }
  return id;
};

for (const [year] of SEASONS) {
  const league = read(year, "league")?.league;
  if (!league) { console.warn(year, "not pulled yet"); continue; }
  const pool = Object.fromEntries(list(read(year, "players")?.players?.player).map((p) => [p.id, p]));
  const franchises = Object.fromEntries(list(league.franchises?.franchise).map((f) => [f.id, f.name]));
  const lastRegular = n(league.lastRegularSeasonWeek);

  for (const pick of list(read(year, "draftResults")?.draftResults?.draftUnit?.draftPick)) {
    if (!pick.player) continue;
    drafts.push({ year, round: n(pick.round), pick: n(pick.pick), franchise: pick.franchise, player: player(year, pick.player, pool) });
  }

  for (const t of list(read(year, "transactions_TRADE")?.transactions?.transaction)) {
    const ts = n(t.timestamp);
    if (year >= 2026 && ts >= SLEEPER_START) continue;
    const assets = (s) => String(s ?? "").split(",").filter(Boolean).map((a) => {
      let m = /^FP_(\d{4})_(\d{4})_(\d+)$/.exec(a);
      if (m) return { pick: { year: Number(m[2]), round: Number(m[3]), from: m[1] } };
      m = /^DP_(\d+)_(\d+)$/.exec(a);
      if (m) return { pick: { year, round: Number(m[1]) + 1, slot: Number(m[2]) + 1 } };
      // Blind-bid dollars (BB_6.00) are FAAB, not a player.
      m = /^BB_(\d+(?:\.\d+)?)$/.exec(a);
      if (m) return { faab: Number(m[1]) };
      return { player: player(year, a, pool) };
    });
    trades.push({ year, ts, teams: [t.franchise, t.franchise2], gave: [assets(t.franchise1_gave_up), assets(t.franchise2_gave_up)] });
  }

  if (!lastRegular || year >= 2026) { seasons.push({ year, name: league.name, franchises, offseasonOnly: true }); continue; }

  // The championship bracket, read as Dynasty Command's parseMflPlayoffs does (services/api/src/history/playoffs.ts,
  // ported): of the brackets titled champion or "Playoffs", the largest whose games name real four-digit franchises
  // (templates list SEED3-style placeholders); a third-place game in the last round is left out.
  const index = list(read(year, "playoffBrackets")?.playoffBrackets?.playoffBracket);
  const candidates = index.filter((b) => /champ/i.test(b.bracketWinnerTitle ?? "") || /^playoffs?$/i.test(String(b.name ?? "").trim()))
    .sort((x, y) => n(y.teamsInvolved) - n(x.teamsInvolved));
  let seeds = {}, playoffGames = [];
  for (const candidate of candidates) {
    const s = {}, games = [];
    list(read(year, `playoffBracket_${candidate.id}`)?.playoffBracket?.playoffRound).forEach((round, r) => {
      for (const g of list(round.playoffGame)) {
        const h = g.home ?? {}, a = g.away ?? {};
        for (const side of [h, a]) if (side.seed && side.franchise_id) s[side.franchise_id] = n(side.seed);
        games.push({ round: r + 1, week: n(round.week), teams: [String(h.franchise_id ?? ""), String(a.franchise_id ?? "")], points: [n(h.points), n(a.points)] });
      }
    });
    if (games.length && games.every((g) => g.teams.every((id) => /^\d{4}$/.test(id)))) { seeds = s; playoffGames = games; break; }
  }
  const winner = (g) => g.points[0] == null || g.points[1] == null || Math.abs(g.points[0] - g.points[1]) < 0.005 ? null : g.points[0] > g.points[1] ? g.teams[0] : g.teams[1];
  const lastRound = Math.max(0, ...playoffGames.map((g) => g.round));
  const advanced = new Set(playoffGames.filter((g) => g.round === lastRound - 1).map(winner).filter(Boolean));
  const finals = playoffGames.filter((g) => g.round === lastRound);
  const title = finals.length === 1 ? finals[0] : finals.filter((g) => g.teams.every((id) => advanced.has(id))).length === 1 ? finals.find((g) => g.teams.every((id) => advanced.has(id))) : null;
  if (title && finals.length > 1) playoffGames = playoffGames.filter((g) => g.round !== lastRound || g === title);
  const won = title && winner(title) ? title.teams.indexOf(winner(title)) : null;
  // A season counts only once every regular-season week and a decided title game are saved; a pull still in
  // progress would otherwise land a few weeks as a whole season.
  const missing = Array.from({ length: lastRegular }, (_, i) => i + 1).filter((w) => !read(year, `weeklyResults_${w}`));
  if (missing.length || won === null) {
    console.warn(year, "incomplete, left out:", missing.length ? `weeks ${missing.join(",")} missing` : "no decided title game");
    continue;
  }
  const season = {};
  for (let w = 1; w <= lastRegular; w++) {
    for (const m of list(read(year, `weeklyResults_${w}`)?.weeklyResults?.matchup)) {
      const [a, b] = list(m.franchise);
      if (!a || !b) continue;
      games.push([year, w, a.id, n(a.score), n(a.opt_pts), b.id, n(b.score), n(b.opt_pts)]);
      for (const side of [a, b]) for (const pl of list(side.player)) {
        const pts = n(pl.score) ?? 0, started = pl.status === "starter";
        const key = `${side.id}|${pl.id}`;
        const r = (season[key] ??= { fid: side.id, pid: pl.id, games: 0, played: 0, starts: 0, pts: 0, startPts: 0 });
        r.games++; r.pts += pts; if (pts !== 0) r.played++;
        if (started) { r.starts++; r.startPts += pts; starts.push([year, w, side.id, pl.id, pts]); }
      }
    }
  }
  for (const r of Object.values(season)) { player(year, r.pid, pool); rosterScores.push([year, r.fid, r.pid, r.games, r.played, r.starts, r2(r.pts), r2(r.startPts)]); }

  for (const g of playoffGames) games.push([year, g.week, g.teams[0], g.points[0], null, g.teams[1], g.points[1], null, g === title ? "F" : "P"]);

  // Finishes: champion, runner-up, the teams the title-game teams beat in the round before, other playoff teams, the rest.
  const champion = title.teams[won], runnerUp = title.teams[1 - won];
  const semis = new Set(playoffGames.filter((g) => g.round === lastRound - 1).flatMap((g) => g.teams.filter((id) => id !== winner(g))));
  const finishes = Object.fromEntries(Object.keys(franchises).map((id) => [id, id === champion ? "champion" : id === runnerUp ? "runnerUp"
    : semis.has(id) ? "semifinal" : id in seeds ? "playoffs" : "missed"]));
  seasons.push({ year, name: league.name, franchises, lastRegular, seeds, champion, runnerUp, finishes });
  console.log(year, league.name, `${games.filter((g) => g[0] === year).length} games`, "champion", franchises[seasons.at(-1).champion]);
}

const managers = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "managers.json"), "utf8"));
// Ten best single-week starts per franchise.
const bestStarts = Object.values(starts.reduce((by, x) => ((by[x[2]] ??= []).push(x), by), {}))
  .flatMap((rows) => rows.sort((a, b) => b[4] - a[4]).slice(0, 10));
// Each rookie-draft slot's original franchise (draft.from), from every pick trade in the series replayed against the
// draft results (lib/ported/mfl-picks.js). Trade results use it to tie a traded pick to the player taken with it. A
// season whose ledger contradicts itself resolves nothing, and its picks keep no `from`.
{
  const moves = [];
  for (const [year] of SEASONS) for (const t of list(read(year, "transactions_TRADE")?.transactions?.transaction)) {
    for (const [from, to, gave] of [[t.franchise, t.franchise2, t.franchise1_gave_up], [t.franchise2, t.franchise, t.franchise2_gave_up]])
      for (const token of String(gave ?? "").split(",").filter((a) => /^(FP|DP)_/.test(a))) moves.push({ token, from, to, timestamp: n(t.timestamp), season: year });
  }
  for (const [year, league] of SEASONS) {
    const unit = list(read(year, "draftResults")?.draftResults?.draftUnit);
    if (unit.length !== 1) continue;
    const franchises = list(read(year, "league")?.league?.franchises?.franchise).map((f) => f.id);
    const selections = list(unit[0].draftPick).filter((x) => x.franchise).map((x) => ({ round: n(x.round), slot: n(x.pick), franchise: x.franchise }));
    const origins = resolveCurrentPickOrigins({ season: year, franchises, moves: moves.filter((m) => m.season <= year), selections,
      draftType: unit[0].draftType ?? null, confirmed: confirmedSlotOrigins(String(league), year) });
    let set = 0;
    for (const d of drafts) if (d.year === year) { const o = origins.get(`${d.round}:${d.pick}`); if (o) { d.from = o.original; set++; } }
    if (unit[0].draftType === "SAME" && set < drafts.filter((d) => d.year === year).length) console.warn(`${year}: ${set} of the draft's picks traced to an original franchise`);
  }
}

const out = { built: new Date().toISOString().slice(0, 10), managers, seasons, games, drafts, trades, players, rosterScores, bestStarts };
fs.writeFileSync(path.join(ROOT, "data", "history.json"), JSON.stringify(out));
console.log(`data/history.json: ${seasons.length} seasons, ${games.length} games, ${drafts.length} picks, ${trades.length} trades, ${rosterScores.length} roster seasons,`,
  `${Math.round(fs.statSync(path.join(ROOT, "data", "history.json")).size / 1024)} KB`);
