// Rules (DESIGN.md 5.11): the bylaws word for word. The markup is the old bylaws.html moved across unchanged
// (bylaws-content.html); this page adds the section chips and a copy-link button per section around it.
import { useEffect, useRef, useState } from "preact/hooks";
import { Link2 } from "lucide-preact";
import { render } from "preact";
import content from "./bylaws-content.html?raw";
import { navigate } from "../hash.js";
import { Shield } from "../ui/bits.jsx";
import "./rules.css";

function CopyLink({ id }) {
  const [done, setDone] = useState(false);
  return <button type="button" class="copy-link pressable" aria-label={done ? "Link copied" : "Copy a link to this section"} onClick={async () => {
    const url = `${location.href.split("#")[0]}#/rules/${id}`;
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1800); } catch { navigate(`/rules/${id}`, { replace: true }); }
  }}><Link2 size={18} strokeWidth={1.75} aria-hidden="true" />{done ? <span class="copied">Copied</span> : null}</button>;
}

export function RulesPage({ params }) {
  const ref = useRef(null);
  const [sections, setSections] = useState([]);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const root = ref.current;
    const found = [...root.querySelectorAll("section[id]")];
    setSections(found.map((s) => ({ id: s.id, label: s.querySelector("h2")?.textContent ?? s.id })));
    for (const s of found) {
      const head = s.querySelector(".head");
      if (!head || head.querySelector(".copy-slot")) continue;
      const slot = document.createElement("span");
      slot.className = "copy-slot";
      head.appendChild(slot);
      render(<CopyLink id={s.id} />, slot);
    }
    const sign = root.querySelector(".signoff");
    if (sign && !sign.previousElementSibling?.classList.contains("signoff-shield")) {
      const mark = document.createElement("div");
      mark.className = "signoff-shield";
      sign.before(mark);
      render(<Shield filled size={22} />, mark);
    }
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
    }, { rootMargin: "-30% 0px -65% 0px" });
    found.forEach((s) => seen.observe(s));
    return () => seen.disconnect();
  }, []);

  // #/rules/trades scrolls to that section, on arrival and whenever the section in the URL changes.
  useEffect(() => {
    if (!params?.section) return;
    const el = document.getElementById(params.section);
    if (el) el.scrollIntoView({ block: "start" });
  }, [params?.section, sections.length]);

  useEffect(() => {
    const chip = document.querySelector(`.rules-toc a[data-id="${active}"]`);
    const bar = chip?.parentElement;
    if (chip && bar && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  return <div class="rules">
    <nav class="rules-toc" aria-label="Sections">
      {sections.map((s) => <a key={s.id} data-id={s.id} href={`#/rules/${s.id}`} class={`pressable${active === s.id ? " on" : ""}`}
        aria-current={active === s.id ? "true" : undefined}>{s.label}</a>)}
    </nav>
    <article class="bylaws" ref={ref} dangerouslySetInnerHTML={{ __html: content }} />
  </div>;
}
