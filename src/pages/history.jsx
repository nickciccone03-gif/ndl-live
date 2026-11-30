// History (DESIGN.md 5.9): trophy room, all-time standings, record book, trades with the trade log, draft history.
// Everything comes from loadHistory (data/history.json plus the live Sleeper season), loaded once per session.
import { useEffect, useRef, useState } from "preact/hooks";
import { useFlip } from "../ui/motion.jsx";
import { Link, useLocation } from "wouter-preact";
import { ArrowUp, ArrowDown, ChevronDown, ChevronRight } from "lucide-preact";
import { history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE } from "../store.js";
import { useHashParams } from "../hash.js";
import { Shield, rec, pct, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import "./history.css";

const SUBS = [
  { href: "/history", label: "Trophy room" }, { href: "/history/all-time", label: "All-time" }, { href: "/history/records", label: "Records" },
  { href: "/history/trades", label: "Trades" }, { href: "/history/drafts", label: "Drafts" },
];

function Chips() {
  const [path] = useLocation();
  return <nav class="chips" aria-label="History sections">
    {SUBS.map((s) => <Link key={s.href} href={s.href} class="chip pressable" aria-current={path === s.href ? "page" : undefined}>{s.label}</Link>)}
  </nav>;
}

const MLink = ({ H, id, children }) => <Link href={`/team/${id}`} class="team-link">{children ?? H.managers[id]?.name ?? id}</Link>;
const asThen = (H, s, id) => {
  const then = s.franchises?.[id], now = H.managers[id]?.name ?? "";
  const norm = (x) => String(x).replace(/[’']/g, "'").trim().toLowerCase();
  return then && norm(then) !== norm(now) ? `as ${then}` : null;
};
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;

function Trophy({ H }) {
  const champs = H.list.filter((t) => t.titles).sort((a, b) => b.titles - a.titles || a.name.localeCompare(b.name));
  return <>
    <Module title="Title count" meta={`${H.seasons.filter((s) => s.champion).length} titles since ${Math.min(...H.seasons.map((s) => s.year))}`} id="titles">
      <ul class="title-count">{champs.map((t) => <li key={t.id}><MLink H={H} id={t.id} /><span class="shields" aria-label={`${t.titles} title${t.titles === 1 ? "" : "s"}`}>
        {Array.from({ length: t.titles }, (_, i) => <Shield key={i} filled size={14} />)}</span></li>)}</ul>
    </Module>
    <Module title="The plates" id="plates">
      <ol class="plates">{H.seasons.map((s) => {
        const seed1 = Object.entries(s.seeds ?? {}).find(([, v]) => v === 1)?.[0];
        if (!s.champion) return <li key={s.year} class="plate blank"><Link href={`/season/${s.year}`} class="plate-year" aria-label={`${s.year} season`}>{s.year}</Link>
          <span class="plate-champ">In progress</span><span class="plate-sub">{s.live && H.live ? `Through week ${H.live.completedWeeks}` : "No champion recorded"}</span></li>;
        const as = asThen(H, s, s.champion);
        return <li key={s.year} class="plate">
          <Link href={`/season/${s.year}`} class="plate-year" aria-label={`${s.year} season`}>{s.year}</Link>
          <span class="plate-champ"><MLink H={H} id={s.champion} />{as ? <span class="plate-as">{as}</span> : null}</span>
          <span class="plate-sub">over <MLink H={H} id={s.runnerUp} /></span>
          <span class="plate-mark" aria-hidden="true"><Shield filled size={14} /></span>
          {seed1 ? <span class="plate-seed">#1 seed <MLink H={H} id={seed1} /></span> : null}
        </li>;
      })}</ol>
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
      <button type="button" onClick={() => { const next = c === col ? -dir : (c.dir ?? -1); setParams({ sort: c.key, dir: next === 1 ? "asc" : "desc" }); }}>
        {c.label}{c === col ? <Arrow size={12} strokeWidth={2.5} aria-hidden="true" /> : null}</button></th>)}</tr></thead>
    <tbody ref={body}>{sorted.map((r) => <tr key={r.id} data-flip={r.id}>{cols.map((c) => <td key={c.key} class={c.l ? "l" : ""}>{c.cell(r)}</td>)}</tr>)}</tbody>
  </table></div>;
}

function AllTime({ H }) {
  const wide = useWide("(min-width: 900px)");
  const first = Math.min(...H.seasons.map((s) => s.year));
  const manager = { key: "name", label: "Manager", l: true, dir: 1, value: (t) => t.name.toLowerCase(), cell: (t) => two(<MLink H={H} id={t.id} />, `${t.seasons} seasons · @${t.username}`) };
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

const RECORDS = [
  ["high", "High score", "game"], ["low", "Low score", "game"], ["blowout", "Blowouts", "margin"], ["close", "Closest", "margin"],
  ["winStreak", "Win streak", "streak"], ["lossStreak", "Losing streak", "streak"], ["titleGame", "Title game", "game"],
  ["seasonPf", "Most PF", "season"], ["seasonLowPf", "Fewest PF", "season"], ["bestSeason", "Best season", "record"], ["worstSeason", "Worst season", "record"],
  ["lastPlace", "Last place", "count"],
];

/** Each record's natural opposite, shown beside it on desktop. */
const PARTNER = { high: "low", low: "high", blowout: "close", close: "blowout", winStreak: "lossStreak", lossStreak: "winStreak",
  seasonPf: "seasonLowPf", seasonLowPf: "seasonPf", bestSeason: "worstSeason", worstSeason: "bestSeason", titleGame: "lastPlace", lastPlace: "titleGame" };

function RecordList({ H, k }) {
  const [, label, kind] = RECORDS.find(([x]) => x === k);
  const rows = H.records[k];
  const when = (g) => `${g.year} · ${g.kind === "F" ? "Final" : g.kind === "P" ? "Playoffs" : `Wk ${g.week}`}`;
  const at = (p) => `${p.year} wk ${p.week}`;
  const line = (r) => {
    if (kind === "game") return [r.who, `${when(r)} vs ${H.managers[r.opp]?.name}`, fx(r.pts), `to ${fx(r.oppPts)}`];
    if (kind === "margin") return [r.win, `${when(r)} over ${H.managers[r.lose]?.name}`, fx(r.margin), `${fx(r.wp, 1)}–${fx(r.lp, 1)}`];
    if (kind === "season") return [r.who, `${r.year} · ${rec(r.w, r.l, r.t)}`, fx(r.pf), `${fx(r.pf / r.games, 1)} a game`];
    if (kind === "record") return [r.who, `${r.year} · ${fx(r.pf, 1)} PF`, rec(r.w, r.l, r.t), pct(r.pct)];
    if (kind === "streak") return [r.who, `${at(r.from)} – ${at(r.to)}`, `${r.length}`, r.length === 1 ? "game" : "games"];
    return [r.who, r.years.join(", "), `${r.count}`, r.count === 1 ? "season" : "seasons"];
  };
  const note = kind === "season" || kind === "record" ? "Finished regular seasons."
    : kind === "streak" ? "Regular-season games in a row, across seasons."
    : kind === "count" ? "Finished seasons: the playoff seeds first, the rest by win % then points."
    : k === "titleGame" ? "Title games, both sides."
    : k === "low" ? `Regular season and championship bracket games.${H.records.emptyZeros ? ` ${H.records.emptyZeros} empty-lineup zeros are left out.` : ""}`
    : "Regular season and championship bracket games.";
  const [first, ...rest] = rows ?? [];
  return <div class="rec-list">
    {!first ? <Empty title="No record yet." /> : <>
      {(() => { const [who, sub, value, unit] = line(first); return <div class="rec-top"><span class="rec-label label">{label} · #1</span>
        <span class="rec-value board-num">{value}</span><span class="rec-unit">{unit}</span>
        <span class="rec-who"><MLink H={H} id={who} /></span><span class="rec-sub">{sub}</span></div>; })()}
      <table class="htable recs"><caption class="sr-only">{label}, top 10</caption><colgroup><col style="width:40px" /><col /><col style="width:32%" /></colgroup>
        <tbody>{rest.map((r, i) => { const [who, sub, value, unit] = line(r); return <tr key={i}>
          <td class="l rk board-num">{i + 2}</td><td class="l">{two(<MLink H={H} id={who} />, sub)}</td><td>{two(<span class="gold">{value}</span>, unit)}</td></tr>; })}</tbody>
      </table>
    </>}
    <p class="note">{note}</p>
  </div>;
}

function Records({ H }) {
  const [params, setParams] = useHashParams();
  const wide = useWide("(min-width: 900px)");
  const key = RECORDS.some(([k]) => k === params.get("r")) ? params.get("r") : "high";
  // The chosen record can sit off-screen in the chip row (a shared link, or after a reload): bring it into view.
  useEffect(() => {
    const chip = document.querySelector(`.chips.inline [aria-pressed="true"]`), bar = chip?.parentElement;
    if (chip && bar) bar.scrollLeft = chip.offsetLeft - bar.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
  }, [key]);
  return <Module title="Record book" id="records">
    <div class="chips inline" role="group" aria-label="Record">
      {RECORDS.map(([k, l]) => <button key={k} type="button" class="chip pressable" aria-pressed={k === key} onClick={() => setParams({ r: k })}>{l}</button>)}
    </div>
    {wide ? <div class="rec-pair"><RecordList H={H} k={key} /><RecordList H={H} k={PARTNER[key]} /></div> : <RecordList H={H} k={key} />}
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

function Trades({ H }) {
  const [params, setParams] = useHashParams();
  const open = params.get("open"), who = params.get("m") ?? "", year = params.get("y") ?? "";
  const [all, setAll] = useState(false);
  const sleeperIds = H.trades.flatMap((t) => t.gave.flat().filter((x) => x.sleeper).map((x) => x.sleeper));
  useEffect(() => { if (sleeperIds.length) ensurePlayers([...new Set(sleeperIds)]); }, [H]);
  const rows = [...H.list].sort((a, b) => b.trades - a.trades);
  const first = Math.min(...H.trades.map((t) => t.year));
  const years = [...new Set(H.trades.map((t) => t.year))].sort((a, b) => b - a);
  const log = H.trades.filter((t) => (!who || t.teams.includes(who)) && (!year || t.year === Number(year))).slice().reverse();
  const shown = all ? log : log.slice(0, 25);
  const set = (k, v) => setParams({ ...Object.fromEntries(params), [k]: v });
  return <>
    <Module title="Trades" meta={`${H.trades.length} trades since ${first}`} id="trades">
      <table class="htable"><caption class="sr-only">Trades by manager</caption><colgroup><col style="width:38%" /><col /><col /><col /></colgroup>
        <thead><tr><th class="l" scope="col">Manager</th><th scope="col">Trades</th><th scope="col">Picks</th><th scope="col">Players</th></tr></thead>
        <tbody>{rows.map((t) => {
          const isOpen = open === t.id, max = Math.max(1, ...t.partners.map((p) => p.count));
          return [<tr key={t.id} class={`tap${isOpen ? " open" : ""}`}>
            <td class="l"><button type="button" class="row-btn" aria-expanded={isOpen} onClick={() => set("open", isOpen ? "" : t.id)}>
              {isOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}<span class="v">{t.name}</span></button></td>
            <td>{two(<span class="gold">{t.trades}</span>, `${fx(t.perSeason, 1)}/yr`)}</td>
            <td>{two(`${t.picksOut} out`, `${t.picksIn} in`)}</td><td>{two(`${t.playersOut} out`, `${t.playersIn} in`)}</td></tr>,
          isOpen ? <tr key={`${t.id}-p`} class="partners"><td colSpan={4}><ul>{t.partners.map((p) => <li key={p.id}>
            <MLink H={H} id={p.id} /><span class="bar" aria-hidden="true"><i class="grow" style={{ width: `${(p.count / max) * 100}%`, "--i": t.partners.indexOf(p) }} /></span><b>{p.count}</b></li>)}</ul></td></tr> : null];
        })}</tbody>
      </table>
      <p class="note">Tap a manager for trade partners. Picks and players count each one sent or received.</p>
    </Module>
    <Module title="Trade log" meta={`${log.length} trade${log.length === 1 ? "" : "s"}`} id="log">
      <div class="controls">
        <label class="sr-only" for="log-m">Manager</label>
        <select id="log-m" value={who} onChange={(e) => set("m", e.currentTarget.value)}><option value="">All managers</option>
          {[...H.list].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <label class="sr-only" for="log-y">Year</label>
        <select id="log-y" value={year} onChange={(e) => set("y", e.currentTarget.value)}><option value="">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </div>
      {!log.length ? <Empty title="No trades match." /> : <ol class="tlog">{shown.map((t, i) => <li key={`${t.ts}-${i}`}>
        <span class="tdate label">{new Date(t.ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</span>
        <div class="tsides">{t.teams.map((id, k) => <div key={id} class="tside">
          <span class="tteam"><MLink H={H} id={id} /> sent</span>
          <span class="tassets">{t.gave[k].length ? t.gave[k].map((x) => assetLabel(H, x, id)).join(", ") : "Nothing"}</span>
        </div>)}</div>
      </li>)}</ol>}
      {log.length > shown.length ? <button type="button" class="more pressable" onClick={() => setAll(true)}>Show all {log.length}</button> : null}
    </Module>
  </>;
}

/** A season's draft as a board: one row per round, one column per pick. */
function Board({ H, rows }) {
  const rounds = [...new Set(rows.map((d) => d.round))].sort((x, y) => x - y), picks = Math.max(...rows.map((d) => d.pick));
  return <div class="board-wrap"><div class="board" style={{ gridTemplateColumns: `48px repeat(${picks}, minmax(84px, 1fr))` }} role="table" aria-label="Draft board">
    <div class="bh" role="columnheader" />{Array.from({ length: picks }, (_, i) => <div key={i} class="bh label" role="columnheader">{i + 1}</div>)}
    {rounds.map((rd) => [<div key={`r${rd}`} class="br label" role="rowheader">R{rd}</div>,
      ...Array.from({ length: picks }, (_, i) => { const d = rows.find((x) => x.round === rd && x.pick === i + 1);
        return <div key={`${rd}-${i}`} class={`bc${rd === 1 ? " r1" : ""}`} role="cell">{d ? <>
          <span class="bc-p">{d.player.name}</span><span class="bc-s">{[d.player.pos, d.player.team].filter(Boolean).join(" · ")}</span>
          <MLink H={H} id={d.franchise} /></> : null}</div>; })])}
  </div></div>;
}

function Drafts({ H }) {
  const [params, setParams] = useHashParams();
  const wide = useWide("(min-width: 900px)");
  const years = [...new Set(H.drafts.map((d) => d.year))].sort((a, b) => b - a);
  const team = params.get("t") ?? "", year = Number(params.get("y")) || years[0];
  const rows = H.drafts.filter((d) => team ? d.franchise === team : d.year === year).sort((a, b) => b.year - a.year || a.round - b.round || a.pick - b.pick);
  return <Module title="Draft history" meta={team ? `${H.managers[team]?.name}, every pick` : `${year} rookie draft`} id="drafts">
    <div class="controls">
      <label class="sr-only" for="d-y">Season</label>
      <select id="d-y" value={year} disabled={!!team} onChange={(e) => setParams({ y: e.currentTarget.value })}>{years.map((y) => <option key={y} value={y}>{y} draft</option>)}</select>
      <label class="sr-only" for="d-t">Team</label>
      <select id="d-t" value={team} onChange={(e) => setParams({ y: params.get("y") ?? "", t: e.currentTarget.value })}><option value="">All teams</option>
        {[...H.list].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
    </div>
    {wide && !team && rows.length ? <Board H={H} rows={rows} /> : <table class="htable"><caption class="sr-only">Draft picks</caption><colgroup><col style={{ width: team ? "78px" : "56px" }} /><col /><col style="width:36%" /></colgroup>
      <thead><tr><th class="l" scope="col">Pick</th><th class="l" scope="col">Player</th><th class="l" scope="col">Team</th></tr></thead>
      <tbody>{rows.map((d) => <tr key={`${d.year}-${d.round}-${d.pick}`}>
        <td class={`l board-num pickno${d.round === 1 ? " gold" : ""}`}>{team ? `${d.year} ` : ""}{d.round}.{String(d.pick).padStart(2, "0")}</td>
        <td class="l">{two(d.player.name, [d.player.pos, d.player.team].filter(Boolean).join(" · "))}</td>
        <td class="l"><span class="v"><MLink H={H} id={d.franchise} /></span></td></tr>)}</tbody>
    </table>}
    <p class="note">Rookie drafts from 2016. MFL has no picks recorded for the 2015 startup draft, and Sleeper's 2026 draft only set up rosters for the move.</p>
  </Module>;
}

const VIEWS = { "": Trophy, "all-time": AllTime, records: Records, trades: Trades, drafts: Drafts };
const TITLES = { "": "Trophy room", "all-time": "All-time", records: "Records", trades: "Trades", drafts: "Drafts" };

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
