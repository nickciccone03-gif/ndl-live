// Who ran each franchise (data/owners.json): stints by season, and each person's career across every franchise they
// ran. The site keys everything by franchise; this credits a franchise's seasons to whoever held it that year.
// No DOM, so node can check it too. `O` is the parsed data/owners.json, `H` is loadHistory's result.
//
// Basis: records (W-L, win %, points, head-to-head) count every regular-season and playoff game played, the season in
// progress included so far. Titles, finals and lost finals only come from finished seasons; playoff trips count a
// season once its seeds are set. `live` is the season in progress, so pages can say "through week N".
const pct = (w, l, t) => (w + l + t ? (w + t / 2) / (w + l + t) : null);
const ROUND = (i, n) => n - i === 1 ? "final" : n - i === 2 ? "semifinal" : "quarterfinal";

/** The person ids who ran franchise `fid` in `year` (two or more are co-owners). */
export function ownersIn(O, fid, year) {
  const s = (O.franchises[fid] ?? []).find((x) => year >= x.from && year <= (x.to ?? Infinity));
  return s ? s.owners : [];
}

/** Names for a franchise in a year, joined: "Jared Mullen", or "A & B" for co-owners. */
export const ownerName = (O, fid, year) => ownersIn(O, fid, year).map((p) => O.people[p] ?? p).join(" & ");

/** Problems with the file against the seasons each franchise played: gaps, overlaps, unknown people. */
export function ownershipProblems(O, seasonsByFid) {
  const out = [];
  for (const [fid, years] of Object.entries(seasonsByFid)) {
    const stints = O.franchises[fid] ?? [];
    for (const y of years) {
      const n = stints.filter((s) => y >= s.from && y <= (s.to ?? Infinity)).length;
      if (n === 0) out.push(`${fid} ${y}: no owner`);
      if (n > 1) out.push(`${fid} ${y}: ${n} stints overlap`);
    }
    for (const s of stints) {
      if (!s.owners?.length) out.push(`${fid} from ${s.from}: no owners named`);
      for (const p of s.owners ?? []) if (!O.people[p]) out.push(`${fid} from ${s.from}: unknown person ${p}`);
      if (s.to != null && s.to < s.from) out.push(`${fid} from ${s.from}: ends before it starts`);
    }
  }
  return out;
}

/** "2015–16", "2017–", "2015". */
export function yearsLabel(from, to) {
  if (to == null) return `${from}–`;
  if (to === from) return `${from}`;
  return `${from}–${String(to).slice(2)}`;
}

/** The name a franchise played under during a stint: its last name in those seasons, or today's name if still running. */
export function stintName(H, fid, stint) {
  if (stint.to == null) return H.managers[fid]?.name ?? fid;
  const names = H.seasons.filter((s) => s.year >= stint.from && s.year <= stint.to && s.franchises?.[fid]).sort((a, b) => b.year - a.year);
  return names[0]?.franchises[fid]?.trim() ?? H.managers[fid]?.name ?? fid;
}

/** One franchise-season: regular-season record and points, PF rank, seed, finish and how its playoffs ended. */
function seasonRows(H) {
  const out = {};
  const byYear = {};
  for (const g of H.games.regular) (byYear[g.year] ??= []).push(g);
  for (const s of H.seasons) {
    const per = {};
    for (const g of byYear[s.year] ?? []) for (const [fid, p0, p1] of [[g.a, g.ap, g.bp], [g.b, g.bp, g.ap]]) {
      const r = (per[fid] ??= { year: s.year, fid, w: 0, l: 0, t: 0, pf: 0, games: 0 });
      r.games++; r.pf += p0; p0 > p1 ? r.w++ : p0 < p1 ? r.l++ : r.t++;
    }
    const playoff = H.games.playoff.filter((g) => g.year === s.year);
    const weeks = [...new Set(playoff.map((g) => g.week))].sort((a, b) => a - b);
    const pfs = Object.values(per).map((r) => r.pf);
    for (const r of Object.values(per)) {
      const mine = playoff.filter((g) => g.a === r.fid || g.b === r.fid).sort((a, b) => a.week - b.week);
      let pw = 0, pl = 0, exit = null;
      for (const g of mine) {
        const me = g.a === r.fid ? g.ap : g.bp, them = g.a === r.fid ? g.bp : g.ap, opp = g.a === r.fid ? g.b : g.a;
        if (me > them) pw++; else if (me < them) { pl++; exit = { round: ROUND(weeks.indexOf(g.week), weeks.length), opp }; }
      }
      const champion = s.champion === r.fid;
      Object.assign(r, { pct: pct(r.w, r.l, r.t), pfRank: 1 + pfs.filter((v) => v > r.pf).length, teams: pfs.length,
        seed: s.seeds?.[r.fid] ?? null, finish: s.finishes?.[r.fid] ?? null, champion, runnerUp: s.runnerUp === r.fid,
        pw, pl, exit: champion ? { round: "won", opp: s.runnerUp } : exit, live: !!s.live, nameThen: s.franchises?.[r.fid]?.trim() ?? null });
      out[`${s.year}|${r.fid}`] = r;
    }
  }
  return out;
}

const cache = new WeakMap();
/** seasonRows, once per loaded history. */
function rowsOf(H) {
  if (!cache.has(H)) cache.set(H, seasonRows(H));
  return cache.get(H);
}

/** A franchise's season row (see seasonRows), or null if it played no regular-season games that year. */
export const franchiseSeason = (H, fid, year) => rowsOf(H)[`${year}|${fid}`] ?? null;

/**
 * Each person's career: stints, finished-season totals (record, points, playoff trips and games, byes, finals, titles
 * and lost finals), the live season apart, and one row per season held. A co-owned season counts in full for each
 * co-owner and is marked shared.
 */
export function peopleRecords(H, O) {
  const rows = rowsOf(H);
  const people = Object.fromEntries(Object.entries(O.people).map(([id, name]) => [id, { id, name, seasons: [], stints: [] }]));
  for (const [fid, stints] of Object.entries(O.franchises)) for (const s of stints) for (const p of s.owners) {
    if (!people[p]) continue;
    people[p].stints.push({ fid, from: s.from, to: s.to ?? null, shared: s.owners.length > 1, with: s.owners.filter((x) => x !== p), name: stintName(H, fid, s) });
  }
  for (const r of Object.values(rows)) for (const p of ownersIn(O, r.fid, r.year)) {
    if (people[p]) people[p].seasons.push({ ...r, shared: ownersIn(O, r.fid, r.year).length > 1 });
  }
  return Object.values(people).filter((x) => x.stints.length).map((x) => {
    x.seasons.sort((a, b) => b.year - a.year);
    const done = x.seasons.filter((r) => !r.live);
    const sum = (k) => x.seasons.reduce((n, r) => n + r[k], 0);
    const w = sum("w"), l = sum("l"), t = sum("t"), pf = sum("pf"), games = sum("games"), pw = sum("pw"), pl = sum("pl");
    const titleYears = done.filter((r) => r.champion).map((r) => r.year).sort();
    const lostFinals = done.filter((r) => r.runnerUp).map((r) => r.year).sort();
    x.stints.sort((a, b) => a.from - b.from);
    const current = x.stints.find((s) => s.to == null);
    return { ...x, w, l, t, pf, games, pw, pl, pct: pct(w, l, t), avgPf: games ? pf / games : null, poPct: pw + pl ? pw / (pw + pl) : null,
      playoffs: x.seasons.filter((r) => r.seed).length, byes: x.seasons.filter((r) => r.seed && r.seed <= 2).length,
      titles: titleYears.length, titleYears, lostFinals, finals: titleYears.length + lostFinals.length,
      seasonCount: x.seasons.length, finishedCount: done.length, live: x.seasons.find((r) => r.live) ?? null, best: [...done].sort((a, b) => b.pct - a.pct || b.pf - a.pf)[0] ?? null,
      current: current ?? null, original: x.stints[0]?.from === Math.min(...H.seasons.map((s) => s.year)),
      first: x.stints[0]?.from ?? null, last: current ? null : Math.max(...x.stints.map((s) => s.to)) };
  });
}

/** Minimum seasons (the one in progress counts) for a person to be ranked on a rate (win %, points a game). */
export const MIN_SEASONS = 3;

/**
 * League ranks among people with at least MIN_SEASONS seasons: win %, playoff games won, titles (then
 * finals) and points a game. `{ [pid]: { pct, po, titles, ppg } }`, each `{ rank, of }`, or null when not ranked.
 */
export function ownerRanks(people) {
  const pool = people.filter((p) => p.seasonCount >= MIN_SEASONS);
  const rank = (value, p) => {
    if (!pool.includes(p)) return null;
    const v = value(p);
    return { rank: 1 + pool.filter((q) => value(q) > v).length, of: pool.length };
  };
  const by = { pct: (p) => p.pct ?? 0, po: (p) => p.pw * 1000 - p.pl, titles: (p) => p.titles * 100 + p.finals, ppg: (p) => p.avgPf ?? 0 };
  return Object.fromEntries(people.map((p) => [p.id, Object.fromEntries(Object.entries(by).map(([k, f]) => [k, rank(f, p)]))]));
}

/**
 * Person against person: `pid`'s record against every other owner, every season including this one so far, regular season and the
 * championship bracket, with the playoff part and the seasons they met. Sorted by games played.
 */
export function versus(H, O, pid) {
  const by = {};
  for (const g of [...H.games.regular, ...H.games.playoff]) {
    for (const [me, mp, them, tp] of [[g.a, g.ap, g.b, g.bp], [g.b, g.bp, g.a, g.ap]]) {
      if (!ownersIn(O, me, g.year).includes(pid)) continue;
      for (const q of ownersIn(O, them, g.year)) {
        if (q === pid) continue;
        const r = (by[q] ??= { pid: q, w: 0, l: 0, t: 0, pw: 0, pl: 0, games: 0, years: new Set(), pf: 0, pa: 0 });
        const res = mp > tp ? "w" : mp < tp ? "l" : "t";
        r[res]++; r.games++; r.years.add(g.year); r.pf += mp; r.pa += tp;
        if (g.kind !== "R") { if (res === "w") r.pw++; if (res === "l") r.pl++; }
      }
    }
  }
  return Object.values(by).map((r) => ({ ...r, years: [...r.years].sort(), pct: pct(r.w, r.l, r.t) }))
    .sort((a, b) => b.games - a.games || (b.pct ?? 0) - (a.pct ?? 0));
}

/** Owns (best record), Trouble (worst) and Most played, among opponents met at least `min` times. */
export function versusChips(rows, min = 8) {
  const ok = rows.filter((r) => r.games >= min);
  const byPct = [...ok].sort((a, b) => b.pct - a.pct || b.games - a.games);
  const owns = byPct[0] && byPct[0].pct > 0.5 ? byPct[0] : null, trouble = byPct.at(-1) && byPct.at(-1).pct < 0.5 ? byPct.at(-1) : null;
  return { owns, trouble, most: ok[0] ?? null };
}

/**
 * A franchise's owners in order, each with the stint's record (this season so far included), playoff trips, titles and the name
 * the team played under; plus, for each change of hands, the outgoing owner's last season and the incoming owner's first.
 */
export function franchiseOwners(H, O, fid) {
  const stints = O.franchises[fid] ?? [];
  return stints.map((s, i) => {
    const rows = Object.values(rowsOf(H)).filter((r) => r.fid === fid && r.year >= s.from && r.year <= (s.to ?? Infinity));
    const done = rows.filter((r) => !r.live);
    const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
    const w = sum("w"), l = sum("l"), t = sum("t");
    const prev = stints[i - 1];
    return { ...s, to: s.to ?? null, names: s.owners.map((p) => O.people[p] ?? p), name: stintName(H, fid, s), w, l, t, pct: pct(w, l, t),
      seasons: rows.length, live: rows.find((r) => r.live) ?? null, playoffs: rows.filter((r) => r.seed).length,
      titleYears: done.filter((r) => r.champion).map((r) => r.year).sort(),
      handover: prev ? { from: prev.owners, inherited: franchiseSeason(H, fid, prev.to), first: franchiseSeason(H, fid, s.from) } : null };
  });
}

/** For a person: each handover they were part of, as the incoming owner (took over) or the outgoing one (handed on). */
export function handoversOf(H, O, pid) {
  const out = [];
  for (const [fid, stints] of Object.entries(O.franchises)) stints.forEach((s, i) => {
    if (!s.owners.includes(pid)) return;
    const prev = stints[i - 1], next = stints[i + 1];
    if (prev) out.push({ kind: "took", fid, year: s.from, other: prev.owners, before: franchiseSeason(H, fid, prev.to), after: franchiseSeason(H, fid, s.from) });
    if (next) out.push({ kind: "handed", fid, year: next.from, other: next.owners, before: franchiseSeason(H, fid, s.to), after: franchiseSeason(H, fid, next.from) });
  });
  return out.sort((a, b) => a.year - b.year);
}

/** The owner credited with a record-book row: by the year (or the first year of a streak). */
export function recordYear(row) {
  return row.year ?? row.from?.year ?? null;
}
