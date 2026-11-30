import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// data/history.json is written by scripts/build-history.mjs and read by the check scripts at that path, so it stays
// there and is copied into the build rather than kept twice.
const copyHistory = {
  name: "copy-history",
  closeBundle() {
    const from = path.resolve("data/history.json"), to = path.resolve("dist/data/history.json");
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  },
};

// The site's public address, set at build time once the domain exists: SITE_URL=https://example.com/ npm run build.
// Chat apps only show a link card for absolute og:image and og:url, so with SITE_URL set the built pages (the app
// and the old-link stubs) get absolute ones. The 404 page sends a mistyped path to the app's "No page here".
const siteUrl = {
  name: "site-url",
  closeBundle() {
    const raw = process.env.SITE_URL?.trim();
    const base = raw ? raw.replace(/\/?$/, "/") : null;
    if (!base) console.warn("\n  SITE_URL is not set: link previews use relative og:image and no og:url, which chat apps ignore.\n");
    const pages = { "index.html": "", "bylaws.html": "bylaws.html", "history.html": "history.html" };
    for (const [file, page] of Object.entries(pages)) {
      const at = path.resolve("dist", file);
      if (!fs.existsSync(at)) continue;
      let html = fs.readFileSync(at, "utf8");
      if (base) html = html.replace(/<meta property="og:image" content="\.\/og\.png">/,
        `<meta property="og:image" content="${base}og.png">
<meta property="og:url" content="${base}${page}">
<meta name="twitter:image" content="${base}og.png">`);
      fs.writeFileSync(at, html);
    }
    const home = base ?? "./";
    fs.writeFileSync(path.resolve("dist", "404.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NDL Central</title><meta name="robots" content="noindex">
<script>location.replace(${JSON.stringify(home)} + "#/not-found");</script>
<noscript><meta http-equiv="refresh" content="0; url=${home}#/not-found"></noscript>
<style>body { margin: 0; padding: 24px; background: #070605; color: #B3A992; font: 15px system-ui, sans-serif; } a { color: #D4AD4F; }</style>
</head><body><p>No page here. <a href="${home}">Go to NDL Central</a></p></body></html>
`);
  },
};

export default defineConfig({
  base: "./",
  plugins: [preact(), copyHistory, siteUrl],
  build: { target: "es2022" },
});
