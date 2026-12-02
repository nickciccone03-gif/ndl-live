// A player's name as a link to his player page. Takes his MFL id (`mfl`), his Sleeper id (`sid`), or a history pid
// (`pid`: an MFL id, or "s:<Sleeper id>" for players new since MFL).
import { Link } from "wouter-preact";
import { LEAGUE, NDL_LEAGUE } from "../store.js";
import XWALK from "../../data/players-xwalk.json";

export function playerPath({ mfl = null, sid = null, pid = null }) {
  if (pid) { if (pid.startsWith("s:")) sid = pid.slice(2); else mfl = pid; }
  if (mfl === "0000") return null;
  const s = sid ?? (mfl ? XWALK[mfl] : null);
  return s ? `/player/${s}` : mfl ? `/player/m${mfl}` : null;
}

export function PlayerLink({ children, ...ids }) {
  const href = LEAGUE === NDL_LEAGUE ? playerPath(ids) : null;   // player pages are only kept for The NDL
  return href ? <Link href={href} class="player-link">{children}</Link> : <>{children}</>;
}
