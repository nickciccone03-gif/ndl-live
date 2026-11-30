// node scripts/check-rules.mjs [baseUrl]: the Rules page must say exactly what the old bylaws.html said.
// The old page is read from 6554c2c, the last commit published before the redesign: once the redesign lands on main,
// bylaws.html is a redirect there, so main can't be the reference.
// Compares the normalized text of both, ignoring page chrome (header, tabs, section chips, copy-link buttons).
// The gate runs it against the preview server; run it alone against `npm run dev` with http://localhost:5173/.
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const { chromium } = createRequire("C:/Users/nickc/Developer/NDL Assistant/package.json")("playwright");
const norm = (s) => s.replace(/\s+/g, " ").trim();

export async function checkRules(base, browser) {
  const old = execSync("git show 6554c2c:bylaws.html", { cwd: ROOT, encoding: "utf8" });
  const page = await browser.newPage();
  await page.setContent(old.replace(/<script[\s\S]*?<\/script>/g, ""), { waitUntil: "domcontentloaded" });
  const before = norm(await page.evaluate(() => {
    const main = document.querySelector("main").cloneNode(true);
    main.querySelectorAll("header, nav").forEach((n) => n.remove());
    return main.textContent;
  }));
  await page.goto(`${base}#/rules`);
  await page.waitForSelector(".bylaws section");
  const after = norm(await page.evaluate(() => {
    const art = document.querySelector(".bylaws").cloneNode(true);
    art.querySelectorAll(".copy-slot, .signoff-shield").forEach((n) => n.remove());
    return art.textContent;
  }));
  await page.close();
  if (before === after) return { ok: true, chars: after.length };
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  return { ok: false, at: i, before: before.slice(Math.max(0, i - 60), i + 60), after: after.slice(Math.max(0, i - 60), i + 60) };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  const browser = await chromium.launch();
  const r = await checkRules(process.argv[2] ?? "http://localhost:5173/", browser);
  await browser.close();
  console.log(r.ok ? `Rules match the old bylaws word for word (${r.chars} characters)` : `Rules differ at character ${r.at}:\n  old: …${r.before}…\n  new: …${r.after}…`);
  process.exitCode = r.ok ? 0 : 1;
}
