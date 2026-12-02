// History (DESIGN.md 5.9): trophy room, all-time standings, record book, trades with the trade log, draft history.
// Everything comes from loadHistory (data/history.json plus the live Sleeper season), loaded once per session.
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useFlip } from "../ui/motion.jsx";
import { Link, useLocation } from "wouter-preact";
import { ArrowUp, ArrowDown, ChevronDown, ChevronRight } from "lucide-preact";
import { history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE } from "../store.js";
import { useHashParams } from "../hash.js";
import { Shield, rec, pct, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { people, OwnerLink, OwnersOf, OWNERS, ownerText } from "../ui/owners.jsx";
import { seasonFinal } from "../../derive.js";
import { yearsLabel, MIN_SEASONS, recordYear, ownersIn } from "../../owners.js";
import { PlayerLink } from "../ui/playerlink.jsx";
import { pickDraft, draftedId, lastDraftYear } from "../../trades.js";
import "./teams.css";
import "./owner.css";
import "./season.css";
import "./history.css";

const SUBS = [
  { href: "/history", label: "Trophy room" }, { href: "/history/all-time", label: "All-time" }, { href: "/history/records", label: "Records" },
  { href: "/history/trades", label: "Trades" }, { href: "/history/drafts", label: "Drafts" },
];

function Chips() {
  const [path] = useLocation();
  return <nav class="chips" aria-label="History sections">
    {SUBS.map((s) => <Link key={s.href} href={s.href} class="chip pressable" aria-current={path === s.href || (s.href === "/history/all-time" && path === "/history/owners") ? "page" : undefined}>{s.label}</Link>)}
  </nav>;
}

const MLink = ({ H, id, children }) => <Link href={`/team/${id}`} class="team-link">{children ?? H.managers[id]?.name ?? id}</Link>;
const asThen = (H, s, id) => {
  const then = s.franchises?.[id], now = H.managers[id]?.name ?? "";
  const norm = (x) => String(x).replace(/[’']/g, "'").trim().toLowerCase();
  return then && norm(then) !== norm(now) ? `as ${then}` : null;
};
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;

/** The trophy room: the reigning champion, then every season's plate with the final's score and seeds. */
function Trophy({ H }) {
  const finals = H.seasons.map((s) => ({ s, f: seasonFinal(H, s.year) }));
  const reign = finals.find((x) => x.f);
  // Titles go to the people who won them; the full count lives on All-time, this is the top of it.
  const champs = people(H).filter((t) => t.titles).sort((a, b) => b.titles - a.titles || a.name.localeCompare(b.name));
  const then = (s, fid) => s.franchises?.[fid]?.trim() || H.managers[fid]?.name || fid;
  const nth = (pid, year) => (people(H).find((p) => p.id === pid)?.titleYears.indexOf(year) ?? -1) + 1;
  return <>
    {reign ? (() => { const { s, f } = reign, owners = ownersIn(OWNERS, f.champion, s.year);
      return <Link href={`/season/${s.year}`} class="sp-plate tr-reign pressable">
        <div class="sp-champ">
          <span class="label sp-k"><Shield filled size={14} />Reigning champion · {s.year}</span>
          <span class="sp-name">{ownerText(f.champion, s.year)}</span>
          <span class="sp-team">{then(s, f.champion)}</span>
          <span class="sp-over">over {ownerText(f.runnerUp, s.year)} · {then(s, f.runnerUp)}</span>
        </div>
        <dl class="sp-tiles">
          <div><dt class="label">Final</dt><dd class="board-num">{fx(f.cp)}<span>–{fx(f.rp)}</span></dd></div>
          <div><dt class="label">Seeds</dt><dd class="board-num">{f.cseed ?? "—"}<span> over {f.rseed ?? "—"}</span></dd></div>
          <div><dt class="label">Title</dt><dd class="board-num">{owners.length === 1 && nth(owners[0], s.year) ? ordinal(nth(owners[0], s.year)) : "—"}</dd></div>
        </dl>
      </Link>; })() : null}
    <div class="tr-count">
      <span class="label">Most titles</span>
      <ul>{champs.slice(0, 4).map((t) => <li key={t.id}><OwnerLink pid={t.id} /><span class="shields" aria-label={`${t.titles}`}>{Array.from({ length: t.titles }, (_, i) => <Shield key={i} filled size={12} />)}</span></li>)}</ul>
      <Link href="/history/all-time" class="more-link pressable">All {champs.length} champions</Link>
    </div>
    <Module title="Seasons" meta={`${finals.filter((x) => x.f).length} titles since ${Math.min(...H.seasons.map((s) => s.year))}`} id="seasons">
      <ol class="plates tr-wall">{finals.map(({ s, f }) => <li key={s.year}>
        {!f ? <Link href={`/season/${s.year}`} class="plate blank" aria-label={`${s.year} season`}>
          <span class="plate-year">{s.year}</span><span class="plate-champ">In progress</span>
          <span class="plate-sub">{s.live && H.live ? `Through week ${H.live.completedWeeks}` : "No champion recorded"}</span></Link>
        : <Link href={`/season/${s.year}`} class="plate" aria-label={`${s.year}: ${ownerText(f.champion, s.year)}`}>
          <span class="plate-year">{s.year}</span>
          <span class="plate-champ">{ownerText(f.champion, s.year)}<span class="plate-as">{then(s, f.champion)}</span></span>
          <span class="plate-score board-num">{fx(f.cp)}<span>–{fx(f.rp)}</span><i>{f.cseed ?? "?"} over {f.rseed ?? "?"}</i></span>
          <span class="plate-sub">over {ownerText(f.runnerUp, s.year)}</span>
          <span class="plate-mark" aria-hidden="true"><Shield filled size={14} /></span>
        </Link>}
      </li>)}</ol>
      <p class="note">Each season: the champion as the team was named that year, the final's score, and the seeds that met in it.</p>
    </Module>
  </>;
}

function useWide(q) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, [q]);
  return on;
}

/** A sortable table whose sort lives in the hash query (?sort=&dir=). */
function SortTable({ cols, rows, caption, tie }) {
  const [params, setParams] = useHashParams();
  const col = cols.find((c) => c.key === params.get("sort")) ?? cols.find((c) => c.default) ?? cols[0];
  const dir = params.get("dir") === "asc" ? 1 : params.get("dir") === "desc" ? -1 : (col.dir ?? -1);
  const sorted = [...rows].sort((a, b) => { const x = col.value(a) ?? -Infinity, y = col.value(b) ?? -Infinity; return (x < y ? -1 : x > y ? 1 : 0) * dir || tie(a, b); });
  const Arrow = dir === 1 ? ArrowUp : ArrowDown;
  const body = useRef(null);
  useFlip(body, `${col.key}:${dir}`);
  return <div class="table-wrap"><table class="htable">
    <caption class="sr-only">{caption}</caption>
    <colgroup>{cols.map((c) => <col key={c.key} style={c.w ? { width: c.w } : undefined} />)}</colgroup>
    <thead><tr>{cols.map((c) => <th key={c.key} scope="col" class={c.l ? "l" : ""} aria-sort={c === col ? (dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => { const next = c === col ? -dir : (c.dir ?? -1); setParams({ ...Object.fromEntries(params), sort: c.key, dir: next === 1 ? "asc" : "desc" }); }}>
        {c.label}{c === col ? <Arrow size={12} strokeWidth={2.5} aria-hidden="true" /> : null}</button></th>)}</tr></thead>
    <tbody ref={body}>{sorted.map((r) => <tr key={r.id} data-flip={r.id}>{cols.map((c) => <td key={c.key} class={c.l ? "l" : ""}>{c.cell(r)}</td>)}</tr>)}</tbody>
  </table></div>;
}

function AllTime({ H }) {
  const wide = useWide("(min-width: 900px)");
  const first = Math.min(...H.seasons.map((s) => s.year));
  const ownersLine = (id) => (OWNERS.franchises[id] ?? []).map((s) => `${s.owners.map((p) => OWNERS.people[p]).join(" & ")} ${yearsLabel(s.from, s.to)}`).join(", ");
  const manager = { key: "name", label: "Franchise", l: true, dir: 1, value: (t) => t.name.toLowerCase(), cell: (t) => two(<MLink H={H} id={t.id} />, ownersLine(t.id)) };
  const titles = { key: "titles", label: "Titles", default: true, value: (t) => t.titles,
    cell: (t) => t.titles ? <span class="shields" aria-label={`${t.titles}`}>{Array.from({ length: t.titles }, (_, i) => <Shield key={i} filled size={12} />)}</span> : <span class="muted">0</span> };
  const cols = wide ? [
    { ...manager, w: "24%" },
    { key: "w", label: "W-L", value: (t) => t.w, cell: (t) => rec(t.w, t.l, t.t) },
    { key: "pct", label: "Pct", value: (t) => t.pct, cell: (t) => pct(t.pct) },
    { key: "pf", label: "PF", value: (t) => t.pf, cell: (t) => fx(t.pf, 0) },
    { key: "avgPf", label: "Avg PF", value: (t) => t.avgPf, cell: (t) => fx(t.avgPf, 1) },
    { key: "pa", label: "PA", value: (t) => t.pa, cell: (t) => fx(t.pa, 0) },
    { key: "avgPa", label: "Avg PA", value: (t) => t.avgPa, cell: (t) => fx(t.avgPa, 1) },
    { key: "playoffs", label: "Playoffs", value: (t) => t.playoffs, cell: (t) => t.playoffs },
    { key: "byes", label: "Byes", value: (t) => t.byes, cell: (t) => t.byes },
    { key: "pw", label: "PO W-L", value: (t) => t.pw, cell: (t) => rec(t.pw, t.pl, 0) },
    { key: "finals", label: "Finals", value: (t) => t.finals, cell: (t) => t.finals },
    { ...titles, w: "10%" },
  ] : [
    { ...manager, cell: (t) => two(<MLink H={H} id={t.id} />, `${t.seasons} seasons`), w: "28%" },
    { key: "pct", label: "Rec", value: (t) => t.pct, cell: (t) => two(rec(t.w, t.l, t.t), pct(t.pct)), w: "16%" },
    { key: "pf", label: "PF", value: (t) => t.pf, cell: (t) => two(fx(t.pf, 0), fx(t.avgPf)), w: "15%" },
    { key: "playoffs", label: "PO", value: (t) => t.playoffs, cell: (t) => two(t.playoffs, `${t.byes} bye${t.byes === 1 ? "" : "s"}`), w: "14%" },
    { key: "finals", label: "Fin", value: (t) => t.finals, cell: (t) => two(t.finals, rec(t.pw, t.pl, 0)), w: "14%" },
    // On phones a title count is a number and one shield, so four titles fit.
    { ...titles, label: "Ttl", w: "13%", cell: (t) => t.titles ? <span class="title-n"><b class="board-num">{t.titles}</b><Shield filled size={12} /></span> : <span class="muted">0</span> },
  ];
  return <Module title="All-time standings" meta={`${first}–${H.live?.year ?? ""}${H.live ? ` (thru wk ${H.live.completedWeeks})` : ""}`} id="all-time">
    <SortTable cols={cols} rows={H.list} caption="All-time standings" tie={(a, b) => b.titles - a.titles || (b.pct ?? 0) - (a.pct ?? 0)} />
    <p class="note">Record, points and averages are regular season. {wide ? "Playoffs: trips; Byes: top-two seeds; PO W-L: championship-bracket record; Finals: title games reached." : "PO: playoff trips (byes below). Fin: title games reached (playoff record below)."}</p>
  </Module>;
}

/** Every person who has run a franchise: career record, playoffs and titles across the teams they ran. */
function OwnersTable({ H }) {
  const wide = useWide("(min-width: 900px)");
  const rows = people(H);
  const yrs = (p) => yearsLabel(p.first, p.last);
  const teamsOf = (p) => [...new Set(p.stints.map((s) => s.name))].join(", ");
  const owner = { key: "name", label: "Owner", l: true, dir: 1, value: (p) => p.name.toLowerCase(),
    cell: (p) => two(<OwnerLink pid={p.id} />, wide ? `${yrs(p)} · ${teamsOf(p)}` : yrs(p)) };
  const titles = { key: "titles", label: "Titles", default: true, value: (p) => p.titles,
    cell: (p) => p.titles ? <span class="shields" aria-label={`${p.titles}`}>{Array.from({ length: p.titles }, (_, i) => <Shield key={i} filled size={12} />)}</span> : <span class="muted">0</span> };
  const cols = wide ? [
    { ...owner, w: "34%" },
    { key: "seasons", label: "Seasons", value: (p) => p.seasonCount, cell: (p) => p.seasonCount },
    { key: "w", label: "W-L", value: (p) => p.w, cell: (p) => rec(p.w, p.l, p.t) },
    { key: "pct", label: "Pct", value: (p) => p.pct, cell: (p) => pct(p.pct) },
    { key: "avgPf", label: "Avg PF", value: (p) => p.avgPf, cell: (p) => fx(p.avgPf, 1) },
    { key: "playoffs", label: "Playoffs", value: (p) => p.playoffs, cell: (p) => p.playoffs },
    { key: "pw", label: "PO W-L", value: (p) => p.pw, cell: (p) => rec(p.pw, p.pl, 0) },
    { key: "finals", label: "Finals", value: (p) => p.finals, cell: (p) => p.finals },
    { ...titles, w: "10%" },
  ] : [
    { ...owner, w: "36%" },
    { key: "pct", label: "Rec", value: (p) => p.pct, cell: (p) => two(rec(p.w, p.l, p.t), pct(p.pct)), w: "20%" },
    { key: "playoffs", label: "PO", value: (p) => p.playoffs, cell: (p) => two(p.playoffs, `${p.seasonCount} szn`), w: "14%" },
    { key: "finals", label: "Fin", value: (p) => p.finals, cell: (p) => p.finals, w: "13%" },
    { ...titles, label: "Ttl", w: "17%", cell: (p) => p.titles ? <span class="title-n"><b class="board-num">{p.titles}</b><Shield filled size={12} /></span> : <span class="muted">0</span> },
  ];
  const tie = (a, b) => b.titles - a.titles || (b.pct ?? 0) - (a.pct ?? 0);
  const current = rows.filter((p) => p.current), former = rows.filter((p) => !p.current);
  return <>
    <Module title="Current owners" meta={`${current.length} people`} id="owners">
      <SortTable cols={cols} rows={current} caption="Current owners' careers" tie={tie} />
    </Module>
    <Module title="Former owners" meta={`${former.length} people`} id="former">
      <SortTable cols={cols} rows={former} caption="Former owners' careers" tie={tie} />
      <p class="note">Each person's seasons on every franchise they ran. Record and points are regular season, this season so far included; PO W-L is the championship bracket. A co-owned season counts for each co-owner.</p>
    </Module>
  </>;
}

/** The owners as one ranked list; the lens sets the order and the gold lead value. Rates rank owners with MIN_SEASONS finished seasons. */
const OLENS = {
  titles: {
    label: "Titles", rate: false, note: "Gold: won the title. Outline: lost the final.",
    key: (p) => [-p.titles, -p.finals, -(p.pct ?? 0)], cut: (p, next) => p.titles > 0 && next && next.titles === 0, cutLabel: "No titles yet",
    cols: [["Won", "d l"], ["Lost the final", "d l"], ["Playoffs", "d"], ["Finals", ""], ["Titles", "h-lead"]],
    sub: (p) => p.titleYears.length + p.lostFinals.length ? <span class="yrs">{p.titleYears.map((y) => <span key={y} class="yr won">{y}</span>)}{p.lostFinals.map((y) => <span key={y} class="yr lost">{y}</span>)}</span> : <span>—</span>,
    cells: (p) => [
      <span key="w" class="ti-cell d l"><span class="yrs">{p.titleYears.length ? p.titleYears.map((y) => <span key={y} class="yr won">{y}</span>) : <span class="v nil">—</span>}</span></span>,
      <span key="l" class="ti-cell d l"><span class="yrs">{p.lostFinals.length ? p.lostFinals.map((y) => <span key={y} class="yr lost">{y}</span>) : <span class="v nil">—</span>}</span></span>,
      <OCell key="po" cls="d" v={p.playoffs} />, <OCell key="f" cls="aux" v={p.finals} />, <OCell key="lead" cls="ti-lead" v={p.titles} />,
    ],
  },
  record: {
    label: "Record", rate: true, note: "Regular-season win %, this season so far included. The tick marks .500.",
    key: (p) => [-(p.pct ?? 0), -p.games],
    cols: [["Record", "d"], ["Seasons", "d"], ["Pts a game", ""], ["", "d"], ["Win %", "h-lead"]],
    sub: (p) => <><b>{rec(p.w, p.l, p.t)}</b><span>{p.seasonCount} szn</span></>,
    cells: (p) => [
      <OCell key="r" cls="d" v={rec(p.w, p.l, p.t)} />, <OCell key="s" cls="d" v={p.seasonCount} />, <OCell key="ppg" cls="aux" v={fx(p.avgPf, 1)} />,
      <span key="bar" class="ti-cell d meter"><span class="bar mid"><i style={{ width: `${(p.pct ?? 0) * 100}%` }} /></span></span>,
      <OCell key="lead" cls="ti-lead" v={pct(p.pct)} />,
    ],
  },
  playoffs: {
    label: "Playoffs", rate: true, note: "Playoff trips. Games: the championship bracket, this season included. Byes: a top-two seed.",
    key: (p) => [-p.playoffs, -p.pw, p.pl],
    cols: [["Games", "d"], ["Byes", "d"], ["Finals", "d"], ["Seasons", ""], ["Trips", "h-lead"]],
    sub: (p) => <><b>{rec(p.pw, p.pl, 0)}</b><span>in games</span></>,
    cells: (p) => [
      <OCell key="g" cls="d" v={rec(p.pw, p.pl, 0)} />, <OCell key="b" cls="d" v={p.byes} />, <OCell key="f" cls="d" v={p.finals} />,
      <OCell key="s" cls="aux" v={p.seasonCount} />, <OCell key="lead" cls="ti-lead" v={p.playoffs} />,
    ],
  },
};
const OCell = ({ cls = "", v }) => <span class={`ti-cell ${cls}`}><span class={`v${v === 0 || v == null ? " nil" : ""}`}>{v ?? "—"}</span></span>;

function OwnerRows({ L, rows, unranked = false }) {
  return rows.map((p, i) => <Fragment key={p.id}>
    <li><Link href={`/owner/${p.id}`} class="ti-row pressable">
      <span class="ti-pos board-num">{unranked ? "–" : i + 1}</span>
      <span class="ti-who"><span class="ti-name">{p.name}</span>
        <span class="ti-sub user">{yearsLabel(p.first, p.last)} · {[...new Set(p.stints.map((s) => s.name))].join(", ")}</span>
        <span class="ti-sub by-lens">{L.sub(p)}</span></span>
      {L.cells(p)}
    </Link></li>
    {L.cut?.(p, rows[i + 1]) ? <li class="ti-cut" aria-hidden="true"><span>{L.cutLabel}</span></li> : null}
  </Fragment>);
}

/** Who held each franchise when: one lane per franchise, one segment per owner, across every season. */
function Tenure({ H }) {
  const years = H.seasons.map((s) => s.year).sort((a, b) => a - b), col = (y) => years.indexOf(y) + 2;
  const fids = Object.keys(OWNERS.franchises).sort((a, b) => (H.managers[a]?.name ?? a).localeCompare(H.managers[b]?.name ?? b));
  return <div class="tenure-wrap"><div class="tenure" style={{ "--n": years.length }}>
    <span class="tn-h" style={{ gridRow: 1, gridColumn: 1 }} />{years.map((y) => <span key={y} class="tn-y board-num" style={{ gridRow: 1, gridColumn: col(y) }}>{"’"}{String(y).slice(2)}</span>)}
    {fids.map((fid, r) => <Fragment key={fid}>
      <Link href={`/team/${fid}`} class="tn-team" style={{ gridRow: r + 2, gridColumn: 1 }}>{H.managers[fid]?.name}</Link>
      {OWNERS.franchises[fid].map((s) => <Link key={s.from} href={`/owner/${s.owners[0]}`} class={`tn-seg pressable${s.to == null ? " now" : ""}`}
        style={{ gridRow: r + 2, gridColumn: `${col(s.from)} / ${col(Math.min(s.to ?? years.at(-1), years.at(-1))) + 1}` }}
        aria-label={`${s.owners.map((x) => OWNERS.people[x]).join(" & ")}, ${yearsLabel(s.from, s.to)}`}>
        <span>{s.owners.map((x) => OWNERS.people[x]).join(" & ")}</span></Link>)}
    </Fragment>)}
  </div></div>;
}

/** Every person who has run a franchise: ranked by a lens, current and former owners apart, plus the tenure timeline and the full table. */
function Owners({ H }) {
  const [params, setParams] = useHashParams();
  const lens = ["titles", "record", "playoffs", "tenure", "table"].includes(params.get("view")) ? params.get("view") : "titles";
  const all = people(H);
  const years = H.seasons.map((s) => s.year);
  const basis = `${Math.min(...years)}–${Math.max(...years)}${H.live && H.seasons.some((s) => s.live) ? `, ${H.live.year} through week ${H.live.completedWeeks}` : ""}`;
  const tabs = [["titles", "Titles"], ["record", "Record"], ["playoffs", "Playoffs"], ["tenure", "Tenure"], ["table", "Table"]];
  const byFranchise = params.get("by") === "franchise";
  const L = OLENS[lens];
  let body;
  if (lens === "tenure") body = <><Tenure H={H} /><p class="note">Each franchise's owners, season by season. Gold: the owner today.</p></>;
  else if (lens === "table") body = <>
    <div class="chips inline" role="group" aria-label="Table of">
      <button type="button" class="chip pressable" aria-pressed={!byFranchise} onClick={() => setParams({ view: "table" })}>Owners</button>
      <button type="button" class="chip pressable" aria-pressed={byFranchise} onClick={() => setParams({ view: "table", by: "franchise" })}>Franchises</button>
    </div>
    {byFranchise ? <AllTime H={H} /> : <OwnersTable H={H} />}</>;
  else {
    const order = (rows) => [...rows].sort((a, b) => { const x = L.key(a), y = L.key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
    const isRanked = (p) => L.rate ? p.seasonCount >= MIN_SEASONS : p.seasonCount > 0;
    const later = (rows) => rows.sort((a, b) => b.seasonCount - a.seasonCount || a.name.localeCompare(b.name));
    // Current and former owners as two sections, each ranked on its own. Everyone is listed: an owner who can't be
    // ranked yet (a first season still being played, or too few seasons for a rate) sits below a line, unnumbered.
    const section = (title, rows, id) => {
      if (!rows.length) return null;
      const top = order(rows.filter(isRanked)), rest = later(rows.filter((p) => !isRanked(p)));
      const why = L.rate ? `Fewer than ${MIN_SEASONS} seasons` : "First season in progress";
      return <Module title={title} meta={`${rows.length} ${rows.length === 1 ? "person" : "people"}`} id={id}>
        <ul class="ti" data-sort={`o-${lens}`}>
          <li class="ti-cols" aria-hidden="true"><span class="h-team">Owner</span>{L.cols.map(([h, c], i) => <span key={i} class={c}>{h}{c === "h-lead" ? " ↓" : ""}</span>)}</li>
          <OwnerRows L={L} rows={top} />
          {rest.length ? <><li class="ti-cut" aria-hidden="true"><span>{why}</span></li><OwnerRows L={L} rows={rest} unranked /></> : null}
        </ul></Module>;
    };
    body = <>{section("Current owners", all.filter((p) => p.current), "current")}{section("Former owners", all.filter((p) => !p.current), "former")}
    <p class="note">{L.note}{L.rate ? ` Ranked with ${MIN_SEASONS} or more seasons.` : ""}</p></>;
  }
  return <>
    <div class="lens" role="group" aria-label="Owners view">
      {tabs.map(([k, l]) => <button key={k} type="button" class="lens-tab pressable" aria-pressed={k === lens} onClick={() => setParams(k === "titles" ? {} : { view: k })}>{l}</button>)}
      <span class="lens-meta">{lens === "tenure" ? `${all.length} people, ${Object.keys(OWNERS.franchises).length} franchises` : basis}</span>
    </div>
    {body}
  </>;
}

const RECORDS = [
  ["high", "High score", "game"], ["low", "Low score", "game"], ["blowout", "Blowouts", "margin"], ["close", "Closest", "margin"],
  ["winStreak", "Win streak", "streak"], ["lossStreak", "Losing streak", "streak"], ["titleGame", "Title game", "game"],
  ["seasonPf", "Most PF", "season"], ["seasonLowPf", "Fewest PF", "season"], ["bestSeason", "Best season", "record"], ["worstSeason", "Worst season", "record"],
  ["lastPlace", "Last place", "count"],
];


function RecordList({ H, k }) {
  const [, label, kind] = RECORDS.find(([x]) => x === k);
  const rows = H.records[k];
  const when = (g) => `${g.year} · ${g.kind === "F" ? "Final" : g.kind === "P" ? "Playoffs" : `Wk ${g.week}`}`;
  const at = (p) => `${p.year} wk ${p.week}`;
  const then = (who, y) => (y && H.seasons.find((x) => x.year === y)?.franchises?.[who]?.trim()) || H.managers[who]?.name || who;
  // [franchise, what happened, value, unit, year]; the owner is whoever ran the team that year (each year, for last places).
  const base = (r) => {
    if (kind === "game") return [r.who, `${when(r)} vs ${then(r.opp, r.year)}`, fx(r.pts), `to ${fx(r.oppPts)}`, r.year];
    if (kind === "margin") return [r.win, `${when(r)} over ${then(r.lose, r.year)}`, fx(r.margin), `${fx(r.wp, 1)}–${fx(r.lp, 1)}`, r.year];
    if (kind === "season") return [r.who, `${r.year} · ${rec(r.w, r.l, r.t)}`, fx(r.pf), `${fx(r.pf / r.games, 1)} a game`, r.year];
    if (kind === "record") return [r.who, `${r.year} · ${fx(r.pf, 1)} PF`, rec(r.w, r.l, r.t), pct(r.pct), r.year];
    if (kind === "streak") return [r.who, `${at(r.from)} – ${at(r.to)}`, `${r.length}`, r.length === 1 ? "game" : "games", r.from.year];
    return [r.who, r.years.join(", "), `${r.count}`, r.count === 1 ? "season" : "seasons", null];
  };
  const owner = (r, who) => kind === "count" ? [...new Set(r.years.map((y) => ownerText(who, y)))].join(", ") : ownerText(who, recordYear(r));
  const href = (who, year) => year ? `/season/${year}` : `/team/${who}`;
  const note = kind === "season" || kind === "record" ? "Finished regular seasons."
    : kind === "streak" ? "Regular-season games in a row, across seasons."
    : kind === "count" ? "Finished seasons: the playoff seeds first, the rest by win % then points."
    : k === "titleGame" ? "Title games, both sides."
    : k === "low" ? `Regular season and championship bracket games.${H.records.emptyZeros ? ` ${H.records.emptyZeros} empty-lineup zeros are left out.` : ""}`
    : "Regular season and championship bracket games.";
  const [first, ...rest] = rows ?? [];
  return <div class="rec-list">
    {!first ? <Empty title="No record yet." /> : <>
      {(() => { const [who, sub, value, unit, year] = base(first); return <Link href={href(who, year)} class="rec-top rec-plate pressable">
        <span class="rec-label label">{label} · #1</span>
        <span class="rec-value board-num">{value}</span><span class="rec-unit">{unit}</span>
        <span class="rec-who">{owner(first, who) || then(who, year)}</span>
        <span class="rec-sub"><i>{then(who, year)}</i> · {sub}</span></Link>; })()}
      <ul class="ti" data-sort="rec">{rest.map((r, i) => { const [who, sub, value, unit, year] = base(r); return <li key={i}>
        <Link href={href(who, year)} class="ti-row pressable">
          <span class="ti-pos board-num">{i + 2}</span>
          <span class="ti-who"><span class="ti-name">{owner(r, who) || then(who, year)}</span><span class="ti-sub rec-rsub">{then(who, year)} · {sub}</span></span>
          <span class="ti-cell ti-lead"><span class="v">{value}</span><span class="s">{unit}</span></span>
        </Link></li>; })}</ul>
    </>}
    <p class="note">{note}</p>
  </div>;
}

function Records({ H }) {
  const [params, setParams] = useHashParams();
  const key = RECORDS.some(([k]) => k === params.get("r")) ? params.get("r") : "high";
  // The chosen record can sit off-screen in the chip row (a shared link, or after a reload): bring it into view.
  useEffect(() => {
    const chip = document.querySelector(`.rec-pick [aria-pressed="true"]`), bar = chip?.parentElement;
    if (chip && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = chip.offsetLeft - bar.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
  }, [key]);
  return <Module title="Record book" id="records">
    <div class="rec-layout">
      <div class="rec-pickwrap"><div class="chips inline rec-pick" role="group" aria-label="Record">
        {RECORDS.map(([k, l]) => <button key={k} type="button" class="chip pressable" aria-pressed={k === key} onClick={() => setParams({ r: k })}>{l}</button>)}
      </div></div>
      <div class="rec-one"><RecordList H={H} k={key} /></div>
    </div>
  </Module>;
}

export function assetLabel(H, x, giver) {
  if (x.pick) {
    const p = x.pick, base = p.slot ? `${p.year} ${p.round}.${String(p.slot).padStart(2, "0")}` : `${p.year} R${p.round}`;
    return p.from && p.from !== giver ? `${base} (from ${H.managers[p.from]?.name ?? p.from})` : base;
  }
  if (x.faab != null) return `$${x.faab} FAAB`;
  const p = x.player ? H.players[x.player] : players.value?.[x.sleeper];
  return p ? `${p.name}${p.pos ? ` (${p.pos})` : ""}` : x.sleeper ? "Loading…" : `Player ${x.player}`;
}

/** Trade counts by owner (who ran the team that year) or by franchise: totals, picks and players each way, and partners. */
function tradeTallies(H, byOwner) {
  const keys = (fid, year) => byOwner ? ownersIn(OWNERS, fid, year) : [fid];
  const by = {}, pairs = {};
  const row = (k) => (by[k] ??= { id: k, trades: 0, picksOut: 0, picksIn: 0, playersOut: 0, playersIn: 0, years: new Set(), partners: {} });
  for (const t of H.trades) {
    const [a, b] = t.teams.map((fid) => keys(fid, t.year));
    t.gave.forEach((assets, i) => {
      for (const k of (i ? b : a)) for (const x of assets) { if (x.pick) row(k).picksOut++; else if (x.player || x.sleeper) row(k).playersOut++; }
      for (const k of (i ? a : b)) for (const x of assets) { if (x.pick) row(k).picksIn++; else if (x.player || x.sleeper) row(k).playersIn++; }
    });
    for (const x of a) for (const y of b) {
      for (const [m, n] of [[x, y], [y, x]]) { const r = row(m); r.trades++; r.years.add(t.year); r.partners[n] = (r.partners[n] ?? 0) + 1; }
      const key = [x, y].sort().join("|"), pr = (pairs[key] ??= { ids: [x, y].sort(), count: 0, years: new Set() });
      pr.count++; pr.years.add(t.year);
    }
  }
  const list = Object.values(by).map((r) => ({ ...r, perYear: r.trades / Math.max(1, r.years.size),
    top: Object.entries(r.partners).sort((p, q) => q[1] - p[1])[0] ?? null })).sort((p, q) => q.trades - p.trades);
  return { list, pairs: Object.values(pairs).sort((p, q) => q.count - p.count) };
}

/** A pick's short tag ("2020 R2", or "2020 2.05" once its slot is known). */
const pickTag = (p, d = null) => d ? `${d.year} ${d.round}.${String(d.pick).padStart(2, "0")}` : p.slot ? `${p.year} ${p.round}.${String(p.slot).padStart(2, "0")}` : `${p.year} R${p.round}`;

/**
 * What one side of a trade got: one line per piece under the team that got it. A pick reads as the pick and the
 * player taken with it ("2021 1.02 → Ja'Marr Chase WR"). A pick that team traded on before the draft (Fable's
 * design) takes two lines: the pick with a PICK TRADED badge, then "Frank Booth drafted Javonte Williams RB". No points and no winner: with picks and players moving this often,
 * points can't fairly judge a trade (owner's decision). Five pieces show; the rest fold under "N more". `taker` is the
 * team that got these pieces; `isHim` marks the page's own player (player pages).
 */
export function Assets({ H, list, giver, taker, isHim = null }) {
  if (!list.length) return <span class="s">Nothing</span>;
  // Whose pick it was originally, for a pick not drafted yet, when that isn't the team that traded it.
  const via = (p) => p.from && p.from !== giver ? `${H.managers[p.from]?.name?.trim() ?? p.from}'s` : null;
  const row = (x, i) => {
    const him = isHim?.(x);
    let body, pos = null;
    if (x.faab != null) body = <span class="a-plain">${x.faab} FAAB</span>;
    else if (x.pick) {
      const d = pickDraft(H, x.pick), pid = d ? draftedId(d) : null, tag = <span class="a-tag">{pickTag(x.pick, d)}</span>;
      // The team that got the pick traded it on before the draft: the pick gets its own line with the badge, and the
      // selection reads as its own statement under it ("Frank Booth drafted Javonte Williams RB").
      if (d && taker && d.franchise !== taker) {
        const pl = pid ? H.players[pid] ?? (typeof d.player === "object" ? d.player : null) : null;
        const team = H.seasons.find((y) => y.year === d.year)?.franchises?.[d.franchise]?.trim() || H.managers[d.franchise]?.name?.trim() || d.franchise;
        return <div key={i} class="arow moved">
          <span class="a-pick">{tag}<span class="a-badge">Pick traded</span></span>
          {pid ? <span class="a-by"><span class="a-team">{team}</span> <span class="a-verb">drafted</span>{" "}<PlayerLink mfl={pid}>{pl?.name ?? `Player ${pid}`}</PlayerLink>{pl?.pos ? <span class="a-pos">{pl.pos}</span> : null}</span> : null}
        </div>;
      }
      if (pid) {
        const pl = H.players[pid] ?? (typeof d.player === "object" ? d.player : null);
        body = <>{tag}<span class="a-arrow" aria-label="became">{"→"}</span><PlayerLink mfl={pid}>{pl?.name ?? `Player ${pid}`}</PlayerLink></>; pos = pl?.pos || null;
      } else if (d) body = <>{tag}<span class="a-arrow" aria-hidden="true">{"→"}</span><span class="a-nil">not used</span></>;
      else { const o = via(x.pick); body = <>{o ? <span class="a-from">{o}</span> : null}{tag}{x.pick.year > lastDraftYear(H) ? <span class="a-nil"> not drafted yet</span> : null}</>; }
    } else {
      const p = x.player ? H.players[x.player] : players.value?.[x.sleeper];
      const label = p?.name ?? (x.sleeper ? "Loading…" : `Player ${x.player}`);
      body = him ? <span class="a-him">{label}</span> : <PlayerLink mfl={x.player ?? null} sid={x.sleeper ?? null}>{label}</PlayerLink>;
      pos = p?.pos || null;
    }
    return <div key={i} class={`arow${him ? " him" : ""}`}>
      <span class="a-name">{body}{pos ? <span class="a-pos">{pos}</span> : null}</span>
    </div>;
  };
  const shown = list.slice(0, 5), rest = list.slice(5);
  return <div class="alist">
    {shown.map(row)}
    {rest.length ? <details class="a-more"><summary>{rest.length} more</summary>{rest.map((x, i) => row(x, i + 5))}</details> : null}
  </div>;
}

function Trades({ H }) {
  const [params, setParams] = useHashParams();
  const who = params.get("m") ?? "", year = params.get("y") ?? "", lens = params.get("lens") === "pairs" ? "pairs" : "most", byFranchise = params.get("by") === "franchise";
  const [more, setMore] = useState(25);
  const sleeperIds = H.trades.flatMap((t) => t.gave.flat().filter((x) => x.sleeper).map((x) => x.sleeper));
  useEffect(() => { if (sleeperIds.length) ensurePlayers([...new Set(sleeperIds)]); }, [H]);
  useEffect(() => setMore(25), [who, year]);
  const T = tradeTallies(H, !byFranchise);
  const label = (k) => byFranchise ? H.managers[k]?.name ?? k : OWNERS.people[k] ?? k;
  const href = (k) => byFranchise ? `/team/${k}` : `/owner/${k}`;
  const first = Math.min(...H.trades.map((t) => t.year)), last = Math.max(...H.seasons.map((s) => s.year));
  const perYear = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((y) => ({ y, n: H.trades.filter((t) => t.year === y).length }));
  const peak = Math.max(1, ...perYear.map((x) => x.n));
  const log = H.trades.filter((t) => (!who || t.teams.includes(who)) && (!year || t.year === Number(year))).slice().reverse();
  const shown = log.slice(0, more);
  const set = (next) => setParams({ ...Object.fromEntries(params), ...next });
  const then = (fid, y) => H.seasons.find((s) => s.year === y)?.franchises?.[fid]?.trim() || H.managers[fid]?.name || fid;
  return <>
    <Module title="Trade log" meta={`${log.length} trade${log.length === 1 ? "" : "s"}`} id="log">
      <ol class="tr-years" aria-label="Trades each year">{perYear.map(({ y, n }) => <li key={y}>
        <button type="button" class="tr-ybar pressable" aria-pressed={year === String(y)} onClick={() => set({ y: year === String(y) ? "" : String(y) })} aria-label={`${y}: ${n} trades`}>
          <span class="tr-bar"><i style={{ height: `${(n / peak) * 100}%` }} /></span><b class="board-num">{n}</b><span class="tr-y">{"\u2019"}{String(y).slice(2)}</span></button></li>)}</ol>
      <div class="controls">
        <label class="sr-only" for="log-m">Franchise</label>
        <select id="log-m" value={who} onChange={(e) => set({ m: e.currentTarget.value })}><option value="">All teams</option>
          {[...H.list].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <label class="sr-only" for="log-y">Year</label>
        <select id="log-y" value={year} onChange={(e) => set({ y: e.currentTarget.value })}><option value="">All years</option>
          {perYear.filter((x) => x.n).map(({ y }) => <option key={y} value={y}>{y}</option>).reverse()}</select>
      </div>
      {!log.length ? <Empty title="No trades match." /> : <ol class="tlog">{shown.map((t, i) => <Fragment key={`${t.ts}-${i}`}>
        {i === 0 || shown[i - 1].year !== t.year ? <li class="tlog-year board-num" aria-hidden="true">{t.year}</li> : null}
        <li>
          <span class="tdate label">{new Date(t.ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</span>
          <div class="tsides">{t.teams.map((id, k) => <div key={id} class="tside">
            <span class="tteam"><MLink H={H} id={id}>{then(id, t.year)}</MLink> <span class="s">{ownerText(id, t.year)} · got</span></span>
            <Assets H={H} list={t.gave[1 - k]} giver={t.teams[1 - k]} taker={id} />
          </div>)}</div>
        </li></Fragment>)}</ol>}
      {log.length > shown.length ? <button type="button" class="more pressable" onClick={() => setMore(more + 25)}>Show 25 more of {log.length - shown.length}</button> : null}
    </Module>
    <Module title="Trades" meta={`${H.trades.length} since ${first}`} id="trades">
      <div class="lens" role="group" aria-label="Trade lens">
        <button type="button" class="lens-tab pressable" aria-pressed={lens === "most"} onClick={() => set({ lens: "" })}>Most trades</button>
        <button type="button" class="lens-tab pressable" aria-pressed={lens === "pairs"} onClick={() => set({ lens: "pairs" })}>Partners</button>
        <span class="lens-meta">{byFranchise ? "By franchise" : "By owner that year"}</span>
      </div>
      <div class="chips inline tr-by" role="group" aria-label="Count by">
        <button type="button" class="chip pressable" aria-pressed={!byFranchise} onClick={() => set({ by: "" })}>Owners</button>
        <button type="button" class="chip pressable" aria-pressed={byFranchise} onClick={() => set({ by: "franchise" })}>Franchises</button>
      </div>
      {lens === "most" ? <ul class="ti" data-sort="trades">
        <li class="ti-cols" aria-hidden="true"><span class="h-team">{byFranchise ? "Franchise" : "Owner"}</span><span class="d">Picks out · in</span><span class="d">Players out · in</span><span>A year</span><span class="h-lead">Trades</span></li>
        {T.list.map((r, i) => <li key={r.id}><Link href={href(r.id)} class="ti-row pressable">
          <span class="ti-pos board-num">{i + 1}</span>
          <span class="ti-who"><span class="ti-name">{label(r.id)}</span><span class="ti-sub">{r.top ? `Most with ${label(r.top[0])} (${r.top[1]})` : ""}</span></span>
          <span class="ti-cell d"><span class="v">{r.picksOut} · {r.picksIn}</span></span>
          <span class="ti-cell d"><span class="v">{r.playersOut} · {r.playersIn}</span></span>
          <span class="ti-cell aux"><span class="v">{fx(r.perYear, 1)}</span></span>
          <span class="ti-cell ti-lead"><span class="v">{r.trades}</span></span>
        </Link></li>)}
      </ul> : <ul class="ti" data-sort="pairs">
        <li class="ti-cols" aria-hidden="true"><span class="h-team">Partners</span><span>Years</span><span class="h-lead">Trades</span></li>
        {T.pairs.slice(0, 15).map((r, i) => { const ys = [...r.years].sort(); return <li key={r.ids.join()}>
          <div class="ti-row">
            <span class="ti-pos board-num">{i + 1}</span>
            <span class="ti-who"><span class="ti-name"><Link href={href(r.ids[0])} class="team-link">{label(r.ids[0])}</Link> × <Link href={href(r.ids[1])} class="team-link">{label(r.ids[1])}</Link></span></span>
            <span class="ti-cell aux"><span class="v">{ys.length}</span><span class="s">{yearsLabel(ys[0], ys.at(-1))}</span></span>
            <span class="ti-cell ti-lead"><span class="v">{r.count}</span></span>
          </div></li>; })}
      </ul>}
      <p class="note">{byFranchise ? "Counted by franchise across every owner it has had." : "Counted for whoever ran each team when the trade was made; a co-owner counts each trade."} Picks and players: each one sent or received.</p>
    </Module>
  </>;
}

const pickNo = (d) => `${d.round}.${String(d.pick).padStart(2, "0")}`;
const draftThen = (H, d) => H.seasons.find((s) => s.year === d.year)?.franchises?.[d.franchise]?.trim() || H.managers[d.franchise]?.name || d.franchise;

/** A season's draft as a board: one row per round, one column per pick (desktop). */
function Board({ H, rows }) {
  const rounds = [...new Set(rows.map((d) => d.round))].sort((x, y) => x - y), picks = Math.max(...rows.map((d) => d.pick));
  return <div class="board-wrap"><div class="board" style={{ gridTemplateColumns: `48px repeat(${picks}, minmax(84px, 1fr))` }} role="table" aria-label="Draft board">
    <div class="bh" role="columnheader" />{Array.from({ length: picks }, (_, i) => <div key={i} class="bh label" role="columnheader">{i + 1}</div>)}
    {rounds.map((rd) => [<div key={`r${rd}`} class="br label" role="rowheader">R{rd}</div>,
      ...Array.from({ length: picks }, (_, i) => { const d = rows.find((x) => x.round === rd && x.pick === i + 1);
        return <div key={`${rd}-${i}`} class={`bc${rd === 1 ? " r1" : ""}`} role="cell">{d ? <>
          <span class="bc-p"><PlayerLink mfl={d.player.id}>{d.player.name}</PlayerLink></span><span class="bc-s">{[d.player.pos, d.player.team].filter(Boolean).join(" · ")}</span>
          <MLink H={H} id={d.franchise}>{draftThen(H, d)}</MLink></> : null}</div>; })])}
  </div></div>;
}

/** Picks as ranked rows: pick number, the player (his page), and the team as it was named with its owner then. */
const PickRows = ({ H, rows, withYear }) => <ul class="ti" data-sort="drafted">{rows.map((d) => <li key={`${d.year}-${d.round}-${d.pick}`}>
  <div class="ti-row">
    <span class={`ti-pos board-num pk${d.round === 1 ? " gold" : ""}`}>{withYear ? <i>{d.year}</i> : null}{pickNo(d)}</span>
    <span class="ti-who"><span class="ti-name">{d.player.id === "0000" ? <span class="s">Pick not used</span> : <PlayerLink mfl={d.player.id}>{d.player.name}</PlayerLink>}</span>
      <span class="ti-sub">{[d.player.pos, d.player.team].filter(Boolean).join(" · ")}</span></span>
    <span class="ti-cell"><span class="v"><MLink H={H} id={d.franchise}>{draftThen(H, d)}</MLink></span><span class="s">{ownerText(d.franchise, d.year)}</span></span>
  </div></li>)}</ul>;

function Drafts({ H }) {
  const [params, setParams] = useHashParams();
  const wide = useWide("(min-width: 900px)");
  const years = [...new Set(H.drafts.map((d) => d.year))].sort((a, b) => a - b);
  const team = params.get("t") ?? "", year = Number(params.get("y")) || years.at(-1), round = Number(params.get("r")) || 1;
  const rows = H.drafts.filter((d) => team ? d.franchise === team : d.year === year).sort((a, b) => b.year - a.year || a.round - b.round || a.pick - b.pick);
  const rounds = [...new Set(rows.map((d) => d.round))].sort((x, y) => x - y);
  const top = !team ? rows.find((d) => d.round === 1 && d.pick === 1) : null;
  const railRef = useRef(null);
  useEffect(() => { const bar = railRef.current, on = bar?.querySelector("[aria-pressed=true]"); if (bar && on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2; }, [year, team]);
  return <Module title="Draft history" meta={team ? `${H.managers[team]?.name}, every pick` : `${year} rookie draft`} id="drafts">
    {!team ? <nav class="yr-rail" aria-label="Draft years" ref={railRef}>{years.map((y) => <button key={y} type="button" class="yr-step pressable dr-y" aria-pressed={y === year} aria-current={y === year ? "page" : undefined}
      onClick={() => setParams({ y: String(y) })}>{"\u2019"}{String(y).slice(2)}</button>)}</nav> : null}
    <div class="controls">
      <label class="sr-only" for="d-t">Team</label>
      <select id="d-t" value={team} onChange={(e) => setParams({ y: params.get("y") ?? "", t: e.currentTarget.value })}><option value="">Every team, one draft</option>
        {[...H.list].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}: every pick</option>)}</select>
    </div>
    {top ? <div class="dr-first"><span class="label">First pick · {year}</span>
      <span class="dr-name"><PlayerLink mfl={top.player.id}>{top.player.name}</PlayerLink></span>
      <span class="s">{[top.player.pos, draftThen(H, top), ownerText(top.franchise, top.year)].filter(Boolean).join(" · ")}</span></div> : null}
    {!rows.length ? <Empty title="No picks recorded." /> : team ? <>
      {[...new Set(rows.map((d) => d.year))].map((y) => <section key={y} class="dr-year"><h3 class="tlog-year board-num">{y}</h3><PickRows H={H} rows={rows.filter((d) => d.year === y)} /></section>)}
    </> : wide ? <Board H={H} rows={rows} /> : <>
      <div class="chips inline" role="group" aria-label="Round">{rounds.map((r) => <button key={r} type="button" class="chip pressable" aria-pressed={r === round}
        onClick={() => setParams({ y: String(year), r: String(r) })}>Round {r}</button>)}</div>
      <PickRows H={H} rows={rows.filter((d) => d.round === round)} />
    </>}
    <p class="note">Rookie drafts, 2016 on; 2026's ran on MFL before the move to Sleeper. Team names and owners as they were that year.</p>
  </Module>;
}

const VIEWS = { "": Trophy, "all-time": Owners, owners: Owners, records: Records, trades: Trades, drafts: Drafts };
const TITLES = { "": "Trophy room", "all-time": "All-time", owners: "All-time", records: "Records", trades: "Trades", drafts: "Drafts" };

export function HistoryPage({ params }) {
  useEffect(() => { ensureHistory(); }, []);
  const sub = params?.sub ?? "";
  const View = VIEWS[sub];
  const H = history.value;
  if (!View) return <><h1 class="title">History</h1><Chips /><Empty title="No page here."><Link href="/history">Go to the trophy room</Link></Empty></>;
  return <>
    <h1 class="title">{TITLES[sub]}</h1>
    <Chips />
    {LEAGUE !== NDL_LEAGUE ? <Empty title="History is only kept for The NDL." />
      : !H ? (historyError.value ? <Failed title="Couldn't load league history."><button type="button" class="link-button" onClick={() => { historyError.value = null; ensureHistory(); }}>Retry</button></Failed> : <Loading label="Loading history" />)
      : <>{H.liveError ? <p class="note warn-note">{new Date().getFullYear()} isn't included right now: Sleeper didn't answer.</p> : null}<View H={H} /></>}
  </>;
}
