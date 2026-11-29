import { render } from "preact";
import "@fontsource-variable/big-shoulders-display";
import "@fontsource/zilla-slab/latin-600.css";
import "@fontsource/zilla-slab/latin-700.css";
import "@fontsource-variable/instrument-sans";
import "./tokens.css";
import "./base.css";
import { App } from "./app.jsx";
import { startPolling } from "./store.js";

startPolling();
render(<App />, document.getElementById("app"));
