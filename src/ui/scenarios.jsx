// Playoff odds and Playoff scenarios, two modules under the homepage's playoff race (Fable's design, the owner's seed
// board):
// - Playoff odds: a team-by-seed grid (Fable's design; the owner chose it over per-team and per-seed lists, which each
//   raised "where's the 5 seed?" or "Willis is both 5 and 6"). Each contender once, in standings order, with its
//   chance of every seed and of missing from 5,000 simulated seasons, its likeliest finish in bold, and a CLINCHED
//   badge when the exact math puts it in.
// - Playoff scenarios: each team with something on the line this week, in standings order, with the
//   exact paths, strongest outcome first: the shortest lists of this week's results that lock the 1 or 2 seed, clinch
//   a bye, clinch a playoff spot, or eliminate it; a path shows once, under the strongest thing it clinches (scenarios.js:
//   every win/loss result of the regular-season games left; a tie only points could break never counts). Each path is
//   its own option, marked by a rule down its left side, with "+" joining the results inside it and an "OR" divider
//   between options, so a "+" can't read as applying to the option above it (owner: Pissflappers' "Win vs Ronnie420 OR
//   CJ's Team win + Team Mikey D win" read as needing Mikey D's win either way). When one option is the team's own
//   result alone, every option without the team's game starts with the other result, written out, so each option is
//   a complete scenario (owner: the Turdz' "Loss OR Willis win + Pissflappers win" read as if a Willis win and a
//   Pissflappers loss saved them even after a loss; Fable's call). An option with no W/L line holds win or lose. In the
//   last regular week every team plays once, so another team's result needs only its winner ("Team Snake win"); the
//   team's own keeps its opponent. Hidden once no team is in contention.
import { Fragment } from "preact";
import { Link } from "wouter-preact";
import { playoffScenarios, weeksLeft, seedRow } from "../../scenarios.js";
import { seasonOdds } from "../store.js";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { Avatar, TeamLink, rec } from "./bits.jsx";
import { Module } from "./states.jsx";
import "./scenarios.css";

export function Scenarios({ d, schedule }) {
  // Only weeks still to play: a schedule loaded before the last week went final would replay games already counted.
  const regular = weeksLeft(schedule, d.completed, d.lastRegular);
  const field = d.league.settings.playoff_teams ?? 6;
  // Exact-seed paths only for the bye seeds (1 and 2); the odds grid covers the rest of the seeding.
  // Null with three or more weeks left (too many outcomes for a phone): the odds grid still shows, with clinch marks by
  // record (clinch.js) in place of the exact math, and Playoff scenarios waits for the last two weeks.
  const s = playoffScenarios(d.teams, regular, { field, byes: 2, seedPathsUpTo: 2 });
  const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: field };
  const statusOf = (t) => { if (s) return s.teams.get(t.id); const c = clinchStatus(t, ctx);
    return { playoffs: c === "bye" || c === "playoffs" ? "in" : c === "eliminated" ? "out" : null, bye: c === "bye" ? "in" : null, lockedSeed: null,
      // By record alone a clinched team can't miss; nothing else is known to be impossible.
      possible: c === "bye" || c === "playoffs" ? new Set(Array.from({ length: field }, (_, k) => k + 1)) : null,
      seeds: [], clinch: [], clinchBye: [], out: [] }; };
  const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const sim = (id) => seasonOdds.value?.teams.find((y) => y.id === id) ?? null;
  // Every team still in contention, in standings order (Fable: one order across the race, the odds grid and the
  // scenarios, each marked with its current place).
  const rows = d.teams.map((t) => ({ t, x: statusOf(t) })).filter(({ x }) => x.playoffs !== "out").sort((a, b) => a.t.rank - b.t.rank);
  if (!rows.length) return null;
  const last = s?.weeksLeft === 1;
  const nm = (id) => byId[id].name.trim();
  // One result as three grid cells (Fable's design): the joiner ("+" continues an option), a 16px mark (the team's own
  // game as a W or L tile, another game as its winner's avatar), and the text. The team's own result reads "Win vs X";
  // another team's, "Team Snake win vs Ronnie420", or just "Team Snake win" in the last regular week, when every team
  // plays once.
  const result = (t, r, join, key) => {
    const own = r.winner === t.id || r.loser === t.id, won = r.winner === t.id;
    return [<span key={`${key}j`} class="scn-join">{join}</span>,
      <span key={`${key}m`} class="scn-mark">{own ? <i class={won ? "W" : "L"}>{won ? "W" : "L"}</i> : <Avatar team={byId[r.winner]} size={16} />}</span>,
      <span key={`${key}t`} class={`scn-res${own ? " own" : ""}`}>{own ? (won ? `Win vs ${nm(r.loser)}` : `Loss vs ${nm(r.winner)}`) : last ? `${nm(r.winner)} win` : `${nm(r.winner)} win vs ${nm(r.loser)}`}</span>];
  };
  // Every option (one path) is its own block with a rule down its left side; an OR divider sits between options.
  const line = (t, kind, label, list) => list.length ? <div class={`scn-group ${kind}`}>
    <div class="scn-label">{label}</div>
    {list.map((c, i) => <Fragment key={i}>
      {i ? <div class="scn-or">or</div> : null}
      <div class="scn-path">{c.flatMap((r, k) => result(t, r, k ? "+" : "", `${i}-${k}`))}</div>
    </Fragment>)}
  </div> : null;
  // What a team has clinched, by the exact math: its seed, a bye, or a playoff spot.
  const badge = (x) => x?.playoffs === "in" ? <span class="scn-badge">Clinched {x.lockedSeed ? `${x.lockedSeed} seed` : x.bye === "in" ? "bye" : "playoffs"}</span> : null;
  // The strongest thing a set of results clinches leads; a weaker line keeps only paths not already shown above it
  // (a path that locks the 1 seed also clinches a bye and a spot, so it appears once, under the 1 seed).
  const sig = (c) => c.map((r) => `${r.winner}>${r.loser}`).sort().join("+");
  // Next to an option that's the team's own result alone, an option without the team's game only matters with the
  // other result, so that result is written in first ("Loss vs Ronnie420 + CJ's Team win + Team Mikey D win"). It
  // narrows nothing: the own-only option already covers the rest. Decided on the full list, before a stronger line
  // takes its paths.
  const complete = (t, all, list) => {
    const mine = (r) => r.winner === t.id || r.loser === t.id;
    const alone = all.find((c) => c.length === 1 && mine(c[0]));
    if (!alone) return list;
    const other = { winner: alone[0].loser, loser: alone[0].winner };
    return list.map((c) => c.some(mine) ? c : [other, ...c]);
  };
  const lines = (t, x) => {
    const shown = new Set(), keep = (list) => list.filter((c) => !shown.has(sig(c)) && (shown.add(sig(c)), true));
    const seeds = x.seeds.map((k) => ({ seed: k.seed, paths: complete(t, k.paths, keep(k.paths)) })).filter((k) => k.paths.length);
    return { seeds, bye: complete(t, x.clinchBye, keep(x.clinchBye)), clinch: complete(t, x.clinch, keep(x.clinch)), out: complete(t, x.out, x.out) };
  };
  const withPaths = s ? rows.map((r) => ({ ...r, l: lines(r.t, r.x) })).filter(({ l }) => l.seeds.length || l.bye.length || l.clinch.length || l.out.length) : [];
  return <>
    {seasonOdds.value ? <Module title="Playoff odds" meta="% chance of each seed" id="playoff-odds">
      <div class="sg">
        <div class="sg-head" aria-hidden="true">{Array.from({ length: field }, (_, k) => <span key={k}>{k + 1}</span>)}<span>Out</span></div>
        <ol class="sg-list">{rows.map(({ t, x }, i) => <Fragment key={t.id}>
          {/* The race's playoff line, between the last seed and the first team out. */}
          {i && rows[i - 1].t.rank <= field && t.rank > field ? <li class="cut" aria-hidden="true"><span>Playoff line</span></li> : null}
          <li class="sg-row">
          <span class="sg-team"><span class="sg-pos board-num">{t.rank}</span><Avatar team={t} size={20} /><span class="sg-name">{nm(t.id)}</span>{badge(x)}</span>
          <span class="sg-cells">{seedRow(sim(t.id)?.seeds, field, x.lockedSeed, x.possible).map((c, k) => <b key={k} class={`board-num${c.top ? " top" : ""}${c.nil ? " nil" : ""}`}
            aria-label={`${k < field ? `${k + 1} seed` : "Out"}: ${c.nil ? "not possible" : c.text === "IN" ? "locked" : `${c.cmp === "<" ? "under " : c.cmp === ">" ? "over " : ""}${c.text}%`}`}>
            {c.cmp ? <span class="sg-cmp">{c.cmp}</span> : null}{c.text}{c.pct ? <small>%</small> : null}</b>)}</span>
        </li></Fragment>)}</ol>
      </div>
      <p class="note">Each team's chance of finishing in each seed, or out, across 5,000 simulated seasons; its most likely finish in bold. Clinched: in whatever happens{s ? "" : ", by record"}.</p>
      <Link href="/standings/odds" class="more-link pressable">Power and title odds</Link>
    </Module> : null}
    {withPaths.length ? <Module title="Playoff scenarios" meta={`Week ${s.week}${s.weeksLeft > 1 ? `, ${s.weeksLeft} weeks left` : ", the last regular week"}`} id="scenarios">
      <ul class="scn">{withPaths.map(({ t, l }) => <li key={t.id} class="scn-team">
        <div class="scn-head"><span class="scn-pos board-num">{t.rank}</span><Avatar team={t} size={20} /><span class="scn-name"><TeamLink team={t} /></span><span class="scn-rec board-num">{rec(t.w, t.l, t.t)}</span></div>
        {l.seeds.map((k) => <Fragment key={k.seed}>{line(t, "lock", `Can clinch ${k.seed} seed with`, k.paths)}</Fragment>)}
        {line(t, "bye", "Can clinch bye with", l.bye)}
        {line(t, "in", "Can clinch playoff spot with", l.clinch)}
        {line(t, "out", "Eliminated with", l.out)}
      </li>)}</ul>
      <p class="note">Every result of the {s.weeksLeft > 1 ? "two weeks" : "week"} left, ranked by the bylaws' tiebreakers (record, then head-to-head among the tied teams, then points); a spot that could still come down to points isn't counted as clinched or lost.</p>
    </Module> : null}
  </>;
}
