// Live game state, win likelihood, power rankings, season odds and hindsight, built from loadLeague results, ESPN's
// scoreboard and Sleeper's projections (all fetched by the caller). No DOM and no fetches, so node and vitest run it.
import { bestLineup, fantasyPositions } from "./lib/ported/lineup.js";
import { scoringCoefficients, scoreStatLine, playerState, pace, remainingExpected, varianceScale, winProbability } from "./lib/ported/winprob.js";
import { powerResultsWeight, powerScores } from "./lib/ported/power.js";
import { simulateSeason, seedFrom, weeklySpread, strengthDoubtFor } from "./lib/ported/sim.js";
import { hindsightOf } from "./lib/ported/hindsight.js";

/** Sleeper projection rows → Map player id → that week's projected points under the league's scoring. */
export function projectedPoints(rows, scoringSettings) {
  const scoring = scoringCoefficients(scoringSettings);
  const out = new Map();
  for (const r of rows ?? []) if (r?.player_id && r.stats && (r.stats.gp ?? 1) > 0) out.set(String(r.player_id), Math.max(0, scoreStatLine(r.stats, scoring)));
  return out;
}

/** Sleeper projection rows → Map player id → his NFL team that week (defenses are keyed by their team code). */
export function projectionTeams(rows) {
  const out = new Map();
  for (const r of rows ?? []) if (r?.player_id && r.team) out.set(String(r.player_id), r.team);
  return out;
}

/**
 * Each side of each game this week: every player's state, projection and pace, the lineup's projected final, the
 * counts still to play, and the win chance. `games` is the ESPN map (or null), `proj` this week's projectedPoints map
 * (or null), `players` the loadPlayers map. Without ESPN, a player's state is unknown and his points stand as they are.
 */
export function matchupForecast(matchups, players, games, proj, teams = null) {
  return matchups.map((g) => {
    const sides = g.map((s) => {
      const rows = s.starters.filter((x) => x.id && x.id !== "0").map((x) => {
        const team = players?.[x.id]?.team || teams?.get(x.id) || (/^[A-Z]{2,3}$/.test(x.id) ? x.id : null);
        const game = games && team ? games.get(team) ?? null : null;
        // One feed can't prove a bye, but a full scoreboard (13+ games) without his team is one.
        const bye = !!games && !!team && !game && games.size >= 26;
        const state = games ? playerState(game, bye) : "unknown";
        const projection = proj ? proj.get(x.id) ?? null : null;
        const pc = pace(state, x.points, projection, game?.secondsRemaining ?? null, state === "scheduled" && proj && projection === null);
        return { id: x.id, state, game, projection, pace: pc, remaining: remainingExpected({ state, projection, pace: pc, game }) };
      });
      const counts = { toPlay: 0, playing: 0, done: 0, unknown: 0 };
      for (const r of rows) counts[r.state === "scheduled" ? "toPlay" : r.state === "playing" ? "playing" : r.state === "final" || r.state === "bye" ? "done" : "unknown"]++;
      const gaps = rows.filter((r) => r.pace === null).length;
      return { rows: Object.fromEntries(rows.map((r) => [r.id, r])), counts, gaps,
        projectedFinal: rows.reduce((n, r) => n + (r.pace ?? 0), 0), variance: varianceScale * rows.reduce((n, r) => n + r.remaining, 0) };
    });
    // A chance needs both sides' projections and a known state for every starter; otherwise it isn't shown.
    const known = proj && games && sides.every((s) => !s.gaps && !s.counts.unknown);
    const p = sides.length === 2 && known ? winProbability(sides[0].projectedFinal - sides[1].projectedFinal, sides[0].variance + sides[1].variance) : null;
    return { sides, win: p === null ? null : [p, 1 - p] };
  });
}

/** A roster's best-lineup projection for a week from Sleeper's projections (IR and taxi players can't start). */
function weekExpected(d, rosterId, proj, players) {
  const r = d.rosters[rosterId];
  if (!r || !proj) return null;
  const out = new Set([...r.reserve, ...r.taxi]);
  const bench = r.players.filter((id) => !out.has(id)).map((id) => ({ id, points: proj.get(id) ?? 0 }));
  const best = bestLineup({ starters: [], bench }, d.slots, players);
  return best.total > 0 ? best.total : null;
}

/**
 * Power rankings and season odds. `projByWeek` maps each remaining week to its projectedPoints map; `schedule` maps
 * each remaining regular-season week to its [rosterId, rosterId] pairs; `H` is loadHistory's result (for the weekly
 * spread); `liveFinals` optionally maps rosterId → this week's projected final while the week is being played.
 */
export function seasonForecast(d, H, players, projByWeek, schedule, { liveFinals = null, liveSd = null, runs = 5000 } = {}) {
  const last = d.lastRegular, start = d.league.settings.playoff_week_start;
  const weeks = []; for (let w = d.completed + 1; w <= start + 2; w++) weeks.push(w);
  if (!weeks.length || d.completed >= last) return null;
  const regularLeft = weeks.filter((w) => w <= last);
  // Each week's expected points from projections alone. Strength (power) comes from these, never from this week's
  // live finals: a big live week must not read as a weaker team for the weeks after it.
  const expected = Object.fromEntries(d.teams.map((t) => [t.id, weeks.map((w) => weekExpected(d, t.id, projByWeek.get(w), players))]));
  if (d.teams.some((t) => regularLeft.some((w, i) => expected[t.id][i] === null))) return null;
  const isLive = (id, w) => w === d.shown && !!liveFinals?.has(id);

  // Power: projected points a week over the regular weeks left, blended with points scored a game.
  const games = d.completed, weight = powerResultsWeight(games);
  const projectedOf = (id) => { const v = expected[id].slice(0, regularLeft.length); return v.reduce((a, b) => a + b, 0) / v.length; };
  const rows = d.teams.map((t) => ({ id: t.id, projected: projectedOf(t.id), scored: t.games ? t.pf / t.games : null }));
  const { scores } = powerScores(rows, weight);
  const rank = (vals) => { const order = vals.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]); const r = new Array(vals.length); order.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const ranks = rank(scores);
  // Last week's rank: the same projection, with one fewer week of results (that week's points and game taken off).
  const lastWeek = d.weeks[d.completed] ?? [];
  const prior = d.teams.map((t, i) => {
    const g = lastWeek.find((x) => x.some((s) => s.team.id === t.id)), mine = g?.find((s) => s.team.id === t.id);
    const n = t.games - (mine ? 1 : 0);
    return { projected: rows[i].projected, scored: n > 0 ? (t.pf - (mine?.points ?? 0)) / n : null };
  });
  const priorRanks = games > 1 ? rank(powerScores(prior, powerResultsWeight(games - 1)).scores) : null;

  // Season odds: the simulation from each team's expected points, shifted to its power score.
  const spread = weeklySpread((H?.games.regular ?? []).flatMap((g) => [{ season: g.year, team: g.a, points: g.ap }, { season: g.year, team: g.b, points: g.bp }]), Number(d.league.season));
  const played = Object.entries(d.weeks).flatMap(([w, pairs]) => pairs.filter((g) => g.length === 2).map(([a, b]) => ({ week: Number(w), a: a.team.id, b: b.team.id, ap: a.points, bp: b.points })));
  const simTeams = d.teams.map((t, i) => ({ id: t.id, wins: t.w, losses: t.l, ties: t.t, pointsFor: t.pf,
    // Weeks to come shift to the team's power; the live week is its projected final as it stands, unshifted.
    expected: expected[t.id].map((v, k) => isLive(t.id, weeks[k]) ? liveFinals.get(t.id) : v === null ? null : v + (scores[i] - rows[i].projected)),
    // The live week's spread is what's still to play (from the matchup forecast), not a whole week's.
    liveSd: liveFinals?.has(t.id) && liveSd?.has(t.id) ? liveSd.get(t.id) : null }));
  const evidence = JSON.stringify([d.league.season, d.completed, simTeams.map((t) => [t.id, t.wins, Math.round(t.pointsFor), t.expected.map((v) => Math.round(v ?? 0))])]);
  const odds = simulateSeason({ teams: simTeams, weeks, schedule, liveWeek: liveFinals ? d.shown : null, playoffWeekStart: start, playoffTeams: d.league.settings.playoff_teams ?? 6, byes: 2,
    spread: spread.spread, strengthDoubt: strengthDoubtFor(spread), runs, seed: seedFrom(evidence), played });
  return {
    spread, runs, weeks, weight,
    teams: d.teams.map((t, i) => ({ id: t.id, power: scores[i], rank: ranks[i], lastRank: priorRanks?.[i] ?? null, projected: rows[i].projected, ...odds.get(t.id) })),
  };
}

/**
 * Could've and would've for every team over the finished weeks, from each side's best lineup. A team whose weekly bests
 * don't add up to Sleeper's potential points (to the hundredth) gets `ok: false`, and pages leave it out.
 */
export function hindsight(d, players) {
  const best = new Map(), byWeek = new Map();
  for (const [w, pairs] of Object.entries(d.weeks)) for (const g of pairs) for (const s of g) {
    const b = bestLineup(s, d.slots, players);
    best.set(`${w}:${s.team.id}`, b.total);
    byWeek.set(Number(w), [...byWeek.get(Number(w)) ?? [], { id: s.team.id, best: b.total }]);
  }
  return Object.fromEntries(d.teams.map((t) => {
    const weeks = Object.entries(d.weeks).map(([w, pairs]) => {
      const g = pairs.find((x) => x.some((s) => s.team.id === t.id));
      if (!g) return null;
      const me = g.find((s) => s.team.id === t.id), opp = g.find((s) => s !== me);
      return { week: Number(w), best: best.get(`${w}:${t.id}`), opponentBest: opp ? best.get(`${w}:${opp.team.id}`) : null, opponentId: opp?.team.id ?? null,
        result: !opp ? null : me.points > opp.points ? "W" : me.points < opp.points ? "L" : "T", points: me.points, against: opp?.points ?? null };
    }).filter(Boolean);
    const h = hindsightOf(weeks, (w) => (byWeek.get(w) ?? []).filter((x) => x.id !== t.id).map((x) => x.best));
    const total = weeks.reduce((n, w) => n + (w.best ?? 0), 0);
    return [t.id, { ...h, ok: Math.abs(total - t.pp) <= 0.005 }];
  }));
}

export { fantasyPositions };
