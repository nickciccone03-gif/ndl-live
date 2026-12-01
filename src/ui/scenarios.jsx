// Playoff scenarios, under the homepage's playoff race: for every team with something on the line this week, the
// shortest lists of this week's results that clinch a playoff spot, lock an exact seed (or a bye), or eliminate it.
// Exact, from every win/loss result of the regular-season games left (scenarios.js); a tie that only points could
// break never counts as clinched or eliminated. Teams with no such result this week aren't listed, and the module
// hides when none have one.
import { Fragment } from "preact";
import { playoffScenarios, weeksLeft } from "../../scenarios.js";
import { Avatar, TeamLink, rec } from "./bits.jsx";
import { Module } from "./states.jsx";
import "./scenarios.css";

export function Scenarios({ d, schedule }) {
  // Only weeks still to play: a schedule loaded before the last week went final would replay games already counted.
  const regular = weeksLeft(schedule, d.completed, d.lastRegular);
  const s = playoffScenarios(d.teams, regular, { field: d.league.settings.playoff_teams ?? 6, byes: 2 });
  if (!s) return null;
  const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  // A bye path shows only when no exact 1 or 2 seed path already says it.
  const byeOf = (x) => x.bye === null && x.playoffs !== "out" && !x.seeds.some((k) => k.seed <= 2) ? x.clinchBye : [];
  const rows = d.teams.map((t) => ({ t, x: s.teams.get(t.id) }))
    .filter(({ x }) => x.clinch.length || x.out.length || x.seeds.length || byeOf(x).length)
    .sort((a, b) => a.t.rank - b.t.rank);
  if (!rows.length) return null;
  const nm = (id) => byId[id].name.trim();
  // Every result reads "winner win vs loser"; the team's own game is first person and bold.
  const result = (t, r) => r.winner === t.id ? <span class="scn-r own">Win vs {nm(r.loser)}</span>
    : r.loser === t.id ? <span class="scn-r own">Loss vs {nm(r.winner)}</span>
    : <span class="scn-r"><Avatar team={byId[r.winner]} size={16} />{nm(r.winner)} win vs {nm(r.loser)}</span>;
  const line = (t, kind, label, list) => list.length ? <div class={`scn-line ${kind}`}>
    <span class="scn-k">{label}</span>
    <span class="scn-paths">{list.map((c, i) => <span key={i} class="scn-path">{i ? <span class="scn-or">or</span> : null}{c.map((r, k) => <span key={k} class="scn-item">{k ? <span class="scn-plus">+</span> : null}{result(t, r)}</span>)}</span>)}</span>
  </div> : null;
  return <Module title="Playoff scenarios" meta={`Week ${s.week}${s.weeksLeft > 1 ? `, ${s.weeksLeft} weeks left` : ", the last regular week"}`} id="scenarios">
    <ul class="scn">{rows.map(({ t, x }) => <li key={t.id} class="scn-row">
      <div class="scn-team"><span class="scn-rk board-num">{t.rank}</span><Avatar team={t} size={32} />
        <span class="scn-tn"><TeamLink team={t} /><span class="scn-rec">{rec(t.w, t.l, t.t)}{x.playoffs === "in" ? " · in" : ""}</span></span></div>
      <div class="scn-body">
        {line(t, "in", "Can clinch playoff spot with", x.clinch)}
        {x.seeds.map((k) => <Fragment key={k.seed}>{line(t, "lock", `Can clinch ${k.seed} seed with`, k.paths)}</Fragment>)}
        {line(t, "bye", "Can clinch bye with", byeOf(x))}
        {line(t, "out", "Eliminated with", x.out)}
      </div>
    </li>)}</ul>
    <p class="note">Every result of the {s.weeksLeft > 1 ? "two weeks" : "week"} left, ranked by the bylaws' tiebreakers (record, then head-to-head among the tied teams, then points). A spot that could still come down to points isn't counted as clinched or lost.</p>
  </Module>;
}
