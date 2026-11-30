// A player's page (polished per the Fable review): the hero with an "on this roster now" plate, a career strip (one
// cell per league season, started points, split where he changed teams mid-season), four facts, this season week by
// week, points by owner as ranked rows, and one dated timeline of trades, adds and drops, his rookie-draft pick and
// franchise changes no record explains. Regular seasons only. Ported in shape from Dynasty Command's player page onto
// NDL Central's own data. Route: /player/<Sleeper id> (a team code for a defense), or /player/m<MFL id>.
import { useEffect } from "preact/hooks";
import { Link } from "wouter-preact";
import { ChevronLeft, ChevronRight } from "lucide-preact";
import { league, history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE } from "../store.js";
import { playerProfile, playerWeeks } from "../../player.js";
import { yearsLabel } from "../../owners.js";
import XWALK from "../../data/players-xwalk.json";
import managers from "../../data/managers.json";
import { OWNERS } from "../ui/owners.jsx";
import { PlayerLink } from "../ui/playerlink.jsx";
import { assetLabel } from "./history.jsx";
import { Avatar, fx, ordinal } from "../ui/bits.jsx";
import { canGoBack, navigate } from "../hash.js";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";
import "./history.css";
import "./teams.css";
import "./owner.css";
import "./player.css";

const TO_MFL = Object.fromEntries(Object.entries(XWALK).map(([m, s]) => [s, m]));
const ROSTER_TO_FID = Object.fromEntries(Object.entries(managers).map(([fid, m]) => [m.sleeperRoster, fid]));
const INJ = { Questionable: "Q", Doubtful: "D", Out: "Out", "Injured Reserve": "IR", IR: "IR", Suspended: "SUS", PUP: "PUP" };
const day = (ts) => new Date(ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const ownerNames = (ids) => ids.map((p) => OWNERS.people[p] ?? p).join(" & ");
const nameThen = (H, fid, year) => H.seasons.find((s) => s.year === year)?.franchises?.[fid]?.trim() || H.managers[fid]?.name || fid;
const ownersAt = (fid, year) => (OWNERS.franchises[fid] ?? []).find((s) => year >= s.from && year <= (s.to ?? Infinity))?.owners ?? [];

function Headshot({ sid, pos, team, name }) {
  const src = pos === "DEF" ? `https://sleepercdn.com/images/team_logos/nfl/${String(team || sid).toLowerCase()}.png`
    : sid ? `https://sleepercdn.com/content/nfl/players/thumb/${sid}.jpg` : null;
  const initials = (name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("");
  return <span class={`pl-shot${pos === "DEF" ? " def" : ""}`}>{src ? <img src={src} alt="" width="80" height="80" onError={(e) => { e.currentTarget.remove(); }} /> : null}<span aria-hidden="true">{initials}</span></span>;
}

/** Whose roster he's on today (a whole-row plate to the team), or where he last played. */
function RosterPlate({ H, d, sid, p }) {
  const rid = d && sid ? Object.entries(d.rosters).find(([, r]) => r.players.includes(sid))?.[0] : null;
  const fid = rid ? ROSTER_TO_FID[rid] : null;
  if (fid) {
    const r = d.rosters[rid], slot = r.reserve.includes(sid) ? "IR" : r.taxi.includes(sid) ? "Taxi" : r.starters.includes(sid) ? "Starter" : "Bench";
    return <Link href={`/team/${fid}`} class="pl-plate pressable">
      <Avatar team={H.managers[fid]} size={36} />
      <span class="pl-pw"><b>{H.managers[fid]?.name}</b><span class="s">{ownerNames(ownersAt(fid, Number(d.league.season)))}</span></span>
      <span class={`pl-slot${slot === "IR" ? " ir" : slot === "Starter" ? " on" : ""}`}>{slot}</span>
      <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
    </Link>;
  }
  const last = p.rows.at(-1);
  return <div class="pl-plate off">
    <span class="pl-pw"><b>{p.rows.length ? "Not on an NDL roster" : "Never on an NDL roster"}</b>
      {last ? <span class="s">Last: {last.name}, {last.year}</span> : null}</span>
  </div>;
}

/** One cell per league season: bar height is started points (split by team where he moved mid-season); owner rules beneath. */
function CareerStrip({ H, p, through }) {
  const years = H.seasons.map((s) => s.year).sort((a, b) => a - b), col = (y) => years.indexOf(y) + 1;
  const max = Math.max(1, ...p.seasons.map((s) => s.startPts));
  const by = Object.fromEntries(p.seasons.map((s) => [s.year, s]));
  return <div class="cstrip pl-strip" style={{ "--n": years.length }}>
    <ol class="cs-cells" aria-label="Started points each season">{years.map((y) => {
      const s = by[y];
      if (!s) return <li key={y} class="cs-cell off" aria-hidden="true"><span class="cs-yr">{"’"}{String(y).slice(2)}</span></li>;
      return <li key={y} class={`cs-cell${s.live ? " live" : ""}${p.best?.year === y ? " won" : ""}`}>
        <Link href={`/season/${y}`} aria-label={`${y}: ${fx(s.startPts, 0)} started points${s.live ? `, through week ${through}` : ""}`}>
          <span class="pl-v board-num">{fx(s.startPts, 0)}</span>
          <span class="cs-bar pl-bar">{s.parts.map((r, i) => <i key={i} class={i ? "alt" : ""} style={{ height: `${Math.max(2, (r.startPts / max) * 100)}%` }} />)}</span>
          <span class="cs-yr">{s.live ? `wk ${through}` : `’${String(y).slice(2)}`}</span>
        </Link></li>;
    })}</ol>
    <div class="cs-stints" aria-hidden="true">{p.stints.map((s, i) => <span key={i} class="cs-stint"
      style={{ gridColumn: `${col(s.from)} / ${col(s.to) + 1}` }}><span>{ownerNames(s.owners)}</span></span>)}</div>
  </div>;
}

/** This season, week by week: points, S(tarted) or BN, each a link to that week's matchup. */
function WeekStrip({ d, sid }) {
  const weeks = playerWeeks(d?.weeks, sid, ROSTER_TO_FID);
  if (!weeks.some((w) => w.fid)) return null;
  const gameOf = (w, fid) => d.weeks[w]?.findIndex((g) => g.some((s) => ROSTER_TO_FID[s.team.id] === fid)) ?? -1;
  return <Module title={`${d.league.season} week by week`} meta={`Through week ${d.completed}`} id="weeks">
    <ol class="pl-weeks">{weeks.map((w) => {
      const i = w.fid ? gameOf(w.week, w.fid) : -1;
      const body = <><span class="label">Wk {w.week}</span><b class="board-num">{w.pts == null ? "—" : fx(w.pts, 1)}</b><span class={`pl-st${w.started ? " on" : ""}`}>{w.fid ? (w.started ? "S" : "BN") : "—"}</span></>;
      return <li key={w.week}>{i >= 0 ? <Link href={`/week/${w.week}/game/${i}`} class="pl-wk pressable">{body}</Link> : <span class="pl-wk off">{body}</span>}</li>;
    })}</ol>
    <p class="note">S: in the starting lineup; BN: on the bench. A 0 is a 0; this doesn't say why.</p>
  </Module>;
}

/** What he scored for each owner who had him, as ranked rows; the whole row opens the owner. */
function ByOwner({ p, through }) {
  if (p.stints.length < 2) return null;
  const rows = [...p.stints].sort((a, b) => b.startPts - a.startPts), top = Math.max(1, rows[0].startPts);
  return <Module title="Points by owner" meta={`${fx(p.total.startPts, 0)} started`} id="by-owner">
    <ul class="ti" data-sort="byowner">
      <li class="ti-cols" aria-hidden="true"><span class="h-team">Owner · team then</span><span class="d">Per start</span><span>Starts</span><span class="h-lead">Started</span></li>
      {rows.map((s, i) => <li key={i}><Link href={`/owner/${s.owners[0]}`} class="ti-row pressable">
        <span class="ti-pos board-num">{i + 1}</span>
        <span class="ti-who"><span class="ti-name">{ownerNames(s.owners)}</span>
          <span class="ti-sub">{s.name} · {s.from === s.to ? s.from : yearsLabel(s.from, s.to)}{s.live ? ` (wk ${through})` : ""}</span>
          <span class="bar pl-share"><i style={{ width: `${(s.startPts / top) * 100}%` }} /></span></span>
        <span class="ti-cell d"><span class="v">{fx(s.perStart, 1)}</span></span>
        <span class="ti-cell aux"><span class="v">{s.starts}</span><span class="s">of {s.games}</span></span>
        <span class="ti-cell ti-lead"><span class="v">{fx(s.startPts, 0)}</span></span>
      </Link></li>)}
    </ul>
    <p class="note">Regular-season weeks on each roster, credited to whoever ran the team that season. Starts: weeks in the lineup, of weeks rostered.</p>
  </Module>;
}

/** Trades, adds and drops, the draft pick and unexplained team changes, newest first. */
function Timeline({ H, p, mfl, sid, def }) {
  const isHim = (x) => (mfl && x.player === mfl) || (sid && x.sleeper === sid);
  const chips = (list, giver) => list.length ? <span class="achips">{list.map((x, i) => <span key={i} class={`achip${x.pick ? " pick" : x.faab != null ? " faab" : ""}${isHim(x) ? " him" : ""}`}>
    {(x.player || x.sleeper) && !isHim(x) ? <PlayerLink mfl={x.player ?? null} sid={x.sleeper ?? null}>{assetLabel(H, x, giver)}</PlayerLink> : assetLabel(H, x, giver)}</span>)}</span> : <span class="s">Nothing</span>;
  const tradeCount = p.trades.length;
  if (!p.timeline.length) return <Module title="League moves" id="moves"><p class="note">No trades or draft pick on file{def ? "" : " for him"}.</p></Module>;
  return <Module title="League moves" meta={`${tradeCount} trade${tradeCount === 1 ? "" : "s"}`} id="moves">
    <ol class="tlog pl-tl">{p.timeline.map((e, k) => {
      if (e.kind === "trade") return <li key={k}><span class="tdate label">{day(e.ts)} · Traded</span>
        <div class="tsides">{e.teams.map((fid, i) => <div key={fid} class="tside">
          <span class="tteam"><Link href={`/team/${fid}`} class="team-link">{nameThen(H, fid, e.year)}</Link> <span class="s">{ownerNames(ownersAt(fid, e.year))} · got</span></span>
          {chips(e.gave[1 - i], e.teams[1 - i])}</div>)}</div></li>;
      if (e.kind === "gap") return <li key={k} class="pl-gap"><span class="tdate label">{e.year} · Changed teams</span>
        <span class="pl-line">{nameThen(H, e.from, e.year)} → <Link href={`/team/${e.to}`} class="team-link">{nameThen(H, e.to, e.year)}</Link><span class="s"> · MFL waiver and free-agent moves weren't kept</span></span></li>;
      if (e.kind === "draft") return <li key={k} class="pl-draftrow"><span class="tdate label">{e.year} · Drafted</span>
        <span class="pl-line"><b class="board-num gold">{e.draft.round}.{String(e.draft.pick).padStart(2, "0")}</b> by <Link href={`/team/${e.draft.franchise}`} class="team-link">{nameThen(H, e.draft.franchise, e.year)}</Link>
          <span class="s"> · {ownerNames(ownersAt(e.draft.franchise, e.year))}</span></span></li>;
      return <li key={k}><span class="tdate label">{day(e.ts)} · {e.kind === "claimed" ? "Claimed" : e.kind === "added" ? "Added" : "Dropped"}</span>
        <span class="pl-line">{e.fid ? <Link href={`/team/${e.fid}`} class="team-link">{H.managers[e.fid]?.name}</Link> : "—"}
          {e.bid != null && e.kind !== "dropped" ? <span class="achip faab">${e.bid} FAAB</span> : null}</span></li>;
    })}</ol>
    <p class="note">Newest first. Trades since 2015 and the rookie draft; adds and drops for this season only.</p>
  </Module>;
}

export function PlayerPage({ params }) {
  const raw = params?.id ?? "";
  const mflOnly = raw.startsWith("m");
  const sid = mflOnly ? null : raw, mfl = mflOnly ? raw.slice(1) : TO_MFL[raw] ?? null;
  useEffect(() => { ensureHistory(); if (sid) ensurePlayers([sid]); }, [raw]);
  // Names for players new since MFL in this season's trades.
  useEffect(() => { const ids = (history.value?.trades ?? []).flatMap((t) => t.gave.flat()).map((x) => x.sleeper).filter(Boolean); if (ids.length) ensurePlayers(ids); }, [history.value]);
  const back = <div class="team-top"><button type="button" class="back pressable" onClick={() => canGoBack() ? window.history.back() : navigate("/players")}>
    <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />Back</button></div>;
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Player</h1><Empty title="Player pages are only kept for The NDL." /></>;
  const H = history.value, d = league.value, P = players.value;
  const sleeper = sid ? P?.[sid] : null, mflP = mfl && H ? H.players[mfl] : null;
  const known = (sleeper && sleeper.name !== sid) || mflP;
  const name = sleeper?.name && sleeper.name !== sid ? sleeper.name : mflP?.name ?? null;
  if (!H) return <>{back}<h1 class="title">{name ?? "Player"}</h1>{historyError.value ? <Failed title="Couldn't load league history." /> : <Loading label="Loading his league history" />}</>;
  if (!known && (P || mflOnly)) return <>{back}<h1 class="title">No player with that id.</h1><Link href="/players" class="button">Go to Players</Link></>;
  if (!known) return <>{back}<Loading label="Loading player" /></>;

  const liveYear = d ? Number(d.league.season) : null, through = d?.completed ?? null;
  const p = playerProfile({ H, O: OWNERS, mfl, sid, weeks: d?.weeks ?? null, rosterToFid: ROSTER_TO_FID, liveYear });
  const pos = sleeper?.pos || (mflP?.pos === "PK" ? "K" : mflP?.pos) || "", team = sleeper?.team ?? "", def = pos === "DEF";
  const draft = p.draft;
  const span = p.rows.length ? `${p.rows[0].year}–${p.rows.at(-1).live ? `${p.rows.at(-1).year} wk ${through}` : String(p.rows.at(-1).year).slice(2)}` : "";
  const onlyLive = p.rows.length > 0 && p.rows.every((r) => r.live);
  const facts = p.rows.length && p.total.starts ? [
    ["Started points", fx(p.total.startPts, 0), `${p.total.starts} starts · ${span}`],
    ["Per start", fx(p.total.perStart, 1), `${p.total.games} weeks rostered`],
    p.best ? ["Best season", fx(p.best.startPts, 0), `${p.best.year} · ${p.best.parts.map((r) => r.name).join(" / ")}`] : ["Seasons", `${p.seasonsCount}`, span],
    draft ? ["Drafted", `${draft.round}.${String(draft.pick).padStart(2, "0")}`, `${draft.year} · ${nameThen(H, draft.franchise, draft.year)} · ${ownerNames(ownersAt(draft.franchise, draft.year))}`]
      : ["Seasons", `${p.seasonsCount}`, `${p.teams} team${p.teams === 1 ? "" : "s"} · ${p.owners} owner${p.owners === 1 ? "" : "s"}`],
  ].filter((x, i, a) => a.findIndex((y) => y[0] === x[0]) === i) : null;
  const mflOnlyLine = mflOnly && p.rows.length && !p.total.starts
    ? `On the ${p.rows.map((r) => `${r.name} roster for ${r.games} week${r.games === 1 ? "" : "s"} in ${r.year}`).join(", ")} · never started` : null;

  return <>
    {back}
    <header class="pl-hero">
      <Headshot sid={sid} pos={pos} team={team} name={name} />
      <div class="pl-who">
        <h1 class="title hero-name">{name}</h1>
        <div class="pl-tags">
          {pos ? <span class={`pl-pos pos-${pos}`}>{pos}</span> : null}
          <span class="pl-meta">{[def ? null : team || (sleeper ? "Free agent" : null), !def && sleeper?.age ? `Age ${sleeper.age}` : null,
            !def && sleeper?.exp != null ? (sleeper.exp === 0 ? "Rookie" : `${ordinal(sleeper.exp + 1)} season`) : null].filter(Boolean).join(" · ")}</span>
          {sleeper?.status ? <b class="inj">{INJ[sleeper.status] ?? sleeper.status}</b> : null}
        </div>
      </div>
    </header>
    <RosterPlate H={H} d={d} sid={sid} p={p} />
    {mflOnlyLine ? <p class="pl-note">{mflOnlyLine}</p> : null}
    {p.rows.length && !onlyLive && p.total.starts ? <CareerStrip H={H} p={p} through={through} /> : null}
    {facts ? <dl class="facts four hero-facts">{facts.map(([dt, v, sub]) => <div key={dt}><dt class="label">{dt}</dt><dd class="board-num">{v}</dd><dd class="rk">{sub}</dd></div>)}</dl> : null}
    {p.rows.length ? <div class="team-grid">
      <div class="col-main"><WeekStrip d={d} sid={sid} /><ByOwner p={p} through={through} /></div>
      <div class="col-side"><Timeline H={H} p={p} mfl={mfl} sid={sid} def={def} /></div>
    </div> : (p.timeline.length ? <Timeline H={H} p={p} mfl={mfl} sid={sid} def={def} /> : null)}
  </>;
}
