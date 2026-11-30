// Trade deadline countdown for the top of the homepage. League rule (from the commissioner, 2026): trades close at
// kickoff of week 13's first NFL game. The kickoff comes from ESPN's scoreboard for that week; if ESPN can't be read,
// the strip still names the deadline without a clock. Hidden once the deadline passes, and outside the regular season.
import { useEffect, useState } from "preact/hooks";
import { signal } from "@preact/signals";
import { espnGames } from "../connectors.js";
import "./deadline.css";

export const TRADE_DEADLINE_WEEK = 13;
const kickoff = signal(undefined); // undefined: not asked yet; null: ESPN unreadable; Date: first kickoff of the deadline week
let asked = null;
function ensureKickoff(season) {
  if (asked === season) return;
  asked = season;
  espnGames(season, TRADE_DEADLINE_WEEK).then((games) => {
    const times = games ? [...games.values()].map((g) => Date.parse(g.kickoff)).filter(Number.isFinite) : [];
    kickoff.value = times.length ? new Date(Math.min(...times)) : null;
  }).catch(() => { kickoff.value = null; });
}

const pad = (n) => String(n).padStart(2, "0");

/** The countdown strip: days, hours, minutes (and seconds in the last hour) to week 13's first kickoff. */
export function TradeDeadline({ league }) {
  const season = league?.league?.season, current = league?.current ?? 0;
  const on = !!season && current >= 1 && current <= TRADE_DEADLINE_WEEK && league.league.status !== "complete";
  useEffect(() => { if (on) ensureKickoff(season); }, [on, season]);
  const at = kickoff.value;
  const [now, setNow] = useState(Date.now());
  const left = at ? at.getTime() - now : null;
  useEffect(() => {
    if (!on || !at) return;
    const t = setInterval(() => setNow(Date.now()), left != null && left < 3_600_000 ? 1000 : 30_000);
    return () => clearInterval(t);
  }, [on, at, left != null && left < 3_600_000]);
  if (!on || at === undefined) return null;
  if (left != null && left <= 0) return null;
  const when = at ? at.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : null;
  const d = left != null ? Math.floor(left / 864e5) : 0, h = left != null ? Math.floor(left / 36e5) % 24 : 0,
    m = left != null ? Math.floor(left / 6e4) % 60 : 0, s = left != null ? Math.floor(left / 1e3) % 60 : 0;
  const urgent = left != null && left < 864e5;
  return <div role="timer" aria-live="off" class={`deadline${urgent ? " urgent" : ""}`} aria-label={at ? `Trade deadline in ${d} days ${h} hours ${m} minutes, ${when}` : `Trade deadline: week ${TRADE_DEADLINE_WEEK} kickoff`}>
    <span class="dl-k label">Trade deadline</span>
    {at ? <span class="dl-clock board-num" aria-hidden="true">
      {d ? <><b>{d}</b><i>d</i></> : null}<b>{d ? pad(h) : h}</b><i>h</i><b>{pad(m)}</b><i>m</i>{!d && !h ? <><b>{pad(s)}</b><i>s</i></> : null}
    </span> : null}
    <span class="dl-when">{at ? `Week ${TRADE_DEADLINE_WEEK} kickoff · ${when}` : `Kickoff of week ${TRADE_DEADLINE_WEEK}`}</span>
  </div>;
}
