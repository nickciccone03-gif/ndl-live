// Standings (DESIGN.md 5.3): the table (15 columns from 1100px, the compact two-line layout below), clinch marks
// (ported), the playoff line, and the tiebreakers. Sort lives in the hash query so it survives polls and can be shared.
import { useEffect, useRef, useState } from "preact/hooks";
import { useFlip } from "../ui/motion.jsx";
import { ArrowUp, ArrowDown } from "lucide-preact";
import { league, leagueError, refresh, forecastInputs, ensureForecast } from "../store.js";
import { useHashParams } from "../hash.js";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { exactMarks } from "../../scenarios.js";
import { seedPreview, bracketAgrees } from "../../derive.js";
import { Avatar, Shield, TeamLink, Segments, rec, pct, fx } from "../ui/bits.jsx";
import { Loading, Failed, Module } from "../ui/states.jsx";
import "./standings.css";

export const TABS = [{ href: "/standings", label: "Standings" }, { href: "/standings/odds", label: "Odds" }, { href: "/draft", label: "Draft race" }];

function useWide(query) {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => { const m = matchMedia(query), fn = () => set(m.matches); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); }, [query]);
  return on;
}

const streakValue = (s) => { const m = /^(\d+)([WLT])$/.exec(s || ""); return m ? (m[2] === "W" ? 1 : m[2] === "L" ? -1 : 0) * Number(m[1]) : 0; };
const Streak = ({ s }) => { const m = /^(\d+)([WLT])$/.exec(s || ""); return m ? <span class={m[2] === "W" ? "result-w" : m[2] === "L" ? "result-l" : ""}>{m[2]}{m[1]}</span> : <>—</>; };
const two = (v, s) => <><span class="v">{v}</span><span class="s">{s}</span></>;
const MARK = { bye: ["BYE", "Clinched a bye"], playoffs: ["IN", "Clinched a playoff spot"], eliminated: ["OUT", "Eliminated"] };

// On phones the mark rides on the second line, where a long name can't push it out of view.
function TeamCell({ t, seed, mark, avatar, sub, markBelow = false }) {
  const m = mark ? MARK[mark] : null;
  const tag = m ? <abbr class={`mark ${mark}`} title={m[1]}>{m[0]}</abbr> : null;
  return <div class="tcell">
    <span class="rank board-num">{t.rank}</span>
    <span class="seed">{seed ? <Shield filled={seed <= 2} size={12} label={seed <= 2 ? "Bye seed" : "Playoff seed"} /> : null}</span>
    {avatar ? <Avatar team={t} size={24} /> : null}
    <span class="tname">
      <span class="v"><TeamLink team={t} />{markBelow ? null : tag}</span>
      {sub ? <span class="s">{sub}{markBelow ? tag : null}</span> : null}
    </span>
  </div>;
}

function columns(d, wide, marks) {
  const cut = d.league.settings.playoff_teams ?? 6, seedOf = (t) => d.completed && t.rank <= cut ? t.rank : null;
  const team = { key: "rank", label: "Team", cls: "l team-col", dir: 1, value: (t) => t.rank };
  if (!wide) return [
    { ...team, cell: (t) => <TeamCell t={t} seed={seedOf(t)} mark={marks[t.id]} markBelow sub={<><Streak s={t.streak} /> · ${t.faab}</>} /> },
    { key: "pct", label: "Rec", value: (t) => t.pct, cell: (t) => two(rec(t.w, t.l, t.t), pct(t.pct)) },
    { key: "pf", label: "PF", value: (t) => t.pf, cell: (t) => two(fx(t.pf, 0), fx(t.avgPf, 1)) },
    { key: "pa", label: "PA", value: (t) => t.pa, cell: (t) => two(fx(t.pa, 0), fx(t.avgPa, 1)) },
    { key: "pp", label: "PP", value: (t) => t.pp, cell: (t) => two(fx(t.pp, 0), t.eff == null ? "—" : `${(t.eff * 100).toFixed(0)}%`) },
    { key: "allPct", label: "AP", value: (t) => t.allPct, cell: (t) => two(pct(t.allPct), rec(t.aw, t.al, t.at)) },
  ];
  return [
    { ...team, cell: (t) => <TeamCell t={t} seed={seedOf(t)} mark={marks[t.id]} avatar sub={`@${t.username}`} /> },
    { key: "w", label: "W", value: (t) => t.w, cell: (t) => t.w },
    { key: "l", label: "L", value: (t) => t.l, cell: (t) => t.l },
    ...(d.teams.some((t) => t.t) ? [{ key: "t", label: "T", value: (t) => t.t, cell: (t) => t.t }] : []),
    { key: "pct", label: "Pct", value: (t) => t.pct, cell: (t) => pct(t.pct) },
    { key: "streak", label: "Strk", value: (t) => streakValue(t.streak), cell: (t) => <Streak s={t.streak} /> },
    { key: "eff", label: "Eff", value: (t) => t.eff, cell: (t) => t.eff == null ? "—" : (t.eff * 100).toFixed(1) },
    { key: "pp", label: "PP", value: (t) => t.pp, cell: (t) => fx(t.pp) },
    { key: "pf", label: "PF", value: (t) => t.pf, cell: (t) => fx(t.pf) },
    { key: "avgPf", label: "Avg PF", value: (t) => t.avgPf, cell: (t) => fx(t.avgPf, 1) },
    { key: "pa", label: "PA", value: (t) => t.pa, cell: (t) => fx(t.pa) },
    { key: "avgPa", label: "Avg PA", value: (t) => t.avgPa, cell: (t) => fx(t.avgPa, 1) },
    { key: "aw", label: "All-Play", value: (t) => t.aw, cell: (t) => rec(t.aw, t.al, t.at) },
    { key: "allPct", label: "AP Pct", value: (t) => t.allPct, cell: (t) => pct(t.allPct) },
    { key: "faab", label: "FAAB", value: (t) => t.faab, cell: (t) => `$${t.faab}` },
  ];
}

function Table({ d }) {
  const wide = useWide("(min-width: 1100px)");
  const [params, setParams] = useHashParams();
  const cut = d.league.settings.playoff_teams ?? 6;
  const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: cut };
  const exact = exactMarks(d, forecastInputs.value?.schedule, cut);
  const marks = Object.fromEntries(d.teams.map((t) => [t.id, exact ? exact.get(t.id) : clinchStatus(t, ctx)]));
  const cols = columns(d, wide, marks);
  const col = cols.find((c) => c.key === params.get("sort")) ?? cols[0];
  const dir = params.get("dir") === "desc" ? -1 : params.get("dir") === "asc" ? 1 : (col.dir ?? -1);
  const rows = [...d.teams].sort((a, b) => {
    const x = col.value(a) ?? -Infinity, y = col.value(b) ?? -Infinity;
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.rank - b.rank;
  });
  const official = col.key === "rank" && dir === 1;
  const sortBy = (c) => {
    const next = c.key === col.key ? -dir : (c.dir ?? -1);
    setParams(c.key === "rank" && next === 1 ? {} : { sort: c.key, dir: next === 1 ? "asc" : "desc" });
  };
  const Arrow = dir === 1 ? ArrowUp : ArrowDown;
  const body = useRef(null);
  useFlip(body, `${col.key}:${dir}`);
  return <div class={`table-wrap${wide ? " wide" : ""}`}>
    <table class={`stand${wide ? " wide" : " compact"}`}>
      <caption class="sr-only">Standings{official ? ", official order" : `, sorted by ${col.label}`}</caption>
      <thead><tr>{cols.map((c) => <th key={c.key} scope="col" class={c.cls ?? ""} aria-sort={c.key === col.key ? (dir === 1 ? "ascending" : "descending") : undefined}>
        <button type="button" onClick={() => sortBy(c)}>{c.label}{c.key === col.key ? <Arrow size={12} strokeWidth={2.5} aria-hidden="true" /> : null}</button>
      </th>)}</tr></thead>
      <tbody ref={body}>{rows.map((t) => [
        <tr key={t.id} data-flip={t.id}>{cols.map((c) => <td key={c.key} class={c.cls ?? ""}>{c.cell(t)}</td>)}</tr>,
        official && d.completed && t.rank === cut ? <tr key="cut" class="cut" aria-hidden="true"><td colSpan={cols.length}><span>Playoff line</span></td></tr> : null,
      ])}</tbody>
    </table>
  </div>;
}

/**
 * The playoff picture: before the playoffs, the bracket as it would be seeded today (bylaws: 1 and 2 on bye, 3 v 6,
 * 4 v 5, re-seeded after the quarterfinals); once Sleeper has a winners bracket, its games and winners.
 */
function PlayoffPicture({ d }) {
  if (!d.completed) return null;
  const cut = d.league.settings.playoff_teams ?? 6;
  const ctx = { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: cut };
  const exact = exactMarks(d, forecastInputs.value?.schedule, cut);
  const mark = (t) => { const m = exact ? exact.get(t.id) : clinchStatus(t, ctx); return m ? <abbr class={`mark ${m}`} title={MARK[m][1]}>{MARK[m][0]}</abbr> : null; };
  const seat = (t, seed) => <div class="pp-seat"><span class="pp-seed board-num">{seed}</span><Avatar team={t} size={24} /><span class="pp-name"><TeamLink team={t} /></span>{mark(t)}</div>;
  // Sleeper fills its winners bracket before the playoffs with its own projected seeds, which don't use the
  // league's tiebreakers, so it's only shown once the regular season is over.
  if (d.bracket?.length && d.completed >= d.lastRegular) {
    const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
    const rounds = [...new Set(d.bracket.filter((g) => g.p == null || g.p === 1).map((g) => g.r))].sort((a, b) => a - b);
    const check = bracketAgrees(d.bracket, d.teams, cut), names = (ids) => ids.map((id) => byId[id]?.name ?? id).join(", ");
    return <Module title="Playoffs" meta={`Week ${d.league.settings.playoff_week_start} on`} id="picture">
      {check.ok ? null : <p class="banner" role="alert">Sleeper's bracket doesn't match the bylaws' seeding. In on Sleeper: {names(check.sleeperIn)}. In by the rules: {names(check.bylawsIn)}.</p>}
      <div class="pp">{rounds.map((r) => <section key={r}><h3 class="label">{r === rounds.at(-1) ? "Final" : r === rounds.at(-2) ? "Semifinals" : "Quarterfinals"}</h3>
        {d.bracket.filter((g) => g.r === r && (g.p == null || g.p === 1)).map((g, i) => <div key={i} class="pp-game">
          {[g.t1, g.t2].map((id, k) => id ? <div key={k} class={`pp-seat${g.w === id ? " won" : ""}`}><span class="pp-seed board-num">{byId[id]?.rank}</span><Avatar team={byId[id]} size={24} /><span class="pp-name"><TeamLink team={byId[id]} /></span></div>
            : <div key={k} class="pp-seat tbd"><span class="pp-name">To be decided</span></div>)}
        </div>)}</section>)}</div>
    </Module>;
  }
  const p = seedPreview(d.teams, cut, 2);
  const byName = Object.fromEntries(d.teams.map((t) => [t.id, t.name])), names = (ids) => ids.map((id) => byName[id] ?? id).join(", ");
  // Sleeper already carries a projected bracket; when its field differs from the bylaws', the commissioner has to re-seed it.
  const preview = d.bracket?.length ? bracketAgrees(d.bracket, d.teams, cut) : { ok: true };
  return <Module title="If the season ended today" meta={`Playoffs start week ${d.league.settings.playoff_week_start}`} id="picture">
    <div class="pp">
      <section><h3 class="label">Byes</h3>{p.byes.map((t, i) => <div key={t.id} class="pp-game bye">{seat(t, i + 1)}</div>)}</section>
      <section><h3 class="label">Quarterfinals</h3>{p.games.map(([a, b]) => <div key={a.id} class="pp-game">{seat(a, a.rank)}{seat(b, b.rank)}</div>)}</section>
    </div>
    <p class="note">Seeds from the standings as they are. After the quarterfinals the bracket re-seeds: 1 plays the lowest seed left, 2 the highest.</p>
    {preview.ok ? null : <p class="banner">Sleeper's own projected bracket has {names(preview.sleeperIn)} in instead of {names(preview.bylawsIn)}. Its bracket needs re-seeding by hand when the regular season ends.</p>}
  </Module>;
}

function Tiebreakers({ d }) {
  if (!d.tiebreaks.length) return null;
  const h2h = (t) => `${t.tieRecord}${t.tiePct == null ? "" : ` (${pct(t.tiePct)})`}`;
  return <Module title="Tiebreakers" meta="Why the higher team is higher" id="ties">
    {d.tiebreaks.map((g) => {
      const t0 = g.rows[0].team;
      return <div class="tie-group" key={t0.id}>
        <h3 class="tie-h label"><b>{rec(t0.w, t0.l, t0.t)}</b> · {g.rows.length} teams tied at {pct(t0.pct)}</h3>
        <table class="ties"><tbody>{g.rows.map((r, i) => {
          const t = r.team, next = g.rows[i + 1]?.team;
          return <tr key={t.id}>
            <td class="tie-rank board-num">{t.rank}</td>
            <td><span class="v"><TeamLink team={t} /></span>
              <span class="s">{t.tieGames.length ? <>H2H {h2h(t)}: {t.tieGames.map((x, j) => {
                const res = x.w > x.l ? "W" : x.l > x.w ? "L" : "T", n = x.w + x.l + x.t;
                return <span key={j}>{j ? " · " : ""}<b class={res === "W" ? "result-w" : res === "L" ? "result-l" : ""}>{n === 1 ? res : rec(x.w, x.l, x.t)}</b> {x.opponent.name}</span>;
              })}</> : "No games against the other tied teams"}</span></td>
            <td class="tie-why">{r.over ? <><span class="rule label">{r.over.rule}</span>
              <span class="s">{r.over.rule === "Coin flip" ? `Still tied with ${next.name}` : <><b>{r.over.rule === "Head-to-head" ? h2h(t) : r.over.a}</b> to {r.over.rule === "Head-to-head" ? h2h(next) : r.over.b} over {next.name}</>}</span></>
              : <span class="s">Lowest of the tie</span>}</td>
          </tr>;
        })}</tbody></table>
      </div>;
    })}
    <p class="note">Order: win %, then record among the tied teams, then points scored, then all-play win %, then a coin flip.</p>
  </Module>;
}

export function StandingsPage() {
  const d = league.value;
  const wide = useWide("(min-width: 1100px)");
  // The schedule left, for exact clinch marks (scenarios.js exactMarks); until it loads the marks are by record.
  useEffect(() => { if (d) ensureForecast(); }, [d?.completed]);
  return <>
    <h1 class="title">Standings</h1>
    <div class="subnav"><Segments items={TABS} label="Standings views" /><span class="meta">{d ? (d.completed ? `Through week ${d.completed}` : "No weeks final") : ""}</span></div>
    {!d ? (leagueError.value ? <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed> : <Loading label="Loading standings" />) : <>
      {d.mismatched.length ? <p class="banner" role="alert">Records differ from Sleeper's for {d.mismatched.map((t) => t.name).join(", ")}; the table may be off.</p> : null}
      <Table d={d} />
      <p class="note">{!d.completed ? "No weeks are final yet. Standings start after week 1. " : ""}{wide ? "" : "Second lines: streak · FAAB, win %, average PF and PA, efficiency, all-play record. "}
        BYE, IN and OUT: clinched a bye, clinched a playoff spot, eliminated ({exactMarks(d, forecastInputs.value?.schedule, d.league.settings.playoff_teams ?? 6) ? "whatever happens in the games left" : "by record alone"}). Shields: playoff seeds as it stands, filled for a bye.</p>
      <div class="below"><PlayoffPicture d={d} /><Tiebreakers d={d} /></div>
    </>}
  </>;
}
