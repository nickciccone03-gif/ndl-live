// The site's motion (DESIGN.md 2.6): a score that rolls digit by digit when a poll changes it, and rows that slide to
// their new places when a table re-sorts (FLIP). Both stand still under prefers-reduced-motion; the score keeps a
// fading underline, which is opacity only.
import { useLayoutEffect, useRef } from "preact/hooks";
import "./motion.css";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A number that rolls when it changes. Each character is keyed by its place and value, so only the digits that
 * changed remount and play the roll; the wrapper gets a gold underline that fades over two seconds.
 */
export function Roll({ value, digits = 2, class: cls = "" }) {
  const text = value == null ? "—" : value.toFixed(digits);
  const prev = useRef(text), stamps = useRef([]), lines = useRef(0);
  if (prev.current !== text && prev.current !== "—") {
    // Count from the right so 9.90 → 10.10 lines up the decimals; each position that changed gets a new key.
    const a = [...prev.current].reverse(), b = [...text].reverse();
    b.forEach((ch, i) => { if (a[i] !== ch) stamps.current[i] = (stamps.current[i] ?? 0) + 1; });
    lines.current += 1;
  }
  prev.current = text;
  const chars = [...text], n = chars.length;
  // Keys only change for a digit that changed, so the rest stay put and a later re-render never restarts a roll.
  return <span class={`roll ${cls}`}>
    {chars.map((ch, i) => { const k = stamps.current[n - 1 - i] ?? 0; return <span key={`${n - 1 - i}:${k}`} class={`rd${k ? " in" : ""}`}>{ch}</span>; })}
    {lines.current ? <i key={lines.current} class="roll-line" aria-hidden="true" /> : null}
  </span>;
}

/**
 * Slides children to their new places after a re-order. Put `data-flip` with a stable key on each moving element;
 * call with a value that changes when the order does.
 */
export function useFlip(ref, orderKey) {
  const last = useRef(new Map()), lastKey = useRef(orderKey);
  // Positions are recorded after every render (a poll can reorder rows too), but rows only slide on a re-sort.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const now = new Map([...root.querySelectorAll("[data-flip]")].map((el) => [el.dataset.flip, el]));
    const resorted = lastKey.current !== orderKey;
    lastKey.current = orderKey;
    if (resorted && !reduced()) for (const [key, el] of now) {
      const before = last.current.get(key);
      if (before === undefined) continue;
      const dy = before - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    last.current = new Map([...now].map(([key, el]) => [key, el.getBoundingClientRect().top]));
  });
}
