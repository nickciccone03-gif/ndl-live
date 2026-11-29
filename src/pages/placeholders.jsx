// Phase 0 screens: each route exists and reads its data, so the shell, router and loaders can be checked before the
// real screens land (DESIGN.md section 9).
import { useEffect } from "preact/hooks";
import { Link } from "wouter-preact";
import { league, leagueError, history, historyError, ensureHistory, LEAGUE, NDL_LEAGUE } from "../store.js";
import { Loading, Empty, Failed, Module } from "../ui/states.jsx";

function LiveSummary() {
  const d = league.value;
  if (leagueError.value && !d) return <Failed title="Can't reach Sleeper">Retrying every minute.</Failed>;
  if (!d) return <Loading label="Loading the league" />;
  const status = !d.inProgress ? "Final" : d.matchups.some((g) => g.some((s) => s.points > 0)) ? "Live" : "Not started";
  return <dl class="facts">
    <div><dt class="label">League</dt><dd>{d.league.name}</dd></div>
    <div><dt class="label">Week</dt><dd class="board-num">{d.shown} · {status}</dd></div>
    <div><dt class="label">Games</dt><dd class="board-num">{d.matchups.length}</dd></div>
    <div><dt class="label">Final through</dt><dd class="board-num">Week {d.completed}</dd></div>
  </dl>;
}

function HistorySummary() {
  useEffect(() => { ensureHistory(); }, []);
  if (LEAGUE !== NDL_LEAGUE) return <Empty title="History is only kept for The NDL" />;
  const h = history.value;
  if (historyError.value && !h) return <Failed title="Couldn't load league history">Reload to try again.</Failed>;
  if (!h) return <Loading label="Loading history" />;
  const past = h.seasons.filter((s) => !s.live);
  return <dl class="facts">
    <div><dt class="label">Seasons</dt><dd class="board-num">{past.length} + {h.live ? h.live.year : "—"}</dd></div>
    <div><dt class="label">Games</dt><dd class="board-num">{h.regularGames + h.playoffGames}</dd></div>
    <div><dt class="label">Trades</dt><dd class="board-num">{h.trades.length}</dd></div>
    <div><dt class="label">Draft picks</dt><dd class="board-num">{h.drafts.length}</dd></div>
  </dl>;
}

function Screen({ title, phase, children }) {
  return <>
    <h1 class="title">{title}</h1>
    <Module title="Data" meta={`Screen arrives in phase ${phase}`}>{children}</Module>
  </>;
}

export const Scores = () => <Screen title="Scores" phase={1}><LiveSummary /></Screen>;
export const Standings = () => <Screen title="Standings" phase={1}><LiveSummary /></Screen>;
export const Draft = () => <Screen title="Draft race" phase={1}><LiveSummary /></Screen>;
export const Teams = () => <Screen title="Teams" phase={3}><LiveSummary /></Screen>;
export const History = () => <Screen title="Trophy room" phase={2}><HistorySummary /></Screen>;
export const Rules = () => <Screen title="League bylaws" phase={2}><Empty title="The bylaws move here in phase 2" /></Screen>;

export function NotFound() {
  return <>
    <h1 class="title">No page here.</h1>
    <Link href="/" class="button">Go to Scores</Link>
  </>;
}
