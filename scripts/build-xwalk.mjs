// node scripts/build-xwalk.mjs: writes data/players-xwalk.json, MFL player id -> Sleeper player id, for every player in
// data/history.json. Sources, in order:
//   1. data/xwalk-overrides.json (hand fixes, { mflId: sleeperId }),
//   2. DynastyProcess's public id table (github.com/dynastyprocess/data, db_playerids.csv; cached in .cache/dp/),
//   3. defenses by NFL team (Sleeper's defense id is the team code),
//   4. a unique name + position match in Sleeper's player list.
// Prints how many were matched each way and which current Sleeper players look like misses. Rerun after
// build-history when new players appear.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DP_URL = "https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_playerids.csv";
const LEAGUE = "1359577686959222784";
const cache = path.join(ROOT, ".cache", "dp", "db_playerids.csv");

if (!fs.existsSync(cache) || Date.now() - fs.statSync(cache).mtimeMs > 7 * 864e5) {
  const r = await fetch(DP_URL);
  if (!r.ok) throw new Error(`DynastyProcess ${r.status}`);
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, await r.text());
}

// A small CSV reader: the id table quotes fields that contain commas.
function csv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
    }
    out.push(cur); rows.push(out);
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const h = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "history.json"), "utf8"));
const overridesFile = path.join(ROOT, "data", "xwalk-overrides.json");
const overrides = fs.existsSync(overridesFile) ? JSON.parse(fs.readFileSync(overridesFile, "utf8")) : {};
const dp = Object.fromEntries(csv(fs.readFileSync(cache, "utf8")).filter((r) => r.mfl_id && r.sleeper_id && r.sleeper_id !== "NA").map((r) => [r.mfl_id, r.sleeper_id]));
const sleeper = await (await fetch("https://api.sleeper.app/v1/players/nfl")).json();
const norm = (s) => String(s ?? "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
const byName = {};
for (const [id, p] of Object.entries(sleeper)) if (p.position && p.position !== "DEF") (byName[`${norm(p.full_name || `${p.first_name} ${p.last_name}`)}|${p.position}`] ??= []).push(id);

const xwalk = {}, how = { override: 0, dynastyprocess: 0, defense: 0, name: 0, none: 0 }, misses = [];
for (const [mfl, p] of Object.entries(h.players)) {
  if (mfl === "0000") continue;
  let sid = overrides[mfl], via = "override";
  if (!sid && dp[mfl]) { sid = dp[mfl]; via = "dynastyprocess"; }
  // Relocated teams keep their old code in history (STL, OAK, SD); Sleeper's defense is the team's code today.
  const moved = { STL: "LAR", OAK: "LV", SD: "LAC" }[p.team] ?? p.team;
  if (!sid && p.pos === "DEF" && moved && sleeper[moved]) { sid = moved; via = "defense"; }
  if (!sid) { const c = byName[`${norm(p.name)}|${p.pos}`]; if (c?.length === 1) { sid = c[0]; via = "name"; } }
  if (sid && sleeper[sid]) { xwalk[mfl] = sid; how[via]++; } else { how.none++; misses.push(mfl); }
}

// The misses that matter are players on a Sleeper roster now: a name twin there means the link was missed.
const rosters = await (await fetch(`https://api.sleeper.app/v1/league/${LEAGUE}/rosters`)).json();
const linked = new Set(Object.values(xwalk));
const rostered = rosters.flatMap((r) => r.players ?? []).filter((id) => !linked.has(id));
const historyNames = new Set(Object.entries(h.players).filter(([id]) => !xwalk[id]).map(([, p]) => `${norm(p.name)}|${p.pos}`));
const suspect = rostered.filter((id) => { const p = sleeper[id]; return p && historyNames.has(`${norm(p.full_name)}|${p.position}`); });

// Two MFL ids on one Sleeper id would merge two players when the app inverts the table.
const shared = Object.entries(Object.entries(xwalk).reduce((by, [m, s]) => ((by[s] ??= []).push(m), by), {})).filter(([, ms]) => ms.length > 1);
if (shared.length) { console.error("Sleeper ids linked to more than one MFL player:", shared.map(([s, ms]) => `${s}: ${ms.map((m) => h.players[m].name).join(" / ")}`).join("; ")); process.exitCode = 1; }
// Links whose names differ: usually one player under two names (Robby Anderson, Robbie Chosen); read them after a rerun.
const renamed = Object.entries(xwalk).filter(([m, s]) => h.players[m].pos !== "DEF" && norm(h.players[m].name) !== norm(sleeper[s]?.full_name));
console.log(`Linked with different names (${renamed.length}):`, renamed.map(([m, s]) => `${h.players[m].name} = ${sleeper[s]?.full_name}`).join("; "));
fs.writeFileSync(path.join(ROOT, "data", "players-xwalk.json"), JSON.stringify(xwalk));
console.log(`players-xwalk.json: ${Object.keys(xwalk).length} of ${Object.keys(h.players).length - (h.players["0000"] ? 1 : 0)} MFL players linked`, how);
console.log(`Rostered on Sleeper now: ${rosters.flatMap((r) => r.players ?? []).length}; with no MFL link (new to the league or missed): ${rostered.length}`);
if (suspect.length) { console.log("Likely missed links (a history player with the same name and position):", suspect.map((id) => `${id} ${sleeper[id].full_name}`).join(", ")); process.exitCode = 1; }
