/* eslint-disable react-refresh/only-export-components -- a shared kit: components plus the helpers that go with them */
/** T-Terminal's page kit: the game's dark grey, flat panels, Silkscreen at one pixel size. */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../fonts.css";
import "../index.css";
import { THEME_VARS } from "../theme.js";
import { VERSION_LABEL, BUILD } from "../version.js";

const px = (n) => `calc(var(--p) * ${n})`;

/** The pixel size: 2 on phones, 3 on most screens, 4 on very big ones. */
function usePixel() {
  const pick = () => (window.innerWidth >= 1700 && window.innerHeight >= 1000 ? 4 : window.innerWidth >= 720 ? 3 : 2);
  const [p, setP] = useState(pick);
  useEffect(() => { const on = () => setP(pick()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return p;
}

/** A flat dark panel with a one-pixel frame. */
export const panel = (color = "var(--tb-line)") => ({ background: "var(--tb-panel-solid)", boxShadow: `inset 0 0 0 var(--p) ${color}` });
/** A selected tab or primary button. */
export const panelOn = { background: "var(--tb-line)", boxShadow: "inset 0 0 0 var(--p) var(--tb-line)" };

/** A title in bold Silkscreen capitals with a hard pixel shadow. */
export function PixelWord({ text, scale = 2, className = "" }) {
  const size = (7 * scale * 8) / 5;
  return (
    <span role="img" aria-label={String(text)} className={className}
      style={{
        fontFamily: '"Silkscreen", ui-monospace, monospace', fontWeight: 700, textTransform: "uppercase", whiteSpace: "nowrap",
        fontSize: `calc(var(--p) * ${size})`, lineHeight: 1, letterSpacing: `calc(var(--p) * ${Math.max(1, scale / 2)})`,
        display: "inline-block", color: "#FFFFFF",
        textShadow: `calc(var(--p) * ${Math.max(1, Math.round(scale / 2))}) calc(var(--p) * ${Math.max(1, Math.round(scale / 2))}) 0 rgba(0,0,0,.5)`,
      }}>{text}</span>
  );
}

export function Panel({ children, style }) {
  return <div style={{ ...panel(), padding: px(6), ...style }}>{children}</div>;
}

/** Everything a page needs: colours, a way back to the game, the footer. */
export function SiteShell({ children, maxWidth = 760 }) {
  const P = usePixel();
  return (
    <>
      <style>{`
        :root { ${THEME_VARS} --p: ${P}px; }
        html, body, #root { background: var(--tb-ground); min-height: 100%; }
        body { margin: 0; color: var(--tb-text); }
        .font-mono { font-family: "Silkscreen", ui-monospace, monospace; font-weight: 400; font-synthesis: none; -webkit-font-smoothing: none; }
        .tb-t { font-size: calc(var(--p) * 8); line-height: calc(var(--p) * 11); }
        .tb-b { font-weight: 700; }
        svg { image-rendering: pixelated; }
        a, button { cursor: pointer; -webkit-tap-highlight-color: transparent; }
        a:hover, button:not(:disabled):hover { filter: brightness(1.2); }
        a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--tb-text); outline-offset: 2px; }
        input::placeholder { color: var(--tb-dim); }
        @keyframes tbPulse { 0%,100% { opacity:.45 } 50% { opacity:1 } }
        .tb-pulse { animation: tbPulse 1.2s steps(4) infinite; }
      `}</style>
      <div className="font-mono min-h-screen flex flex-col items-center" style={{ color: "var(--tb-text)" }}>
        <nav className="w-full flex justify-start" style={{ padding: `${px(4)} ${px(4)}`, maxWidth }}>
          <a href={`index.html?b=${BUILD}`} className="tb-t no-underline flex items-center" style={{ height: px(14), padding: `0 ${px(4)}`, color: "var(--tb-dim)", ...panel() }}>‹ BACK TO GAME</a>
        </nav>
        <main className="w-full flex-1" style={{ maxWidth, padding: `${px(2)} ${px(4)} ${px(10)}` }}>{children}</main>
        <footer className="tb-t" style={{ padding: px(6), color: "var(--tb-dim)" }}>TETRA {VERSION_LABEL}</footer>
      </div>
    </>
  );
}

export function mount(node) {
  createRoot(document.getElementById("root")).render(node);
}
