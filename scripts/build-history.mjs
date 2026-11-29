// node scripts/build-history.mjs: turns the saved MFL exports into data/history.json, the file the History page reads.
// Run scripts/pull-mfl.mjs first. Franchise ids are the same in both MFL leagues; managers.json ties each to its
// Sleeper roster so 2026 adds on.
import fs from "node:fs";
import path from "node:path";
import { SEASONS } from "./pull-mfl.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (year, key) => {
  const f = path.join(ROOT, ".cache", "mfl", String(year), `${key}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const n = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
// Sleeper's 2026 league started May 28, 2026; MFL activity after that isn't the league's.
const SLEEPER_START = Date.UTC(2026, 4, 28) / 1000;

const seasons = [], games = [], drafts = [], trades = [], players = {};
const player = (year, id, pool) => {
  if (!id) return null;
  if (!players[id]) {
    const p = pool[id];
    // MFL names are "Last, First"; defenses are "Eagles, Philadelphia".
    const [last, first] = String(p?.name ?? "").split(", ");
    players[id] = p ? { name: p.position === "Def" ? last : [first, last].filter(Boolean).join(" "), pos: p.position === "Def" ? "DEF" : p.position, team: p.team } : { name: `Player ${id}`, pos: "", team: "" };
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
      return { player: player(year, a, pool) };
    });
    trades.push({ year, ts, teams: [t.franchise, t.franchise2], gave: [assets(t.franchise1_gave_up), assets(t.franchise2_gave_up)] });
  }

  if (!lastRegular || year >= 2026) { seasons.push({ year, name: league.name, franchises, offseasonOnly: true }); continue; }

  // The championship bracket (docs: MFL lists consolation brackets beside it), with seeds and the title game.
  const index = list(read(year, "playoffBrackets")?.playoffBrackets?.playoffBracket);
  const champ = index.filter((b) => /champ/i.test(b.bracketWinnerTitle ?? "") || /^playoffs?$/i.test(String(b.name ?? "").trim()))
    .sort((x, y) => n(y.teamsInvolved) - n(x.teamsInvolved))[0];
  const rounds = list(read(year, `playoffBracket_${champ?.id}`)?.playoffBracket?.playoffRound);
  const seeds = {}, playoffGames = [];
  rounds.forEach((round, r) => {
    for (const g of list(round.playoffGame)) {
      const h = g.home ?? {}, a = g.away ?? {};
      for (const side of [h, a]) if (side.seed && side.franchise_id) seeds[side.franchise_id] = n(side.seed);
      if (h.franchise_id && a.franchise_id) playoffGames.push({ round: r + 1, week: n(round.week), teams: [h.franchise_id, a.franchise_id], points: [n(h.points), n(a.points)] });
    }
  });
  const lastRound = Math.max(0, ...playoffGames.map((g) => g.round));
  const advanced = new Set(playoffGames.filter((g) => g.round === lastRound - 1).map((g) => g.points[0] > g.points[1] ? g.teams[0] : g.teams[1]));
  const finals = playoffGames.filter((g) => g.round === lastRound);
  const title = finals.length === 1 ? finals[0] : finals.find((g) => g.teams.every((id) => advanced.has(id)));
  const won = title && title.points[0] !== title.points[1] ? (title.points[0] > title.points[1] ? 0 : 1) : null;
  // A season counts only once every regular-season week and a decided title game are saved; a pull still in
  // progress would otherwise land a few weeks as a whole season.
  const missing = Array.from({ length: lastRegular }, (_, i) => i + 1).filter((w) => !read(year, `weeklyResults_${w}`));
  if (missing.length || won === null) {
    console.warn(year, "incomplete, left out:", missing.length ? `weeks ${missing.join(",")} missing` : "no decided title game");
    continue;
  }
  for (let w = 1; w <= lastRegular; w++) {
    for (const m of list(read(year, `weeklyResults_${w}`)?.weeklyResults?.matchup)) {
      const [a, b] = list(m.franchise);
      if (!a || !b) continue;
      games.push([year, w, a.id, n(a.score), n(a.opt_pts), b.id, n(b.score), n(b.opt_pts)]);
    }
  }

  for (const g of playoffGames) games.push([year, g.week, g.teams[0], g.points[0], null, g.teams[1], g.points[1], null, g === title ? "F" : "P"]);

  seasons.push({ year, name: league.name, franchises, lastRegular, seeds,
    champion: won === null ? null : title.teams[won], runnerUp: won === null ? null : title.teams[1 - won] });
  console.log(year, league.name, `${games.filter((g) => g[0] === year).length} games`, "champion", franchises[seasons.at(-1).champion]);
}

const managers = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "managers.json"), "utf8"));
const out = { built: new Date().toISOString().slice(0, 10), managers, seasons, games, drafts, trades, players };
fs.writeFileSync(path.join(ROOT, "data", "history.json"), JSON.stringify(out));
console.log(`data/history.json: ${seasons.length} seasons, ${games.length} games, ${drafts.length} picks, ${trades.length} trades,`,
  `${Math.round(fs.statSync(path.join(ROOT, "data", "history.json")).size / 1024)} KB`);
