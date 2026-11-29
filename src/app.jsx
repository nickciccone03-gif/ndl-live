import { Router, Switch, Route } from "wouter-preact";
import { useHashPath } from "./hash.js";
import { Shell } from "./ui/shell.jsx";
import { Teams, History, NotFound } from "./pages/placeholders.jsx";
import { HistoryPage } from "./pages/history.jsx";
import { RulesPage } from "./pages/rules.jsx";
import { Scores } from "./pages/scores.jsx";
import { StandingsPage } from "./pages/standings.jsx";
import { DraftPage } from "./pages/draft.jsx";

export function App() {
  return <Router hook={useHashPath}>
    <Shell>
      <Switch>
        <Route path="/" component={Scores} />
        <Route path="/week/:w" component={Scores} />
        <Route path="/week/:w/game/:m" component={Scores} />
        <Route path="/standings" component={StandingsPage} />
        <Route path="/draft" component={DraftPage} />
        <Route path="/teams" component={Teams} />
        <Route path="/team/:fid" component={Teams} />
        <Route path="/rivals" component={Teams} />
        <Route path="/rivals/:a/:b" component={Teams} />
        <Route path="/history" component={HistoryPage} />
        <Route path="/history/:sub" component={HistoryPage} />
        <Route path="/season/:year" component={History} />
        <Route path="/rules" component={RulesPage} />
        <Route path="/rules/:section" component={RulesPage} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  </Router>;
}
