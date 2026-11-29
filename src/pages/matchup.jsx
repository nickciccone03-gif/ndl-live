// Matchup sheet (DESIGN.md 5.2): both lineups slot by slot, then the benches; for a final week, each side's best
// possible lineup (ported solver) and the points it left on the bench.
import { useEffect, useRef, useState } from "preact/hooks";
import { X, Share2 } from "lucide-preact";
import { players, ensurePlayers, league } from "../store.js";
import { navigate, canGoBack } from "../hash.js";
import { bestLineup } from "../../lib/ported/lineup.js";
import { Avatar, TugBar, TeamLink, rec, fx } from "../ui/bits.jsx";
import { leaderOf } from "../live.js";
import "./matchup.css";

const INJURY = { Questionable: "Q", Doubtful: "D", Out: "O", "Injured Reserve": "IR", IR: "IR", Suspended: "SUS", PUP: "PUP" };
const slotLabel = (s) => s === "SUPER_FLEX" ? "SF" : s === "WRRB_FLEX" || s === "REC_FLEX" ? "FLEX" : s;
const shortName = (p) => p.pos === "DEF" ? p.name : p.name.replace(/^(\S)\S*\s+/, "$1. ");

function Headshot({ id, p }) {
  const [failed, setFailed] = useState(false);
  if (failed || !p) return <span class="shot chip" aria-hidden="true">{p?.pos || "—"}</span>;
  const src = p.pos === "DEF" ? `https://sleepercdn.com/images/team_logos/nfl/${String(id).toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`;
  return <img class="shot" src={src} alt="" width="32" height="32" loading="lazy" onError={() => setFailed(true)} />;
}

function Player({ x, right, hot }) {
  if (!x) return <td class={`pl${right ? " r" : ""}`} />;
  if (!x.id || x.id === "0") return <td class={`pl empty${right ? " r" : ""}`}>Empty</td>;
  const p = players.value?.[x.id];
  const inj = p?.status ? INJURY[p.status] ?? p.status : null;
  return <td class={`pl${right ? " r" : ""}${hot ? " hot" : ""}`}>
    <div class="pl-row">
      <Headshot id={x.id} p={p} />
      <span class="pl-who">
        <span class="pl-name">{p ? shortName(p) : <span class="skeleton name-skel" />}</span>
        <span class="pl-meta">{p ? [p.pos, p.team].filter(Boolean).join(" · ") : ""}{inj ? <b class="inj">{inj}</b> : null}</span>
      </span>
      <span class="pl-pts board-num">{fx(x.points)}</span>
    </div>
  </td>;
}

// Fixed-layout tables take their widths from columns; the slot column stays narrow and the two players share the rest.
const Cols = () => <colgroup><col /><col class="slot-col" /><col /></colgroup>;

function Rows({ slots, left, right }) {
  return slots.map((slot, i) => {
    const a = left[i], b = right[i];
    const pa = a?.points ?? 0, pb = b?.points ?? 0;
    return <tr key={i}>
      <Player x={a} hot={pa > pb} />
      <td class="slot">{slotLabel(slot)}</td>
      <Player x={b} right hot={pb > pa} />
    </tr>;
  });
}

async function share(url, setToast) {
  try {
    if (navigator.share) { await navigator.share({ url, title: "NDL Central" }); return; }
    await navigator.clipboard.writeText(url);
    setToast("Link copied");
  } catch { /* dismissed */ }
}

export function MatchupSheet({ d, w, m, status }) {
  const ref = useRef(null);
  const [view, setView] = useState("played");
  const [toast, setToast] = useState("");
  const g = d.matchups[m];
  const home = w === league.value?.shown ? "/" : `/week/${w}`;
  const close = () => (canGoBack() ? history.back() : navigate(home));

  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
    return () => { if (dlg?.open) dlg.close(); };
  }, []);
  useEffect(() => { if (!g) navigate(home, { replace: true }); }, [g]);
  useEffect(() => {
    if (g) ensurePlayers([...new Set([...d.playerIds, ...g.flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id))])]);
  }, [g]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 2000); return () => clearTimeout(t); } }, [toast]);
  if (!g) return null;

  const [a, b] = g, lead = leaderOf(g), final = status === "final";
  const best = final && players.value ? g.map((s) => bestLineup(s, d.slots, players.value)) : null;
  const shown = (s, i) => view === "best" && best ? best[i].lineup.map((x) => ({ id: x.id ?? "0", points: x.points ?? 0 })) : s.starters;
  const benchLen = Math.max(a.bench.length, b?.bench.length ?? 0);
  const sum = (list) => list.reduce((n, x) => n + (x.points ?? 0), 0);

  const team = (s, i) => <div class={`sc-team${s === lead ? " lead" : ""}`}>
    <Avatar team={s.team} size={44} />
    <TeamLink team={s.team} class="sc-name" />
    <span class="sc-pts board-num">{fx(view === "best" && best ? best[i].total : s.points)}</span>
    <span class="sc-sub">{rec(s.team.w, s.team.l, s.team.t)} · @{s.team.username}</span>
    {best ? <span class="sc-left">{best[i].left > 0.005 ? `${fx(best[i].left)} left on the bench` : "Best lineup started"}</span> : null}
  </div>;

  return <dialog ref={ref} class="sheet" aria-labelledby="sheet-h"
    onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
    <div class="sheet-in">
      <header class="sheet-top">
        <button type="button" class="icon-btn pressable" onClick={close} aria-label="Close"><X size={22} strokeWidth={1.75} /></button>
        <h2 id="sheet-h" class="label" tabIndex={-1} autofocus>Week {w}{final ? " · Final" : ""}</h2>
        <button type="button" class="icon-btn pressable" onClick={() => share(location.href, setToast)} aria-label="Share this matchup"><Share2 size={20} strokeWidth={1.75} /></button>
      </header>
      <div class="sheet-body">
        <div class="sc">
          {team(a, 0)}
          <span class="sc-vs label">vs</span>
          {b ? team(b, 1) : <div class="sc-team"><span class="sc-sub">No opponent</span></div>}
        </div>
        {b ? <div class="sc-tug"><TugBar a={view === "best" && best ? best[0].total : a.points} b={view === "best" && best ? best[1].total : b.points} /></div> : null}
        {best ? <div class="views" role="group" aria-label="Lineup">
          <button type="button" aria-pressed={view === "played"} onClick={() => setView("played")}>As played</button>
          <button type="button" aria-pressed={view === "best"} onClick={() => setView("best")}>Best lineup</button>
        </div> : null}
        <table class="lineup"><caption class="sr-only">Starters, slot by slot</caption><Cols /><tbody>
          <Rows slots={d.slots} left={shown(a, 0)} right={b ? shown(b, 1) : []} />
        </tbody></table>
        {benchLen && view === "played" ? <>
          <div class="bench-h"><span class="board-num">{fx(sum(a.bench))}</span><span class="label">Bench</span><span class="board-num">{fx(sum(b?.bench ?? []))}</span></div>
          <table class="lineup bench"><caption class="sr-only">Bench</caption><Cols /><tbody>
            <Rows slots={Array(benchLen).fill("BN")} left={a.bench} right={b?.bench ?? []} />
          </tbody></table>
        </> : null}
        {!players.value ? <p class="sheet-note" role="status">Loading player names…</p> : null}
        {best?.some((x) => x.unplaced) ? <p class="sheet-note">Some players have no position on Sleeper, so a best lineup may be short.</p> : null}
      </div>
      {toast ? <div class="toast" role="status">{toast}</div> : null}
    </div>
  </dialog>;
}
