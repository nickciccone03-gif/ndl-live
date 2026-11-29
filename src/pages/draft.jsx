// Draft race (DESIGN.md 5.4): next season's first round by potential points, with traded picks' holders and the gap
// to the pick before.
import { league, leagueError, refresh } from "../store.js";
import { Avatar, TeamLink, Segments, fx } from "../ui/bits.jsx";
import { Loading, Failed, Empty } from "../ui/states.jsx";
import { TABS } from "./standings.jsx";
import "./standings.css";
import "./draft.css";

export function DraftPage() {
  const d = league.value;
  const r = d?.draft;
  return <>
    <h1 class="title">Draft race</h1>
    <div class="subnav"><Segments items={TABS} label="Standings views" /><span class="meta">{r ? `${r.season} Round 1` : ""}</span></div>
    {!d ? (leagueError.value ? <Failed title="Couldn't reach Sleeper">Trying again every minute. <button class="link-button" onClick={refresh}>Retry now</button></Failed> : <Loading label="Loading the draft race" />)
      : r.rows.every((x) => !x.team.pp) ? <Empty title="The race starts after week 1." />
      : <>
        <div class="table-wrap">
          <table class="race">
            <caption class="sr-only">{r.season} first round as it stands</caption>
            <thead><tr><th class="l" scope="col">Pick</th><th class="l" scope="col">Team</th><th scope="col">PP</th><th scope="col">Ahead</th></tr></thead>
            <tbody>{r.rows.map((x, i) => <tr key={x.team.id}>
              <td class="l pick board-num">{x.finalist && !r.decided ? "11–12" : x.pick}</td>
              <td class="l"><div class="race-team"><Avatar team={x.team} size={28} />
                <span class="race-who"><span class="v"><TeamLink team={x.team} />{x.coinFlip ? <abbr class="flip" title="Tied on potential points and record: a coin flip decides">FLIP</abbr> : null}</span>
                  {x.holder.id !== x.team.id ? <span class="held">Held by <TeamLink team={x.holder} /></span> : <span class="s">@{x.team.username}</span>}</span></div></td>
              <td class="board-num pp">{fx(x.team.pp)}</td>
              <td class="ahead">{i && !x.finalist ? `+${fx(x.team.pp - r.rows[i - 1].team.pp)}` : "—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p class="note">{r.decided ? "Final order: potential points, lowest first; the runner-up picks 11th and the champion 12th."
          : r.finalistsSet ? "Potential points, lowest first; the two finalists pick 11th and 12th."
          : "If the season ended now: potential points (each week's best possible lineup), lowest picks first. Picks 11 and 12 go to the runner-up and the champion."}
          {" "}Ahead: potential points over the pick before. Equal potential points go to the worse record, then a coin flip.</p>
      </>}
  </>;
}
