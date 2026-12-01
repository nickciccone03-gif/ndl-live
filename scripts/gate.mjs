// npm run gate: builds the site, serves dist/, and checks every route the way DESIGN.md section 9 asks:
// no sideways scroll at 320/393/768/1280, 44px tap targets at 393, no console errors or failed requests, the
// in-browser connectors answer, and history.json holds every finished season. Screenshots go to .screens/.
// Exits non-zero on any failure. Playwright comes from the NDL Assistant checkout, which has Chromium installed.
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { checkRules } from "./check-rules.mjs";
import { checkPlayoffs } from "./check-playoffs.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const { chromium } = createRequire("C:/Users/nickc/Developer/NDL Assistant/package.json")("playwright");
const PORT = 4173, BASE = `http://localhost:${PORT}/`;
// Every route the site serves; later phases add to this list.
export const ROUTES = ["/", "/week/1", "/week/11", "/week/11/game/0", "/week/12/game/2", "/standings", "/standings?sort=pf&dir=desc", "/standings/odds", "/draft", "/teams", "/teams?sort=power", "/teams?sort=alltime", "/teams?sort=titles", "/teams?sort=picks", "/team/0012", "/team/0010", "/team/9999", "/rivals", "/players", "/players?sort=season", "/players?sort=traded&pos=RB", "/players?scope=rostered&pos=QB", "/player/4035", "/player/SEA", "/player/m12389", "/player/99999999", "/rivals?team=0012", "/rivals/0012/0004", "/history", "/history/all-time", "/history/all-time?view=table&by=franchise", "/history/trades?lens=pairs&by=franchise", "/history/owners", "/history/owners?view=record", "/history/owners?view=tenure", "/history/owners?view=table&sort=pct&dir=desc", "/rivals/0004/0008", "/owner/steveo", "/owner/nelloc", "/owner/martya", "/owner/cja", "/owner/nobody", "/history/records", "/history/records?r=lossStreak", "/history/trades", "/history/trades?y=2021", "/history/trades?open=0007", "/history/drafts", "/history/drafts?t=0012", "/season/2025", "/season/2015", "/season/2026", "/season/1999", "/rules", "/rules/trades", "/nowhere"];
const WIDTHS = [320, 393, 768, 1280];
const SCREEN_WIDTHS = { 393: 852, 1280: 900 };
const FIRST_SEASON = 2015, LAST_FINISHED = 2025;

const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`  FAIL ${msg}`); };

// History must cover every finished season with a champion and six seeds.
const h = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "history.json"), "utf8"));
for (let y = FIRST_SEASON; y <= LAST_FINISHED; y++) {
  const s = h.seasons.find((x) => x.year === y && !x.offseasonOnly);
  if (!s) fail(`history.json: ${y} missing`);
  else if (!s.champion || Object.keys(s.seeds ?? {}).length !== 6) fail(`history.json: ${y} has no champion or not six seeds`);
}

execSync("npx vite build --logLevel warn", { cwd: ROOT, stdio: "inherit" });
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: ROOT, shell: true, stdio: "ignore" });
const outDir = path.join(ROOT, ".screens");
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
try {
  const probe = await browser.newPage();
  for (let i = 0; ; i++) {
    try { await probe.goto(BASE, { timeout: 2000 }); break; } catch { if (i > 30) throw new Error("preview server didn't start"); await probe.waitForTimeout(500); }
  }

  // The connectors the plan adds must answer a real browser on our origin, not just curl.
  const connectors = await probe.evaluate(async () => {
    const state = await (await fetch("https://api.sleeper.app/v1/state/nfl")).json();
    const week = state.week || 1, season = state.season;
    const urls = {
      espn: `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=${week}&seasontype=2&dates=${season}`,
      sleeperProjections: `https://api.sleeper.com/projections/nfl/${season}/${week}?season_type=regular&position[]=QB&position[]=RB&position[]=WR&position[]=TE&position[]=DEF`,
    };
    const out = {};
    for (const [k, u] of Object.entries(urls)) {
      try { const r = await fetch(u); const j = await r.json(); out[k] = { status: r.status, size: Array.isArray(j) ? j.length : (j.events?.length ?? Object.keys(j).length) }; }
      catch (e) { out[k] = { error: String(e) }; }
    }
    return out;
  });
  console.log("connectors:", JSON.stringify(connectors));
  // ESPN's bot protection turns away automated browsers (it answered a real Chromium on localhost on 2026-11-29),
  // so a headless miss is a warning; Sleeper must answer.
  for (const [k, v] of Object.entries(connectors)) if (v.status !== 200 || !v.size) {
    if (k === "espn") console.log(`  WARN connector espn unreachable from headless Chromium: ${JSON.stringify(v)}`);
    else fail(`connector ${k}: ${JSON.stringify(v)}`);
  }
  // Old links from the league chat must land on the new routes.
  for (const [from, want] of [["bylaws.html#trades", "#/rules/trades"], ["history.html", "#/history"]]) {
    await probe.goto(BASE + from);
    await probe.waitForFunction((w) => location.hash === w, want, { timeout: 5000 }).catch(() => {});
    const got = await probe.evaluate(() => location.hash);
    if (got !== want) fail(`redirect ${from}: landed on "${got}", want "${want}"`); else console.log(`redirect ${from} -> ${got}`);
  }
  // Page changes cross-fade through a view transition. Every route check below runs with reduced motion (steady
  // screenshots), so time one real tab navigation here, with motion on: a stalled update freezes every tap.
  await probe.goto(`${BASE}#/`);
  await probe.waitForSelector(".topnav a[href='#/standings']");
  const vt = await probe.evaluate(async () => {
    if (!document.startViewTransition) return null;
    const t0 = performance.now();
    const done = new Promise((r) => { const orig = document.startViewTransition.bind(document); document.startViewTransition = (cb) => { const t = orig(cb); t.finished.then(() => r(performance.now() - t0)); return t; }; });
    document.querySelector(".topnav a[href='#/standings']").click();
    return Math.round(await Promise.race([done, new Promise((r) => setTimeout(() => r(9999), 6000))]));
  });
  if (vt === null) console.log("  WARN no view transitions in this browser");
  else if (vt > 500) fail(`navigation transition took ${vt} ms`);
  else console.log(`navigation transition: ${vt} ms`);
  await probe.close();

  // Playoff weeks, faked from real data (real data reaches them only in December).
  const po = await checkPlayoffs(BASE, browser);
  for (const f of po.failures) fail(f);
  if (!po.failures.length) console.log(`playoffs: ${po.log.length} scenario views`);

  const rules = await checkRules(BASE, browser);
  if (rules.ok) console.log(`rules: word for word (${rules.chars} characters)`);
  else fail(`rules differ at character ${rules.at}: old "…${rules.before}…" new "…${rules.after}…"`);

  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: SCREEN_WIDTHS[width] ?? 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    for (const route of ROUTES) {
      const page = await ctx.newPage();
      const errors = [];
      // Sleeper has no image for some players and avatars; those fall back to a chip, so their misses are expected.
      // Other failed loads are caught by URL below, so the browser's generic "Failed to load resource" line is skipped.
      // ESPN refuses headless browsers (see the connector check above); the site falls back without it, so it's expected too.
      const expected = (u) => /sleepercdn\.com\/|site\.api\.espn\.com\//.test(u);
      page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|site\.api\.espn\.com/.test(m.text())) errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(e.message));
      // A request still in flight when the page closes is aborted, not failed.
      page.on("requestfailed", (r) => { if (!expected(r.url()) && r.failure()?.errorText !== "net::ERR_ABORTED") errors.push(`request failed: ${r.url()} (${r.failure()?.errorText})`); });
      page.on("response", (r) => { if (r.status() >= 400 && !expected(r.url())) errors.push(`${r.status()} ${r.url()}`); });
      await page.goto(`${BASE}#${route}`);
      // Polling keeps the network busy, so wait for the loading states to clear instead of for silence.
      await page.waitForFunction(() => !document.querySelector("[role=status]"), null, { timeout: 30000 }).catch(() => fail(`${route} @${width}: still loading after 30s`));
      await page.waitForTimeout(300);
      const tag = `${route} @${width}`;
      const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      if (sw > iw) fail(`${tag}: page scrolls sideways (${sw} > ${iw})`);
      for (const e of errors) fail(`${tag}: ${e}`);
      if (width === 393) {
        const small = await page.$$eval("a, button, select, [role=button]", (els) => els.filter((e) => {
          const r = e.getBoundingClientRect(), s = getComputedStyle(e);
          if (!r.width || s.visibility === "hidden" || s.display === "none") return false;
          if (r.width >= 44 && r.height >= 44) return false;
          // A link in a table row or list item is targeted by its row: accept it when the row is 44px tall.
          const row = e.closest("td, li");
          return !(row && row.getBoundingClientRect().height >= 44);
        }).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
        for (const s of small) fail(`${tag}: tap target under 44px: ${s}`);
      }
      if (SCREEN_WIDTHS[width]) {
        const name = route === "/" ? "scores" : route.slice(1).replace(/[/?&=]/g, "-");
        await page.screenshot({ path: path.join(outDir, `${name}-${width}.png`), fullPage: true });
      }
      await page.close();
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  // `shell: true` puts vite under a shell on Windows; kill the whole tree.
  try { process.platform === "win32" ? execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: "ignore" }) : server.kill(); } catch { /* already gone */ }
}

console.log(failures.length ? `\n${failures.length} failure(s)` : `\nGate passed: ${ROUTES.length} routes x ${WIDTHS.length} widths`);
process.exitCode = failures.length ? 1 : 0;
