// Season page (DESIGN.md 5.10): champion plate, final standings by seed, the bracket, the season's marks, its
// trades and its draft. The live season points to Standings instead of re-deriving a table.
import { useEffect } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { history, historyError, ensureHistory, league, LEAGUE, NDL_LEAGUE } from "../store.js";
import { seasonTable, seasonBracket, seasonMarks } from "../../derive.js";
import { Shield, rec, pct, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import "./history.css";
import "./season.css";

const MLink = ({ H, id }) => <Link href={`/team/${id}`} class="team-link">{H.managers[id]?.name ?? id}</Link>;
const norm = (x) => String(x ?? "").replace(/[’']/g, "'").trim().toLowerCase();
const asThen = (H, s, id) => s.franchises?.[id] && norm(s.franchises[id]) !== norm(H.managers[id]?.name) ? `as ${s.franchises[id]}` : null;
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;
const ROUND = (i, n) => n - i === 1 ? "Final" : n - i === 2 ? "Semifinals" : "Quarterfinals";

function Table({ H, year }) {
  const t = seasonTable(H, year), s = H.seasons.find((x) => x.year === year);
  const row = (r, i, seeded) => <tr key={r.fid}>
    <td class="l rk board-num">{seeded ? r.seed : 7 + i}</td>
    <td class="l">{two(<MLink H={H} id={r.fid} />, asThen(H, s, r.fid))}</td>
    <td>{two(rec(r.w, r.l, r.t), pct(r.pct))}</td><td>{fx(r.pf, 1)}</td><td>{fx(r.pa, 1)}</td></tr>;
  return <Module title="Final standings" meta={s.seedsDiffer ? "Seeds as Sleeper's bracket set them" : s.seedsFrom === "standings" ? "Seeds from the final standings" : s.champion ? "Seeds as the bracket set them" : ""} id="table">
    <table class="htable"><caption class="sr-only">{year} final standings</caption><colgroup><col style="width:36px" /><col /><col style="width:16%" /><col style="width:17%" /><col style="width:17%" /></colgroup>
      <thead><tr><th class="l" scope="col">#</th><th class="l" scope="col">Team</th><th scope="col">Rec</th><th scope="col">PF</th><th scope="col">PA</th></tr></thead>
      <tbody>{t.seeded.map((r, i) => row(r, i, true))}
        <tr class="missed" aria-hidden="true"><td colSpan={5}><span>Missed the playoffs</span></td></tr>
        {t.rest.map((r, i) => row(r, i, false))}</tbody>
    </table>
    <p class="note">{s.seedsDiffer ? `Playoff teams as Sleeper's bracket seated them, in standings order: ${s.seedsDiffer.seated.map((id) => H.managers[id]?.name).join(", ")} in place of ${s.seedsDiffer.bylaws.map((id) => H.managers[id]?.name).join(", ")}, whom the bylaws' standings had in.`
      : s.seedsFrom === "standings" ? "Playoff teams in seed order, from the final regular-season standings by the bylaws." : "Playoff teams in seed order, as the bracket recorded them."} The rest by win %, then points.</p>
  </Module>;
}

function Bracket({ H, year }) {
  const rounds = seasonBracket(H, year);
  if (!rounds.length) return null;
  const s = H.seasons.find((x) => x.year === year);
  return <Module title="Playoffs" id="bracket"><div class="bracket">{rounds.map((r, i) => <section key={r.week} class="round">
    <h3 class="label">{ROUND(i, rounds.length)} · Week {r.week}</h3>
    {r.games.map((g, j) => {
      const aw = g.ap > g.bp;
      const side = (id, p, won) => <div class={`bg-side${won ? " won" : ""}`}><span class="bg-seed board-num">{s.seeds?.[id] ?? ""}</span><MLink H={H} id={id} /><span class="bg-pts board-num">{fx(p)}</span></div>;
      return <div key={j} class={`bgame${g.kind === "F" ? " final" : ""}`}>{side(g.a, g.ap, aw)}{side(g.b, g.bp, !aw)}</div>;
    })}
  </section>)}</div></Module>;
}

function Marks({ H, year }) {
  const m = seasonMarks(H, year);
  if (!m) return null;
  const when = (g) => g.kind === "F" ? "Final" : g.kind === "P" ? "Playoffs" : `Week ${g.week}`;
  const rows = [
    ["High score", m.high && [m.high.who, fx(m.high.pts), `${when(m.high)} vs ${H.managers[m.high.opp]?.name}`]],
    ["Low score", m.low && [m.low.who, fx(m.low.pts), `${when(m.low)} vs ${H.managers[m.low.opp]?.name}`]],
    ["Closest game", m.closest && [m.closest.win, `by ${fx(m.closest.margin)}`, `${when(m.closest)} over ${H.managers[m.closest.lose]?.name}`]],
    ["Biggest blowout", m.blowout && [m.blowout.win, `by ${fx(m.blowout.margin)}`, `${when(m.blowout)} over ${H.managers[m.blowout.lose]?.name}`]],
  ].filter(([, v]) => v);
  return <Module title="Season marks" id="marks"><table class="htable"><caption class="sr-only">{year} marks</caption><colgroup><col style="width:30%" /><col /><col style="width:24%" /></colgroup>
    <tbody>{rows.map(([label, [who, value, sub]]) => <tr key={label}><td class="l"><span class="label">{label}</span></td>
      <td class="l">{two(<MLink H={H} id={who} />, sub)}</td><td class="gold board-num big">{value}</td></tr>)}</tbody></table>
    <p class="note">Regular season and championship bracket games; low score leaves out empty lineups.</p></Module>;
}

function TradesAndDraft({ H, year }) {
  const trades = H.trades.filter((t) => t.year === year), r1 = H.drafts.filter((d) => d.year === year && d.round === 1).sort((a, b) => a.pick - b.pick);
  return <>
    <Module title="Trades" meta={`${trades.length} trade${trades.length === 1 ? "" : "s"}`} id="trades">
      {trades.length ? <Link href={`/history/trades?y=${year}`} class="more-link pressable">See the {year} trade log</Link> : <Empty title="No trades recorded." />}
    </Module>
    <Module title="Draft" meta={r1.length ? `${year} round 1` : ""} id="draft">
      {!r1.length ? <Empty title={year === 2015 ? "MFL has no picks recorded for the 2015 startup draft." : "No draft recorded."} /> : <>
        <table class="htable"><caption class="sr-only">{year} first round</caption><colgroup><col style="width:56px" /><col /><col style="width:36%" /></colgroup>
          <tbody>{r1.map((d) => <tr key={d.pick}><td class="l board-num pickno gold">1.{String(d.pick).padStart(2, "0")}</td>
            <td class="l">{two(d.player.name, [d.player.pos, d.player.team].filter(Boolean).join(" · "))}</td><td class="l"><span class="v"><MLink H={H} id={d.franchise} /></span></td></tr>)}</tbody></table>
        <Link href={`/history/drafts?y=${year}`} class="more-link pressable">Full draft</Link></>}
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
  const years = H.seasons.map((x) => x.year).sort((a, b) => a - b), at = years.indexOf(year);
  if (!s) return <><h1 class="title">No season for that year.</h1><Link href="/history" class="button">Go to the trophy room</Link></>;
  const prev = years[at - 1], next = years[at + 1];
  const nav = <nav class="year-nav" aria-label="Seasons">
    {prev ? <Link href={`/season/${prev}`} class="step pressable" aria-label={`${prev} season`}><ChevronLeft size={22} strokeWidth={1.75} /></Link> : <span class="step off" aria-hidden="true"><ChevronLeft size={22} strokeWidth={1.75} /></span>}
    {next ? <Link href={`/season/${next}`} class="step pressable" aria-label={`${next} season`}><ChevronRight size={22} strokeWidth={1.75} /></Link> : <span class="step off" aria-hidden="true"><ChevronRight size={22} strokeWidth={1.75} /></span>}
  </nav>;
  return <>
    <header class="season-hero">
      <div><h1 class="season-year board-num">{year}</h1><p class="season-name">{s.name}</p></div>{nav}
    </header>
    {s.champion ? <div class="plate champ-plate">
      <span class="plate-year">{year}</span>
      <span class="plate-champ"><MLink H={H} id={s.champion} />{asThen(H, s, s.champion) ? <span class="plate-as">{asThen(H, s, s.champion)}</span> : null}</span>
      <span class="plate-sub">over <MLink H={H} id={s.runnerUp} /></span>
      <span class="plate-mark" aria-hidden="true"><Shield filled size={14} /></span>
    </div> : <div class="plate blank champ-plate"><span class="plate-year">{year}</span><span class="plate-champ">In progress</span>
      <span class="plate-sub">{league.value ? `Through week ${league.value.completed}` : ""}</span></div>}
    {s.live ? <><Module title="Standings" id="live"><Link href="/standings" class="more-link pressable">This season's standings</Link></Module><Bracket H={H} year={year} /></>
      : <><Table H={H} year={year} /><Bracket H={H} year={year} /></>}
    <Marks H={H} year={year} />
    <TradesAndDraft H={H} year={year} />
  </>;
}
