// Players (Teams › Players): every player who has scored in an NDL lineup, as a ranked lens list like the Teams index.
// Lenses: All-time started points (the default), this season so far, and times traded. Filters: position, and everyone
// or only players on a roster now. Regular seasons only. Each row opens the player's page.
import { Fragment } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Link } from "wouter-preact";
import { league, leagueError, history, historyError, ensureHistory, players, ensurePlayers, LEAGUE, NDL_LEAGUE } from "../store.js";
import { useHashParams } from "../hash.js";
import { playerTable } from "../../player.js";
import XWALK from "../../data/players-xwalk.json";
import managers from "../../data/managers.json";
import { Segments, fx } from "../ui/bits.jsx";
import { OWNERS } from "../ui/owners.jsx";
import { Loading, Empty, Failed } from "../ui/states.jsx";
import { TEAM_TABS } from "./teams.jsx";
import "./teams.css";
import "./history.css";
import "./players.css";

const TO_MFL = Object.fromEntries(Object.entries(XWALK).map(([m, s]) => [s, m]));
const ROSTER_TO_FID = Object.fromEntries(Object.entries(managers).map(([fid, m]) => [m.sleeperRoster, fid]));
const POS = ["All", "QB", "RB", "WR", "TE", "K", "DEF"];
const PAGE = 50;

const LENSES = {
  alltime: { label: "All-time", value: (r) => r.startPts, keep: (r) => r.startPts > 0, cols: [["Seasons", "d"], ["Per start", "d"], ["Starts", ""], ["Started", "h-lead"]],
    cells: (r) => [[r.seasons, "d"], [fx(r.perStart, 1), "d"], [r.starts, "aux"], [fx(r.startPts, 0), "ti-lead"]],
    cuts: [[1000, "1,000 started points"], [500, "500 started points"]] },
  season: { label: "This season", value: (r) => r.live.startPts, keep: (r) => r.live.games > 0, cols: [["Per start", "d"], ["Starts", ""], ["Started", "h-lead"]],
    cells: (r) => [[fx(r.live.starts ? r.live.startPts / r.live.starts : null, 1), "d"], [`${r.live.starts} of ${r.live.games}`, "aux"], [fx(r.live.startPts, 0), "ti-lead"]], cuts: [] },
  traded: { label: "Traded", value: (r) => r.traded, keep: (r) => r.traded > 0, cols: [["Last trade", "d"], ["Teams", ""], ["Trades", "h-lead"]],
    cells: (r) => [[r.lastTrade ?? "—", "d"], [r.teams, "aux"], [r.traded, "ti-lead"]], cuts: [] },
};

export function PlayersPage() {
  useEffect(() => { ensureHistory(); }, []);
  const [params, setParams] = useHashParams();
  const lens = LENSES[params.get("sort")] ? params.get("sort") : "alltime", L = LENSES[lens];
  const pos = POS.includes(params.get("pos")) ? params.get("pos") : "All", scope = params.get("scope") === "rostered" ? "rostered" : "all";
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [lens, pos, scope]);
  const H = history.value, d = league.value, P = players.value;
  // Names, positions and NFL teams for everyone on a roster or in a lineup this season.
  useEffect(() => { if (d) ensurePlayers([...new Set([...d.playerIds, ...Object.values(d.weeks).flatMap((ps) => ps.flat().flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id)))])]); }, [d?.completed]);
  const liveYear = d ? Number(d.league.season) : null;
  const table = useMemo(() => H ? playerTable(H, d?.weeks ?? null, TO_MFL, liveYear, ROSTER_TO_FID) : null, [H, d?.completed]);
  const set = (next) => setParams({ ...Object.fromEntries(params), ...next });
  if (LEAGUE !== NDL_LEAGUE) return <><h1 class="title">Players</h1><Empty title="Players are only kept for The NDL." /></>;

  const rostered = new Set(d ? d.playerIds : []);
  // Whose roster each player is on today: Sleeper id -> franchise, and that franchise's owner now.
  const onRoster = {};
  if (d) for (const [rid, r] of Object.entries(d.rosters)) for (const id of [...r.players, ...r.reserve, ...r.taxi]) onRoster[id] = ROSTER_TO_FID[rid];
  const ownerNow = (fid) => (OWNERS.franchises[fid] ?? []).find((s) => s.to == null)?.owners.map((p) => OWNERS.people[p]).join(" & ") ?? "";
  const who = (r) => {
    const sid = r.pid.startsWith("s:") ? r.pid.slice(2) : XWALK[r.pid] ?? null, h = r.pid.startsWith("s:") ? null : H?.players[r.pid];
    const sp = sid ? P?.[sid] : null;
    const name = sp?.name && sp.name !== sid ? sp.name : h?.name ?? sid ?? r.pid;
    const p = sp?.pos || (h?.pos === "PK" ? "K" : h?.pos) || "";
    const fid = sid ? onRoster[sid] ?? null : null;
    return { sid, name, pos: p, team: sp?.team ?? "", href: sid ? `/player/${sid}` : `/player/m${r.pid}`, fid, owner: fid ? ownerNow(fid) : null };
  };
  let rows = null;
  if (table) {
    rows = table.filter(L.keep).map((r) => ({ ...r, who: who(r) }))
      .filter((r) => pos === "All" || r.who.pos === pos)
      .filter((r) => scope === "all" || (r.who.sid && rostered.has(r.who.sid)))
      .sort((a, b) => L.value(b) - L.value(a) || a.who.name.localeCompare(b.who.name));
  }
  const missing = !H && historyError.value ? "Couldn't load league history." : lens === "season" && !d && leagueError.value ? "Couldn't reach Sleeper." : null;
  const meta = lens === "season" ? (d ? `${liveYear} through week ${d.completed}` : "") : lens === "traded" ? "Every trade since 2015" : d ? `2015–${liveYear} wk ${d.completed}` : "2015–2025";
  const list = rows ? rows.slice(0, shown) : [];
  const cutAt = (i) => L.cuts.find(([v]) => L.value(list[i]) >= v && (!list[i + 1] || L.value(list[i + 1]) < v));
  return <>
    <h1 class="title">Players</h1>
    <div class="subnav"><Segments items={TEAM_TABS} label="Team views" /></div>
    <div class="lens" role="group" aria-label="Sort players">
      {Object.entries(LENSES).map(([k, l]) => <button key={k} type="button" class="lens-tab pressable" aria-pressed={k === lens} onClick={() => set({ sort: k === "alltime" ? "" : k })}>{l.label}</button>)}
      <span class="lens-meta">{meta}</span>
    </div>
    <div class="pp-filters">
      <div class="chips inline" role="group" aria-label="Position">{POS.map((x) => <button key={x} type="button" class="chip pressable" aria-pressed={x === pos} onClick={() => set({ pos: x === "All" ? "" : x })}>{x}</button>)}</div>
      <div class="chips inline" role="group" aria-label="Which players">
        <button type="button" class="chip pressable" aria-pressed={scope === "all"} onClick={() => set({ scope: "" })}>Everyone</button>
        <button type="button" class="chip pressable" aria-pressed={scope === "rostered"} onClick={() => set({ scope: "rostered" })}>Rostered now</button>
      </div>
    </div>
    {H && !d && lens !== "season" && leagueError.value ? <p class="note warn-note">This season isn't included right now: Sleeper didn't answer.</p> : null}
    {missing ? <Failed title={missing} /> : !rows || (lens === "season" && !d) ? <Loading label="Loading players" />
      : !rows.length ? <Empty title={lens === "traded" ? `No ${pos === "All" ? "player" : pos} has been traded${scope === "rostered" ? " among those rostered now" : ""}.` : "No players match."} />
      : <>
        <ul class="ti" data-sort={`pp-${lens}`}>
          <li class="ti-cols" aria-hidden="true"><span class="h-team">Player</span><span class="d l">NDL team</span>{L.cols.map(([h, c], i) => <span key={i} class={c}>{h}{c === "h-lead" ? " ↓" : ""}</span>)}</li>
          {list.map((r, i) => { const c = cutAt(i); return <Fragment key={r.pid}>
            <li><Link href={r.who.href} class="ti-row pressable">
              <span class="ti-pos board-num">{i + 1}</span>
              <span class="pp-shot">{r.who.sid ? <img src={r.who.pos === "DEF" ? `https://sleepercdn.com/images/team_logos/nfl/${r.who.sid.toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${r.who.sid}.jpg`}
                alt="" width="36" height="36" loading="lazy" onError={(e) => { e.currentTarget.remove(); }} /> : null}</span>
              <span class="ti-who"><span class="ti-name">{r.who.name}</span><span class="ti-sub">{[r.who.pos, r.who.team].filter(Boolean).join(" · ")}
                {d ? <span class={`pp-own${r.who.fid ? "" : " fa"}`}>{r.who.fid ? H.managers[r.who.fid]?.name : "Free agent"}</span> : null}</span></span>
              <span class="ti-cell d l pp-by">{d ? (r.who.fid ? <span class="v">{H.managers[r.who.fid]?.name}</span> : <span class="v nil">Free agent</span>) : null}</span>
              {L.cells(r).map(([v, cls], k) => <span key={k} class={`ti-cell ${cls}`}><span class="v">{v}</span></span>)}
            </Link></li>
            {c ? <li class="ti-cut" aria-hidden="true"><span>{c[1]}</span></li> : null}
          </Fragment>; })}
        </ul>
        {rows.length > shown ? <button type="button" class="more pressable" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}</button> : null}
      </>}
    <p class="note">{lens === "traded" ? "Times he was part of a trade, and how many NDL teams he played for." : "Points scored in NDL starting lineups, regular seasons only."} Tap a player for his page.</p>
  </>;
}
