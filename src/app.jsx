import { Router, Switch, Route } from "wouter-preact";
import { useHashLocation } from "wouter-preact/use-hash-location";
import { Shell } from "./ui/shell.jsx";
import { Scores, Standings, Draft, Teams, History, Rules, NotFound } from "./pages/placeholders.jsx";

export function App() {
  return <Router hook={useHashLocation}>
    <Shell>
      <Switch>
        <Route path="/" component={Scores} />
        <Route path="/week/:w" component={Scores} />
        <Route path="/week/:w/game/:m" component={Scores} />
        <Route path="/standings" component={Standings} />
        <Route path="/draft" component={Draft} />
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
