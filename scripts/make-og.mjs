// node scripts/make-og.mjs: renders the link-preview card (public/og.png, 1200×630) and the home-screen icon
// (public/apple-touch-icon.png, 180×180) from the logo. Rerun only when the logo or the name changes.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const { chromium } = createRequire("C:/Users/nickc/Developer/NDL Assistant/package.json")("playwright");
const logo = `data:image/webp;base64,${fs.readFileSync(path.join(ROOT, "public", "logo.webp")).toString("base64")}`;
const font = (pkg, file) => `data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, "node_modules", pkg, "files", file)).toString("base64")}`;
const css = `
@font-face { font-family: Board; src: url(${font("@fontsource-variable/big-shoulders-display", "big-shoulders-display-latin-wght-normal.woff2")}); font-weight: 100 900; }
@font-face { font-family: Plate; src: url(${font("@fontsource/zilla-slab", "zilla-slab-latin-700-normal.woff2")}); font-weight: 700; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: radial-gradient(90% 120% at 15% 50%, #1d170b 0%, #070605 60%); color: #F6F1E4; display: flex; align-items: center; gap: 64px; padding: 0 88px; font-family: Plate; }
img { width: 380px; height: 380px; border-radius: 24px; box-shadow: 0 0 0 2px #453B27; }
h1 { font: 700 104px/0.95 Plate; color: #F2D588; }
p { margin-top: 28px; font: 700 40px/1.2 Board; letter-spacing: .08em; text-transform: uppercase; color: #B3A992; }
.rule { margin-top: 32px; height: 4px; width: 520px; background: #D4AD4F; }`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>${css}</style><img src="${logo}"><div><h1>NDL Central</h1><div class="rule"></div><p>Live scores · Standings · Odds<br>Eleven years of history</p></div>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(ROOT, "public", "og.png") });
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
await icon.setContent(`<style>* { margin: 0 } body { background: #070605 }</style><img src="${logo}" style="width:180px;height:180px;display:block">`);
await icon.screenshot({ path: path.join(ROOT, "public", "apple-touch-icon.png") });
// Favicons as PNG (Safari and older browsers don't take a WebP icon).
for (const size of [32, 192]) {
  const fav = await browser.newPage({ viewport: { width: size, height: size } });
  await fav.setContent(`<style>* { margin: 0 } body { background: transparent }</style><img src="${logo}" style="width:${size}px;height:${size}px;display:block">`);
  await fav.screenshot({ path: path.join(ROOT, "public", `favicon-${size}.png`), omitBackground: true });
}
await browser.close();
console.log("wrote public/og.png, apple-touch-icon.png, favicon-32.png and favicon-192.png");
