// node scripts/check-playoffs.mjs (also run by the gate): the homepage in playoff weeks, which real data reaches only
// in December. Fakes them from real league data: Sleeper's state and league moved on, past weeks copied from real
// ones, the shown week paired as the bracket says, and a winners bracket whose winners match the scores. Each
// scenario is checked at 320, 393 and 1280 for page errors, sideways scroll, 44px tap targets and what it should show.
// Expects the site on BASE (the gate's vite preview). Screenshots go to .screens/playoffs-*.
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const API = "https://api.sleeper.app/v1", L = "1359577686959222784";

export async function checkPlayoffs(base, browser) {
  const get = async (p) => (await fetch(API + p)).json();
  const real = await get(`/league/${L}/matchups/12`);
  const pts = Object.fromEntries(real.map((e) => [e.roster_id, e.points]));
  const win = (a, b) => (pts[a] >= pts[b] ? a : b), lose = (a, b) => (pts[a] >= pts[b] ? b : a);
  // Sleeper's current projected field: 7 v 9 and 5 v 10, with 2 and 1 on byes.
  const q1 = [7, 9], q2 = [5, 10], s1 = [2, win(...q1)], s2 = [1, win(...q2)], f = [win(...s1), win(...s2)];
  const qf = (done) => [{ m: 1, r: 1, t1: 7, t2: 9, ...(done ? { w: win(...q1), l: lose(...q1) } : {}) }, { m: 2, r: 1, t1: 5, t2: 10, ...(done ? { w: win(...q2), l: lose(...q2) } : {}) }];
  const scenarios = [
    { name: "qf-live", week: 15, scored: 14, scale: 0.4, pairs: [q1, q2, [3, 4], [6, 8], [11, 12]],
      bracket: [...qf(false), { m: 3, r: 2, t1: 2, t2: null }, { m: 4, r: 2, t1: 1, t2: null }, { m: 6, p: 1, r: 3, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } }],
      want: { round: "Quarterfinals", games: 2, byes: 2 } },
    { name: "qf-soon", week: 15, scored: 14, scale: 0, pairs: [q1, q2, [3, 4], [6, 8], [11, 12]],
      bracket: [...qf(false), { m: 3, r: 2, t1: 2, t2: null }, { m: 4, r: 2, t1: 1, t2: null }, { m: 6, p: 1, r: 3, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } }],
      want: { round: "Quarterfinals", games: 2, byes: 2 } },
    { name: "sf-live", week: 16, scored: 15, scale: 0.5, pairs: [s1, s2, [lose(...q1), lose(...q2)], [3, 4], [6, 8], [11, 12]],
      bracket: [...qf(true), { m: 3, r: 2, t1: s1[0], t2: s1[1] }, { m: 4, r: 2, t1: s2[0], t2: s2[1] }, { m: 6, p: 1, r: 3, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } }],
      want: { round: "Semifinals", games: 2, byes: 0 } },
    { name: "final", week: 17, scored: 17, scale: 1, pairs: [f, [3, 4], [6, 8], [11, 12]],
      bracket: [...qf(true), { m: 3, r: 2, t1: s1[0], t2: s1[1], w: win(...s1), l: lose(...s1) }, { m: 4, r: 2, t1: s2[0], t2: s2[1], w: win(...s2), l: lose(...s2) },
        { m: 6, p: 1, r: 3, t1: f[0], t2: f[1], w: win(...f), l: lose(...f), t1_from: { w: 3 }, t2_from: { w: 4 } }],
      want: { round: "Championship", games: 1, byes: 0, pulse: "Champion" } },
    // The day after the title game: Sleeper's week is 18; the homepage stays on the championship.
    { name: "after", week: 18, scored: 17, state: 18, scale: 1, shown: 17, pairs: [f, [3, 4], [6, 8], [11, 12]],
      bracket: null, want: { round: "Championship", games: 1, byes: 0, pulse: "Champion" } },
  ];
  scenarios.at(-1).bracket = scenarios.at(-2).bracket;

  const failures = [], log = [];
  for (const sc of scenarios) for (const width of [320, 393, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    await page.route(/api\.sleeper\.app\/v1\//, async (route) => {
      const url = route.request().url();
      if (/\/state\/nfl/.test(url)) { const r = await route.fetch(); const j = await r.json(); j.week = j.display_week = sc.state ?? sc.week; return route.fulfill({ response: r, json: j }); }
      if (new RegExp(`/league/${L}$`).test(url)) { const r = await route.fetch(); const j = await r.json(); j.settings.last_scored_leg = sc.scored; return route.fulfill({ response: r, json: j }); }
      if (/winners_bracket/.test(url)) return route.fulfill({ json: sc.bracket });
      const m = /\/matchups\/(\d+)$/.exec(url);
      if (m && Number(m[1]) >= 13) {
        const w = Number(m[1]), rows = structuredClone(real);
        const pairs = w === (sc.shown ?? sc.week) ? sc.pairs : null;
        if (pairs) {
          for (const e of rows) e.matchup_id = null;
          pairs.forEach((pr, i) => pr.forEach((id) => { rows.find((x) => x.roster_id === id).matchup_id = i + 1; }));
          const k = sc.scale;
          for (const e of rows) { e.points = Math.round(e.points * k * 100) / 100; e.starters_points = (e.starters_points ?? []).map((x) => Math.round(x * k * 100) / 100);
            for (const id in e.players_points ?? {}) e.players_points[id] = Math.round(e.players_points[id] * k * 100) / 100; }
        }
        return route.fulfill({ json: rows });
      }
      return route.continue();
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}#/`);
    await page.waitForFunction(() => document.querySelector(".wk-round") && !document.querySelector(".home [role=status]"), null, { timeout: 30000 }).catch(() => errors.push("no playoff week after 30s"));
    await page.waitForTimeout(500);
    const got = await page.evaluate(() => ({
      round: document.querySelector(".wk-round")?.textContent ?? null, games: document.querySelectorAll(".game:not(.bye)").length, byes: document.querySelectorAll(".game.bye").length,
      pulse: document.querySelector(".pu-l")?.textContent ?? null, race: !!document.getElementById("race"), bracket: !!document.getElementById("bracket"),
      sw: document.documentElement.scrollWidth, iw: innerWidth,
      small: [...document.querySelectorAll(".home a, .home button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.width < 44 || r.height < 44); }).map((e) => `${e.className} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
    }));
    const tag = `playoffs ${sc.name} @${width}`;
    for (const e of errors) failures.push(`${tag}: ${e}`);
    if (got.round !== sc.want.round) failures.push(`${tag}: round "${got.round}", want "${sc.want.round}"`);
    if (got.games !== sc.want.games || got.byes !== sc.want.byes) failures.push(`${tag}: ${got.games} games and ${got.byes} byes, want ${sc.want.games} and ${sc.want.byes}`);
    if (sc.want.pulse && got.pulse?.toLowerCase() !== sc.want.pulse.toLowerCase()) failures.push(`${tag}: pulse starts "${got.pulse}", want "${sc.want.pulse}"`);
    if (got.race || !got.bracket) failures.push(`${tag}: race ${got.race}, bracket ${got.bracket}`);
    if (got.sw > got.iw) failures.push(`${tag}: page scrolls sideways (${got.sw} > ${got.iw})`);
    if (width === 393) for (const s of got.small) failures.push(`${tag}: tap target under 44px: ${s}`);
    if (width !== 320) await page.screenshot({ path: path.join(ROOT, ".screens", `playoffs-${sc.name}-${width}.png`), fullPage: true });
    log.push(`${tag}: ${got.round}, ${got.games} games, ${got.byes} byes`);
    // The 2026 season page in each playoff week: six seeds, every team in a bracket game seeded, the scored bracket
    // rounds, and no console errors (the history loader logs and swallows a throw, which would drop the season).
    if (width === 393) {
      const logged = [];
      page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|espn/i.test(m.text())) logged.push(m.text()); });
      await page.goto(`${base}#/season/2026`);
      await page.waitForFunction(() => document.querySelector("#table tbody tr.missed") || document.querySelector("#live"), null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(800);
      const season = await page.evaluate(() => {
        const rows = [...document.querySelectorAll("#table tbody tr")], cut = rows.findIndex((r) => r.classList.contains("missed"));
        // A bracket side shows its seed; an empty one is a team playing the bracket without a seed.
        const unseeded = [...document.querySelectorAll("#bracket .bg-side")].filter((e) => !e.querySelector(".bg-seed")?.textContent.trim()).map((e) => e.querySelector(".team-link")?.textContent?.trim());
        return { live: !!document.querySelector("#live"), seeded: cut, rest: cut < 0 ? 0 : rows.length - cut - 1, meta: document.querySelector("#table .meta")?.textContent ?? "",
          rounds: document.querySelectorAll("#bracket .round").length, unseeded: [...new Set(unseeded)] };
      });
      const wantRounds = { "qf-live": 0, "qf-soon": 0, "sf-live": 1, final: 3, after: 3 }[sc.name]; // rounds with a scored week
      // While the playoffs are on, the page links to Standings and shows the rounds played; once the title is decided, the table.
      if (!season.live && (season.seeded !== 6 || season.rest !== 6)) failures.push(`${tag} season page: ${season.seeded} seeded and ${season.rest} others, want 6 and 6`);
      if (season.live !== ["qf-live", "qf-soon", "sf-live"].includes(sc.name)) failures.push(`${tag} season page: live ${season.live}`);
      if (season.unseeded.length) failures.push(`${tag} season page: in bracket games without a seed: ${season.unseeded.join(", ")}`);
      if (season.rounds < wantRounds) failures.push(`${tag} season page: ${season.rounds} playoff rounds, want ${wantRounds}`);
      for (const e of logged) failures.push(`${tag} season page console: ${e}`);
      log.push(`${tag} season page: ${season.seeded} seeded, ${season.rest} missed, ${season.rounds} rounds (${season.meta})`);
      if (sc.name === "after") await page.screenshot({ path: path.join(ROOT, ".screens", "playoffs-season-2026-393.png"), fullPage: true });
    }
    await page.close();
  }
  return { failures, log };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("check-playoffs.mjs")) {
  const { chromium } = createRequire("C:/Users/nickc/Developer/NDL Assistant/package.json")("playwright");
  const browser = await chromium.launch();
  const r = await checkPlayoffs(process.argv[2] ?? "http://localhost:4173/", browser);
  await browser.close();
  console.log(r.log.join("\n"));
  for (const f of r.failures) console.log(`  FAIL ${f}`);
  process.exitCode = r.failures.length ? 1 : 0;
}
