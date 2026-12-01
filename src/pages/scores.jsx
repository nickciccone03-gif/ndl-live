// Scores, the homepage (DESIGN.md 5.1 and 12, Fable's design): one stacked column at every width. Week bar on a gold
// rule, the week's pulse, six games as ruled rows, the week's leaders, then the playoff race. A game's route opens
// the matchup sheet over it.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { league, leagueError, ensureWeek, viewOf, refresh, liveForecast, players, ensurePlayers, ensureForecast, seasonOdds, baseOdds,
  forecastInputs, oddsBusy, pastProj, ensureWeekProjections, now } from "../store.js";
import { Avatar, Shield, StatusTag, TeamLink, franchiseOf, rec, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { MatchupSheet } from "./matchup.jsx";
import { weekStatus, leaderOf } from "../live.js";
import { weekPulse, weekLeaders, weekDuds, weekBenchRegret, playoffWeek, bracketRounds, bracketAgrees, semisAgree } from "../../derive.js";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { exactMarks } from "../../scenarios.js";
import { Roll } from "../ui/motion.jsx";
import { TradeDeadline } from "../ui/deadline.jsx";
import { Scenarios } from "../ui/scenarios.jsx";
import { useRevenge, RevengeLine } from "../ui/revenge.jsx";
import "./scores.css";

const pc = (p) => p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;
const lastName = (p) => !p ? "…" : p.pos === "DEF" ? p.name : p.name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").slice(1).join(" ") || p.name;
const shortName = (p) => !p ? "…" : p.pos === "DEF" ? p.name : p.name.replace(/^(\S)\S*\s+/, "$1. ");
const real = (x) => x.id && x.id !== "0";
/**
 * A side's projected final before kickoff. Without ESPN every starter's state is unknown and the model's final is
 * just the points so far (0), so fall back to the sum of Sleeper's projections; null when there are none.
 */
const projOf = (f) => {
  if (!f) return null;
  if (!f.counts.unknown) return f.projectedFinal;
  const p = Object.values(f.rows).map((r) => r.projection).filter((x) => x != null);
  return p.length ? p.reduce((a, b) => a + b, 0) : null;
};

// Points a side gained since the last poll, shown for that poll in place of its projection.
const seen = new Map();
function gained(key, points) {
  const was = seen.get(key);
  if (!was) { seen.set(key, { points, delta: 0, at: 0 }); return 0; }
  if (points > was.points + 0.005) seen.set(key, { points, delta: points - was.points, at: Date.now() });
  else if (points !== was.points) seen.set(key, { points, delta: 0, at: 0 });
  const s = seen.get(key);
  return s.delta && now.value - s.at < 60_000 ? s.delta : 0;
}

function WeekBar({ w, current, status, last, round }) {
  const weeks = Array.from({ length: Math.max(current, last) }, (_, i) => i + 1);
  return <div class="wkhead">
    {w > 1 ? <Link href={`/week/${w - 1}`} class="step pressable" aria-label={`Week ${w - 1}`}><ChevronLeft size={22} strokeWidth={1.75} /></Link>
      : <span class="step off" aria-hidden="true"><ChevronLeft size={22} strokeWidth={1.75} /></span>}
    <h1 class="wk-title">Week {w}{round ? <span class="wk-round">{round}</span> : null}</h1>
    {status ? <StatusTag status={status} /> : null}
    {w < current ? <Link href={`/week/${w + 1}`} class="step pressable" aria-label={`Week ${w + 1}`}><ChevronRight size={22} strokeWidth={1.75} /></Link>
      : <span class="step off" aria-hidden="true"><ChevronRight size={22} strokeWidth={1.75} /></span>}
    <nav class="wk-rail" aria-label="Weeks">{weeks.map((n) => n <= current
      ? <Link key={n} href={n === current ? "/" : `/week/${n}`} class={`wk${n === w ? " on" : ""}`} aria-current={n === w ? "page" : undefined}>{n}</Link>
      : <span key={n} class="wk future" aria-disabled="true">{n}</span>)}</nav>
  </div>;
}

// ---- Pulse ----

const Pair = ({ a, b }) => <><Avatar team={a} size={18} /><Avatar team={b} size={18} /><span class="nm d">{a.name} v {b.name}</span></>;
const One = ({ t }) => <><Avatar team={t} size={18} /><span class="nm">{t.name}</span></>;
function Pu({ href, label, value, lead, children }) {
  const body = <><span class="pu-l">{label}</span><span class={`pu-v${lead ? " lead" : ""}`}>{value}</span><span class="pu-s">{children}</span></>;
  return href ? <Link href={href} class="pu">{body}</Link> : <div class="pu">{body}</div>;
}

/**
 * A finished week's facts as a ledger: label and team(s) on the left, the number on the right; a game row names both
 * teams with the final score under them, and its number is the margin. Below desktop width the four are compact
 * one-line rows (label, team, number), quieter than the scores under them; on desktop they sit side by side.
 */
function Lg({ href, label, value, unit, lead, sub, score, children }) {
  return <Link href={href} class="pu lg">
    <span class="lg-main"><span class="pu-l">{label}</span><span class="lg-who">{children}</span>{sub ? <span class={`lg-sub${score ? " score" : ""}`}>{sub}</span> : null}</span>
    <span class="lg-num"><span class={`pu-v${lead ? " lead" : ""}`}>{value}</span>{unit ? <span class="lg-u">{unit}</span> : null}</span>
  </Link>;
}
const Over = ({ g }) => <><Avatar team={g.win.team} size={18} /><span class="lg-nm">{g.win.team.name} <span class="lg-ov">over</span> {g.lose.team.name}</span></>;

function Pulse({ d, w, status, fc, seasonScores, pairs, idx, titleRound }) {
  const p = weekPulse(pairs, fc, seasonScores);
  if (!p) return null;
  const g = (i) => `/week/${w}/game/${idx[i]}`;
  const by = <small class="by">by</small>;
  const plate = p.rank && p.rank <= 3 ? <span class="hp-plate">{p.rank === 1 ? "Season high" : `${ordinal(p.rank)} of ${d.league.season}`}</span> : null;
  const tight = (t) => { const [hi, lo] = t.win[0] >= 0.5 ? t.win : [t.win[1], t.win[0]];
    return <Pu href={g(t.game)} label="Tightest game" value={<>{Math.round(hi * 100)}–{Math.round(lo * 100)}<small>%</small></>}><Pair a={pairs[t.game][0].team} b={pairs[t.game][1].team} /></Pu>; };
  if (status === "soon") {
    const sides = (fc ?? []).flatMap((f, i) => f ? f.sides.map((s, k) => ({ ...s, team: pairs[i][k].team, game: i })) : []);
    const hi = sides.filter((x) => projOf(x) != null).sort((a, b) => projOf(b) - projOf(a))[0];
    const kick = Math.min(...(fc ?? []).filter(Boolean).flatMap((f) => f.sides.flatMap((s) => Object.values(s.rows).map((r) => r.game?.kickoff ? Date.parse(r.game.kickoff) : Infinity))));
    const when = Number.isFinite(kick) ? new Date(kick).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(",", "") : "—";
    return <div class="pulse" style={{ "--n": 3 }}>
      <Pu label="First kickoff" value={when}><span class="nm">Your time</span></Pu>
      {p.tightest ? tight(p.tightest) : <Pu label="Tightest game" value="—" />}
      {hi ? <Pu href={g(hi.game)} label="Projected high" value={fx(projOf(hi), 1)}><One t={hi.team} /></Pu> : <Pu label="Projected high" value="—" />}
    </div>;
  }
  if (status === "final" && titleRound && pairs.length === 1 && p.closest) return <div class="pulse" style={{ "--n": 3 }}>
    <Pu href={g(0)} label="Champion" value={fx(p.closest.win.points)} lead><One t={p.closest.win.team} /></Pu>
    <Pu href={g(0)} label="Runner-up" value={fx(p.closest.lose.points)}><One t={p.closest.lose.team} /></Pu>
    <Pu href={g(0)} label="Margin" value={<>{by}{fx(p.closest.margin)}</>}><span class="nm">Title game</span></Pu>
  </div>;
  if (status === "final") {
    const score = (x) => `${fx(x.win.points)}–${fx(x.lose.points)}`;
    return <Module title="Highlights" id="highlights"><div class="pulse ledger" style={{ "--n": 2 + (p.closest ? 1 : 0) + (p.blowout ? 1 : 0) }}>
      <Lg href={g(p.high.game)} label="High score" value={fx(p.high.points)} lead sub={plate}><Avatar team={p.high.team} size={18} /><span class="lg-nm">{p.high.team.name}</span></Lg>
      <Lg href={g(p.low.game)} label="Low score" value={fx(p.low.points)}><Avatar team={p.low.team} size={18} /><span class="lg-nm">{p.low.team.name}</span></Lg>
      {p.closest ? <Lg href={g(p.closest.game)} label="Closest game" value={fx(p.closest.margin)} unit="margin" sub={score(p.closest)} score><Over g={p.closest} /></Lg> : null}
      {p.blowout ? <Lg href={g(p.blowout.game)} label="Biggest blowout" value={fx(p.blowout.margin)} unit="margin" sub={score(p.blowout)} score><Over g={p.blowout} /></Lg> : null}
    </div></Module>;
  }
  const left = p.left.playing + p.left.toPlay;
  // Without ESPN a starter's state is unknown, so the count would read 0: show nothing rather than a wrong number.
  const known = fc && fc.every((f) => f && f.sides.every((x) => !x.counts.unknown));
  return <div class="pulse" style={{ "--n": 3 }}>
    <Pu href={g(p.high.game)} label="High score" value={<Roll value={p.high.points} />} lead><One t={p.high.team} />{plate}</Pu>
    {p.tightest ? tight(p.tightest) : p.closest ? <Pu href={g(p.closest.game)} label="Closest game" value={<>{by}{fx(p.closest.margin)}</>}><Pair a={p.closest.win.team} b={p.closest.lose.team} /></Pu> : <Pu label="Closest game" value="—" />}
    <Pu label="Starters left" value={known ? <>{left}<small>of {p.left.total}</small></> : "—"}>
      {known ? <><span class="sbar"><i style={{ width: `${p.left.total ? ((p.left.total - left) / p.left.total) * 100 : 0}%` }} /></span><span class={`lv${p.left.playing ? " on" : ""}`}>{p.left.playing} live</span></> : null}
    </Pu>
  </div>;
}

// ---- Games ----

const Avs = ({ team }) => <span class="av"><span class="av-sm"><Avatar team={team} size={36} /></span><span class="av-xs"><Avatar team={team} size={32} /></span><span class="av-lg"><Avatar team={team} size={44} /></span></span>;

function Side({ s, f, k, lead, margin, status, w }) {
  const P = players.value;
  const ids = s.starters.filter(real);
  const top = [...ids].sort((a, b) => b.points - a.points)[0];
  const topLine = top ? <span class="top">Top <b>{shortName(P?.[top.id])}</b> {fx(top.points)}</span> : null;
  const on = f?.counts.playing ?? 0, go = f?.counts.toPlay ?? 0, done = Math.max(0, ids.length - on - go);
  let prog = topLine;
  if (status !== "final" && f && (on + go || status === "soon")) {
    const left = ids.filter((x) => ["playing", "scheduled"].includes(f.rows[x.id]?.state))
      .sort((a, b) => (f.rows[a.id].state === "playing" ? 0 : 1) - (f.rows[b.id].state === "playing" ? 0 : 1) || (f.rows[b.id].projection ?? 0) - (f.rows[a.id].projection ?? 0));
    const cap = on ? 2 : 3;
    prog = <span class="prog">
      <span class="sp" aria-hidden="true">{Array.from({ length: done }, (_, i) => <i key={`d${i}`} />)}{Array.from({ length: on }, (_, i) => <i key={`o${i}`} class="on" />)}{Array.from({ length: go }, (_, i) => <i key={`g${i}`} class="go" />)}</span>
      <span class="cnt">{on ? <b class="lv on">{on} live</b> : null}{on && go ? " · " : ""}{go ? <><b>{go}</b> left</> : null}</span>
      {status === "soon" ? null : <span class="names">{left.slice(0, cap).map((x, i) => <Fragment key={x.id}>{i ? " · " : ""}{f.rows[x.id].state === "playing" ? <b>{lastName(P?.[x.id])}{x.points ? ` ${fx(x.points, 1)}` : ""}</b> : lastName(P?.[x.id])}</Fragment>)}{left.length > cap ? ` +${left.length - cap}` : ""}</span>}
    </span>;
  }
  const up = status === "live" ? gained(`${w}:${s.team.id}`, s.points) : 0;
  const p = status === "final" ? (lead ? <span class="p res">W by {fx(margin)}</span> : <span class="p" />)
    : status === "soon" ? <span class="p">projected</span>
    : up ? <span class="p up">+{fx(up)}</span>
    : f && on + go ? <span class="p">proj {fx(f.projectedFinal, 1)}</span> : <span class="p" />;
  return <div class={`side ${k ? "b" : "a"}${lead ? " lead" : ""}`}>
    <span class="hp-seed">{s.team.rank}</span>
    <Avs team={s.team} />
    <span class="who"><span class="g-name">{s.team.name}</span>
      <span class="g-meta"><span class="rec">{rec(s.team.w, s.team.l, s.team.t)}</span><span class="user">@{s.team.username}</span>{prog}</span></span>
    <span class="pts">{status === "soon" ? <span class="n proj">{projOf(f) != null ? fx(projOf(f), 1) : "—"}</span> : <span class="n"><Roll value={s.points} /></span>}{p}</span>
  </div>;
}

const Tug = ({ pct }) => <div class="tug"><i class="tug-a" style={{ width: `${pct}%` }} /><i class="tug-b" /><b class="tug-mid" /></div>;

function Game({ g, i, w, status, f, rev }) {
  const [a, b] = g;
  if (!b) return <li><Link href={`/week/${w}/game/${i}`} class="game"><Side s={a} f={f?.sides[0]} k={0} status={status} w={w} /><div class="mid share"><span class="lbl">Bye</span></div></Link></li>;
  const lead = status === "soon" ? null : leaderOf(g), margin = Math.abs(a.points - b.points);
  const share = a.points + b.points > 0 ? (a.points / (a.points + b.points)) * 100 : 50;
  let mid;
  if (status === "final") mid = <div class="mid rule"><span class="pc" /><Tug pct={share} /><span class="pc" /><span class="lbl">Final</span></div>;
  else if (f?.win) {
    const [p, q] = f.win, left = f.sides.reduce((n, s) => n + s.counts.playing + s.counts.toPlay, 0);
    mid = <div class="mid" aria-label={`Win chance ${pc(p)} to ${pc(q)}`}><span class={`pc${p >= q ? " hi" : ""}`}>{pc(p)}</span><Tug pct={p * 100} /><span class={`pc${q > p ? " hi" : ""}`}>{pc(q)}</span><span class="lbl">{left ? "Win chance" : "All starters in"}</span></div>;
  } else mid = <div class="mid share"><Tug pct={share} /><span class="lbl">Points share</span></div>;
  return <li><Link href={`/week/${w}/game/${i}`} class="game" aria-label={`${a.team.name} ${fx(a.points)}, ${b.team.name} ${fx(b.points)}. Open matchup`}>
    <Side s={a} f={f?.sides[0]} k={0} lead={lead === a} margin={margin} status={status} w={w} />{mid}<Side s={b} f={f?.sides[1]} k={1} lead={lead === b} margin={margin} status={status} w={w} />
    {status === "final" ? null : <RevengeLine list={rev} g={g} showPts={(r) => status === "live" && f?.sides?.[r.side]?.rows?.[r.sid]?.state !== "scheduled"} />}
  </Link></li>;
}

// ---- Week leaders ----

function Shot({ id, pos }) {
  const src = pos === "DEF" || /^[A-Z]{2,3}$/.test(id) ? `https://sleepercdn.com/images/team_logos/nfl/${id.toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`;
  return <span class="ldr-shot"><img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.remove(); }} /></span>;
}

function Leaders({ pairs, w, proj }) {
  const P = players.value;
  const rows = weekLeaders(pairs, 5);
  if (!rows.length || !rows[0].points) return null;
  return <Module title={`Week ${w} leaders`} meta="Starters" id="leaders">
    <div class="ldr-cols" aria-hidden="true"><span class="h1">Player</span><span>Team</span><span class="r">Proj</span><span class="r">v proj</span><span class="h-lead">Pts</span></div>
    <ol class="ldr">{rows.map((x, i) => { const p = P?.[x.id], pr = proj?.get(x.id) ?? null, dv = pr != null ? x.points - pr : null;
      return <li key={x.id} class="ldr-row">
        <span class="hp-seed">{i + 1}</span><Shot id={x.id} pos={p?.pos} />
        <span class="who"><span class="ldr-name">{p?.name ?? "…"}</span><span class="ldr-sub"><span>{[p?.pos, p?.team || "FA"].filter(Boolean).join(" · ")}</span><span class="tm"><Avatar team={x.team} size={16} /><span class="nm">{x.team.name}</span></span></span></span>
        <span class="ldr-cell d"><Avatar team={x.team} size={24} /><TeamLink team={x.team} /></span>
        <span class="ldr-cell r d"><span class="v dim">{pr != null ? fx(pr, 1) : "—"}</span></span>
        <span class={`ldr-cell r d${dv == null ? "" : dv >= 0 ? " over" : " under"}`}><span class="v">{dv == null ? "—" : `${dv >= 0 ? "+" : "−"}${fx(Math.abs(dv), 1)}`}</span></span>
        <span class="ldr-pts board-num">{fx(x.points)}</span>
      </li>; })}</ol>
  </Module>;
}

/** The starters who missed their projections by the most. The lead number is what he scored, with his projection
 * under it on phones; desktop has the Leaders columns (Proj, v proj, Pts). */
function Duds({ pairs, w, proj, done }) {
  const P = players.value;
  const rows = weekDuds(pairs, proj, done, 5);
  if (!rows.length) return null;
  return <Module title={`Week ${w} duds`} meta="Starters, furthest under projection" id="duds">
    <div class="ldr-cols" aria-hidden="true"><span class="h1">Player</span><span>Team</span><span class="r">Proj</span><span class="r">v proj</span><span class="h-lead">Pts</span></div>
    <ol class="ldr duds">{rows.map((x, i) => { const p = P?.[x.id];
      return <li key={x.id} class="ldr-row">
        <span class="hp-seed">{i + 1}</span><Shot id={x.id} pos={p?.pos} />
        <span class="who"><span class="ldr-name">{p?.name ?? "…"}</span><span class="ldr-sub"><span>{[p?.pos, p?.team || "FA"].filter(Boolean).join(" · ")}</span><span class="tm"><Avatar team={x.team} size={16} /><span class="nm">{x.team.name}</span></span></span></span>
        <span class="ldr-cell d"><Avatar team={x.team} size={24} /><TeamLink team={x.team} /></span>
        <span class="ldr-cell r d"><span class="v dim">{fx(x.proj, 1)}</span></span>
        <span class="ldr-cell r d under"><span class="v">−{fx(x.miss, 1)}</span></span>
        <span class="ldr-miss"><span class="ldr-pts board-num">{fx(x.points)}</span><span class="ldr-of">proj {fx(x.proj, 1)}</span></span>
      </li>; })}</ol>
  </Module>;
}

/**
 * Bench regret, finished weeks only: the teams whose best lineup would have won a game they lost (hidden when none),
 * most points left on the bench first. Under each team, every lineup change its best lineup makes (on desktop, a
 * column); the margin sits under the points left, and each row opens that game's sheet.
 */
function BenchRegret({ pairs, idx, w, slots }) {
  const P = players.value;
  const ids = pairs.flat().flatMap((s) => [...s.starters, ...s.bench]).map((x) => x.id).filter((id) => id && id !== "0");
  // Positions for the whole roster are needed, or a bench player can't be placed and the number comes out short.
  if (!P || !ids.every((id) => P[id])) return null;
  // Only the teams a lineup call cost the game; a week with none has no module.
  const rows = weekBenchRegret(pairs, slots, P).filter((r) => r.cost);
  if (!rows.length) return null;
  // One line per change the best lineup makes, as it happened: the starter used (bold), over the bench player left out.
  const moves = (r) => <ul class="rg-moves">{r.moves.map((m, i) => <li key={i}>
    <span class="rg-out">{m.out ? <><b>{shortName(P[m.out.id])}</b> {fx(m.out.points)}</> : <b>Empty slot</b>}</span>
    {m.in ? <span class="rg-in">over {shortName(P[m.in.id])} {fx(m.in.points)}</span> : null}
    {m.shuffle ? <span class="rg-shuffle" title="Needs other players moved between slots">shuffle</span> : null}
  </li>)}</ul>;
  return <Module title="Bench regret" meta="Losses the best lineup would have won" id="regret">
    <div class="ldr-cols" aria-hidden="true"><span class="h1">Team</span><span>Started</span><span class="r">Scored</span><span class="r">Best</span><span class="h-lead">Left</span></div>
    <ol class="ldr regret">{rows.map((r, i) => <li key={r.team.id}><Link href={`/week/${w}/game/${idx[r.game]}`} class="ldr-row pressable">
      <span class="hp-seed">{i + 1}</span><span class="rg-av"><Avatar team={r.team} size={36} /></span>
      <span class="who"><span class="ldr-name">{r.team.name}</span><span class="ldr-sub">Started</span></span>
      <span class="ldr-cell d rg-cell">{moves(r)}</span>
      <span class="ldr-cell r d"><span class="v dim">{fx(r.actual)}</span></span>
      <span class="ldr-cell r d"><span class="v">{fx(r.best)}</span></span>
      <span class="ldr-miss"><span class={`ldr-pts board-num${r.left > 0.005 ? "" : " zero"}`}>{fx(r.left)}</span><span class="rg-cost">Lost by {fx(r.lostBy)}</span></span>
      <span class="rg-m">{moves(r)}</span>
    </Link></li>)}</ol>
  </Module>;
}

// ---- Playoff race ----

function Race({ d, status }) {
  const odds = seasonOdds.value, base = baseOdds.value;
  if (d.completed >= d.lastRegular) return null;
  if (!odds || !base) return <Module title="Playoff race" id="race">{forecastInputs.value && !oddsBusy.value && !odds ? <Empty title="Odds aren't available right now." /> : <Loading label="Running the season" />}</Module>;
  // The live odds use this week's projected finals only when every game has a win chance (store.seasonOdds);
  // otherwise they're the pre-week odds, and the race shows records instead of a swing.
  const liveOdds = status === "live" && !!liveForecast.value?.every((m) => m.win);
  const cutAt = d.league.settings.playoff_teams ?? 6;
  const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: cutAt };
  const oddsOf = (src, t) => src.teams.find((x) => x.id === t.id)?.playoffs ?? 0;
  // Clinched and eliminated: exact from every result left (scenarios.js) once the schedule is loaded, else by record.
  const exact = exactMarks(d, forecastInputs.value?.schedule, cutAt);
  const ranked = [...d.teams].sort((a, b) => a.rank - b.rank).map((t) => ({ t, c: exact ? exact.get(t.id) : clinchStatus(t, ctx), now: oddsOf(liveOdds ? odds : base, t), was: oddsOf(base, t) }));
  // Buckets come from clinch status and the odds before the week, so no team hops between strip and row mid-week.
  const isIn = (r) => r.c === "bye" || r.c === "playoffs" || r.was >= 0.95, isOut = (r) => r.c === "eliminated";
  const ins = ranked.filter(isIn), outs = ranked.filter(isOut), mid = ranked.filter((r) => !isIn(r) && !isOut(r));
  // This week's game while it's on; once the week is final, next week's opponent.
  const nextPairs = status === "final" ? forecastInputs.value?.schedule?.get(d.shown + 1) ?? [] : null;
  const gameOf = (t) => {
    if (nextPairs) { const pr = nextPairs.find((p) => p.includes(t.id)); return pr ? { op: { team: d.byId[pr.find((id) => id !== t.id)] }, me: null } : null; }
    const g = d.matchups.find((x) => x.some((s) => s.team.id === t.id)); if (!g) return null;
    const me = g.find((s) => s.team.id === t.id); return { me, op: g.find((s) => s !== me) ?? null };
  };
  const wk = status === "final" ? d.shown + 1 : d.shown;
  const label = (r) => r.c === "bye" || r.c === "playoffs" ? "100%" : pc(r.now);
  const href = (t) => franchiseOf(t.id) ? `/team/${franchiseOf(t.id)}` : "/standings";
  const row = (r) => {
    const { t } = r, sw = liveOdds ? Math.round((r.now - r.was) * 100) : 0, gm = gameOf(t);
    const sc = liveOdds && gm?.me && gm.op ? <span class="rsc"><b>{fx(gm.me.points, 1)}</b>–{fx(gm.op.points, 1)}</span> : null;
    const meter = <span class="meter"><span class="sbar"><i style={{ width: `${r.now * 100}%` }} /></span>{liveOdds && Math.abs(sw) >= 1 ? <i class="was" style={{ left: `${r.was * 100}%` }} /> : null}</span>;
    return <li key={t.id}><Link href={href(t)} class="rc-row pressable">
      <span class="hp-seed">{t.rank}</span>
      <Avs team={t} />
      <span class="who"><span class="rc-name">{t.name}</span>
        <span class="rc-sub m">{liveOdds ? <><span>{rec(t.w, t.l, t.t)}</span>{sc}{gm?.op ? <Avatar team={gm.op.team} size={16} /> : null}</> : gm?.op ? <><span>Wk {wk} v</span><Avatar team={gm.op.team} size={16} /></> : <span>{rec(t.w, t.l, t.t)}</span>}</span>
        <span class="rc-sub d">{rec(t.w, t.l, t.t)} · @{t.username}</span></span>
      <span class="rc-cell d wkcell">{gm?.op ? <span class="wkc"><Avatar team={gm.op.team} size={24} /><span class="opp">{gm.op.team.name}</span>{sc}</span> : null}</span>
      <span class="rc-cell">{liveOdds ? <><span class={`v ${sw > 0 ? "up" : sw < 0 ? "down" : "flat"}`}>{sw > 0 ? "▲" : sw < 0 ? "▼" : ""}{sw ? Math.abs(sw) : "–"}</span><span class="s">this week</span></>
        : <><span class="v">{rec(t.w, t.l, t.t)}</span><span class="s">record</span></>}</span>
      <span class="rc-cell meterc d">{meter}</span>
      <span class="rc-cell rc-lead"><span class="v">{label(r)}</span><span class="m mm">{meter}</span></span>
    </Link></li>;
  };
  const grp = (list, cls, lab, more, to) => <li key={cls}><Link href={to} class={`grp ${cls}`}>
    <span class="grp-l">{lab}</span>
    <span class="grp-t">{list.map((r) => <span key={r.t.id} class="gt"><span class="gt-av"><Avatar team={r.t} size={24} /></span><span class="gt-avl"><Avatar team={r.t} size={28} /></span><span class="nm">{r.t.name}</span>{cls === "out" ? null : <span class="o">{label(r)}</span>}</span>)}</span>
    <span class="grp-more"><span class="gm-t">{more}</span><ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></span>
  </Link></li>;
  const items = [];
  if (ins.length) items.push(grp(ins, "in", "95%+", "Standings", "/standings"));
  mid.forEach((r, i) => { if (r.t.rank === cutAt + 1 && (i > 0 || ins.length)) items.push(<li key="cut" class="cut" aria-hidden="true"><span>Playoff line</span></li>); items.push(row(r)); });
  if (outs.length) items.push(grp(outs, "out", "Out", "Draft race", "/draft"));
  const after = d.lastRegular - wk + (liveOdds ? 0 : 1);
  return <Module title="Playoff race" meta={`${mid.length} in doubt · ${after} week${after === 1 ? "" : "s"} ${liveOdds ? "after this" : "left"}`} id="race">
    <div class="rc-cols" aria-hidden="true"><span class="h1">Team</span><span>Week {wk}</span><span class="r">{liveOdds ? "Swing" : "Record"}</span><span class="r">Playoffs</span><span class="h-lead" /></div>
    <ul class="hp-race rc">{items}</ul>
    <p class="note">{liveOdds ? `5,000 simulated seasons with week ${d.shown} at its projected finals; swing and the notch compare with the odds before the week.` : `5,000 simulated seasons through week ${d.completed}.`}</p>
  </Module>;
}

/** A team on a bye this round: one side, no opponent, "Bye" where the win chance would be. */
function ByeRow({ t, next }) {
  return <li><Link href={franchiseOf(t.id) ? `/team/${franchiseOf(t.id)}` : "/standings"} class="game bye" aria-label={`${t.name}, seed ${t.rank}: bye into the ${next}`}>
    <div class="side a lead"><span class="hp-seed">{t.rank}</span><Avs team={t} />
      <span class="who"><span class="g-name">{t.name}</span><span class="g-meta"><span class="rec">{rec(t.w, t.l, t.t)}</span><span class="user">@{t.username}</span></span></span>
      <span class="pts"><span class="bye-mark"><Shield filled size={18} /></span></span></div>
    <div class="mid share"><span class="lbl">Bye · into the {next}</span></div>
  </Link></li>;
}

/** The championship bracket, round by round: seeds (the standings rank), winners in gold, sides not set yet named. */
function Bracket({ d }) {
  const rounds = bracketRounds(d);
  if (!rounds.length) return null;
  const start = d.league.settings.playoff_week_start;
  const firstByes = playoffWeek(d, start)?.byes ?? [];
  const Seat = ({ s, won, lost }) => s.team ? <span class={`bk-seat${won ? " won" : ""}${lost ? " lost" : ""}`}><span class="hp-seed">{s.team.rank}</span><Avatar team={s.team} size={24} /><span class="bk-name">{s.team.name}</span></span>
    : <span class="bk-seat tbd"><span class="hp-seed" /><span class="bk-ph" aria-hidden="true" /><span class="bk-name">{rounds.length > 1 ? `${s.from} of the round before` : "To be set"}</span></span>;
  return <Module title="Bracket" meta="Seeds from the standings" id="bracket">
    <ol class="bk">{rounds.map((r) => <li key={r.round} class="bk-round">
      <h3 class="bk-h"><span class="label">{r.label}</span><span class="bk-wk">Week {r.week}</span></h3>
      <ul class="bk-games">
        {r.round === 1 ? firstByes.map((t) => <li key={`bye-${t.id}`} class="bk-game"><Link href="/standings" class="bk-link bye"><Seat s={{ team: t }} /><span class="bk-bye"><Shield filled size={14} />Bye</span></Link></li>) : null}
        {r.games.map((g) => <li key={g.m} class="bk-game"><Link href="/standings" class="bk-link">
          <Seat s={g.a} won={g.winner != null && g.winner === g.a.team?.id} lost={g.winner != null && g.winner !== g.a.team?.id} /><span class="bk-v" aria-hidden="true">v</span>
          <Seat s={g.b} won={g.winner != null && g.winner === g.b.team?.id} lost={g.winner != null && g.winner !== g.b.team?.id} />
        </Link></li>)}
      </ul></li>)}</ol>
    <p class="note">Bylaws: seeds 1 and 2 on a bye; after the quarterfinals, 1 plays the lowest seed left and 2 the highest.</p>
  </Module>;
}

/**
 * When Sleeper's bracket breaks the bylaws (the wrong six teams, or semifinals not re-seeded), a banner above the games:
 * a game on the board shouldn't be played as it stands.
 */
function BracketWarning({ d }) {
  const field = bracketAgrees(d.bracket, d.teams, d.league.settings.playoff_teams ?? 6), semis = semisAgree(d);
  const name = (id) => d.byId[id]?.name ?? id;
  const msgs = [];
  if (!field.ok) msgs.push(`Sleeper's bracket has ${field.sleeperIn.map(name).join(", ")} in place of ${field.bylawsIn.map(name).join(", ")}.`);
  if (semis && !semis.ok) msgs.push(`The bylaws' semifinals are ${semis.expected.map(([a, b]) => `${name(a)} v ${name(b)}`).join(" and ")}; Sleeper's differ.`);
  if (!msgs.length) return null;
  return <p class="hp-banner" role="note">{msgs.join(" ")} The commissioner re-seeds the bracket by hand.</p>;
}

function ShareWeek({ w }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${location.href.split("#")[0]}#/week/${w}`;
    try { if (navigator.share) await navigator.share({ url, title: `NDL week ${w}` }); else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } } catch { /* dismissed */ }
  };
  return <button type="button" class="more-link share-week" onClick={share}>{copied ? "Link copied" : "Share this week"}</button>;
}

const Skeleton = () => <ul class="games">{Array.from({ length: 6 }, (_, i) => <li key={i}><div class="game skel"><span class="skeleton wide" /><span class="skeleton mid" /></div></li>)}</ul>;

export function Scores({ params }) {
  const live = league.value;
  // After the title game Sleeper's week moves on past the playoffs; the homepage stays on the last playoff week.
  const w = params?.w ? Number(params.w) : live ? Math.min(live.shown, live.lastRegular + 3) : undefined;
  useEffect(() => { if (w) ensureWeek(w); }, [w, live?.shown]);
  useEffect(() => { if (live) ensureForecast(); }, [live?.completed]);
  const d0 = live && w ? viewOf(w) : null;
  const starterIds = d0 ? d0.matchups.flat().flatMap((s) => [...s.starters, ...s.bench].filter(real).map((x) => x.id)) : [];
  useEffect(() => { if (starterIds.length) ensurePlayers(starterIds); }, [w, starterIds.length]);
  useEffect(() => { if (live && w && (w !== live.shown || !live.inProgress)) ensureWeekProjections(w); }, [w, live?.shown, live?.inProgress]);
  const rev = useRevenge(d0, w);
  if (!live) {
    if (leagueError.value) return <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed>;
    return <div class="home"><div class="wkhead"><h1 class="wk-title">Scores</h1></div><Skeleton /><Loading label="Loading scores" /></div>;
  }
  const valid = Number.isInteger(w) && w >= 1 && w <= live.current;
  const last = live.lastRegular + 3;
  if (!valid) return <div class="home"><WeekBar w={live.shown} current={Math.min(live.current, last)} last={last} /><Empty title={`No games in week ${params?.w}.`}>Week {live.current} is the latest. <Link href="/">Go to this week</Link></Empty></div>;
  const d = d0;
  if (!d) return <div class="home"><WeekBar w={w} current={Math.min(live.current, last)} last={last} /><Skeleton /><span class="sr-only" role="status">Loading week {w}</span></div>;
  const status = weekStatus(d);
  const fcAll = w === live.shown && (status === "live" || status === "soon") ? liveForecast.value : null;
  // Playoff weeks: only the championship bracket's games (indexes into d.matchups, so sheet links still work).
  const pw = playoffWeek(d, w);
  const idx = pw ? pw.games : d.matchups.map((_, i) => i);
  const pairs = idx.map((i) => d.matchups[i]);
  const fc = fcAll ? idx.map((i) => fcAll[i] ?? null) : null;
  const playoffs = w >= (live.league.settings.playoff_week_start ?? 99) || live.completed >= live.lastRegular;
  // Every side's score this season, this week included, to rank the week's high score.
  const seasonScores = [...Object.entries(live.weeks).filter(([k]) => Number(k) !== w).flatMap(([, pairs]) => pairs.flat().map((s) => s.points)), ...d.matchups.flat().map((s) => s.points)];
  const leaderProj = fc ? (new Map(fc.filter(Boolean).flatMap((f) => f.sides.flatMap((s) => Object.values(s.rows).map((r) => [r.id, r.projection]))))) : pastProj.value[w] ?? null;
  // While the week is live, only a player whose game is over can be a dud.
  const finalIds = fc ? new Set(fc.filter(Boolean).flatMap((f) => f.sides.flatMap((s) => Object.values(s.rows).filter((r) => r.state === "final").map((r) => r.id)))) : null;
  const dudDone = finalIds ? (id) => finalIds.has(id) : undefined;
  return <div class="home">
    <TradeDeadline league={live} />
    <WeekBar w={w} current={Math.min(live.current, last)} status={status} last={last} round={pw?.label} />
    {pw ? <BracketWarning d={d} /> : null}
    {pairs.length ? <>
      <Pulse d={d} w={w} status={status} fc={fc} seasonScores={seasonScores} pairs={pairs} idx={idx} titleRound={!!pw && pw.round === pw.rounds} />
      <Module title="Matchups" meta={`${pairs.length} ${pairs.length === 1 ? "game" : "games"}${pw?.byes.length ? ` · ${pw.byes.length} on a bye` : ""}`} id="matchups">
        <ul class="games">
          {pairs.map((g, k) => <Game key={idx[k]} g={g} i={idx[k]} w={w} status={status} f={fc?.[k] ?? null} rev={rev?.get(idx[k])} />)}
          {pw?.byes.map((t) => <ByeRow key={`bye-${t.id}`} t={t} next={pw.round + 1 === pw.rounds ? "championship" : "semifinals"} />)}
        </ul>
        {status === "final" ? <ShareWeek w={w} /> : null}
      </Module>
      {status === "soon" ? null : <Leaders pairs={pairs} w={w} proj={leaderProj} />}
      {status === "soon" ? null : <Duds pairs={pairs} w={w} proj={leaderProj} done={dudDone} />}
      {status === "final" ? <BenchRegret pairs={pairs} idx={idx} w={w} slots={d.slots} /> : null}
    </> : <Empty title={`No games in week ${w}.`} />}
    {playoffs ? <Bracket d={d} /> : w === live.shown ? <Race d={live} status={status} /> : null}
    {!playoffs && w === live.shown && live.completed < live.lastRegular && forecastInputs.value?.schedule ? <Scenarios d={live} schedule={forecastInputs.value.schedule} /> : null}
    {params?.m != null ? <MatchupSheet d={d} w={w} m={Number(params.m)} status={status} /> : null}
  </div>;
}
