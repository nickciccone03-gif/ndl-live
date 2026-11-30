import { Link, useLocation } from "wouter-preact";
import { SECTIONS, sectionOf } from "../routes.js";
import { lastOk, stale, leagueError, league } from "../store.js";
import { Ticker } from "./ticker.jsx";
import { SearchButton } from "./search.jsx";
import "./shell.css";

function Stamp() {
  const at = lastOk.value;
  if (!at) return <span class="stamp">{leagueError.value ? "Can't reach Sleeper" : "Loading…"}</span>;
  const time = new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return <span class={`stamp${stale.value ? " stale" : ""}`} aria-live="polite">{stale.value ? `Last updated ${time}` : `Updated ${time}`}</span>;
}

/** The live dot shows while this week has points on the board and isn't final. */
function isLive() {
  const d = league.value;
  return !!d && d.inProgress && d.matchups.some((g) => g.some((s) => s.points > 0));
}

function goTop(e, active) {
  if (!active) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function Shell({ children }) {
  const [path] = useLocation();
  const current = sectionOf(path);
  const live = isLive();
  const ticker = !!league.value?.matchups.some((g) => g.length === 2);
  return <div class={`shell${ticker ? " has-ticker" : ""}`}>
    <header class="topbar">
      <div class="topbar-in">
        <Link href="/" class="brand" aria-label="NDL Central, scores">
          <img src="./logo.webp" alt="" width="40" height="40" />
          <span class="brand-name">NDL Central</span>
        </Link>
        <nav class="topnav" aria-label="Sections">
          {SECTIONS.map((s) => {
            const active = current?.key === s.key;
            return <Link key={s.key} href={s.href} aria-current={active ? "page" : undefined} onClick={(e) => goTop(e, active && path === s.href)}>
              {s.label}{s.key === "scores" && live ? <span class="live-dot" aria-label="games live" /> : null}
            </Link>;
          })}
        </nav>
        <Stamp />
        <SearchButton />
      </div>
    </header>
    <main class="page" id="main">{children}</main>
    <Ticker />
    <nav class="tabbar" aria-label="Sections">
      {SECTIONS.map((s) => {
        const active = current?.key === s.key, Icon = s.icon;
        return <Link key={s.key} href={s.href} class="tab pressable" aria-current={active ? "page" : undefined} onClick={(e) => goTop(e, active && path === s.href)}>
          <span class="tab-icon"><Icon size={24} strokeWidth={1.75} aria-hidden="true" />{s.key === "scores" && live ? <span class="live-dot" aria-label="games live" /> : null}</span>
          <span class="tab-label">{s.label}</span>
        </Link>;
      })}
    </nav>
  </div>;
}
