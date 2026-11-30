import { Link } from "wouter-preact";

export function NotFound() {
  return <>
    <h1 class="title">No page here.</h1>
    <Link href="/" class="button">Go to Scores</Link>
  </>;
}
