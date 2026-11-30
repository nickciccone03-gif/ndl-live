import { Router, Switch, Route } from "wouter-preact";
import { useHashPath } from "./hash.js";
import { Shell } from "./ui/shell.jsx";
import { NotFound } from "./pages/notfound.jsx";
import { SeasonPage } from "./pages/season.jsx";
import { TeamsIndex, TeamPage } from "./pages/teams.jsx";
import { RivalsPage, RivalryPage } from "./pages/rivals.jsx";
import { HistoryPage } from "./pages/history.jsx";
import { OwnerPage } from "./pages/owner.jsx";
import { PlayerPage } from "./pages/player.jsx";
import { PlayersPage } from "./pages/players.jsx";
import { RulesPage } from "./pages/rules.jsx";
import { Scores } from "./pages/scores.jsx";
import { StandingsPage } from "./pages/standings.jsx";
import { DraftPage } from "./pages/draft.jsx";
import { OddsPage } from "./pages/odds.jsx";

export function App() {
  return <Router hook={useHashPath}>
    <Shell>
      <Switch>
        <Route path="/" component={Scores} />
        <Route path="/week/:w" component={Scores} />
        <Route path="/week/:w/game/:m" component={Scores} />
        <Route path="/standings" component={StandingsPage} />
        <Route path="/standings/odds" component={OddsPage} />
        <Route path="/draft" component={DraftPage} />
        <Route path="/teams" component={TeamsIndex} />
        <Route path="/team/:fid" component={TeamPage} />
        <Route path="/rivals" component={RivalsPage} />
        <Route path="/rivals/:a/:b" component={RivalryPage} />
        <Route path="/history" component={HistoryPage} />
        <Route path="/history/:sub" component={HistoryPage} />
        <Route path="/season/:year" component={SeasonPage} />
        <Route path="/owner/:pid" component={OwnerPage} />
        <Route path="/players" component={PlayersPage} />
        <Route path="/player/:id" component={PlayerPage} />
        <Route path="/rules" component={RulesPage} />
        <Route path="/rules/:section" component={RulesPage} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  </Router>;
}
