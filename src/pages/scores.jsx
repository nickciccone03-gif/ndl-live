// Scores, the homepage (DESIGN.md 5.1 and 12, Fable's design): one stacked column at every width. Week bar on a gold
// rule, the week's pulse, six games as ruled rows, the week's leaders, then the playoff race. A game's route opens
// the matchup sheet over it.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { league, leagueError, ensureWeek, viewOf, refresh, liveForecast, players, ensurePlayers, ensureForecast, seasonOdds, baseOdds,
  forecastInputs, oddsBusy, pastProj, ensureWeekProjections, now } from "../store.js";
import { Avatar, StatusTag, TeamLink, franchiseOf, rec, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { MatchupSheet } from "./matchup.jsx";
import { weekStatus, leaderOf } from "../live.js";
import { weekPulse, weekLeaders } from "../../derive.js";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { Roll } from "../ui/motion.jsx";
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

function WeekBar({ w, current, status, last }) {
  const weeks = Array.from({ length: Math.max(current, last) }, (_, i) => i + 1);
  return <div class="wkhead">
    {w > 1 ? <Link href={`/week/${w - 1}`} class="step pressable" aria-label={`Week ${w - 1}`}><ChevronLeft size={22} strokeWidth={1.75} /></Link>
      : <span class="step off" aria-hidden="true"><ChevronLeft size={22} strokeWidth={1.75} /></span>}
    <h1 class="wk-title">Week {w}</h1>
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

function Pulse({ d, w, status, fc, seasonScores }) {
  const p = weekPulse(d.matchups, fc, seasonScores);
  if (!p) return null;
  const g = (i) => `/week/${w}/game/${i}`;
  const by = <small class="by">by</small>;
  const plate = p.rank && p.rank <= 3 ? <span class="hp-plate">{p.rank === 1 ? "Season high" : `${ordinal(p.rank)} of ${d.league.season}`}</span> : null;
  const tight = (t) => { const [hi, lo] = t.win[0] >= 0.5 ? t.win : [t.win[1], t.win[0]];
    return <Pu href={g(t.game)} label="Tightest game" value={<>{Math.round(hi * 100)}–{Math.round(lo * 100)}<small>%</small></>}><Pair a={d.matchups[t.game][0].team} b={d.matchups[t.game][1].team} /></Pu>; };
  if (status === "soon") {
    const sides = (fc ?? []).flatMap((f, i) => f.sides.map((s, k) => ({ ...s, team: d.matchups[i][k].team, game: i })));
    const hi = sides.filter((x) => projOf(x) != null).sort((a, b) => projOf(b) - projOf(a))[0];
    const kick = Math.min(...(fc ?? []).flatMap((f) => f.sides.flatMap((s) => Object.values(s.rows).map((r) => r.game?.kickoff ? Date.parse(r.game.kickoff) : Infinity))));
    const when = Number.isFinite(kick) ? new Date(kick).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(",", "") : "—";
    return <div class="pulse" style={{ "--n": 3 }}>
      <Pu label="First kickoff" value={when}><span class="nm">Your time</span></Pu>
      {p.tightest ? tight(p.tightest) : <Pu label="Tightest game" value="—" />}
      {hi ? <Pu href={g(hi.game)} label="Projected high" value={fx(projOf(hi), 1)}><One t={hi.team} /></Pu> : <Pu label="Projected high" value="—" />}
    </div>;
  }
  if (status === "final") return <div class="pulse four" style={{ "--n": 4 }}>
    <Pu href={g(p.high.game)} label="High score" value={fx(p.high.points)} lead><One t={p.high.team} />{plate}</Pu>
    <Pu href={g(p.low.game)} label="Low score" value={fx(p.low.points)}><One t={p.low.team} /></Pu>
    {p.closest ? <Pu href={g(p.closest.game)} label="Closest game" value={<>{by}{fx(p.closest.margin)}</>}><One t={p.closest.win.team} /></Pu> : null}
    {p.blowout ? <Pu href={g(p.blowout.game)} label="Biggest blowout" value={<>{by}{fx(p.blowout.margin)}</>}><One t={p.blowout.win.team} /></Pu> : null}
  </div>;
  const left = p.left.playing + p.left.toPlay;
  // Without ESPN a starter's state is unknown, so the count would read 0: show nothing rather than a wrong number.
  const known = fc && fc.every((f) => f.sides.every((x) => !x.counts.unknown));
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

function Game({ g, i, w, status, f }) {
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
  </Link></li>;
}

// ---- Week leaders ----

function Shot({ id, pos }) {
  const src = pos === "DEF" || /^[A-Z]{2,3}$/.test(id) ? `https://sleepercdn.com/images/team_logos/nfl/${id.toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`;
  return <span class="ldr-shot"><img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.remove(); }} /></span>;
}

function Leaders({ d, w, proj }) {
  const P = players.value;
  const rows = weekLeaders(d.matchups, 5);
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
  const ranked = [...d.teams].sort((a, b) => a.rank - b.rank).map((t) => ({ t, c: clinchStatus(t, ctx), now: oddsOf(liveOdds ? odds : base, t), was: oddsOf(base, t) }));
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
  const w = params?.w ? Number(params.w) : live?.shown;
  useEffect(() => { if (w) ensureWeek(w); }, [w, live?.shown]);
  useEffect(() => { if (live) ensureForecast(); }, [live?.completed]);
  const d0 = live && w ? viewOf(w) : null;
  const starterIds = d0 ? d0.matchups.flat().flatMap((s) => s.starters.filter(real).map((x) => x.id)) : [];
  useEffect(() => { if (starterIds.length) ensurePlayers(starterIds); }, [w, starterIds.length]);
  useEffect(() => { if (live && w && w !== live.shown) ensureWeekProjections(w); }, [w, live?.shown]);
  if (!live) {
    if (leagueError.value) return <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed>;
    return <div class="home"><div class="wkhead"><h1 class="wk-title">Scores</h1></div><Skeleton /><Loading label="Loading scores" /></div>;
  }
  const valid = Number.isInteger(w) && w >= 1 && w <= live.current;
  const last = live.lastRegular + 3;
  if (!valid) return <div class="home"><WeekBar w={live.shown} current={live.current} last={last} /><Empty title={`No games in week ${params?.w}.`}>Week {live.current} is the latest. <Link href="/">Go to this week</Link></Empty></div>;
  const d = d0;
  if (!d) return <div class="home"><WeekBar w={w} current={live.current} last={last} /><Skeleton /><span class="sr-only" role="status">Loading week {w}</span></div>;
  const status = weekStatus(d);
  const fc = w === live.shown && (status === "live" || status === "soon") ? liveForecast.value : null;
  // Every side's score this season, this week included, to rank the week's high score.
  const seasonScores = [...Object.entries(live.weeks).filter(([k]) => Number(k) !== w).flatMap(([, pairs]) => pairs.flat().map((s) => s.points)), ...d.matchups.flat().map((s) => s.points)];
  const leaderProj = w === live.shown ? (fc ? new Map(fc.flatMap((f) => f.sides.flatMap((s) => Object.values(s.rows).map((r) => [r.id, r.projection])))) : null) : pastProj.value[w] ?? null;
  return <div class="home">
    <WeekBar w={w} current={live.current} status={status} last={last} />
    {d.matchups.length ? <>
      <Pulse d={d} w={w} status={status} fc={fc} seasonScores={seasonScores} />
      <ul class="games">{d.matchups.map((g, i) => <Game key={i} g={g} i={i} w={w} status={status} f={fc?.[i] ?? null} />)}</ul>
      {status === "final" ? <ShareWeek w={w} /> : null}
      {status === "soon" ? null : <Leaders d={d} w={w} proj={leaderProj} />}
    </> : <Empty title={`No games in week ${w}.`} />}
    {w === live.shown ? <Race d={live} status={status} /> : null}
    {params?.m != null ? <MatchupSheet d={d} w={w} m={Number(params.m)} status={status} /> : null}
  </div>;
}
