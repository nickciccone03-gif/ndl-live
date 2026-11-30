// node scripts/check-forecast.mjs: runs the live forecast on today's data (ESPN scoreboard, Sleeper projections and
// schedule) and checks it adds up: playoff odds sum to 6, byes to 2, titles to 1; each game's win chances to 1.
import fs from "node:fs";
import { loadLeague, loadPlayers } from "../standings.js";
import { historyFromData } from "../history.js";
import { projectedPoints, projectionTeams, matchupForecast, seasonForecast, hindsight } from "../forecast.js";
import { parseEspnScoreboard, espnScoreboardUrl } from "../lib/ported/schedule.js";

const LEAGUE = "1359577686959222784";
const d = await loadLeague(LEAGUE);
const H = historyFromData(JSON.parse(fs.readFileSync(new URL("../data/history.json", import.meta.url), "utf8")));
const ids = [...new Set([...Object.values(d.rosters).flatMap((r) => r.players), ...d.matchups.flat().flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id)),
  ...Object.values(d.weeks).flat(2).flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id))])];
const players = await loadPlayers(ids);
const season = d.league.season, start = d.league.settings.playoff_week_start;
const projUrl = (w) => `https://api.sleeper.com/projections/nfl/${season}/${w}?season_type=regular&position[]=QB&position[]=RB&position[]=WR&position[]=TE&position[]=DEF&position[]=K`;
const projByWeek = new Map();
let teamsNow = null;
for (let w = d.completed + 1; w <= start + 2; w++) {
  const rows = await (await fetch(projUrl(w))).json();
  projByWeek.set(w, projectedPoints(rows, d.league.scoring_settings));
  if (w === d.shown) teamsNow = projectionTeams(rows);
}
const schedule = new Map();
for (let w = d.completed + 1; w <= d.lastRegular; w++) {
  const rows = await (await fetch(`https://api.sleeper.app/v1/league/${LEAGUE}/matchups/${w}`)).json();
  const by = {}; for (const r of rows) if (r.matchup_id != null) (by[r.matchup_id] ??= []).push(r.roster_id);
  schedule.set(w, Object.values(by).filter((p) => p.length === 2));
}
let bad = 0;
const espnRaw = await fetch(espnScoreboardUrl(season, d.shown)).then((r) => r.json()).catch(() => null);
const games = parseEspnScoreboard(espnRaw, d.shown);
console.log(`week ${d.shown}: ESPN ${games ? `${games.size / 2} games` : "unavailable"}; projections for weeks ${[...projByWeek.keys()].join(",")}`);

const live = matchupForecast(d.matchups, players, games, projByWeek.get(d.shown));
// The browser forecasts scorebugs before the player list loads, from the projections' own teams: it must agree.
const lean = matchupForecast(d.matchups, null, games, projByWeek.get(d.shown), teamsNow);
lean.forEach((m, i) => { if ((m.win?.[0] ?? -1).toFixed(6) !== (live[i].win?.[0] ?? -1).toFixed(6)) { bad++; console.log(`  game ${i}: ${m.win?.[0]} without the player list vs ${live[i].win?.[0]} with it`); } });
live.forEach((m, i) => {
  const [a, b] = d.matchups[i];
  console.log(`  ${a.team.name} ${a.points.toFixed(1)} → ${m.sides[0].projectedFinal.toFixed(1)} (${m.sides[0].counts.toPlay} to play, ${m.sides[0].counts.playing} playing) vs ${b.team.name} ${b.points.toFixed(1)} → ${m.sides[1].projectedFinal.toFixed(1)}: ${m.win ? `${(m.win[0] * 100).toFixed(0)}%` : "no chance shown"}`);
  if (m.win && Math.abs(m.win[0] + m.win[1] - 1) > 1e-9) bad++;
});
const liveFinals = d.inProgress ? new Map(d.matchups.flatMap((g, i) => g.map((s, k) => [s.team.id, live[i].sides[k].projectedFinal]))) : null;
const t0 = performance.now();
// Each side's spread over what it still has to play, as the site passes it (store.js).
const liveSd = liveFinals ? new Map(d.matchups.flatMap((g, i) => g.map((s, k) => [s.team.id, Math.sqrt(Math.max(0, live[i].sides[k].variance))]))) : null;
const f = seasonForecast(d, H, players, projByWeek, schedule, { liveFinals, liveSd });
console.log(`season forecast in ${(performance.now() - t0).toFixed(0)} ms, spread ${f.spread.spread} (${f.spread.basis}), results weight ${f.weight.toFixed(2)}`);
for (const t of [...f.teams].sort((a, b) => a.rank - b.rank)) {
  const name = d.teams.find((x) => x.id === t.id).name;
  console.log(`  ${String(t.rank).padStart(2)} (${t.lastRank ?? "-"}) ${name.padEnd(26)} power ${t.power.toFixed(1)} playoffs ${(t.playoffs * 100).toFixed(1)}% bye ${(t.bye * 100).toFixed(1)}% title ${(t.title * 100).toFixed(1)}%`);
}
const sum = (k) => f.teams.reduce((n, t) => n + t[k], 0);
console.log(`sums: playoffs ${sum("playoffs").toFixed(3)}, byes ${sum("bye").toFixed(3)}, finals ${sum("final").toFixed(3)}, titles ${sum("title").toFixed(3)}`);
if (Math.abs(sum("playoffs") - 6) > 1e-6 || Math.abs(sum("bye") - 2) > 1e-6 || Math.abs(sum("title") - 1) > 1e-6 || Math.abs(sum("final") - 2) > 1e-6) bad++;
// A bigger live final must never lower a team's title odds (beyond simulation noise): the live-week bug of 2026-11-29.
if (liveFinals) for (const t of d.teams) {
  const more = new Map(liveFinals); more.set(t.id, liveFinals.get(t.id) + 30);
  const g = seasonForecast(d, H, players, projByWeek, schedule, { liveFinals: more, liveSd, runs: 5000 });
  const was = f.teams.find((x) => x.id === t.id).title, now = g.teams.find((x) => x.id === t.id).title;
  if (now < was - 0.02) { console.log(`  ${t.name}: title ${(was * 100).toFixed(1)}% fell to ${(now * 100).toFixed(1)}% with 30 more live points`); bad++; }
}
const h = hindsight(d, players);
for (const t of d.teams) {
  const x = h[t.id];
  console.log(`  ${t.name.padEnd(26)} would've won ${x.wouldHaveWon.length}, could've lost ${x.couldHaveLost.length}, optimal all-play ${x.optimal.wins}-${x.optimal.losses}${x.ok ? "" : "  (doesn't match PP)"}`);
  if (!x.ok) bad++;
}
console.log(bad ? `${bad} problem(s)` : "Forecast adds up");
process.exitCode = bad ? 1 : 0;
