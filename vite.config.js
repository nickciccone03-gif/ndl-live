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

export default defineConfig({
  base: "./",
  plugins: [preact(), copyHistory],
  build: { target: "es2022" },
});
