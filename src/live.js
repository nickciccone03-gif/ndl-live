// How a week and a game stand right now; shared by the scorebugs and the matchup sheet. No imports.

/** Final once Sleeper has scored the week; soon while every score is 0; live otherwise. */
export function weekStatus(d) {
  if (!d.inProgress) return "final";
  return d.matchups.some((g) => g.some((s) => s.points > 0)) ? "live" : "soon";
}

/** The side that's ahead, or null for a tie or a 0–0. */
export function leaderOf(g) {
  const top = Math.max(...g.map((s) => s.points));
  return top > 0 && g.filter((s) => s.points === top).length === 1 ? g.find((s) => s.points === top) : null;
}
