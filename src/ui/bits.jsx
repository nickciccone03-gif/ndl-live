// Small shared pieces: avatar, shield, tug-of-war bar, status tag, segments, team links.
import { Link, useLocation } from "wouter-preact";
import managers from "../../data/managers.json";
import { LEAGUE, NDL_LEAGUE } from "../store.js";
import "./bits.css";

// MFL franchise id for each Sleeper roster, so any team name can link to its team page.
const FRANCHISE_OF = Object.fromEntries(Object.entries(managers).map(([fid, m]) => [m.sleeperRoster, fid]));
export const franchiseOf = (rosterId) => LEAGUE === NDL_LEAGUE ? FRANCHISE_OF[rosterId] ?? null : null;
/** The Sleeper roster a franchise plays as today (null outside The NDL). */
export const rosterOf = (fid) => LEAGUE === NDL_LEAGUE ? managers[fid]?.sleeperRoster ?? null : null;
export const FRANCHISES = Object.keys(managers);

export function TeamLink({ team, children, class: cls = "" }) {
  const fid = franchiseOf(team?.id);
  const body = children ?? team?.name;
  return fid ? <Link href={`/team/${fid}`} class={`team-link ${cls}`}>{body}</Link> : <span class={cls}>{body}</span>;
}

const initials = (name = "") => name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export function Avatar({ team, size = 28 }) {
  return <span class="avatar" style={{ width: `${size}px`, height: `${size}px` }}>
    {team?.avatar ? <img src={team.avatar} alt="" width={size} height={size} loading="lazy" onError={(e) => { e.currentTarget.remove(); }} /> : null}
    <span class="avatar-fallback" style={{ fontSize: `${Math.round(size * 0.38)}px` }} aria-hidden="true">{initials(team?.name)}</span>
  </span>;
}

/** The logo's shield outline: filled for a bye or a title, outlined for a playoff seed. */
export function Shield({ filled = false, size = 14, label }) {
  return <svg class={`shield${filled ? " filled" : ""}`} width={size} height={Math.round(size * 1.18)} viewBox="0 0 20 24" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
    <path d="M10 1 L19 4 V11 C19 17 15 21 10 23 C5 21 1 17 1 11 V4 Z" />
  </svg>;
}

/** Who's ahead and by how much: the top side's share of the points fills from the left, with a tick at 50%. */
export function TugBar({ a, b }) {
  const total = (a ?? 0) + (b ?? 0);
  const share = total > 0 ? (a / total) * 100 : 50;
  return <div class={`tug${total > 0 ? "" : " empty"}`} aria-hidden="true">
    {total > 0 ? <><i class="tug-a" style={{ width: `${share}%` }} /><i class="tug-b" /></> : null}
    <b class="tug-mid" />
  </div>;
}

export function StatusTag({ status }) {
  const label = { live: "Live", final: "Final", soon: "Soon" }[status];
  return <span class={`status-tag ${status}`}>{status === "live" ? <span class="live-dot" aria-hidden="true" /> : null}{label}</span>;
}

/** A two-or-more segment control made of links, so each segment is its own route. */
export function Segments({ items, label }) {
  const [path] = useLocation();
  return <nav class="segments" aria-label={label}>
    {items.map((it) => <Link key={it.href} href={it.href} class="segment pressable" aria-current={path === it.href ? "page" : undefined}>{it.label}</Link>)}
  </nav>;
}

export const rec = (w, l, t) => `${w}-${l}${t ? `-${t}` : ""}`;
export const pct = (n) => n == null ? "—" : n.toFixed(3).replace(/^0/, "");
export const fx = (n, d = 2) => n == null ? "—" : n.toFixed(d);
export const ordinal = (n) => { const v = n % 100, s = ["th", "st", "nd", "rd"]; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
