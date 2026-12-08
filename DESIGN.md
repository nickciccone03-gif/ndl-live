# NDL Central redesign plan

Status: plan only. Nothing here is built. Written 2026-11-29 against `main` at `6554c2c` plus the uncommitted History work (`history.html`, `history.js`, `scripts/`, `data/`).

## Owner decisions (2026-11-29)

These override anything below that says otherwise.

- **Projections: Sleeper's public feed only.** No ESPN projections script.
- **Odds and power rankings run in the browser or not at all.** No `scripts/build-season.mjs`, no `data/season.json`, no scheduled Action: anything that needs a commit to stay fresh is a redeploy, and those are out. Port `season-sim.ts` / `season-odds.ts` / `power-score.ts` to run client-side on live Sleeper data (a few thousand simulated seasons in a worker or an idle callback). If that can't be made fast and correct enough on a phone, drop the feature.
- **Draft tie rule: added.** `draftRace` in `standings.js` now breaks equal potential points (to the hundredth) by the worse regular-season record, then marks a coin flip (`rows[].coinFlip`). Risk 6 below is closed.
- **Build on branch `redesign`; nothing is pushed or deployed** until the owner says so (a push to `main` is a GitHub Pages deploy).

### Resolved during Phase 0

- **Phase 0 is done** (commit after `4483a52` on `redesign`): Vite 8 + Preact 11 shell, tokens, fonts, store with polling, redirects, `npm run gate`.
- **Phase 1 is done:** Scores (week bar, scorebugs), the matchup sheet as a route (`<dialog>`: Escape, Back and backdrop close it; a deep link closes to its week), Standings (15 columns from 1100px, compact below, sort in the hash query, playoff line, clinch marks), Tiebreakers, Draft race. Ported: `lib/ported/optimize.js` + `lineup.js` (best lineup and points left on the bench in final weeks) and `clinch.js`. `check.mjs` proves the solver: each team's best lineups over the finished weeks equal Sleeper's PP to the hundredth (12 of 12 through week 11). Routing uses `src/hash.js`, which keeps the query inside the hash so `?league=` is never touched. Headshots show from 480px; on phones the names get the width. For Phase 6: compute standings seeds into a local map instead of setting `t.seed` on store objects during render; `canGoBack()` counts pushes, so a hand-typed game URL after in-app navigation closes back one page instead of to its week.
- **Phase 2 is done:** History (trophy room with title count and plates, all-time with a wider desktop table, record book, trades with partner bars and a filterable trade log, draft history) and Rules (the old markup moved unchanged into `src/pages/bylaws-content.html`; `scripts/check-rules.mjs`, run by the gate, proves the text matches the published `bylaws.html` (commit 6554c2c) word for word). Ported: the bracket read from `playoffs.ts` into `build-history.mjs` (largest champion bracket with real franchise ids, third-place games dropped) plus season `finishes`; from `league-records.ts`, win and losing streaks, last-place finishes, title-game scores, and low scores without empty-lineup zeros. Deferred to Phase 6: the desktop draft board, two record lists side by side on desktop, and the plate's shield-cut bottom (it clipped the border, so plates carry a small shield mark instead). Also for Phase 6: `rules.css` sets `html { scroll-padding-top }` for every page once bundled (move it to `base.css`); `.htable th:has(button)` needs iOS 15.4+. And: a share button on the rivalry page; the rivals grid header only sticks when the grid scrolls inside its own box (cap its height or drop `top: 0`); `seedPreview` takes two byes from the call site rather than league settings. From Phase 5: `seasonOdds` reruns 5,000 seasons on every poll while Odds or a team page is open (move it to a worker, or rerun only when `completed` or rounded live finals change); if every projection fetch fails the Odds page waits forever (it needs a failed state); with one feed a starter on a bye hides his game's chance (treat "13+ games parsed and his team absent" as a bye if that bothers anyone).
- **Phase 3 is done:** Teams index (standings order, title shields), the team page (hero with title years, this season with ranks and a week strip that opens each matchup, draft position, roster grouped by position with starters and injury tags, year by year with the name it played under and its finish, all-time, rivals, trades, draft picks, record-book entries), the 12×12 rivals grid (scrolls in its box; a one-team list instead), and the rivalry page (record, tug bar, the numbers, this season's meetings, every game by year). `derive.js` holds the new numbers with vitest tests (`npm test`): hand-built cases plus real-data checks that every rivalry matches `history.js`'s head-to-head and every season line adds up to the all-time record. `standings.js` now also returns `rosters`; `history.js` exports `historyFromData` for tests.
- **Phase 4 is done:** season pages (champion plate, final standings in seed order then the rest by win % and points, the bracket by round, season marks, trades and round 1 of that year's draft; previous/next year; the live season points to Standings), trophy plates and year-by-year rows link to them, the playoff picture on Standings, and a week recap plus a playoff-line strip on Scores. New `derive.js` helpers (`weekRecap`, `seedPreview`, `seasonTable`, `seasonBracket`, `seasonMarks`) have tests, including a real-data check that every season has six seeds, six others and five bracket games. `loadLeague` now fetches Sleeper's winners bracket once and returns it as `bracket`. **Found while building:** Sleeper fills its winners bracket before the playoffs with its own projected seeds, which ignore NDL's tiebreakers (it had Team Snake seeded in through week 11), so the playoff picture and the draft race's finalists only read it once the regular season is over. `bracketAgrees` (tested) compares Sleeper's field with the bylaws' top six; the Standings page says when they differ, before week 15 (re-seed by hand) and after (the bracket being played doesn't match).
- **Phase 5 is done**, all in the visitor's browser: ESPN game state and kickoff times (`lib/ported/schedule.js`), Sleeper projections scored with the league's rules and live win chances (`winprob.js`), power rankings (`power.js`), season odds (`sim.js`: Dynasty Command's seeded simulation, ranked by this league's tiebreak order and playing the bylaws' re-seeded bracket, which a test proves), and could've/would've (`hindsight.js`), wired together in `forecast.js`. Scorebugs show live/to-play counts and both win chances; the sheet shows each player's quarter and clock or kickoff, projection or pace, and each side's projected final. A new Odds view under Standings holds power and odds plus could've/would've (moved there from Standings to keep that table lean); team pages show their power rank and odds. `scripts/check-forecast.mjs` (in `npm run check`) checks odds sum to 6 playoff spots, 2 byes, 2 finalists and 1 title, and that win chances agree with and without the big player list. Choices: player teams for game state come from the projection rows, so scorebugs don't load the 2.6 MB player list; this week in the odds uses each lineup's live projected final once every game has a chance; simulated extremes read >99%/<1%, and only a clinch or elimination by record reads 100% or Out; power movement is the same ranking with one fewer week of results. Not built: the odds-by-week line (it needs saved weekly snapshots, which means redeploys).
- **Phase 6 is done:** digit-by-digit score rolls with a fading gold underline (`src/ui/motion.jsx`), rows that slide on re-sort (standings, all-time), route cross-fades through the View Transitions API, bars that grow in, the PP ladder on the draft race, a 4×12 draft board on desktop, record lists beside their opposites on desktop, a share button on rivalry pages, the link-preview card (`public/og.png`, made by `scripts/make-og.mjs`) and a PNG home-screen icon. Deferred items closed: seeds no longer written onto store objects, scroll padding moved to `base.css`, the grid header no longer pretends to stick, season odds rerun only when a week finishes or a live projected final moves a point, and a full scoreboard without a team counts as a bye. **Found while building:** waiting on `requestAnimationFrame` inside a view transition froze the screen for 4 s on every in-app tap (rendering pauses while the update is pending); it now waits on a zero timer, and the gate times one real navigation with motion on (276 ms) because every other gate check runs under reduced motion. **Left for later:** trade-log pick outcomes (8.2 #10, needs each pick slot's original owner worked out from the trade chain), the PWA shell, `canGoBack` after a hand-typed URL, and the absolute `og:image`/`og:url` once the domain exists.
- **Q3 (standings order):** the "Kproper69 first" expectation was a week-7 snapshot. The rules are fine; through week 11 nciccone03 leads at 9-2.
- **Q5 (2015 draft):** MFL's 2015 export has 300 startup slots with no players recorded, so the startup draft isn't recorded anywhere. Draft history starts in 2016.
- **Risk 4 (ESPN):** ESPN's scoreboard refuses headless Chromium (CORS error, even with a normal user agent) but answers a real browser on localhost (16 games, week 12). The gate treats ESPN as a warning, so every Phase 5 feature built on it must be checked in the app's browser pane, not only by the gate. Sleeper projections answer headless Chromium.

Numbers quoted below come from `node check.mjs` and `node scripts/check-history.mjs` run that day (through week 11, week 12 in progress; `data/history.json` holding 2015–2018 only).

---

## 1. Concept: "Night Game"

A stadium scoreboard at midnight, with the league's trophy case behind it.

Two materials, used on purpose:

- **The board** (everything live: scores, standings, draft race). Black field, huge condensed numerals, hard-edged gold rules, yard-line tick marks as dividers and chart axes. It reads from across the room, like a scorebug.
- **The plate** (everything permanent: champions, records, bylaws). Engraved brass: slab-serif lettering taken from the logo's wordmark, thin double rules, the shield silhouette from the logo as the frame for titles won.

The shield and the yard-line ruler are the two recurring shapes. Nothing else decorates.

### Why it beats the current site

| Today | Night Game |
|---|---|
| Three separate HTML pages, each a stack of identical bordered panels. One long scroll per page. | One app with a persistent tab bar. Each job gets its own screen, so nothing is four screens down. |
| A team is a row in a table. | Every team has a page: season, roster, eleven years of history, rivals, trades, picks. Every team name anywhere is a link to it. |
| Head-to-head is a dropdown and a table. | A 12×12 grid of all-time records, and a rivalry page for any pair with the full game log. |
| Champions is a table with a trophy emoji. | A trophy room: one engraved plate per season, the shield count per manager. |
| Matchup cards are two rows of text. | A scorebug: both teams, the score, and a gold tug-of-war bar showing who's ahead and by how much. |
| Tap targets under 44px (36px stepper, 40px close button). Emoji and Unicode arrows as icons. | 44px floor everywhere, one drawn icon set. |
| A sheet you can't link to. | Every state has a URL: a matchup, a sorted table, a team, a rivalry, a season. All shareable in the group chat. |
| Google Fonts request on every load. | Fonts self-hosted; works offline after first visit (nice-to-have PWA shell). |

Mode: the live screens are a tool (scan fast, never wrong). The trophy room and team pages are where the showing off happens.

---

## 2. Visual system

### 2.1 Type

All three self-hosted through Fontsource, `font-display: swap`, Latin subset only.

| Role | Font | Weights | Used for |
|---|---|---|---|
| Board | **Big Shoulders Display** (variable) | 600, 800, 900 | Scores, ranks, stat numerals, column heads, tab labels, status tags. Always uppercase for labels, `letter-spacing: .06em`; numerals at `letter-spacing: 0`. |
| Plate | **Zilla Slab** | 600, 700 | Page titles, team names in heroes, champion plates, bylaws headings. It echoes the slab wordmark in the logo. Never uppercase below 20px. |
| Text | **Instrument Sans** (variable) | 400, 500, 600 | Body, table cells, notes, bylaws prose, controls. `font-variant-numeric: tabular-nums` globally. |

Scale (px, phone → desktop where it changes):

| Token | Size / line | Font |
|---|---|---|
| `--t-score-xl` | 64/0.9 → 88/0.9 | Board 900 (matchup sheet, team hero record) |
| `--t-score` | 34/1 → 40/1 | Board 800 (scorebug points) |
| `--t-title` | 30/1.1 → 44/1.05 | Plate 700 (page title, one per screen) |
| `--t-h2` | 20/1.15 → 24/1.15 | Plate 600 (module heading) |
| `--t-label` | 13/1 | Board 600 uppercase (column heads, tags) |
| `--t-body` | 15/1.45 → 16/1.5 | Text 400 |
| `--t-cell` | 14/1.25 | Text 500 |
| `--t-sub` | 12/1.3 | Text 400, `--ink-2` |

Rules: one `--t-title` per screen. No kicker lines above headings. No gradient text. Team names never truncate in heroes (wrap, `text-wrap: balance`); they truncate with an ellipsis only in table cells. Bylaws measure capped at 68ch.

### 2.2 Color

Dark only. The league plays at night and the identity is black and gold; a light theme would be a second brand.

```css
:root {
  /* field */
  --bg:        #070605;  /* page */
  --surface-1: #100E0B;  /* module */
  --surface-2: #181510;  /* raised row, table head, sheet header */
  --surface-3: #221D15;  /* pressed, selected chip background */
  --line:      #2C261B;  /* hairlines */
  --line-2:    #453B27;  /* stronger rule, tick marks */

  /* ink */
  --ink:       #F6F1E4;  /* primary text, 17.9:1 on --bg */
  --ink-2:     #B3A992;  /* secondary text, 8.7:1 on --bg, 7.2:1 on --surface-3 */
  --ink-3:     #8A8170;  /* tertiary: 5.3:1 on --bg, 5.0 on --surface-1, 4.7 on --surface-2, 4.35 on --surface-3 */

  /* gold */
  --gold:      #D4AD4F;  /* the logo's gold: rules, active tab, links */
  --gold-hi:   #F2D588;  /* leading score, hover */
  --gold-lo:   #8C6F2A;  /* tug-of-war trailing side, disabled gold */
  --gold-ink:  #130F06;  /* text on a gold fill, 9.0:1 */
  --plate:     linear-gradient(160deg, #E9CB7C 0%, #C39A3C 45%, #9A772B 100%); /* trophy plates only */

  /* result */
  --win:       #7FD08C;
  --loss:      #EC7F71;
  --live:      #FF5A3C;  /* the live dot only */
}
```

Usage rules:

- Gold is a signal, not a wash: the leading score, the active nav item, the playoff cut line, a title won. If more than about a tenth of a screen is gold, something is over-marked.
- `--plate` appears only on champion plates and the shield count. Never on buttons.
- `--win`/`--loss` color the letter or record only (W3, 4-7), never a row background.
- `--ink-3` is not allowed on `--surface-3` (4.35:1); use `--ink-2` there. Ratios above are computed (WCAG relative luminance), not estimated.
- Selection: `::selection { background: var(--gold); color: var(--gold-ink) }`. Caret and `accent-color` gold. Scrollbars `--line-2` on `--bg`. Focus ring: 2px `--gold-hi`, 2px offset, on every interactive element.

### 2.3 Space, radius, elevation

- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 72. Page gutter 16 on phones, 24 from 768, content max-width 1200 centered.
- Within a module 12–16; between modules 32 (phone) / 48 (desktop); more space above a heading than below it (32 above, 12 below).
- Radius: 0 on tables and rules (the board is hard-edged), 6 on controls and chips, 10 on the scorebug and sheets, 999 on avatars and the live dot. Champion plates use a clipped shield bottom (`clip-path`), not a radius.
- Elevation is done with surface steps and hairlines, not shadows. Two real shadows exist: the bottom tab bar (`0 -8px 24px -12px rgba(0,0,0,.8)`) and the matchup sheet (`0 -24px 64px -16px rgba(0,0,0,.9)`).
- Modules are not boxed cards. A module is a heading, a yard-line rule, then content on the page background. Only the scorebug and plates are contained objects.

### 2.4 The two motifs

- **Yard-line rule**: a 1px `--line-2` line with 6px ticks every 10% and a taller tick at 50%. Built once as an inline SVG background. Used under every module heading, as the axis of every bar, and as the tug-of-war track.
- **Shield**: the logo's outline as a single SVG path (`<symbol id="shield">`). Used for titles won (filled `--plate`), for the seed badge on playoff teams (outlined), and as the empty-avatar fallback.

### 2.5 Iconography and imagery

- Icons: Lucide, 1.75px stroke, 20px in controls and 24px in the tab bar. Needed: `chevron-left/right/down`, `arrow-up/down` (sort), `x`, `share-2`, `link`, `trophy`, `swords` (rivalry), `users`, `scroll-text` (bylaws), `list-ordered`, `radio` (scores), `repeat` (trades), `search`. No emoji, no Unicode arrows.
- Manager avatars: Sleeper's (`teams[].avatar`), circular, 1px `--line-2` ring; fallback is the shield with the team's initials in Board 800.
- Player headshots in the matchup sheet and rosters: `https://sleepercdn.com/content/nfl/players/thumb/{player_id}.jpg`; defenses use `https://sleepercdn.com/images/team_logos/nfl/{team}.png`. 32px, lazy, `onerror` swaps to a position chip. (Verify both URL patterns before building: see Risks.)
- The logo: 40px in the top bar; large and dimmed (12% opacity, behind the title) on the trophy room only.
- Background: flat `--bg` plus one fixed SVG noise layer at 3% opacity so large black areas don't band on OLED iPhones. No gradients behind content.

### 2.6 Motion

One authored moment: **the score change**. Everything else is quiet.

| What | How | Duration / easing |
|---|---|---|
| A score changes on a poll | Digits roll (old slides up and out, new slides in) and the tug-of-war bar re-settles; the row gets a 1px gold underline that fades | 600ms, `cubic-bezier(.16,1,.3,1)`; underline fades over 2s |
| Route change | View Transitions API cross-fade; team avatar and name morph from list row to team hero (`view-transition-name`) | 220ms ease-out |
| Matchup sheet | Slides up from the bottom on phones, scales from 0.98 + fade on desktop; backdrop dims | 320ms `cubic-bezier(.16,1,.3,1)` in, 200ms out |
| Standings re-sort | Rows FLIP to new positions | 300ms `cubic-bezier(.2,.8,.2,1)` |
| Bars (trade partners, rivalry, tug-of-war) | Width grows from 0 the first time they enter view | 500ms, same ease-out, 30ms stagger, max 8 staggered |
| Live dot | Opacity pulse | 1.6s loop |
| Expand a row (trade partners) | Grid-row height from 0fr to 1fr | 240ms ease-out |
| Press | Scale 0.98 on tap targets | 80ms |

Nothing fades in on scroll. Content is visible by default; motion only explains a change.

`prefers-reduced-motion: reduce`: no rolls, no FLIP, no view transitions, no pulse, bars render at full width; the sheet and expanders appear instantly; the ticker's pages change without the push. Score changes still get the fading underline (it's opacity only).

---

## 3. Stack

| Package | Why | Why not the alternative |
|---|---|---|
| **Vite** (current major) | Dev server and a static build to `dist/`. | Staying build-less means no components, no font subsetting and no hashing; three 28 KB HTML files already repeat each other. |
| **Preact 10** + `@preact/preset-vite` | Components and JSX in a few KB. The app is 12 routes of tables re-rendered every 60s; diffing keeps scroll, sort and the open sheet intact across polls without hand-written patching. | React is several times the size for no gain. Svelte or Solid would work but the two no-DOM modules are plain JS returning plain objects, which is exactly what Preact consumes. |
| **@preact/signals** | One store (`league`, `history`, `players`, `lastOk`) that any component reads; a poll updates the signal and only the affected cells re-render. | Context + reducers is more code for the same thing. |
| **wouter-preact** with `useHashLocation` | A tiny router. Hash routes work on any static host, at a domain root or under `/ndl-live/`, with no rewrite rules or 404 trick. | History-API routing needs server rewrites GitHub Pages doesn't have. |
| **Plain CSS** (one `tokens.css`, one file per component, CSS nesting, `@layer`) | The system above is small and bespoke. | Tailwind would put utility soup on top of a 30-token system and pull the look toward its defaults. |
| **lucide-preact** | Tree-shaken icons, about 15 used. | Hand-drawn SVG is fine but slower to keep consistent. |
| **@fontsource-variable/big-shoulders-display**, **@fontsource/zilla-slab**, **@fontsource-variable/instrument-sans** | Self-hosted, hashed, no third-party request. | Google Fonts adds a blocking cross-origin request and a privacy footnote. |
| **vite-plugin-pwa** (nice-to-have, phase 5) | Home-screen icon and an offline shell showing the last numbers. | Skip if it complicates hosting. |
| **TypeScript** (no extra package; Vite and node 22.18 both run it) | Ported Dynasty Command modules stay in their own language, so they and their tests come over with fewer edits. New UI code stays JS/JSX. | Converting ported files to JS by hand invites mistakes in tested code. |
| **zod** (only if the ESPN scoreboard schema is kept as ported) | Validates an undocumented third-party payload. | A few hand checks do the same if the dependency isn't wanted. |
| Dev only: **vitest** (unit tests for new derived data and the tests that come with ported modules), **playwright** (screens and constraint checks) | | |

No chart library: every chart here is a bar, a grid or a line, drawn as SVG/CSS in under 50 lines each. No animation library: CSS, the View Transitions API and one 30-line FLIP helper.

### Build and output

```
npm install
npm run dev        # http://localhost:5173
npm run build      # writes dist/
npm run preview    # serves dist/ at http://localhost:4173
npm run check      # node check.mjs && node scripts/check-history.mjs
```

- `vite.config.js`: `base: "./"`, so `dist/` works at a domain root and under a subpath.
- `dist/` is the whole site: `index.html`, hashed JS/CSS/fonts, `logo.webp`, `data/history.json`, and two tiny redirect pages `history.html` → `#/history` and `bylaws.html` → `#/rules` so old links in the group chat keep working.
- `data/history.json` stays where `build-history.mjs` writes it. Vite copies it (`publicDir` pointing at a `public/` folder that holds only the logo and redirects, plus a `vite-plugin-static-copy` entry or a 5-line build hook for `data/history.json`). There is one copy in the repo.
- `standings.js`, `history.js`, `check.mjs` and `scripts/` stay at their paths. The UI imports the first two; the check scripts keep working unchanged.

Repo layout:

```
index.html            Vite entry (shell only)
standings.js          unchanged path, additive exports
history.js            unchanged path, additive exports
derive.js             new: no-DOM derived data (section 6), checked by node
lib/ported/           logic ported from Dynasty Command (section 8), no links back
check.mjs, scripts/   existing files keep working; new: scripts/build-season.mjs
data/                 history.json, managers.json; new: season.json (odds, power ranks, weekly snapshots)
public/               logo.webp, history.html, bylaws.html (redirects), manifest
src/
  main.jsx, app.jsx, routes.js
  store.js            signals, polling, history-once
  connectors/         espn-scoreboard.js, sleeper-projections.js (browser fetch + parse)
  tokens.css, base.css
  ui/                 Scorebug, TugBar, YardRule, Shield, Avatar, Table, Chip, Stepper, Sheet, Share, States
  pages/              Scores, Matchup, Standings, Draft, Teams, Team, Rivals, Rivalry, History/*, Season, Rules
```

---

## 4. Information architecture

### 4.1 Routes

| Route | Screen | Replaces |
|---|---|---|
| `#/` | **Scores**: this week's games, week recap | `index.html` matchups |
| `#/week/:w` | Scores for week `w` | week stepper |
| `#/week/:w/game/:m` | **Matchup sheet** over Scores | the `<dialog>` |
| `#/standings` | **Standings**: table, playoff picture, tiebreakers. `?sort=pf&dir=desc` | `index.html` standings + tiebreakers |
| `#/standings/odds` | **Odds**: power rankings, playoff, bye and title odds, could've/would've | new |
| `#/draft` | **Draft race** | `index.html` draft race |
| `#/teams` | **Teams** index | new |
| `#/team/:fid` | **Team page** (`fid` = MFL franchise id, `0001`–`0012`) | new |
| `#/rivals` | **Rivals**: 12×12 grid, pair picker | `history.html` head-to-head |
| `#/rivals/:a/:b` | **Rivalry page** | new |
| `#/players` | **Players** index | new |
| `#/player/:id` | **Player page** (Sleeper id or team code, or `m` + MFL id) | new |
| `#/history` | **Trophy room** (champions) | `history.html` champions |
| `#/history/all-time` | All-time (owners; `#/history/owners` opens the same page) | same |
| `#/history/records` | Record book. `?r=high` | same |
| `#/history/trades` | Trades. `?m=0007&y=2025` filters the log; `?lens=pairs&by=franchise` the rankings | same |
| `#/history/drafts` | Draft history. `?y=2025` or `?t=0012` | same |
| `#/season/:year` | **Season page** | new |
| `#/owner/:pid` | **Owner page** | new |
| `#/rules` | **Bylaws**. `#/rules/:section` scrolls to it | `bylaws.html` |
| anything else | Not found: "No page here." + link to Scores | |

`?league=<id>` keeps working on every route (read once at boot, as today). History screens show "History is only kept for The NDL" for any other league.

### 4.2 Navigation

**Phone (under 900px)**: a slim top bar (logo 32px, screen title in Plate, the updated stamp) and a fixed bottom tab bar, 56px + safe-area inset, five tabs with icon over label:

```
┌───────────────────────────────────────┐
│  Scores  Standings  Teams  History  Rules │
└───────────────────────────────────────┘
```

- Standings tab owns `#/standings*` and `#/draft` (segments at the top of each: Standings | Odds | Draft race).
- Teams tab owns `#/teams`, `#/team/*`, `#/rivals*`, `#/player*` (segments: Teams | Rivals | Players).
- History tab owns `#/history*`, `#/season/*` and `#/owner/*` (a horizontally scrolling chip row: Trophy room, All-time, Records, Trades, Drafts).
- Active tab: gold icon and label, 2px gold rule on top. Tapping the active tab scrolls to top.
- The Scores tab shows the live dot while any game this week has points and the week isn't final.

**Desktop (900px and up)**: the tab bar becomes a sticky top bar: logo + "NDL Central" left, the five sections center as text links (active = gold with a 2px underline), the updated stamp right. Section sub-navigation (segments, chips) sits under the page title. No sidebar.

Scroll: a new page opens at the top (`hash.js navigate`). Opening or closing a matchup sheet, changing a query (a sort, a filter) and moving to a Rules section keep the reader's place or scroll themselves; Back returns to where the reader was.

Back behaviour: the matchup sheet is a route, so browser Back, the close button, Escape and a backdrop tap all close it. Opened from a deep link with no history behind it, closing navigates to `#/week/:w` instead of leaving the site.

---

## 5. Pages

Shared states, used by every module:

- **Loading**: skeleton rows in the module's real layout (same row heights, `--surface-2` bars, no shimmer). Never a spinner, never layout shift when data lands.
- **Error, no data yet**: "Couldn't reach Sleeper. Trying again every minute." with a Retry button. Error, with data on screen: keep the data, turn the updated stamp to `--loss` and "Last updated 2:14 PM" (today's behaviour after three missed polls).
- **Empty**: one line saying what's missing and when it will exist ("No weeks are final yet. Standings start after week 1.").
- **Record mismatch** (`d.mismatched.length`): a `--loss` banner above the standings table, as today.

### 5.1 Scores (`#/`, `#/week/:w`)

Modules, in order:

1. **Week bar**: previous / next buttons (44px), "Week 12" in Board 800, status tag: `LIVE` (gold fill, live dot), `FINAL` (outline), `SOON` (outline, `--ink-2`). With the ESPN scoreboard (8.2 #1): final when Sleeper has scored the week; live when any NFL game that week is in progress; soon before the first kickoff. If the scoreboard can't be read, today's rule: final when `!inProgress`; soon when every score is 0; else live. On desktop, a row of week numbers 1–17 instead of a stepper (played weeks solid, current gold, future disabled).
2. **Games**: six scorebugs. Each is one button (whole thing tappable) that opens the sheet.
3. **Week recap** (only when the shown week is final): four facts as a table, not cards: High score, Low score, Closest game, Biggest blowout. Each row: label, team (link), number. Share button copies the week link.
4. **Around the league strip** (only on the current week): playoff line right now, as one row: "In: 1–6 names as avatars · Cut line · Out: 7–12". Links to Standings.

Scorebug at 393px:

```
┌─────────────────────────────────────────┐
│ ◉ Philadelphia Pissflappers      112.72 │
│   7-4 · @NelloNasty                     │
│ ████████████████████████┃░░░░░░░░░░░░░░ │  ← tug-of-war: gold-hi | gold-lo, tick at 50%
│ ◉ Team Snake                      72.72 │
│   7-4 · @SuprSnake                      │
└─────────────────────────────────────────┘
```

- Leader's name `--ink` 600 and points `--gold-hi`; trailing side `--ink-2`. Tied or 0–0: both `--ink-2`, bar empty with only the center tick.
- Final: the bar is replaced by a one-line result, "W by 40.00", right-aligned under the winner's score.
- Layout: 1 column under 640, 2 columns 640–1099, 3 columns from 1100.
- Screen at 393px:

```
┌─────────────────────────────────────────┐
│ [logo] Scores              Updated 2:14 │
├─────────────────────────────────────────┤
│  ‹      WEEK 12  [● LIVE]            ›  │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ ┌─────────────────────────────────────┐ │
│ │ scorebug                            │ │
│ └─────────────────────────────────────┘ │
│ ┌─────────────────────────────────────┐ │
│ │ scorebug                            │ │
│ └─────────────────────────────────────┘ │
│   … 6 total                             │
│                                         │
│ Playoff line                            │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ ◉◉◉◉◉◉ ┃ ◉◉◉◉◉◉        Standings ›     │
├─────────────────────────────────────────┤
│ Scores Standings Teams History Rules    │
└─────────────────────────────────────────┘
```

States: loading = 6 scorebug skeletons; no games (`!d.matchups.length`) = "No games in week N."; bye/odd pairing (`b` missing) = single-team scorebug with "No opponent".

### 5.2 Matchup sheet (`#/week/:w/game/:m`)

Full-screen on phones; a 560px-wide centered panel over a dimmed Scores page on desktop. Focus trapped, Escape closes, focus returns to the scorebug that opened it.

1. **Header**: close (44px), "Week 12", share button (Web Share API on phones, copy link on desktop, "Link copied" toast).
2. **Score**: two avatars, names (links to team pages), records and @handles, the two totals in `--t-score-xl`, tug-of-war bar full width beneath.
3. **Lineups**: one row per slot from `d.slots`, mirrored: left player, slot label in the middle (QB, RB, WR, TE, FLEX, DEF; `SUPER_FLEX` → SF), right player. Each player: headshot 32px, short name ("A. Brown"; defenses by team name), position · NFL team, injury tag (Q, D, O, IR in `--loss`), points in Board 600. The higher of the two in a slot gets `--ink`; the other `--ink-2`. Empty slot: "Empty" in italics.
4. **Bench**: heading row with both bench totals, then the same mirrored rows sorted by points, slot label "BN".
5. Note while names load: "Loading player names…" (rows show ids' positions as skeletons).

```
┌─────────────────────────────────────────┐
│ ✕           WEEK 12              share  │
├─────────────────────────────────────────┤
│   ◉                             ◉      │
│ Philadelphia                  Team      │
│ Pissflappers                  Snake     │
│  112.72                       72.72     │
│ 7-4 · @NelloNasty      7-4 · @SuprSnake │
│ ████████████████████████┃░░░░░░░░░░░░░░ │
├─────────────────────────────────────────┤
│ ◉ J. Hurts     24.3 │ QB │ 18.1   L. Jackson ◉ │
│   QB · PHI          │    │           QB · BAL  │
│ ◉ S. Barkley   21.0 │ RB │ 9.4    B. Hall  ◉ │
│   RB · PHI  Q       │    │           RB · NYJ  │
│  …                                      │
├─────────────────────────────────────────┤
│ 31.20         BENCH              18.40  │
│  …                                      │
└─────────────────────────────────────────┘
```

At 320px the headshots drop out and names take the width. Live: points roll on each poll. Final: static. A game index that no longer exists (week changed): close and go to `#/week/:w`.

### 5.3 Standings (`#/standings`)

1. **Segments**: Standings | Odds | Draft race.
2. **Table**. Header note right: "Through week 11".
   - **1100px and up**: the full table, same 15 columns as today (Team, W, L, T if any, Pct, Strk, Eff, PP, PF, Avg PF, PA, Avg PA, All-Play, AP Pct, FAAB), sticky team column, sortable headers (button in each `th`, `aria-sort`, arrow icon).
   - **Under 1100px**: today's compact six-column, two-line layout, kept as is: Team (streak · FAAB under), Rec (pct under), PF (avg under), PA (avg under), PP (eff % under), AP (record under). Column widths as today (32/12/…/16%), row height 52.
   - Rank in Board 800; seeds 1–2 get a filled shield (bye), 3–6 an outlined shield. The cut line after rank `playoff_teams` is a gold yard-line rule labelled "Playoff line" at the right edge. It only shows in official order (sorted by rank ascending).
   - Team name links to the team page. Sort state lives in the URL, survives polls, and re-sorting animates with FLIP.
   - Footnote: on phones, the legend for second lines; always, "Ties: win %, then record among the tied teams, then points scored, then all-play."
3. **Playoff picture**: the bracket as it would be seeded today, built only from current ranks and the bylaws' format (3 v 6, 4 v 5, byes for 1 and 2, re-seeding noted in text). Before week 15 it's labelled "If the season ended today". From week 15 it shows Sleeper's actual `winners_bracket` results. Clinch and elimination marks come from the ported record-only check (8.2 #5); no scenario math beyond it.
4. **Tiebreakers** (hidden when `d.tiebreaks` is empty): per tied group, a heading "8-3 · 3 teams tied at .727", then rows: rank, team, "H2H 2-0 (1.000): W Golden Tacos · W Ronnie420", and on the right the rule that put it above the next team (Head-to-head / Points / All-play / Coin flip) with both values. Same content as today, same source (`d.tiebreaks`).

```
┌─────────────────────────────────────────┐
│ [logo] Standings           Updated 2:14 │
├─────────────────────────────────────────┤
│ [ Standings ][ Draft race ]   Thru wk 11│
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ TEAM          REC   PF   PA   PP    AP  │
│ 1▣ The ACLiens 9-2 1600 1256 1913 .711  │
│    W5 · $63   .818 145.5 114.2 84% 86-35│
│ 2▣ DaKisBaK    8-3 1662 1271 2040 .769  │
│    W2 · $58   .727 151.1 115.6 82% 93-28│
│ 3▢ Golden Tacos 8-3 …                   │
│  …                                      │
│ 6▢ Philadelphia Pissfl… 7-4 …           │
│ ═╧════╧════╧═ PLAYOFF LINE ═╧════╧════╧ │
│ 7  Team Snake  7-4 …                    │
│  …                                      │
│                                         │
│ If the season ended today               │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ BYE  1 The ACLiens     BYE  2 DaKisBaK  │
│ 3 Golden Tacos   v  6 Phila. Pissflap…  │
│ 4 Ronnie420      v  5 Willis Warriors   │
│                                         │
│ Tiebreakers                             │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ 8-3 · 3 TEAMS TIED AT .727              │
│ 2 DaKisBaK            HEAD-TO-HEAD      │
│   H2H 2-0: W Tacos    2-0 to 1-1 over   │
│   · W Ronnie420       Golden Tacos      │
│  …                                      │
└─────────────────────────────────────────┘
```

Desktop: table full width; playoff picture and tiebreakers side by side beneath (5/7 split).

States: no completed weeks = table shows all teams at 0-0 in roster order with "No weeks are final yet."; mismatch banner as above.

### 5.4 Draft race (`#/draft`)

1. Segments (as above), header note "2027 Round 1".
2. **Table**: Pick, Team (avatar, name; "Held by X" in gold under it when traded), PP, Ahead (PP over the pick before; "—" for pick 1 and finalists). Finalists show "11–12" until the title game is decided, as today.
3. **PP ladder** (desktop beside the table, phone below): one horizontal bar per team on a shared yard-line axis from the lowest to highest PP, so the gaps are visible ("pick 8 and 9 are 1.00 apart"). This is the one place a chart answers something the table can't.
4. Note, same three variants as today (`decided` / `finalistsSet` / "If the season ended now…").

States: preseason (all PP 0) = "The race starts after week 1."

### 5.5 Teams (`#/teams`)

1. Segments: Teams | Rivals.
2. **Team list**: 12 rows in standings order (not a card grid): rank, avatar, team name (Plate 600), @handle, record, titles as small filled shields, chevron. Whole row is the link. Desktop: two columns of six.

### 5.6 Team page (`#/team/:fid`)

The showpiece. Works from history alone if Sleeper is down (live modules show their error state).

1. **Hero**: avatar 72px, team name (`--t-title`, wraps), @handle, "Since 2015 · N seasons". Shields for titles with the years beneath. Share button.
2. **This season**: this week's game first (a card linking to its matchup; before kickoff, both sides' projected finals labelled "projected", as on Scores, or no score until they load), then a four-cell fact table: Record (and rank), PF (and rank), PP (and rank), All-play. Then a **week strip**: one cell per regular-season week, W/L letter, score under it, opponent avatar; current week outlined (no score before kickoff); tap goes to that matchup.
3. **Draft position**: "Picking 6th in 2027 as it stands. Held by CJ's Team." (from `d.draft.rows`; omitted when not the original team's row.)
4. **Roster**: grouped QB / RB / WR / TE / DEF, then Taxi and IR. Row: headshot, name, NFL team, injury tag. Starters this week marked with a dot. (From `rosters` + `loadPlayers`.)
5. **Year by year**: one row per season, newest first: year, the name the franchise played under that year (from `seasons[].franchises`), record, PF, finish (seed shield if a playoff team; "Champion" plate / "Runner-up" where true). Row links to the season page.
6. **All-time**: fact table: record and pct, PF and average, playoff trips (byes), title games (playoff record), titles.
7. **Rivals**: three rows: Owns (best pct, min 5 games), Owned by (worst pct), Most played. Each links to the rivalry page. Then "All opponents ›" to the grid filtered to this team.
8. **Trades**: count, per year, picks out/in, players out/in, top three partners as bars. "All trades ›".
9. **Draft picks**: every pick this franchise made, newest first: year, round.pick, player, position.
10. **Record book entries**: any top-10 entry in any record list that belongs to this team ("#1 High score: 217.82, 2016 week 13").

```
┌─────────────────────────────────────────┐
│ ‹ Teams                          share  │
│  ◉                                      │
│  The ACLiens                            │
│  @nciccone03 · Since 2015 · 12 seasons  │
│  ⛨ {year}   ⛨ {year}                    │
│                                         │
│ 2026                                    │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ RECORD   PF        PP        ALL-PLAY   │
│ 9-2      1600.22   1912.88   86-35      │
│ 1st      2nd       2nd       3rd        │
│ W  W  L  W  L  W  W  W  W  W  W  ·  ·  ·│
│ {score per week} …                      │
│                                         │
│ Roster                                  │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ QB  ◉ J. Hurts · PHI                 ●  │
│     ◉ …                                 │
│  …                                      │
│ Year by year                            │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ {year} {name then}  {rec}  {PF}   ▢3    │
│ {year} {name then}  {rec}  {PF}   ⛨     │
│  …                                      │
└─────────────────────────────────────────┘
```

(The 2026 record, PF, PP and ranks are from `check.mjs` on 2026-11-29; braces are placeholders.)

Desktop: two columns. Left (7/12): This season, Year by year, Draft picks. Right (5/12): Roster, All-time, Rivals, Trades, Record book.

Unknown `fid`: "No team with that id." + link to Teams.

### 5.7 Rivals (`#/rivals`)

1. Segments: Teams | Rivals.
2. **Pair picker**: two selects (native, 44px), "See rivalry" button. Remembers the last pair in `localStorage`.
3. **The grid**: 12×12, row team vs column team, each cell the row team's all-time record against the column, tinted text `--win`/`--loss`/`--ink-2` by who leads. Sticky first column and header row. Tap a cell → rivalry page. On phones the grid scrolls inside its own container (the page never scrolls sideways) with 44px cells and avatar-only headers; a "Show one team" select above collapses it to that team's list (today's head-to-head table: opponent, record and pct, playoff record, average score for and against).

### 5.8 Rivalry page (`#/rivals/:a/:b`)

1. **Header**: both avatars and names facing each other, the all-time record in `--t-score-xl` ("14 – 9"), tug-of-war bar by wins. Share button.
2. **Fact table**: Regular season record, Playoff record, Average score (each side), Biggest win (each side: margin, year, week), Longest streak (each side), Current streak.
3. **Game log**: every meeting, newest first: year, week (or "Playoffs" / "Final"), both scores, winner marked. Grouped by year with the year as a sticky label.
4. **This season**: next or most recent meeting, linking to the matchup.

Same team twice or unknown ids: bounce to `#/rivals`. A pair that has never played: "These two have never met." (can't happen across 11 seasons, but 2026-only leagues via `?league=` have no history at all.)

### 5.9 History (`#/history…`)

Chip row under the title: Trophy room · All-time · Records · Trades · Drafts. Chips scroll horizontally on phones; the active one is gold-filled.

**Trophy room (`#/history`)**

1. **Title count**: managers with titles, sorted by count: name, shields. One line.
2. **Seasons**: one plate per season, newest first. The current season is an unengraved plate: "2026 · In progress, week 12". Each plate: year in Board 900, champion in Plate 700, "over {runner-up}", the name the team played under that year when different ("as OBJYN"), the #1 seed on a second line. Tap → season page. Phone: one column, plates 96px tall. Desktop: a 3-column wall.

```
┌─────────────────────────────────────────┐
│ [logo] History                          │
│ (Trophy room)(All-time)(Records)(Trades)│
│                                         │
│ The Trophy Room                         │
│ ─┴────┴────┴────┴────╂────┴────┴────┴─  │
│ Philadelphia Pissflappers ⛨⛨  Team Snake ⛨ …│
│ ┌─────────────────────────────────────┐ │
│ │ 2026   In progress · week 12        │ │
│ └─────────────────────────────────────┘ │
│ ┌═════════════════════════════════════┐ │
│ ║ 2025   {Champion}                   ║ │
│ ║        over {Runner-up}             ║ │
│ ║        #1 seed {Team}               ║ │
│ └══════════════╲   ╱══════════════════┘ │
│  …                                      │
└─────────────────────────────────────────┘
```

**All-time (`#/history/all-time`)**: today's sortable table, same six columns and second lines (Manager/seasons, Rec/pct, PF/avg, PO/byes, Fin/playoff record, titles as a shield count). Header note "2015–2026 (thru wk 11)". Desktop widens to single-line columns: adds PA, Avg PA, playoff record and byes as their own columns. Rows link to team pages.

**Records (`#/history/records`)**: the eight lists as chips (High score, Low score, Blowouts, Closest, Most PF, Fewest PF, Best season, Worst season), top 10 each, same row content as today. #1 gets `--t-score` numerals; 2–10 are table rows. Each row links to the season page (and the team). Desktop shows two lists side by side. Note: "Finished regular seasons." or "Regular season and championship bracket games." as today.

**Trades (`#/history/trades`)**: the **Trade log** comes first, then the Most trades and Partners rankings (the plan below is the original; section 14 has the log as built). Header note "N trades since 2015". Table: Manager, Trades (and per year), Picks out/in, Players out/in. Tapping a row expands partners as bars (name, bar on a yard-line axis, count); one open at a time; open row is in the URL. **Trade log**: every trade newest first, filter by manager and year: date, the two teams, what each side gave (players by name, picks as "2025 R1 (from Team Snake)", FAAB as "$12"). Player names for Sleeper-era trades come from `loadPlayers`.

**Drafts (`#/history/drafts`)**: season select and team select as today (team overrides season). Rows: pick (round 1 in gold), player and position · NFL team, drafting team. Desktop: the chosen season as a 4-round × 12-pick board. Note kept: Sleeper's 2026 draft set up rosters for the move and isn't listed.

States for all History screens: loading skeletons; `history.json` failed = "Couldn't load league history." with Retry; Sleeper failed but JSON loaded = MFL seasons render and a note says "2026 isn't included right now."

### 5.10 Season page (`#/season/:year`)

1. **Header**: year in `--t-score-xl`, league name that year, previous/next year buttons. Champion plate (or "In progress").
2. **Final standings**: playoff teams 1–6 in seed order from `seasons[].seeds` (never re-derived); the other six under a "Missed the playoffs" rule, ordered by win % then PF, with that basis stated in the note. Columns: team (name then), record, PF, PA.
3. **Bracket**: the championship bracket games by round with scores.
4. **Season marks**: high score, low score, closest, biggest blowout of that year.
5. **Trades that year**: count and the log filtered to the year.
6. **Draft that year**: round 1, "Full draft ›".

The live season's page shows current standings from `loadLeague` and links to Standings. Unknown year: "No season for that year."

### 5.11 Rules (`#/rules`)

The bylaws, word for word. The markup moves across mechanically; a script diffs normalized text content of the new page against today's `bylaws.html` and must report zero differences.

- Title "The NDL League Bylaws" in Plate 700.
- Section chips, sticky under the top bar, active one lit by an IntersectionObserver (as today). Desktop: the chips become a sticky left-hand list (3/12) with the text at 68ch (7/12).
- Sections separated by yard-line rules, headings in Plate 600. Fact tables keep their content; numbers right-aligned in Board 600 gold.
- The standings example stays a callout, restyled as an inset on `--surface-1` with a hairline all round (no side stripe).
- "Go Birds." sign-off centered in Plate 700 with the shield above it.
- Each heading has a copy-link button (`#/rules/trades`), so a rule can be dropped in the chat mid-argument.

---

## 6. Data

### 6.1 What feeds what

| Module | Source |
|---|---|
| Scores, scorebug, week bar | `loadLeague(id, week)` → `matchups`, `shown`, `current`, `inProgress` |
| Matchup sheet | same + `slots`, `loadPlayers(ids)` |
| Standings, tiebreakers | `teams`, `tiebreaks`, `mismatched`, `completed`, `league.settings.playoff_teams` |
| Draft race | `draft` |
| Playoff picture | `teams[].rank`; from week 15, the winners bracket (new export) |
| Week recap, team week strip | new `weeks` export (below) |
| Team roster | new `rosters` export + `loadPlayers` |
| Trophy room, all-time, records, trades, drafts | `loadHistory(id)` → `seasons`, `list`, `records`, `trades`, `drafts`, `managers` |
| Rivals grid | `managers[fid].h2h` |
| Rivalry game log, season pages | new `games` export from `history.js` |
| Game state, kickoff clock | ESPN scoreboard connector (8.1), polled with the 60s refresh |
| Win likelihood | matchup pairs + Sleeper projections connector (one fetch per shown week, cached for the session) + game state |
| Optimal lineup, Could've / Would've | `weeks` export, `league.roster_positions`, `loadPlayers` (now keeping `fantasy_positions`) |
| Clinch marks | `teams`, `completed`, `lastRegular`, `league.settings.playoff_teams` |
| Odds, power rankings | `data/season.json`, built weekly by `scripts/build-season.mjs` |
| Team ↔ franchise mapping | `data/managers.json` via `history.managers[fid].sleeperRoster` |

### 6.2 Additive changes to existing modules

No rule logic changes. Existing return values keep their names and shapes.

`standings.js` `loadLeague` also returns:

- `weeks`: `{ [week]: pairs(matchups[week], byId) }` for every completed week. The raw matchups are already fetched for the standings; this just exposes them paired.
- `rosters`: `{ [rosterId]: { players, starters, reserve, taxi } }` from the rosters call already made.
- `bracket`: the `winners_bracket` array `draftRace` already fetches (fetch once, pass in).
- `schedule`: pairings for the weeks still to play (`/matchups/{w}` for each remaining regular-season week, fetched once per session, not per poll), for clinch marks and the odds script.

`loadPlayers` also keeps `fantasy_positions` per player; cache key becomes `ndl-players-v3`.

`history.js` `build` also returns:

- `games`: `{ regular, playoff }`, the two row arrays it already builds.
- `seasons[].franchises` is already passed through; no change.

### 6.3 New derived data (`derive.js`, no DOM, node-checkable)

| Function | Returns | From |
|---|---|---|
| `weekRecap(pairs)` | high, low, closest, blowout for one week | `weeks[w]` |
| `teamWeeks(weeks, rosterId)` | per week: opponent, both scores, W/L/T | `weeks` |
| `seedPreview(teams, n)` | byes and first-round pairings from current ranks | `teams` |
| `ranksBy(teams, key)` | rank of each team by PF, PP, all-play | `teams` |
| `rivalry(games, a, b)` | regular and playoff records, averages, biggest wins, streaks, game log | `history.games` |
| `teamSeasons(history, fid)` | per season: name then, record, PF, PA, seed, champion/runner-up | `games`, `seasons` |
| `seasonTable(history, year)` | seeds 1–6 in seed order, then the rest by pct then PF | `games`, `seasons[].seeds` |
| `seasonBracket(history, year)` | playoff games by week | `games.playoff` |
| `teamRecords(history, fid)` | record-book entries owned by a franchise | `records` |
| `tradeLog(history, players)` | trades with readable assets | `trades`, `history.players`, `loadPlayers` |

`scripts/check-history.mjs` gains a few lines printing one rivalry and one season table so the new numbers can be eyeballed; `check.mjs` gains the week recap for the last final week. Both keep printing everything they print today.

### 6.4 Store and polling

- `store.js` holds signals: `league` (latest `loadLeague` result for the current week), `weekView` (result for a non-current week being viewed), `history`, `players`, `lastOk`, `error`.
- Poll every 60s and on `visibilitychange` to visible, as today. A poll replaces `league` only; sort, scroll, open rows and the open sheet are component/URL state and don't reset.
- `loadHistory` runs once per session, the first time a screen needs it (History, Team, Rivals, Season). It is never part of the 60s poll. It is refreshed if the tab has been open over 6 hours.
- `loadPlayers` keeps its once-a-day `localStorage` cache; it's requested when a sheet, roster or trade log first needs names.
- Both loaders hit `/league/{id}`, `/users`, `/rosters` separately today. Fine for now; a shared 60s in-memory cache keyed by path is a nice-to-have.

---

## 7. New features, ranked

One list. "Ported" means the logic comes from Dynasty Command (section 8, with its row number); everything else is new code on data the site already has.

| Rank | Feature | Priority | Source | Why |
|---|---|---|---|---|
| 1 | Team pages | Must | New | The thing people will open first and screenshot. Everything on it already exists in the data. |
| 2 | Linkable everything (matchup, sort, team, rule section) + share button | Must | New | The group chat is the distribution channel. |
| 3 | Game state per player (yet to play, live clock, final) | Must | Ported 8.2 #1 | Removes the site's one misleading number: an unplayed player showing 0. |
| 4 | Win likelihood on every game | Must | Ported 8.2 #2 | The number people check on Sunday. Depends on Sleeper's projections feed. |
| 5 | Scorebug with tug-of-war bar and rolling scores | Must | New | Makes Sunday feel live. |
| 6 | Rivalry pages and the 12×12 grid | Must | New | Eleven years of head-to-head is the league's best material and today it's a dropdown. |
| 7 | Trophy room | Must | New | The showoff screen. |
| 8 | Season pages with finishes | Must | New + ported 8.2 #9 | Makes every year a destination. |
| 9 | Playoff picture with clinch and elimination marks | Must | New + ported 8.2 #5 | The question everyone asks from week 10 on. |
| 10 | Optimal lineup and bench regret in the sheet | Must | Ported 8.2 #3 | Trash-talk material, and needs no new data. |
| 11 | Record book additions (streaks, last places, title-game high) | Must | Ported 8.2 #8 | Cheap; more records to hold over people. |
| 12 | Week recap | Must | New | Gives final weeks something to say. |
| 13 | Playoff, bye and title odds, with an odds-by-week line | Nice | Ported 8.2 #6 | High interest, but needs a weekly script run. |
| 14 | Power rankings with movement | Nice | Ported 8.2 #7 | Same script. |
| 15 | Could've / Would've | Nice | Ported 8.2 #4 | Who's been lucky. |
| 16 | Trade log with readable assets and what each pick became | Nice | New + ported 8.2 #10 | The log is what settles arguments. |
| 17 | Draft PP ladder | Nice | New | Shows how tight the tank race is. |
| 18 | Player headshots | Nice | New | Big visual lift in the sheet. |
| 19 | Desktop draft board (4×12) | Nice | New | |
| 20 | Installable PWA with offline last-known numbers | Nice | New | Home-screen icon on iPhones. |
| 21 | Open Graph image and description | Nice | New | One static card for link previews; per-route previews aren't possible with hash routes. |

Later, if the owner wants them (section 8.3): trade grades, team strength, injury return dates, drafting and waiver scores. No formula is invented in this plan: anything predictive is ported, and it is hidden rather than estimated when its inputs are missing.

---

## 8. Porting from Dynasty Command

Dynasty Command (`C:\Users\nickc\Developer\NDL Assistant`) already has tested logic for live game state, win likelihood, optimal lineups, power rankings, odds, clinching and records. The plan ports that logic rather than rebuilding it.

**The rule: code may come over, data may not.**

- Ported code is copied into this repo and adapted to this site's data. No imports across repos, no submodule, no npm link.
- No calls to Dynasty Command's API, database, jobs or stored data, and no changes to that app.
- Data comes from NDL Central's own connectors only: Sleeper's public API, MFL through this repo's scripts into static JSON, and other public feeds this site reads itself.

Each ported piece runs in one of two places:

- **Browser**: on data the visitor's browser fetches.
- **Build script**: a node script here writes static JSON into `data/`, the way `data/history.json` is built.

### 8.1 Connectors this needs

Checked on 2026-11-29 with a `curl` request carrying an `Origin: http://localhost:5173` header. All returned 200 with `Access-Control-Allow-Origin: *`. This is a header check, not yet a test in a real browser.

| Connector | URL | Used for | Key | Cost and terms |
|---|---|---|---|---|
| Sleeper league API (in use today) | `api.sleeper.app/v1/…` | Everything live | None | Free. Sleeper's docs cover free noncommercial use. |
| Sleeper projections | `api.sleeper.com/projections/nfl/{season}/{week}?season_type=regular&position[]=QB…` | Win likelihood, odds, power rankings | None | Free but undocumented. The numbers are RotoWire's, supplied to Sleeper (per Dynasty Command's notes). |
| ESPN scoreboard | `site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=&seasontype=2&dates={season}` | Which games have kicked off, quarter and clock | None | Free but undocumented, no stated terms. The response carries `status.period`, `status.clock` and `status.type.state` (confirmed in a live response). |
| Sleeper CDN images | `sleepercdn.com/content/nfl/players/thumb/{id}.jpg`, `sleepercdn.com/images/team_logos/nfl/{team}.png` | Headshots, defense logos | None | Free. Both paths returned images. |
| MFL exports (in use today, script only) | `api.myfantasyleague.com/{year}/export` | History | None | Free; rate-limited; no browser access. |

Not connected: Dynasty Command blends Sleeper's projections with ESPN's. ESPN's projection endpoint needs a custom request header, so a browser can't call it; a build script could. The plan uses Sleeper's projections alone (open question 11). Nothing in this plan needs a paid source or a key.

### 8.2 What gets ported

| # | Feature here | Source file in Dynasty Command | What changes to run on this site's data | Runs in | Priority |
|---|---|---|---|---|---|
| 1 | **Game state per player**: yet to play, playing (quarter and clock), final, bye. Fixes "an unplayed player and a zero look the same"; drives a true LIVE / FINAL tag and "3 to play" on each scorebug side. | `services/api/src/lineup/schedule.ts`: `parseEspnScoreboard`, `regulationSecondsRemaining` (`(4 − period) × 900 + clock`, 0 in overtime), `sleeperTeam` aliases, `playerLock` | Drop the MFL half (`parseMflSchedule`, `mergeTeamSchedule`): MFL can't be read from a browser, and ESPN alone carries phase and clock. A bye is "team not on the week's scoreboard" (DC wanted both feeds to agree; with one feed, treat an empty or failed scoreboard as unknown, never as a bye). Keep its zod schema or replace with a few hand checks. Poll with the 60s refresh. | Browser | Must |
| 2 | **Win likelihood** on every scorebug and in the sheet: a thin second bar under the tug-of-war and "72%" beside the leader. | `services/api/src/matchup/report.ts`: `pace`, `remainingExpected`, `winProbability` (variance = Σ 3.5 × expected remaining points over both lineups; P = Φ(margin / √variance), Abramowitz-Stegun; 0, 1 or 0.5 once nothing is left). `services/api/src/intelligence/projected-points.ts`: `scoringCoefficients`, `scoreStatLine`. | `report.ts` reads DC's stored evidence and calls `weeklyScore` (`lineup/scoring.ts`), which blends Sleeper and ESPN projections. Here: one source, so a player's projection is `scoreStatLine(sleeper projection stats, league.scoring_settings)`; `weeklyScore` isn't ported. Inputs are built from `loadLeague`'s matchup pairs, the projections connector and #1's seconds remaining. Extract the four functions; `assembleMatchupReport` and the reader types stay behind. | Browser | Must |
| 3 | **Optimal lineup and bench regret** in the sheet for final weeks: a Current / Optimal toggle and "left 18.4 on the bench". | `services/api/src/lineup/optimize.ts`: `solveLineup` (no imports; min-cost flow). `services/api/src/lineup/source.ts`: `eligibleSlots`, `fantasyPositions`. | `solveLineup` copies as is. Slot eligibility takes `league.roster_positions`. `fantasyPositions` wants Sleeper's `fantasy_positions` list, which `loadPlayers` doesn't keep: store it too (additive; bump the cache key to `ndl-players-v3`). | Browser | Must |
| 4 | **Could've / Would've** on Standings: losses a team would have won with its best lineup, wins it could have lost to the opponent's best lineup, optimal all-play. | `services/api/src/intelligence/standings.ts`: `teamWeekBest`, `hindsightOf` | That file imports Drizzle and DC's history readers, so lift the two functions out, not the file. `teamWeekBest` calls DC's `optimalLineupPoints` (`scouting/lineup-rules.ts`); here it calls #3's `solveLineup`. Feed it the new `weeks` export. Self-check: each team's summed weekly best must equal Sleeper's `ppts` to the hundredth, or the module hides. | Browser | Nice |
| 5 | **Clinched / eliminated marks** in the standings table and playoff picture. | `lib/standings.ts`: `clinchStatus` (a team has clinched N places when fewer than N others can still reach its win share; eliminated when N others are already out of its reach) | It takes DC's `StandingsTeam` (`wins`, `ties`) and `{teams, completedWeeks, lastRegularWeek, byes, playoffTeams}`. Map from `standings.js`: `w`, `t`, `completed`, `lastRegular`, byes = 2, `league.settings.playoff_teams`. The file imports through DC's `@/` alias, so copy the function alone. It judges by record only, so it marks late and never wrongly. | Browser | Must |
| 6 | **Playoff, bye and title odds** per team: columns in Standings, a fact row on team pages, an odds-by-week line. | `services/api/src/intelligence/season-sim.ts`: `simulateSeason`, `seedFrom` (seeded; 5,000 runs). `services/api/src/intelligence/season-odds.ts`, pure half only: `expectedByWeek`, `scheduleFromMatchups`, `weeklySpread`, `seasonOddsFrom` (`strengthDoubt = 14` scaled by spread / 25.5, `fallbackSpread = 25`). `lib/season-odds.ts`, `lib/odds-history.ts`: labels and chart series. | The sim ranks each simulated season with DC's `history/tiebreak.ts`; here it must rank with this league's order (win %, head-to-head, points, all-play), so port `tiebreak.ts` with it and configure that order, or pass in `standings.js`'s sort (open question 8 covers the one difference). Expected points per team per remaining week = best lineup by projection (#3 on #2's projections). Spread comes from the last three seasons of weekly scores in `data/history.json`. Leave out `buildOddsModel`, the readers, the missed-games model and trade odds: they need DC's database. | Build script: `scripts/build-season.mjs` → `data/season.json`. Not in the browser, so every visitor sees the same number and each week's snapshot is kept for the odds-by-week line. | Nice |
| 7 | **Power rankings** with movement since last week. | `services/api/src/intelligence/power-score.ts`: `powerScores`, `powerResultsWeight` (`g/(g+4)`), `powerScore` (no imports) | Copies as is. Inputs: projected best-lineup points per game (as #6) and scored points per game. Last week's rank comes from the previous snapshot in `data/season.json` instead of DC's `powerRankSnapshots` table. | Build script, same file | Nice |
| 8 | **Record book additions**: longest win and losing streaks, most last-place finishes, highest title-game score, most titles and finals, points per game; low score ignoring empty lineups. | `services/api/src/history/league-records.ts`: `buildLeagueRecords`, `titleGameScores` | The file's reader half is Drizzle; take the pure builder's record logic and fold it into `history.js`'s existing `records` (additive keys). Input rows come from `games`, not DC's `TeamResult`. | Browser (`history.js`) | Must |
| 9 | **Season finishes** (champion, runner-up, semifinal, playoffs, missed) and a sturdier bracket read. | `services/api/src/history/playoffs.ts`: `parseMflPlayoffs` (skips bracket templates whose teams aren't four-digit franchise ids; drops third-place games), `parseSleeperPlayoffs` | Fold into `scripts/build-history.mjs` in place of its current bracket block, reading `.cache/mfl`; the Sleeper parser replaces the hand-rolled `winners_bracket` read in `history.js`. | Build script + browser | Must |
| 10 | **What a traded pick became** in the trade log ("2021 R1 (from Team Snake) → the player taken"). | `services/api/src/history/lineage-graph.ts` (`buildLineage`), `pick-identity.ts`: the walk and the pick-matching rule | DC's version leans on database pick ids and roster checkpoints. Here: match a traded pick (season, round, original franchise) to that season's MFL draft slot. Each slot's original owner has to be worked out from the trade chain; leave a pick unlabelled when that is ambiguous. One hop only (pick → player), not a full tree. | Build script (`build-history.mjs`) | Nice |

### 8.3 Considered and not ported yet

| Dynasty Command feature | What it needs that this site doesn't have | Independent way to get it | Verdict |
|---|---|---|---|
| **Trade grades**, games swung (`services/api/src/trade-grades/model.ts`, `production.ts`) | Dated player and pick market values at deal day, +1 year, +3 years and today (DC uses Stats Guy Fantasy since 2025-09 and DynastyProcess back to 2019), and per-player weekly points while owned. | A new connector script for a public dynasty value archive (DynastyProcess publishes its values openly; not checked here for coverage or terms) plus extending `pull-mfl.mjs` with weekly player scores. Both are sizeable. | Later, if the owner wants it (open question 12). The model code ports cleanly once the data exists. |
| **Full trade trees** (`history/trade-tree.ts`, `lineage-graph.ts`) | Every roster move (waivers, drops), not only trades and drafts. | Extend the MFL pull to all transaction types. | Later; #10 is the cheap first hop. |
| **Win Now / Future team strength**, dynasty rankings (`intelligence/team-strength.ts`, `rankings.ts`) | Market values. | Same value connector as trade grades. | Later, with trade grades. |
| **Injury return dates and impact** (`intelligence/injury-outlook.ts`, `injury-lineups.ts`, `integrations/espn-injuries.ts`) | ESPN's injury feed (`site.api.espn.com/…/nfl/injuries`); DC's comments call it undocumented and unlicensed for commercial use. Not CORS-checked here. | Fetch in the browser if it allows. | Later. The site keeps Sleeper's `injury_status` tag (Q, D, O, IR). |
| **Drafting and waiver scores** (`history/records-performance.ts`) | Per-player weekly starts while owned. | The same MFL pull extension as trade grades. | Later. |
| **Dynasty Command's tiebreak as the standings rule** (`history/tiebreak.ts`) | Nothing; it's a rule question. | — | Not swapped in. `standings.js` stays the rule set (open question 8). |

### 8.4 How ported code lives here

- Ported files go in `lib/ported/`, one per module, each with a header naming the source path and the Dynasty Command commit it was taken from, and a line on what was changed. They are this repo's code from then on; nothing links back.
- Port as TypeScript where the source is self-contained (`optimize.ts`, `power-score.ts`, `season-sim.ts`), since Vite compiles it and node 22.18 runs `.ts` imports directly, so `check.mjs` and the build scripts can use the same files. Where a function has to be lifted out of a file with database imports or `@/` aliases (`teamWeekBest`, `clinchStatus`, `buildLeagueRecords`), lift the function and its types only. Imports must be relative with explicit extensions.
- Bring each function's unit tests across and run them with vitest (`winProbability`, `solveLineup`, `simulateSeason`, `clinchStatus`, `regulationSecondsRemaining`).
- zod comes along only if `parseEspnScoreboard`'s schema is kept; otherwise it isn't a dependency.
- New script: `scripts/build-season.mjs` fetches Sleeper (league, matchups, rosters, projections for each remaining week), runs #6 and #7, and appends the week's snapshot to `data/season.json`. Public endpoints, no keys. It runs once a week after Monday night: by hand, or by a scheduled GitHub Action that commits the file. A commit to the published branch is a deploy, so a schedule needs the owner's go-ahead (open question 10).
- Every module in 8.2 has a "not available" form that removes it cleanly (no projections: no win-likelihood bar, no odds columns), never a placeholder number. `data/season.json` records the week it was built for; if it is more than one week behind the live standings, the odds and power modules hide and a note says "Odds last built for week N".
- `check.mjs` prints the new numbers too: clinch marks, each game's win likelihood, each team's hindsight record. `scripts/build-season.mjs` prints the odds table it writes.

### 8.5 Where they appear

- **Scorebug**: under the tug-of-war bar, "72% · 3 to play" for the leader and "2 to play" for the other side (#1, #2).
- **Matchup sheet**: each player row gains a state (kickoff time, "Q3 8:14" with a live dot, or nothing once final) and, until his game ends, his projection in `--ink-3` beside his points; a win-likelihood bar under the score; for final weeks, the Current / Optimal toggle and the bench-regret line (#1–#3).
- **Standings**: clinch marks beside the rank; three odds columns on desktop (Playoffs, Bye, Title). The compact phone table is at its width limit, so on phones odds live in the playoff picture module. Below the table, segments: Tiebreakers | Could've / Would've | Power rankings (#4–#7).
- **Team page**: odds as a three-cell fact row with the odds-by-week line beneath; power rank and movement in the This season table.
- **Record book**: more chips (#8). **Season page**: a finish column (#9). **Trade log**: pick outcomes (#10).

---

## 9. Build order

Each phase ends with `npm run build` producing a `dist/` that could ship.

**Phase 0: Scaffold (half a day).** Branch `redesign`. Confirm in a real browser that the ESPN scoreboard and Sleeper projections fetch from localhost (the header check in 8.1 says they should). Vite + Preact, tokens, fonts, base CSS, the shell (top bar, tab bar, router, not-found), store with polling. Redirect stubs. README updated with the commands and the `dist/` output. *Ships: an empty shell that loads live data and shows the updated stamp.*

**Phase 1: Parity, live screens (1–1.5 days).** Scores with scorebug and week bar, matchup sheet as a route, Standings (full + compact, sort, cut line, mismatch banner), Tiebreakers, Draft race. Ported: optimal lineup in the sheet (8.2 #3) and clinch marks (#5). *Ships: a full replacement for `index.html`.*

**Phase 2: Parity, history and rules (1 day).** History's five screens at today's content, Rules with the text diff passing. The history build takes the ported bracket parser and finishes (8.2 #9) and the extra records (#8). *Ships: a full replacement for the current site. This is the earliest point worth deploying.*

**Phase 3: Teams and rivals (1.5 days).** Additive exports, `derive.js` with vitest tests, Teams index, Team page, Rivals grid, Rivalry page. Every team name becomes a link. *Ships: team pages and rivalries.*

**Phase 4: Seasons, trophy room, playoff picture, recap (1 day).** Trophy plates, Season pages, playoff picture, week recap. *Ships: the trophy room and season pages.*

**Phase 5: Live intelligence (1.5–2 days).** Game state and win likelihood on the scorebug and sheet (8.2 #1, #2); `scripts/build-season.mjs` with odds and power rankings (#6, #7); Could've / Would've (#4). *Ships: live game state and win likelihood; odds once the script has run.* If the season's Sundays are running out, this phase can move ahead of phases 3 and 4.

**Phase 6: Polish and extras (1 day).** Score roll, FLIP, view transitions, reduced-motion pass, trade log with pick outcomes (8.2 #10), PP ladder, headshots, draft board, PWA, OG card. *Ships: the finished site.*

**Verification gate for every phase** (script it once in phase 0, run against `npm run preview`):

- Every route at 320, 393, 768 and 1280 wide: `document.documentElement.scrollWidth <= innerWidth`.
- At 393: every `a`, `button`, `select`, `[role=button]` at least 44×44 (or inside a 44px row that is itself the target).
- No console errors or failed requests on any route.
- Rendered standings rows and draft rows match `node check.mjs` line for line (rank, record, PF, PP, holder).
- Rendered all-time rows match `node scripts/check-history.mjs`.
- Screenshots at 393×852 and 1280×900 of every route plus: open matchup sheet, standings sorted by PF, an expanded trade row. Taken with reduced motion emulated so nothing is mid-animation.

---

## 10. Risks and open questions

### Risks

1. **Publishing changes shape.** GitHub Pages serves `main`'s root today. After this, the root `index.html` is a Vite entry that doesn't run unbuilt, so `redesign` can't be merged to `main` while Pages serves the root. The site must publish `dist/` (a Pages Actions workflow, or the new host's build command `npm run build` with output `dist`). Decide the host before merging.
2. **History is partial right now.** `data/history.json` has 2015–2018 while the MFL pull finishes, and 2018 shows no champion and no seeds. That is a timing artifact, not a parser bug: the file was built in the same minute 2018's bracket landed in `.cache`. The cached bracket is complete (final: franchise 0003 195.24, 0005 139.48). After the pull finishes, `node scripts/build-history.mjs` should give every season from 2015 to 2025 a champion and six seeds; check that before launch. The rebuild was not run for this plan.
3. **Past-season order below the playoff line** isn't in the data. The plan orders non-playoff teams by win % then PF and says so. If the league cares about exact 7–12 finishes, pull MFL's `leagueStandings` export per season instead.
4. **Live game state and projections rest on unofficial feeds.** Kickoff state comes from ESPN's scoreboard and projections from Sleeper's projections endpoint (8.1). Both are keyless and answered a cross-origin header check, but they are undocumented and could change or start blocking browsers without notice. Every module built on them has a hidden state; without them the site behaves as today ("live" inferred from points, an unplayed player and a zero look the same).
5. **Player images.** Both Sleeper CDN paths returned images in a spot check (one player, one team). Coverage for rookies and old players isn't known; the position-chip fallback handles gaps.
6. **Draft-order tie rule isn't implemented.** The bylaws break equal potential points by worse record, then a coin flip. `draftRace` sorts on PP alone. Equal PP to the hundredth is unlikely but it's a correctness gap; fixing it is a small change in `standings.js` outside this redesign's scope.
7. **Hash routes and link previews.** Every shared link previews as the same card. Per-team previews would need real paths and a prerender step.
8. **iOS specifics.** View Transitions need Safari 18; older iPhones get instant route changes. `100dvh` and safe-area insets need checking on a real phone, not only in Chromium.
9. **Fonts are a judgment call made without the owner.** Big Shoulders Display is loud by design. If it reads as too much on standings tables, the fallback is to keep it for scores and ranks and set column heads in Instrument Sans 600.
10. **Roster view shows every team's taxi and IR players** to the whole internet. It's public on Sleeper already, but worth a yes.

11. **Ported code is a copy.** A fix made in Dynasty Command won't reach this site unless someone ports it again. The file headers record where each piece came from.
12. **Win likelihood on one projection source.** Dynasty Command averages two; this site would use Sleeper's alone, so its percentages won't match Dynasty Command's for the same game.

### Questions for the owner

1. Where will it be hosted once the domain exists (GitHub Pages with an Actions build, Netlify, Cloudflare Pages)? This decides how `dist/` gets published.
2. Is "Night Game" (hard-edged board + engraved plates, Big Shoulders / Zilla Slab) the direction, or should it stay closer to today's look?
3. The brief expected Kproper69's team first in 2026; live data on 2026-11-29 has nciccone03 first at 9-2 and Kproper69 third at 8-3. Is anything in the standings rules off, or was that an older snapshot?
4. Should team pages show past team names ("as OBJYN", "Pink Tacos")? They're in the MFL data and they're funny; some managers may not want them.
5. Draft history: the 2015 startup draft isn't in `data/history.json` yet (the 2015–2018 build has 144 picks, which is 2016–2018). Is it expected from MFL, or should the note stop mentioning it?
6. Any league content to add that isn't in an API: a commissioner's note, payout tracker, punishment for last place, a photo of the real trophy?
7. Is `?league=<id>` for other Sleeper leagues still wanted? It works for live screens only; keeping it adds a "no history" state to five screens.
8. Tiebreak detail: `standings.js` applies head-to-head among tied teams using whatever games they have played; Dynasty Command's rule applies it only when every tied team has met the others, and restarts the order after each split. Which matches how the league rules it? The plan keeps `standings.js` as is, and the odds simulation follows whichever is chosen. **Answered in part (owner, 2026-12-02):** in a tie of three or more, each team's combined head-to-head record among all the tied teams ranks them once; teams still level go to total points, then all-play. Games against a team already ranked keep counting, so `standings.js` stays as is. Tied teams that haven't all met is still open.
9. Ported logic lives here as a copy with no link back. If Dynasty Command later fixes one of these modules, should this site be re-ported by hand when noticed, or on a schedule?
10. Odds and power rankings need a weekly script run. By hand on Tuesdays, or a scheduled GitHub Action that commits `data/season.json` (each commit to the published branch is a deploy)? Without either they go stale and hide themselves.
11. Projections: the plan uses Sleeper's public projections feed alone (free, no key, undocumented, RotoWire's numbers). The alternatives are adding ESPN's projections through a build script (free, undocumented, closer to Dynasty Command's blend, but only as fresh as the last script run), or cutting win likelihood, odds and power rankings. Which?
12. Trade grades and Win Now / Future are the most show-off-worthy things Dynasty Command has. Porting them needs this site to gain its own dated value source and weekly player scores from MFL (section 8.3): a public dynasty value archive such as DynastyProcess's would have to be checked for coverage and terms first. Worth a later phase?
13. Is it fine for a public page to call ESPN's scoreboard feed from visitors' browsers? It's the only source of game clocks the site can reach by itself.

## 11. Teams rebuild (T1–T3)

Planned 2026-11-29 after the owner said the Teams tab felt barren. Owner decisions:
- FAAB bids and waiver history show on team pages (Sleeper already shows them to members).
- Player ages show on rosters.
- The T3 player-id crosswalk may use DynastyProcess's public id file at build time.
- The Teams index stays in real standings order (the bylaws' tiebreaks), with sorting as an option.
- Franchise greats (T2) show both points while rostered (bench included) and points started.

**T1 (done): no new data.**
- Index: a card per franchise with record, PF rank, power, playoff odds, last five, this week's game, all-time record, playoff trips and picks held. Sort by Standings (default), Power, All-time, Titles or Picks (`?sort=`).
- Team page: all-time facts in the hero, a sticky section bar, and these modules:
  - *Season:* streak, luck, lineup efficiency, FAAB and a this-week card.
  - *Roster:* points, PPG and starts per player, plus each position group's started points and rank of 12.
  - *Draft capital:* every pick 2027–2029 from Sleeper's traded picks.
  - *Moves:* waivers, bids, adds and drops, with points since each add.
  - *Year by year:* a finish strip and each season's PF rank.
  - *Draft picks:* folded to 12 rows.
  - *Trades:* the five latest, two-sided.
  - *Rivals:* a table of all 11 opponents.
- Phone order: Season, Roster, Capital, Moves, History, Draft, Trades, Rivals, Records. Desktop: Season, Roster, History and Draft on the left; the rest on the right.
- Standings and Odds team names wrap instead of cutting off.
- `ensurePlayers` queues a request made while a load is running, instead of dropping it.

**T2 (done):**
- The build reads MFL's weekly lineups from the cache, with no new pulls. It bakes `rosterScores`: one row per player, season and franchise, with weeks rostered, weeks scoring, starts, points and started points, all regular season. It also bakes `bestStarts`: each franchise's ten best single-week starts. history.json grows to 415 KB, 97 KB gzipped. check-history verifies that every franchise-season's started points equal its PF (132 of 132) and that every season has bench rows.
- *Franchise greats:* the top 10 by points started (the default, so a bench QB doesn't top the list) or by all points while rostered (owner: both), the best single starts, and each season's top scorer.
- *Draft record* replaces the plain pick list. It shows each pick's started points for the drafting team from his draft year on, with all points as the second line. It also counts 100+ started picks and picks with 3+ seasons there, and names the best pick by started points. It orders newest or by started points.
- **Dropped: `drafts[].from` (pick origins from MFL draft comments).** Comments often use old team names that aren't in the league exports. The comment chain's order also isn't documented, and checked against tracing FP_ trades it didn't agree reliably. The agreement rate was never measured cleanly, because unmapped names were counted as misses. A "via" label could be wrong, so pick origins wait for a better source. This leaves the review's "what each traded pick became" item only partly buildable: DP_ picks traded with a slot resolve directly, FP_ future picks don't.
- 2026 stays out of greats and the draft record until T3, which matches Sleeper and MFL players.

**T3 (done):**
- `scripts/build-xwalk.mjs` writes `data/players-xwalk.json` (MFL id to Sleeper id, 19 KB). Sources in order:
  1. hand overrides (`data/xwalk-overrides.json`, empty so far)
  2. DynastyProcess's public `db_playerids.csv`, cached a week in `.cache/dp/` (owner approved): 1,281 links
  3. defenses by team code, with relocated teams mapped (STL to LAR, OAK to LV, SD to LAC): 32
  4. a unique name and position match (none needed)
- Coverage: 1,313 of 1,315 history players are linked. The two misses are a 2015 RB and a 2016 kicker, both long gone.
- All 20 linked pairs whose names differ are the same player under another name (Robby Anderson is Robbie Chosen).
- The 27 rostered Sleeper players with no link are all new to the league since MFL.
- The script exits non-zero when a current Sleeper player has a name and position twin in history with no link. check-history fails when more than 5 history players are unlinked.
- On team pages, `withLiveSeason` adds this Sleeper season's weeks to history for the franchise, keyed by MFL id where linked. Franchise greats, the season-top table, best starts and the draft record now run through the current week.
- *Draft record:* a "Still here" count (it replaces "3+ seasons"). Each pick is tagged On roster, Traded <year> (from the franchise's last trade that sent him, by MFL id or Sleeper id) or Gone (released).
- The build script now fails when two MFL ids share a Sleeper id (none do), and prints every link whose names differ.
- Not built from the plan: "how acquired" on roster rows (trade or waiver). Only the franchise's own draft slot is shown.
- *Roster:* rows show "drafted 2023 1.03" for this franchise's own picks.

**Teams index redesign (Fable, 2026-11-29).** The owner rejected the 3-across cards ("standings and rankings next to each other in block formats is idiotic") and then a 12-column stacked row ("looks bad"). Fable's design, built as mocked:
- One stacked ranked list. Each sort is a lens: the row keeps place, avatar and team, and the sort key is the gold lead value on the right. The supporting cells change per lens:
  - *Standings:* playoff odds bar and last-5 pips. Desktop adds PF, last 5 and this week's game. A playoff-line divider sits after 6th.
  - *Power:* rating, with record, playoff, bye and title odds.
  - *All-time:* win %, with a .500 tick, title shields, finals and playoff trips.
  - *Titles:* year plates (gold for titles won, outlined for lost finals), with a "No titles yet" divider.
  - *Picks:* total picks with firsts, and per-year ticks for 2027–2029. Sorted by total, then firsts.
- Underlined lens tabs sit on the gold rule. Labels appear once, in a header row.
- The desktop row starts at 1180px; below that the phone row stretches.
- A lens whose source is down shows an error in place of the list.
- Odds on Teams and team pages use the same exact clinch marks as Standings and Odds. The Standings lens's week column shows the opponent alone until kickoff, then the score. The team page's Owners module shows only for teams that have changed hands; with one owner the hero already names them.

## 12. Homepage redesign (Fable, 2026-11-29)

The owner called the Scores homepage boring. Fable's mock, approved with Week leaders kept, is built as one stacked column at every width:
1. **Week bar:** on the gold rule. Phones keep the arrows; desktop (from 1000px) shows a numeral rail.
2. **Pulse:**
   - Live: high score with a season-rank plate, tightest game by win chance (the closest game by points once every chance is decided), and starters left with how many are live. Starters left shows "—" when ESPN can't place them.
   - Final: high, low, closest and blowout, replacing the recap table.
   - Before kickoff: first kickoff, tightest game and projected high.
3. **Games:** six ruled rows.
   - Seeds, records and rolling scores.
   - Ten starter ticks: done, live or to play.
   - Projected finals, or the points gained since the last poll.
   - The bar fills by win chance, falling back to points share.
   - Desktop mirrors the two sides around the win chance.
4. **Week leaders:** the top five starters, with Sleeper projections. Past weeks load their own projections.
5. **Playoff race:**
   - A "95%+" strip, a row for each team in doubt, and an "Out" strip. Each strip names where it goes at every width (Standings, Draft race).
   - While live, each row shows its swing since the week began and a notch at the pre-week odds.
   - `store.baseOdds` is the simulation without live finals, run once per completed week and again when a roster changes.
   - When the live odds don't use projected finals (any game without a win chance), rows show records instead of a swing.
   - Once the week is final, rows show next week's opponent.

Cut from the homepage: the full standings, power rankings, the draft race (linked from the Out strip), the record book and the avatar-only playoff line. Styles are scoped under `.home`: matchup.css's global `.sc` and the old global `.wk` collided before.

Homepage review fixes and notes:
- **Season odds run in a Web Worker** (`src/oddsWorker.js`). One 5,000-season run blocked a phone for about 1.3s at 4× CPU throttling, and the homepage reruns it as live finals move. The longest main-thread task is now about 205ms. `oddsBusy` tells "still running" apart from "unavailable". The simulation waits for every rostered player: screens load this week's starters first, and a run on that partial list left everyone else out of the later weeks' lineups (Ronnie420's title odds read 8% in place of 19% on most first visits). A roster change (a trade, pickup, drop, or IR or taxi move) reruns both, with the last result left on screen until the new one is ready. The live and pre-week odds share one run when no game is live.
- Before kickoff without ESPN, projected totals fall back to the sum of Sleeper projections, so they don't read 0.0.
- Renamed the classes that other pages' globals leaked into: `.hp-seed`, `.hp-plate`, `.hp-race`, `.rsc`.
- **Playoff weeks (built):**
  - `playoffWeek(d, w)` picks the championship bracket's games out of the week's matchups (placement games left out), and finds round 1's byes.
  - The week title carries the round name.
  - Bye teams get their own row.
  - A championship week that's final shows champion, runner-up and margin.
  - The playoff race becomes a bracket strip, on playoff weeks and on the current week once the regular season is over (a past regular week ends with its games): seeds are the standings rank; sides not set yet read "Winner of the round before". The strip warns when Sleeper's bracket seats different teams from the bylaws.
  - A banner above the games flags when Sleeper's bracket breaks the bylaws: the wrong six teams, or semifinals not re-seeded (`semisAgree`: 1 plays the lowest seed left, 2 the highest).
  - The day after the title game, the homepage stays on the championship week.
  - Once the regular season is over, the odds worker isn't run.
  - `scripts/check-playoffs.mjs`, which the gate runs, fakes five scenarios from real league data at 320, 393 and 1280: quarterfinals live, quarterfinals before kickoff, semifinals live, the final, and the day after. It checks the round, games, byes, the pulse, the bracket, sideways scroll and tap targets.
  - Live playoff win chances need ESPN, so they're unseen until week 15.
- **Not built yet from Fable's spec:**
  - the offseason page: champion pulse and the last final week
  - the odds-loading layout: rows at final height (a loader shows instead)
- **Known gaps:**
  - Past weeks show today's seeds and records.

## 13. Owners, players, search and the History polish (2026-11-30)

- **Ownership** (`data/owners.json`, `owners.js`). History credits people, not franchises: plates, the title count, the record book, season pages and rivalries all name whoever ran the team that year.
  - Owner pages (`#/owner/:pid`) carry a career strip, four facts with league ranks, Versus (person against person), changes of hands, season by season, and their record-book entries.
  - A league rank shows only in the top half, and rates need 3 seasons.
  - Records count every game, the live season so far included. Titles, finals and playoff trips count finished seasons only.
- **History polish** (Fable review).
  - The section tabs are Trophy room · All-time · Records · Trades · Drafts. All-time is the owners lens list (Titles, Record, Playoffs, Tenure, Table); the franchise table is a switch inside Table.
  - The trophy room has a reigning-champion plate and whole-plate links with the final score and seeds.
  - The record book has a side menu on desktop, the #1 entry as a plate and the rest as rows.
  - Trades have an Owners/Franchises lens with by-year bars and asset chips.
  - Drafts have a year strip, a first-pick plate and round tabs on phones.
  - Season pages have a year strip, a champion plate with tiles, standings as rows, byes in the bracket and the marks as tiles.
- **Players.** Player pages (`#/player/<Sleeper id or team code>`, or `#/player/m<MFL id>`) are ported in shape from Dynasty Command but run on this site's own data only.
  - Each page has a roster plate, a career strip, four facts, a week-by-week strip for this season, points by owner as rows and one moves timeline. The timeline includes "changed teams" rows where MFL's waiver and free-agent moves weren't kept.
  - Regular seasons only; no best-weeks section (owner's call).
  - The Players tab is the third Teams sub-tab, with All-time, This season and Traded lenses, position chips and an Everyone/Rostered now filter.
- **Search** (`src/ui/search.jsx`): the top bar's magnifier, `/` or Ctrl/Cmd+K. It covers players, owners, teams by every name they've had, seasons, the bylaws, the Odds page and, while the regular season runs, the homepage's Playoff odds and (last two weeks) Playoff scenarios, which it scrolls to. All from data already in the browser.
- **Ticker:** built like ESPN's BottomLine (2018 on): a fixed week label, one matchup stacked on the left (an F when final; live win chances from 600px; projected totals, marked proj, until a matchup's first game kicks off), and on the right its leaders flipped in a page at a time, each team as two lines (the team over its players), not every starter scrolling. Each side shows two (`live.js sideLeaders`): best projections before kickoff; top scorers so far while live, then best projections still to play; top scorers once final. A starter whose game hasn't started shows his Sleeper projection, marked proj, never a 0. Phones flip one player at a time (3.2s), 600px a team, 900px both teams (6s); then the next matchup. A mouse or keyboard focus holds it. No game counter.
- **Trade deadline:** a countdown at the top of the homepage to week 13's first kickoff, read from ESPN, on the current week only. It hides after kickoff. The bylaws don't state the deadline yet.

## 14. Homepage additions and the trade log (2026-12-01)

- **Hierarchy (phone first).** Week bar, then **Highlights** (high and low score, closest game and biggest blowout as a ledger: label, team or "A over B", number), then **Matchups** (each game its own card below 1000px, so a game's two teams read as one unit), then Week leaders.
- **Duds.** The five starters furthest under their projection, under Leaders: the lead number is what he scored, his projection under it. While a week is live, only players whose games are over count.
- **Player names link** to player pages in Leaders, Duds and the matchup sheet's lineups (not inside rows that are already links: game cards and Bench regret).
- **Bench regret.** Finished weeks only, and only the teams whose best lineup (league slots, from that week's starters and bench) would have won a game they lost. Each lists every lineup change the best lineup makes, as "Started C. Bell 0.00 over T. Dell 20.50", with the points left and the margin lost by. A bench player is paired only with a starter whose own slot he could have taken (a matching, not a guess); a change that needs others moved between slots is marked SHUFFLE. The matchup sheet marks the same losses "Cost the game".
- **Playoff odds** (`src/ui/scenarios.jsx`, `scenarios.js seedRow`), under the playoff race: a team-by-seed grid, each contender once in standings order, with its chance of seeds 1-6 and of missing from the 5,000-season simulation (its likeliest finish in bold, "<1%"/">99%" never 0/100, "IN" in a locked seed) and a CLINCHED badge from the exact math. Each row leads with the team's current place (the race's grey numeral) and the race's gold playoff line sits between 6 and 7. The column header sticks under the top bar. It shows all season: until the last two regular weeks (when the exact math switches on) the CLINCHED badges and the teams left off come from the record-only rule (clinch.js), and a 0 share reads "<1%", since nothing is known to be impossible yet. Chosen over a per-team "most likely seed" (two teams both "6 SEED", no 5) and a per-seed board (one team leading two seeds); the grid shows both at once. A link under it goes to the Odds page (power and title odds).
- **Playoff scenarios** (`scenarios.js`, `src/ui/scenarios.jsx`), its own module under Playoff odds: for each team with something on the line this week, the shortest lists of this week's results that lock the 1 or 2 seed, clinch a bye, clinch a playoff spot, or eliminate it, strongest outcome first; a path shows once, under the strongest thing it clinches (the ACLiens' "Win vs Nube Jack City + Pissflappers win vs Ronnie420" reads under "Can clinch 1 seed with", not as a bye). Seeds 3-6 are left to the odds grid. Teams list in standings order, each header leading with its current place, so the race, the odds grid and the scenarios read in one order. Each path is one option: a rule down its left side, "+" joining the results inside it, and an OR divider (OR, then a hairline) between options ("Win vs Ronnie420 / OR / CJ's Team win vs Phantom Lurkin' Turdz + Team Mikey D win vs Team Snake"), so a "+" never reads as applying across an OR. The owner's report: with OR and + in one column, Pissflappers read as needing Mikey D's win either way. When one option is the team's own result alone, every option without the team's game starts with the other result, written out, so each option is a complete scenario ("Loss vs CJ's Team / OR / Win vs CJ's Team + Willis Warriors win + Philadelphia Pissflappers win"; owner: the bare version read as if a Willis win and a Pissflappers loss saved the Turdz even after a loss; Fable's call). Ronnie420's two loss options stay separate rather than merging into one with an OR inside it. An option with no W/L line holds win or lose. Tried and cut: labelled alternatives ("Or, win or lose:") and splitting each outcome into win and loss rows. Exact, not simulated: every win/loss result of the games left; a spot that could come down to points is never called clinched or lost. Every path shows; in the last regular week another team's result reads just "Team Snake win". Every result is a "+" column, a W/L tile for the team's own game or the winner's avatar, then the text; gold for clinch labels, red for eliminated; two columns from 900px. The race, Odds, Standings and Teams use the same exact clinch marks (`exactMarks`), and Standings loads the schedule itself so its marks don't depend on visiting the homepage first.
- **Revenge games** (`derive.js revengeGames`, `src/ui/revenge.jsx`): a starter facing a team that traded him away within the last year, when that trade was his last move. No drops, no defenses. A line on the game card ("REVENGE D. Henry vs Philadelphia Pissflappers", his points once his game starts) and a list in the matchup sheet, before and during a week only: never on a final week.
- **Trade log: trace only.** Each team that got pieces is a heading with its pieces under it, one line each. A pick reads as the pick and the player taken with it ("2021 1.07 → Javonte Williams RB"); a pick the team traded on before the draft gets its own line with a PICK TRADED badge, then "Frank Booth drafted Javonte Williams RB" (team name that season). No points, totals or winners: with picks and players moving this often, points can't fairly judge a trade (owner's decision, with Fable). Player pages use the same rows.
- Tried and cut: trade winners and a Most lopsided list (points following the pieces credited flips with careers someone else used and ranked old pick hauls first), and an "On this day" strip (neither row was really an anniversary, and it pushed the scores down).
