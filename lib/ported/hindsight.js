// Ported from Dynasty Command: services/api/src/intelligence/standings.ts (hindsightOf). Each week's best lineup comes
// from this site's ported solver (lineup.js) instead of Dynasty Command's optimalLineupPoints. No link back.

/**
 * Would've won, could've lost and the optimal all-play record from a team's weeks.
 * weeks: [{ week, best, opponentBest, opponentId, result: "W"|"L"|"T", points, against }]; othersBest(week) gives every
 * other team's best that week.
 */
export function hindsightOf(weeks, othersBest) {
  const out = { games: 0, optimal: { wins: 0, losses: 0, ties: 0 }, wouldHaveWon: [], couldHaveLost: [] };
  const level = (a, b) => Math.abs(a - b) < 0.005;
  for (const w of weeks) {
    if (w.best === null) continue;
    for (const other of othersBest(w.week)) {
      if (level(w.best, other)) out.optimal.ties += 1; else if (w.best > other) out.optimal.wins += 1; else out.optimal.losses += 1;
    }
    if (w.opponentBest === null) continue;
    out.games += 1;
    if (w.result === "L" && w.best > w.against + 0.005) out.wouldHaveWon.push({ week: w.week, opponentId: w.opponentId, best: w.best, against: w.against });
    if (w.result === "W" && w.opponentBest > w.points + 0.005) out.couldHaveLost.push({ week: w.week, opponentId: w.opponentId, points: w.points, opponentBest: w.opponentBest });
  }
  return out;
}
