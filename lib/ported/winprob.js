// Ported from Dynasty Command: services/api/src/matchup/report.ts (playerState, pace, remainingExpected, varianceScale,
// winProbability, normalCdf) and services/api/src/intelligence/projected-points.ts (scoringCoefficients, alignedStats,
// scoreStatLine). Here a player's projection is Sleeper's stat line scored with the league's rules; Dynasty Command's
// Sleeper + ESPN blend isn't ported. No link back.

/** The league's scoring rules as numeric coefficients, zeros dropped. */
export function scoringCoefficients(raw) {
  const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return Object.fromEntries(Object.entries(settings).flatMap(([key, value]) => {
    const n = Number(value);
    return Number.isFinite(n) && n !== 0 ? [[key, n]] : [];
  }));
}

/** Field-goal brackets the projections report under another name (see the source for the 50+/60+ history). */
export function alignedStats(stats, scoring) {
  const aligned = { ...stats };
  if (scoring.fgm_50p === undefined && scoring.fgm_50_59 !== undefined && aligned.fgm_50_59 === undefined && aligned.fgm_50p !== undefined) {
    const sixty = aligned.fgm_60p ?? ((aligned.fgm_lng ?? 0) >= 60 && aligned.fgm_50p >= 1 ? 1 : 0);
    aligned.fgm_50_59 = Math.max(0, aligned.fgm_50p - sixty);
    if (aligned.fgm_60p === undefined && sixty) aligned.fgm_60p = sixty;
  }
  if (aligned.fgmiss === undefined) {
    const brackets = Object.entries(stats).filter(([key]) => key.startsWith("fgmiss_"));
    if (brackets.length) aligned.fgmiss = brackets.reduce((sum, [, value]) => sum + value, 0);
  }
  return aligned;
}

/** Points for one stat line under the league's scoring. */
export function scoreStatLine(stats, scoring) {
  const aligned = alignedStats(stats, scoring);
  let total = 0;
  for (const [key, coefficient] of Object.entries(scoring)) total += (aligned[key] ?? 0) * coefficient;
  return total;
}

/** A player's state from his NFL team's game: bye, final, playing, scheduled or unknown. */
export function playerState(game, bye) {
  if (bye) return "bye";
  const phase = game?.phase;
  if (phase === "final") return "final";
  if (phase === "in_progress") return "playing";
  if (phase === "scheduled" || phase === "postponed") return "scheduled";
  return "unknown";
}

/** Expected final points: what he has plus the projection's share of the regulation time still to play. */
export function pace(state, points, projection, secondsRemaining, absent) {
  if (state === "bye") return 0;
  if (state === "final") return points ?? 0;
  if (state === "scheduled") return absent ? 0 : projection;
  if (state === "playing") return secondsRemaining === null ? null : (points ?? 0) + (projection ?? 0) * Math.max(0, Math.min(1, secondsRemaining / 3600));
  return points ?? projection;
}

/**
 * The spread of a starter's points still to play, as a variance proportional to the points expected from here: k = 3.5
 * puts a 15-point projection at about ±7 and a 130-point lineup at about ±21.
 */
export const varianceScale = 3.5;

/** Points a starter is still expected to add: all of his pace before kickoff, the projection's unplayed share during his game. */
export function remainingExpected(p) {
  if (p.state === "final" || p.state === "bye") return 0;
  if (p.state === "scheduled") return Math.max(0, p.pace ?? 0);
  const share = p.state === "playing" && p.game?.secondsRemaining != null ? Math.max(0, Math.min(1, p.game.secondsRemaining / 3600)) : 1;
  return Math.max(0, p.projection ?? 0) * share;
}

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
export function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * The chance the first team finishes ahead: a normal approximation of the final margin, centered on the projected
 * margin, with variance only from points still to play. Banked points carry none, so it settles toward 0 or 1.
 */
export function winProbability(margin, variance) {
  if (variance <= 1e-9) return margin > 0.005 ? 1 : margin < -0.005 ? 0 : 0.5;
  return normalCdf(margin / Math.sqrt(variance));
}
