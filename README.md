# NDL Central

The league site for The NDL: live scores and matchups, standings with the league's tiebreakers, the draft race, eleven years of history from MyFantasyLeague, and the bylaws. The redesign plan ("Night Game") is in [DESIGN.md](DESIGN.md).

It's a static site. Live data comes from the public [Sleeper API](https://docs.sleeper.com/) in each visitor's browser; history comes from MFL through the scripts below into `data/history.json`. There's no server and no key.

## Commands

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # writes the whole site to dist/
npm run preview        # serves dist/ at http://localhost:4173
npm test               # vitest: derive.js cases and real-data cross-checks
npm run check          # live standings, history and forecast numbers, with their self-checks
npm run gate           # builds, then checks every route at 320/393/768/1280: no sideways scroll, 44px taps, no errors; screenshots to .screens/
npm run pull:mfl       # saves MFL exports to .cache/mfl (slow: MFL rate-limits)
npm run build:history  # rebuilds data/history.json from .cache/mfl
node scripts/make-og.mjs  # redraws the link-preview card and home-screen icon from the logo
```

**Publishing:** the site is `dist/` after `npm run build`. It uses relative paths and hash routes (`#/standings`), so it works at a domain root or under a subpath with no rewrite rules. Nothing is deployed until the owner says so; the `main` branch is what GitHub Pages serves today.

## Layout

- `index.html`, `src/`: the app (Vite + Preact). `src/store.js` holds the live league (polled every minute and when the tab comes back) and history (loaded once).
- `standings.js`: Sleeper loading, standings and tiebreaks, the draft race, matchup pairing, player names. No DOM, so `check.mjs` runs it in node.
- `history.js`: league history from `data/history.json` plus the live Sleeper season. No DOM.
- `data/managers.json`: each MFL franchise's Sleeper roster today.
- `data/owners.json`: who ran each franchise, by season (hand-kept; neither MFL nor Sleeper records it). `owners.js` reads it for owner pages, records and credit. See "Editing owners" below.
- `player.js`: a player's league history (player pages) and the league's player table (Players tab). No DOM.
- `scenarios.js`: playoff scenarios, exact: every win/loss result of the regular-season games left, ranked by the bylaws' tiebreakers. No DOM.
- `trades.js`: what a traded pick became (the selection made with it). Picks tie to selections by each draft slot's original franchise, `draft.from` in `data/history.json`, which `scripts/build-history.mjs` resolves from MFL's FP_/DP_ trade tokens with `lib/ported/mfl-picks.js` (ported from Dynasty Command). No DOM.
- `public/`: the logo and redirects from the old `history.html` and `bylaws.html` links.

Another Sleeper league: add `?league=<id>` before the `#`. History is only kept for The NDL.

## Editing owners

`data/owners.json` has two parts:

- `people`: an id (lowercase, no spaces) and the name shown on the site.
- `franchises`: for each MFL franchise id, its stints in order.
  - Each stint is `{ "from": 2017, "to": 2022, "owners": ["mikek"] }`.
  - Leave out `to` while the stint is still running.
  - Two ids in `owners` make co-owners.

When a team changes hands, end the current stint (`"to": <last season>`) and add a new one from the next season. `npm test` and `node scripts/check-history.mjs` fail on a season with no owner, overlapping stints or an unknown person id. Since `npm test` runs before every deploy, a broken file can't ship.

## Building for the public domain

Build with the site's address so link previews work in group chats:

```
SITE_URL=https://your-domain/ npm run build
```

With `SITE_URL` set, the built pages (the app and the `bylaws.html` and `history.html` stubs) get an absolute `og:image`, `og:url` and `twitter:image`; chat apps show no card without them. The build also writes `dist/404.html`, which sends a mistyped path to the app's "No page here". The host serves `dist/` as is; it must build `dist/` itself, so the repository root can't be served directly.

## Publishing (GitHub Pages)

`.github/workflows/pages.yml` runs on every push to `main` (or by hand): `npm ci`, `npm test`, a build with `SITE_URL`, then it publishes `dist/`.

Before the first push of this site to `main`:
1. In Settings → Pages, set the source to **GitHub Actions**. Pages otherwise serves the branch as stored, and the unbuilt `index.html` is a blank page.
2. In Settings → Pages, set the custom domain to `norristowndynasty.com` and turn on Enforce HTTPS once the certificate is issued. The workflow builds for `https://norristowndynasty.com/`; a repository variable `SITE_URL` overrides that.

Merging `redesign` into `main` and pushing is the deploy. Do it right after switching the source: GitHub's docs don't say whether the branch-built site stays up between the switch and the first Actions deploy, so keep that gap to the minute or two the workflow takes. GitHub also recommends a protection rule on the `github-pages` environment (Settings → Environments) so only `main` can deploy.

After a deploy, check: the Actions run, the live page, `bylaws.html#trades` landing on the trades section, the absolute `og:url` in the served HTML, and a mistyped path reaching "No page here".
