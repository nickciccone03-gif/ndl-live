// The ownership file in the browser: owner links and each person's career, worked out once per loaded history.
import { Fragment } from "preact";
import { Link } from "wouter-preact";
import O from "../../data/owners.json";
import { peopleRecords, ownerRanks, ownersIn } from "../../owners.js";

export const OWNERS = O;
const cache = new WeakMap();
/** Every person's career for a loaded history (owners.js peopleRecords), computed once per history object. */
export function people(H) {
  if (!cache.has(H)) cache.set(H, peopleRecords(H, O));
  return cache.get(H);
}

const rankCache = new WeakMap();
/** League ranks for every person (owners.js ownerRanks), once per loaded history. */
export function ranksOf(H) {
  if (!rankCache.has(H)) rankCache.set(H, ownerRanks(people(H)));
  return rankCache.get(H);
}

export const OwnerLink = ({ pid }) => <Link href={`/owner/${pid}`} class="team-link">{O.people[pid] ?? pid}</Link>;

/** Whoever ran franchise `fid` in `year`, as links ("A & B" for co-owners); null if nobody is on file. */
export function OwnersOf({ fid, year, link = true }) {
  const ids = ownersIn(O, fid, year);
  if (!ids.length) return null;
  return <>{ids.map((p, i) => <Fragment key={p}>{i ? " & " : ""}{link ? <OwnerLink pid={p} /> : O.people[p] ?? p}</Fragment>)}</>;
}

/** Plain-text owner names for a franchise in a year. */
export const ownerText = (fid, year) => ownersIn(O, fid, year).map((p) => O.people[p] ?? p).join(" & ");
