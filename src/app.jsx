import { Router, Switch, Route } from "wouter-preact";
import { useHashPath } from "./hash.js";
import { Shell } from "./ui/shell.jsx";
import { Teams, History, Rules, NotFound } from "./pages/placeholders.jsx";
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
        <Route path="/history" component={History} />
        <Route path="/history/:sub" component={History} />
        <Route path="/season/:year" component={History} />
        <Route path="/rules" component={Rules} />
        <Route path="/rules/:section" component={Rules} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  </Router>;
}
