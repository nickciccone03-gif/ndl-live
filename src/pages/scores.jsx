// Scores (DESIGN.md 5.1): the week bar and one scorebug per game; a game's route opens the matchup sheet over it.
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { league, leagueError, ensureWeek, viewOf, refresh, liveForecast } from "../store.js";
import { Avatar, TugBar, StatusTag, TeamLink, rec, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed } from "../ui/states.jsx";
import { MatchupSheet } from "./matchup.jsx";
import { weekStatus, leaderOf } from "../live.js";
import { weekRecap } from "../../derive.js";
import { Module } from "../ui/states.jsx";
import { Roll } from "../ui/motion.jsx";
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

function Side({ s, lead, final, margin, fc }) {
  // Starters still in a game (live) and not yet kicked off (to play).
  const left = fc ? [fc.counts.playing ? `${fc.counts.playing} live` : null, fc.counts.toPlay ? `${fc.counts.toPlay} to play` : null].filter(Boolean).join(" · ") : null;
  return <div class={`bug-side${lead ? " lead" : ""}`}>
    <Avatar team={s.team} size={32} />
    <span class="bug-who"><span class="bug-name">{s.team.name}</span><span class="bug-sub">{rec(s.team.w, s.team.l, s.team.t)} · @{s.team.username}{left ? <> · <b class="to-play">{left}</b></> : null}</span></span>
    <span class="bug-pts board-num"><Roll value={s.points} />{final && lead ? <span class="bug-result">W by {fx(margin)}</span> : null}</span>
  </div>;
}

/** Each side's win chance from the ported win-probability model, under the tug-of-war bar. */
function Odds({ win }) {
  const pc = (p) => p >= 0.995 ? ">99%" : p <= 0.005 ? "<1%" : `${Math.round(p * 100)}%`;
  return <div class="odds" aria-label={`Win chance ${pc(win[0])} to ${pc(win[1])}`}>
    <span class={win[0] >= win[1] ? "hi" : ""}>{pc(win[0])}</span><span class="odds-label">win chance</span><span class={win[1] > win[0] ? "hi" : ""}>{pc(win[1])}</span>
  </div>;
}

export function Scorebug({ g, w, i, status, fc }) {
  const [a, b] = g, lead = leaderOf(g), final = status === "final";
  const margin = b ? Math.abs(a.points - b.points) : 0;
  return <Link href={`/week/${w}/game/${i}`} class="bug pressable" aria-label={`${a.team.name} ${fx(a.points)}, ${b ? `${b.team.name} ${fx(b.points)}` : "no opponent"}. Open matchup`}>
    <Side s={a} lead={lead === a} final={final} margin={margin} fc={fc?.sides[0]} />
    {b ? (final ? <div class="bug-rule" aria-hidden="true" /> : <><TugBar a={a.points} b={b.points} />{fc?.win ? <Odds win={fc.win} /> : null}</>) : null}
    {b ? <Side s={b} lead={lead === b} final={final} margin={margin} fc={fc?.sides[1]} /> : <div class="bug-side solo"><span class="bug-sub">No opponent</span></div>}
  </Link>;
}

/** A final week's four marks, each linking to its team and its game. */
function Recap({ d, w }) {
  const [copied, setCopied] = useState(false);
  const r = weekRecap(d.matchups);
  if (!r) return null;
  const share = async () => {
    const url = `${location.href.split("#")[0]}#/week/${w}`;
    try { if (navigator.share) await navigator.share({ url, title: `NDL week ${w}` }); else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } } catch { /* dismissed */ }
  };
  const rows = [
    ["High score", r.high.team, fx(r.high.points), r.high.game],
    ["Low score", r.low.team, fx(r.low.points), r.low.game],
    ["Closest game", r.closest?.win.team, r.closest ? `by ${fx(r.closest.margin)}` : "", r.closest?.game],
    ["Biggest blowout", r.blowout?.win.team, r.blowout ? `by ${fx(r.blowout.margin)}` : "", r.blowout?.game],
  ].filter(([, t]) => t);
  return <Module title={`Week ${w} recap`} id="recap">
    <table class="recap"><caption class="sr-only">Week {w} marks</caption><tbody>{rows.map(([label, team, value, game]) => <tr key={label}>
      <th scope="row" class="label">{label}</th><td><TeamLink team={team} /></td>
      <td class="rv"><Link href={`/week/${w}/game/${game}`} class="rv-link board-num">{value}</Link></td></tr>)}</tbody></table>
    <button type="button" class="more-link share-week" onClick={share}>{copied ? "Link copied" : "Share this week"}</button>
  </Module>;
}

/** Who's in and who's out right now, as avatars either side of the cut. */
function PlayoffLine({ d }) {
  if (!d.completed) return null;
  const cut = d.league.settings.playoff_teams ?? 6, ranked = [...d.teams].sort((a, b) => a.rank - b.rank);
  return <Module title="Playoff line" meta={`Through week ${d.completed}`} id="line">
    <Link href="/standings" class="line-strip pressable" aria-label={`In: ${ranked.slice(0, cut).map((t) => t.name).join(", ")}. Out: ${ranked.slice(cut).map((t) => t.name).join(", ")}. Open standings`}>
      <span class="ls-group">{ranked.slice(0, cut).map((t) => <Avatar key={t.id} team={t} size={28} />)}</span>
      <span class="ls-cut" aria-hidden="true" />
      <span class="ls-group out">{ranked.slice(cut).map((t) => <Avatar key={t.id} team={t} size={28} />)}</span>
      <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  </Module>;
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
  const liveFc = w === live.shown ? liveForecast.value : null;
  return <>
    <WeekBar w={w} current={live.current} status={status} last={last} />
    {d.matchups.length
      ? <div class="bugs">{d.matchups.map((g, i) => <Scorebug key={i} g={g} w={w} i={i} status={status} fc={status === "live" || status === "soon" ? liveFc?.[i] : null} />)}</div>
      : <Empty title={`No games in week ${w}.`} />}
    {status === "final" && d.matchups.length ? <Recap d={d} w={w} /> : null}
    {w === live.shown ? <PlayoffLine d={live} /> : null}
    {params?.m != null ? <MatchupSheet d={d} w={w} m={Number(params.m)} status={status} /> : null}
  </>;
}
