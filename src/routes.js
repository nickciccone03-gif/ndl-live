// The five sections and the routes each owns (DESIGN.md 4.1–4.2). The tab bar and the top bar both read this.
import { Radio, ListOrdered, Users, Trophy, ScrollText } from "lucide-preact";

export const SECTIONS = [
  { key: "scores", label: "Scores", href: "/", icon: Radio, owns: (p) => p === "/" || p.startsWith("/week") },
  { key: "standings", label: "Standings", href: "/standings", icon: ListOrdered, owns: (p) => p.startsWith("/standings") || p.startsWith("/draft") },
  { key: "teams", label: "Teams", href: "/teams", icon: Users, owns: (p) => p.startsWith("/team") || p.startsWith("/rivals") || p.startsWith("/player") },
  { key: "history", label: "History", href: "/history", icon: Trophy, owns: (p) => p.startsWith("/history") || p.startsWith("/season") || p.startsWith("/owner") },
  { key: "rules", label: "Rules", href: "/rules", icon: ScrollText, owns: (p) => p.startsWith("/rules") },
];

export const sectionOf = (path) => SECTIONS.find((s) => s.owns(path)) ?? null;
