// Season page (DESIGN.md 5.10, polished per the History review): a year rail, the champion plate with the final's
// score, seeds and which title it was, final standings as ranked rows (owner over the team as it was named), the
// bracket with its byes, the season's four marks as tiles, its biggest trades and its first round.
// The live season shows its leader so far and the bracket once the playoffs start.
import { useEffect, useRef } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronRight } from "lucide-preact";
import { history, historyError, ensureHistory, league, LEAGUE, NDL_LEAGUE } from "../store.js";
import { seasonTable, seasonBracket, seasonMarks, seasonFinal } from "../../derive.js";
import { franchiseSeason, ownersIn } from "../../owners.js";
import managers from "../../data/managers.json";
import { Shield, rec, pct, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { OwnersOf, ownerText, OWNERS, people } from "../ui/owners.jsx";
import { PlayerLink } from "../ui/playerlink.jsx";
import { assetLabel } from "./history.jsx";
import "./history.css";
import "./teams.css";
import "./owner.css";
import "./season.css";

const ROSTER_TO_FID = Object.fromEntries(Object.entries(managers).map(([fid, m]) => [m.sleeperRoster, fid]));
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;
const ROUND = (i, n) => n - i === 1 ? "Final" : n - i === 2 ? "Semifinals" : "Quarterfinals";
const nameThen = (H, s, fid) => s?.franchises?.[fid]?.trim() || H.managers[fid]?.name || fid;
/** A franchise whose owners changed going into this season. */
const isNewOwner = (fid, year) => { const was = ownersIn(OWNERS, fid, year - 1); return was.length > 0 && was.join() !== ownersIn(OWNERS, fid, year).join(); };

/** Every season as a numeral rail; the current one is gold and scrolled into view. */
function YearRail({ years, year }) {
  const ref = useRef(null);
  useEffect(() => {
    const bar = ref.current, on = bar?.querySelector("[aria-current]");
    if (bar && on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }, [year]);
  return <nav class="yr-rail" aria-label="Seasons" ref={ref}>
    {years.map((y) => <Link key={y} href={`/season/${y}`} class="yr-step pressable" aria-current={y === year ? "page" : undefined}>{"’"}{String(y).slice(2)}</Link>)}
  </nav>;
}

/** The champion plate: who won, as the team was named, over whom, and three tiles: the final's score, the seeds, which title. */
function ChampPlate({ H, s, year }) {
  const f = seasonFinal(H, year);
  if (!f) return null;
  const owners = ownersIn(OWNERS, f.champion, year);
  const nth = owners.length === 1 ? (people(H).find((p) => p.id === owners[0])?.titleYears.indexOf(year) ?? -1) + 1 : 0;
  return <div class="sp-plate">
    <div class="sp-champ">
      <span class="label sp-k"><Shield filled size={14} />Champion</span>
      <span class="sp-name"><OwnersOf fid={f.champion} year={year} /></span>
      <Link href={`/team/${f.champion}`} class="sp-team team-link">{nameThen(H, s, f.champion)}</Link>
      <span class="sp-over">over <OwnersOf fid={f.runnerUp} year={year} /> · {nameThen(H, s, f.runnerUp)}</span>
    </div>
    <dl class="sp-tiles">
      <div><dt class="label">Final</dt><dd class="board-num">{fx(f.cp)}<span>–{fx(f.rp)}</span></dd></div>
      <div><dt class="label">Seeds</dt><dd class="board-num">{f.cseed ?? "—"}<span> over {f.rseed ?? "—"}</span></dd></div>
      <div><dt class="label">Title</dt><dd class="board-num">{nth ? ordinal(nth) : "—"}</dd></div>
    </dl>
  </div>;
}

/** The season in progress: its leader so far, from Sleeper's standings. */
function LivePlate({ H, year }) {
  const d = league.value;
  const top = d?.teams?.find((t) => t.rank === 1), fid = top ? ROSTER_TO_FID[top.id] : null;
  return <div class="sp-plate live" id="live">
    <div class="sp-champ">
      <span class="label sp-k"><span class="live-dot" aria-hidden="true" />In progress{d ? ` · through week ${d.completed}` : ""}</span>
      {fid ? <><span class="sp-name"><OwnersOf fid={fid} year={year} /></span>
        <Link href={`/team/${fid}`} class="sp-team team-link">{H.managers[fid]?.name}</Link>
        <span class="sp-over">#1 in the standings</span></> : <span class="sp-name dim">No champion yet</span>}
    </div>
    {top ? <dl class="sp-tiles">
      <div><dt class="label">Leader</dt><dd class="board-num">{rec(top.w, top.l, top.t)}</dd></div>
      <div><dt class="label">Points</dt><dd class="board-num">{fx(top.pf, 0)}</dd></div>
      <div><dt class="label">Standings</dt><dd><Link href="/standings" class="sp-go pressable">Open<ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></Link></dd></div>
    </dl> : null}
  </div>;
}

const FIN = { champion: ["Champion", "won"], runnerUp: ["Runner-up", "lost"], semifinal: ["Semifinal", ""], quarterfinal: ["Quarterfinal", ""] };
/** Final standings as ranked rows: seeds first, a cut line, then the rest; the whole row opens the team. */
function Standings({ H, year }) {
  const t = seasonTable(H, year), s = H.seasons.find((x) => x.year === year);
  const finish = (fid) => {
    const r = franchiseSeason(H, fid, year);
    if (!r) return null;
    return r.champion ? "champion" : r.exit?.round === "final" ? "runnerUp" : r.exit?.round ?? null;
  };
  const row = (r, i, seeded) => {
    const f = seeded ? finish(r.fid) : null;
    return <li key={r.fid} class={seeded ? "seeded" : "missed-row"}><Link href={`/team/${r.fid}`} class="ti-row pressable">
      <span class="ti-pos board-num">{seeded ? r.seed : t.seeded.length + i + 1}</span>
      <span class="ti-who"><span class="ti-name">{ownerText(r.fid, year) || nameThen(H, s, r.fid)}</span>
        <span class="ti-sub sp-sub"><span class="sp-then">{nameThen(H, s, r.fid)}</span>
          {f ? <span class={`fin-chip ${FIN[f][1]}`}>{f === "champion" ? <Shield filled size={10} /> : null}{FIN[f][0]}</span> : null}
          {isNewOwner(r.fid, year) ? <span class="fin-chip new">New owner</span> : null}</span></span>
      <span class="ti-cell aux"><span class="v">{fx(r.pf, 1)}</span><span class="s">PF</span></span>
      <span class="ti-cell d"><span class="v">{fx(r.pa, 1)}</span><span class="s">PA</span></span>
      <span class="ti-cell ti-lead"><span class="v">{rec(r.w, r.l, r.t)}</span><span class="s">{pct(r.pct)}</span></span>
    </Link></li>;
  };
  const meta = s.seedsDiffer ? "Seeds as Sleeper's bracket set them" : s.seedsFrom === "standings" ? "Seeds from the final standings" : "Seeds as the bracket set them";
  return <Module title="Final standings" meta={meta} id="table">
    <ul class="ti" data-sort="season">
      <li class="ti-cols" aria-hidden="true"><span class="h-team">Owner · team</span><span>PF</span><span class="d">PA</span><span class="h-lead">Record</span></li>
      {t.seeded.map((r, i) => row(r, i, true))}
      <li class="ti-cut" aria-hidden="true"><span>Missed the playoffs</span></li>
      {t.rest.map((r, i) => row(r, i, false))}
    </ul>
    {s.seedsDiffer ? <p class="note">Sleeper's bracket seated {s.seedsDiffer.seated.map((id) => H.managers[id]?.name).join(", ")} in place of {s.seedsDiffer.bylaws.map((id) => H.managers[id]?.name).join(", ")}.</p> : null}
  </Module>;
}

/** The championship bracket, with the top seeds' first-round byes. */
function Bracket({ H, year }) {
  const rounds = seasonBracket(H, year);
  if (!rounds.length) return null;
  const s = H.seasons.find((x) => x.year === year);
  const first = new Set(rounds[0].games.flatMap((g) => [g.a, g.b]));
  const byes = rounds.length >= 3 ? Object.entries(s.seeds ?? {}).filter(([fid, seed]) => seed <= 2 && !first.has(fid)).sort((a, b) => a[1] - b[1]) : [];
  const side = (id, p, won) => <Link href={`/team/${id}`} class={`bg-side${won ? " won" : ""}`}><span class="bg-seed board-num">{s.seeds?.[id] ?? ""}</span>
    <span class="bg-name">{nameThen(H, s, id)}</span><span class="bg-pts board-num">{fx(p)}</span></Link>;
  return <Module title="Playoffs" id="bracket"><div class="bracket">{rounds.map((r, i) => <section key={r.week} class="round">
    <h3 class="label">{ROUND(i, rounds.length)} · Week {r.week}</h3>
    {i === 0 ? byes.map(([fid, seed]) => <div key={fid} class="bgame bye"><Link href={`/team/${fid}`} class="bg-side"><span class="bg-seed board-num">{seed}</span>
      <span class="bg-name">{nameThen(H, s, fid)}</span><span class="bg-bye label">Bye</span></Link></div>) : null}
    {r.games.map((g, j) => { const aw = g.ap > g.bp;
      return <div key={j} class={`bgame${g.kind === "F" ? " final" : ""}`}>{side(g.a, g.ap, aw)}{side(g.b, g.bp, !aw)}</div>; })}
  </section>)}</div></Module>;
}

/** The season's four marks as tiles. */
function Marks({ H, year }) {
  const m = seasonMarks(H, year), s = H.seasons.find((x) => x.year === year);
  if (!m) return null;
  const when = (g) => g.kind === "F" ? "Final" : g.kind === "P" ? "Playoffs" : `Wk ${g.week}`;
  const tiles = [
    ["High score", m.high && [m.high.who, fx(m.high.pts), `${when(m.high)} vs ${nameThen(H, s, m.high.opp)}`]],
    ["Low score", m.low && [m.low.who, fx(m.low.pts), `${when(m.low)} vs ${nameThen(H, s, m.low.opp)}`]],
    ["Closest", m.closest && [m.closest.win, fx(m.closest.margin), `${when(m.closest)} over ${nameThen(H, s, m.closest.lose)}`]],
    ["Blowout", m.blowout && [m.blowout.win, fx(m.blowout.margin), `${when(m.blowout)} over ${nameThen(H, s, m.blowout.lose)}`]],
  ].filter(([, v]) => v);
  return <Module title="Season marks" id="marks">
    <ul class="sp-marks">{tiles.map(([label, [who, value, sub]]) => <li key={label}><Link href={`/team/${who}`} class="sp-mark pressable">
      <span class="label">{label}</span><b class="board-num">{value}</b>
      <span class="sp-mw">{ownerText(who, year) || nameThen(H, s, who)}</span><span class="s">{nameThen(H, s, who)} · {sub}</span></Link></li>)}</ul>
    <p class="note">Regular season and bracket; low score leaves out empty lineups. Closest and Blowout are winning margins.</p>
  </Module>;
}

/** The season's three biggest trades by pieces moved, and its first round. */
function TradesAndDraft({ H, year }) {
  const trades = H.trades.filter((t) => t.year === year), s = H.seasons.find((x) => x.year === year);
  const big = [...trades].sort((a, b) => (b.gave[0].length + b.gave[1].length) - (a.gave[0].length + a.gave[1].length)).slice(0, 3);
  const r1 = H.drafts.filter((d) => d.year === year && d.round === 1).sort((a, b) => a.pick - b.pick);
  return <>
    <Module title="Trades" meta={`${trades.length} trade${trades.length === 1 ? "" : "s"}`} id="trades">
      {!trades.length ? <p class="note">No trades recorded.</p> : <>
        <h3 class="label sub-h">Most pieces moved</h3>
        <ol class="sp-trades">{big.map((t, i) => <li key={i}>{t.teams.map((fid, k) => <div key={fid} class="sp-tside">
          <span class="sp-tteam">{nameThen(H, s, fid)} <span class="s">got</span></span>
          <span class="sp-tgot">{t.gave[1 - k].length ? t.gave[1 - k].map((x) => assetLabel(H, x, t.teams[1 - k])).join(", ") : "—"}</span></div>)}</li>)}</ol>
        <Link href={`/history/trades?y=${year}`} class="more-link pressable">All {trades.length} {year} trades</Link></>}
    </Module>
    <Module title="Draft" meta={r1.length ? `${year} round 1` : ""} id="draft">
      {!r1.length ? <p class="note">{year === 2015 ? "MFL has no picks recorded for the 2015 startup draft." : "No rookie draft recorded."}</p> : <>
        <ol class="sp-draft">{r1.map((d) => <li key={d.pick}><span class="board-num pickno gold">1.{String(d.pick).padStart(2, "0")}</span>
          <span class="sp-dp">{two(<PlayerLink mfl={d.player.id}>{d.player.name}</PlayerLink>, [d.player.pos, nameThen(H, s, d.franchise)].filter(Boolean).join(" · "))}</span></li>)}</ol>
        <Link href={`/history/drafts?y=${year}`} class="more-link pressable">Full {year} draft</Link></>}
    </Module>
  </>;
}

export function SeasonPage({ params }) {
  useEffect(() => { ensureHistory(); }, []);
  const year = Number(params?.year);
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Season</h1><Empty title="Seasons are only kept for The NDL." /></>;
  const H = history.value;
  if (!H) return historyError.value ? <Failed title="Couldn't load league history." /> : <Loading label="Loading the season" />;
  const s = H.seasons.find((x) => x.year === year);
  const years = H.seasons.map((x) => x.year).sort((a, b) => a - b);
  if (!s) return <><h1 class="title">No season for that year.</h1><Link href="/history" class="button">Go to the trophy room</Link></>;
  return <>
    <header class="season-hero">
      <div><h1 class="season-year board-num">{year}</h1><p class="season-name">{s.name}</p></div>
    </header>
    <YearRail years={years} year={year} />
    {s.champion ? <ChampPlate H={H} s={s} year={year} /> : <LivePlate H={H} year={year} />}
    {s.live ? <Bracket H={H} year={year} /> : <><Standings H={H} year={year} /><Bracket H={H} year={year} /></>}
    <Marks H={H} year={year} />
    <TradesAndDraft H={H} year={year} />
  </>;
}
