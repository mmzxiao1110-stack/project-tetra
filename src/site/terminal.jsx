/**
 * T-TERMINAL: Tetra's player hub, on the game's dark grey.
 *   #/                 overview: players, online now, every board's top ten, search
 *   #/blitz/2          a board, 50 a page (blitz, sprint, ultra, marathon)
 *   #/search/name      players whose name contains it
 *   #/player/name      one player's record
 * Reads the server's public API.
 */
import { useEffect, useState } from "react";
import { SiteShell, PixelWord, Panel, panel, panelOn } from "./kit.jsx";
import { VERSION_LABEL } from "../version.js";
import { RANKS, PLACEMENT_GAMES, rankIndexFor } from "../../shared/glicko.js";
import { apiGet, rankColor } from "./api.js";
import { RankIcon } from "./rankIcon.jsx";

const px = (n) => `calc(var(--p) * ${n})`;

function useHash() {
  const [h, setH] = useState(() => location.hash.slice(1) || "/");
  useEffect(() => { const on = () => { setH(location.hash.slice(1) || "/"); window.scrollTo(0, 0); }; window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  return h;
}

/** Fetches `path` from the API: { data, error, loading }. */
function useApi(path) {
  const [st, setSt] = useState({ data: null, error: null, loading: true, path: null });
  useEffect(() => {
    let live = true;
    apiGet(path).then((data) => live && setSt({ data, error: null, loading: false, path }))
      .catch((e) => live && setSt({ data: null, error: e.message, loading: false, path }));
    return () => { live = false; };
  }, [path]);
  return st.path === path ? st : { data: null, error: null, loading: true };
}

const Status = ({ st }) => (st.loading ? <div className="tb-t tb-pulse text-center" style={{ color: "var(--tb-dim)", padding: px(10) }}>LOADING…</div>
  : st.error ? <div className="tb-t text-center" style={{ color: "var(--tb-bad)", padding: px(10) }}>{st.error}</div> : null);

/** A rank as a little badge in its colour. */
export function RankBadge({ rank }) {
  if (!rank) return <span className="tb-t" style={{ color: "var(--tb-dim)" }}>—</span>;
  const c = rankColor(rank);
  return (
    <span className="tb-t tb-b inline-flex items-center" style={{ gap: px(1), color: c }}>
      <RankIcon rank={rank} size={`calc(var(--p) * 14)`} />{rank}
    </span>
  );
}

const playerHref = (name) => `#/player/${encodeURIComponent(name)}`;

function SearchBox({ initial = "" }) {
  const [q, setQ] = useState(initial);
  return (
    <form className="flex w-full" style={{ gap: px(2) }} onSubmit={(e) => { e.preventDefault(); if (q.trim()) location.hash = `#/search/${encodeURIComponent(q.trim())}`; }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={32} placeholder="search a player…" aria-label="Search players"
        className="tb-t flex-1 min-w-0" style={{ height: px(18), padding: `0 ${px(4)}`, color: "var(--tb-text)", ...panel(), outline: "none", fontFamily: "inherit" }} />
      <button className="tb-t" style={{ height: px(18), padding: `0 ${px(6)}`, color: "var(--tb-text)", ...panelOn }}>SEARCH</button>
    </form>
  );
}

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(Math.floor((ms % 1000) / 10)).padStart(2, "0")}`;
const BOARDS = {
  blitz: { title: "BLITZ 1V1 · RATING", head: ["RATING", "W / G"], value: (p) => p.best, extra: (p) => `${p.wins}/${p.games}` },
  marathon: { title: "MARATHON HIGH SCORES", head: ["SCORE", "LINES"], value: (p) => p.best.toLocaleString("en-US"), extra: (p) => p.lines },
  sprint: { title: "SPRINT · 40 LINES", head: ["TIME", "PIECES"], value: (p) => clock(p.best), extra: (p) => p.pieces ?? "—" },
  ultra: { title: "ULTRA · 2 MINUTES", head: ["SCORE", "LINES"], value: (p) => p.best.toLocaleString("en-US"), extra: (p) => p.lines ?? "—" },
};

/** A records table: position, name, the record, and one more number. */
function ScoreTable({ players, kind = "marathon" }) {
  const B = BOARDS[kind];
  if (!players.length) return <div className="tb-t text-center" style={{ color: "var(--tb-dim)", padding: px(6) }}>NO SCORES YET</div>;
  const cols = "3.2em 1fr 6em 3.6em";
  return (
    <div className="flex flex-col" style={{ gap: px(1) }}>
      <div className="tb-t grid" style={{ gridTemplateColumns: cols, gap: px(2), color: "var(--tb-dim)", padding: `0 ${px(3)}` }}>
        <span>#</span><span>PLAYER</span><span className="text-right">{B.head[0]}</span><span className="text-right">{B.head[1]}</span>
      </div>
      {players.map((p, i) => (
        <a key={p.name} href={playerHref(p.name)} className="tb-t grid items-center no-underline"
          style={{ gridTemplateColumns: cols, gap: px(2), padding: `${px(2)} ${px(3)}`, color: "var(--tb-text)",
            background: i % 2 ? "transparent" : "color-mix(in srgb, var(--tb-text) 5%, transparent)" }}>
          <span style={{ color: p.position <= 3 ? "var(--tb-special)" : "var(--tb-dim)" }}>{p.position}</span>
          <span className="truncate">{p.name}</span>
          <span className="text-right tabular-nums" style={{ color: "var(--tb-special)" }}>{B.value(p)}</span>
          <span className="text-right tabular-nums" style={{ color: "var(--tb-dim)" }}>{B.extra(p)}</span>
        </a>
      ))}
    </div>
  );
}

function RecordBoard({ kind, page }) {
  const st = useApi(`/api/${kind}?page=${page}`);
  const d = st.data;
  const nav = (n) => { location.hash = `#/${kind}/${n}`; };
  return (
    <Panel>
      <div className="flex justify-between items-baseline" style={{ marginBottom: px(4) }}>
        <span className="tb-t tb-b" style={{ color: "var(--tb-you)" }}>{BOARDS[kind].title}</span>
        {d && <span className="tb-t" style={{ color: "var(--tb-dim)" }}>{d.total} PLAYERS</span>}
      </div>
      <Status st={st} />
      {d && <ScoreTable players={d.players} kind={kind} />}
      {d && d.pages > 1 && (
        <div className="flex justify-center items-center tb-t" style={{ gap: px(4), marginTop: px(5) }}>
          <button disabled={page <= 1} onClick={() => nav(page - 1)} className="tb-t disabled:opacity-30" style={{ height: px(14), padding: `0 ${px(4)}`, color: "var(--tb-text)", ...panel() }}>‹ PREV</button>
          <span style={{ color: "var(--tb-dim)" }}>{page} / {d.pages}</span>
          <button disabled={page >= d.pages} onClick={() => nav(page + 1)} className="tb-t disabled:opacity-30" style={{ height: px(14), padding: `0 ${px(4)}`, color: "var(--tb-text)", ...panel() }}>NEXT ›</button>
        </div>
      )}
      <div className="tb-t text-center" style={{ color: "var(--tb-dim)", marginTop: px(4) }}>Every score is checked by replaying the game on the server.</div>
    </Panel>
  );
}

const KINDS = ["blitz", "sprint", "ultra", "marathon"];
const Head = ({ title, href }) => (
  <div className="flex justify-between items-baseline" style={{ marginBottom: px(4) }}>
    <span className="tb-t tb-b" style={{ color: "var(--tb-you)" }}>{title}</span>
    {href && <a href={href} className="tb-t" style={{ color: "var(--tb-you)" }}>ALL ›</a>}
  </div>
);

function Home() {
  const st = useApi("/api/overview");
  const o = st.data;
  return (
    <div className="flex flex-col" style={{ gap: px(5) }}>
      <SearchBox />
      <Status st={st} />
      {o && (
        <>
          <div className="grid grid-cols-2" style={{ gap: px(3) }}>
            {[["PLAYERS", o.players], ["ONLINE", o.online ?? "—"]].map(([k, v]) => (
              <Panel key={k} style={{ padding: px(4), textAlign: "center" }}>
                <div className="tb-t" style={{ color: "var(--tb-dim)" }}>{k}</div>
                <div className="tb-t tb-b tabular-nums">{v}</div>
              </Panel>
            ))}
          </div>
          {KINDS.map((k) => (
            <Panel key={k}>
              <Head title={BOARDS[k].title} href={`#/${k}/1`} />
              <ScoreTable players={o[k] || []} kind={k} />
            </Panel>
          ))}
        </>
      )}
    </div>
  );
}

function Search({ q }) {
  const st = useApi(`/api/search?q=${encodeURIComponent(q)}`);
  return (
    <div className="flex flex-col" style={{ gap: px(5) }}>
      <SearchBox initial={q} />
      <Panel>
        <Head title={`RESULTS FOR “${q.toUpperCase()}”`} />
        <Status st={st} />
        {st.data && !st.data.players.length && <div className="tb-t text-center" style={{ color: "var(--tb-dim)", padding: px(6) }}>NOBODY FOUND</div>}
        {st.data && st.data.players.map((p, i) => (
          <a key={p.name} href={playerHref(p.name)} className="tb-t block no-underline truncate"
            style={{ padding: `${px(2)} ${px(3)}`, color: "var(--tb-text)", background: i % 2 ? "transparent" : "color-mix(in srgb, var(--tb-text) 5%, transparent)" }}>{p.name}</a>
        ))}
      </Panel>
    </div>
  );
}

const Cell = ({ k, v, c }) => (
  <div style={{ ...panel(), padding: px(3) }}>
    <div className="tb-t" style={{ color: "var(--tb-dim)" }}>{k}</div>
    <div className="tb-t tb-b tabular-nums" style={{ color: c || "var(--tb-text)" }}>{v}</div>
  </div>
);
const pos = (r) => (r?.position ? ` · #${r.position}` : "");

function Player({ name }) {
  const st = useApi(`/api/player/${encodeURIComponent(name)}`);
  const p = st.data, b = p?.blitz;
  const rank = b && b.games >= PLACEMENT_GAMES ? RANKS[rankIndexFor(b.rating)].name : null;
  return (
    <div className="flex flex-col" style={{ gap: px(5) }}>
      <SearchBox />
      <Panel>
        <Status st={st} />
        {p && (
          <div className="flex flex-col" style={{ gap: px(4) }}>
            <div className="flex items-center" style={{ gap: px(3) }}>
              {rank && <RankBadge rank={rank} />}
              <span className="tb-t tb-b">{p.name}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4" style={{ gap: px(2) }}>
              <Cell k="BLITZ RATING" v={b ? `${b.rating}${b.rd != null ? ` ±${b.rd}` : ""}` : "—"} c="var(--tb-special)" />
              <Cell k="BLITZ #" v={b?.position ? `#${b.position}` : "—"} />
              <Cell k="W / G" v={b ? `${b.wins}/${b.games}` : "—"} />
              <Cell k="WIN RATE" v={b?.games ? `${Math.round((100 * b.wins) / b.games)}%` : "—"} />
              <Cell k="PPS" v={b?.pps != null ? b.pps.toFixed(2) : "—"} />
              <Cell k="APM" v={b?.apm != null ? b.apm.toFixed(1) : "—"} />
              <Cell k="VS" v={b?.vs != null ? b.vs.toFixed(1) : "—"} />
              <Cell k="BEST ATTACK" v={b?.best ? `${b.best} lv` : "—"} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: px(2) }}>
              <Cell k="SPRINT" v={p.sprint ? `${clock(p.sprint.best)}${pos(p.sprint)}` : "—"} c="var(--tb-special)" />
              <Cell k="ULTRA" v={p.ultra ? `${p.ultra.best.toLocaleString("en-US")}${pos(p.ultra)}` : "—"} c="var(--tb-special)" />
              <Cell k="MARATHON" v={p.marathon ? `${p.marathon.best.toLocaleString("en-US")}${pos(p.marathon)}` : "—"} c="var(--tb-special)" />
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

export default function Terminal() {
  const h = useHash();
  const [, route, arg = ""] = h.split("/");
  let arg2 = arg;
  try { arg2 = decodeURIComponent(arg); } catch { /* keep raw */ }
  useEffect(() => { document.title = route === "player" && arg2 ? `${arg2} · T-Terminal` : "T-Terminal · Tetra"; }, [route, arg2]);
  return (
    <SiteShell>
      <a href="#/" className="no-underline flex items-end justify-center" style={{ gap: px(3), marginBottom: px(8) }}>
        <PixelWord text="T-TERMINAL" />
        <span className="tb-t" style={{ color: "var(--tb-dim)", opacity: 0.6 }}>{VERSION_LABEL}</span>
      </a>
      <div className="flex flex-wrap justify-center" style={{ gap: px(2), marginBottom: px(5) }}>
        {[["", "OVERVIEW"], ...KINDS.map((k) => [k, k.toUpperCase()])].map(([r, label]) => (
          <a key={label} href={r ? `#/${r}/1` : "#/"} className="tb-t no-underline flex items-center"
            style={{ height: px(14), padding: `0 ${px(4)}`, color: "var(--tb-text)", ...((route || "") === r ? panelOn : panel()) }}>{label}</a>
        ))}
      </div>
      {KINDS.includes(route) ? <RecordBoard key={route} kind={route} page={Math.max(1, Number(arg2) || 1)} />
        : route === "search" ? <Search q={arg2} />
        : route === "player" ? <Player name={arg2} />
        : <Home />}
    </SiteShell>
  );
}
