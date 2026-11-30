// An owner's page (data/owners.json): one person's career across every franchise they ran. Career numbers are finished
// seasons; the season being played sits apart in its own chip. Modules: hero, career strip, four facts with league
// ranks, Versus (person against person), handovers, season by season, record-book entries.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { history, historyError, ensureHistory, LEAGUE, NDL_LEAGUE } from "../store.js";
import { yearsLabel, ownersIn, versus, versusChips, handoversOf, recordYear, MIN_SEASONS } from "../../owners.js";
import { RECORD_LISTS } from "../../derive.js";
import { people, ranksOf, OWNERS, OwnerLink } from "../ui/owners.jsx";
import { Avatar, Shield, rec, pct, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import "./history.css";
import "./teams.css";
import "./owner.css";

const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;
const ROUND = { final: "Lost final", semifinal: "Lost semi", quarterfinal: "Lost QF" };
const TeamLink = ({ H, fid, children }) => <Link href={`/team/${fid}`} class="team-link">{children ?? H.managers[fid]?.name ?? fid}</Link>;
const Names = ({ ids }) => <>{ids.map((p, i) => <Fragment key={p}>{i ? " & " : ""}<OwnerLink pid={p} /></Fragment>)}</>;

function useWide(q) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, [q]);
  return on;
}

/** How a season ended for this owner's team, as structure: a shield and a word, and who ended it. */
function Finish({ H, r }) {
  if (r.live) return <span class="s">In progress</span>;
  const line = (shield, cls, word, sub) => <span class="of-fin"><span class="of-top">{shield}<span class={`fv ${cls}`}>{word}</span></span>{sub ? <span class="s">{sub}</span> : null}</span>;
  if (r.champion) return line(<Shield filled size={12} />, "champion", "Champion", `#${r.seed} seed`);
  if (r.exit) return line(<Shield size={12} />, r.exit.round === "final" ? "runnerUp" : "playoffs", ROUND[r.exit.round], `#${r.seed} seed · to ${H.managers[r.exit.opp]?.name}`);
  if (r.seed) return line(<Shield size={12} />, "playoffs", "Playoffs", `#${r.seed} seed`);
  return line(null, "missed", "Missed", null);
}

/** One cell per league season: bar height is regular-season win %, with a .500 tick; a shield marks a title or a playoff trip. */
function CareerStrip({ H, p }) {
  const years = H.seasons.map((s) => s.year).sort((a, b) => a - b);
  const held = Object.fromEntries(p.seasons.map((r) => [r.year, r]));
  // Stint rules under the strip: each stint's span across the years, with the team's name then.
  const col = (y) => years.indexOf(y) + 1;
  return <div class="cstrip" style={{ "--n": years.length }}>
    <ol class="cs-cells" aria-label="Win % each season">{years.map((y) => {
      const r = held[y];
      if (!r) return <li key={y} class="cs-cell off" aria-hidden="true"><span class="cs-yr">’{String(y).slice(2)}</span></li>;
      const label = `${y}: ${rec(r.w, r.l, r.t)}${r.live ? ", in progress" : r.champion ? ", champion" : r.seed ? `, #${r.seed} seed` : ""}`;
      return <li key={y} class={`cs-cell${r.live ? " live" : ""}${r.champion ? " won" : ""}`}>
        <Link href={`/season/${y}`} aria-label={label}>
          <span class="cs-bar"><i style={{ height: `${Math.max(4, (r.pct ?? 0) * 100)}%` }} /></span>
          <span class="cs-mark">{r.champion ? <Shield filled size={12} /> : r.seed && !r.live ? <Shield size={12} /> : null}</span>
          <span class="cs-yr">’{String(y).slice(2)}</span>
        </Link></li>;
    })}</ol>
    <div class="cs-stints" aria-hidden="true">{p.stints.map((s) => <span key={`${s.fid}-${s.from}`} class="cs-stint"
      style={{ gridColumn: `${col(s.from)} / ${col(Math.min(s.to ?? years.at(-1), years.at(-1))) + 1}` }}><span>{s.name}</span></span>)}</div>
  </div>;
}

function Facts({ H, p, rk, trades }) {
  // A league rank shows when it's in the top half: a page about one person brags, it doesn't rank them last.
  const r = (x) => x && x.rank <= Math.ceil(x.of / 2) ? `${ordinal(x.rank)} of ${x.of}` : null;
  const join = (...xs) => xs.filter(Boolean).join(" · ");
  const tiles = [
    ["Record", rec(p.w, p.l, p.t), join(pct(p.pct), r(rk.pct))],
    p.playoffs ? ["Playoff games", rec(p.pw, p.pl, 0), join(`${p.playoffs} trip${p.playoffs === 1 ? "" : "s"}`, r(rk.po))] : null,
    p.finals ? ["Titles", `${p.titles}`, join(`${p.finals} final${p.finals === 1 ? "" : "s"}`, r(rk.titles))] : null,
    ["Points a game", fx(p.avgPf, 1), r(rk.ppg) ?? `${fx(p.pf, 0)} in all`],
    p.best ? ["Best season", rec(p.best.w, p.best.l, p.best.t), `${p.best.year}${p.best.champion ? " · champion" : p.best.seed ? ` · #${p.best.seed} seed` : ""}`] : null,
    ["Trades", `${trades}`, `in ${p.seasonCount} season${p.seasonCount === 1 ? "" : "s"}`],
  ].filter(Boolean).slice(0, 4);
  return <dl class="facts four hero-facts">{tiles.map(([dt, v, sub]) => <div key={dt}><dt class="label">{dt}</dt><dd class="board-num">{v}</dd><dd class="rk">{sub}</dd></div>)}</dl>;
}

function Versus({ H, pid }) {
  const [all, setAll] = useState(false);
  const rows = versus(H, OWNERS, pid);
  if (!rows.length) return null;
  const c = versusChips(rows);
  const chip = (label, x) => x ? <Link href={`/owner/${x.pid}`} class={`vs-chip pressable ${label === "Owns" ? "up" : label === "Trouble" ? "down" : ""}`}>
    <span class="label">{label}</span><span class="vs-name">{OWNERS.people[x.pid]}</span><b class="board-num">{rec(x.w, x.l, x.t)}</b></Link> : null;
  const shown = all ? rows : rows.slice(0, 8);
  return <Module title="Versus" meta="Regular season + bracket · this season included" id="versus">
    <div class="vs-chips">{chip("Owns", c.owns)}{chip("Trouble", c.trouble)}{chip("Most played", c.most)}</div>
    <table class="htable"><caption class="sr-only">Record against every owner</caption><colgroup><col /><col style="width:24%" /><col style="width:20%" /><col style="width:18%" /></colgroup>
      <thead><tr><th class="l" scope="col">Owner</th><th scope="col">Record</th><th scope="col">Playoffs</th><th scope="col">Met</th></tr></thead>
      <tbody>{shown.map((x) => <tr key={x.pid}>
        <td class="l"><span class="v"><OwnerLink pid={x.pid} /></span></td>
        <td>{two(rec(x.w, x.l, x.t), pct(x.pct))}</td>
        <td>{x.pw + x.pl ? rec(x.pw, x.pl, 0) : <span class="s">—</span>}</td>
        <td>{two(x.games, `${x.years.length} yr${x.years.length === 1 ? "" : "s"}`)}</td>
      </tr>)}</tbody></table>
    {rows.length > shown.length ? <button type="button" class="more pressable" onClick={() => setAll(true)}>Show all {rows.length}</button> : null}
    <p class="note">Chips need 8 games against the same owner. Owns: best record; Trouble: worst.</p>
  </Module>;
}

function Handovers({ H, pid }) {
  const rows = handoversOf(H, OWNERS, pid);
  if (!rows.length) return null;
  const line = (r) => r ? <>{two(rec(r.w, r.l, r.t), `${r.year}${r.live ? " · in progress" : r.champion ? " · champion" : r.seed ? ` · #${r.seed} seed` : ""}`)}</> : <span class="s">—</span>;
  return <Module title="Changes of hands" id="handovers">
    <table class="htable"><caption class="sr-only">Teams taken over and handed on</caption><colgroup><col /><col style="width:26%" /><col style="width:26%" /></colgroup>
      <thead><tr><th class="l" scope="col">Team</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
      <tbody>{rows.map((h) => <tr key={`${h.kind}-${h.fid}-${h.year}`}>
        <td class="l">{two(<TeamLink H={H} fid={h.fid} />, <>{h.kind === "took" ? "Took over from " : "Handed on to "}<Names ids={h.other} /></>)}</td>
        <td>{line(h.before)}</td><td>{line(h.after)}</td>
      </tr>)}</tbody></table>
    <p class="note">Before: the team's last season under the outgoing owner. After: its first under the new one.</p>
  </Module>;
}

// Record-book lists an owner page shows: the ones a person is glad to hold.
const PROUD = ["high", "blowout", "winStreak", "titleGame", "seasonPf", "bestSeason"];
function Records({ H, pid }) {
  const out = [];
  for (const [key, label, holder] of RECORD_LISTS) {
    if (!PROUD.includes(key)) continue;
    (H.records[key] ?? []).forEach((row, i) => { const y = recordYear(row); if (y && ownersIn(OWNERS, holder(row), y).includes(pid)) out.push({ key, label, rank: i + 1, row }); });
  }
  if (!out.length) return null;
  out.sort((a, b) => a.rank - b.rank);
  const value = (e) => e.key === "blowout" ? `by ${fx(e.row.margin)}` : e.key === "winStreak" ? `${e.row.length} games` : e.key === "bestSeason" ? rec(e.row.w, e.row.l, e.row.t)
    : e.key === "seasonPf" ? fx(e.row.pf, 1) : fx(e.row.pts);
  return <Module title="In the record book" meta={`${out.length} entr${out.length === 1 ? "y" : "ies"}`} id="records">
    <ul class="recl">{out.slice(0, 6).map((e, i) => <li key={i}><Link href={`/history/records?r=${e.key}`} class="rec-line pressable">
      <span class={`rr board-num${e.rank === 1 ? " gold" : ""}`}>#{e.rank}</span><span class="rl">{e.label}<span class="s">{recordYear(e.row)}</span></span>
      <span class="rvv board-num">{value(e)}</span></Link></li>)}</ul>
  </Module>;
}

function Seasons({ H, p }) {
  return <Module title="Season by season" id="seasons">
    <table class="htable"><caption class="sr-only">{p.name} season by season</caption><colgroup><col style="width:56px" /><col /><col style="width:18%" /><col style="width:34%" /></colgroup>
      <thead><tr><th class="l" scope="col">Year</th><th class="l" scope="col">Team</th><th scope="col">Record</th><th scope="col">Finish</th></tr></thead>
      <tbody>{p.seasons.map((r) => <tr key={`${r.year}-${r.fid}`}>
        <td class="l board-num yr"><Link href={`/season/${r.year}`} class="yr-link">{r.year}</Link></td>
        <td class="l">{two(<TeamLink H={H} fid={r.fid}>{r.nameThen ?? H.managers[r.fid]?.name}</TeamLink>, `${fx(r.pf, 1)} PF · ${ordinal(r.pfRank)}${r.shared ? " · co-owned" : ""}`)}</td>
        <td>{two(rec(r.w, r.l, r.t), pct(r.pct))}</td>
        <td><Finish H={H} r={r} /></td>
      </tr>)}</tbody></table>
    <p class="note">Regular-season record and points under the name the team played as that year. PF rank is among that season's teams.</p>
  </Module>;
}

function Hero({ H, p }) {
  const cur = p.current, years = H.seasons.map((s) => s.year), now = Math.max(...years);
  const status = !p.finishedCount ? "First season" : cur ? (p.original ? "Original owner" : `Since ${cur.from}`) : yearsLabel(p.first, p.last);
  const lastStint = p.stints.at(-1);
  const nowBy = !cur && lastStint ? ownersIn(OWNERS, lastStint.fid, now).filter((x) => x !== p.id) : [];
  return <header class="hero owner-hero">
    <div class="hero-who">
      <h1 class="title hero-name">{p.name}</h1>
      <div class="oh-line">
        <span class={`oh-status${cur ? "" : " former"}`}>{status}</span>
        {cur ? <Link href={`/team/${cur.fid}`} class="oh-team pressable"><Avatar team={H.managers[cur.fid]} size={24} /><span>{H.managers[cur.fid]?.name}</span></Link> : null}
        {cur?.with.length ? <span class="oh-with">with <Names ids={cur.with} /></span> : null}
        {!cur && nowBy.length ? <span class="oh-with">Now run by <Names ids={nowBy} /></span> : null}
      </div>
      {p.titleYears.length + p.lostFinals.length ? <ul class="oh-plates" aria-label={`${p.titles} title${p.titles === 1 ? "" : "s"}, ${p.lostFinals.length} lost final${p.lostFinals.length === 1 ? "" : "s"}`}>
        {p.titleYears.map((y) => <li key={y} class="won"><Shield filled size={16} /><span class="board-num">{y}</span></li>)}
        {p.lostFinals.map((y) => <li key={y} class="lost"><Shield size={16} /><span class="board-num">{y}</span></li>)}
      </ul> : null}
    </div>
  </header>;
}

/** The season being played, kept out of the career numbers. */
const LiveChip = ({ p }) => p.live ? <Link href="/standings" class="live-chip pressable"><span class="live-dot" aria-hidden="true" />
  <span>{p.live.year} so far: <b class="board-num">{rec(p.live.w, p.live.l, p.live.t)}</b> · {ordinal(p.live.pfRank)} in PF</span><ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></Link> : null;

export function OwnerPage({ params }) {
  useEffect(() => { ensureHistory(); }, []);
  const wide = useWide("(min-width: 900px)");
  const pid = params?.pid;
  const back = <div class="team-top"><Link href="/history/all-time" class="back pressable"><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />All-time</Link></div>;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Owner</h1><Empty title="Owners are only kept for The NDL." /></>;
  if (!OWNERS.people[pid]) return <>{back}<h1 class="title">No owner by that name.</h1><Link href="/history/all-time" class="button">Go to All-time</Link></>;
  const H = history.value;
  if (!H) return <>{back}<h1 class="title">{OWNERS.people[pid]}</h1>{historyError.value ? <Failed title="Couldn't load league history." /> : <Loading label="Loading history" />}</>;
  const p = people(H).find((x) => x.id === pid);
  if (!p) return <>{back}<h1 class="title">{OWNERS.people[pid]}</h1><Empty title="No seasons on file." /></>;
  const rk = ranksOf(H)[pid];
  const trades = H.trades.filter((t) => t.teams.some((f) => ownersIn(OWNERS, f, t.year).includes(pid))).length;
  const first = Math.min(...p.seasons.map((r) => r.year)), last = Math.max(...p.seasons.map((r) => r.year));
  const thru = p.live && H.live ? `${p.live.year} through week ${H.live.completedWeeks}` : null;
  const span = first === last ? thru ?? `${first}` : [`${first}–${last}`, thru].filter(Boolean).join(" · ");
  const main = [<Seasons key="s" H={H} p={p} />];
  const side = [<Versus key="v" H={H} pid={pid} />, <Handovers key="h" H={H} pid={pid} />, <Records key="r" H={H} pid={pid} />];
  return <>
    {back}
    <Hero H={H} p={p} />
    <CareerStrip H={H} p={p} />
    {p.games ? <>
      <p class="basis label">{span}{p.seasonCount < MIN_SEASONS ? ` · league ranks start at ${MIN_SEASONS} seasons` : ""}</p>
      <Facts H={H} p={p} rk={rk} trades={trades} />
    </> : null}
    <LiveChip p={p} />
    {wide ? <div class="team-grid"><div class="col-main">{main}</div><div class="col-side">{side}</div></div> : <div class="team-col">{side.slice(0, 1)}{main}{side.slice(1)}</div>}
  </>;
}
