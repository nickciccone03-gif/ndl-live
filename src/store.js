// One store for the app: the live league (polled), league history (loaded once per session) and the update stamp.
// Components read the signals; a poll replaces `league` only, so sort, scroll and open sheets keep their state.
import { signal, computed } from "@preact/signals";
import { loadLeague, loadPlayers } from "../standings.js";
import { loadHistory } from "../history.js";

export const NDL_LEAGUE = "1359577686959222784";
export const LEAGUE = new URLSearchParams(location.search).get("league") || NDL_LEAGUE;
const POLL_MS = 60_000;
const HISTORY_MAX_AGE_MS = 6 * 3600_000;

export const league = signal(null);
export const leagueError = signal(null);
export const lastOk = signal(null);
export const history = signal(null);
export const historyError = signal(null);
export const now = signal(Date.now());

/** The update stamp turns stale after three missed polls. */
export const stale = computed(() => lastOk.value !== null && now.value - lastOk.value > POLL_MS * 3);

let inFlight = null;
export function refresh() {
  inFlight ??= loadLeague(LEAGUE)
    .then((d) => { league.value = d; lastOk.value = Date.now(); leagueError.value = null; })
    .catch((e) => { console.error(e); leagueError.value = e; })
    .finally(() => { inFlight = null; });
  return inFlight;
}

let historyAt = 0, historyLoad = null;
/** History screens call this when they mount; it loads once and again only after six hours. */
export function ensureHistory() {
  if (LEAGUE !== NDL_LEAGUE) return Promise.resolve();
  if (history.value && Date.now() - historyAt < HISTORY_MAX_AGE_MS) return Promise.resolve();
  historyLoad ??= loadHistory(LEAGUE, "data/history.json")
    .then((h) => { history.value = h; historyAt = Date.now(); historyError.value = null; })
    .catch((e) => { console.error(e); historyError.value = e; })
    .finally(() => { historyLoad = null; });
  return historyLoad;
}

let started = false;
export function startPolling() {
  if (started) return;
  started = true;
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
  setInterval(() => { now.value = Date.now(); }, 15_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

// Past weeks are final, so each loads once per session; the current week is `league`, kept fresh by the poll.
export const weekViews = signal({});
const weekLoads = {};
export function ensureWeek(w) {
  const d = league.value;
  if (!d || w === d.shown || weekViews.value[w] || weekLoads[w]) return;
  weekLoads[w] = loadLeague(LEAGUE, w)
    .then((v) => { weekViews.value = { ...weekViews.value, [w]: v }; })
    .catch((e) => console.error(e))
    .finally(() => { delete weekLoads[w]; });
}
/** The league as seen from week `w`: the live data for the current week, else that week's load (or null while it loads). */
export const viewOf = (w) => (!league.value || w == null || w === league.value.shown ? league.value : weekViews.value[w] ?? null);

// Player names, positions and injuries (Sleeper's list, cached a day by loadPlayers).
export const players = signal(null);
let playersLoad = null;
export function ensurePlayers(ids) {
  const have = players.value;
  if (have && ids.every((id) => !id || id === "0" || id in have)) return;
  playersLoad ??= loadPlayers(ids)
    .then((map) => { players.value = { ...(players.value ?? {}), ...map }; })
    .catch((e) => console.error(e))
    .finally(() => { playersLoad = null; });
}
