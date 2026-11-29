// Ported from Dynasty Command: services/api/src/lineup/schedule.ts (parseEspnScoreboard, regulationSecondsRemaining,
// sleeperTeam). The MFL half is left out (a browser can't read MFL), zod is replaced by hand checks, and with one
// feed a team missing from the scoreboard is "unknown", never a bye. No link back.

export const espnScoreboardUrl = (season, week) =>
  `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=${week}&seasontype=2&dates=${season}`;

/** ESPN's team codes in Sleeper's spelling. */
const teamAliases = { GBP: "GB", KCC: "KC", LVR: "LV", NEP: "NE", NOS: "NO", SFO: "SF", TBB: "TB", JAC: "JAX", WSH: "WAS", OAK: "LV" };
export const sleeperTeam = (code) => teamAliases[String(code).toUpperCase()] ?? String(code).toUpperCase();

/** Regulation seconds left from ESPN's quarter and clock: 900 a quarter, none in overtime, null when either is missing. */
export function regulationSecondsRemaining(phase, period, clock) {
  if (phase === "scheduled") return 3600;
  if (phase === "final") return 0;
  if (phase !== "in_progress" || period == null || clock == null || period < 1) return null;
  return period > 4 ? 0 : (4 - period) * 900 + Math.round(clock);
}

const espnPhase = (name, state, completed) => {
  if (/POSTPONED|CANCELED|SUSPENDED/.test(name)) return "postponed";
  if (completed || state === "post") return "final";
  if (state === "in") return "in_progress";
  return state === "pre" ? "scheduled" : "unknown";
};
const points = (v) => typeof v === "string" && /^\d{1,3}$/.test(v) ? Number(v) : null;

/**
 * Each NFL team's game this week, keyed by Sleeper team code: phase, kickoff, score, quarter, clock and regulation
 * seconds left. Returns null when the payload isn't the requested week's scoreboard, so callers fall back to Sleeper.
 */
export function parseEspnScoreboard(payload, week) {
  if (!payload || payload.week?.number !== week || !Array.isArray(payload.events) || payload.events.length > 20) return null;
  const games = new Map();
  for (const event of payload.events) {
    const status = event?.status, type = status?.type, competitors = event?.competitions?.[0]?.competitors;
    if (!type || typeof type.name !== "string" || !Array.isArray(competitors) || competitors.length !== 2 || !event.date) return null;
    const phase = espnPhase(type.name, String(type.state ?? ""), !!type.completed);
    const period = Number.isInteger(status.period) ? status.period : null, clock = typeof status.clock === "number" ? status.clock : null;
    const started = phase === "in_progress" || phase === "final";
    const [a, b] = competitors.map((c) => sleeperTeam(c?.team?.abbreviation ?? ""));
    const [sa, sb] = competitors.map((c) => started ? points(c?.score) : null);
    const live = { kickoff: new Date(event.date).toISOString(), phase, period: started ? period : null,
      clock: phase === "in_progress" ? status.displayClock ?? null : null, secondsRemaining: regulationSecondsRemaining(phase, period, clock) };
    if (games.has(a) || games.has(b)) return null;
    games.set(a, { team: a, opponent: b, score: sa, opponentScore: sb, ...live });
    games.set(b, { team: b, opponent: a, score: sb, opponentScore: sa, ...live });
  }
  return games;
}
