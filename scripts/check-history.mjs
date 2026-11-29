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
