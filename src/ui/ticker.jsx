// The score ticker along the bottom of every page, in the style of a TV bottom line: one matchup at a time on the left
// (both teams stacked with their scores, "F" once the week is final, live win chances while it's being played), and
// that matchup's starters scrolling past on the right. When the starters have scrolled through, it moves to the next
// matchup. It reads the polled league (store.league), so scores update with every poll. Hover or focus pauses it;
// with reduced motion the stats stand still and the matchups change every ten seconds. Hidden when the week has no games.
import { useEffect, useRef, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { league, liveForecast, players, ensurePlayers } from "../store.js";
import { weekStatus, leaderOf } from "../live.js";
import { Avatar, fx } from "./bits.jsx";
import "./ticker.css";

const pc = (p) => p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;
const SPEED = 70; // pixels a second
/** "Josh Allen" → "J. Allen"; a defense keeps its team name. */
const short = (p, id) => !p || p.name === id ? id : p.pos === "DEF" ? p.name : p.name.replace(/^(\S)\S*\s+/, "$1. ");

/** One side's starters, best first, as "J. Allen QB 28.40" runs. */
function Side({ s, P }) {
  const list = [...s.starters].filter((x) => x.id && x.id !== "0").sort((a, b) => b.points - a.points);
  return <span class="tk-side-run">
    <span class="tk-team"><Avatar team={s.team} size={18} />{s.team.name}</span>
    {list.map((x) => <span key={x.id} class="tk-stat"><span class="tk-pn">{short(P?.[x.id], x.id)}</span>
      {P?.[x.id]?.pos ? <span class="tk-pp">{P[x.id].pos}</span> : null}<b class="board-num">{fx(x.points)}</b></span>)}
  </span>;
}

export function Ticker() {
  const d = league.value, P = players.value;
  const games = d ? d.matchups.map((g, i) => ({ g, i })).filter(({ g }) => g.length === 2) : [];
  const [at, setAt] = useState(0);
  const view = useRef(null), track = useRef(null);
  const [dur, setDur] = useState(20);
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ids = games.flatMap(({ g }) => g.flatMap((s) => s.starters.map((x) => x.id))).filter((id) => id && id !== "0");
  useEffect(() => { if (ids.length) ensurePlayers(ids); }, [d?.shown, ids.length]);
  const n = games.length, cur = n ? games[at % n] : null;
  // The scroll runs from just off the right edge to just off the left: its time is the distance over the speed.
  useEffect(() => {
    if (!view.current || !track.current) return;
    // The track's width already includes a lead-in as wide as the view (padding-left: 100%).
    setDur(Math.max(8, track.current.scrollWidth / SPEED));
  }, [at, n, P, d?.shown]);
  useEffect(() => { if (!reduce || n < 2) return; const t = setTimeout(() => setAt((a) => a + 1), 10_000); return () => clearTimeout(t); }, [reduce, at, n]);
  if (!cur) return null;
  const status = weekStatus(d), w = d.shown, f = liveForecast.value?.[cur.i] ?? null;
  const [a, b] = cur.g, lead = status === "soon" ? null : leaderOf(cur.g);
  // The stats wait for names: on a first visit Sleeper's player list arrives after the scores.
  const named = cur.g.every((s) => s.starters.every((x) => !x.id || x.id === "0" || (P?.[x.id] && P[x.id].name !== x.id)));
  const tag = status === "final" ? "F" : status === "live" ? "Live" : "Soon";
  const row = (s, k) => <span class={`tk-row${lead === s ? " lead" : ""}`}>
    <Avatar team={s.team} size={18} /><span class="tk-name">{s.team.name}</span>
    <b class="tk-pts board-num">{status === "soon" ? "—" : fx(s.points)}</b>
    {status === "live" && f?.win ? <span class="tk-pc">{pc(f.win[k])}</span> : null}
  </span>;
  return <aside class="ticker" aria-label={`Week ${w} scores`}>
    <Link href="/" class={`tk-label ${status}`}><span class="tk-wk">Wk {w}</span><span class="tk-st">{status === "live" ? <span class="live-dot" aria-hidden="true" /> : null}{tag}</span></Link>
    <Link href={`/week/${w}/game/${cur.i}`} class="tk-game" aria-label={`${a.team.name} ${fx(a.points)}, ${b.team.name} ${fx(b.points)}${status === "final" ? ", final" : ""}. Open matchup`}>
      <span class="tk-stack">{row(a, 0)}{row(b, 1)}</span>
      <span class={`tk-f${status === "final" ? " fin" : ""}`}>{status === "final" ? "F" : `${(at % n) + 1}/${n}`}</span>
    </Link>
    <div class="tk-view" ref={view} aria-hidden="true">
      {named ? <div key={`${at}-${w}`} ref={track} class="tk-track" style={{ "--tk-dur": `${dur}s` }} onAnimationEnd={() => setAt((x) => x + 1)}>
        <Side s={a} P={P} /><span class="tk-sep" /><Side s={b} P={P} />
      </div> : null}
    </div>
  </aside>;
}
