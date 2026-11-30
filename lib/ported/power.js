// Ported from Dynasty Command: services/api/src/intelligence/power-score.ts, copied as is (types removed). No link back.

/**
 * Scoring's share of the power score: games ÷ (games + 4). Fitted on the league's 2016–2025 seasons, where points scored
 * a game predicted the rest of a season better than any roster-only number from three games on.
 */
export function powerResultsWeight(games) {
  return games > 0 && Number.isFinite(games) ? games / (games + 4) : 0;
}

/** One team's blend of projected points a week and points scored a game, or whichever exists. */
export function powerScore(projected, scored, weight) {
  if (projected === null && scored === null) return null;
  if (projected === null) return scored;
  if (scored === null) return projected;
  return (1 - weight) * projected + weight * scored;
}

/**
 * Power scores: expected points a week. A best-lineup projection runs above what teams go on to score, so when every
 * team has both numbers each projection first comes down by the league's average gap (`offset`), then blends with
 * points scored a game. The offset is the same for every team, so it sets the level of the score and never the order.
 */
export function powerScores(rows, weight) {
  const complete = rows.length > 0 && rows.every((row) => row.projected !== null && row.scored !== null);
  const average = (pick) => rows.reduce((sum, row) => sum + pick(row), 0) / rows.length;
  const offset = complete ? average((row) => row.projected) - average((row) => row.scored) : null;
  return { offset, scores: rows.map((row) => powerScore(row.projected === null || offset === null ? row.projected : row.projected - offset, row.scored, weight)) };
}
