// Site search: one box over players, owners, teams (every name a franchise has played under), seasons, the odds and
// playoff scenarios, and the bylaws. Opens from the top bar's search button, "/" or Ctrl/Cmd+K. Everything it searches is already in the browser:
// league history, the ownership file, the bylaws text and Sleeper's player list for this season's rosters.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { Search, X } from "lucide-preact";
import { history, ensureHistory, league, players, ensurePlayers } from "../store.js";
import { navigate } from "../hash.js";
import { OWNERS, people } from "./owners.jsx";
import { yearsLabel, ownersIn } from "../../owners.js";
import XWALK from "../../data/players-xwalk.json";
import bylaws from "../pages/bylaws-content.html?raw";
import "./search.css";

const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’'`.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** How well `text` matches the query: exact, starts with, a word starts with each query word, or contains. 0 = no match. */
function score(text, q, words) {
  const n = norm(text);
  if (!n || !q) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  const tokens = n.split(" ");
  if (words.every((w) => tokens.some((t) => t.startsWith(w)))) return 60;
  if (n.includes(q)) return 40;
  return 0;
}

/** The bylaws' sections: id, heading and plain text, from the same markup the Rules page renders. */
function ruleSections() {
  const doc = new DOMParser().parseFromString(bylaws, "text/html");
  return [...doc.querySelectorAll("section[id]")].map((s) => ({ id: s.id, title: s.querySelector("h2")?.textContent?.trim() ?? s.id,
    // Tags become spaces, so a table's cells or a list's items don't run together in a snippet.
    text: new DOMParser().parseFromString(s.innerHTML.replace(/<[^>]+>/g, " "), "text/html").body.textContent.replace(/\s+/g, " ").trim() }));
}

/** Everything searchable, built once per loaded history and player list. */
function buildIndex(H, P, d) {
  const items = [];
  const nameThen = (s, fid) => s.franchises?.[fid]?.trim();
  // Owners.
  if (H) for (const p of people(H)) items.push({ kind: "Owners", label: p.name, sub: [yearsLabel(p.first, p.last), [...new Set(p.stints.map((s) => s.name))].join(", ")].join(" · "),
    href: `/owner/${p.id}`, keys: [p.name] });
  // Teams: today's name, and every earlier name with its years and owner then.
  if (H) for (const fid of Object.keys(H.managers)) {
    const now = H.managers[fid].name;
    items.push({ kind: "Teams", label: now, sub: `Today · ${ownersIn(OWNERS, fid, Math.max(...H.seasons.map((s) => s.year))).map((p) => OWNERS.people[p]).join(" & ")}`, href: `/team/${fid}`, keys: [now] });
    const spans = {};
    for (const s of [...H.seasons].sort((a, b) => a.year - b.year)) {
      const n = nameThen(s, fid);
      if (!n || norm(n) === norm(now)) continue;
      (spans[norm(n)] ??= { name: n, years: [] }).years.push(s.year);
    }
    for (const { name, years } of Object.values(spans)) {
      const who = [...new Set(years.flatMap((y) => ownersIn(OWNERS, fid, y)))].map((p) => OWNERS.people[p]).join(", ");
      items.push({ kind: "Teams", label: name, sub: `${yearsLabel(years[0], years.at(-1))} · now ${now} · ${who}`, href: `/team/${fid}`, keys: [name] });
    }
  }
  // Seasons.
  if (H) for (const s of H.seasons) {
    const champ = s.champion ? ownersIn(OWNERS, s.champion, s.year).map((p) => OWNERS.people[p]).join(" & ") : null;
    items.push({ kind: "Seasons", label: `${s.year} season`, sub: champ ? `Champion ${champ}` : "In progress", href: `/season/${s.year}`, keys: [String(s.year), `${s.year} season`] });
  }
  // The odds, and the homepage's odds grid and scenarios while they show (`at`: the module to scroll to).
  items.push({ kind: "Pages", label: "Odds", sub: "Power rankings, playoff, bye and title odds", href: "/standings/odds", keys: ["Odds", "Power rankings", "Title odds"] });
  if (d && d.completed < d.lastRegular) {
    items.push({ kind: "Pages", label: "Playoff odds", sub: "Each team's chance of each seed, on Scores", href: "/", at: "playoff-odds", keys: ["Playoff odds", "Seed odds"] });
    // Exact scenarios run in the last two weeks (scenarios.js).
    if (d.lastRegular - d.completed <= 2) items.push({ kind: "Pages", label: "Playoff scenarios", sub: "Who can clinch or be eliminated this week, on Scores", href: "/", at: "scenarios", keys: ["Playoff scenarios", "Scenarios", "Clinching scenarios"] });
  }
  // Players: everyone in league history (by MFL id, linked to Sleeper where known) and everyone on a roster today.
  const seen = new Set();
  if (H) for (const [mfl, p] of Object.entries(H.players)) {
    if (mfl === "0000" || !p?.name) continue;
    const sid = XWALK[mfl];
    if (sid) seen.add(sid);
    const now = sid ? P?.[sid] : null;
    items.push({ kind: "Players", label: p.name, sub: [now?.pos || (p.pos === "PK" ? "K" : p.pos), now?.team || null].filter(Boolean).join(" · "),
      href: sid ? `/player/${sid}` : `/player/m${mfl}`, keys: [p.name], player: true });
  }
  if (d && P) for (const sid of d.playerIds) {
    if (seen.has(sid) || !P[sid]?.name || P[sid].name === sid) continue;
    seen.add(sid);
    items.push({ kind: "Players", label: P[sid].name, sub: [P[sid].pos, P[sid].team].filter(Boolean).join(" · "), href: `/player/${sid}`, keys: [P[sid].name], player: true });
  }
  return items;
}

const GROUPS = [["Owners", 5], ["Teams", 5], ["Players", 6], ["Seasons", 3], ["Pages", 3], ["Rules", 4]];

/** Scroll to a module on the page just opened, once it's there (the odds take a moment); a scroll or tap of the reader's stops it. */
function scrollWhenReady(id) {
  const until = Date.now() + 10_000, hash = location.hash;
  let stopped = false;
  const stop = () => { stopped = true; };
  const look = () => {
    if (stopped || location.hash !== hash || Date.now() > until) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ block: "start" }); else setTimeout(look, 150);
  };
  // Listening starts a beat later, so the Enter that opened the result doesn't count.
  setTimeout(() => { for (const e of ["wheel", "touchstart", "keydown"]) addEventListener(e, stop, { once: true, passive: true }); look(); }, 150);
}

/** Results for a query, grouped and ranked; rule sections match their heading or, with a snippet, their text. */
function find(index, rules, raw) {
  const q = norm(raw), words = q.split(" ").filter(Boolean);
  if (!q) return [];
  const scored = index.map((it) => ({ ...it, s: Math.max(...it.keys.map((k) => score(k, q, words))) })).filter((it) => it.s > 0);
  for (const r of rules) {
    const t = score(r.title, q, words);
    let snippet = null, s = t;
    if (!t && q.length >= 3) {
      const at = norm(r.text).indexOf(q);
      if (at >= 0) {
        s = 30;
        const plain = r.text, i = plain.toLowerCase().indexOf(raw.trim().toLowerCase());
        const mid = i >= 0 ? i : Math.min(at, plain.length);
        snippet = `${mid > 40 ? "…" : ""}${plain.slice(Math.max(0, mid - 40), mid + 80).trim()}…`;
      }
    }
    if (s) scored.push({ kind: "Rules", label: r.title, sub: snippet ?? "Bylaws", href: `/rules/${r.id}`, s });
  }
  // Groups by their best match; on a tie, owners and teams come before players.
  return GROUPS.map(([g, n], i) => [g, scored.filter((x) => x.kind === g).sort((a, b) => b.s - a.s || a.label.localeCompare(b.label)).slice(0, n), i])
    .filter(([, l]) => l.length).sort((a, b) => b[1][0].s - a[1][0].s || a[2] - b[2]).map(([g, l]) => [g, l]);
}

function SearchDialog({ onClose }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef(null);
  useEffect(() => { ensureHistory(); const d = league.value; if (d?.playerIds?.length) ensurePlayers(d.playerIds); input.current?.focus(); }, []);
  const H = history.value, P = players.value, d = league.value;
  const index = useMemo(() => buildIndex(H, P, d), [H, P, d]);
  const rules = useMemo(() => ruleSections(), []);
  const groups = useMemo(() => find(index, rules, q), [index, rules, q]);
  const flat = groups.flatMap(([, l]) => l);
  useEffect(() => setAt(0), [q]);
  const go = (it) => { if (!it) return; onClose(); navigate(it.href); if (it.at) scrollWhenReady(it.at); };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(flat.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(flat[at]); }
  };
  useEffect(() => { document.getElementById(`sr-${at}`)?.scrollIntoView({ block: "nearest" }); }, [at]);
  let n = -1;
  return <div class="sr-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="sr-dialog" role="dialog" aria-modal="true" aria-label="Search NDL Central">
      <div class="sr-bar">
        <Search size={20} strokeWidth={2} aria-hidden="true" />
        <input ref={input} type="search" class="sr-input" placeholder="Players, owners, teams, seasons, rules" value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={onKey}
          role="combobox" aria-expanded={flat.length > 0} aria-controls="sr-list" aria-activedescendant={flat.length ? `sr-${at}` : undefined} autocomplete="off" spellcheck={false} />
        <button type="button" class="sr-close pressable" onClick={onClose} aria-label="Close search"><X size={20} strokeWidth={2} /></button>
      </div>
      <div class="sr-body" id="sr-list" role="listbox">
        {!q.trim() ? <p class="sr-hint">Try a player (“Kamara”), an owner, an old team name (“Mr. 305”), a year, or a rule (“waivers”).</p>
          : !H ? <p class="sr-hint">Loading league history…</p>
          : !flat.length ? <p class="sr-hint">Nothing matches “{q.trim()}”.</p>
          : groups.map(([g, list]) => <section key={g} class="sr-group" aria-label={g}><h3 class="label">{g}</h3>
            {list.map((it) => { n++; const i = n; return <a key={`${g}-${it.href}-${it.label}`} id={`sr-${i}`} href={`#${it.href}`} role="option" aria-selected={i === at}
              class={`sr-item${i === at ? " on" : ""}`} onMouseMove={() => setAt(i)} onClick={(e) => { e.preventDefault(); go(it); }}>
              <span class="sr-label">{it.label}</span>{it.sub ? <span class="sr-sub">{it.sub}</span> : null}</a>; })}
          </section>)}
      </div>
    </div>
  </div>;
}

/** The top bar's search button; also opens on "/" or Ctrl/Cmd+K anywhere outside a text field. */
export function SearchButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "") || document.activeElement?.isContentEditable;
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); setOpen(true); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle("sr-open", open); }, [open]);
  return <>
    <button type="button" class="sr-open-btn pressable" onClick={() => setOpen(true)} aria-label="Search" aria-haspopup="dialog"><Search size={20} strokeWidth={2} aria-hidden="true" /></button>
    {/* Rendered into <body>: the top bar's backdrop blur would otherwise confine a fixed overlay to the bar. */}
    {open ? createPortal(<SearchDialog onClose={() => setOpen(false)} />, document.body) : null}
  </>;
}
