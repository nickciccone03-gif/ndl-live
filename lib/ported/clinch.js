// Ported from Dynasty Command: lib/standings.ts (weeksLeft, clinchStatus), adapted to standings.js teams
// (w, l, t). No link back.

/**
 * Clinched and eliminated, by record alone and conservatively: a team clinches a place when fewer teams than there are
 * places can still reach its win share; it's eliminated when that many teams are already out of its reach. Ties on
 * record are never assumed to break its way, so marks come late but never wrong.
 * Returns "bye" | "playoffs" | "eliminated" | null.
 */
export function clinchStatus(team, { teams, completed, lastRegular, byes, playoffTeams }) {
  if (!completed || lastRegular == null) return null;
  const left = Math.max(0, lastRegular - completed);
  const share = (t) => t.w + t.t / 2;
  const others = teams.filter((other) => other.id !== team.id);
  const clinched = (places) => others.filter((other) => share(other) + left >= share(team)).length < places;
  if (byes && clinched(byes)) return "bye";
  if (playoffTeams && clinched(playoffTeams)) return "playoffs";
  if (playoffTeams && others.filter((other) => share(other) > share(team) + left).length >= playoffTeams) return "eliminated";
  return null;
}
