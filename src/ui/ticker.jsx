// The score ticker along the bottom of every page, built like ESPN's BottomLine: a fixed week label, one matchup at a
// time stacked on the left (both teams with their scores, an F once the week is final, live win chances while it's being
// played, projected totals until a matchup's first game kicks off), and on the right that matchup's leaders, flipped in a page at a time as
// two lines (the team, then its players). Each side shows its two leaders (live.js sideLeaders): its best projections
// before kickoff, its top scorers so far while it's live (then its best projections still to play), its top scorers once
// final. A starter whose game hasn't started shows his projection, never a 0. Phones flip one player at a time, wider
// screens a whole team or both. After the last page it moves to the next matchup. It reads the polled league
// (store.league), so scores update with every poll. A mouse over it, or keyboard focus in it, holds the flip; with
// reduced motion pages change without the slide. Hidden when the week has no games.
import { useEffect, useRef, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { league, liveForecast, players, ensurePlayers } from "../store.js";
import { weekStatus, leaderOf, projOf, sideLeaders } from "../live.js";
import { Avatar, fx } from "./bits.jsx";
import "./ticker.css";

const pc = (p) => p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;
const FLIP_MS = 3200;           // one player a page, on a phone
const PAGE_MS = 6000;           // a page with a whole team or both in it
/** "Josh Allen" → "J. Allen"; a defense keeps its team name. */
const short = (p, id) => !p || p.name === id ? id : p.pos === "DEF" ? p.name : p.name.replace(/^(\S)\S*\s+/, "$1. ");

/** Players a page holds: one on a phone, a team's two from 600px, both teams' from 900px. */
const WIDE = "(min-width: 900px)", MID = "(min-width: 600px)";
function usePerPage() {
  const get = () => typeof matchMedia === "undefined" ? 1 : matchMedia(WIDE).matches ? 4 : matchMedia(MID).matches ? 2 : 1;
  const [per, setPer] = useState(get);
  useEffect(() => {
    const qs = [WIDE, MID].map((q) => matchMedia(q)), on = () => setPer(get());
    qs.forEach((q) => q.addEventListener("change", on));
    return () => qs.forEach((q) => q.removeEventListener("change", on));
  }, []);
  return per;
}

/**
 * A page's players grouped by team, in order: each group is the team on the first line and its players on the second.
 * A projection is marked "proj" after its number; on a one-player page (phones) the mark moves up beside the team.
 */
function Page({ items, P }) {
  const one = items.length === 1;
  const groups = [];
  for (const it of items) { const last = groups.at(-1); if (last?.s === it.s) last.list.push(it); else groups.push({ s: it.s, list: [it] }); }
  return groups.map(({ s, list }) => <span key={s.team.id} class="tk-grp">
    <span class="tk-kick"><Avatar team={s.team} size={14} /><span class="tk-kn">{s.team.name}</span>{one && list[0].proj ? <span class="tk-proj">proj</span> : null}</span>
    <span class="tk-line">{list.map((x) => <span key={x.id} class="tk-stat">
      <span class="tk-pn">{short(P?.[x.id], x.id)}</span>{P?.[x.id]?.pos ? <span class="tk-pp">{P[x.id].pos}</span> : null}
      <b class={`board-num${x.proj ? " proj" : ""}`}>{x.proj ? fx(x.points, 1) : fx(x.points)}</b>{x.proj && !one ? <span class="tk-proj">proj</span> : null}
    </span>)}</span>
  </span>);
}

export function Ticker() {
  const d = league.value, P = players.value;
  const games = d ? d.matchups.map((g, i) => ({ g, i })).filter(({ g }) => g.length === 2) : [];
  const [at, setAt] = useState(0), [step, setStep] = useState(0), [hold, setHold] = useState(false);
  const per = usePerPage(), box = useRef(null);
  const ids = games.flatMap(({ g }) => g.flatMap((s) => s.starters.map((x) => x.id))).filter((id) => id && id !== "0");
  useEffect(() => { if (ids.length) ensurePlayers(ids); }, [d?.shown, ids.length]);
  const n = games.length, cur = n ? games[at % n] : null;
  const status = d ? weekStatus(d) : null, f = cur ? liveForecast.value?.[cur.i] ?? null : null;
  // The leaders wait for names: on a first visit Sleeper's player list arrives after the scores.
  const named = !!cur && cur.g.every((s) => s.starters.every((x) => !x.id || x.id === "0" || (P?.[x.id] && P[x.id].name !== x.id)));
  const items = named ? cur.g.flatMap((s, k) => sideLeaders(s, f?.sides?.[k], status).map((x) => ({ s, ...x }))) : [];
  const pages = []; for (let i = 0; i < items.length; i += per) pages.push(items.slice(i, i + per));
  // Each page holds, then the next; after the last page, the next matchup. A matchup with nothing to show yet moves on.
  useEffect(() => {
    if (!n || hold) return;
    const t = setTimeout(() => {
      if (step + 1 < pages.length) setStep(step + 1);
      else { setStep(0); setAt((a) => a + 1); }
    }, pages.length ? (per > 1 ? PAGE_MS : FLIP_MS) : 6000);
    return () => clearTimeout(t);
  }, [at, step, pages.length, per, hold, n]);
  // Hold under a mouse, or while a key has focus in it; a tap on a phone (sticky hover, kept focus) must not freeze it.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const mouse = typeof matchMedia !== "undefined" && matchMedia("(hover: hover)").matches;
    const enter = () => { if (mouse) setHold(true); }, leave = () => setHold(false);
    const focus = (e) => setHold(e.target.matches?.(":focus-visible") ?? false), blur = () => setHold(false);
    el.addEventListener("mouseenter", enter); el.addEventListener("mouseleave", leave);
    el.addEventListener("focusin", focus); el.addEventListener("focusout", blur);
    return () => { el.removeEventListener("mouseenter", enter); el.removeEventListener("mouseleave", leave); el.removeEventListener("focusin", focus); el.removeEventListener("focusout", blur); };
  }, [!!cur]);
  if (!cur) return null;
  const w = d.shown, page = pages.length ? pages[step % pages.length] : null;
  // A matchup none of whose starters has played yet reads like the week before kickoff, even on a live Sunday.
  const ahead = status === "soon" || (status === "live" && cur.g.every((s, k) => s.points === 0
    && !Object.values(f?.sides?.[k]?.rows ?? {}).some((r) => r.state === "playing" || r.state === "final")));
  const [a, b] = cur.g, lead = ahead ? null : leaderOf(cur.g);
  const tag = status === "final" ? "F" : status === "live" ? "Live" : "Soon";
  // Before kickoff every score is 0, so each side shows its projected total (as on Scores), marked "proj".
  const total = (s, k) => ahead ? projOf(f?.sides?.[k]) : s.points;
  const said = (s, k) => ahead ? `${s.team.name} projected ${total(s, k) != null ? fx(total(s, k), 1) : "unknown"}` : `${s.team.name} ${fx(s.points)}`;
  const row = (s, k) => <span class={`tk-row${lead === s ? " lead" : ""}`}>
    <Avatar team={s.team} size={18} /><span class="tk-name">{s.team.name}</span>
    {ahead
      ? <b class="tk-pts proj board-num">{total(s, k) != null ? fx(total(s, k), 1) : "—"}</b>
      : <b class="tk-pts board-num">{fx(s.points)}</b>}
    {ahead ? (total(s, k) != null ? <span class="tk-pm">proj</span> : null) : status === "live" && f?.win ? <span class="tk-pc">{pc(f.win[k])}</span> : null}
  </span>;
  return <aside class="ticker" aria-label={`Week ${w} scores`} ref={box}>
    <Link href="/" class={`tk-label ${status}`}><span class="tk-wk">Wk {w}</span><span class="tk-st">{status === "live" ? <span class="live-dot" aria-hidden="true" /> : null}{tag}</span></Link>
    <Link href={`/week/${w}/game/${cur.i}`} class="tk-game" aria-label={`${said(a, 0)}, ${said(b, 1)}${status === "final" ? ", final" : ""}. Open matchup`}>
      <span class="tk-stack">{row(a, 0)}{row(b, 1)}</span>
      {status === "final" ? <span class="tk-f">F</span> : null}
    </Link>
    <div class="tk-view" aria-hidden="true">
      {page ? <div key={`${w}-${at}-${step}-${per}`} class="tk-page"><Page items={page} P={P} /></div> : null}
    </div>
  </aside>;
}
