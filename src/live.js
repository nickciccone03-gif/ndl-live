// How a week and a game stand right now; shared by the scorebugs, the matchup sheet and team pages. No imports.

/** Final once Sleeper has scored the week; soon while every score is 0; live otherwise. */
export function weekStatus(d) {
  if (!d.inProgress) return "final";
  return d.matchups.some((g) => g.some((s) => s.points > 0)) ? "live" : "soon";
}

/**
 * A side's projected final before kickoff. Without ESPN every starter's state is unknown and the model's final is
 * just the points so far (0), so fall back to the sum of Sleeper's projections; null when there are none.
 */
export function projOf(f) {
  if (!f) return null;
  if (!f.counts.unknown) return f.projectedFinal;
  const p = Object.values(f.rows).map((r) => r.projection).filter((x) => x != null);
  return p.length ? p.reduce((a, b) => a + b, 0) : null;
}

/** The side that's ahead, or null for a tie or a 0–0. */
export function leaderOf(g) {
  const top = Math.max(...g.map((s) => s.points));
  return top > 0 && g.filter((s) => s.points === top).length === 1 ? g.find((s) => s.points === top) : null;
}
