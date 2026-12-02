// Draft race (DESIGN.md 5.4): next season's first round by potential points, with traded picks' holders and the gap
// to the pick before.
import { league, leagueError, refresh } from "../store.js";
import { Avatar, TeamLink, Segments, fx } from "../ui/bits.jsx";
import { Loading, Failed, Empty } from "../ui/states.jsx";
import { TABS } from "./standings.jsx";
import "./standings.css";
import "./draft.css";

/**
 * Potential points on one axis, lowest to highest, so the gaps between picks are visible. It's the one chart on the
 * site: a table can say "1.00 apart", but not which gaps are close and which are out of reach.
 */
function Ladder({ rows }) {
  const field = rows.filter((x) => !x.finalist);
  if (field.length < 2) return null;
  const lo = Math.min(...field.map((x) => x.team.pp)), hi = Math.max(...field.map((x) => x.team.pp)), span = hi - lo || 1;
  return <section class="ladder" aria-label="Potential points ladder">
    <h3 class="label">PP ladder</h3>
    <ul>{field.map((x, i) => <li key={x.team.id}>
      <span class="lp-pick board-num">{x.pick}</span>
      <span class="lp-track" aria-hidden="true"><i class="grow" style={{ width: `${8 + ((x.team.pp - lo) / span) * 92}%`, "--i": i }} /></span>
      <span class="lp-name">{x.team.name}</span><span class="lp-pp board-num">{fx(x.team.pp, 0)}</span>
    </li>)}</ul>
    <p class="note">Bars run from the lowest to the highest potential points among the teams not in the final ({fx(lo, 0)} to {fx(hi, 0)}).</p>
  </section>;
}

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
              <td class="board-num race-pp">{fx(x.team.pp)}</td>
              <td class="ahead">{i && !x.finalist ? `+${fx(x.team.pp - r.rows[i - 1].team.pp)}` : "—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p class="note">{r.decided ? "Final order: potential points, lowest first; the runner-up picks 11th and the champion 12th."
          : r.finalistsSet ? "Potential points, lowest first; the two finalists pick 11th and 12th."
          : "If the season ended now: potential points (each week's best possible lineup), lowest picks first. Picks 11 and 12 go to the runner-up and the champion."}
          {" "}Ahead: potential points over the pick before. Equal potential points go to the worse record, then a coin flip.</p>
        <Ladder rows={r.rows} />
      </>}
  </>;
}
