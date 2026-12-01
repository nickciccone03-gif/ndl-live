// Revenge games (derive.js revengeGames): a starter facing a team that traded him away within the last year. A line on
// the homepage game card and a list in the matchup sheet, before and during a week's games only: once the week is
// final it's gone (owner's call), and a past week never shows it (a year counted back from today would take in moves
// made after its games). League history loads after
// the page has drawn, so the scores never wait on it.
import { useEffect } from "preact/hooks";
import { league, history, ensureHistory, players } from "../store.js";
import { revengeGames } from "../../derive.js";
import XWALK from "../../data/players-xwalk.json";
import managers from "../../data/managers.json";
import { PlayerLink } from "./playerlink.jsx";
import { fx } from "./bits.jsx";
import "./revenge.css";

const TO_MFL = Object.fromEntries(Object.entries(XWALK).map(([m, s]) => [s, m]));
const ROSTER_TO_FID = Object.fromEntries(Object.entries(managers).map(([fid, m]) => [m.sleeperRoster, fid]));

/** Revenge games for week `w`'s matchups (`d` is viewOf(w)), keyed by matchup index; null for a past week. */
export function useRevenge(d, w) {
  const live = league.value, on = !!(d && live && w >= live.shown);
  useEffect(() => { if (on) ensureHistory(); }, [on]);
  if (!on || !history.value) return null;
  return revengeGames(d.matchups, history.value, { rosterToFid: ROSTER_TO_FID, toMfl: TO_MFL });
}

const short = (p, id) => !p ? id : p.pos === "DEF" ? p.name : p.name.replace(/^(\S)\S*\s+/, "$1. ");
const when = (ts) => { const d = new Date(ts), thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], thisYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }); };

/**
 * The game card's line: the best-scoring revenge of the game ("M. Mayer vs PuppetMaster"), "+1" for each more, and
 * his points once his game has started (`showPts`, live weeks). The date is in the sheet.
 */
export function RevengeLine({ list, g, showPts }) {
  if (!list?.length) return null;
  const r = list[0], P = players.value;
  return <span class="rv">
    <span class="rv-tag">Revenge</span>
    <span class="rv-txt"><b>{short(P?.[r.sid], r.sid)}</b> vs {g[1 - r.side].team.name}{list.length > 1 ? <span class="rv-more"> +{list.length - 1}</span> : null}</span>
    {showPts?.(r) ? <b class="rv-pts board-num">{fx(r.points)}</b> : null}
  </span>;
}

/** The matchup sheet's list: one row per revenge, the player and his points, then who traded him and when. */
export function RevengeList({ list, g, showPts }) {
  if (!list?.length) return null;
  const P = players.value;
  return <div class="rv-list">
    <h3 class="rv-h">Revenge</h3>
    {list.map((r) => <div key={r.sid} class="rv-row">
      <span class="rv-who"><PlayerLink sid={r.sid}>{P?.[r.sid]?.name ?? r.sid}</PlayerLink></span>
      <span class="rv-what">Traded by {g[1 - r.side].team.name} {"·"} {when(r.ts)}</span>
      {showPts?.(r) ? <b class="rv-pts board-num">{fx(r.points)}</b> : null}
    </div>)}
  </div>;
}
