// Teams (DESIGN.md 5.5–5.6): the index in standings order, and a page per franchise that joins this season (Sleeper)
// with its eleven MFL seasons (history). Either half renders on its own if the other source is down.
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronRight, ChevronLeft, Share2 } from "lucide-preact";
import { league, history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE, ensureForecast, seasonOdds } from "../store.js";
import { pctLabel } from "./odds.jsx";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { ranksBy, teamWeeks, teamSeasons, rivalsOf, teamRecords } from "../../derive.js";
import { Avatar, Shield, Segments, rosterOf, FRANCHISES, rec, pct, fx } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import "./teams.css";

export const TEAM_TABS = [{ href: "/teams", label: "Teams" }, { href: "/rivals", label: "Rivals" }];
const ordinal = (n) => { const v = n % 100, s = ["th", "st", "nd", "rd"]; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const FINISH = { champion: "Champion", runnerUp: "Runner-up", semifinal: "Semifinal", playoffs: "Playoffs", missed: "" };
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;

/** The live team (Sleeper) and the history manager for a franchise, whichever are loaded. */
function sources(fid) {
  const d = league.value, H = history.value;
  const team = d?.teams.find((t) => t.id === rosterOf(fid)) ?? null;
  return { d, H, team, m: H?.managers[fid] ?? null };
}

export function TeamsIndex() {
  useEffect(() => { ensureHistory(); }, []);
  const d = league.value, H = history.value;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Teams</h1><Empty title="Team pages are only kept for The NDL." /></>;
  const rows = FRANCHISES.map((fid) => ({ fid, ...sources(fid) }))
    .sort((a, b) => (a.team?.rank ?? 99) - (b.team?.rank ?? 99) || (b.m?.titles ?? 0) - (a.m?.titles ?? 0));
  return <>
    <h1 class="title">Teams</h1>
    <div class="subnav"><Segments items={TEAM_TABS} label="Team views" /><span class="meta">{d ? "In standings order" : ""}</span></div>
    {!d && !H ? <Loading label="Loading teams" /> : <ul class="team-list">{rows.map(({ fid, team, m }) => {
      const name = team?.name ?? m?.name ?? fid, titles = m?.titles ?? 0;
      return <li key={fid}><Link href={`/team/${fid}`} class="team-row pressable">
        <span class="tr-rank board-num">{team?.rank ?? ""}</span>
        <Avatar team={team ?? m} size={40} />
        <span class="tr-who"><span class="tr-name">{name}</span><span class="tr-sub">@{team?.username ?? m?.username}{team ? ` · ${rec(team.w, team.l, team.t)}` : ""}</span></span>
        {titles ? <span class="shields" aria-label={`${titles} title${titles === 1 ? "" : "s"}`}>{Array.from({ length: titles }, (_, i) => <Shield key={i} filled size={12} />)}</span> : <span />}
        <ChevronRight size={20} strokeWidth={1.75} class="tr-go" aria-hidden="true" />
      </Link></li>;
    })}</ul>}
  </>;
}

function ThisSeason({ d, team, fid }) {
  const ranks = { rec: d.teams.find((t) => t.id === team.id)?.rank, pf: ranksBy(d.teams, "pf")[team.id], pp: ranksBy(d.teams, "pp")[team.id], ap: ranksBy(d.teams, "allPct")[team.id] };
  const weeks = teamWeeks(d.weeks, team.id);
  const now = d.matchups.findIndex((g) => g.some((s) => s.team.id === team.id));
  const pick = d.draft.rows.find((r) => r.team.id === team.id);
  const strip = [...weeks, ...Array.from({ length: Math.max(0, d.lastRegular - weeks.length) }, (_, i) => ({ week: weeks.length + i + 1, future: true }))];
  return <Module title={`${d.league.season} season`} meta={d.completed ? `Through week ${d.completed}` : "No weeks final"} id="season">
    <dl class="facts four">
      <div><dt class="label">Record</dt><dd class="board-num">{rec(team.w, team.l, team.t)}</dd><dd class="rk">{ranks.rec ? ordinal(ranks.rec) : "—"}</dd></div>
      <div><dt class="label">PF</dt><dd class="board-num">{fx(team.pf)}</dd><dd class="rk">{ordinal(ranks.pf)}</dd></div>
      <div><dt class="label">PP</dt><dd class="board-num">{fx(team.pp)}</dd><dd class="rk">{ordinal(ranks.pp)}</dd></div>
      <div><dt class="label">All-play</dt><dd class="board-num">{rec(team.aw, team.al, team.at)}</dd><dd class="rk">{ordinal(ranks.ap)}</dd></div>
    </dl>
    <ol class="strip" aria-label="Week by week">{strip.map((w) => {
      if (w.future) {
        const live = w.week === d.shown && now >= 0;
        return <li key={w.week} class={`cell${live ? " now" : " future"}`}>{live
          ? <Link href={`/week/${w.week}/game/${now}`} aria-label={`Week ${w.week}, in progress`}><span class="cw">{w.week}</span><span class="cr">•</span><span class="cs board-num">{fx(d.matchups[now].find((s) => s.team.id === team.id).points, 1)}</span></Link>
          : <span><span class="cw">{w.week}</span><span class="cr">·</span><span class="cs" /></span>}</li>;
      }
      if (w.bye) return <li key={w.week} class="cell"><span><span class="cw">{w.week}</span><span class="cr">BYE</span></span></li>;
      return <li key={w.week} class={`cell ${w.res}`}><Link href={`/week/${w.week}/game/${w.game}`} aria-label={`Week ${w.week}: ${w.res} ${fx(w.pts)} to ${fx(w.oppPts)} against ${w.opp?.name}`}>
        <span class="cw">{w.week}</span><span class="cr">{w.res}</span><span class="cs board-num">{fx(w.pts, 1)}</span><Avatar team={w.opp} size={20} /></Link></li>;
    })}</ol>
    {(() => {
      const o = seasonOdds.value?.teams.find((x) => x.id === team.id);
      if (!o) return null;
      // Same labels as the Odds table: 100% and Out only when the record has clinched or eliminated.
      const c = clinchStatus(team, { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: d.league.settings.playoff_teams ?? 6 });
      const out = c === "eliminated" ? false : null;
      return <Link href="/standings/odds" class="odds-row pressable" aria-label="Season odds">
        <span><b class="board-num">#{o.rank}</b> power</span><span><b class="board-num">{pctLabel(o.playoffs, c === "bye" || c === "playoffs" ? true : out)}</b> playoffs</span>
        <span><b class="board-num">{pctLabel(o.bye, c === "bye" ? true : out)}</b> bye</span><span><b class="board-num">{out === false ? "Out" : pctLabel(o.title)}</b> title</span></Link>;
    })()}
    {pick ? <p class="note">Picking {pick.finalist && !d.draft.decided ? "11th or 12th" : ordinal(pick.pick)} in {d.draft.season} as it stands{pick.holder.id !== team.id ? `. Held by ${pick.holder.name}` : ""}.</p> : null}
  </Module>;
}

const GROUPS = [["QB", "QB"], ["RB", "RB"], ["WR", "WR"], ["TE", "TE"], ["DEF", "DEF"], ["K", "K"]];
function Roster({ d, team }) {
  const r = d.rosters[team.id];
  useEffect(() => { if (r) ensurePlayers([...r.players, ...r.reserve, ...r.taxi]); }, [team.id]);
  if (!r) return null;
  const P = players.value;
  const starters = new Set(r.starters), aside = new Set([...r.reserve, ...r.taxi]);
  const active = r.players.filter((id) => !aside.has(id));
  const inj = { Questionable: "Q", Doubtful: "D", Out: "O", "Injured Reserve": "IR", IR: "IR", Suspended: "SUS", PUP: "PUP" };
  const row = (id) => { const p = P?.[id]; return <li key={id}>
    <span class={`dot${starters.has(id) ? " on" : ""}`} aria-label={starters.has(id) ? "Starting this week" : undefined} />
    <span class="rn">{p?.name ?? <span class="skeleton name-skel" />}</span>
    <span class="rt">{p?.team ?? ""}{p?.status ? <b class="inj">{inj[p.status] ?? p.status}</b> : null}</span>
  </li>; };
  // A two-way player (Travis Hunter is listed CB) is grouped by the first fantasy position that has a group.
  const slotOf = (p) => GROUPS.find(([k]) => k === p?.pos)?.[0] ?? p?.fantasy_positions?.find((fp) => GROUPS.some(([k]) => k === fp)) ?? null;
  const groups = GROUPS.map(([key, label]) => [label, active.filter((id) => slotOf(P?.[id]) === key)]).filter(([, ids]) => ids.length);
  const other = P ? active.filter((id) => !slotOf(P[id])) : active;
  return <Module title="Roster" meta={`${r.players.length} players`} id="roster">
    {!P ? <Loading label="Loading players" /> : <div class="roster">
      {groups.map(([label, ids]) => <section key={label}><h3 class="label">{label}</h3><ul>{ids.map(row)}</ul></section>)}
      {other.length ? <section><h3 class="label">Other</h3><ul>{other.map(row)}</ul></section> : null}
      {r.taxi.length ? <section><h3 class="label">Taxi</h3><ul>{r.taxi.map(row)}</ul></section> : null}
      {r.reserve.length ? <section><h3 class="label">IR</h3><ul>{r.reserve.map(row)}</ul></section> : null}
    </div>}
    <p class="note">Dots: starting this week. Injury tags from Sleeper.</p>
  </Module>;
}

function YearByYear({ H, fid }) {
  const rows = teamSeasons(H, fid);
  return <Module title="Year by year" id="years">
    <table class="htable"><caption class="sr-only">Season by season</caption><colgroup><col style="width:56px" /><col /><col style="width:18%" /><col style="width:24%" /></colgroup>
      <thead><tr><th class="l" scope="col">Year</th><th class="l" scope="col">Played as</th><th scope="col">Record</th><th scope="col">Finish</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.year}>
        <td class="l board-num yr"><Link href={`/season/${r.year}`} class="yr-link">{r.year}</Link></td>
        <td class="l">{two(r.nameThen ?? H.managers[fid].name, `${fx(r.pf, 1)} PF`)}</td>
        <td>{two(rec(r.w, r.l, r.t), pct(r.pct))}</td>
        <td>{r.live ? <span class="s">In progress</span> : <span class="finish">{r.seed ? <Shield filled={r.finish === "champion"} size={12} label={`Seed ${r.seed}`} /> : null}
          <span class={`fv ${r.finish}`}>{FINISH[r.finish] || "Missed"}</span>{r.seed ? <span class="s">#{r.seed} seed</span> : null}</span>}</td>
      </tr>)}</tbody>
    </table>
  </Module>;
}

function AllTime({ m }) {
  return <Module title="All-time" id="all-time">
    <dl class="facts four">
      <div><dt class="label">Record</dt><dd class="board-num">{rec(m.w, m.l, m.t)}</dd><dd class="rk">{pct(m.pct)}</dd></div>
      <div><dt class="label">Points</dt><dd class="board-num">{fx(m.pf, 0)}</dd><dd class="rk">{fx(m.avgPf, 1)} a game</dd></div>
      <div><dt class="label">Playoffs</dt><dd class="board-num">{m.playoffs}</dd><dd class="rk">{m.byes} bye{m.byes === 1 ? "" : "s"}</dd></div>
      <div><dt class="label">Title games</dt><dd class="board-num">{m.finals}</dd><dd class="rk">{rec(m.pw, m.pl, 0)} in playoffs</dd></div>
    </dl>
    <p class="note">Regular season, every season since 2015. Playoff record is the championship bracket.</p>
  </Module>;
}

function Rivals({ H, fid }) {
  const r = rivalsOf(H, fid);
  const line = (label, x) => x ? <li><Link href={`/rivals/${fid}/${x.b}`} class="rival pressable">
    <span class="label">{label}</span><span class="rv-name">{H.managers[x.b]?.name}</span>
    <span class="rv-rec board-num">{rec(x.all.w, x.all.l, x.all.t)}</span><ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></Link></li> : null;
  return <Module title="Rivals" id="rivals">
    <ul class="rivals">{line("Owns", r.owns)}{line("Owned by", r.ownedBy)}{line("Most played", r.mostPlayed)}</ul>
    <Link href={`/rivals?team=${fid}`} class="more-link pressable">All opponents</Link>
    <p class="note">Owns and Owned by: best and worst record against a team met at least five times.</p>
  </Module>;
}

function Trades({ H, fid }) {
  const t = H.list.find((x) => x.id === fid), max = Math.max(1, ...t.partners.map((p) => p.count));
  return <Module title="Trades" meta={`${t.trades} since 2015`} id="trades">
    <dl class="facts four">
      <div><dt class="label">Trades</dt><dd class="board-num">{t.trades}</dd><dd class="rk">{fx(t.perSeason, 1)} a year</dd></div>
      <div><dt class="label">Picks</dt><dd class="board-num">{t.picksOut}</dd><dd class="rk">out · {t.picksIn} in</dd></div>
      <div><dt class="label">Players</dt><dd class="board-num">{t.playersOut}</dd><dd class="rk">out · {t.playersIn} in</dd></div>
    </dl>
    <ul class="bars">{t.partners.slice(0, 3).map((p) => <li key={p.id}><Link href={`/team/${p.id}`} class="team-link">{H.managers[p.id]?.name}</Link>
      <span class="bar" aria-hidden="true"><i class="grow" style={{ width: `${(p.count / max) * 100}%`, "--i": t.partners.indexOf(p) }} /></span><b>{p.count}</b></li>)}</ul>
    <Link href={`/history/trades?m=${fid}`} class="more-link pressable">All trades</Link>
  </Module>;
}

function Picks({ H, fid }) {
  const rows = H.drafts.filter((d) => d.franchise === fid).sort((a, b) => b.year - a.year || a.round - b.round || a.pick - b.pick);
  return <Module title="Draft picks" meta={`${rows.length} since 2016`} id="picks">
    {!rows.length ? <Empty title="No picks recorded." /> : <table class="htable"><caption class="sr-only">Every pick this franchise made</caption><colgroup><col style="width:88px" /><col /></colgroup>
      <tbody>{rows.map((d) => <tr key={`${d.year}-${d.round}-${d.pick}`}>
        <td class={`l board-num pickno${d.round === 1 ? " gold" : ""}`}>{d.year} {d.round}.{String(d.pick).padStart(2, "0")}</td>
        <td class="l">{two(d.player.name, [d.player.pos, d.player.team].filter(Boolean).join(" · "))}</td></tr>)}</tbody></table>}
  </Module>;
}

function RecordEntries({ H, fid }) {
  const rows = teamRecords(H, fid);
  if (!rows.length) return null;
  const value = (e) => e.row.pts != null ? fx(e.row.pts) : e.row.margin != null ? fx(e.row.margin) : e.row.length != null ? `${e.row.length} games`
    : e.row.count != null ? `${e.row.count}` : e.row.pf != null && e.key.startsWith("season") ? fx(e.row.pf) : rec(e.row.w, e.row.l, e.row.t);
  const when = (r) => r.year ? `${r.year}${r.week ? ` wk ${r.week}` : ""}` : r.from ? `${r.from.year}–${r.to.year}` : r.years?.join(", ");
  return <Module title="Record book" meta={`${rows.length} top-10 entr${rows.length === 1 ? "y" : "ies"}`} id="records">
    <ul class="recl">{rows.slice(0, 8).map((e, i) => <li key={i}><Link href={`/history/records?r=${e.key}`} class="rec-line pressable">
      <span class={`rr board-num${e.rank === 1 ? " gold" : ""}`}>#{e.rank}</span><span class="rl">{e.label}<span class="s">{when(e.row)}</span></span><span class="rvv board-num">{value(e)}</span></Link></li>)}</ul>
  </Module>;
}

async function share(setNote) {
  try {
    if (navigator.share) { await navigator.share({ url: location.href, title: "NDL Central" }); return; }
    await navigator.clipboard.writeText(location.href); setNote("Link copied");
  } catch { /* dismissed */ }
}

export function TeamPage({ params }) {
  useEffect(() => { ensureHistory(); ensureForecast(); }, [league.value?.completed]);
  const [note, setNote] = useState("");
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(""), 1800); return () => clearTimeout(t); } }, [note]);
  const fid = params?.fid;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Team</h1><Empty title="Team pages are only kept for The NDL." /></>;
  if (!FRANCHISES.includes(fid)) return <><h1 class="title">No team with that id.</h1><Link href="/teams" class="button">Go to Teams</Link></>;
  const { d, H, team, m } = sources(fid);
  const name = team?.name ?? m?.name ?? fid, years = H ? H.seasons.filter((s) => s.champion === fid).map((s) => s.year).sort() : [];
  const first = H ? Math.min(...H.seasons.map((s) => s.year)) : 2015;
  return <>
    <div class="team-top"><Link href="/teams" class="back pressable"><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />Teams</Link>
      <button type="button" class="icon-btn pressable" onClick={() => share(setNote)} aria-label="Share this team">{note ? <span class="copied">{note}</span> : <Share2 size={20} strokeWidth={1.75} />}</button></div>
    <header class="hero">
      <Avatar team={team ?? m} size={72} />
      <div class="hero-who">
        <h1 class="title hero-name">{name}</h1>
        <p class="hero-sub">@{team?.username ?? m?.username}{H ? ` · Since ${first} · ${teamSeasons(H, fid).length} seasons` : ""}</p>
        {years.length ? <ul class="hero-titles" aria-label={`${years.length} title${years.length === 1 ? "" : "s"}`}>{years.map((y) => <li key={y}><Shield filled size={18} /><span class="board-num">{y}</span></li>)}</ul> : null}
      </div>
    </header>
    <div class="team-grid">
      <div class="col-main">
        {d && team ? <ThisSeason d={d} team={team} fid={fid} /> : d ? null : <Module title="This season"><Loading label="Loading this season" /></Module>}
        {H ? <><YearByYear H={H} fid={fid} /><Picks H={H} fid={fid} /></> : historyError.value ? <Failed title="Couldn't load league history." /> : <Module title="Year by year"><Loading label="Loading history" /></Module>}
      </div>
      <div class="col-side">
        {d && team ? <Roster d={d} team={team} /> : null}
        {H && m ? <><AllTime m={H.list.find((x) => x.id === fid)} /><Rivals H={H} fid={fid} /><Trades H={H} fid={fid} /><RecordEntries H={H} fid={fid} /></> : null}
      </div>
    </div>
  </>;
}
