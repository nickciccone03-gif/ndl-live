// node scripts/pull-mfl.mjs: saves The NDL's MyFantasyLeague exports (2015 through the 2026 offseason) to .cache/mfl.
// Past seasons don't change, so a saved export is reused; delete .cache/mfl/<year> to fetch that season again.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE = path.join(ROOT, ".cache", "mfl");
// The league moved to MFL 43527 in 2016 with the same franchise ids; 2026's offseason ran there before Sleeper.
export const SEASONS = [[2015, "66834"], ...Array.from({ length: 11 }, (_, i) => [2016 + i, "43527"])];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function mfl(year, league, type, extra = {}) {
  const key = [type, ...Object.values(extra)].join("_");
  const file = path.join(CACHE, String(year), `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const q = new URLSearchParams({ TYPE: type, L: league, JSON: "1", ...extra });
  for (let attempt = 1; ; attempt++) {
    await sleep(4000);
    const res = await fetch(`https://api.myfantasyleague.com/${year}/export?${q}`);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* MFL sends HTML when throttling */ }
    if (res.ok && body && !body.error) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(body));
      return body;
    }
    if (attempt >= 12) throw new Error(`MFL ${year} ${key}: ${res.status} ${(body?.error && JSON.stringify(body.error)) || text.slice(0, 120)}`);
    await sleep(60000 * Math.min(attempt, 5));
  }
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

export async function pull() {
  for (const [year, league] of SEASONS) {
    const info = await mfl(year, league, "league");
    const last = Number(info.league?.endWeek ?? 17);
    await mfl(year, league, "players");
    await mfl(year, league, "draftResults");
    await mfl(year, league, "transactions", { TRANS_TYPE: "TRADE" });
    if (year >= 2026) { console.log(year, "offseason: draft and trades"); continue; }
    for (let w = 1; w <= last; w++) await mfl(year, league, "weeklyResults", { W: String(w) });
    const index = await mfl(year, league, "playoffBrackets");
    for (const b of list(index.playoffBrackets?.playoffBracket)) if (/^\d{1,3}$/.test(String(b.id))) await mfl(year, league, "playoffBracket", { BRACKET_ID: String(b.id) });
    console.log(year, `${info.league?.name}: weeks 1-${last}`);
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) await pull();
