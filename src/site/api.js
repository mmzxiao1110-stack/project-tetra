/** The server's public API, for T-Terminal. */
import { RANKS } from "../../shared/glicko.js";

/** The Tesella server's public API (VITE_SERVER_URL overrides it; the dev server uses a local one). */
function apiBase() {
  const env = import.meta.env?.VITE_SERVER_URL;
  if (env) return env.replace(/^ws/, "http").replace(/\/ws\/?$/, "");
  return import.meta.env?.DEV ? `${location.protocol}//${location.hostname}:8787` : "https://tesella.io";
}

export async function apiGet(path) {
  let res;
  try { res = await fetch(apiBase() + path, { headers: { accept: "application/json" } }); }
  catch { throw new Error("Can't reach the server. Try again in a moment."); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || (res.status === 429 ? "Too many requests — slow down." : `Server error (${res.status}).`));
  return body;
}

export const rankColor = (name) => RANKS.find((r) => r.name === name)?.color || "var(--tb-dim)";

