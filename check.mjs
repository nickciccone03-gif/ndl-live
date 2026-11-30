// node check.mjs [leagueId]: prints the standings, the draft race and this week's games from live data, then checks
// the ported lineup solver against Sleeper: each team's best lineups over the finished weeks must add up to its PP.
import { loadLeague, loadPlayers } from "./standings.js";
import { bestLineup } from "./lib/ported/lineup.js";
import { clinchStatus } from "./lib/ported/clinch.js";

const d = await loadLeague(process.argv[2] ?? "1359577686959222784");
console.log(`${d.league.name}: through week ${d.completed}, showing week ${d.shown}${d.inProgress ? " (in progress)" : ""}`);
if (d.mismatched.length) console.log("RECORD MISMATCH:", d.mismatched.map((t) => t.name).join(", "));
const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: d.league.settings.playoff_teams };
for (const t of d.teams) console.log(`${t.rank}. ${t.username.padEnd(16)} ${t.w}-${t.l}-${t.t} tie ${t.tieRecord ?? "-"} PF ${t.pf.toFixed(2)} PA ${t.pa.toFixed(2)} PP ${t.pp.toFixed(2)} AP ${t.aw}-${t.al} FAAB ${t.faab} ${t.streak} ${clinchStatus(t, ctx) ?? ""}`);
for (const r of d.draft.rows) console.log(`Pick ${r.pick}: ${r.team.username} PP ${r.team.pp.toFixed(2)} held by ${r.holder.username}${r.coinFlip ? " (coin flip)" : ""}`);
for (const [a, b] of d.matchups) console.log(`${a.team.username} ${a.points} vs ${b?.team.username} ${b?.points}`);

const ids = [...new Set(Object.values(d.weeks).flat(2).flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id)))];
const players = await loadPlayers(ids);
const best = {};
for (const pairs of Object.values(d.weeks)) for (const side of pairs.flat()) {
  best[side.team.id] = (best[side.team.id] ?? 0) + bestLineup(side, d.slots, players).total;
}
let off = 0;
for (const t of d.teams) {
  const diff = (best[t.id] ?? 0) - t.pp;
  if (Math.abs(diff) > 0.005) { off++; console.log(`BEST LINEUP MISMATCH ${t.username}: solver ${best[t.id]?.toFixed(2)} vs Sleeper PP ${t.pp.toFixed(2)}`); }
}
console.log(off ? `${off} team(s) differ from Sleeper's PP` : `Best lineups match Sleeper's PP for all ${d.teams.length} teams over ${d.completed} weeks`);
process.exitCode = d.mismatched.length || off ? 1 : 0;
