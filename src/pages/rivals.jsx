// Rivals (DESIGN.md 5.7–5.8): the 12×12 all-time grid, one team's opponents as a list, and a page per pairing.
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, Share2 } from "lucide-preact";
import { league, history, historyError, ensureHistory, LEAGUE, NDL_LEAGUE } from "../store.js";
import { navigate, useHashParams } from "../hash.js";
import { rivalry } from "../../derive.js";
import { Avatar, TugBar, Segments, rosterOf, FRANCHISES, rec, pct, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { TEAM_TABS } from "./teams.jsx";
import { OWNERS, OwnerLink } from "../ui/owners.jsx";
import { ownersIn, yearsLabel } from "../../owners.js";
import { Fragment } from "preact";
import "./teams.css";
import "./rivals.css";

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } } };
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;
const short = (name = "") => name.length > 12 ? `${name.split(/\s+/)[0].slice(0, 11)}…` : name;
/** Today's Sleeper team for a franchise, falling back to the name history keeps. */
const face = (H, fid) => league.value?.teams.find((t) => t.id === rosterOf(fid)) ?? H.managers[fid];

function ShareButton({ label }) {
  const [note, setNote] = useState("");
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(""), 1800); return () => clearTimeout(t); } }, [note]);
  const go = async () => {
    try { if (navigator.share) await navigator.share({ url: location.href, title: "NDL Central" }); else { await navigator.clipboard.writeText(location.href); setNote("Link copied"); } } catch { /* dismissed */ }
  };
  return <button type="button" class="icon-btn pressable" onClick={go} aria-label={label}>{note ? <span class="copied">{note}</span> : <Share2 size={20} strokeWidth={1.75} />}</button>;
}

function Gate({ children }) {
  useEffect(() => { ensureHistory(); }, []);
  if (LEAGUE !== NDL_LEAGUE) return <Empty title="Rivalries are only kept for The NDL." />;
  const H = history.value;
  if (!H) return historyError.value ? <Failed title="Couldn't load league history." /> : <Loading label="Loading rivalries" />;
  return children(H);
}

function Picker({ H, a: a0, b: b0 }) {
  const saved = (store.get("ndl-pair") ?? "").split("-");
  const ids = [...FRANCHISES].sort((x, y) => H.managers[x].name.localeCompare(H.managers[y].name));
  const [a, setA] = useState(a0 ?? (FRANCHISES.includes(saved[0]) ? saved[0] : ids[0]));
  const [b, setB] = useState(b0 ?? (FRANCHISES.includes(saved[1]) ? saved[1] : ids[1]));
  const go = () => { if (a !== b) { store.set("ndl-pair", `${a}-${b}`); navigate(`/rivals/${a}/${b}`); } };
  return <div class="picker">
    <label class="sr-only" for="pa">First team</label>
    <select id="pa" value={a} onChange={(e) => setA(e.currentTarget.value)}>{ids.map((id) => <option key={id} value={id}>{H.managers[id].name}</option>)}</select>
    <span class="label">vs</span>
    <label class="sr-only" for="pb">Second team</label>
    <select id="pb" value={b} onChange={(e) => setB(e.currentTarget.value)}>{ids.map((id) => <option key={id} value={id}>{H.managers[id].name}</option>)}</select>
    <button type="button" class="button" disabled={a === b} onClick={go}>See rivalry</button>
  </div>;
}

function Grid({ H }) {
  const ids = [...FRANCHISES].sort((x, y) => (H.managers[y].titles - H.managers[x].titles) || H.managers[x].name.localeCompare(H.managers[y].name));
  return <div class="grid-wrap" tabIndex={0} aria-label="All-time records, row team against column team">
    <table class="rgrid">
      <thead><tr><th class="corner" scope="col"><span class="sr-only">Team</span></th>{ids.map((id) => <th key={id} scope="col" title={H.managers[id].name}>
        <Avatar team={face(H, id)} size={28} /><span class="sr-only">{H.managers[id].name}</span></th>)}</tr></thead>
      <tbody>{ids.map((a) => <tr key={a}>
        <th scope="row"><Link href={`/team/${a}`} class="rowname"><Avatar team={face(H, a)} size={24} /><span>{short(H.managers[a].name)}</span></Link></th>
        {ids.map((b) => {
          if (a === b) return <td key={b} class="self" aria-hidden="true" />;
          const h = H.managers[a].h2h[b] ?? { w: 0, l: 0, t: 0 };
          const lead = h.w > h.l ? "up" : h.l > h.w ? "down" : "even";
          return <td key={b}><Link href={`/rivals/${a}/${b}`} class={`gcell ${lead}`} aria-label={`${H.managers[a].name} ${rec(h.w, h.l, h.t)} against ${H.managers[b].name}`}>{rec(h.w, h.l, h.t)}</Link></td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function OneTeam({ H, fid }) {
  const rows = FRANCHISES.filter((id) => id !== fid).map((id) => rivalry(H, fid, id)).sort((x, y) => (y.pct ?? 0) - (x.pct ?? 0) || y.games - x.games);
  return <table class="htable"><caption class="sr-only">{H.managers[fid].name} against every opponent</caption><colgroup><col style="width:40%" /><col /><col style="width:30%" /></colgroup>
    <thead><tr><th class="l" scope="col">Opponent</th><th scope="col">Record</th><th scope="col">Avg score</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.b}>
      <td class="l"><Link href={`/rivals/${fid}/${r.b}`} class="team-link"><span class="v">{H.managers[r.b].name}</span></Link><span class="s">@{H.managers[r.b].username}</span></td>
      <td>{two(<span class={r.all.w > r.all.l ? "result-w" : r.all.l > r.all.w ? "result-l" : ""}>{rec(r.all.w, r.all.l, r.all.t)}</span>, `${pct(r.pct)}${r.playoff.w + r.playoff.l ? ` · PO ${rec(r.playoff.w, r.playoff.l, 0)}` : ""}`)}</td>
      <td>{two(fx(r.avgFor, 1), `vs ${fx(r.avgAgainst, 1)}`)}</td></tr>)}</tbody></table>;
}

export function RivalsPage() {
  const [params, setParams] = useHashParams();
  const team = FRANCHISES.includes(params.get("team")) ? params.get("team") : "";
  return <>
    <h1 class="title">Rivals</h1>
    <div class="subnav"><Segments items={TEAM_TABS} label="Team views" /></div>
    <Gate>{(H) => <>
      <Module title="Pick a rivalry" id="pick"><Picker key={team || "all"} H={H} a={team || undefined} /></Module>
      <Module title={team ? `${H.managers[team].name} against everyone` : "Every pairing"} meta="All games, regular season and playoffs" id="grid">
        <div class="controls"><label class="sr-only" for="one">Show one team</label>
          <select id="one" value={team} onChange={(e) => setParams({ team: e.currentTarget.value })}><option value="">Show one team…</option>
            {[...FRANCHISES].sort((x, y) => H.managers[x].name.localeCompare(H.managers[y].name)).map((id) => <option key={id} value={id}>{H.managers[id].name}</option>)}</select></div>
        {team ? <OneTeam H={H} fid={team} /> : <Grid H={H} />}
        <p class="note">{team ? "Playoff record is the championship bracket." : "Each cell is the row team's record against the column team. Tap a cell for the rivalry."}</p>
      </Module>
    </>}</Gate>
  </>;
}

function ThisSeason({ H, a, b }) {
  const d = league.value;
  if (!d) return null;
  const ra = rosterOf(a), rb = rosterOf(b);
  const found = [];
  for (const [w, pairs] of Object.entries(d.weeks)) pairs.forEach((g, i) => { if (g.some((s) => s.team.id === ra) && g.some((s) => s.team.id === rb)) found.push({ week: Number(w), i, g, final: true }); });
  d.matchups.forEach((g, i) => { if (g.some((s) => s.team.id === ra) && g.some((s) => s.team.id === rb) && !found.some((f) => f.week === d.shown)) found.push({ week: d.shown, i, g, final: !d.inProgress }); });
  if (!found.length) return <Module title={`${d.league.season}`} id="now"><Empty title="They haven't met yet this season." /></Module>;
  return <Module title={`${d.league.season}`} id="now"><ul class="meet">{found.map((f) => {
    const sa = f.g.find((s) => s.team.id === ra), sb = f.g.find((s) => s.team.id === rb);
    return <li key={f.week}><Link href={`/week/${f.week}/game/${f.i}`} class="meet-row pressable">
      <span class="label">Week {f.week}{f.final ? "" : " · live"}</span>
      <span class="board-num">{fx(sa.points)} – {fx(sb.points)}</span></Link></li>;
  })}</ul></Module>;
}

/** The rivalry split by who ran each side when the games were played: one row per pair of owners. */
function ByOwner({ H, r, a, b }) {
  const pairs = {};
  for (const g of r.log) {
    const x = ownersIn(OWNERS, a, g.year), y = ownersIn(OWNERS, b, g.year), k = `${x.join("+")}|${y.join("+")}`;
    const p = (pairs[k] ??= { x, y, w: 0, l: 0, t: 0, years: new Set() });
    g.res === "W" ? p.w++ : g.res === "L" ? p.l++ : p.t++; p.years.add(g.year);
  }
  const rows = Object.values(pairs).map((p) => ({ ...p, years: [...p.years].sort() })).sort((m, n) => m.years[0] - n.years[0]);
  if (rows.length < 2) return null;
  const names = (ids) => ids.map((p, i) => <Fragment key={p}>{i ? " & " : ""}<OwnerLink pid={p} /></Fragment>);
  return <Module title="By owner" meta={`${rows.length} matchups of owners`} id="by-owner">
    <table class="htable"><caption class="sr-only">This rivalry by owner</caption><colgroup><col /><col style="width:22%" /><col /><col style="width:18%" /></colgroup>
      <thead><tr><th class="l" scope="col">{short(H.managers[a].name)}</th><th scope="col">Record</th><th class="l" scope="col">{short(H.managers[b].name)}</th><th scope="col">Years</th></tr></thead>
      <tbody>{rows.map((p, i) => <tr key={i}>
        <td class="l"><span class="v">{names(p.x)}</span></td>
        <td class="board-num">{rec(p.w, p.l, p.t)}</td>
        <td class="l"><span class="v">{names(p.y)}</span></td>
        <td class="board-num">{yearsLabel(p.years[0], p.years.at(-1))}</td>
      </tr>)}</tbody></table>
    <p class="note">Record from the left side's view, regular season and playoffs, including this season so far, split by who ran each team that year.</p>
  </Module>;
}

export function RivalryPage({ params }) {
  const { a, b } = params ?? {};
  useEffect(() => { if (!FRANCHISES.includes(a) || !FRANCHISES.includes(b) || a === b) navigate("/rivals", { replace: true }); }, [a, b]);
  if (!FRANCHISES.includes(a) || !FRANCHISES.includes(b) || a === b) return null;
  return <Gate>{(H) => {
    const r = rivalry(H, a, b), A = face(H, a), B = face(H, b);
    const kind = (g) => g.kind === "F" ? "Final" : g.kind === "P" ? "Playoffs" : `Week ${g.week}`;
    const big = (g, who) => g ? `${fx(g.margin)} · ${g.year} ${kind(g)}` : "—";
    const years = [...new Set(r.log.map((g) => g.year))];
    return <>
      <div class="team-top"><Link href="/rivals" class="back pressable"><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />Rivals</Link><ShareButton label="Share this rivalry" /></div>
      <header class="rv-hero">
        <Link href={`/team/${a}`} class="rv-side"><Avatar team={A} size={56} /><span class="rv-n">{H.managers[a].name}</span></Link>
        <div class="rv-score"><span class="board-num">{r.all.w}</span><span class="dash">–</span><span class="board-num">{r.all.l}</span>{r.all.t ? <span class="rv-t">{r.all.t} tied</span> : null}</div>
        <Link href={`/team/${b}`} class="rv-side"><Avatar team={B} size={56} /><span class="rv-n">{H.managers[b].name}</span></Link>
      </header>
      <h1 class="sr-only">{H.managers[a].name} vs {H.managers[b].name}</h1>
      {r.games ? <div class="rv-tug"><TugBar a={r.all.w} b={r.all.l} /></div> : null}
      {!r.games ? <Empty title="These two have never met." /> : <>
        <Module title="The numbers" meta={`${r.games} games since ${r.log.at(-1).year}`} id="facts">
          <table class="rv-facts"><colgroup><col /><col style="width:30%" /><col style="width:30%" /></colgroup>
            <thead><tr><th class="l" scope="col"><span class="sr-only">Stat</span></th><th scope="col">{short(H.managers[a].name)}</th><th scope="col">{short(H.managers[b].name)}</th></tr></thead>
            <tbody>
              <tr><th class="l" scope="row">Regular season</th><td>{rec(r.regular.w, r.regular.l, r.regular.t)}</td><td>{rec(r.regular.l, r.regular.w, r.regular.t)}</td></tr>
              <tr><th class="l" scope="row">Playoffs</th><td>{rec(r.playoff.w, r.playoff.l, r.playoff.t)}</td><td>{rec(r.playoff.l, r.playoff.w, r.playoff.t)}</td></tr>
              <tr><th class="l" scope="row">Average score</th><td>{fx(r.avgFor)}</td><td>{fx(r.avgAgainst)}</td></tr>
              <tr><th class="l" scope="row">Biggest win</th><td class="small">{big(r.biggestWin)}</td><td class="small">{big(r.biggestLoss)}</td></tr>
              <tr><th class="l" scope="row">Longest streak</th><td>{r.longestWin}</td><td>{r.longestLoss}</td></tr>
              <tr><th class="l" scope="row">Current streak</th><td colSpan={2} class="cur">{r.current.res === "T" ? "Last game tied" : `${r.current.res === "W" ? H.managers[a].name : H.managers[b].name}, ${r.current.games} straight`}</td></tr>
            </tbody>
          </table>
        </Module>
        <ByOwner H={H} r={r} a={a} b={b} />
        <ThisSeason H={H} a={a} b={b} />
        <Module title="Every game" id="log">
          {years.map((y) => <section key={y} class="log-year"><h3 class="log-y board-num">{y}</h3>
            <ul class="log">{r.log.filter((g) => g.year === y).map((g, i) => <li key={i} class={g.res}>
              <span class="label">{kind(g)}</span>
              <span class="lp mine board-num">{fx(g.pts)}</span><span class="ld">–</span><span class="lp board-num">{fx(g.oppPts)}</span>
            </li>)}</ul></section>)}
        </Module>
      </>}
    </>;
  }}</Gate>;
}
