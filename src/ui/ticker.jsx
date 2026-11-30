// The score ticker along the bottom of every page: this week's matchups scrolling past, each a link to its game.
// It reads the polled league (store.league) and the live win chances, so it updates with every poll. With reduced
// motion it stands still and scrolls by hand. Hidden when the current week has no games (the offseason).
import { Link } from "wouter-preact";
import { league, liveForecast } from "../store.js";
import { weekStatus, leaderOf } from "../live.js";
import { Avatar, fx } from "./bits.jsx";
import "./ticker.css";

const pc = (p) => p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;

function Item({ g, i, w, status, f, copy }) {
  const [a, b] = g;
  if (!b) return null;
  const lead = status === "soon" ? null : leaderOf(g);
  const side = (s, k) => <span class={`tk-side${lead === s ? " lead" : ""}`}>
    <Avatar team={s.team} size={18} /><span class="tk-name">{s.team.name}</span>
    <b class="tk-pts board-num">{status === "soon" ? "—" : fx(s.points)}</b>
    {f?.win && status === "live" ? <span class="tk-pc">{pc(f.win[k])}</span> : null}
  </span>;
  return <Link href={`/week/${w}/game/${i}`} class="tk-item" tabIndex={copy ? -1 : undefined}
    aria-label={copy ? undefined : `${a.team.name} ${fx(a.points)}, ${b.team.name} ${fx(b.points)}. Open matchup`}>
    {side(a, 0)}<span class="tk-v" aria-hidden="true">v</span>{side(b, 1)}
  </Link>;
}

export function Ticker() {
  const d = league.value;
  if (!d || !d.matchups.some((g) => g.length === 2)) return null;
  const status = weekStatus(d), w = d.shown, fc = liveForecast.value;
  const label = status === "live" ? "Live" : status === "final" ? "Final" : "Soon";
  const items = (copy) => d.matchups.map((g, i) => <Item key={i} g={g} i={i} w={w} status={status} f={fc?.[i] ?? null} copy={copy} />);
  // About 7 seconds a game, so the speed reads the same however many games there are.
  const seconds = Math.max(20, d.matchups.length * 7);
  return <aside class="ticker" aria-label={`Week ${w} scores`}>
    <Link href="/" class={`tk-label ${status}`}><span class="tk-wk">Wk {w}</span><span class="tk-st">{status === "live" ? <span class="live-dot" aria-hidden="true" /> : null}{label}</span></Link>
    <div class="tk-view">
      <div class="tk-track" style={{ "--tk-dur": `${seconds}s` }}>
        <div class="tk-run">{items(false)}</div>
        {/* Two copies, so the strip stays full on a wide screen as it loops by one run. */}
        <div class="tk-run tk-copy" aria-hidden="true">{items(true)}</div>
        <div class="tk-run tk-copy" aria-hidden="true">{items(true)}</div>
      </div>
    </div>
  </aside>;
}
