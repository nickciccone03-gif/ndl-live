// Hash routing with the query inside the hash: #/standings?sort=pf&dir=desc. wouter's own hash hook writes queries to
// the page's real query string, which holds ?league=, and matches routes against the whole hash.
import { useEffect, useState } from "preact/hooks";

const parts = () => {
  const h = location.hash.replace(/^#?\/?/, "");
  const i = h.indexOf("?");
  return i < 0 ? ["/" + h, ""] : ["/" + h.slice(0, i), h.slice(i + 1)];
};

const listeners = new Set();
addEventListener("hashchange", () => listeners.forEach((fn) => fn()));
function useHash(read) {
  const [value, set] = useState(read);
  useEffect(() => {
    const fn = () => set(read());
    listeners.add(fn);
    fn();
    return () => listeners.delete(fn);
  }, []);
  return value;
}

// Pages pushed inside the app this session, so a sheet opened from a link can close with Back instead of leaving.
let pushed = 0;
export const canGoBack = () => pushed > 0;
addEventListener("popstate", () => { pushed = Math.max(0, pushed - 1); });

export function navigate(to, { replace = false } = {}) {
  const href = "#" + (to.startsWith("/") ? to : "/" + to);
  if (href === location.hash) return;
  if (!replace) pushed++;
  history[replace ? "replaceState" : "pushState"](null, "", href);
  // A new page cross-fades where the browser supports view transitions; replacing the query (a sort) doesn't.
  // Preact renders in a microtask, so a zero timer resolves after the new page is in the DOM. Not requestAnimationFrame:
  // rendering is paused while a transition waits on its update, so a frame callback would never come (4s freeze).
  const change = () => new Promise((done) => { dispatchEvent(new HashChangeEvent("hashchange")); setTimeout(done, 0); });
  if (!replace && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(change);
  else change();
}

export const useHashPath = () => [useHash(() => parts()[0]), navigate];
useHashPath.hrefs = (href) => "#" + href;
export const useHashSearch = () => useHash(() => parts()[1]);

/** Query params of the current hash, and a setter that replaces them (no history entry). */
export function useHashParams() {
  const search = useHashSearch();
  const params = new URLSearchParams(search);
  const set = (next) => {
    const q = new URLSearchParams(next);
    for (const [k, v] of [...q]) if (v === "" || v == null) q.delete(k);
    const s = q.toString();
    navigate(parts()[0] + (s ? `?${s}` : ""), { replace: true });
  };
  return [params, set];
}
useHashPath.searchHook = () => useHashSearch();
