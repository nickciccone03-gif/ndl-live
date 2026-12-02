// One store for the app: the live league (polled), league history (loaded once per session) and the update stamp.
// Components read the signals; a poll replaces `league` only, so sort, scroll and open sheets keep their state.
import { signal, computed, effect } from "@preact/signals";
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
    .then((d) => { league.value = d; lastOk.value = Date.now(); leagueError.value = null; refreshLive(); })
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
const pendingPlayers = new Set();
export function ensurePlayers(ids) {
  const have = players.value;
  const missing = ids.filter((id) => id && id !== "0" && !(have && id in have));
  if (!missing.length) return;
  // Ids asked for while a load runs wait for it, then go out together in one follow-up load.
  if (playersLoad) { for (const id of missing) pendingPlayers.add(id); return; }
  playersLoad = loadPlayers(missing)
    .then((map) => { players.value = { ...(players.value ?? {}), ...map }; })
    .catch((e) => console.error(e))
    .finally(() => {
      playersLoad = null;
      const next = [...pendingPlayers]; pendingPlayers.clear();
      if (next.length) ensurePlayers(next);
    });
}

// Live game state and projections for the week on the board, refreshed with each poll (ESPN) or every 15 minutes
// (projections). `liveWeek` is the week they belong to, so a stale result never shows on another week.
import { espnGames, weekProjections, futureSchedule } from "./connectors.js";
import { matchupForecast, seasonForecast, hindsight } from "../forecast.js";

export const espn = signal(null);
export const weekProj = signal(null);
export const liveWeek = signal(null);
export async function refreshLive() {
  const d = league.value;
  if (!d || !d.inProgress) return;
  const [games, proj] = await Promise.all([espnGames(d.league.season, d.shown), weekProjections(d.league.season, d.shown, d.league.scoring_settings)]);
  espn.value = games; weekProj.value = proj; liveWeek.value = d.shown;
  // A starter the projections don't place on a team (ruled out, no row) would hide his game's chance; the player
  // list knows his team, so load it for just those cases.
  const unplaced = d.matchups.flat().flatMap((s) => s.starters.map((x) => x.id)).filter((id) => id && id !== "0" && !/^[A-Z]{2,3}$/.test(id) && !proj?.teams.has(id));
  if (unplaced.length) ensurePlayers(unplaced);
}

/** Each game's live forecast for the current week (empty until ESPN or projections answer). */
export const liveForecast = computed(() => {
  const d = league.value;
  if (!d || liveWeek.value !== d.shown || !d.inProgress) return null;
  return matchupForecast(d.matchups, players.value, espn.value, weekProj.value?.points ?? null, weekProj.value?.teams ?? null);
});

// Power rankings and season odds: projections for every week left plus the remaining schedule, loaded once a
// screen needs them and recomputed when the league or the live forecast changes.
export const forecastInputs = signal(null);
let inputsLoad = null;
export function ensureForecast() {
  const d = league.value;
  if (!d || forecastInputs.value?.completed === d.completed || inputsLoad) return;
  const start = d.league.settings.playoff_week_start;
  const weeks = []; for (let w = d.completed + 1; w <= start + 2; w++) weeks.push(w);
  inputsLoad = Promise.all([
    Promise.all(weeks.map((w) => weekProjections(d.league.season, w, d.league.scoring_settings).then((p) => [w, p]))),
    futureSchedule(LEAGUE, d.completed + 1, d.lastRegular),
  ]).then(([proj, schedule]) => {
    forecastInputs.value = { completed: d.completed, projByWeek: new Map(proj.filter(([, p]) => p).map(([w, p]) => [w, p.points])), schedule };
  }).catch((e) => console.error(e)).finally(() => { inputsLoad = null; });
  ensurePlayers(weekPlayerIds(d));
  ensureHistory();
}

// Season odds, live and pre-week. 5,000 simulated seasons take a phone over a second, so they run in a worker
// (oddsWorker.js) and rerun only when the inputs move meaningfully: a new final week, history arriving, a roster
// changing, or a live projected final changing by a point or more. The last result stays on screen while the next one
// runs.
// `baseOdds` is the same simulation without this week's live finals (the homepage's swing and notch); when no game
// is live the two are one run.
export const seasonOdds = signal(null);
export const baseOdds = signal(null);
const oddsRunning = signal(0), oddsWaiting = signal(false);
/** Simulations running, or waiting on the player list: until then a missing result means "loading", not "unavailable". */
export const oddsBusy = computed(() => oddsRunning.value > 0 || oddsWaiting.value);
let oddsWorker = null, liveKey = null, baseKey = null;
const asked = new Set();
function simulate(key, d, inp, P, liveFinals, liveSd = null) {
  if (asked.has(key)) return;
  asked.add(key); oddsRunning.value = asked.size;
  const args = { key, d, H: history.value, P, projByWeek: inp.projByWeek, schedule: inp.schedule, liveFinals, liveSd };
  const done = (value) => {
    asked.delete(key); oddsRunning.value = asked.size;
    if (key === liveKey) seasonOdds.value = value;
    if (key === baseKey) baseOdds.value = value;
  };
  try {
    oddsWorker ??= new Worker(new URL("./oddsWorker.js", import.meta.url), { type: "module" });
    const onMessage = ({ data }) => { if (data.key !== key) return; oddsWorker.removeEventListener("message", onMessage); done(data.value); };
    oddsWorker.addEventListener("message", onMessage);
    oddsWorker.postMessage(args);
  } catch (e) {
    // No worker (an old browser, or the inputs wouldn't clone): run it here.
    console.error(e);
    let value = null;
    try { value = seasonForecast(d, args.H, P, inp.projByWeek, inp.schedule, { liveFinals, liveSd }); } catch (err) { console.error(err); }
    done(value);
  }
}
effect(() => {
  const d = league.value, inp = forecastInputs.value, P = players.value, H = history.value;
  if (!d || !inp || inp.completed !== d.completed || d.completed >= d.lastRegular) { liveKey = baseKey = null; seasonOdds.value = null; baseOdds.value = null; oddsWaiting.value = false; return; }
  // Every rostered player first: screens load this week's starters ahead of the rest, and a simulation run on that
  // partial list leaves every other player out of the later weeks' lineups (and wouldn't run again). A pickup mid-session
  // is asked for here, with the last result left on screen.
  const unknown = d.playerIds.filter((id) => id && id !== "0" && !(P && id in P));
  oddsWaiting.value = unknown.length > 0;
  if (unknown.length) { ensurePlayers(unknown); return; }
  const live = liveForecast.value, useLive = live?.every((m) => m.win);
  const liveFinals = useLive ? new Map(d.matchups.flatMap((g, i) => g.map((s, k) => [s.team.id, live[i].sides[k].projectedFinal]))) : null;
  // Each side's spread over what it still has to play (the matchup forecast's variance), for the live week.
  const liveSd = useLive ? new Map(d.matchups.flatMap((g, i) => g.map((s, k) => [s.team.id, Math.sqrt(Math.max(0, live[i].sides[k].variance))]))) : null;
  // Who each team can start (forecast.js weekExpected): a trade, pickup, drop, or IR or taxi move reruns the odds.
  const rosters = Object.entries(d.rosters).map(([id, r]) => [id, r.players.filter((x) => !r.reserve.includes(x) && !r.taxi.includes(x)).sort()]);
  const stage = JSON.stringify([d.completed, !!H]) + " ", nextBase = stage + JSON.stringify(rosters);
  // The key moves with a live final changing by a point, or a side's remaining spread by a point (a game ending).
  const nextLive = liveFinals ? nextBase + JSON.stringify([...liveFinals].map(([id, v]) => [id, Math.round(v), Math.round(liveSd.get(id) ?? 0)])) : nextBase;
  // A new stage (a final week, history arriving) clears the last result; anything else leaves it up until the next.
  const fresh = (key) => !key?.startsWith(stage);
  if (nextBase !== baseKey) { if (fresh(baseKey)) baseOdds.value = null; baseKey = nextBase; simulate(nextBase, d, inp, P, null); }
  if (nextLive !== liveKey) { if (fresh(liveKey)) seasonOdds.value = null; liveKey = nextLive; simulate(nextLive, d, inp, P, liveFinals, liveSd); }
});

/** Every player on a roster now or in any finished week's lineup or bench: best lineups need all their positions. */
const weekPlayerIds = (d) => [...new Set([...d.playerIds, ...Object.values(d.weeks).flat(2).flatMap((s) => [...s.starters, ...s.bench].map((x) => x.id))])].filter((id) => id && id !== "0");

export const hindsightAll = computed(() => {
  const d = league.value, P = players.value;
  // Until every past player is known, best lineups would come out short, so nothing is shown.
  return d && P && d.completed && weekPlayerIds(d).every((id) => id in P) ? hindsight(d, P) : null;
});

// A past week's projections, for the homepage's week leaders (projected and over or under). Loaded once a week.
export const pastProj = signal({});
const pastLoads = {};
export function ensureWeekProjections(w) {
  const d = league.value;
  if (!d || pastProj.value[w] !== undefined || pastLoads[w]) return;
  pastLoads[w] = weekProjections(d.league.season, w, d.league.scoring_settings)
    .then((p) => { pastProj.value = { ...pastProj.value, [w]: p?.points ?? null }; })
    .catch(() => { pastProj.value = { ...pastProj.value, [w]: null }; })
    .finally(() => { delete pastLoads[w]; });
}
