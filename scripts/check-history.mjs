// node scripts/check-history.mjs: prints the History page's numbers from data/history.json and live Sleeper data.
import fs from "node:fs";
import { loadHistory } from "../history.js";

const h = JSON.parse(fs.readFileSync(new URL("../data/history.json", import.meta.url), "utf8"));
const d = await loadHistory("1359577686959222784", h);
const name = (id) => d.managers[id]?.name ?? id;
console.log("Champions:", d.seasons.map((s) => `${s.year} ${s.champion ? name(s.champion) : s.live ? "(live)" : "?"}`).join(" | "));
for (const t of d.list) console.log(`${t.name.padEnd(26)} ${t.w}-${t.l}-${t.t} PF ${t.pf.toFixed(1)} seasons ${t.seasons} PO ${t.playoffs} fin ${t.finals} titles ${t.titles} trades ${t.trades} picks ${t.picksOut}/${t.picksIn}`);
const g = d.records.high[0], b = d.records.blowout[0];
console.log("High score:", name(g.who), g.pts, g.year, g.week, "| Blowout:", name(b.win), b.margin.toFixed(2), b.year);
console.log("Games", d.regularGames, "regular,", d.playoffGames, "playoff; trades", d.trades.length, "; picks", d.drafts.length);
// Every regular-season game is two sides, so league wins must equal league losses.
const w = d.list.reduce((n, t) => n + t.w, 0), l = d.list.reduce((n, t) => n + t.l, 0);
if (w !== l) { console.error("wins != losses", w, l); process.exitCode = 1; }
// Roster scores must add up: each franchise-season's started points equal its regular-season points in the games,
// and every season has bench rows (so "points while rostered" means the same thing in every year).
const pf = {}, started = {}, bench = {};
for (const g of d.games.regular) if (g.year <= Math.max(...h.rosterScores.map((r) => r[0]))) { pf[`${g.year}|${g.a}`] = (pf[`${g.year}|${g.a}`] ?? 0) + g.ap; pf[`${g.year}|${g.b}`] = (pf[`${g.year}|${g.b}`] ?? 0) + g.bp; }
for (const r of d.rosterScores) { started[`${r.year}|${r.fid}`] = (started[`${r.year}|${r.fid}`] ?? 0) + r.startPts; bench[r.year] = (bench[r.year] ?? 0) + r.games - r.starts; }
const off = Object.keys(pf).filter((k) => Math.abs((started[k] ?? 0) - pf[k]) > 0.6);
console.log(`Roster scores: ${d.rosterScores.length} player seasons; ${Object.keys(pf).length - off.length} of ${Object.keys(pf).length} franchise-seasons match their PF`);
if (off.length) { console.error("started points != PF:", off.slice(0, 10).join(", ")); process.exitCode = 1; }
const noBench = Object.keys(pf).map((k) => Number(k.split("|")[0])).filter((y, i, a) => a.indexOf(y) === i && !bench[y]);
if (noBench.length) { console.error("seasons without bench rows:", noBench.join(", ")); process.exitCode = 1; }
// Every history player should have a Sleeper id (scripts/build-xwalk.mjs); a new player without one means rerun it.
const xwalk = JSON.parse(fs.readFileSync(new URL("../data/players-xwalk.json", import.meta.url), "utf8"));
const unlinked = Object.entries(h.players).filter(([id]) => id !== "0000" && !xwalk[id]);
console.log(`Crosswalk: ${Object.keys(h.players).length - 1 - unlinked.length} of ${Object.keys(h.players).length - 1} history players linked to Sleeper; unlinked: ${unlinked.map(([, p]) => p.name).join(", ") || "none"}`);
if (unlinked.length > 5) { console.error("more than 5 history players have no Sleeper id: rerun scripts/build-xwalk.mjs"); process.exitCode = 1; }
// Ownership (data/owners.json): every franchise-season played has exactly one stint, and the titles credited to people
// add up to the seasons with a champion.
const { ownershipProblems, peopleRecords } = await import("../owners.js");
const O = JSON.parse(fs.readFileSync(new URL("../data/owners.json", import.meta.url), "utf8"));
const played = {};
for (const g of [...d.games.regular, ...d.games.playoff]) for (const f of [g.a, g.b]) (played[f] ??= new Set()).add(g.year);
const problems = ownershipProblems(O, Object.fromEntries(Object.entries(played).map(([f, ys]) => [f, [...ys]])));
const ppl = peopleRecords(d, O), titles = ppl.reduce((n, p) => n + p.titles, 0), champs = d.seasons.filter((s) => s.champion).length;
console.log(`Owners: ${ppl.length} people, ${titles} titles credited of ${champs}; ${problems.length} problem(s)`);
if (problems.length) { console.error("owners.json:", problems.join("; ")); process.exitCode = 1; }
if (titles < champs) { console.error("titles credited to people don't cover every champion"); process.exitCode = 1; }
