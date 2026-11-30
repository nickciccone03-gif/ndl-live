// The site's own feeds beyond loadLeague: ESPN's scoreboard (which NFL games have started), Sleeper's weekly
// projections, and Sleeper's pairings for the weeks still to play. Each fails soft: a missing feed returns null and
// the pages that use it hide what depends on it.
import { parseEspnScoreboard, espnScoreboardUrl } from "../lib/ported/schedule.js";
import { projectedPoints, projectionTeams } from "../forecast.js";

const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/** This week's NFL games keyed by Sleeper team code, or null when ESPN can't be read. */
export async function espnGames(season, week) {
  return parseEspnScoreboard(await json(espnScoreboardUrl(season, week)), week);
}

const projCache = new Map();
/** A week's projections: points per player under the league's scoring, and each player's NFL team. Cached 15 minutes. */
export async function weekProjections(season, week, scoring) {
  const key = `${season}:${week}`, hit = projCache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.value;
  const rows = await json(`https://api.sleeper.com/projections/nfl/${season}/${week}?season_type=regular&position[]=QB&position[]=RB&position[]=WR&position[]=TE&position[]=DEF&position[]=K`);
  const value = Array.isArray(rows) ? { points: projectedPoints(rows, scoring), teams: projectionTeams(rows) } : null;
  if (value) projCache.set(key, { at: Date.now(), value });
  return value;
}

/** Pairings for the regular-season weeks still to play: Map week → [[rosterId, rosterId]…]. */
export async function futureSchedule(leagueId, from, to) {
  const schedule = new Map();
  await Promise.all(Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).map(async (w) => {
    const rows = await json(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${w}`);
    const by = {};
    for (const r of rows ?? []) if (r.matchup_id != null) (by[r.matchup_id] ??= []).push(r.roster_id);
    schedule.set(w, Object.values(by).filter((p) => p.length === 2));
  }));
  return schedule;
}
