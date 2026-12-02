// Odds (DESIGN.md 8.2 #4, #6, #7): power rankings with movement, playoff/bye/title chances from the ported season
// simulation, and could've/would've from each week's best lineups. All computed in the visitor's browser.
import { useEffect } from "preact/hooks";
import { ArrowUp, ArrowDown } from "lucide-preact";
import { league, leagueError, refresh, ensureForecast, seasonOdds, hindsightAll, forecastInputs, oddsBusy } from "../store.js";
import { TeamLink, Segments, Avatar, rec, fx, ordinal } from "../ui/bits.jsx";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { exactMarks } from "../../scenarios.js";
import { Loading, Failed, Empty, Module } from "../ui/states.jsx";
import { TABS } from "./standings.jsx";
import "./standings.css";
import "./history.css";
import "./odds.css";

/**
 * A simulated chance as a label. The simulation never proves anything, so its extremes read ">99%" and "<1%"; only a
 * clinch or elimination (`sure`: true or false) reads "100%" or "Out".
 */
export const pctLabel = (p, sure = null) => sure === true ? "100%" : sure === false ? "Out" : p == null ? "—"
  : p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;

function Move({ now, before }) {
  if (before == null || before === now) return <span class="move flat" aria-label="No change">–</span>;
  const up = before > now;
  return <span class={`move ${up ? "up" : "down"}`} aria-label={`${up ? "Up" : "Down"} ${Math.abs(before - now)}`}>
    {up ? <ArrowUp size={11} strokeWidth={3} aria-hidden="true" /> : <ArrowDown size={11} strokeWidth={3} aria-hidden="true" />}{Math.abs(before - now)}</span>;
}

function Power({ d, f }) {
  const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const rows = [...f.teams].sort((a, b) => a.rank - b.rank);
  const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: d.league.settings.playoff_teams ?? 6 };
  const exact = exactMarks(d, forecastInputs.value?.schedule, ctx.playoffTeams);
  const sure = (team) => { const c = exact ? exact.get(team.id) : clinchStatus(team, ctx); return { playoffs: c === "bye" || c === "playoffs" ? true : c === "eliminated" ? false : null, bye: c === "bye" ? true : c === "eliminated" ? false : null, out: c === "eliminated" }; };
  return <Module title="Power and odds" meta={`${f.runs.toLocaleString()} simulated seasons`} id="power">
    <div class="table-wrap"><table class="htable odds-t"><caption class="sr-only">Power rankings and season odds</caption>
      <colgroup><col style="width:40px" /><col /><col style="width:14%" /><col style="width:14%" /><col style="width:11%" /><col style="width:12%" /></colgroup>
      <thead><tr><th class="l" scope="col">#</th><th class="l" scope="col">Team</th><th scope="col">Power</th><th scope="col">Playoffs</th><th scope="col">Bye</th><th scope="col">Title</th></tr></thead>
      <tbody>{rows.map((t) => { const team = byId[t.id], s = sure(team); return <tr key={t.id}>
        <td class="l"><span class="prk board-num">{t.rank}</span><Move now={t.rank} before={t.lastRank} /></td>
        <td class="l"><div class="otm"><Avatar team={team} size={24} /><span class="otn">{two(<TeamLink team={team} />, `${rec(team.w, team.l, team.t)} · ${team.rank <= ctx.playoffTeams ? `seed ${team.rank}` : ordinal(team.rank)}`)}</span></div></td>
        <td class="board-num pw">{fx(t.power, 1)}</td>
        <td class={`board-num op${s.playoffs === true ? " sure" : s.out ? " gone" : ""}`}>{pctLabel(t.playoffs, s.playoffs)}</td>
        <td class={`board-num op${s.out ? " gone" : ""}`}>{pctLabel(t.bye, s.bye)}</td>
        <td class={`board-num op title${s.out ? " gone" : ""}`}>{s.out ? "Out" : pctLabel(t.title)}</td>
      </tr>; })}</tbody></table></div>
    <p class="note">Power: expected points a week, Sleeper's projections for the weeks left blended with points scored a game ({Math.round(f.weight * 100)}% scoring after {d.completed} weeks). Arrows: change from the same ranking with one fewer week of results. 100% and Out only once clinched or eliminated ({exact ? "whatever happens in the games left" : "by record alone"}). Odds: the rest of the season and the bylaws' bracket played {f.runs.toLocaleString()} times, weekly scores ±{f.spread.spread} (the league's last three seasons), ranked by the league's tiebreakers.</p>
  </Module>;
}

function Hindsight({ d, h }) {
  const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const rows = d.teams.filter((t) => h[t.id]?.ok).map((t) => ({ t, x: h[t.id] }))
    .sort((a, b) => (b.x.wouldHaveWon.length - b.x.couldHaveLost.length) - (a.x.wouldHaveWon.length - a.x.couldHaveLost.length));
  const weeks = (list) => list.map((g) => g.week).join(", ");
  return <Module title="Could've, would've" meta={`Through week ${d.completed}`} id="hindsight">
    <table class="htable"><caption class="sr-only">Results with best lineups</caption><colgroup><col /><col style="width:22%" /><col style="width:22%" /><col style="width:22%" /></colgroup>
      <thead><tr><th class="l" scope="col">Team</th><th scope="col">Would've won</th><th scope="col">Could've lost</th><th scope="col">Best all-play</th></tr></thead>
      <tbody>{rows.map(({ t, x }) => <tr key={t.id}>
        <td class="l">{two(<TeamLink team={t} />, rec(t.w, t.l, t.t))}</td>
        <td>{two(<span class={x.wouldHaveWon.length ? "result-l" : ""}>{x.wouldHaveWon.length}</span>, x.wouldHaveWon.length ? `wk ${weeks(x.wouldHaveWon)}` : null)}</td>
        <td>{two(<span class={x.couldHaveLost.length ? "result-w" : ""}>{x.couldHaveLost.length}</span>, x.couldHaveLost.length ? `wk ${weeks(x.couldHaveLost)}` : null)}</td>
        <td>{two(rec(x.optimal.wins, x.optimal.losses, x.optimal.ties), "best v best")}</td>
      </tr>)}</tbody></table>
    <p class="note">Would've won: a loss the team's best possible lineup would have won. Could've lost: a win the opponent's best lineup would have taken. Best all-play: each week's best lineup against every other team's best. Best lineups match Sleeper's potential points{rows.length < d.teams.length ? `; ${d.teams.length - rows.length} team(s) that didn't are left out` : ""}.</p>
  </Module>;
}

export function OddsPage() {
  const d = league.value;
  useEffect(() => { ensureForecast(); }, [d?.completed]);
  const f = seasonOdds.value, h = hindsightAll.value;
  const over = d && d.completed >= d.lastRegular;
  return <>
    <h1 class="title">Odds</h1>
    <div class="subnav"><Segments items={TABS} label="Standings views" /><span class="meta">{d ? `Through week ${d.completed}` : ""}</span></div>
    {!d ? (leagueError.value ? <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed> : <Loading label="Loading the league" />)
      : <>
        {over ? <Empty title="The regular season is over.">Odds run while there are regular-season weeks left; the playoff picture is on Standings.</Empty>
          : f ? <Power d={d} f={f} /> : forecastInputs.value && !oddsBusy.value ? <Empty title="Odds aren't available right now.">Sleeper's projections didn't cover every team for the weeks left.</Empty> : <Loading label="Running the season" />}
        {h ? <Hindsight d={d} h={h} /> : <Loading label="Working out best lineups" />}
      </>}
  </>;
}
