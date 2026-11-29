// Scores (DESIGN.md 5.1): the week bar and one scorebug per game; a game's route opens the matchup sheet over it.
import { useEffect } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { league, leagueError, ensureWeek, viewOf, refresh } from "../store.js";
import { Avatar, TugBar, StatusTag, TeamLink, rec, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed } from "../ui/states.jsx";
import { MatchupSheet } from "./matchup.jsx";
import { weekStatus, leaderOf } from "../live.js";
import "./scores.css";

function WeekBar({ w, current, status, last }) {
  const weeks = Array.from({ length: Math.max(current, last) }, (_, i) => i + 1);
  return <div class="weekbar">
    <div class="week-step">
      {w > 1 ? <Link href={`/week/${w - 1}`} class="step pressable" aria-label={`Week ${w - 1}`}><ChevronLeft size={22} strokeWidth={1.75} /></Link>
        : <span class="step off" aria-hidden="true"><ChevronLeft size={22} strokeWidth={1.75} /></span>}
      <h1 class="week-title">Week {w}</h1>
      {status ? <StatusTag status={status} /> : null}
      {w < current ? <Link href={`/week/${w + 1}`} class="step pressable" aria-label={`Week ${w + 1}`}><ChevronRight size={22} strokeWidth={1.75} /></Link>
        : <span class="step off" aria-hidden="true"><ChevronRight size={22} strokeWidth={1.75} /></span>}
    </div>
    <nav class="week-row" aria-label="Weeks">
      {weeks.map((n) => n <= current
        ? <Link key={n} href={n === current ? "/" : `/week/${n}`} class={`wk${n === w ? " on" : ""}${n === current ? " now" : ""}`} aria-current={n === w ? "page" : undefined}>{n}</Link>
        : <span key={n} class="wk future" aria-disabled="true">{n}</span>)}
    </nav>
  </div>;
}

function Side({ s, lead, final, margin }) {
  return <div class={`bug-side${lead ? " lead" : ""}`}>
    <Avatar team={s.team} size={32} />
    <span class="bug-who"><span class="bug-name">{s.team.name}</span><span class="bug-sub">{rec(s.team.w, s.team.l, s.team.t)} · @{s.team.username}</span></span>
    <span class="bug-pts board-num">{fx(s.points)}{final && lead ? <span class="bug-result">W by {fx(margin)}</span> : null}</span>
  </div>;
}

export function Scorebug({ g, w, i, status }) {
  const [a, b] = g, lead = leaderOf(g), final = status === "final";
  const margin = b ? Math.abs(a.points - b.points) : 0;
  return <Link href={`/week/${w}/game/${i}`} class="bug pressable" aria-label={`${a.team.name} ${fx(a.points)}, ${b ? `${b.team.name} ${fx(b.points)}` : "no opponent"}. Open matchup`}>
    <Side s={a} lead={lead === a} final={final} margin={margin} />
    {b ? (final ? <div class="bug-rule" aria-hidden="true" /> : <TugBar a={a.points} b={b.points} />) : null}
    {b ? <Side s={b} lead={lead === b} final={final} margin={margin} /> : <div class="bug-side solo"><span class="bug-sub">No opponent</span></div>}
  </Link>;
}

export function Scores({ params }) {
  const live = league.value;
  const w = params?.w ? Number(params.w) : live?.shown;
  useEffect(() => { if (w) ensureWeek(w); }, [w, live?.shown]);
  if (!live) {
    if (leagueError.value) return <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed>;
    return <><div class="weekbar"><div class="week-step"><h1 class="week-title">Scores</h1></div></div><div class="bugs">{Array.from({ length: 6 }, (_, i) => <div key={i} class="bug skeleton-bug" />)}</div><Loading label="Loading scores" /></>;
  }
  const valid = Number.isInteger(w) && w >= 1 && w <= live.current;
  const d = valid ? viewOf(w) : null;
  const last = live.lastRegular + 3;
  if (!valid) return <><WeekBar w={live.shown} current={live.current} last={last} /><Empty title={`No games in week ${params?.w}.`}>Week {live.current} is the latest. <Link href="/">Go to this week</Link></Empty></>;
  if (!d) return <><WeekBar w={w} current={live.current} last={last} /><div class="bugs">{Array.from({ length: 6 }, (_, i) => <div key={i} class="bug skeleton-bug" />)}</div><span class="sr-only" role="status">Loading week {w}</span></>;
  const status = weekStatus(d);
  return <>
    <WeekBar w={w} current={live.current} status={status} last={last} />
    {d.matchups.length
      ? <div class="bugs">{d.matchups.map((g, i) => <Scorebug key={i} g={g} w={w} i={i} status={status} />)}</div>
      : <Empty title={`No games in week ${w}.`} />}
    {params?.m != null ? <MatchupSheet d={d} w={w} m={Number(params.m)} status={status} /> : null}
  </>;
}
