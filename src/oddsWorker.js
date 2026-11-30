// Runs the season simulation (forecast.js seasonForecast, 5,000 seasons) off the main thread: on a phone one run
// takes over a second, and the homepage reruns it as live projected finals move.
import { seasonForecast } from "../forecast.js";

onmessage = ({ data }) => {
  let value = null;
  try { value = seasonForecast(data.d, data.H, data.P, data.projByWeek, data.schedule, { liveFinals: data.liveFinals, liveSd: data.liveSd }); }
  catch (e) { console.error(e); }
  postMessage({ key: data.key, value });
};
