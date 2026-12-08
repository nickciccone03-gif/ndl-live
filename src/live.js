// How a week and a game stand right now; shared by the scorebugs, the matchup sheet, team pages and the ticker. No imports.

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

/**
 * A side's leaders for the ticker, best first, as { id, points, proj } (`proj`: a projection, not points scored). Before
 * kickoff, its best projections. Once the week is final, its top scorers. While it's live, its top scorers so far, then
 * its best projections still to play: a starter whose game hasn't started shows his projection, never his 0. `f` is the
 * side's live forecast (rows by player id, with ESPN's game state). Without ESPN the state is unknown, so a 0 counts as
 * not played yet. Starters on a bye are left out.
 */
export function sideLeaders(s, f, status, n = 2) {
  const rows = s.starters.filter((x) => x.id && x.id !== "0").map((x) => ({ x, r: f?.rows?.[x.id] ?? null })).filter(({ r }) => r?.state !== "bye");
  const scored = (list) => [...list].sort((a, b) => b.x.points - a.x.points).map(({ x }) => ({ id: x.id, points: x.points, proj: false }));
  const projected = (list) => list.filter(({ r }) => r?.projection != null).sort((a, b) => b.r.projection - a.r.projection)
    .map(({ x, r }) => ({ id: x.id, points: r.projection, proj: true }));
  if (status === "final") return scored(rows).slice(0, n);
  if (status === "soon") return projected(rows).slice(0, n);
  const started = ({ x, r }) => r?.state === "playing" || r?.state === "final" || ((!r || r.state === "unknown") && x.points !== 0);
  return [...scored(rows.filter(started)), ...projected(rows.filter((y) => !started(y)))].slice(0, n);
}

/** The side that's ahead, or null for a tie or a 0–0. */
export function leaderOf(g) {
  const top = Math.max(...g.map((s) => s.points));
  return top > 0 && g.filter((s) => s.points === top).length === 1 ? g.find((s) => s.points === top) : null;
}
