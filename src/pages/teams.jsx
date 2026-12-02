// Teams (DESIGN.md 5.5–5.6, 11): the index as one card per franchise in standings order (sortable), and a page per
// franchise that joins this season (Sleeper) with its MFL seasons (history). Either half renders on its own if the
// other source is down.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronRight, ChevronLeft, Share2 } from "lucide-preact";
import { league, leagueError, history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE, ensureForecast, seasonOdds, liveForecast, forecastInputs, oddsBusy } from "../store.js";
import { useHashParams } from "../hash.js";
import { weekStatus, projOf } from "../live.js";
import { pctLabel } from "./odds.jsx";
import { assetLabel } from "./history.jsx";
import { clinchStatus } from "../../lib/ported/clinch.js";
import { exactMarks } from "../../scenarios.js";
import { ranksBy, teamWeeks, teamSeasons, rivalsOf, teamRecords, playerSeason, groupRanks, groupOf, pickInventory, teamMoves, tradeLedger, finishStrip, franchiseLeaders, seasonLeaders, draftRecord, withLiveSeason } from "../../derive.js";
import XWALK from "../../data/players-xwalk.json";
import { Avatar, Shield, Segments, TeamLink, rosterOf, FRANCHISES, rec, pct, fx, ordinal } from "../ui/bits.jsx";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import { people, OWNERS, OwnerLink, ownerText } from "../ui/owners.jsx";
import { franchiseOwners, yearsLabel } from "../../owners.js";
import { PlayerLink } from "../ui/playerlink.jsx";
import "./history.css";
import "./teams.css";

// MFL player id -> Sleeper player id (scripts/build-xwalk.mjs), and back.
const TO_MFL = Object.fromEntries(Object.entries(XWALK).map(([m, s]) => [s, m]));

export const TEAM_TABS = [{ href: "/teams", label: "Teams" }, { href: "/rivals", label: "Rivals" }, { href: "/players", label: "Players" }];
const FINISH = { champion: "Champion", runnerUp: "Runner-up", semifinal: "Semifinal", playoffs: "Playoffs", missed: "" };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const two = (v, s) => <><span class="v">{v}</span>{s != null ? <span class="s">{s}</span> : null}</>;

function useWide(query) {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => { const m = matchMedia(query), fn = () => set(m.matches); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); }, [query]);
  return on;
}

/** The live team (Sleeper) and the history manager for a franchise, whichever are loaded. */
function sources(fid) {
  const d = league.value, H = history.value;
  const team = d?.teams.find((t) => t.id === rosterOf(fid)) ?? null;
  return { d, H, team, m: H?.managers[fid] ?? null, all: H?.list.find((x) => x.id === fid) ?? null };
}

/** The three future drafts Sleeper trades picks in: next season and the two after. */
const futureSeasons = (d) => [1, 2, 3].map((k) => String(Number(d.league.season) + k));
const inventoryOf = (d) => pickInventory(d.tradedPicks ?? [], d.teams.map((t) => t.id), d.draftRounds ?? 4, futureSeasons(d));

/** Season odds labelled the way the Odds table labels them: 100% and Out only once clinched or eliminated (exact from
 * every result left once the schedule is loaded, else by record). */
function oddsOf(d, team) {
  const o = seasonOdds.value?.teams.find((x) => x.id === team.id);
  if (!o) return null;
  const field = d.league.settings.playoff_teams ?? 6, exact = exactMarks(d, forecastInputs.value?.schedule, field);
  const c = exact ? exact.get(team.id) : clinchStatus(team, { teams: d.teams, completed: d.completed, lastRegular: d.lastRegular, byes: 2, playoffTeams: field });
  const out = c === "eliminated" ? false : null;
  return { rank: o.rank, playoffs: pctLabel(o.playoffs, c === "bye" || c === "playoffs" ? true : out), bye: pctLabel(o.bye, c === "bye" ? true : out), title: out === false ? "Out" : pctLabel(o.title) };
}

// ---- Index ----
// One stacked list (DESIGN.md 11, Fable's design). The sort is a lens: every lens keeps the row skeleton (place,
// avatar, team, supporting cells, one lead value on the right) and swaps what the cells hold. The lead is the sort key.

const p3 = (x) => x == null ? "—" : x.toFixed(3).replace(/^0/, "");
const dash = rec;
const nil = (v) => v === "Out" || v === 0 || v === "—" || v == null;
const Cell = ({ cls = "", v, children }) => <span class={`ti-cell ${cls}`}><span class={`v${nil(v) ? " nil" : ""}`}>{v ?? "—"}</span>{children}</span>;
const Bar = ({ pct, mid }) => <span class={`bar${mid ? " mid" : ""}`}><i style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} /></span>;
const Ticks = ({ rounds }) => <span class="ticks">{rounds.flatMap((n, r) => Array.from({ length: n }, (_, k) => <i key={`${r}-${k}`} class={r === 0 ? "r1" : ""} />))}</span>;
const Shields = ({ n, size }) => n ? <span class="shields">{Array.from({ length: n }, (_, i) => <Shield key={i} filled size={size} />)}</span> : null;

/** Everything a row can show for one franchise, from whichever sources have loaded. */
function teamRow(fid, d, H, inv) {
  const s = sources(fid), team = s.team, all = s.all;
  const o = team ? seasonOdds.value?.teams.find((x) => x.id === team.id) : null;
  const labels = team && d ? oddsOf(d, team) : null;
  const game = team && d ? d.matchups.find((g) => g.some((x) => x.team.id === team.id)) : null;
  const me = game?.find((x) => x.team.id === team.id), opp = game?.find((x) => x !== me);
  const done = H ? H.seasons.filter((x) => !x.live) : [];
  const held = team && inv ? inv[team.id].held : null;
  const seasons = d ? futureSeasons(d) : [];
  const per = held ? seasons.map((y) => ({ y, r: Array.from({ length: d.draftRounds ?? 4 }, (_, i) => held.filter((p) => p.season === y && p.round === i + 1).length) })) : null;
  return { fid, team, m: s.m, all, name: team?.name ?? s.m?.name ?? fid, user: team?.username ?? s.m?.username ?? "",
    last5: team && d ? teamWeeks(d.weeks, team.id).filter((w) => !w.bye).slice(-5) : [],
    pfRank: team && d ? ranksBy(d.teams, "pf")[team.id] : null,
    power: o?.power ?? null, powerRank: o?.rank ?? null, playoffP: o?.playoffs ?? null, labels,
    opp: opp ?? null, me: me ?? null,
    won: done.filter((x) => x.champion === fid).map((x) => x.year).sort(), lost: done.filter((x) => x.runnerUp === fid).map((x) => x.year).sort(),
    per, nPicks: held?.length ?? null, firsts: held ? held.filter((p) => p.round === 1).length : null };
}

const streakOf = (t) => { const m = /^(\d+)([WLT])$/.exec(t?.streak ?? ""); return m ? { res: m[2], label: `${m[2]}${m[1]}` } : null; };
const Pips = ({ weeks }) => <span class="pips" aria-label={`Last ${weeks.length}: ${weeks.map((w) => w.res).join(" ")}`}>{weeks.map((w) => <i key={w.week} class={w.res} />)}</span>;
const Streak = ({ team }) => { const s = streakOf(team); return s ? <span class={`streak ${s.res}`}>{s.label}</span> : null; };

const LENSES = {
  standings: {
    label: "Standings", needs: "league", note: "Bylaw order: win %, head-to-head, points, all-play.",
    meta: (d) => d ? `Through week ${d.completed}${weekStatus(d) === "live" ? ` · week ${d.shown} live` : ""}` : "",
    key: (r) => [r.team?.rank ?? 99], cut: (r, d) => r.team?.rank === (d?.league.settings.playoff_teams ?? 6), cutLabel: "Playoff line",
    cols: (d) => [["PF", "d"], ["Last 5", "d l"], [d ? `Week ${d.shown}` : "This week", "d l"], ["Playoffs", ""], ["Record", "h-lead"]],
    sub: (r) => r.team ? <><Pips weeks={r.last5} /><Streak team={r.team} /></> : null,
    cells: (r, d) => [
      <Cell key="pf" cls="d" v={r.team ? fx(r.team.pf, 0) : null}>{r.pfRank ? <span class="s">{ordinal(r.pfRank)}</span> : null}</Cell>,
      <span key="f5" class="ti-cell d form-cell"><span class="form5">{r.last5.map((w) => <i key={w.week} class={w.res}>{w.res}</i>)}</span><Streak team={r.team} /></span>,
      <span key="wk" class="ti-cell d">{r.opp ? <span class="ti-wk"><Avatar team={r.opp.team} size={24} /><span class="wk-opp">{r.opp.team.name}</span>
        {weekStatus(d) === "soon" ? null : <span class={`wk-score${r.me.points > r.opp.points ? " up" : ""}`}><b>{fx(r.me.points, 1)}</b>–{fx(r.opp.points, 1)}</span>}</span> : null}</span>,
      <Cell key="po" cls="aux meter" v={r.labels?.playoffs}><Bar pct={r.labels?.playoffs === "Out" ? 0 : r.labels?.playoffs === "100%" ? 100 : (r.playoffP ?? 0) * 100} /></Cell>,
      <Cell key="lead" cls="ti-lead" v={r.team ? dash(r.team.w, r.team.l, r.team.t) : null}>{r.team ? <span class="s">{p3(r.team.pct)}</span> : null}</Cell>,
    ],
  },
  power: {
    label: "Power", needs: "league", note: "Power: expected points a week. Odds from 5,000 simulated seasons.",
    meta: () => "5,000 simulated seasons",
    key: (r) => [r.powerRank ?? 99, r.team?.rank ?? 99],
    cols: () => [["Record", "d"], ["Playoffs", "d"], ["Bye", "d"], ["Title", ""], ["", "d"], ["Power", "h-lead"]],
    sub: (r) => r.team ? <><b>{dash(r.team.w, r.team.l, r.team.t)}</b><span>{ordinal(r.team.rank)}</span></> : null,
    cells: (r, d, ctx) => [
      <Cell key="rec" cls="d" v={r.team ? dash(r.team.w, r.team.l, r.team.t) : null}>{r.team ? <span class="s">{ordinal(r.team.rank)}</span> : null}</Cell>,
      <Cell key="po" cls="d" v={r.labels?.playoffs} />, <Cell key="bye" cls="d" v={r.labels?.bye} />, <Cell key="ti" cls="aux" v={r.labels?.title} />,
      <span key="bar" class="ti-cell d meter"><Bar pct={r.power != null ? (r.power / ctx.maxPower) * 100 : 0} /></span>,
      <Cell key="lead" cls="ti-lead" v={r.power != null ? fx(r.power, 1) : null} />,
    ],
  },
  alltime: {
    label: "All-time", needs: "history", note: "Regular-season win % since 2015. The tick marks .500.",
    meta: (d, H) => H ? `Regular season, ${Math.min(...H.seasons.map((s) => s.year))}–${Math.max(...H.seasons.map((s) => s.year))}` : "",
    key: (r) => [-(r.all?.pct ?? 0), -r.won.length],
    cols: () => [["Record", "d"], ["Titles", "d l"], ["Finals", "d"], ["Playoffs", ""], ["", "d"], ["Win %", "h-lead"]],
    sub: (r) => r.all ? <><b>{dash(r.all.w, r.all.l, r.all.t)}</b><Shields n={r.won.length} size={10} /></> : null,
    cells: (r) => [
      <Cell key="rec" cls="d" v={r.all ? dash(r.all.w, r.all.l, r.all.t) : null} />,
      <span key="ti" class="ti-cell d l">{r.won.length ? <Shields n={r.won.length} size={14} /> : <span class="v nil">0</span>}</span>,
      <Cell key="fin" cls="d" v={r.all?.finals} />, <Cell key="po" cls="aux" v={r.all?.playoffs} />,
      <span key="bar" class="ti-cell d meter"><Bar pct={(r.all?.pct ?? 0) * 100} mid /></span>,
      <Cell key="lead" cls="ti-lead" v={r.all ? p3(r.all.pct) : null} />,
    ],
  },
  titles: {
    label: "Titles", needs: "history", note: "Gold plate: won the title. Outline: lost the final.",
    meta: (d, H) => H ? `${H.seasons.filter((s) => !s.live).length} finished seasons` : "",
    key: (r) => [-r.won.length, -(r.all?.finals ?? 0), -(r.all?.pct ?? 0)],
    cut: (r, d, next) => r.won.length > 0 && next && next.won.length === 0, cutLabel: "No titles yet",
    cols: () => [["Won", "d l"], ["Lost the final", "d l"], ["Playoffs", "d"], ["Finals", ""], ["Titles", "h-lead"]],
    sub: (r) => r.won.length + r.lost.length ? <span class="yrs">{r.won.map((y) => <span key={y} class="yr won">{y}</span>)}{r.lost.map((y) => <span key={y} class="yr lost">{y}</span>)}</span> : <span>—</span>,
    cells: (r) => [
      <span key="won" class="ti-cell d l"><span class="yrs">{r.won.length ? r.won.map((y) => <span key={y} class="yr won">{y}</span>) : <span class="v nil">—</span>}</span></span>,
      <span key="lost" class="ti-cell d l"><span class="yrs">{r.lost.length ? r.lost.map((y) => <span key={y} class="yr lost">{y}</span>) : <span class="v nil">—</span>}</span></span>,
      <Cell key="po" cls="d" v={r.all?.playoffs} />, <Cell key="fin" cls="aux" v={r.all?.finals} />,
      <Cell key="lead" cls="ti-lead" v={r.all ? r.won.length : null} />,
    ],
  },
  picks: {
    label: "Picks", needs: "league", note: "Picks held for the next three drafts. Gold tick: a first-rounder.",
    meta: (d) => d ? `${futureSeasons(d)[0]}–${futureSeasons(d)[2]} drafts, ${d.draftRounds ?? 4} rounds` : "",
    key: (r) => [-(r.nPicks ?? 0), -(r.firsts ?? 0), r.team?.rank ?? 99],
    cols: (d) => [...(d ? futureSeasons(d) : ["", "", ""]).map((y) => [y, "d l"]), ["Firsts", ""], ["Picks", "h-lead"]],
    sub: (r) => r.per ? r.per.map((p) => <span key={p.y} class="kv"><i>’{p.y.slice(2)}</i><b>{p.r.reduce((a, b) => a + b, 0)}</b></span>) : null,
    cells: (r) => [
      ...(r.per ?? [{ y: "a", r: [] }, { y: "b", r: [] }, { y: "c", r: [] }]).map((p) => { const n = p.r.reduce((a, b) => a + b, 0);
        return <span key={p.y} class="ti-cell d row"><span class={`v${n ? "" : " nil"}`}>{r.per ? n : "—"}</span><Ticks rounds={p.r} /></span>; }),
      <Cell key="r1" cls="aux" v={r.firsts} />, <Cell key="lead" cls="ti-lead" v={r.nPicks} />,
    ],
  },
};

export function TeamsIndex() {
  useEffect(() => { ensureHistory(); ensureForecast(); }, [league.value?.completed]);
  const [params, setParams] = useHashParams();
  const sort = LENSES[params.get("sort")] ? params.get("sort") : "standings";
  const L = LENSES[sort];
  const d = league.value, H = history.value;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Teams</h1><Empty title="Team pages are only kept for The NDL." /></>;
  const inv = d ? inventoryOf(d) : null;
  const rows = FRANCHISES.map((fid) => teamRow(fid, d, H, inv));
  rows.sort((a, b) => { const x = L.key(a), y = L.key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
  const ctx = { maxPower: Math.max(1, ...rows.map((r) => r.power ?? 0)) };
  const missing = L.needs === "league" ? !d && (leagueError.value ? "Couldn't reach Sleeper." : null) : !H && (historyError.value ? "Couldn't load league history." : null);
  const loading = L.needs === "league" ? !d : !H;
  // Power ranks on the simulated odds, which arrive after the league: hold it until they do, as the Odds page does.
  const over = d && d.completed >= d.lastRegular;
  const oddsWait = sort === "power" && d && !seasonOdds.value;
  return <>
    <h1 class="title">Teams</h1>
    <div class="subnav"><Segments items={TEAM_TABS} label="Team views" /></div>
    <div class="lens" role="group" aria-label="Sort teams">
      {Object.entries(LENSES).map(([k, l]) => <button key={k} type="button" class="lens-tab pressable" aria-pressed={k === sort} onClick={() => setParams(k === "standings" ? {} : { sort: k })}>{l.label}</button>)}
      <span class="lens-meta">{L.meta(d, H)}</span>
    </div>
    {missing ? <Failed title={missing} /> : loading ? <Loading label="Loading teams" />
      : oddsWait ? (over ? <Empty title="The regular season is over.">Power and odds run while there are regular-season weeks left.</Empty>
        : forecastInputs.value && !oddsBusy.value ? <Empty title="Odds aren't available right now.">Sleeper's projections didn't cover every team for the weeks left.</Empty>
        : <Loading label="Running the season" />)
      : <ul class="ti" data-sort={sort}>
      <li class="ti-cols" aria-hidden="true"><span class="h-team">Team</span>{L.cols(d).map(([h, c], i) => <span key={i} class={c}>{h}{c === "h-lead" ? " ↓" : ""}</span>)}</li>
      {rows.map((r, i) => <Fragment key={r.fid}>
        <li><Link href={`/team/${r.fid}`} class="ti-row pressable">
          <span class="ti-pos board-num">{i + 1}</span>
          <span class="ti-av xs"><Avatar team={r.team ?? r.m} size={32} /></span><span class="ti-av sm"><Avatar team={r.team ?? r.m} size={36} /></span><span class="ti-av lg"><Avatar team={r.team ?? r.m} size={44} /></span>
          <span class="ti-who"><span class="ti-name">{r.name}</span><span class="ti-sub user">@{r.user}</span><span class="ti-sub by-lens">{L.sub(r)}</span></span>
          {L.cells(r, d, ctx)}
        </Link></li>
        {L.cut?.(r, d, rows[i + 1]) ? <li class="ti-cut" aria-hidden="true"><span>{L.cutLabel}</span></li> : null}
      </Fragment>)}
    </ul>}
    <p class="note">{L.note}</p>
  </>;
}

// ---- Team page modules ----

function ThisSeason({ d, team }) {
  const ranks = { rec: team.rank, pf: ranksBy(d.teams, "pf")[team.id], pp: ranksBy(d.teams, "pp")[team.id], ap: ranksBy(d.teams, "allPct")[team.id] };
  const weeks = teamWeeks(d.weeks, team.id);
  const now = d.matchups.findIndex((g) => g.some((s) => s.team.id === team.id));
  const pick = d.draft.rows.find((r) => r.team.id === team.id);
  const strip = [...weeks, ...Array.from({ length: Math.max(0, d.lastRegular - weeks.length) }, (_, i) => ({ week: weeks.length + i + 1, future: true }))];
  const odds = oddsOf(d, team);
  const luck = team.games ? team.w + team.t / 2 - (team.allPct ?? 0) * team.games : null;
  const budget = d.league.settings.waiver_budget ?? 0;
  return <Module title={`${d.league.season} season`} meta={d.completed ? `Through week ${d.completed}` : "No weeks final"} id="season">
    {now >= 0 ? <ThisWeek d={d} team={team} game={now} /> : null}
    <dl class="facts four">
      <div><dt class="label">Record</dt><dd class="board-num">{rec(team.w, team.l, team.t)}</dd><dd class="rk">{ranks.rec ? ordinal(ranks.rec) : "—"}</dd></div>
      <div><dt class="label">PF</dt><dd class="board-num">{fx(team.pf)}</dd><dd class="rk">{ordinal(ranks.pf)}</dd></div>
      <div><dt class="label">PP</dt><dd class="board-num">{fx(team.pp)}</dd><dd class="rk">{ordinal(ranks.pp)}</dd></div>
      <div><dt class="label">All-play</dt><dd class="board-num">{rec(team.aw, team.al, team.at)}</dd><dd class="rk">{ordinal(ranks.ap)}</dd></div>
      <div><dt class="label">Streak</dt><dd class="board-num">{team.streak || "—"}</dd></div>
      <div><dt class="label">Luck</dt><dd class="board-num">{luck == null ? "—" : `${luck >= 0 ? "+" : ""}${fx(luck, 1)}`}</dd><dd class="rk">wins vs all-play</dd></div>
      <div><dt class="label">Lineups</dt><dd class="board-num">{team.eff ? `${Math.round(team.eff * 100)}%` : "—"}</dd><dd class="rk">of PP scored</dd></div>
      <div><dt class="label">FAAB</dt><dd class="board-num">${team.faab}</dd><dd class="rk">of ${budget} left</dd></div>
    </dl>
    <ol class="strip" aria-label="Week by week">{strip.map((w) => {
      if (w.future) {
        const live = w.week === d.shown && now >= 0, soon = weekStatus(d) === "soon";
        return <li key={w.week} class={`cell${live ? " now" : " future"}`}>{live
          ? <Link href={`/week/${w.week}/game/${now}`} aria-label={`Week ${w.week}, ${soon ? "not started" : "in progress"}`}><span class="cw">{w.week}</span><span class="cr">•</span><span class="cs board-num">{soon ? null : fx(d.matchups[now].find((s) => s.team.id === team.id).points, 1)}</span></Link>
          : <span><span class="cw">{w.week}</span><span class="cr">·</span><span class="cs" /></span>}</li>;
      }
      if (w.bye) return <li key={w.week} class="cell"><span><span class="cw">{w.week}</span><span class="cr">BYE</span></span></li>;
      return <li key={w.week} class={`cell ${w.res}`}><Link href={`/week/${w.week}/game/${w.game}`} aria-label={`Week ${w.week}: ${w.res} ${fx(w.pts)} to ${fx(w.oppPts)} against ${w.opp?.name}`}>
        <span class="cw">{w.week}</span><span class="cr">{w.res}</span><span class="cs board-num">{fx(w.pts, 1)}</span><Avatar team={w.opp} size={20} /></Link></li>;
    })}</ol>
    {odds ? <Link href="/standings/odds" class="odds-row pressable" aria-label="Season odds">
      <span><b class="board-num">#{odds.rank}</b> power</span><span><b class="board-num">{odds.playoffs}</b> playoffs</span>
      <span><b class="board-num">{odds.bye}</b> bye</span><span><b class="board-num">{odds.title}</b> title</span></Link> : null}
    <p class="note">Luck: wins above what the all-play record predicts. Lineups: points scored over the best possible lineups.
      {pick ? ` Picking ${pick.finalist && !d.draft.decided ? "11th or 12th" : ordinal(pick.pick)} in ${d.draft.season} as it stands${pick.holder.id !== team.id ? `, held by ${pick.holder.name}` : ""}.` : ""}</p>
  </Module>;
}

function ThisWeek({ d, team, game }) {
  const g = d.matchups[game], k = g.findIndex((s) => s.team.id === team.id), me = g[k], opp = g[1 - k];
  if (!opp) return null;
  const status = weekStatus(d), f = liveForecast.value?.[game], win = f?.win?.[k];
  // Before kickoff both scores are 0, so the card shows each side's projected final (nothing until they load).
  const proj = status === "soon" && f ? [k, 1 - k].map((i) => projOf(f.sides[i])) : null, projected = !!proj?.every((x) => x != null);
  return <Link href={`/week/${d.shown}/game/${game}`} class="this-week pressable">
    <span class="label">Week {d.shown}{status === "final" ? " · final" : projected ? " · projected" : ""}</span>
    <span class="tw-opp"><Avatar team={opp.team} size={24} /><span class="tw-name">vs {opp.team.name}</span></span>
    {status !== "soon" ? <span class="tw-score board-num">{fx(me.points, 1)}<i>–</i>{fx(opp.points, 1)}</span>
      : projected ? <span class="tw-score proj board-num">{fx(proj[0], 1)}<i>–</i>{fx(proj[1], 1)}</span> : <span />}
    {d.inProgress && win != null ? <span class="tw-win"><b class="board-num">{pctLabel(win)}</b> to win</span> : <span />}
  </Link>;
}

const GROUPS = ["QB", "RB", "WR", "TE", "K", "DEF"];
function Roster({ d, team, drafted }) {
  const r = d.rosters[team.id];
  useEffect(() => { if (r) ensurePlayers([...r.players, ...r.reserve, ...r.taxi]); }, [team.id]);
  if (!r) return null;
  const P = players.value;
  const season = playerSeason(d.weeks, team.id);
  // Ranks need every team's past starters placed in a group; until the player list has them all, none are shown.
  const known = P && Object.values(d.weeks).flat(2).every((s) => s.starters.every((x) => !x.id || x.id === "0" || x.id in P));
  const ranks = known ? groupRanks(d.weeks, d.teams.map((t) => t.id), P)[team.id] : null;
  const starters = new Set(r.starters), aside = new Set([...r.reserve, ...r.taxi]);
  const active = r.players.filter((id) => !aside.has(id));
  const inj = { Questionable: "Q", Doubtful: "D", Out: "O", "Injured Reserve": "IR", IR: "IR", Suspended: "SUS", PUP: "PUP" };
  const byPts = (a, b) => (season[b]?.points ?? -1) - (season[a]?.points ?? -1);
  const row = (id) => { const p = P?.[id], s = season[id]; return <li key={id}>
    <span class={`dot${starters.has(id) ? " on" : ""}`} aria-label={starters.has(id) ? "Starting this week" : undefined} />
    <span class="rn">{p ? <><span class="rn-v"><PlayerLink sid={id}>{p.name}</PlayerLink>{p.status ? <b class="inj">{inj[p.status] ?? p.status}</b> : null}</span>
      <span class="rn-s">{[p.team || "FA", p.age ? `${p.age} yrs` : null, drafted?.[id] ? `drafted ${drafted[id]}` : null].filter(Boolean).join(" · ")}</span></> : <span class="skeleton name-skel" />}</span>
    <span class="rp board-num">{s ? fx(s.points, 1) : "—"}</span><span class="rg">{s ? fx(s.ppg, 1) : "—"}</span><span class="rg">{s ? s.starts : "—"}</span>
  </li>; };
  const groups = GROUPS.map((g) => [g, active.filter((id) => groupOf(P?.[id]) === g).sort(byPts)]).filter(([, ids]) => ids.length);
  const other = P ? active.filter((id) => !groupOf(P[id])) : active;
  return <Module title="Roster" meta={`${r.players.length} players`} id="roster">
    {!P ? <Loading label="Loading players" /> : <div class="roster">
      <div class="roster-head" aria-hidden="true"><span /><span /><span>Pts</span><span>PPG</span><span>GS</span></div>
      {groups.map(([g, ids]) => <section key={g}>
        <h3 class="rg-h"><span class="label">{g}</span>{ranks?.[g] && d.completed ? <span class="rg-rank">{fx(ranks[g].points, 0)} started · <b>{ordinal(ranks[g].rank)}</b></span> : null}</h3>
        <ul>{ids.map(row)}</ul></section>)}
      {other.length ? <section><h3 class="rg-h"><span class="label">Other</span></h3><ul>{other.map(row)}</ul></section> : null}
      {r.taxi.length ? <section><h3 class="rg-h"><span class="label">Taxi</span></h3><ul>{r.taxi.map(row)}</ul></section> : null}
      {r.reserve.length ? <section><h3 class="rg-h"><span class="label">IR</span></h3><ul>{r.reserve.map(row)}</ul></section> : null}
    </div>}
    <p class="note">Pts: points while on this roster this season, bench included; PPG: per game he scored in (byes and injured weeks left out); GS: games started. Group lines: points this team started at the position, and its rank of 12. Dots: starting this week. Drafted: picked by this franchise in its rookie draft.</p>
  </Module>;
}

function Capital({ d, team }) {
  const seasons = futureSeasons(d), rounds = d.draftRounds ?? 4;
  const inv = inventoryOf(d)[team.id];
  const byId = d.byId;
  const slot = (from) => { const r = d.draft.rows.find((x) => x.team.id === from); return r ? (r.finalist && !d.draft.decided ? "11–12" : `#${r.pick}`) : null; };
  const order = (a, b) => a.season - b.season || a.round - b.round;
  const extra = inv.held.filter((p) => p.from !== team.id).sort(order), away = [...inv.away].sort(order);
  const label = (p, orig) => `${p.season} R${p.round}${p.season === seasons[0] && p.round === 1 && slot(orig) ? ` ${slot(orig)}` : ""}`;
  return <Module title="Draft capital" meta={`${plural(inv.held.length, "pick")} · ${plural(inv.held.filter((p) => p.round === 1).length, "first")}`} id="capital">
    <table class="cap"><caption class="sr-only">Picks held by season and round</caption>
      <thead><tr><th scope="col" class="l">Draft</th>{Array.from({ length: rounds }, (_, i) => <th key={i} scope="col">R{i + 1}</th>)}</tr></thead>
      <tbody>{seasons.map((s) => <tr key={s}><th scope="row" class="l board-num">{s}</th>{Array.from({ length: rounds }, (_, i) => {
        const here = inv.held.filter((p) => p.season === s && p.round === i + 1), got = here.filter((p) => p.from !== team.id);
        return <td key={i} class={here.length === 0 ? "none" : here.length > 1 ? "plus" : ""}>
          <b class="board-num">{here.length}</b>
          {got.length ? <span class="cap-from">{got.map((p) => <Avatar key={p.from} team={byId[p.from]} size={16} />)}</span> : null}
        </td>;
      })}</tr>)}</tbody>
    </table>
    {extra.length || away.length ? <ul class="cap-list">
      {extra.map((p) => <li key={`in-${p.season}-${p.round}-${p.from}`}><span class="cap-tag in">In</span><span class="board-num">{label(p, p.from)}</span><span class="cap-who">from <TeamLink team={byId[p.from]} /></span></li>)}
      {away.map((p) => <li key={`out-${p.season}-${p.round}`}><span class="cap-tag out">Out</span><span class="board-num">{label(p, team.id)}</span><span class="cap-who">to <TeamLink team={byId[p.to]} /></span></li>)}
    </ul> : <p class="note">Every pick is its own; none traded.</p>}
    <p class="note">Picks held in each draft, from Sleeper's traded picks; avatars are the original teams of picks acquired. {seasons[0]} round-1 slots are the draft race as it stands.</p>
  </Module>;
}

function Moves({ d, team, H }) {
  const [all, setAll] = useState(false);
  const m = teamMoves(H.moves ?? [], team.id, d.weeks);
  const ids = [...new Set(m.rows.flatMap((x) => [...x.adds, ...x.drops]))];
  useEffect(() => { if (ids.length) ensurePlayers(ids); }, [team.id, ids.length]);
  const P = players.value, name = (id) => P?.[id]?.name ?? "…";
  const shown = all ? m.rows : m.rows.slice(0, 8);
  return <Module title="Moves" meta={`${m.rows.length} this season`} id="moves">
    <dl class="facts four">
      <div><dt class="label">FAAB spent</dt><dd class="board-num">${m.faabSpent}</dd></div>
      <div><dt class="label">Claims</dt><dd class="board-num">{m.claims}</dd></div>
      <div><dt class="label">Adds</dt><dd class="board-num">{m.adds}</dd></div>
      <div><dt class="label">Best pickup</dt><dd class="best">{m.best ? <>{name(m.best.id)}<span class="rk">{fx(m.best.pts, 1)} pts in {m.best.games} wk{m.best.games === 1 ? "" : "s"}</span></> : "—"}</dd></div>
    </dl>
    {!m.rows.length ? <Empty title="No waiver or free-agent moves yet." /> : <table class="htable moves-t"><caption class="sr-only">Waiver and free-agent moves</caption>
      <colgroup><col style="width:44px" /><col /><col /><col style="width:52px" /></colgroup>
      <thead><tr><th class="l" scope="col">Wk</th><th class="l" scope="col">Added</th><th class="l" scope="col">Dropped</th><th scope="col">Bid</th></tr></thead>
      <tbody>{shown.map((x, i) => {
        const pts = x.since.reduce((s, y) => s + y.pts, 0), played = x.since.some((y) => y.games);
        return <tr key={`${x.ts}-${i}`}>
          <td class="l board-num">{x.week ?? "—"}</td>
          <td class="l">{x.adds.length ? two(x.adds.map(name).join(", "), played ? `${fx(pts, 1)} pts since` : x.type === "commissioner" ? "Commissioner" : null) : <span class="s">—</span>}</td>
          <td class="l"><span class="v dim">{x.drops.length ? x.drops.map(name).join(", ") : "—"}</span></td>
          <td class="board-num">{x.bid != null ? `$${x.bid}` : <span class="s">{x.type === "free_agent" ? "FA" : "—"}</span>}</td>
        </tr>;
      })}</tbody></table>}
    {m.rows.length > shown.length ? <button type="button" class="more pressable" onClick={() => setAll(true)}>Show all {m.rows.length}</button> : null}
    <p class="note">Waiver claims (with bids), free-agent pickups and commissioner moves from Sleeper. Points since: scored for this roster from the week of the move, bench included.</p>
  </Module>;
}

function YearByYear({ H, fid }) {
  const rows = teamSeasons(H, fid), strip = finishStrip(H, fid);
  const pfRank = Object.fromEntries(strip.map((s) => [s.year, s.pfRank]));
  const handed = (OWNERS.franchises[fid] ?? []).length > 1;
  const tag = (s) => s.finish === "champion" ? <Shield filled size={14} label="Champion" /> : s.finish === "runnerUp" ? "2nd" : s.finish === "semifinal" ? "SF" : s.seed ? `#${s.seed}` : "—";
  return <Module title="Year by year" id="years">
    <ol class="finishes" aria-label="Finish each season">{strip.map((s) => <li key={s.year} class={`fin ${s.finish ?? "missed"}`}>
      <Link href={`/season/${s.year}`} aria-label={`${s.year}: ${FINISH[s.finish] || "Missed the playoffs"}`}><span class="fy">'{String(s.year).slice(2)}</span><span class="ft">{tag(s)}</span></Link></li>)}</ol>
    <table class="htable"><caption class="sr-only">Season by season</caption><colgroup><col style="width:56px" /><col /><col style="width:18%" /><col style="width:24%" /></colgroup>
      <thead><tr><th class="l" scope="col">Year</th><th class="l" scope="col">Played as</th><th scope="col">Record</th><th scope="col">Finish</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.year}>
        <td class="l board-num yr"><Link href={`/season/${r.year}`} class="yr-link">{r.year}</Link></td>
        <td class="l">{two(r.nameThen ?? H.managers[fid].name, `${handed ? `${ownerText(fid, r.year)} · ` : ""}${fx(r.pf, 1)} PF${pfRank[r.year] ? ` · ${ordinal(pfRank[r.year])}` : ""}`)}</td>
        <td>{two(rec(r.w, r.l, r.t), pct(r.pct))}</td>
        <td>{r.live ? <span class="s">In progress</span> : <span class="finish">{r.seed ? <Shield filled={r.finish === "champion"} size={12} label={`Seed ${r.seed}`} /> : null}
          <span class={`fv ${r.finish}`}>{FINISH[r.finish] || "Missed"}</span>{r.seed ? <span class="s">#{r.seed} seed</span> : null}</span>}</td>
      </tr>)}</tbody>
    </table>
    <p class="note">Strip: each finished season's playoff seed, or SF, 2nd and a shield for a title. PF rank is among that season's teams.</p>
  </Module>;
}

/** Who has run this franchise, in order, with each owner's record, playoff trips and titles here. */
function Owners({ H, fid }) {
  const rows = franchiseOwners(H, OWNERS, fid);
  return <Module title="Owners" meta={`${rows.length} owners`} id="owners">
    <table class="htable"><caption class="sr-only">Owners of this franchise</caption><colgroup><col /><col style="width:22%" /><col style="width:22%" /><col style="width:16%" /></colgroup>
      <thead><tr><th class="l" scope="col">Owner</th><th scope="col">Seasons</th><th scope="col">Record</th><th scope="col">Titles</th></tr></thead>
      <tbody>{[...rows].reverse().map((s) => <tr key={s.from}>
        <td class="l"><span class="v">{s.owners.map((p, i) => <Fragment key={p}>{i ? " & " : ""}<OwnerLink pid={p} /></Fragment>)}</span>
          <span class="s">{[s.to == null ? "Current" : null,
            s.handover?.inherited ? `inherited ${rec(s.handover.inherited.w, s.handover.inherited.l, s.handover.inherited.t)}` : null].filter(Boolean).join(" · ") || null}</span></td>
        <td class="board-num">{yearsLabel(s.from, s.to)}</td>
        <td><span class="v">{s.seasons ? rec(s.w, s.l, s.t) : s.live ? rec(s.live.w, s.live.l, s.live.t) : "—"}</span><span class="s">{s.seasons ? `${s.playoffs} playoff${s.playoffs === 1 ? "" : "s"}` : s.live ? "so far" : null}</span></td>
        <td>{s.titleYears.length ? <span class="title-n"><b class="board-num">{s.titleYears.length}</b><Shield filled size={12} /></span> : <span class="muted">0</span>}</td>
      </tr>)}</tbody></table>
    <p class="note">Regular-season records with this franchise, this season so far included. Inherited: the team's record the year before.</p>
  </Module>;
}

function Rivals({ H, fid }) {
  const r = rivalsOf(H, fid);
  const line = (label, x) => x ? <li><Link href={`/rivals/${fid}/${x.b}`} class="rival pressable">
    <span class="label">{label}</span><span class="rv-name">{H.managers[x.b]?.name}</span>
    <span class="rv-rec board-num">{rec(x.all.w, x.all.l, x.all.t)}</span><ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></Link></li> : null;
  const rows = [...r.all].sort((a, b) => b.pct - a.pct || b.games - a.games);
  return <Module title="Rivals" meta={`${rows.length} opponents`} id="rivals">
    <ul class="rivals">{line("Owns", r.owns)}{line("Owned by", r.ownedBy)}{line("Most played", r.mostPlayed)}</ul>
    <table class="htable opp-t"><caption class="sr-only">Record against every opponent</caption>
      <colgroup><col /><col style="width:22%" /><col style="width:18%" /><col style="width:22%" /></colgroup>
      <thead><tr><th class="l" scope="col">Opponent</th><th scope="col">Record</th><th scope="col">Playoffs</th><th scope="col">Last</th></tr></thead>
      <tbody>{rows.map((x) => { const last = x.log[0]; return <tr key={x.b}>
        <td class="l"><Link href={`/rivals/${fid}/${x.b}`} class="opp-link"><span class="v">{H.managers[x.b]?.name}</span></Link></td>
        <td>{two(rec(x.all.w, x.all.l, x.all.t), pct(x.pct))}</td>
        <td>{x.playoff.w + x.playoff.l + x.playoff.t ? rec(x.playoff.w, x.playoff.l, x.playoff.t) : <span class="s">—</span>}</td>
        <td>{last ? two(<span class={`res ${last.res}`}>{last.res}</span>, `${last.year}${last.kind !== "R" ? " playoffs" : ` wk ${last.week}`}`) : "—"}</td>
      </tr>; })}</tbody></table>
    <p class="note">Owns and Owned by: best and worst record against a team met at least five times. Records include the playoffs.</p>
  </Module>;
}

function Trades({ H, fid }) {
  const t = H.list.find((x) => x.id === fid), max = Math.max(1, ...t.partners.map((p) => p.count));
  const ledger = tradeLedger(H, fid, 5);
  const sleeperIds = [...new Set(ledger.flatMap((x) => [...x.got, ...x.sent]).filter((x) => x.sleeper).map((x) => x.sleeper))];
  useEffect(() => { if (sleeperIds.length) ensurePlayers(sleeperIds); }, [fid, sleeperIds.length]);
  players.value; // subscribe: Sleeper player names fill in when they arrive
  const list = (assets, giver) => assets.length ? assets.map((x) => assetLabel(H, x, giver)).join(", ") : "Nothing";
  return <Module title="Trades" meta={`${t.trades} since 2015`} id="trades">
    <dl class="facts four">
      <div><dt class="label">Trades</dt><dd class="board-num">{t.trades}</dd><dd class="rk">{fx(t.perSeason, 1)} a year</dd></div>
      <div><dt class="label">Picks</dt><dd class="board-num">{t.picksOut}</dd><dd class="rk">out · {t.picksIn} in</dd></div>
      <div><dt class="label">Players</dt><dd class="board-num">{t.playersOut}</dd><dd class="rk">out · {t.playersIn} in</dd></div>
    </dl>
    <ul class="bars">{t.partners.slice(0, 3).map((p, i) => <li key={p.id}><Link href={`/team/${p.id}`} class="team-link">{H.managers[p.id]?.name}</Link>
      <span class="bar" aria-hidden="true"><i class="grow" style={{ width: `${(p.count / max) * 100}%`, "--i": i }} /></span><b>{p.count}</b></li>)}</ul>
    {ledger.length ? <><h3 class="label sub-h">Latest trades</h3><ol class="tlog">{ledger.map((x, i) => <li key={`${x.ts}-${i}`}>
      <span class="tdate label">{new Date(x.ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })} · with <Link href={`/team/${x.partner}`} class="team-link">{H.managers[x.partner]?.name}</Link></span>
      <div class="tsides">
        <div class="tside"><span class="tteam">Got</span><span class="tassets">{list(x.got, x.partner)}</span></div>
        <div class="tside"><span class="tteam">Sent</span><span class="tassets">{list(x.sent, fid)}</span></div>
      </div></li>)}</ol></> : null}
    <Link href={`/history/trades?m=${fid}`} class="more-link pressable">All trades</Link>
  </Module>;
}

const span = (years) => years.length ? (years[0] === years.at(-1) ? `${years[0]}` : `${years[0]}–${String(years.at(-1)).slice(2)}`) : "";
const yearSpan = (H) => { const y = [...new Set((H.rosterScores ?? []).map((r) => r.year))].sort(); return y.length ? `${y[0]}–${y.at(-1)}` : ""; };
/** A player by MFL id, or by Sleeper id ("s:…") for players who joined the league after MFL. */
const playerOf = (H, pid) => pid.startsWith("s:") ? players.value?.[pid.slice(2)] ?? { name: "…", pos: "" } : H.players[pid] ?? { name: pid, pos: "" };

/** Franchise greats: the players who scored the most for this franchise, by points while rostered or points started. */
function Greats({ H, fid, live }) {
  const [by, setBy] = useState("startPts");
  const rows = franchiseLeaders(H, fid);
  if (!rows.length) return null;
  const top = [...rows].sort((a, b) => b[by] - a[by]).slice(0, 10);
  const other = by === "pts" ? "startPts" : "pts";
  const best = (H.bestStarts ?? []).filter((x) => x.fid === fid).slice(0, 3);
  const seasons = seasonLeaders(H, fid);
  const who = (pid) => playerOf(H, pid);
  return <Module title="Franchise greats" meta={yearSpan(H)} id="greats">
    <div class="chips inline" role="group" aria-label="Rank by">
      <button type="button" class="chip pressable" aria-pressed={by === "startPts"} onClick={() => setBy("startPts")}>Started</button>
      <button type="button" class="chip pressable" aria-pressed={by === "pts"} onClick={() => setBy("pts")}>All points</button>
    </div>
    <table class="htable greats-t"><caption class="sr-only">Top scorers for this franchise</caption>
      <colgroup><col style="width:32px" /><col /><col style="width:22%" /><col style="width:18%" /></colgroup>
      <thead><tr><th class="l" scope="col">#</th><th class="l" scope="col">Player</th><th scope="col">{by === "pts" ? "All pts" : "Started"}</th><th scope="col">GS</th></tr></thead>
      <tbody>{top.map((x, i) => <tr key={x.pid}>
        <td class={`l board-num rk${i === 0 ? " gold" : ""}`}>{i + 1}</td>
        <td class="l">{two(<PlayerLink pid={x.pid}>{who(x.pid).name}</PlayerLink>, [who(x.pid).pos, span(x.years), `${x.years.length} season${x.years.length === 1 ? "" : "s"}`].filter(Boolean).join(" · "))}</td>
        <td>{two(<b class="board-num big">{fx(x[by], 0)}</b>, `${fx(x[other], 0)} ${other === "pts" ? "total" : "started"}`)}</td>
        <td>{two(x.starts, `of ${x.games}`)}</td>
      </tr>)}</tbody></table>
    {best.length ? <><h3 class="label sub-h">Best single starts</h3><ul class="recl">{best.map((x, i) => <li key={i}><span class="rec-line">
      <span class={`rr board-num${i === 0 ? " gold" : ""}`}>#{i + 1}</span><span class="rl"><PlayerLink pid={x.pid}>{who(x.pid).name}</PlayerLink><span class="s">{x.year} wk {x.week}</span></span><span class="rvv board-num">{fx(x.pts)}</span></span></li>)}</ul></> : null}
    <h3 class="label sub-h">Top scorer each season</h3>
    <table class="htable"><caption class="sr-only">Top scorer each season</caption><colgroup><col style="width:56px" /><col /><col style="width:22%" /></colgroup>
      <tbody>{seasons.map((r) => <tr key={r.year}><td class="l board-num yr">{r.year}</td><td class="l">{two(<PlayerLink pid={r.pid}>{who(r.pid).name}</PlayerLink>, [who(r.pid).pos, r.year === live?.year ? `through week ${live.through}` : null].filter(Boolean).join(" · "))}</td><td class="board-num">{fx(r.pts, 1)}</td></tr>)}</tbody></table>
    <p class="note">Regular seasons: MFL through 2025{live ? `, then Sleeper ${live.year} through week ${live.through}` : ""}, joined by player. Started: points scored in this team's lineup; All points: everything he scored while on the roster, bench included. GS: weeks started of weeks rostered.</p>
  </Module>;
}

/** Every pick this franchise made, with what the player went on to score for it. */
function DraftRecord({ H, fid, roster }) {
  const [all, setAll] = useState(false);
  const [by, setBy] = useState("year");
  const rows = draftRecord(H, fid);
  const scored = rows.filter((d) => d.scored);
  const sorted = by === "pts" ? [...rows].sort((a, b) => (b.scored ? b.startPts : -1) - (a.scored ? a.startPts : -1)) : rows;
  const shown = all ? sorted : sorted.slice(0, 12);
  // Judged on points he scored in the lineup: a pick who sat on the bench didn't help.
  const best = [...scored].sort((a, b) => b.startPts - a.startPts)[0];
  const hits = scored.filter((d) => d.startPts >= 100).length;
  const here = (d) => roster && XWALK[d.player.id] && roster.has(XWALK[d.player.id]);
  // Where a pick is now: on the roster, traded away (the franchise's last trade that sent him), or gone (dropped).
  const status = (d) => {
    if (!roster || d.player.id === "0000" || here(d)) return null;
    const sid = XWALK[d.player.id];
    const sent = H.trades.filter((t) => t.ts && t.teams.includes(fid) && t.gave[t.teams.indexOf(fid)].some((x) => x.player === d.player.id || (sid && x.sleeper === sid))).at(-1);
    return sent ? `Traded ${sent.year}` : "Gone";
  };
  return <Module title="Draft record" meta={`${plural(rows.length, "pick")} since 2016`} id="picks">
    {!rows.length ? <Empty title="No picks recorded." /> : <>
      <dl class="facts four">
        <div><dt class="label">Picks</dt><dd class="board-num">{rows.length}</dd><dd class="rk">{rows.filter((d) => d.round === 1).length} in round 1</dd></div>
        <div><dt class="label">100+ started</dt><dd class="board-num">{hits}</dd><dd class="rk">of {scored.length} picks</dd></div>
        <div><dt class="label">Still here</dt><dd class="board-num">{roster ? rows.filter(here).length : "—"}</dd><dd class="rk">on the roster now</dd></div>
        <div><dt class="label">Best pick</dt><dd class="best">{best ? <>{best.player.name}<span class="rk">{best.year} {best.round}.{String(best.pick).padStart(2, "0")} · {fx(best.startPts, 0)} started</span></> : "—"}</dd></div>
      </dl>
      <div class="chips inline" role="group" aria-label="Order picks by">
        <button type="button" class="chip pressable" aria-pressed={by === "year"} onClick={() => setBy("year")}>Newest</button>
        <button type="button" class="chip pressable" aria-pressed={by === "pts"} onClick={() => setBy("pts")}>Most started</button>
      </div>
      <table class="htable"><caption class="sr-only">Every pick this franchise made</caption><colgroup><col style="width:88px" /><col /><col style="width:22%" /><col style="width:16%" /></colgroup>
        <thead><tr><th class="l" scope="col">Pick</th><th class="l" scope="col">Player</th><th scope="col">Started</th><th scope="col">Szns</th></tr></thead>
        <tbody>{shown.map((d) => <tr key={`${d.year}-${d.round}-${d.pick}`}>
          <td class={`l board-num pickno${d.round === 1 ? " gold" : ""}`}>{d.year} {d.round}.{String(d.pick).padStart(2, "0")}</td>
          <td class="l">{d.player.id === "0000" ? <span class="s">Pick not used</span> : <>{two(<PlayerLink mfl={d.player.id}>{d.player.name}</PlayerLink>, [d.player.pos, d.player.team].filter(Boolean).join(" · "))}{here(d) ? <span class="here-tag">On roster</span> : status(d) ? <span class="gone-tag">{status(d)}</span> : null}</>}</td>
          <td>{d.player.id === "0000" ? <span class="s">—</span> : d.scored ? two(<b class="board-num big">{fx(d.startPts, 0)}</b>, `${fx(d.pts, 0)} all`) : <span class="s">On Sleeper</span>}</td>
          <td class="board-num">{d.scored ? d.seasons : "—"}</td>
        </tr>)}</tbody></table>
      {rows.length > shown.length ? <button type="button" class="more pressable" onClick={() => setAll(true)}>Show all {rows.length}</button> : null}
    </>}
    <p class="note">Started: what the player scored in this franchise's lineup in regular seasons from his draft year on (MFL, then this Sleeper season); all adds his bench points. 0 means he never scored for it. On roster: on this team's Sleeper roster today; Traded: the year this franchise traded him away; Gone: released or dropped.</p>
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

const SECTIONS = [["season", "Season"], ["roster", "Roster"], ["capital", "Picks"], ["moves", "Moves"], ["years", "History"], ["owners", "Owners"], ["greats", "Greats"], ["picks", "Draft"], ["trades", "Trades"], ["rivals", "Rivals"], ["records", "Records"]];
const PHONE = ["season", "roster", "capital", "moves", "years", "owners", "greats", "picks", "trades", "rivals", "records"];
const MAIN = ["season", "roster", "years", "picks"], SIDE = ["owners", "capital", "moves", "greats", "trades", "rivals", "records"];

export function TeamPage({ params }) {
  useEffect(() => { ensureHistory(); ensureForecast(); }, [league.value?.completed]);
  const [note, setNote] = useState("");
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(""), 1800); return () => clearTimeout(t); } }, [note]);
  const wide = useWide("(min-width: 900px)");
  const fid = params?.fid;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Team</h1><Empty title="Team pages are only kept for The NDL." /></>;
  if (!FRANCHISES.includes(fid)) return <><h1 class="title">No team with that id.</h1><Link href="/teams" class="button">Go to Teams</Link></>;
  const { d, H, team, m, all } = sources(fid);
  const name = team?.name ?? m?.name ?? fid, years = H ? H.seasons.filter((s) => s.champion === fid).map((s) => s.year).sort() : [];
  const seasons = H ? teamSeasons(H, fid) : [];
  const first = seasons.length ? Math.min(...seasons.map((s) => s.year)) : 2015;
  const formerly = [...new Set(seasons.map((s) => s.nameThen).filter((n) => n && n !== name))];
  const current = (OWNERS.franchises[fid] ?? []).find((s) => s.to == null)?.owners ?? [];
  const best = seasons.filter((s) => !s.live).sort((a, b) => b.pct - a.pct || b.pf - a.pf)[0];

  // History joined with this Sleeper season for this franchise, once both are loaded and the season has a final week.
  const live = d && team && H && d.completed ? { year: Number(d.league.season), through: d.completed } : null;
  const HL = live ? withLiveSeason(H, d.weeks, team.id, fid, live.year, TO_MFL) : H;
  const mod = {
    season: d && team ? <ThisSeason d={d} team={team} /> : d ? null : <Module title="This season" id="season"><Loading label="Loading this season" /></Module>,
    roster: d && team ? <Roster d={d} team={team} drafted={H ? Object.fromEntries(H.drafts.filter((x) => x.franchise === fid && XWALK[x.player.id]).map((x) => [XWALK[x.player.id], `${x.year} ${x.round}.${String(x.pick).padStart(2, "0")}`])) : null} /> : null,
    capital: d && team ? <Capital d={d} team={team} /> : null,
    moves: d && team && H && !H.liveError ? <Moves d={d} team={team} H={H} /> : null,
    // Only where the team has changed hands: with one owner, the hero line already names them.
    owners: H && m && franchiseOwners(H, OWNERS, fid).length > 1 ? <Owners H={H} fid={fid} /> : null,
    years: H ? <YearByYear H={H} fid={fid} /> : historyError.value ? <Failed title="Couldn't load league history." /> : <Module title="Year by year" id="years"><Loading label="Loading history" /></Module>,
    greats: H && m ? <Greats H={HL} fid={fid} live={live} /> : null,
    picks: H ? <DraftRecord H={HL} fid={fid} roster={d && team && d.rosters[team.id] ? new Set(d.rosters[team.id].players) : null} /> : null,
    trades: H && m ? <Trades H={H} fid={fid} /> : null,
    rivals: H && m ? <Rivals H={H} fid={fid} /> : null,
    records: H && m && teamRecords(H, fid).length ? <RecordEntries H={H} fid={fid} /> : null,
  };
  const present = SECTIONS.filter(([k]) => mod[k]);
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const order = (keys) => keys.map((k) => <Fragment key={k}>{mod[k]}</Fragment>);

  return <>
    <div class="team-top"><Link href="/teams" class="back pressable"><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />Teams</Link>
      <button type="button" class="icon-btn pressable" onClick={() => share(setNote)} aria-label="Share this team">{note ? <span class="copied">{note}</span> : <Share2 size={20} strokeWidth={1.75} />}</button></div>
    <header class="hero">
      <Avatar team={team ?? m} size={72} />
      <div class="hero-who">
        <h1 class="title hero-name">{name}</h1>
        <p class="hero-sub">{current.length ? <>{current.map((p, i) => <Fragment key={p}>{i ? " & " : ""}<OwnerLink pid={p} /></Fragment>)} · </> : null}@{team?.username ?? m?.username}{H ? ` · Since ${first} · ${seasons.length} seasons` : ""}{formerly.length ? ` · Formerly ${formerly.join(", ")}` : ""}</p>
        {years.length ? <ul class="hero-titles" aria-label={`${years.length} title${years.length === 1 ? "" : "s"}`}>{years.map((y) => <li key={y}><Shield filled size={18} /><span class="board-num">{y}</span></li>)}</ul> : null}
      </div>
    </header>
    {all ? <dl class="facts four hero-facts">
      <div><dt class="label">All-time</dt><dd class="board-num">{rec(all.w, all.l, all.t)}</dd><dd class="rk">{pct(all.pct)} · {fx(all.avgPf, 1)} a game</dd></div>
      <div><dt class="label">Playoffs</dt><dd class="board-num">{all.playoffs}</dd><dd class="rk">{all.byes} bye{all.byes === 1 ? "" : "s"} · {rec(all.pw, all.pl, 0)} in games</dd></div>
      <div><dt class="label">Titles</dt><dd class="board-num">{all.titles}</dd><dd class="rk">{all.finals} title game{all.finals === 1 ? "" : "s"}</dd></div>
      <div><dt class="label">Best season</dt><dd class="board-num">{best ? rec(best.w, best.l, best.t) : "—"}</dd><dd class="rk">{best ? `${best.year} · ${FINISH[best.finish] || "missed playoffs"}` : ""}</dd></div>
    </dl> : null}
    {present.length > 2 ? <nav class="jump" aria-label="Sections">{present.map(([k, l]) => <button key={k} type="button" class="chip pressable" onClick={() => jump(k)}>{l}</button>)}</nav> : null}
    {wide ? <div class="team-grid"><div class="col-main">{order(MAIN)}</div><div class="col-side">{order(SIDE)}</div></div>
      : <div class="team-col">{order(PHONE)}</div>}
  </>;
}
