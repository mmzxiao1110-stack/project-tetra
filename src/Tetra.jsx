import { useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore, createContext, useContext } from "react";
import { RotateCw, ChevronLeft, X, LogOut, Lock, MailCheck, ShieldAlert, ChevronRight, Play, Pause, First, RefreshCw } from "./pixelIcons.jsx";
import { PixelWord } from "./site/kit.jsx";
import { RankIcon } from "./site/rankIcon.jsx";

/* The rules live in one place and the server imports the same file. */
import {
  SIZE as M_SIZE, PIECES as M_PIECES, newMarathon, newMarathonSeed, placePiece as mPlace, fits as mFits,
  fitsAnywhere as mFitsAnywhere, levelOf as mLevelOf, encodeMoves, decodeMoves, TUNING as M_TUNING, shapeOf as mShape,
} from "../shared/marathon.js";
import { replays } from "./replays.js";
import { RANKS, PLACEMENT_GAMES, rankIndexFor, rankProgress } from "../shared/glicko.js";
import { net, IS_SECURE } from "./net.js";
import { VERSION_LABEL } from "./version.js";
import { sfx, setVolume, core, unlock } from "./sfx.js";
import { THEME, THEME_VARS } from "./theme.js";
import { SPRINT_ACTIONS, getSprintKeys, subscribeSprintKeys, setSprintKey, resetSprintKeys, sprintActionFor, mouseName, mouseLabel, keyLabel } from "./sprintKeys.js";
import { SIZE as S_SIZE, GOAL as S_GOAL, NAMES as S_NAMES, newSprint, newSprintSeed, shapeOf as sShapeOf, spawn as sSpawn, cellsOf as sCellsOf, turn as sTurn, canPlace as sCanPlace, place as sPlace, at as sAt, recordMove as sRecordMove, isJunk as sIsJunk, junkLevel as sJunkLevel, FORECAST as S_FORECAST, JUNK as S_JUNK, noteClear as sNoteClear, spikeOnMiss as sSpikeOnMiss, receiveJunk as sReceiveJunk, redCells as sRedCells, redFull as sRedFull, ULTRA_MS as S_ULTRA_MS, comboMult as sComboMult } from "../shared/sprint.js";

/* ============================================================
   PRESENTATION CONSTANTS
   ============================================================ */
const PHONE_W = 440;
// Google sign-in is built and verified server-side, but parked until launch.

const GOLD = "var(--tb-special)";

// Chrome is themeable, so it goes through CSS custom properties: one style
// block changes every surface without re-rendering the tree.
const UI = {
  ground: "var(--tb-ground)",
  panel: "var(--tb-panel)",
  line: "var(--tb-line)",
  cell: "var(--tb-cell)",
  text: "var(--tb-text)",
  dim: "var(--tb-dim)",
  bad: "var(--tb-bad)",
  good: "var(--tb-good)",
  badSoft: "color-mix(in srgb, var(--tb-bad) 34%, transparent)",
  badFaint: "color-mix(in srgb, var(--tb-bad) 10%, transparent)",
};

/* ------------------------------------------------------------
   Pixel art. One pixel size for the whole screen: --p in CSS, usePx()
   in JS, set by the app from the screen size. Every frame, fill, tile,
   icon and letter is made of whole pixels of that size.

   sk(color)      a panel or button: one-pixel edge in `color`, stepped
                  corners, a lit top-left and shaded bottom-right
   skFill(color)  the pressed / primary state: filled with `color`
   ------------------------------------------------------------ */
const PX = "var(--p)";
const px = (n) => `calc(var(--p) * ${n})`;
const PxContext = createContext(3);
const usePx = () => useContext(PxContext);
/**
 * Menus and popups are laid out once at the phone pixel size (BASE_P) and
 * zoomed by exactly P / BASE_P on bigger screens — so a menu at 3 px pixels
 * is the phone menu at 1.5×, every pixel still exactly P on screen.
 */
const BASE_P = 2;
function Scaled({ className = "", style, children }) {
  return (
    <PxContext.Provider value={BASE_P}>
      <div className={`tb-scale ${className}`} style={style}>{children}</div>
    </PxContext.Provider>
  );
}

/** Stepped corners, one pixel per step. */
const CLIP = `polygon(0 ${px(2)}, ${PX} ${px(2)}, ${PX} ${PX}, ${px(2)} ${PX}, ${px(2)} 0, calc(100% - ${px(2)}) 0, calc(100% - ${px(2)}) ${PX}, calc(100% - ${PX}) ${PX}, calc(100% - ${PX}) ${px(2)}, 100% ${px(2)}, 100% calc(100% - ${px(2)}), calc(100% - ${PX}) calc(100% - ${px(2)}), calc(100% - ${PX}) calc(100% - ${PX}), calc(100% - ${px(2)}) calc(100% - ${PX}), calc(100% - ${px(2)}) 100%, ${px(2)} 100%, ${px(2)} calc(100% - ${PX}), ${PX} calc(100% - ${PX}), ${PX} calc(100% - ${px(2)}), 0 calc(100% - ${px(2)}))`;
// Pixel-rounded corners for small squares: one pixel off each corner.
const CLIP1 = `polygon(${PX} 0, calc(100% - ${PX}) 0, calc(100% - ${PX}) ${PX}, 100% ${PX}, 100% calc(100% - ${PX}), calc(100% - ${PX}) calc(100% - ${PX}), calc(100% - ${PX}) 100%, ${PX} 100%, ${PX} calc(100% - ${PX}), 0 calc(100% - ${PX}), 0 ${PX}, ${PX} ${PX})`;
/** A clear glass pane: faintly frosted, lit along the top and left, shaded below. */
const GLASS = {
  background: "#2A2931",
  boxShadow: `inset 0 ${PX} 0 color-mix(in srgb, var(--tb-text) 24%, transparent), inset ${PX} 0 0 color-mix(in srgb, var(--tb-text) 12%, transparent), inset 0 calc(var(--p) * -1) 0 rgba(0,0,0,.28), inset calc(var(--p) * -1) 0 0 rgba(0,0,0,.14)`,
};
const BEVEL = `inset ${PX} ${PX} 0 var(--tb-edge), inset calc(var(--p) * -1) calc(var(--p) * -1) 0 var(--tb-shade)`;

function sk(color = UI.line) {
  return {
    borderWidth: PX, borderStyle: "solid", borderRadius: 0, borderImage: "none",
    borderColor: color,
    clipPath: CLIP,
    boxShadow: BEVEL,
  };
}
function skFill(color = UI.text, { dense = false } = {}) {
  return {
    ...sk(color),
    background: `color-mix(in srgb, ${color} ${dense ? 80 : 30}%, transparent)`,
    boxShadow: `inset 0 ${PX} 0 color-mix(in srgb, ${color} 60%, white), inset 0 calc(var(--p) * -1) 0 color-mix(in srgb, ${color} 55%, black)`,
  };
}
/** A framed pane of clear glass: the frame of `sk`, a faint frosted fill. */
function glass(color = UI.line) {
  return { ...sk(color), background: "color-mix(in srgb, var(--tb-text) 7%, transparent)" };
}
/** A dotted pixel rule under (or over) a block: one pixel on, one off. */
const RULE_BELOW = {
  backgroundImage: "linear-gradient(90deg, var(--tb-edge-strong) 50%, transparent 50%)",
  backgroundRepeat: "repeat-x", backgroundPosition: "bottom", backgroundSize: `${px(2)} ${PX}`,
};
const RULE_ABOVE = { ...RULE_BELOW, backgroundPosition: "top" };

/** Tile shades for a colour: the outer ring, inner ring and highlight of a block. */
const shadeCache = new Map();
function tileShades(color) {
  const hit = shadeCache.get(color);
  if (hit) return hit;
  let out;
  const h = /^#([0-9a-f]{6})$/i.exec(color || "");
  if (h) {
    const n = parseInt(h[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const hex = (a, b2, c) => "#" + [a, b2, c].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
    out = {
      base: color,
      dark: hex(r * 0.74, g * 0.71, b * 0.72),
      light: hex(r + (255 - r) * 0.22 + 18, g * 1.15 + 6, b * 1.06 + 4),
      hi: hex(r + (255 - r) * 0.6, g + (255 - g) * 0.55, b + (255 - b) * 0.55),
    };
  } else {
    out = {
      base: color,
      dark: `color-mix(in srgb, ${color} 72%, black)`,
      light: `color-mix(in srgb, ${color} 78%, white)`,
      hi: `color-mix(in srgb, ${color} 42%, white)`,
    };
  }
  shadeCache.set(color, out);
  return out;
}


/* ============================================================
   LOCAL STORAGE — identity and preferences only.
   Ranked stats belong to the server.
   ============================================================ */
const _mem = {};
const store = {
  get(k) {
    try { const v = localStorage.getItem(k); return v === null ? _mem[k] ?? null : v; }
    catch { return _mem[k] ?? null; }
  },
  set(k, v) { _mem[k] = v; try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};


/* ============================================================
   AI — in shared/ai.js, so test tools play the same opponent.
   ============================================================ */


/* ============================================================
   NET SUBSCRIPTIONS
   useSyncExternalStore, not useState+useEffect: a message that lands between
   a component's first render and its effect firing would otherwise be lost —
   which is exactly what left one player staring at "DEALING".
   ============================================================ */
const subs = {
  status: (cb) => net.on("status", cb),
  profile: (cb) => net.on("profile", cb),
  auth: (cb) => net.on("auth", cb),
  online: (cb) => net.on("online", cb),
};
const useOnline = () => useSyncExternalStore(subs.online, () => net.online);
const useStatus = () => useSyncExternalStore(subs.status, () => net.status);
const useProfile = () => useSyncExternalStore(subs.profile, () => net.profile);
// Subscribes to the revision counter, returns the state. Any auth event —
// including busy -> error, which leaves `auth` unchanged — re-renders.
function useAuth() {
  useSyncExternalStore(subs.auth, () => net.authRev);
  return net.auth;
}

/* ============================================================
   HOOKS
   ============================================================ */
function useSize() {
  // Callback ref, not useRef: the measured element may mount later than this
  // hook does, and a plain ref gives the effect nothing to observe.
  const [node, setNode] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!node) return;
    const read = () => setSize({ w: node.clientWidth, h: node.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, size];
}


/* ============================================================
   SHARED VIEWS
   ============================================================ */
/**
 * One square of a piece, as a pixel tile: a dark rim with rounded pixel
 * corners, a lit top edge, a body lighter above than below, a shadow line
 * inside the right and bottom, and a glint top-left. Small tiles keep only
 * the rim and the two-tone body. `ghost` is the landing guide, `slot` a faint empty square.
 */
function Ink({ size, color, stroke, fluid = false, className, style }) {
  const P = usePx();
  const art = Math.round(size / P);
  const box = fluid ? "100%" : size;
  const base = { width: box, height: box, boxSizing: "border-box", pointerEvents: "none", flexShrink: 0 };
  const c = tileShades(color);
  let look;
  if (stroke === "ghost") {
    look = { background: `repeating-conic-gradient(color-mix(in srgb, ${color} 55%, transparent) 0 25%, transparent 0 50%) 0 0 / ${px(2)} ${px(2)}`, boxShadow: `inset 0 0 0 ${PX} ${color}` };
  } else if (stroke === "slot") {
    look = { background: `color-mix(in srgb, ${color} 14%, transparent)`, boxShadow: `inset 0 0 0 ${PX} color-mix(in srgb, ${color} 40%, transparent)` };
  } else {
    const at = (col, x, y, w, h) => `linear-gradient(${col}, ${col}) ${x} ${y} / ${w} ${h} no-repeat`;
    const less = (k) => `calc(100% - ${px(k)})`;
    const low = `color-mix(in srgb, ${c.base} 84%, ${c.dark})`;
    const L = [];
    if (art >= 8) {
      L.push(
        at(c.hi, px(2), px(2), px(2), PX), at(c.hi, px(2), px(3), PX, PX),
        at(c.dark, less(3), px(3), PX, less(6)), at(c.dark, px(3), less(3), less(5), PX),
        at(c.light, px(2), PX, less(4), PX),
      );
    }
    L.push(at(c.base, PX, PX, less(2), "50%"), at(low, PX, PX, less(2), less(2)), c.dark);
    look = { background: L.join(", "), clipPath: art >= 8 ? CLIP : art >= 5 ? CLIP1 : undefined };
  }
  return <div aria-hidden="true" className={className} style={{ ...base, ...look, ...style }} />;
}

/** Squares being scribbled out after a collision. */
function VanishLayer({ contested = [], cleared = [], cell, gap, ink }) {
  const origin = contested.length ? contested : cleared.map(([r, c]) => [r, c]);
  const delayFor = (r, c) => {
    if (!origin.length) return 0;
    let best = Infinity;
    for (const [orr, oc] of origin) best = Math.min(best, Math.hypot(orr - r, oc - c));
    return Math.round(best * 42);
  };
  const items = [
    ...contested.map(([r, c]) => ({ r, c, owner: "S", color: GOLD, delay: delayFor(r, c) })),
    ...cleared.map(([r, c, owner]) => ({ r, c, owner, color: ink[owner] || ink.A, delay: delayFor(r, c) })),
  ];
  if (!items.length) return null;
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 3 }}>
      {items.map((it, i) => (
        <div key={i} className="tb-vanish" style={{
          position: "absolute",
          left: it.c * (cell + gap),
          top: it.r * (cell + gap),
          width: cell, height: cell,
          animationDelay: `${it.delay}ms`,
        }}>
          <Ink size={cell} color={it.color} />
        </div>
      ))}
    </div>
  );
}


/* ---------- In-game buttons: panes of tinted glass with pixel-rounded corners ---------- */

// How far each of the top rows is pulled in at the corners: a pixel rounded rectangle.
const PAD_CORNER = [2, 1];

/** Rows of a pixel rounded rectangle `w`×`h` (in pixels): [y, x0, x1). */
function padRows(w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const fromEdge = Math.min(y, h - 1 - y);
    const inset = fromEdge < PAD_CORNER.length ? PAD_CORNER[fromEdge] : 0;
    rows.push([y, inset, w - inset]);
  }
  return rows;
}

/** The glass itself, in whole pixels: a rim, a see-through tinted body, light on top, shade below. */
function BubbleShape({ w, h, tint, fill = 14 }) {
  const P = usePx();
  const outer = padRows(w, h);
  const inner = padRows(w - 2, h - 2).map(([y, a, b]) => [y + 1, a + 1, b + 1]);
  return (
    <svg aria-hidden="true" width={w * P} height={h * P} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges"
      style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      {/* Rim: the outer shape's edge pixels, wherever the body doesn't reach. */}
      {outer.flatMap(([y, a, b]) => {
        const inn = inner.find(([iy]) => iy === y);
        const rim = `color-mix(in srgb, ${tint} 70%, transparent)`;
        if (!inn) return [<rect key={`o${y}`} x={a} y={y} width={b - a} height={1} style={{ fill: rim }} />];
        return [
          <rect key={`l${y}`} x={a} y={y} width={inn[1] - a} height={1} style={{ fill: rim }} />,
          <rect key={`r${y}`} x={inn[2]} y={y} width={b - inn[2]} height={1} style={{ fill: rim }} />,
        ];
      })}
      {inner.map(([y, a, b]) => <rect key={`i${y}`} x={a} y={y} width={b - a} height={1} style={{ fill: `color-mix(in srgb, ${tint} ${fill}%, rgba(255,255,255,.04))` }} />)}
      <rect x={inner[0][1] + 1} y={1} width={Math.max(0, inner[0][2] - inner[0][1] - 2)} height={1} fill="rgba(255,255,255,.32)" />
      <rect x={1} y={3} width={1} height={Math.max(1, h - 6)} fill="rgba(255,255,255,.12)" />
      <rect x={inner[0][1] + 1} y={h - 2} width={Math.max(0, inner[0][2] - inner[0][1] - 2)} height={1} fill="rgba(0,0,0,.28)" />
      <rect x={2} y={2} width={2} height={1} fill="rgba(255,255,255,.55)" />
    </svg>
  );
}

/** Button size in pixels: a fingertip (a little less in the phone's crowded row), and odd, so a 9-pixel icon sits dead centre. */
function useBubble(compact = false) {
  const P = usePx();
  const d = Math.max(13, Math.ceil((compact ? 36 : 40) / P));
  return d % 2 ? d : d + 1;
}

const ICON = 9; // every pixel icon is 9×9

function Bubble({ w, h, tint = UI.text, fill, label, children, className = "", style, ...rest }) {
  const P = usePx();
  return (
    <button aria-label={label} title={label} {...rest}
      className={`relative shrink-0 disabled:opacity-35 ${className}`}
      style={{ width: w * P, height: h * P, color: tint, padding: 0, ...style }}>
      <BubbleShape w={w} h={h} tint={tint} fill={fill} />
      {/* Placed by pixel, not by flexbox, so the icon is exactly centred on the grid. */}
      <span className="absolute flex" style={{ left: Math.floor((w - ICON) / 2) * P, top: Math.floor((h - ICON) / 2) * P, width: ICON * P, height: ICON * P }}>
        {children}
      </span>
    </button>
  );
}


/** The title block: the logo a third of the way down, the mode under it, faint. */
function GameTitle({ mode }) {
  const P = usePx();
  return (
    <div className="flex flex-col items-center shrink-0" style={{ gap: 2 * P }}>
      <PixelLogo small />
      <div className="tb-t" style={{ color: UI.text, opacity: 0.35, letterSpacing: 2 * P }}>({mode}) <span style={{ letterSpacing: 0, opacity: 0.8 }}>{VERSION_LABEL}</span></div>
    </div>
  );
}


// pixels wide


/** A HUD number (bag, turn, square counts): bold pixel digits, nothing around them. */
function NumBox({ value, color = UI.text, label, minW = 0 }) {
  const P = usePx();
  return (
    <span role="img" aria-label={label} title={label}
      className="tb-t tb-b tabular-nums shrink-0 text-center"
      style={{ color, minWidth: minW * P, textShadow: `${P}px ${P}px 0 rgba(0,0,0,.45)` }}>
      {value}
    </span>
  );
}

/** True on phone-sized screens, where the game uses its compact, symbols-only layout. */
function useCompact() {
  const get = () => typeof window !== "undefined" && window.innerWidth < 640;
  const [c, setC] = useState(get);
  useEffect(() => {
    const on = () => setC(get());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return c;
}

/** Tighter rows (settings laid out in columns). */


/** The title block above the game (logo, mode label, spacing), in pixels. */
const TITLE_H = 40;


function Popup({ title, onClose, children, maxW = 430 }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center" style={{ background: "rgba(10,9,14,.72)", padding: "clamp(14px, 5vw, 56px)" }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <PxContext.Provider value={BASE_P}>
        <div role="dialog" aria-label={title} className="tb-scale relative w-full flex flex-col overflow-hidden"
          style={{ maxWidth: maxW, maxHeight: "100%", background: "var(--tb-panel-solid)", boxShadow: "inset 0 0 0 var(--p) var(--tb-line)", color: UI.text }}>
          <div className="flex items-center justify-between px-4 h-11 shrink-0" style={{ borderBottom: "var(--p) solid var(--tb-line)" }}>
            <span className="tb-t tb-b">{title}</span>
            <button onClick={onClose} style={{ color: UI.dim }} aria-label="Close" className="p-2 -mr-2"><X size={17} /></button>
          </div>
          <div className="tb-scroll flex-1 min-h-0 overflow-y-auto px-4 pb-5">{children}</div>
        </div>
      </PxContext.Provider>
    </div>
  );
}


function Row({ label, children }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2.5`} style={{ ...RULE_BELOW }}>
      <span className="tb-t shrink-0" style={{ color: UI.dim }}>{label}</span>
      <div className="flex items-center gap-1.5 flex-wrap justify-end">{children}</div>
    </div>
  );
}

/**
 * A slider drawn in pixels: a glass tube that fills with your colour, a glass
 * bubble for the handle, a pixel notch under every step (when there are few).
 * Snaps by whole pixels; drag, tap, or use the arrow keys.
 */
const THUMB_W = 7, THUMB_H = 11, TUBE_H = 5;
function PixelSlider({ min = 0, max, step = 1, value, onChange, ink = UI.text, label, className = "", style }) {
  const P = usePx();
  const node = useRef(null);
  const [sizeRef, size] = useSize();
  const [drag, setDrag] = useState(false);
  const [focus, setFocus] = useState(false);
  const range = Math.max(step, max - min);
  const steps = Math.round(range / step);
  const cols = Math.max(THUMB_W + 2, Math.floor(size.w / P));
  const travel = cols - THUMB_W;
  const frac = Math.max(0, Math.min(1, (value - min) / range));
  const tx = Math.round(frac * travel);
  const mid = tx + Math.floor(THUMB_W / 2);
  const ticks = steps <= 20;
  const H = THUMB_H + (ticks ? 3 : 0);
  const ty = Math.floor((THUMB_H - TUBE_H) / 2);

  const set = (v) => {
    const nv = Math.max(min, Math.min(max, min + Math.round((v - min) / step) * step));
    if (nv === value) return;
    sfx.zgMove();
    onChange(nv);
  };
  const fromX = (clientX) => {
    const el = node.current;
    if (!el || !size.w) return;
    const r = el.getBoundingClientRect();
    const zoom = r.width / (cols * P || 1);           // menus are zoomed: measure in screen px
    const th = THUMB_W * P * zoom;
    const f = (clientX - r.left - th / 2) / Math.max(1, r.width - th);
    set(min + Math.max(0, Math.min(1, f)) * range);
  };
  const onKey = (e) => {
    const big = Math.max(step, Math.round(range / 10 / step) * step);
    const d = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -big, PageUp: big }[e.key];
    if (d) { e.preventDefault(); set(value + d); }
    else if (e.key === "Home") { e.preventDefault(); set(min); }
    else if (e.key === "End") { e.preventDefault(); set(max); }
  };

  // Rows of the tube: the corners cut one pixel, like every other pane.
  const tube = [[0, 1, cols - 1], [1, 0, cols], [2, 0, cols], [3, 0, cols], [4, 1, cols - 1]];
  const inkMix = (pct) => `color-mix(in srgb, ${ink} ${pct}%, transparent)`;
  return (
    <div ref={(n) => { node.current = n; sizeRef(n); }}
      role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      className={`relative select-none ${className}`}
      style={{ height: H * P, touchAction: "none", cursor: drag ? "grabbing" : "pointer", outline: "none", ...style }}
      onKeyDown={onKey} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); setDrag(true); fromX(e.clientX); }}
      onPointerMove={(e) => { if (drag) fromX(e.clientX); }}
      onPointerUp={() => setDrag(false)} onPointerCancel={() => setDrag(false)}>
      {size.w > 0 && (
        <svg aria-hidden="true" width={cols * P} height={H * P} viewBox={`0 0 ${cols} ${H}`} shapeRendering="crispEdges"
          style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
          {/* The glass tube. */}
          {tube.map(([y, a, b]) => <rect key={`t${y}`} x={a} y={ty + y} width={b - a} height={1} style={{ fill: "color-mix(in srgb, var(--tb-text) 9%, transparent)" }} />)}
          <rect x={1} y={ty} width={Math.max(0, cols - 2)} height={1} style={{ fill: "color-mix(in srgb, var(--tb-text) 26%, transparent)" }} />
          <rect x={1} y={ty + TUBE_H - 1} width={Math.max(0, cols - 2)} height={1} fill="rgba(0,0,0,.3)" />
          {/* Filled up to the handle, with bubbles drifting in it. */}
          <rect x={1} y={ty + 1} width={Math.max(0, mid - 1)} height={TUBE_H - 2} style={{ fill: inkMix(55) }} />
          <rect x={1} y={ty + 1} width={Math.max(0, mid - 1)} height={1} style={{ fill: `color-mix(in srgb, ${ink} 70%, white)` }} />
          {Array.from({ length: Math.max(0, Math.floor((mid - 3) / 5)) }, (_, i) => (
            <rect key={`b${i}`} x={3 + i * 5} y={ty + 2 + (i % 2)} width={1} height={1} fill="rgba(255,255,255,.45)" />
          ))}
          {/* A notch under every step. */}
          {ticks && Array.from({ length: steps + 1 }, (_, i) => {
            const x = Math.round((i / steps) * travel) + Math.floor(THUMB_W / 2);
            return <rect key={`k${i}`} x={x} y={THUMB_H + 1} width={1} height={i === 0 || i === steps ? 2 : 1}
              style={{ fill: x <= mid ? inkMix(80) : "color-mix(in srgb, var(--tb-text) 30%, transparent)" }} />;
          })}
        </svg>
      )}
      {size.w > 0 && (
        <div className="absolute pointer-events-none" style={{ left: tx * P, top: drag ? -P : 0, width: THUMB_W * P, height: THUMB_H * P }}>
          <BubbleShape w={THUMB_W} h={THUMB_H} tint={focus || drag ? UI.text : ink} fill={drag ? 60 : 42} />
        </div>
      )}
    </div>
  );
}


/* ============================================================
   AUTH — sign in / sign up
   ============================================================ */
const fieldStyle = {
  height: 46, background: UI.ground, ...sk(UI.line),
  color: UI.text, outline: "none", borderRadius: 6,
};

function AuthModal({ mode, onClose, onSwitch }) {
  const authState = useAuth();
  const profile = useProfile();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [local, setLocal] = useState(null);
  const signup = mode === "signup";

  // Signed in AND verified: nothing left to do here.
  useEffect(() => {
    if (authState === "authed" && profile?.emailVerified) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authState, profile?.emailVerified]);

  if (authState === "authed" && profile && !profile.emailVerified) {
    return <VerifyModal profile={profile} onClose={onClose} />;
  }

  const submit = () => {
    setLocal(null);
    if (!username.trim() || !password) return setLocal("Fill in every field.");
    if (signup && !email.trim()) return setLocal("We need an email to verify your account.");
    if (signup && password !== confirm) return setLocal("Passwords don't match.");
    if (signup) net.signup(username.trim(), email.trim(), password);
    else net.login(username.trim(), password);
  };

  const err = local || net.authError;

  return (
    <Popup title={signup ? "NEW PLAYER" : "LOG IN"} onClose={onClose} maxW={360}>
      <div className="pt-4 pb-1">
        <div className="tb-t mb-2" style={{ color: UI.dim }}>USERNAME</div>
        <input value={username} autoCapitalize="none" autoCorrect="off" maxLength={16}
          onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />

        {signup && (
          <>
            <div className="tb-t mb-2" style={{ color: UI.dim }}>EMAIL</div>
            <input value={email} type="email" autoCapitalize="none" autoCorrect="off"
              onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()}
              className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />
          </>
        )}

        <div className="tb-t mb-2" style={{ color: UI.dim }}>PASSWORD</div>
        <input type="password" value={password} autoCapitalize="none"
          onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />

        {signup && (
          <>
            <div className="tb-t mb-2" style={{ color: UI.dim }}>CONFIRM PASSWORD</div>
            <input type="password" value={confirm} autoCapitalize="none"
              onChange={(e) => setConfirm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()}
              className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />
            <div className="tb-t mb-4" style={{ color: UI.dim }}>
              3–16 letters, numbers or underscores. Password at least 8 characters.
              We'll email you a 5-digit code.
            </div>
          </>
        )}

        {err && (
          <div className="tb-t mb-4 rounded px-3 py-2"
            style={{ color: UI.bad, ...sk(UI.badSoft), background: UI.badFaint }}>{err}</div>
        )}

        <button onClick={submit} disabled={net.authBusy}
          className="w-full rounded tb-t disabled:opacity-40"
          style={{ height: 48, ...skFill(UI.text), color: UI.text }}>
          {net.authBusy ? "…" : signup ? "CREATE ACCOUNT" : "LOG IN"}
        </button>


        <button onClick={() => onSwitch(signup ? "login" : "signup")}
          className="w-full tb-t mt-4 py-2" style={{ color: UI.dim }}>
          {signup ? "I ALREADY HAVE AN ACCOUNT" : "CREATE AN ACCOUNT"}
        </button>
        {!signup && (
          <button onClick={() => { net.authError = null; net.resetSent = false; onSwitch("reset"); }}
            className="w-full tb-t py-2" style={{ color: UI.dim }}>
            FORGOT PASSWORD?
          </button>
        )}
        {signup && <div className="text-center mt-2"><LegalLinks prefix="By creating an account you agree to the " /></div>}

        <div className="flex items-center gap-2 tb-t mt-4 pt-4"
          style={{ color: IS_SECURE ? UI.dim : GOLD, ...RULE_ABOVE }}>
          {IS_SECURE ? <Lock size={11} /> : <ShieldAlert size={11} />}
          {IS_SECURE ? "Encrypted connection." : "Unencrypted connection — local testing only."}
        </div>
      </div>
    </Popup>
  );
}

/** Links to the policy pages served next to the app (public/privacy.html, public/terms.html). */
function LegalLinks({ prefix = null }) {
  const a = { color: UI.dim, textDecoration: "underline", textUnderlineOffset: 2 };
  return (
    <div className="tb-t" style={{ color: UI.dim }}>
      {prefix}
      <a href="/terms" target="_blank" rel="noopener" style={a}>Terms</a>
      {prefix ? " and " : " · "}
      <a href="/privacy" target="_blank" rel="noopener" style={a}>{prefix ? "Privacy Policy" : "Privacy"}</a>
      {prefix ? "." : null}
    </div>
  );
}

/* ============================================================
   RESET — forgot password: email → code → new password
   ============================================================ */
function ResetModal({ onClose, onBack }) {
  const authState = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [local, setLocal] = useState(null);

  // A successful reset signs you straight in.
  useEffect(() => {
    if (authState === "authed") onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authState]);

  const sent = net.resetSent;
  const err = local || net.authError;

  const request = () => {
    setLocal(null);
    if (!email.trim()) return setLocal("Enter the email you signed up with.");
    net.requestReset(email.trim());
  };
  const confirmReset = () => {
    setLocal(null);
    if (code.length !== 5) return setLocal("Enter the 5-digit code from the email.");
    if (password.length < 8) return setLocal("Password must be at least 8 characters.");
    if (password !== confirm) return setLocal("Passwords don't match.");
    net.confirmReset(email.trim(), code, password);
  };
  const label = (t) => <div className="tb-t mb-2" style={{ color: UI.dim }}>{t}</div>;

  return (
    <Popup title="RESET PASSWORD" onClose={onClose} maxW={360}>
      <div className="pt-4 pb-1">
        {!sent ? (
          <>
            <div className="tb-t mb-4" style={{ color: UI.dim }}>
              Enter the email on your account and we'll send a 5-digit code.
            </div>
            {label("EMAIL")}
            <input value={email} type="email" autoCapitalize="none" autoCorrect="off" autoFocus
              onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && request()}
              className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />
          </>
        ) : (
          <>
            <div className="tb-t mb-4" style={{ color: UI.dim }}>
              If <span style={{ color: UI.text }}>{email.trim()}</span> has an account, a code is on its way.
              It expires in 15 minutes.
            </div>
            {label("CODE")}
            <input value={code} inputMode="numeric" maxLength={5} autoFocus
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 5))}
              className="w-full px-3 mb-4 font-mono" style={{ ...fieldStyle, fontSize: 20, letterSpacing: "0.4em" }} />
            {label("NEW PASSWORD")}
            <input type="password" value={password} autoCapitalize="none"
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />
            {label("CONFIRM PASSWORD")}
            <input type="password" value={confirm} autoCapitalize="none"
              onChange={(e) => setConfirm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && confirmReset()}
              className="w-full px-3 mb-4 tb-t font-mono" style={fieldStyle} />
          </>
        )}

        {err && (
          <div className="tb-t mb-4 px-3 py-2"
            style={{ color: UI.bad, ...sk(UI.badSoft), background: UI.badFaint }}>{err}</div>
        )}

        <button onClick={sent ? confirmReset : request} disabled={net.authBusy}
          className="w-full tb-t disabled:opacity-40"
          style={{ height: 48, ...skFill(UI.text), color: UI.text }}>
          {net.authBusy ? "…" : sent ? "SET NEW PASSWORD" : "SEND CODE"}
        </button>

        {sent && (
          <button onClick={() => { net.resetSent = false; setCode(""); net.bumpAuth(); }}
            className="w-full tb-t mt-3 py-2" style={{ color: UI.dim }}>
            DIDN'T GET IT? SEND AGAIN
          </button>
        )}
        <button onClick={onBack} className="w-full tb-t mt-2 py-2" style={{ color: UI.dim }}>
          BACK TO LOG IN
        </button>
      </div>
    </Popup>
  );
}

/* ============================================================
   VERIFY — 5-digit email code
   ============================================================ */
function VerifyModal({ profile, onClose }) {
  useAuth();
  const [digits, setDigits] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = (code) => { if (code.length === 5) net.verify(code); };
  const onChange = (v) => {
    const clean = v.replace(/\D/g, "").slice(0, 5);
    setDigits(clean);
    if (clean.length === 5) submit(clean);
  };

  return (
    <Popup title="VERIFY EMAIL" onClose={onClose} maxW={340}>
      <div className="pt-5 pb-1 text-center">
        <MailCheck size={24} style={{ color: UI.dim, margin: "0 auto 14px" }} />
        <div className="tb-t mb-1">We sent a 5-digit code to</div>
        <div className="tb-t mb-6">{profile.email}</div>

        <input
          value={digits} inputMode="numeric" autoFocus maxLength={5}
          onChange={(e) => onChange(e.target.value)}
          className="w-full text-center font-mono mb-4"
          style={{ ...fieldStyle, height: 58, fontSize: 26, letterSpacing: "0.5em", textIndent: "0.5em" }}
        />

        {net.authError && (
          <div className="tb-t mb-4 rounded px-3 py-2"
            style={{ color: UI.bad, ...sk(UI.badSoft), background: UI.badFaint }}>
            {net.authError}
          </div>
        )}
        {net.codeSent && !net.authError && (
          <div className="tb-t mb-4" style={{ color: UI.good }}>New code sent.</div>
        )}

        <button onClick={() => submit(digits)} disabled={digits.length !== 5 || net.authBusy}
          className="w-full rounded tb-t disabled:opacity-40 mb-3"
          style={{ height: 48, ...skFill(UI.text), color: UI.text }}>VERIFY</button>

        <button onClick={() => { net.resend(); setCooldown(60); }} disabled={cooldown > 0}
          className="w-full tb-t py-2 disabled:opacity-40" style={{ color: UI.dim }}>
          {cooldown > 0 ? `RESEND IN ${cooldown}s` : "RESEND CODE"}
        </button>

        <div className="tb-t mt-4 pt-4" style={{ color: UI.dim, ...RULE_ABOVE }}>
          Ranked play unlocks once your email is verified. Marathon, Sprint and Ultra work now.
        </div>
      </div>
    </Popup>
  );
}

/* ============================================================
   ACCOUNT — who you are
   ============================================================ */
function AccountModal({ profile, onLogout, onClose, onDelete }) {
  if (!profile || profile.guest) {
    return (
      <Popup title="ACCOUNT" onClose={onClose} maxW={380}>
        <div className="py-8 text-center tb-t" style={{ color: UI.dim }}>Signed out.</div>
      </Popup>
    );
  }
  const i = rankedInfo("blitz", profile);
  return (
    <Popup title="ACCOUNT" onClose={onClose} maxW={380}>
      <div className="pt-5 flex flex-col" style={{ gap: 14 }}>
        <div className="flex items-center gap-4">
          <RankIcon rank={i.placed ? i.rank : null} size={54} />
          <div className="min-w-0">
            <div className="tb-t truncate">{profile.name}</div>
            <div className="tb-t mt-1" style={{ color: UI.dim }}>
              BLITZ · {i.placed ? `${i.rank.name} ${i.tr}` : `${Math.max(0, PLACEMENT_GAMES - i.games)} matches to place`}
            </div>
          </div>
        </div>
        <a href={`terminal.html#/player/${encodeURIComponent(profile.name)}`} className="tb-t" style={{ color: UI.dim, textDecoration: "underline", textUnderlineOffset: 2 }}>YOUR RECORD ON T-TERMINAL</a>
        <button onClick={onLogout} className="w-full tb-t flex items-center justify-center gap-2" style={{ height: 40, ...sk(UI.line), color: UI.dim }}>
          <LogOut size={13} /> SIGN OUT
        </button>
        <button onClick={onDelete} className="w-full tb-t" style={{ color: UI.bad, opacity: 0.75 }}>DELETE ACCOUNT</button>
      </div>
    </Popup>
  );
}

/**
 * Deleting your account, for good: the account, sign-ins, ratings, stats and
 * Marathon scores. Confirmed with the password (or, for Google sign-in, by
 * typing the username).
 */
function DeleteAccountModal({ profile, onClose }) {
  const P = usePx();
  const [value, setValue] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => net.on("deleteError", (m) => { setErr(m); setBusy(false); }), []);
  const google = profile?.provider === "google";
  const go = () => {
    if (!value.trim() || busy) return;
    setBusy(true); setErr(null);
    net.deleteAccount(google ? { confirm: value.trim() } : { password: value });
  };
  return (
    <Popup title="DELETE ACCOUNT" onClose={onClose} maxW={380}>
      <form className="pt-4 pb-1 flex flex-col" style={{ gap: 3 * P }} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="tb-t" style={{ color: UI.text }}>
          This permanently deletes <span style={{ color: UI.bad }}>{profile?.name}</span>: your account, email, ratings, stats and Marathon scores.
          Other players' match lists will show "deleted player". This can't be undone.
        </div>
        <label className="tb-t" style={{ color: UI.dim }}>{google ? "TYPE YOUR USERNAME TO CONFIRM" : "YOUR PASSWORD"}</label>
        <input type={google ? "text" : "password"} value={value} onChange={(e) => { setValue(e.target.value); setErr(null); }} autoComplete={google ? "off" : "current-password"}
          aria-label={google ? "Username" : "Password"} className="tb-t px-3" style={{ ...fieldStyle, height: 44 }} />
        {err && <div className="tb-t" style={{ color: UI.bad }}>{err}</div>}
        <div className="flex" style={{ gap: 2 * P }}>
          <button type="button" onClick={onClose} className="flex-1 tb-t" style={{ height: 44, ...sk(UI.line), color: UI.dim }}>KEEP IT</button>
          <button type="submit" disabled={!value.trim() || busy} className="flex-1 tb-t disabled:opacity-35" style={{ height: 44, ...skFill(UI.bad), color: UI.text }}>
            {busy ? "DELETING…" : "DELETE FOREVER"}
          </button>
        </div>
      </form>
    </Popup>
  );
}


/* ============================================================
   MENU
   ============================================================ */
/** The title: TETRA in the game's font, bold capitals. */

function PixelLogo({ small = false }) {
  const phone = useCompact();
  return (
    <div className={small ? "flex justify-center" : "flex justify-center tb-bob"}>
      {/* On a phone the big size runs edge to edge: one step smaller. */}
      <PixelWord text="TETRA" scale={small || phone ? 2 : 3} />
    </div>
  );
}


/* ============================================================
   PLAY
   ============================================================ */
// Ranked: dark green. The AIs: grey. Sprint yellow, Ultra red, Marathon blue, private purple.
const MODE_INK = { ranked: "var(--tb-you)", sprint: "#F2D45C", ultra: "#F0606A", marathon: "#5C9DF2" };


/** The time now, refreshed every `ms` while `on`. */
function useTick(ms, on = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return undefined; const h = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(h); }, [ms, on]);
  return now;
}
const fmtWait = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** A ranked mode's standing for a player: rating, rank, placement. */
function rankedInfo(mode, profile) {
  const r = profile?.[mode]?.rating;
  const games = profile?.[mode]?.games || 0;
  const tr = r ? Math.round(r.r) : 1500;
  return { tr, rd: r ? Math.round(r.rd) : 350, games, placed: games >= PLACEMENT_GAMES, rank: RANKS[rankIndexFor(tr)] };
}


/* ============================================================
   COUNTDOWN — 3, 2, 1 before every game, in bold type
   ============================================================ */
/** When a game started now should say GO: three seconds after any wave has passed. */
const goTime = (ms = 3000) => performance.now() + ms;
function Countdown({ goAt, block = true }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    let raf;
    const f = () => { const t = performance.now(); setNow(t); if (t < goAt + 700) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [goAt]);
  const left = goAt - now;
  const waiting = left > 0;
  // Nothing moves until GO.
  useEffect(() => {
    if (!waiting || !block) return undefined;
    const stop = (e) => { if (e.key !== "Escape") { e.stopPropagation(); e.preventDefault(); } };
    window.addEventListener("keydown", stop, true);
    return () => window.removeEventListener("keydown", stop, true);
  }, [waiting, block]);
  const n = Math.ceil(left / 1000);
  useEffect(() => { if (n >= 1 && n <= 3) sfx.zgMove(); else if (n === 0) sfx.zgHold(); }, [n]);
  if (left < -600) return null;
  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ zIndex: 55, pointerEvents: waiting && block ? "all" : "none" }}
      onPointerDown={(e) => { if (waiting) { e.stopPropagation(); e.preventDefault(); } }}>
      {left <= 3000 && (
        <span key={n} className="tb-dive" style={{
          fontFamily: '"Silkscreen", ui-monospace, monospace', fontWeight: 700, fontSize: "calc(var(--p) * 48)", lineHeight: 1,
          color: n > 0 ? "var(--tb-text)" : GOLD, textShadow: "calc(var(--p) * 2) calc(var(--p) * 2) 0 rgba(0,0,0,.45)",
        }}>{n > 0 ? n : "GO"}</span>
      )}
    </div>
  );
}


/** The FORFEIT bubble (red): asks before ending the match. */
function ForfeitButton({ onConfirm, ranked = false, disabled = false, compact = false, size = 0 }) {
  const [asking, setAsking] = useState(false);
  const auto = useBubble(compact);
  const d = size || auto;
  return (
    <>
      <Bubble w={d} h={d} label="Forfeit" tint="#DB4F6D" fill={22} onClick={() => setAsking(true)} disabled={disabled}>
        <X />
      </Bubble>
      {asking && (
        <Popup title="FORFEIT?" onClose={() => setAsking(false)} maxW={320}>
          <div className="pt-4 pb-1">
            <div className="tb-t mb-5" style={{ color: UI.dim }}>
              {ranked ? "You'll lose this match and the rating that goes with it." : "This match ends now and counts as a loss."}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setAsking(false)} className="flex-1 tb-t"
                style={{ height: 44, ...sk(UI.line), color: UI.dim }}>KEEP PLAYING</button>
              <button onClick={() => { setAsking(false); onConfirm(); }} className="flex-1 tb-t"
                style={{ height: 44, ...skFill(UI.text), color: UI.bad }}>FORFEIT</button>
            </div>
          </div>
        </Popup>
      )}
    </>
  );
}

/* ============================================================
   SOLO MODES: the client owns everything.
   ============================================================ */
/* ============================================================
   MARATHON — solo high-score mode (shared/marathon.js)
   ============================================================ */
const M_INKS = ["#7CC7BF", "#EAD6A4", "#B4A3EE", "#E88FB4", "#C18A5E", "#A3D98C", "#6FA8FF", "#F2B880"];
// Board squares remember which piece made them: each piece has its colour.
const M_INK = Object.fromEntries(M_PIECES.map((_, i) => [i, M_INKS[i % M_INKS.length]]));
const localBest = { get: () => Number(store.get("tb:marathonBest")) || 0, set: (n) => store.set("tb:marathonBest", String(n)) };
const cloneMarathon = (s) => ({ ...s, board: s.board.map((r) => r.slice()), hand: s.hand.slice(), bag: s.bag.slice() });

/** A piece drawn small, for the tray (and, at full size, under your finger). */
function MPiece({ id, rot = 0, cell, gap, ink, faint = false }) {
  const p = mShape(id, rot);
  return (
    <div className="relative" style={{ width: p.w * cell + (p.w - 1) * gap, height: p.h * cell + (p.h - 1) * gap, opacity: faint ? 0.35 : 1 }}>
      {p.cells.map(([r, c]) => (
        <div key={`${r},${c}`} className="absolute" style={{ left: c * (cell + gap), top: r * (cell + gap) }}>
          <Ink size={cell} color={ink} />
        </div>
      ))}
    </div>
  );
}

function MarathonGame({ theme, onExit }) {
  const [goAt] = useState(() => goTime()); // 3-2-1 before the first move
  const P = usePx();
  const compact = useCompact();
  const railD = useBubble(compact);
  const [stageRef, stage] = useSize();
  const boardRef = useRef(null);
  // A seed from the server makes the score count on T-Terminal; offline, a local one.
  const [game, setGame] = useState(null);           // { st, seed, official }
  const [sel, setSel] = useState(null);             // hand slot picked up
  const [rots, setRots] = useState([0, 0, 0]);      // how each piece in hand is turned
  const [ptr, setPtr] = useState(null);             // { x, y, touch, drag } while a piece is held
  const [vanish, setVanish] = useState(null);       // cleared squares, animating
  const [flash, setFlash] = useState(null);         // "+120 · COMBO ×3"
  const [levelUp, setLevelUp] = useState(null);     // { level, key }: the LEVEL UP moment
  const [ended, setEnded] = useState(null);         // { reason } once over
  const [showEnd, setShowEnd] = useState(false);
  const [result, setResult] = useState(null);       // the server's reply to our score
  const movesRef = useRef([]);
  const [best, setBest] = useState(() => Math.max(localBest.get(), net.profile?.marathon?.best || 0));

  useEffect(() => {
    let done = false;
    const begin = (seed, official, saved = null) => {
      if (done) return; done = true;
      const st0 = newMarathon(seed);
      // Coming back to a game you left: replay its moves to where you were.
      const moves = saved ? decodeMoves(saved) || [] : [];
      for (const m of moves) if (!mPlace(st0, m[0], m[1], m[2], m[3] ?? 0)) break;
      movesRef.current = moves.slice(0, st0.moves);
      setGame({ st: st0, seed, official, resumedAt: moves.length ? st0.moves : null });
    };
    const canPost = net.status === "online" && net.auth === "authed" && net.profile?.emailVerified;
    if (!canPost) { begin(newMarathonSeed(), false); return; }
    const off = net.on("marathonSeed", (m) => begin(m.seed, true, m.resume ? m.moves : null));
    net.marathonStart();
    const t = setTimeout(() => begin(newMarathonSeed(), false), 2500); // no answer: play offline
    return () => { off(); clearTimeout(t); };
  }, []);
  useEffect(() => net.on("marathonResult", (m) => { setResult(m); if (m.best) setBest((b) => Math.max(b, m.best)); }), []);

  const st = game?.st;
  const over = !!ended;

  // Layout: the board as big as fits, the tray to its right (desktop) or under it (phone).
  const g = Math.max(P, (theme.gap ?? 1) * P);
  // The tray's three boxes together are as long as the board (beside it on
  // a computer, under it on a phone), so the board gets 3/4 of that side.
  const availW = stage.w - 8 * P;
  const availH = stage.h - (TITLE_H + 26) * P - (railD + 6) * P;
  const fitW = compact ? availW : (availW - 4 * P) * 3 / 4;
  const fitH = compact ? (availH - 4 * P) * 3 / 4 : availH;
  const cellArt = Math.max(6, Math.min(18, Math.floor(Math.min((fitW - 6 * g) / M_SIZE, (fitH - 6 * g) / M_SIZE) / P)));
  const cell = cellArt * P;
  const boardW = cell * M_SIZE + g * (M_SIZE - 1);
  const slotPx = Math.floor((boardW - 6 * P) / 3);
  // Tray pieces: half a board square, or less if a five-long piece wouldn't fit its box.
  // Half the board's square (with its gap: a tray piece is exactly half the size of a placed one).
  const trayCell = Math.max(P, Math.min(Math.floor((cell + g) / 2 / P) * P - P, Math.floor((slotPx - 4 * P) / 5 / P) * P));

  // Where the held piece would land: centred under the pointer (lifted above a finger).
  const ghost = useMemo(() => {
    if (!st || sel === null || !ptr || !ptr.rect) return null;
    const rect = ptr.rect;
    const scale = rect.width / boardW || 1;
    const rot = rots[sel];
    const p = mShape(st.hand[sel], rot);
    const lift = ptr.touch ? 3 * cell * scale : 0;
    const x = (ptr.x - rect.left) / scale, y = (ptr.y - lift - rect.top) / scale;
    // Only over the board itself: beside it, nothing is shown (or placed).
    if (x < 0 || y < 0 || x >= boardW || y >= boardW) return null;
    const c0 = Math.floor(x / (cell + g)) - Math.floor((p.w - 1) / 2), r0 = Math.floor(y / (cell + g)) - Math.floor((p.h - 1) / 2);
    return { r: r0, c: c0, ok: mFits(st.board, st.hand[sel], r0, c0, rot), cells: p.cells.map(([dr, dc]) => [r0 + dr, c0 + dc]) };
  }, [st, sel, ptr, cell, g, boardW, rots]);

  const finish = (reason, s) => {
    setEnded({ reason });
    setSel(null); setPtr(null);
    if (s.score > localBest.get()) localBest.set(s.score);
    setBest((b) => Math.max(b, s.score));
    if (game.official) net.marathonEnd(game.seed, encodeMoves(movesRef.current));
    if (movesRef.current.length) replays.save({ kind: "marathon", seed: game.seed, moves: movesRef.current.slice(), date: Date.now(), name: net.profile?.name || "YOU", result: { score: s.score, lines: s.lines } });
    setTimeout(() => setShowEnd(true), reason === "forfeit" ? 0 : 1100);
  };

  const place = (slot, r, c) => {
    if (!st || over) return false;
    const next = cloneMarathon(st);
    const rot = rots[slot];
    if (!mPlace(next, slot, r, c, rot)) { sfx.zgGarbageIn(1); return false; }
    movesRef.current.push([slot, r, c, rot]);
    setRots((rs) => rs.map((x, i) => (i === slot ? 0 : x))); // the new piece arrives unturned
    const L = next.last;
    sfx.zgDrop();
    if (L.cleared.length) {
      sfx.zgClear({ lines: L.rows.length + L.cols.length, combo: Math.max(0, L.combo - 1) });
      setVanish({ cleared: L.cleared, key: next.moves });
      setTimeout(() => setVanish((v) => (v && v.key === next.moves ? null : v)), 700);
      setFlash({ text: `+${L.points}${L.combo > 1 ? ` · COMBO ×${L.combo}` : ""}`, key: next.moves });
      setTimeout(() => setFlash((f) => (f && f.key === next.moves ? null : f)), 1300);
    }
    const lv = mLevelOf(next.lines);
    if (lv > mLevelOf(st.lines)) {
      setTimeout(() => sfx.zgComboEnd(3), 350);
      setLevelUp({ level: lv, key: next.moves });
      setTimeout(() => setLevelUp((u) => (u && u.key === next.moves ? null : u)), 1900);
    }
    setGame({ ...game, st: next });
    setSel(null); setPtr(null);
    if (next.over) finish("stuck", next);
    else if (game.official && next.moves % 5 === 0) net.marathonSave(game.seed, encodeMoves(movesRef.current)); // quietly, in case the tab closes
    return true;
  };

  // Holding a piece: follow the pointer anywhere on screen; let go over the board to place it.
  useEffect(() => {
    if (sel === null) return;
    const move = (e) => {
      const rect = boardRef.current?.getBoundingClientRect() || null;
      // It's a drag only while the button (or finger) is still down after picking up.
      // Only the finger holding the piece moves it: a second finger (turning) doesn't.
      setPtr((p) => (p && p.id != null && p.down !== false && p.touch && e.pointerId !== p.id ? p : { ...p, x: e.clientX, y: e.clientY, rect, touch: e.pointerType !== "mouse", drag: p?.drag || (!!p?.down && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 6), sx: p?.sx ?? e.clientX, sy: p?.sy ?? e.clientY }));
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, [sel]);
  const release = (e) => {
    if (sel === null || !ptr) return;
    // Lifting the turning finger mustn't drop the piece the other one holds.
    if (ptr.touch && ptr.id != null && e && e.pointerId !== ptr.id) return;
    if (ptr.drag && ghost) { if (!place(sel, ghost.r, ghost.c)) { if (ptr.touch) { setSel(null); setPtr(null); } else setPtr((p) => ({ ...p, down: false, drag: false })); } }
    else if (ptr.drag) { if (ptr.touch) { setSel(null); setPtr(null); } else setPtr((p) => ({ ...p, down: false, drag: false })); }
    else setPtr((p) => (p ? { ...p, down: false } : p));
  };
  useEffect(() => {
    if (sel === null) return;
    window.addEventListener("pointerup", release);
    return () => window.removeEventListener("pointerup", release);
  });

  // Turning: R / Q / E, the turn button, or (with a mouse) clicking the piece
  // you already picked. On a touch screen only the turn button turns: a
  // second tap on a piece is usually the start of a drag, not a request.
  const lastSlot = useRef(0); // the piece the turn button turns when none is held
  const turn = (slot, dir = 1) => {
    if (slot === null || slot === undefined) return;
    setRots((rs) => rs.map((x, i) => (i === slot ? (x + dir + 4) % 4 : x)));
    sfx.zgRotate(dir);
  };
  // Keys: 1–3 pick a piece; your rotate keys (Q / E by default) and R turn it;
  // your lock-in key (Space) drops it where the shadow is; Esc puts it down.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (["1", "2", "3"].includes(e.key) && st && !over) { const i = Number(e.key) - 1; lastSlot.current = i; setSel(i); sfx.zgMove(); setPtr((p) => p || null); }
      const a = sprintActionFor(e.key);
      const dir = a === "ccw" ? -1 : a === "cw" ? 1 : 0;
      if (dir && st && !over) { e.preventDefault(); turn(sel ?? 0, dir); if (sel === null) setSel(0); }
      if (a === "place" && st && !over && sel !== null && ghost) { e.preventDefault(); place(sel, ghost.r, ghost.c); }
      if (e.key === "Escape") { setSel(null); setPtr(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pickUp = (slot, e) => {
    if (!st || over) return;
    e.preventDefault();
    lastSlot.current = slot;
    if (sel === slot && e.pointerType === "mouse" && !(ptr && ptr.drag)) { turn(slot); setPtr({ id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, rect: boardRef.current?.getBoundingClientRect() || null, touch: false, drag: false }); return; }
    setSel(slot);
    sfx.zgMove();
    setPtr({ id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, rect: boardRef.current?.getBoundingClientRect() || null, touch: e.pointerType !== "mouse", drag: false, down: true });
  };
  // Leave: signed in, the game is kept on the server to come back to;
  // otherwise it's gone, so ask first.
  const [confirmLeave, setConfirmLeave] = useState(false);
  const leave = () => {
    if (!st || over) return;
    if (game.official) {
      if (st.moves) net.marathonSave(game.seed, encodeMoves(movesRef.current));
      onExit();
    } else setConfirmLeave(true);
  };
  const onBoardDown = (e) => {
    if (sel === null || !ghost) return;
    if (ptr && !ptr.drag) { e.preventDefault(); place(sel, ghost.r, ghost.c); }
  };

  if (showEnd && st) {
    const newBest = st.score > 0 && st.score >= best && (!result || result.newBest !== false);
    const note = [
      `${st.lines} lines · level ${mLevelOf(st.lines)}`,
      game.official ? (result ? (result.saved ? "saved to T-Terminal" : result.error || "not saved") : "saving…") : "log in to post high scores",
    ].join(" · ");
    return (
      <EndScreen verdict={newBest ? "NEW BEST" : "GAME OVER"} ink={newBest ? GOLD : UI.text} note={note}
        left={{ name: "SCORE", score: st.score, ink: "var(--tb-you)" }} right={{ name: "BEST", score: Math.max(best, st.score), ink: GOLD }}
        actions={[{ label: "MENU", onClick: () => onExit() }, { label: "AGAIN", onClick: () => onExit("again"), main: true }]} />
    );
  }

  // Only squares actually on the board: one off the edge mustn't reappear on the far side.
  const ghostKeys = new Set((ghost?.cells || []).filter(([r, c]) => r >= 0 && c >= 0 && r < M_SIZE && c < M_SIZE).map(([r, c]) => r * M_SIZE + c));
  const tray = st && (
    <div className={`flex ${compact ? "flex-row" : "flex-col"} items-center`} style={{ gap: 3 * P, ...(compact ? { width: boardW, justifyContent: "center" } : null) }}>
      <div className={`flex ${compact ? "flex-row" : "flex-col"}`} style={{ gap: 3 * P }}>
        {st.hand.map((id, i) => {
          const can = mFitsAnywhere(st.board, id);
          const held = sel === i;
          return (
            <button key={i} aria-label={`Piece ${i + 1}${can ? "" : " (doesn't fit)"}`} onPointerDown={(e) => pickUp(i, e)}
              className="relative flex items-center justify-center" style={{ width: slotPx, height: slotPx, touchAction: "none", ...glass(held ? UI.text : UI.line), opacity: over ? 0.5 : 1 }}>
              <span style={{ opacity: held && ptr?.drag ? 0.45 : 1, display: "flex" }}><MPiece id={id} rot={rots[i]} cell={trayCell} gap={P} ink={M_INK[id]} faint={!can} /></span>
              {!compact && <span className="absolute tb-t" style={{ left: 2 * P, top: P, color: UI.dim, opacity: 0.6 }}>{i + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
  // The turn button acts the moment it's pressed (not on release), so a
  // second finger can turn the piece the first one is dragging.
  const onTurnPress = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (over || !st) return;
    const slot = sel ?? lastSlot.current;
    if (sel === null) setSel(slot);
    turn(slot);
  };
  // Phone: a big TURN pad across the bottom, for the thumb that isn't dragging.
  const turnPad = st && compact && (
    <button aria-label="Turn piece" onPointerDown={onTurnPress} disabled={over}
      className="tb-t flex items-center justify-center gap-2 select-none disabled:opacity-35"
      style={{ flex: 1, height: railD * P * 1.5, touchAction: "none", ...skFill(UI.text), color: UI.text }}>
      <RotateCw /> TURN
    </button>
  );
  // Turn, leave and forfeit: a row at the bottom right, under the board.
  const controls = st && (
    <div className="flex items-center shrink-0" style={{ gap: 3 * P }}>
      {!compact && <Bubble w={railD} h={railD} label="Turn piece (R)" onPointerDown={onTurnPress} disabled={over}><RotateCw /></Bubble>}
      <Bubble w={railD} h={railD} label={game?.official ? "Leave (saved)" : "Leave"} onClick={leave} disabled={over}><LogOut /></Bubble>
      <ForfeitButton compact={compact} disabled={over} onConfirm={() => { sfx.zgTopOut(); finish("forfeit", st); }} />
    </div>
  );

  return (
    <div className="tb-screen tb-safe w-full flex flex-col font-mono select-none" style={{ color: UI.text, ...(compact ? { touchAction: "none" } : null) }}>
      <Countdown goAt={goAt} />
      <div className="tb-col relative flex-1 min-h-0 flex flex-col w-full mx-auto px-3" style={{ maxWidth: PHONE_W }}>
        <div ref={stageRef} className="flex-1 min-h-0 flex flex-col items-center">
          <div style={{ flex: 1, minHeight: 4 * P }} />
          <GameTitle mode="MARATHON" />
          <div style={{ flex: 1, minHeight: 4 * P }} />
          {st && (
            <div className="flex flex-col items-center" style={{ gap: 3 * P }}>
              {/* The high score on top, like the scores in a match. */}
              <div className="flex items-end justify-between tb-t" style={{ width: compact ? boardW : boardW + slotPx + 3 * P, gap: 3 * P }}>
                <div className="flex flex-col"><span style={{ color: UI.dim }}>SCORE</span><span className="tb-b tabular-nums" style={{ color: "var(--tb-you)" }}>{st.score.toLocaleString("en-US")}</span></div>
                <div className="flex flex-col items-center">
                  <span className="whitespace-nowrap" style={{ color: UI.text }}>LEVEL {mLevelOf(st.lines)}{mLevelOf(st.lines) > 1 && <span style={{ color: GOLD }}> ×{(1 + M_TUNING.levelBonus * (mLevelOf(st.lines) - 1)).toFixed(1)}</span>}</span>
                  {/* Always a near goal in view. */}
                  <span className="tabular-nums whitespace-nowrap" style={{ color: UI.dim }}>{compact ? "" : "NEXT IN "}{M_TUNING.levelLines - (st.lines % M_TUNING.levelLines)} {M_TUNING.levelLines - (st.lines % M_TUNING.levelLines) === 1 ? "LINE" : "LINES"}{compact ? " TO GO" : ""}</span>
                </div>
                <div className="flex flex-col items-end"><span style={{ color: UI.dim }}>BEST</span><span className="tb-b tabular-nums" style={{ color: GOLD }}>{Math.max(best, st.score).toLocaleString("en-US")}</span></div>
              </div>
              <div className={`flex ${compact ? "flex-col" : "flex-row"} items-start`} style={{ gap: 4 * P }}>
                <div className="relative" style={{ width: boardW, height: boardW }}>
                  <div ref={boardRef} onPointerDown={onBoardDown} style={{ display: "grid", gridTemplateColumns: `repeat(${M_SIZE}, ${cell}px)`, gap: g, touchAction: "none" }}>
                    {st.board.map((row, r) => row.map((v, c) => {
                      const k = r * M_SIZE + c, gh = ghostKeys.has(k);
                      return (
                        <div key={k} className={v !== null ? "tb-drop" : undefined} style={{ position: "relative", width: cell, height: cell, clipPath: Math.round(cell / P) >= 9 ? CLIP : CLIP1, ...(v === null ? GLASS : null) }}>
                          {v !== null && <Ink size={cell} color={M_INK[v]} />}
                          {gh && v === null && <div className="absolute inset-0" style={{ opacity: ghost.ok ? 0.55 : 0.6 }}><Ink size={cell} color={ghost.ok ? M_INK[st.hand[sel]] : UI.bad} stroke="ghost" /></div>}
                          {/* Over a placed block: dim the block and draw the ghost on it in red, so the
                              whole shape shows and it's clear it can't go there. */}
                          {gh && v !== null && (
                            <>
                              <div className="absolute inset-0" style={{ background: "rgba(8,6,16,.62)" }} />
                              <div className="absolute inset-0" style={{ opacity: 0.9 }}><Ink size={cell} color={UI.bad} stroke="ghost" /></div>
                            </>
                          )}
                        </div>
                      );
                    }))}
                  </div>
                  {vanish && <VanishLayer key={vanish.key} cleared={vanish.cleared} cell={cell} gap={g} ink={M_INK} />}
                  {flash && (
                    // Phones have the tray right under the board, so the points pop up on the board instead.
                    <div key={flash.key} className="absolute flex pointer-events-none tb-rise"
                      style={compact ? { left: 0, right: 0, bottom: 4 * P, justifyContent: "center", zIndex: 4 } : { left: 0, bottom: -11 * P, zIndex: 4 }}>
                      <span className="tb-t tb-b" style={{ color: GOLD, textShadow: `${P}px ${P}px 0 rgba(0,0,0,.6)`,
                        ...(compact ? { padding: `${P}px ${3 * P}px`, background: "color-mix(in srgb, var(--tb-panel-solid) 82%, transparent)", clipPath: CLIP1 } : null) }}>{flash.text}</span>
                    </div>
                  )}
                  {levelUp && (
                    // LEVEL UP: the board lights up and the new level drops in.
                    <div key={levelUp.key} className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none tb-fade" style={{ zIndex: 5,
                      background: "radial-gradient(closest-side, color-mix(in srgb, var(--tb-special) 30%, transparent), transparent)" }}>
                      <div className="flex flex-col items-center tb-rise" style={{ gap: 2 * P, padding: `${5 * P}px ${7 * P}px`, clipPath: CLIP,
                        background: "color-mix(in srgb, var(--tb-panel-solid) 88%, transparent)", boxShadow: `inset 0 0 0 ${P}px var(--tb-special)` }}>
                        <PixelWord text="LEVEL UP" from="var(--tb-text)" to="var(--tb-special)" />
                        <span className="tb-t" style={{ color: GOLD }}>LEVEL {levelUp.level} · CLEARS ×{(1 + M_TUNING.levelBonus * (levelUp.level - 1)).toFixed(1)}</span>
                      </div>
                    </div>
                  )}
                  {/* The streak steps aside while a clear's points show: on a phone they'd overlap. */}
                  {st.combo > 1 && !over && !flash && (
                    <div className="absolute tb-t" style={{ right: 0, bottom: -11 * P, color: GOLD, opacity: 0.8 }}>STREAK ×{st.combo}</div>
                  )}
                </div>
                {tray}
              </div>
              {compact ? (
                <div className="flex flex-col" style={{ width: boardW, gap: 3 * P, marginTop: 2 * P }}>
                  {over && <div className="tb-t" style={{ color: UI.dim }}>NO ROOM LEFT</div>}
                  <div className="flex items-center" style={{ gap: 3 * P }}>{turnPad}{controls}</div>
                </div>
              ) : (
                <div className="flex items-center justify-between" style={{ width: boardW + slotPx + 3 * P, gap: 4 * P, marginTop: 2 * P }}>
                  <div className="tb-t min-w-0" style={{ color: UI.dim }}>{over ? "NO ROOM LEFT" : ""}</div>
                  {controls}
                </div>
              )}
            </div>
          )}
          <div style={{ flex: 2, minHeight: 4 * P }} />
        </div>
      </div>
      {confirmLeave && (
        <Popup title="LEAVE?" onClose={() => setConfirmLeave(false)} maxW={330}>
          <div className="pt-4 pb-1">
            <div className="tb-t mb-5" style={{ color: UI.dim }}>Only signed-in games are saved to come back to. This one will be lost.</div>
            <div className="flex gap-2">
              <button onClick={() => setConfirmLeave(false)} className="flex-1 tb-t" style={{ height: 44, ...sk(UI.line), color: UI.dim }}>KEEP PLAYING</button>
              <button onClick={() => { setConfirmLeave(false); onExit(); }} className="flex-1 tb-t" style={{ height: 44, ...skFill(UI.text), color: UI.bad }}>LEAVE</button>
            </div>
          </div>
        </Popup>
      )}
      {game?.resumedAt && st && st.moves === game.resumedAt && !over && (
        <div className="fixed left-1/2 tb-t tb-fade pointer-events-none" style={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)", transform: "translateX(-50%)", color: GOLD, zIndex: 20 }}>
          WELCOME BACK · RESUMED AT {st.score.toLocaleString("en-US")}
        </div>
      )}
      {/* The piece in hand follows the pointer while dragging. */}
      {st && sel !== null && ptr?.drag && (
        <div className="fixed pointer-events-none" style={{ left: ptr.x, top: ptr.y - (ptr.touch ? 3 * cell : 0), transform: "translate(-50%, -50%)", zIndex: 50, opacity: ghost?.ok ? 0.35 : 0.85 }}>
          <MPiece id={st.hand[sel]} rot={rots[sel]} cell={cell} gap={g} ink={M_INK[st.hand[sel]]} />
        </div>
      )}
    </div>
  );
}

/* ============================================================
   SPRINT — 40 lines, keyboard only, against the clock
   ============================================================ */
const S_INK = ["#6FD3E0", "#EAD6A4", "#B4A3EE", "#A3D98C", "#E88FB4", "#6FA8FF", "#F2B880"]; // I O T S Z J L
// Tetromino colours plus junk (grey), indexed by any piece id (for the clear animation).
const S_INK_ALL = new Proxy(S_INK, { get: (t, k) => (Number(k) >= 100 ? "#8E8A99" : t[k]) });
const sprintBest = { get: () => Number(store.get("tb:sprintBest")) || 0, set: (ms) => store.set("tb:sprintBest", String(ms)) };
const comboMultOf = (c) => { const m = sComboMult(c); return Number.isInteger(m) ? m : m.toFixed(1); };
const ultraBest = { get: () => Number(store.get("tb:ultraBest")) || 0, set: (n) => store.set("tb:ultraBest", String(n)) };
const fmtClock = (ms) => {
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), cs = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};

/** A tetromino in its spawn shape, small: for the hand and the forecast. */
function SPiece({ id, cell, gap }) {
  const s = sShapeOf(id, 0);
  return (
    <div className="relative" style={{ width: s.w * cell + (s.w - 1) * gap, height: s.h * cell + (s.h - 1) * gap }}>
      {s.cells.map(([r, c]) => (
        <div key={`${r},${c}`} className="absolute" style={{ left: c * (cell + gap), top: r * (cell + gap) }}><Ink size={cell} color={S_INK_ALL[id]} /></div>
      ))}
    </div>
  );
}

/** Sprint's controls, edited in the game: click an action, press its new key. */
const bindLabel = (k) => (!k ? "—" : mouseLabel(k) || keyLabel(k));

/** Sprint and Ultra controls, in Settings: click an action, then press a key or a mouse button. */
function SprintControlsSection() {
  const P = usePx();
  const keys = useSyncExternalStore(subscribeSprintKeys, getSprintKeys);
  const [listening, setListening] = useState(null);
  useEffect(() => {
    if (!listening) return undefined;
    const bind = (k) => { setSprintKey(listening, k); setListening(null); };
    const onKey = (e) => { e.preventDefault(); e.stopPropagation(); if (e.key !== "Tab") bind(e.key); };
    // Mouse buttons bind too; the click that started listening has already finished.
    const onMouse = (e) => { e.preventDefault(); e.stopPropagation(); bind(mouseName(e.button)); };
    const noMenu = (e) => e.preventDefault();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    window.addEventListener("contextmenu", noMenu, true);
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("mousedown", onMouse, true); window.removeEventListener("contextmenu", noMenu, true); };
  }, [listening]);
  return (
    <div className="flex flex-col" style={{ gap: P }}>
      <div className="flex items-center justify-between">
        <span className="tb-t">SPRINT / ULTRA</span>
        <button onClick={() => { resetSprintKeys(); setListening(null); }} className="tb-t py-1" style={{ color: UI.dim }}>RESET</button>
      </div>
      <div className="grid grid-cols-2 gap-x-4">
        {SPRINT_ACTIONS.map((a) => {
          const on = listening === a.id;
          return (
            <div key={a.id} className="flex items-center justify-between gap-2 py-1" style={RULE_BELOW}>
              <span className="tb-t" style={{ color: UI.dim }}>{a.label}</span>
              <button onClick={() => setListening(on ? null : a.id)} className={`tb-t ${on ? "tb-pulse" : ""}`} aria-label={`${a.label}: ${keys[a.id] ? bindLabel(keys[a.id]) : "unbound"}`}
                style={{ minWidth: 52, height: 28, padding: "0 6px", ...(on ? skFill(UI.text) : sk(UI.line)), color: keys[a.id] ? UI.text : UI.bad }}>
                {on ? "…" : bindLabel(keys[a.id])}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A copy of a Sprint game to change (the bag's random source is shared: it only moves forward). */
const cloneSprint = (st) => ({ ...st, board: st.board.map((row) => row.slice()), hand: st.hand.slice(), bag: st.bag.slice() });
// A piece is always in play: the first of your two, in the middle, from the start.
// A run: its seed (from the server when you're signed in, so it can be ranked) and every placement, timed.
const freshSprint = (ultra = false, seed = newSprintSeed(), official = false) => {
  const st = newSprint(seed, ultra ? Infinity : S_GOAL);
  return { st, seed, official, moves: [], act: sSpawn(st, 0), startAt: 0, endAt: 0, result: null, newBest: false, vanish: null, pop: null };
};
const canRank = () => net.status === "online" && net.auth === "authed" && !!net.profile?.emailVerified;

/** SPRINT (40 lines, fastest time) and ULTRA (2 minutes, highest score): same board, same controls. */
function SprintGame({ onExit, ultra = false }) {
  const P = usePx();
  const [stageRef, stage] = useSize();
  const keys = useSyncExternalStore(subscribeSprintKeys, getSprintKeys);
  // In on the tide, no countdown: the clock starts on your first move.
  const [r, setRun] = useState(() => freshSprint(ultra));
  // Key handlers read and write this copy at once, so two presses in one frame both count.
  const live = useRef(r);
  const commit = useCallback((next) => { live.current = next; setRun(next); }, []);
  const record = ultra ? ultraBest : sprintBest;
  const [best, setBest] = useState(() => record.get());
  const [clock, setClock] = useState(0);
  // A finished run: a beat, then the end screen.
  const [showEnd, setShowEnd] = useState(false);

  // The clock: ticks every frame while a run is going.
  useEffect(() => {
    let raf;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const c = live.current, t = performance.now();
      if (!c.startAt && !c.result && c.goAt && t >= c.goAt) { commit({ ...c, startAt: c.goAt }); return; }
      if (c.startAt && !c.endAt) setClock(t);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [commit]);

  const mode = ultra ? "ultra" : "sprint";
  const [ranked, setRanked] = useState(null); // the server's answer about the last run
  const askSeed = useCallback(() => { if (canRank()) net.soloStart(mode); }, [mode]);
  // A seed from the server replaces the local one, as long as the run hasn't started.
  useEffect(() => net.on("soloSeed", (m) => {
    const c = live.current;
    if (m.mode === mode && !c.startAt && !c.result) commit({ ...freshSprint(ultra, m.seed, true), goAt: c.goAt });
  }), [mode, ultra, commit]);
  useEffect(() => net.on("soloResult", (m) => setRanked(m)), []);
  useEffect(() => { askSeed(); }, [askSeed]);
  const retry = useCallback(() => { setRanked(null); setShowEnd(false); commit(freshSprint(ultra)); askSeed(); sfx.zgMove(); }, [commit, ultra, askSeed]);
  const finish = useCallback((cur, result) => {
    const endAt = ultra && result === "time" ? cur.startAt + S_ULTRA_MS : performance.now();
    let newBest = false;
    if (!ultra && result === "done") {
      const ms = Math.round(endAt - cur.startAt);
      const pb = sprintBest.get();
      if (!pb || ms < pb) { sprintBest.set(ms); setBest(ms); newBest = true; }
    }
    // Ultra: the score counts when time runs out or the board fills, not on a forfeit.
    if (ultra && result !== "forfeit" && cur.st.score > ultraBest.get()) { ultraBest.set(cur.st.score); setBest(cur.st.score); newBest = true; }
    if (result === "forfeit") sfx.zgTopOut(); else sfx.zgFinish();
    // A finished run is kept as a replay here, and sent to be ranked if it can be.
    const counts = ultra ? result !== "forfeit" : result === "done";
    if (counts && cur.moves.length) {
      replays.save({ kind: mode, seed: cur.seed, moves: cur.moves, date: Date.now(), name: net.profile?.name || "YOU",
        result: ultra ? { score: cur.st.score, lines: cur.st.lines } : { ms: Math.round(endAt - cur.startAt), pieces: cur.st.pieces } });
      if (cur.official) net.soloEnd(mode, cur.seed, cur.moves);
    }
    commit({ ...cur, endAt, result, newBest, act: null });
  }, [commit, ultra, mode]);
  useEffect(() => {
    if (!r.result) return undefined;
    const t = setTimeout(() => { if (live.current.result) setShowEnd(true); }, r.result === "forfeit" ? 0 : 600);
    return () => clearTimeout(t);
  }, [r.result]);
  // Ultra: two minutes, then it's over.
  useEffect(() => {
    if (!ultra || !r.startAt || r.endAt) return undefined;
    const t = setTimeout(() => { const c = live.current; if (c.startAt && !c.endAt) finish(c, "time"); }, Math.max(0, r.startAt + S_ULTRA_MS - performance.now()));
    return () => clearTimeout(t);
  }, [ultra, r.startAt, r.endAt, finish]);

  // The piece follows the cursor, always wholly on the board, as near the
  // cursor as it can be (past an edge it sits against that edge).
  const boardEl = useRef(null);
  const mouse = useRef(null); // the last cursor position, { x, y }
  const toMouse = useCallback((a) => {
    const el = boardEl.current, m = mouse.current;
    if (!a || !el || !m) return a;
    const rect = el.getBoundingClientRect();
    const step = rect.width / S_SIZE;
    return sAt(a, (m.y - rect.top) / step, (m.x - rect.left) / step);
  }, []);
  // Places the piece in play; the same slot comes straight back with the forecast piece, at the cursor.
  const placeNow = useCallback(() => {
    let cur = live.current;
    if (cur.result || !cur.act) return;
    if (!cur.startAt) cur = { ...cur, startAt: performance.now() };
    if (!sCanPlace(cur.st, cur.act)) { sfx.zgGarbageIn(1); return; }
    const st = cloneSprint(cur.st);
    const slot = cur.act.slot;
    cur = { ...cur, moves: [...cur.moves, sRecordMove(cur.act, performance.now() - cur.startAt)] };
    sPlace(st, cur.act);
    const L = st.last;
    placeSound(L);
    let vanish = cur.vanish, pop = cur.pop;
    if (L.lines) {
      vanish = { cleared: L.cleared, key: st.pieces };
      if (ultra) pop = { text: `+${L.points.toLocaleString("en-US")}${L.combo > 1 ? ` · COMBO ×${comboMultOf(L.combo)}` : ""}`, key: st.pieces };
      setTimeout(() => { const c = live.current; if (c.vanish && c.vanish.key === st.pieces) commit({ ...c, vanish: null, pop: c.pop && c.pop.key === st.pieces ? null : c.pop }); }, ultra ? 1100 : 650);
    }
    const act = st.over ? null : toMouse(sSpawn(st, slot));
    const next = { ...cur, st, act, vanish, pop };
    if (st.over) finish(next, st.won ? "done" : "stuck"); else commit(next);
  }, [commit, finish, toMouse, ultra]);

  // One place for every action, from a key or a mouse button.
  const act = useCallback((a) => {
    let cur = live.current;
    if (a === "retry") { retry(); return; }
    if (cur.result) return;
    if (a === "forfeit") { finish(cur, "forfeit"); return; }
    if (!cur.act) return;
    if (!cur.startAt) cur = { ...cur, startAt: performance.now() }; // the clock starts on your first action
    if (a === "swap") { commit({ ...cur, act: toMouse(sSpawn(cur.st, 1 - cur.act.slot)) }); sfx.zgHold(); return; }
    if (a === "cw" || a === "ccw" || a === "r180") {
      const dir = a === "cw" ? 1 : a === "ccw" ? -1 : 2;
      commit({ ...cur, act: toMouse(sTurn(cur.act, dir)) });
      sfx.zgRotate(dir === -1 ? -1 : 1);
      return;
    }
    if (a === "place") { live.current = cur; placeNow(); }
  }, [retry, finish, commit, toMouse, placeNow]);

  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const a = sprintActionFor(e.key);
      if (!a) return;
      e.preventDefault();
      if (!e.repeat) act(a);
    };
    const onMove = (e) => {
      mouse.current = { x: e.clientX, y: e.clientY };
      const cur = live.current;
      if (!cur.act || cur.result) return;
      const a = toMouse(cur.act);
      if (a.cr !== cur.act.cr || a.cc !== cur.act.cc) commit({ ...cur, act: a });
    };
    const onDown = (e) => {
      if (e.target instanceof Element && e.target.closest("button, a, input, [role=dialog]")) return;
      const a = sprintActionFor(mouseName(e.button)) || (e.button === 0 ? "place" : null);
      if (!a) return;
      e.preventDefault();
      act(a);
    };
    const noMenu = (e) => e.preventDefault(); // right click is a game button here, not the browser menu
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("contextmenu", noMenu);
    return () => {
      window.removeEventListener("keydown", onKey); window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown); window.removeEventListener("contextmenu", noMenu);
    };
  }, [act, toMouse, commit]);

  const st = r.st;
  const ms = r.startAt ? Math.max(0, (r.endAt || clock) - r.startAt) : 0;
  const left = Math.max(0, S_ULTRA_MS - ms);
  const pps = ms > 0 ? st.pieces / (ms / 1000) : 0;
  const vanish = r.vanish;
  const railD = useBubble(false);
  const keyOf = (id) => bindLabel(keys[id]);

  // The board in the middle, as big as fits, the timer above it and the
  // score and lines under it. Left: your first piece, then the other stats.
  // Right: your second piece, then the next three as plain colour squares.
  const g = P;
  const availH = stage.h - (TITLE_H + 12) * P - 60;

  // Sized as a 10×10 board would be, then shared among 8 squares: the board stays the same size on screen.
  const cell10 = Math.max(4 * P, Math.min(24 * P, Math.floor(Math.min((stage.w - 12 * P) / 15.8, availH / 12.2) / P) * P));
  const cell = Math.floor((10 * cell10 + 2 * g) / S_SIZE / P) * P;
  const boardW = cell * S_SIZE + g * (S_SIZE - 1);
  const half = Math.max(P, Math.floor((cell + g) / 2 / P) * P - P);
  const colW = Math.round(cell * 2.3);
  const boxH = Math.round(cell * 1.4);
  const actCells = r.act ? sCellsOf(r.act) : [];
  const actKeys = new Set(actCells.map(([a, b]) => a * S_SIZE + b));
  const legal = r.act ? sCanPlace(st, r.act) : false;
  const fullW = boardW + 2 * colW + 12 * P;
  const stat = (label, value, ink = UI.text) => (
    <div className="flex flex-col" style={{ gap: P }}><span style={{ color: UI.dim }}>{label}</span><span className="tb-b tabular-nums" style={{ color: ink }}>{value}</span></div>
  );
  const handBox = (i) => {
    const id = st.hand[i], picked = r.act && r.act.slot === i;
    return (
      <div role="img" aria-label={`Piece ${i + 1}: ${S_NAMES[id]}${picked ? " (in play)" : ""}`} className="flex items-center justify-center"
        style={{ height: boxH, ...glass(picked ? UI.text : UI.line), opacity: picked ? 1 : 0.7 }}>
        <SPiece id={id} cell={half} gap={P} />
      </div>
    );
  };
  const sq = cell; // the forecast squares are full size

  if (showEnd && r.result) {
    const good = r.newBest || r.result === "done" || r.result === "time";
    const bestText = best ? (ultra ? best.toLocaleString("en-US") : fmtClock(best)) : "—";
    const counts = ultra ? r.result !== "forfeit" : r.result === "done";
    return (
      <EndScreen
        verdict={r.newBest ? "NEW BEST" : r.result === "done" ? "FINISHED" : r.result === "time" ? "TIME UP" : r.result === "stuck" ? "NO ROOM" : "FORFEIT"}
        ink={good ? GOLD : UI.bad} sound={good ? "win" : "lose"} compare={false}
        note={`${st.lines} lines · ${st.pieces} pieces · ${pps.toFixed(2)} PPS`}
        left={ultra ? { name: "SCORE", score: st.score.toLocaleString("en-US"), ink: "var(--tb-you)", won: r.newBest }
          : { name: r.result === "done" ? "TIME" : "LINES", score: r.result === "done" ? fmtClock(r.endAt - r.startAt) : `${Math.min(st.lines, S_GOAL)}/${S_GOAL}`, ink: "var(--tb-you)", won: r.newBest }}
        right={{ name: "BEST", score: bestText, ink: GOLD }}
        actions={[{ label: "MENU", onClick: onExit }, { label: `RETRY (${keyOf("retry")})`, onClick: retry, main: true }]}>
        {/* Whether the run went on T-Terminal. */}
        {counts && (
          <div className="tb-t tb-rise" style={{ color: ranked?.saved ? UI.good : ranked?.error ? UI.bad : UI.dim, animationDelay: "200ms" }}>
            {!r.official ? "sign in to rank your runs on T-Terminal"
              : !ranked ? "checking…"
              : ranked.error ? ranked.error
              : ranked.newBest ? "new personal best on T-Terminal" : "checked · saved to your record"}
          </div>
        )}
      </EndScreen>
    );
  }

  return (
    <div className="tb-screen tb-safe w-full flex flex-col font-mono select-none" style={{ color: UI.text, cursor: "crosshair" }}>
      <div ref={stageRef} className="relative flex-1 min-h-0 flex flex-col items-center w-full mx-auto px-3" style={{ maxWidth: 1600 }}>
        <div style={{ flex: 1, minHeight: 2 * P }} />
        <GameTitle mode={ultra ? "ULTRA" : "SPRINT"} />
        <div style={{ flex: 1, minHeight: 2 * P }} />
        <div className="flex items-start" style={{ gap: 6 * P }}>
          <div className="flex flex-col tb-t" style={{ width: colW, gap: 5 * P, marginTop: cell }}>
            {handBox(0)}
            <div className="flex flex-col" style={{ gap: 4 * P, marginTop: cell }}>
              {ultra && stat("COMBO", st.combo > 1 ? `×${comboMultOf(st.combo)}` : "—", st.combo > 1 ? GOLD : UI.dim)}
              {stat("PIECES", st.pieces)}
              {stat("PPS", pps.toFixed(2))}
              {stat("BEST", best ? (ultra ? best.toLocaleString("en-US") : fmtClock(best)) : "—", GOLD)}
            </div>
          </div>
          <div className="flex flex-col items-center" style={{ gap: 2 * P }}>
            {/* The clock, over the board. */}
            <span className="tb-t tb-b tabular-nums" style={{ height: cell - 2 * P, display: "flex", alignItems: "center", fontSize: "1.4em",
              color: ultra && left < 10000 ? UI.bad : "var(--tb-you)" }}>{fmtClock(ultra ? left : ms)}</span>
            <div ref={boardEl} className="relative" style={{ width: boardW, height: boardW }}>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${S_SIZE}, ${cell}px)`, gap: g }}>
                {st.board.map((row, ri) => row.map((v, ci) => {
                  const k = ri * S_SIZE + ci, on = actKeys.has(k);
                  return (
                    <div key={k} data-v={v ?? ""} style={{ position: "relative", width: cell, height: cell, clipPath: Math.round(cell / P) >= 9 ? CLIP : CLIP1, ...(v === null ? GLASS : null) }}>
                      {v !== null && <Ink size={cell} color={S_INK[v]} />}
                      {on && v === null && <div className="absolute inset-0" style={{ opacity: legal ? 0.9 : 0.6 }}><Ink size={cell} color={legal ? S_INK[r.act.id] : UI.bad} {...(legal ? null : { stroke: "ghost" })} /></div>}
                      {on && v !== null && (
                        <>
                          <div className="absolute inset-0" style={{ background: "rgba(8,6,16,.62)" }} />
                          <div className="absolute inset-0" style={{ opacity: 0.9 }}><Ink size={cell} color={UI.bad} stroke="ghost" /></div>
                        </>
                      )}
                    </div>
                  );
                }))}
              </div>
              {vanish && <VanishLayer key={vanish.key} cleared={vanish.cleared} cell={cell} gap={g} ink={S_INK} />}
              {!r.startAt && !r.result && (
                <div className="absolute inset-x-0 flex justify-center pointer-events-none" style={{ top: 2 * P }}>
                  <span className="tb-t" style={{ color: UI.text, padding: `${P}px ${3 * P}px`, background: "color-mix(in srgb, var(--tb-panel-solid) 80%, transparent)" }}>
                    {ultra ? "2 MINUTES · THE CLOCK STARTS ON YOUR FIRST MOVE" : "THE CLOCK STARTS ON YOUR FIRST MOVE"}
                  </span>
                </div>
              )}
              {r.pop && (
                <div key={r.pop.key} className="absolute flex justify-center pointer-events-none tb-rise" style={{ left: 0, right: 0, bottom: 4 * P, zIndex: 4 }}>
                  <span className="tb-t tb-b" style={{ color: GOLD, padding: `${P}px ${3 * P}px`, background: "color-mix(in srgb, var(--tb-panel-solid) 82%, transparent)", clipPath: CLIP1, textShadow: `${P}px ${P}px 0 rgba(0,0,0,.6)` }}>{r.pop.text}</span>
                </div>
              )}
            </div>
            {/* Score and lines, under the board. */}
            <div className="flex justify-center tb-t" style={{ gap: 10 * P, marginTop: 2 * P }}>
              {ultra && <div className="flex flex-col items-center" style={{ gap: P }}><span style={{ color: UI.dim }}>SCORE</span><span className="tb-b tabular-nums">{st.score.toLocaleString("en-US")}</span></div>}
              <div className="flex flex-col items-center" style={{ gap: P }}><span style={{ color: UI.dim }}>LINES</span><span className="tb-b tabular-nums">{ultra ? st.lines : `${Math.min(st.lines, S_GOAL)} / ${S_GOAL}`}</span></div>
            </div>
          </div>
          <div className="flex flex-col items-start" style={{ width: colW, gap: 5 * P, marginTop: cell }}>
            <div className="w-full">{handBox(1)}</div>
            {/* The next five: just their colours, in one narrow strip against the board. */}
            <div aria-label="Next pieces" className="flex flex-col items-center" style={{ gap: 2 * P, padding: `${3 * P}px ${3 * P}px`, ...glass(UI.line) }}>
              {st.queue.map((id, i) => (
                <div key={i} role="img" aria-label={`Next ${i + 1}: ${S_NAMES[id]}`} style={{ opacity: i ? Math.max(0.45, 0.85 - i * 0.1) : 1 }}>
                  <Ink size={sq} color={S_INK[id]} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end" style={{ width: fullW, gap: 3 * P, marginTop: P }}>
          <Bubble w={railD} h={railD} label={`Retry (${keyOf("retry")})`} onClick={retry}><RefreshCw /></Bubble>
          {r.result
            ? <Bubble w={railD} h={railD} label="Menu" onClick={onExit}><LogOut /></Bubble>
            : <ForfeitButton disabled={!!r.result} onConfirm={() => finish(live.current, "forfeit")} />}
        </div>
        <div style={{ flex: 2, minHeight: 4 * P }} />
      </div>
    </div>
  );
}


/* ============================================================
   BLITZ 1v1 — two boards side by side; spikes send junk pieces
   ============================================================ */
const JUNK_INK = "#8E8A99";
// A square lit red by the opponent's lines: dark red, a pixel lighter along the top.
const RED_SQ = { background: "#5A1622", boxShadow: "inset 0 var(--p) 0 #7A2330, inset 0 calc(var(--p) * -1) 0 #3A0C14" };
const blitzName = (id) => (sIsJunk(id) ? `junk ${sJunkLevel(id)}` : S_NAMES[id]);
const cloneSt = (st) => ({ ...st, board: st.board.map((row) => row.slice()), hand: st.hand.slice(), queue: st.queue.slice(), bag: st.bag ? st.bag.slice() : [] });

/** The sound of your own placement: a drop, and a clear that climbs with the combo. */
function placeSound(L) {
  sfx.zgDrop();
  if (L.lines) sfx.zgClear({ lines: L.lines, combo: Math.max(0, L.combo - 1), allClear: L.allClear });
}

/**
 * RANKED BLITZ: your board and your opponent's, side by side. The server
 * checks every placement and times every spike; your board updates at once
 * and is corrected by the server's copy if they ever disagree.
 */
function BlitzGame({ onExit, colors, onRequeue }) {
  const P = usePx();
  const railD = useBubble(false);
  const [stageRef, stage] = useSize();
  const keys = useSyncExternalStore(subscribeSprintKeys, getSprintKeys);
  // Both sides start from the same seed, so they get the same pieces.
  const fresh = (seed, startIn) => {
    const me = newSprint(seed, Infinity), bot = newSprint(seed, Infinity);
    return { seed, me, bot, act: sSpawn(me, 0), startAt: performance.now() + startIn, result: null, red: { me: 0, bot: 0 }, redFlash: { me: 0, bot: 0 }, reason: null, sent: { me: 0, bot: 0 }, flash: null, vanish: { me: null, bot: null }, ratings: null };
  };
  const joining = () => { const b = net.blitz; return b && !b.over && b.seed != null ? b : null; };
  const [g, setG] = useState(() => { const b = joining(); return b ? fresh(b.seed, Math.max(0, b.countdown - (Date.now() - b.got))) : null; });
  const live = useRef(g);
  const commit = useCallback((next) => { live.current = next; setG(next); }, []);
  const [now, setNow] = useState(() => performance.now());
  const [match, setMatch] = useState(joining);
  const [showEnd, setShowEnd] = useState(false);
  const boardEl = useRef(null);
  const mouse = useRef(null);
  const toMouse = useCallback((a) => {
    const el = boardEl.current, m = mouse.current;
    if (!a || !el || !m) return a;
    const rect = el.getBoundingClientRect(), step = rect.width / S_SIZE;
    return sAt(a, (m.y - rect.top) / step, (m.x - rect.left) / step);
  }, []);
  const playing = (c) => c && !c.result && performance.now() >= c.startAt;
  const oppName = match?.opponent?.name || "OPPONENT";
  const myName = net.profile?.name || "YOU";

  // The server's messages.
  useEffect(() => {
    const offs = [
      net.on("blitzStart", (b) => { setShowEnd(false); commit(fresh(b.seed, b.countdown)); setMatch(b); }),
      net.on("blitz", (b) => setMatch(b)),
      net.on("blitzState", (m) => {
        const c = live.current; if (!c || !net.blitz) return;
        if (m.side === net.blitz.you) {
          // The server's copy of your board: taken when it has seen as many placements as you've made.
          const red = { ...c.red, me: m.red || 0 }, redFlash = { ...c.redFlash, me: m.flash ? 1 : 0 };
          if (m.pieces === c.me.pieces) commit({ ...c, me: { ...c.me, board: m.board, hand: m.hand, queue: m.queue, lines: m.lines }, sent: { ...c.sent, me: m.sent }, red, redFlash });
          else commit({ ...c, sent: { ...c.sent, me: m.sent }, red, redFlash });
        } else {
          commit({ ...c, bot: { ...c.bot, board: m.board, hand: m.hand, queue: m.queue, pieces: m.pieces, lines: m.lines, spike: m.spike }, sent: { ...c.sent, bot: m.sent },
            red: { ...c.red, bot: m.red || 0 }, redFlash: { ...c.redFlash, bot: m.flash ? 1 : 0 } });
        }
      }),
      net.on("blitzJunk", (m) => {
        const c = live.current; if (!c) return;
        const me = cloneSt(c.me);
        me.queue.splice(Math.max(0, Math.min(me.queue.length, S_FORECAST - (me.pieces - m.at))), 0, S_JUNK + m.level);
        commit({ ...c, me, flash: { who: "me", level: m.level, key: performance.now() } });
        sfx.zgGarbageIn(m.level);
      }),
      net.on("blitzEnd", (m) => {
        const c = live.current; if (!c) return;
        const won = m.winner === m.you;
        const other = m.you === "A" ? "B" : "A";
        // The server's log is the whole match, both sides, timed: that's the replay.
        if (Array.isArray(m.log) && m.log.length) {
          replays.save({ kind: "blitz", seed: m.seed ?? c.seed, moves: m.log, you: m.you, names: { [m.you]: myName, [other]: c.oppName || "OPPONENT" },
            winner: m.winner, ranked: !!m.ratings, date: Date.now(), name: myName, result: { won, sent: m.sent ? [m.sent[m.you], m.sent[other]] : [c.sent.me, c.sent.bot] } });
        }
        if (won) sfx.zgFinish(); else sfx.zgTopOut();
        commit({ ...c, result: won ? "win" : "lose", reason: m.reason, ratings: m.ratings ? m.ratings[m.you] : null, act: null, endedAt: performance.now(),
          sent: m.sent ? { me: m.sent[m.you], bot: m.sent[other] } : c.sent });
      }),
    ];
    return () => { offs.forEach((f) => f()); };
  }, [commit, myName]);
  // The opponent's name, kept with the game for the replay.
  useEffect(() => { if (g && match?.opponent?.name && g.oppName !== match.opponent.name) commit({ ...live.current, oppName: match.opponent.name }); }, [g, match, commit]);

  // A finished game: a moment on the boards, then the end screen.
  const result = g?.result;
  useEffect(() => {
    if (!result) return undefined;
    const t = setTimeout(() => { if (live.current?.result) setShowEnd(true); }, live.current.reason === "forfeit" ? 0 : 900);
    return () => clearTimeout(t);
  }, [result]);

  // A placement on your side: clears light the opponent's red (the server sends the spikes).
  const placeMine = useCallback((c, a) => {
    const st = cloneSt(c.me);
    const t = performance.now();
    if (!sPlace(st, a)) return null;
    const L = st.last;
    if (L.lines) sNoteClear(st, L.lines, t, L.allClear, L.id); else sSpikeOnMiss(st);
    const vanish = L.lines ? { ...c.vanish, me: { cleared: L.cleared, key: `me${st.pieces}` } } : c.vanish;
    const red = { ...c.red, me: 0, bot: (c.red.bot || 0) + L.lines }, redFlash = { ...c.redFlash, me: 0 };
    return { ...c, me: st, vanish, red, redFlash };
  }, []);

  // The clock: the countdown and the PPS readouts.
  useEffect(() => {
    let raf;
    const loop = () => { raf = requestAnimationFrame(loop); setNow(performance.now()); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const act = useCallback((a) => {
    const c = live.current;
    if (a === "retry") { if (!c || c.result) onRequeue(); return; }
    if (a === "forfeit") { if (c && !c.result) net.forfeit(); return; }
    if (!playing(c) || !c.act) return;
    if (a === "swap") { commit({ ...c, act: toMouse(sSpawn(c.me, 1 - c.act.slot)) }); sfx.zgHold(); return; }
    if (a === "cw" || a === "ccw" || a === "r180") { const d = a === "cw" ? 1 : a === "ccw" ? -1 : 2; commit({ ...c, act: toMouse(sTurn(c.act, d)) }); sfx.zgRotate(d); return; }
    if (a === "place") {
      if (!sCanPlace(c.me, c.act)) return;
      const mv = sRecordMove(c.act, 0);
      const n = placeMine(c, c.act);
      if (!n) return;
      net.blitzPlace(mv[1], mv[2], mv[3], mv[4]);
      placeSound(n.me.last);
      commit({ ...n, act: n.me.over ? null : toMouse(sSpawn(n.me, c.act.slot)) });
    }
  }, [commit, placeMine, toMouse, onRequeue]);

  useEffect(() => {
    const onKey = (e) => { const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return; const a = sprintActionFor(e.key); if (!a) return; e.preventDefault(); if (!e.repeat) act(a); };
    const onMove = (e) => {
      mouse.current = { x: e.clientX, y: e.clientY };
      const c = live.current;
      if (!c || !c.act || c.result) return;
      const a = toMouse(c.act);
      if (a.cr !== c.act.cr || a.cc !== c.act.cc) commit({ ...c, act: a });
    };
    const onDown = (e) => {
      if (e.target instanceof Element && e.target.closest("button, a, input, [role=dialog], form")) return;
      const a = sprintActionFor(mouseName(e.button)) || (e.button === 0 ? "place" : null);
      if (!a) return;
      e.preventDefault(); act(a);
    };
    const noMenu = (e) => e.preventDefault();
    window.addEventListener("keydown", onKey); window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown); window.addEventListener("contextmenu", noMenu);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerdown", onDown); window.removeEventListener("contextmenu", noMenu); };
  }, [act, toMouse, commit]);

  const keyOf = (id) => bindLabel(keys[id]);

  if (showEnd && g?.result) {
    const won = g.result === "win";
    const note = g.reason === "red" ? (won ? "their board went red" : "your board went red — keep placing")
      : g.reason === "forfeit" ? (won ? "opponent forfeited" : "you forfeited")
      : g.reason === "left" ? (won ? "opponent left" : "you left")
      : won ? "their pieces ran out of room" : "your pieces ran out of room";
    return (
      <EndScreen verdict={won ? "VICTORY" : "DEFEAT"} ink={won ? colors.you : colors.rival}
        note={`${note} · junk sent`} compare
        left={{ name: "YOU", score: g.sent.me, ink: colors.you }}
        right={{ name: oppName, score: g.sent.bot, ink: colors.rival }}
        actions={[{ label: "MENU", onClick: onExit }, { label: "NEW MATCH", onClick: () => act("retry"), main: true }]}>
        <div className="tb-t tb-rise" style={{ color: UI.dim }}>
          {g.me.pieces} pieces · {g.me.lines} lines · {(g.me.pieces / Math.max(1, ((g.endedAt || now) - g.startAt) / 1000)).toFixed(2)} PPS
        </div>
        {g.ratings && <RatingPanel from={g.ratings.before} to={g.ratings.after} rdFrom={g.ratings.rdBefore} rdTo={g.ratings.rdAfter} />}
      </EndScreen>
    );
  }

  // Sizes: each side has a piece and the stats on the left, the board, a piece
  // and the forecast on the right; the two sides sit side by side.
  const gap = P;
  const colOf = (c) => Math.max(Math.round(c * 2.3), 30 * P);
  const sideOf = (c) => c * S_SIZE + gap * (S_SIZE - 1) + 2 * colOf(c) + 8 * P;
  let cell = Math.max(4 * P, Math.min(14 * P, Math.floor(Math.min((stage.w - 40 * P) / (2 * (S_SIZE + 4.6) + 1.5), (stage.h - (TITLE_H + 34) * P - 70) / (S_SIZE + 2.4)) / P) * P));
  while (cell > 4 * P && 2 * sideOf(cell) + 10 * P > stage.w - 8 * P) cell -= P;
  const boardW = cell * S_SIZE + gap * (S_SIZE - 1);
  const half = Math.max(P, Math.floor((cell + gap) / 2 / P) * P - P);
  const colW = colOf(cell), boxH = Math.round(cell * 1.4);
  const sideW = sideOf(cell);
  const inkOf = (id) => (sIsJunk(id) ? JUNK_INK : S_INK[id]);
  const elapsed = g && now > g.startAt ? (now - g.startAt) / 1000 : 0;

  const panel = (who) => {
    const st = g[who], mine = who === "me";
    const a = mine ? g.act : null;
    const cells = a ? sCellsOf(a) : [];
    const on = new Set(cells.map(([r, c]) => r * S_SIZE + c));
    const legal = a ? sCanPlace(st, a) : false;
    const spiking = st.spike > 0; // a combo is open: its spike goes out when it ends
    const reds = sRedCells(st.board, g.red?.[who] || 0), redFlash = !!g.redFlash?.[who];
    const handBox = (i) => {
      const id = st.hand[i], picked = mine && a && a.slot === i;
      return (
        <div role="img" aria-label={`${who} piece ${i + 1}: ${blitzName(id)}${picked ? " (in play)" : ""}`} className="flex items-center justify-center"
          style={{ height: boxH, ...glass(picked ? UI.text : UI.line), opacity: picked || !mine ? 1 : 0.7 }}>
          <SPiece id={id} cell={sIsJunk(id) ? Math.max(P, Math.floor(half / 2 / P) * P) : half} gap={P} />
        </div>
      );
    };
    const stat = (label, value, ink = UI.text) => (
      <div className="flex flex-col" style={{ gap: P }}><span style={{ color: UI.dim }}>{label}</span><span className="tb-b tabular-nums" style={{ color: ink }}>{value}</span></div>
    );
    const sq = Math.round(cell * 0.8);
    return (
      <div className="flex items-start" style={{ gap: 4 * P, width: sideW }}>
        <div className="flex flex-col tb-t" style={{ width: colW, gap: 5 * P, marginTop: cell }}>
          {handBox(0)}
          <div className="flex flex-col" style={{ gap: 3 * P, marginTop: P * 2 }}>
            {stat("SENT", g.sent[who], spiking ? GOLD : UI.text)}
            {stat("PIECES", st.pieces)}
            {stat("PPS", (elapsed > 0 ? st.pieces / elapsed : 0).toFixed(2))}
            {stat("LINES", st.lines)}
          </div>
        </div>
        <div className="flex flex-col items-center" style={{ gap: 2 * P }}>
          <div className="flex items-center justify-between tb-t" style={{ width: boardW, height: cell - 2 * P }}>
            <span className="truncate" style={{ color: mine ? "var(--tb-you)" : "var(--tb-rival)" }}>{mine ? myName : oppName}</span>
            {spiking ? <span className="tb-b" style={{ color: GOLD }}>SPIKE {st.spike}</span> : null}
          </div>
          <div ref={mine ? boardEl : undefined} className="relative" style={{ width: boardW, height: boardW }}>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${S_SIZE}, ${cell}px)`, gap }}>
              {st.board.map((row, ri) => row.map((v, ci) => {
                const k = ri * S_SIZE + ci, hit = on.has(k);
                return (
                  <div key={k} className={v === null && reds.has(k) && redFlash ? "tb-redflash" : undefined}
                    style={{ position: "relative", width: cell, height: cell, clipPath: Math.round(cell / P) >= 9 ? CLIP : CLIP1, ...(v === null ? (reds.has(k) ? RED_SQ : GLASS) : null) }}>
                    {v !== null && <Ink size={cell} color={inkOf(v)} />}
                    {hit && v === null && <div className="absolute inset-0" style={{ opacity: legal ? 0.9 : 0.6 }}><Ink size={cell} color={legal ? inkOf(a.id) : UI.bad} {...(legal ? null : { stroke: "ghost" })} /></div>}
                    {hit && v !== null && (<><div className="absolute inset-0" style={{ background: "rgba(8,6,16,.62)" }} /><div className="absolute inset-0" style={{ opacity: 0.9 }}><Ink size={cell} color={UI.bad} stroke="ghost" /></div></>)}
                  </div>
                );
              }))}
            </div>
            {g.vanish[who] && <VanishLayer key={g.vanish[who].key} cleared={g.vanish[who].cleared} cell={cell} gap={gap} ink={S_INK_ALL} />}
            {g.flash && g.flash.who === who && now - g.flash.key < 900 && (
              <div className="absolute inset-x-0 flex justify-center pointer-events-none tb-rise" style={{ top: 4 * P, zIndex: 4 }}>
                <span className="tb-t tb-b" style={{ color: UI.bad, padding: `${P}px ${3 * P}px`, background: "color-mix(in srgb, var(--tb-panel-solid) 82%, transparent)", clipPath: CLIP1 }}>+ JUNK {g.flash.level}</span>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col items-start" style={{ width: colW, gap: 5 * P, marginTop: cell }}>
          <div className="w-full">{handBox(1)}</div>
          {/* The forecast: colours in a strip against the board; junk shows grey with its level. */}
          <div aria-label={`${who} forecast`} className="flex flex-col items-center" style={{ gap: 2 * P, padding: 2 * P, ...glass(UI.line) }}>
            {st.queue.slice(0, S_FORECAST + 1).map((id, i) => (
              <div key={i} role="img" aria-label={`${who} next ${i + 1}: ${blitzName(id)}`} className="relative flex items-center justify-center" style={{ opacity: i ? Math.max(0.5, 0.9 - i * 0.08) : 1 }}>
                <Ink size={sq} color={inkOf(id)} />
                {sIsJunk(id) && <span className="absolute tb-t tb-b" style={{ color: UI.text }}>{sJunkLevel(id)}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="tb-screen tb-safe w-full flex flex-col font-mono select-none" style={{ color: UI.text, cursor: g && !g.result ? "crosshair" : undefined }}>
      <div ref={stageRef} className="relative flex-1 min-h-0 flex flex-col items-center w-full mx-auto px-3" style={{ maxWidth: 1600 }}>
        <div style={{ flex: 1, minHeight: 2 * P }} />
        <GameTitle mode="BLITZ" />
        <div style={{ flex: 1, minHeight: 2 * P }} />
        {g ? (
          <div className="flex items-start" style={{ gap: 10 * P }}>
            {panel("me")}
            {panel("bot")}
          </div>
        ) : (
          <div className="flex flex-col items-center tb-t" style={{ gap: 4 * P }}>
            <span className="tb-pulse" style={{ color: UI.dim }}>JOINING THE MATCH…</span>
            <button onClick={onExit} className="tb-t px-4" style={{ height: 38, ...sk(UI.line), color: UI.dim }}>MENU</button>
          </div>
        )}
        <div className="flex items-center justify-end" style={{ width: "100%", maxWidth: 2 * sideW + 10 * P, gap: 3 * P, marginTop: 3 * P }}>
          {g?.result && <Bubble w={railD} h={railD} label={`New match (${keyOf("retry")})`} onClick={() => act("retry")}><RefreshCw /></Bubble>}
          {!g || g.result ? <Bubble w={railD} h={railD} label="Menu" onClick={onExit}><LogOut /></Bubble>
            : <ForfeitButton ranked onConfirm={() => act("forfeit")} />}
        </div>
        <div style={{ flex: 2, minHeight: 2 * P }} />
        {g && !g.result && <Countdown key={g.startAt} goAt={g.startAt} block={false} />}
      </div>
    </div>
  );
}


/* ============================================================
   END SCREEN — shared by ranked results and local matches
   ============================================================ */
/** One side of the final score: name over a big pixel number, in a pane of glass. */
/** One side's result on the end screen: its name small, its number big. The winner's is lit. */
function EndSide({ name, score, ink, won, big = false, align = "center" }) {
  const P = usePx();
  return (
    <div className="flex-1 min-w-0 flex flex-col tb-rise" style={{ alignItems: align === "center" ? "center" : align === "left" ? "flex-start" : "flex-end", gap: 2 * P, opacity: won === false ? 0.6 : 1 }}>
      <div className="tb-t truncate max-w-full" style={{ color: UI.dim, letterSpacing: 2 * P }}>{name}</div>
      <div className="tabular-nums truncate max-w-full" aria-label={`${name}: ${score}`} style={{
        fontFamily: '"Silkscreen", monospace', fontWeight: 700, lineHeight: 1, color: ink,
        fontSize: big ? 22 * P : 13 * P, textShadow: `${P}px ${P}px 0 rgba(0,0,0,.45)${won ? `, 0 0 ${8 * P}px color-mix(in srgb, ${ink} 45%, transparent)` : ""}`,
      }}>{score}</div>
    </div>
  );
}

/**
 * The end of a game, every mode. A big verdict, the result large (one number for a solo run, both sides
 * for a match), the stats as a grid of tiles, then the buttons.
 *   note: "43 lines · 111 pieces · 11.62 PPS" -> tiles (the number first, its label under it)
 */
function EndScreen({ verdict, ink, note, left, right, special = 0, children, actions, sound = null, compare = true }) {
  const P = usePx();
  useEffect(() => {
    const kind = sound || (verdict === "DRAW" || verdict === "GAME OVER" ? "draw" : verdict === "DEFEAT" ? "lose" : "win");
    const t = setTimeout(() => (kind === "lose" ? sfx.zgTopOut() : kind === "draw" ? sfx.zgComboEnd(3) : sfx.zgFinish()), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stats = [
    // "43 lines" or "max combo 3": the number, whichever side it's on, and its label.
    ...(note ? note.split(" · ").map((part) => {
      const t = part.trim(), a = t.match(/^([\d.,:%+]+)\s+(.+)$/), b = t.match(/^(.+?)\s+([\d.,:%+]+)$/);
      return a ? { v: a[1], l: a[2] } : b ? { v: b[2], l: b[1] } : { v: t, l: "" };
    }) : []),
    ...(special > 0 ? [{ v: String(special), l: "special" }] : []),
  ];
  // Who won: the game says so when it knows (a match's result); otherwise the bigger number.
  const leftWon = typeof left.won === "boolean" ? left.won : compare ? left.score > right.score : false;
  const rightWon = typeof right.won === "boolean" ? right.won : compare ? right.score > left.score : false;
  return (
    <div className="tb-screen tb-safe relative w-full flex flex-col items-center justify-center px-6 font-mono" style={{ color: UI.text }}>
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse 60% 55% at 50% 50%, rgba(8,8,14,.62), rgba(8,8,14,.28) 55%, transparent 80%)" }} />
      <Scaled className="relative w-full" style={{ maxWidth: 460 }}>
        <div className="flex flex-col items-center text-center" style={{ gap: 7 * P }}>
          {/* The verdict. */}
          <div className="flex flex-col items-center tb-rise" style={{ gap: 3 * P }}>
            <div style={{ height: P, width: 40 * P, background: `linear-gradient(90deg, transparent, ${ink}, transparent)` }} />
            <div style={{ fontFamily: '"Silkscreen", monospace', fontWeight: 700, fontSize: 17 * P, lineHeight: 1.05, letterSpacing: 2 * P, color: ink,
              textShadow: `${P}px ${P}px 0 rgba(0,0,0,.55), 0 0 ${10 * P}px color-mix(in srgb, ${ink} 40%, transparent)` }}>{verdict}</div>
            <div style={{ height: P, width: 40 * P, background: `linear-gradient(90deg, transparent, ${ink}, transparent)` }} />
          </div>

          {/* The result. A match: both sides. A solo run: the number, big, and the best beside it. */}
          {compare ? (
            <div className="flex items-end w-full" style={{ gap: 4 * P }}>
              <EndSide {...left} won={leftWon} align="right" />
              <div className="tb-t tb-b shrink-0" style={{ color: UI.dim, paddingBottom: 2 * P }}>VS</div>
              <EndSide {...right} won={rightWon} align="left" />
            </div>
          ) : (
            <div className="flex flex-col items-center w-full" style={{ gap: 3 * P }}>
              <EndSide {...left} won={leftWon || undefined} big />
              <div className="tb-t tb-rise" style={{ color: UI.dim, animationDelay: "80ms" }}>
                {right.name} <span className="tb-b tabular-nums" style={{ color: right.ink }}>{right.score}</span>
              </div>
            </div>
          )}

          {/* The stats, as tiles. */}
          {stats.length > 0 && (
            <div className="grid w-full tb-rise" style={{ gridTemplateColumns: `repeat(${stats.length <= 4 ? stats.length : 3}, minmax(0, 1fr))`, gap: 2 * P, animationDelay: "140ms" }}>
              {stats.map((st, i) => (
                <div key={i} className="flex flex-col items-center justify-center" style={{ padding: `${3 * P}px ${2 * P}px`, gap: P, ...glass(UI.line) }}>
                  <span className="tb-b tabular-nums" style={{ fontFamily: '"Silkscreen", monospace', fontSize: 9 * P, lineHeight: 1, color: UI.text }}>{st.v}</span>
                  {st.l && <span className="tb-t truncate max-w-full" style={{ color: UI.dim }}>{st.l.toUpperCase()}</span>}
                </div>
              ))}
            </div>
          )}

          {children && <div className="w-full flex flex-col items-center tb-rise" style={{ gap: 3 * P, animationDelay: "200ms" }}>{children}</div>}

          {/* What next: the main action wide and lit, the other quiet. */}
          <div className="flex w-full tb-rise" style={{ gap: 3 * P, animationDelay: "280ms" }}>
            {actions.map((a) => (
              <button key={a.label} onClick={a.onClick} className="tb-t tb-b"
                style={{ height: 50, flex: a.main ? 1.6 : 1, letterSpacing: P, ...(a.main ? skFill("var(--tb-you)") : glass(UI.line)), color: a.main ? UI.text : UI.dim }}>
                {a.label.replace(/\s*\([^)]*\)$/, "") /* no key hints: "RETRY (R)" reads RETRY */}
              </button>
            ))}
          </div>
        </div>
      </Scaled>
    </div>
  );
}


/* ============================================================
   REPLAYS — every game you play, kept on this device
   ============================================================ */
const useReplayList = () => useSyncExternalStore(replays.subscribe, replays.all);
const fmtDate = (t) => { try { return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

const REPLAY_TABS = [["all", "ALL"], ["blitz", "1V1"], ["sprint", "SPRINT"], ["ultra", "ULTRA"], ["marathon", "MARATHON"]];
function ReplayList({ onOpen, onBack }) {
  const all = useReplayList().filter((r) => REPLAY_TABS.some(([k]) => k === r.kind));
  const [tab, setTab] = useState(() => (REPLAY_TABS.some(([k]) => k === store.get("tb:replayTab")) ? store.get("tb:replayTab") : "all"));
  const pick = (k) => { setTab(k); store.set("tb:replayTab", k); };
  const list = all.filter((r) => tab === "all" || r.kind === tab);
  const rowStyle = { background: "var(--tb-panel-solid)", boxShadow: "inset 0 0 0 var(--p) var(--tb-line)" };
  return (
    <div className="tb-screen tb-safe w-full flex flex-col items-center px-5 font-mono" style={{ color: UI.text }}>
      <Scaled className="w-full flex flex-col" style={{ maxWidth: 380, height: "100%", paddingTop: 24, paddingBottom: 16 }}>
        <div className="flex items-center justify-between mb-3 shrink-0">
          <button onClick={onBack} className="flex items-center gap-1 tb-t py-2" style={{ color: UI.dim }}><ChevronLeft size={13} /> MENU</button>
          <div className="tb-t" style={{ color: UI.dim }}>REPLAYS</div>
        </div>
        <div className="flex flex-wrap gap-1.5 shrink-0">
          {REPLAY_TABS.map(([k, label]) => (
            <button key={k} onClick={() => pick(k)} aria-pressed={tab === k} className="tb-t px-2"
              style={{ height: 28, ...rowStyle, background: tab === k ? UI.line : rowStyle.background, color: tab === k ? UI.text : UI.dim }}>{label}</button>
          ))}
        </div>
        <div className="tb-t mt-2 shrink-0" style={{ color: UI.dim, opacity: 0.7 }}>{list.length} replay{list.length === 1 ? "" : "s"}</div>
        <div className="flex-1 min-h-0 overflow-y-auto mt-2 flex flex-col gap-2 pr-1">
          {!list.length && <div className="tb-t text-center py-10" style={{ color: UI.dim }}>No replays yet. Every game you finish is saved here.</div>}
          {list.map((rec) => {
            let title, sub, main, ink = "var(--tb-you)";
            if (rec.kind === "blitz") {
              const them = rec.you === "A" ? "B" : "A";
              const won = rec.winner === rec.you;
              title = <>{rec.names?.[rec.you] || "YOU"} <span style={{ color: UI.dim }}>vs</span> {rec.names?.[them] || "?"}</>;
              sub = `${rec.ranked ? "RANKED" : "1V1"} · ${fmtDate(rec.date)}`;
              main = won ? "WIN" : "LOSS"; ink = won ? "var(--tb-you)" : "var(--tb-rival)";
            } else {
              title = rec.kind.toUpperCase();
              sub = `${rec.moves.length} pieces · ${fmtDate(rec.date)}`;
              main = rec.kind === "sprint" ? fmtClock(rec.result?.ms || 0) : (rec.result?.score || 0).toLocaleString("en-US");
            }
            return (
              <button key={rec.id} onClick={() => onOpen(rec.id)} className="w-full text-left flex items-center gap-3 px-3 py-2" style={rowStyle}>
                <div className="flex-1 min-w-0">
                  <div className="tb-t truncate">{title}</div>
                  <div className="tb-t truncate" style={{ color: UI.dim }}>{sub}</div>
                </div>
                <div className="tb-t tb-b tabular-nums shrink-0" style={{ color: ink }}>{main}</div>
              </button>
            );
          })}
        </div>
      </Scaled>
    </div>
  );
}

/* ============================================================
   REPLAY SOUND AND VIDEO — Sprint, Ultra, Marathon and Blitz
   ============================================================ */
/** The sounds a frame made in the game: the piece locking in, a clear, junk landing. */
function replayFrameSound(prev, f, blitz) {
  if (!prev || !f) return;
  if (blitz) {
    if (f.junk) { sfx.zgGarbageIn(f.junk); return; }
    if (f.redOut) { sfx.zgTopOut(); return; }
    if (!f.side) return;
    sfx.zgDrop();
    const lines = f[f.side].lines - prev[f.side].lines;
    if (lines > 0) sfx.zgClear({ lines });
    return;
  }
  if (!f.cells) return;
  sfx.zgDrop();
  const lines = (f.lines || 0) - (prev.lines || 0);
  if (lines > 0) sfx.zgClear({ lines });
}
/** Plays the sounds of the frames a playing replay just passed (the newest few, at high speeds). */
function useReplaySfx(frames, i, playing, blitz) {
  const lastRef = useRef(i);
  useEffect(() => {
    const from = lastRef.current;
    lastRef.current = i;
    if (!playing || i <= from || i - from > 8) return;
    for (let k = Math.max(from + 1, i - 2); k <= i; k++) replayFrameSound(frames[k - 1], frames[k], blitz);
  }, [i, playing, frames, blitz]);
}
const frameAt = (frames, time) => { let i = 0; while (i + 1 < frames.length && frames[i + 1].t <= time) i++; return i; };

/** Draws one moment of a replay onto a 1280×720 canvas, in the game's colours and font. */
function paintReplay(ctx, rec, frames, time, look) {
  const W = 1280, H = 720;
  const i = frameAt(frames, time), f = frames[i];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, look.top); g.addColorStop(1, look.bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "middle";
  const text = (s, x, y, color, size = 20, align = "left") => { ctx.font = `${size}px Silkscreen, monospace`; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(s, x, y); };
  const tile = (x, y, s, color, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color; ctx.fillRect(x, y, s, s);
    ctx.fillStyle = "rgba(255,255,255,.28)"; ctx.fillRect(x, y, s, Math.max(1, s / 9)); ctx.fillRect(x, y, Math.max(1, s / 9), s);
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(x, y + s - Math.max(1, s / 9), s, Math.max(1, s / 9)); ctx.fillRect(x + s - Math.max(1, s / 9), y, Math.max(1, s / 9), s);
    ctx.globalAlpha = 1;
  };
  const slot = (x, y, s) => { ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.fillRect(x, y, s, s); ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(x, y + s - 2, s, 2); };
  const board = (x, y, cell, gap, b, ink, just, reds = null) => {
    const n = b.length;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const px = x + c * (cell + gap), py = y + r * (cell + gap), v = b[r][c];
      if ((v === null || v === undefined) && reds?.has(r * n + c)) { ctx.fillStyle = "#5A1622"; ctx.fillRect(px, py, cell, cell); ctx.fillStyle = "#7A2330"; ctx.fillRect(px, py, cell, 2); }
      else if (v === null || v === undefined) slot(px, py, cell); else tile(px, py, cell, ink(v));
      if (just && just.has(r * n + c)) { ctx.strokeStyle = look.text; ctx.lineWidth = 3; ctx.strokeRect(px + 1.5, py + 1.5, cell - 3, cell - 3); }
    }
  };
  const piece = (cx, cy, id, s, gap) => {
    const sh = sShapeOf(id, 0);
    const w = sh.w * s + (sh.w - 1) * gap, h = sh.h * s + (sh.h - 1) * gap;
    for (const [r, c] of sh.cells) tile(cx - w / 2 + c * (s + gap), cy - h / 2 + r * (s + gap), s, S_INK_ALL[id]);
  };
  const box = (x, y, w, h) => { ctx.fillStyle = "rgba(255,255,255,.06)"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); };
  const kind = rec.kind;
  text("TETRA", W / 2, 44, look.text, 34, "center");
  if (kind === "blitz") {
    const me = rec.you || "A", them = me === "A" ? "B" : "A";
    text(`BLITZ · ${fmtClock(time)}`, W / 2, 86, "#F29A4A", 22, "center");
    const lastOf = (s) => { for (let k = i; k > 0; k--) if (frames[k].side === s && frames[k].cells) return frames[k]; return null; };
    const cell = 50, gap = 4, bw = 8 * cell + 7 * gap;
    [me, them].forEach((s, k) => {
      const ox = k === 0 ? 40 : W / 2 + 20, oy = 150;
      const b = f[s], lp = lastOf(s);
      const just = new Set(lp && time - lp.t < 400 ? lp.cells.map(([r, c]) => r * 8 + c) : []);
      text(`${rec.names?.[s] || s}${rec.winner === s && time >= frames[frames.length - 1].t ? " ★" : ""}`, ox, oy - 22, s === me ? look.you : look.rival, 20);
      if (f.side === s && f.junk && time - f.t < 700) text(`+ JUNK ${f.junk}`, ox + bw, oy - 22, look.bad, 20, "right");
      board(ox, oy, cell, gap, b.board, (v) => (sIsJunk(v) ? JUNK_INK : S_INK[v]), just, sRedCells(b.board, f.red?.[s] || 0));
      const sx = ox + bw + 16;
      b.hand.forEach((id, h) => { box(sx, oy + h * 76, 120, 68); piece(sx + 60, oy + h * 76 + 34, id, sIsJunk(id) ? 7 : 14, 2); });
      b.queue.forEach((id, q) => { tile(sx, oy + 160 + q * 40, 32, sIsJunk(id) ? JUNK_INK : S_INK[id], q ? 0.85 : 1); if (sIsJunk(id)) text(String(sJunkLevel(id)), sx + 16, oy + 176 + q * 40, look.text, 16, "center"); });
      const secs = Math.max(0.001, time / 1000);
      text(`SENT ${f.sent[s]}   PIECES ${b.pieces}   PPS ${(b.pieces / secs).toFixed(2)}`, ox, oy + bw + 30, look.dim, 18);
    });
    return;
  }
  const marathon = kind === "marathon";
  const N = marathon ? M_SIZE : S_SIZE;
  const cell = Math.floor(470 / N) - 4, gap = 4, bw = N * cell + (N - 1) * gap;
  const ox = (W - bw) / 2, oy = 130;
  text(marathon ? `MARATHON · ${f.score.toLocaleString("en-US")}` : `${kind.toUpperCase()} · ${fmtClock(kind === "ultra" ? Math.max(0, S_ULTRA_MS - time) : time)}`, W / 2, 90, look.you, 24, "center");
  const lp = f.cells && time - f.t < 400 ? new Set(f.cells.map(([r, c]) => r * N + c)) : null;
  board(ox, oy, cell, gap, f.board, (v) => (marathon ? M_INK[v] : S_INK_ALL[v]), lp);
  if (!marathon) {
    const sx = ox + bw + 24;
    f.hand.forEach((id, h) => { box(sx, oy + h * 86, 140, 76); piece(sx + 70, oy + h * 86 + 38, id, 16, 2); });
    f.queue.forEach((id, q) => tile(sx, oy + 184 + q * 46, 36, S_INK_ALL[id], q ? 0.85 : 1));
  }
  const stats = [kind === "ultra" || marathon ? `SCORE ${f.score.toLocaleString("en-US")}` : null, `LINES ${f.lines}`, f.pieces != null ? `PIECES ${f.pieces}` : null].filter(Boolean);
  text(stats.join("    "), W / 2, oy + bw + 34, look.dim, 20, "center");
  if (rec.name) text(rec.name, ox, oy - 22, look.you, 18);
}

/**
 * Records a replay to a video file: the replay is drawn on a canvas in real
 * time, its sounds mixed in, and the browser's recorder makes an MP4 (or a
 * WebM where MP4 can't be recorded).
 */
async function recordReplayVideo(rec, frames, { onProgress, stopRef }) {
  if (typeof MediaRecorder === "undefined") throw new Error("This browser can't record video.");
  try { await document.fonts.load("20px Silkscreen"); } catch { /* the fallback font will do */ }
  const css = getComputedStyle(document.documentElement);
  const v = (n, d) => css.getPropertyValue(n).trim() || d;
  const look = { top: v("--tb-ground", "#1c1b33"), bottom: v("--tb-panel-solid", "#26304a"), text: v("--tb-text", "#f4f1ff"), dim: v("--tb-dim", "#a99fd0"), you: v("--tb-you", "#7cc7bf"), rival: v("--tb-rival", "#e88fb4"), bad: "#ff6b7a" };
  const canvas = document.createElement("canvas");
  canvas.width = 1280; canvas.height = 720;
  const ctx = canvas.getContext("2d");
  const stream = canvas.captureStream(30);
  // The game's sounds go into the video too.
  const audio = core();
  let tap = null;
  if (audio) { tap = audio.ctx.createMediaStreamDestination(); audio.mix.connect(tap); tap.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); unlock(); }
  const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1.42E01E", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const rec2 = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : undefined);
  const chunks = [];
  rec2.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec2.onstop = res; });
  const blitz = rec.kind === "blitz";
  const end = frames[frames.length - 1].t + 1500; // a moment on the final board
  paintReplay(ctx, rec, frames, 0, look);
  rec2.start(500);
  const t0 = performance.now();
  let last = 0;
  await new Promise((res) => {
    const id = setInterval(() => {
      const time = Math.min(end, performance.now() - t0);
      const i = frameAt(frames, time);
      for (let k = last + 1; k <= i; k++) replayFrameSound(frames[k - 1], frames[k], blitz);
      last = i;
      paintReplay(ctx, rec, frames, time, look);
      onProgress?.(time / end);
      if (time >= end || stopRef.current) { clearInterval(id); res(); }
    }, 1000 / 30);
  });
  rec2.stop();
  await done;
  if (tap) { try { audio.mix.disconnect(tap); } catch { /* already gone */ } }
  stream.getTracks().forEach((t) => t.stop());
  if (stopRef.current) return null;
  const type = rec2.mimeType || mimeType || "video/webm";
  return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm" };
}

/** The SAVE VIDEO button for a replay, with progress and cancel. */
function VideoButton({ rec, frames, onStart }) {
  const P = usePx();
  const [state, setState] = useState(null); // null | { p } while recording | { error }
  const stopRef = useRef(false);
  const go = async () => {
    stopRef.current = false;
    onStart?.();
    setState({ p: 0 });
    try {
      const out = await recordReplayVideo(rec, frames, { onProgress: (p) => setState({ p }), stopRef });
      if (out) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(out.blob);
        a.download = `tetra-${rec.kind}-${new Date(rec.date || Date.now()).toISOString().slice(0, 10)}.${out.ext}`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      setState(null);
    } catch (e) { setState({ error: e.message || "Couldn't record." }); }
  };
  if (state && state.p != null) {
    return (
      <button onClick={() => { stopRef.current = true; }} className="tb-t px-3" title="Cancel" style={{ height: 32, ...skFill(GOLD), color: UI.text }}>
        RECORDING {Math.round(state.p * 100)}% · CANCEL
      </button>
    );
  }
  return (
    <span className="flex items-center" style={{ gap: 2 * P }}>
      <button onClick={go} className="tb-t px-3" title="Records the replay at normal speed, with sound, and downloads it" style={{ height: 32, ...glass(GOLD), color: GOLD }}>SAVE VIDEO</button>
      {state?.error && <span className="tb-t" style={{ color: UI.bad }}>{state.error}</span>}
    </span>
  );
}

const SPEEDS = [0.5, 1, 2, 4];

/**
 * A solo replay (Sprint, Ultra, Marathon): the run rebuilt from its seed,
 * placement by placement. Sprint and Ultra play back at their real speed
 * (every placement's time was recorded); Marathon at a steady pace.
 */
function soloFrames(rec) {
  if (rec.kind === "marathon") {
    const st = newMarathon(rec.seed), out = [{ t: 0, board: st.board.map((r) => r.slice()), score: 0, lines: 0 }];
    rec.moves.forEach((m, i) => {
      if (!mPlace(st, m[0], m[1], m[2], m[3] ?? 0)) return;
      out.push({ t: (i + 1) * 450, board: st.board.map((r) => r.slice()), score: st.score, lines: st.lines, cells: st.last.cells });
    });
    return out;
  }
  const st = newSprint(rec.seed, rec.kind === "ultra" ? Infinity : S_GOAL);
  const snap = (t, cells) => ({ t, board: st.board.map((r) => r.slice()), hand: st.hand.slice(), queue: st.queue.slice(0, 5), score: st.score, lines: st.lines, pieces: st.pieces, cells });
  const out = [snap(0)];
  for (const [t, slot, rot, r, c] of rec.moves) {
    const s = sShapeOf(st.hand[slot], rot);
    if (!sPlace(st, { slot, id: st.hand[slot], rot, cr: r + s.h / 2, cc: c + s.w / 2 })) break;
    out.push(snap(t, st.last.cells));
  }
  return out;
}

/** Playback over real time, shared by the solo and Blitz replays. */
function useTimedPlayback(end) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const live = useRef({ time: 0 });
  useEffect(() => {
    if (!playing) return undefined;
    let raf, last = performance.now();
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const t = Math.min(end, live.current.time + (now - last) * speed);
      last = now; live.current.time = t; setTime(t);
      if (t >= end) setPlaying(false);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, end]);
  const seek = useCallback((t) => { live.current.time = Math.max(0, Math.min(end, t)); setTime(live.current.time); }, [end]);
  useEffect(() => {
    const on = (e) => {
      if (e.target && e.target.tagName === "INPUT") return;
      if (e.key === " ") { e.preventDefault(); if (live.current.time >= end) { seek(0); setPlaying(true); } else setPlaying((p) => !p); }
      else if (e.key === "ArrowRight") { e.preventDefault(); seek(live.current.time + 2000); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); seek(live.current.time - 2000); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [end, seek]);
  return { time, playing, setPlaying, speed, setSpeed, seek };
}

/** The page every replay uses: a header, the boards as big as fit, the transport at the bottom. */
function ReplayPage({ onBack, head, aside, stageRef, children, pb, rec, frames, ink, label, endMs = 0 }) {
  const P = usePx();
  const compact = useCompact();
  const d = useBubble(compact);
  const { time, playing, setPlaying, speed, setSpeed, seek } = pb;
  const end = frames ? frames[frames.length - 1].t : endMs;
  return (
    <div className="tb-screen tb-safe w-full flex flex-col font-mono" style={{ color: UI.text }}>
      <div className="relative flex-1 min-h-0 flex flex-col w-full mx-auto px-3" style={{ maxWidth: 1500 }}>
        <div className="flex items-center justify-between shrink-0 pt-3 pb-1 gap-2">
          <button onClick={onBack} className="flex items-center gap-1 tb-t py-2" style={{ color: UI.dim }}><ChevronLeft size={13} /> REPLAYS</button>
          <div className="tb-t truncate text-center" style={{ color: UI.dim }}>{head}</div>
          <div className="flex items-center gap-1 shrink-0">{aside}</div>
        </div>
        <div ref={stageRef} className="flex-1 min-h-0 flex items-center justify-center">{children}</div>
        {/* Transport: start · back · play · forward · end, speed, a scrubber, and the video. */}
        <div className="shrink-0 flex flex-col items-center gap-2 pt-2 pb-3">
          <PixelSlider min={0} max={Math.max(1, Math.ceil(end / 100))} value={Math.round(time / 100)} onChange={(v) => { setPlaying(false); seek(v * 100); }}
            ink={UI.text} label="Replay position" className="w-full" style={{ maxWidth: 720 }} />
          <div className="flex items-center justify-center flex-wrap" style={{ gap: 2 * P }}>
            <Bubble w={d} h={d} label="Start" onClick={() => { setPlaying(false); seek(0); }}><First /></Bubble>
            <Bubble w={d} h={d} label="Back 2 seconds" onClick={() => seek(time - 2000)}><ChevronLeft /></Bubble>
            <Bubble w={d + 8} h={d} label={playing ? "Pause" : "Play"} tint={ink} fill={30}
              onClick={() => { if (time >= end) { seek(0); setPlaying(true); } else setPlaying(!playing); }}>{playing ? <Pause /> : <Play />}</Bubble>
            <Bubble w={d} h={d} label="Forward 2 seconds" onClick={() => seek(time + 2000)}><ChevronRight /></Bubble>
            <Bubble w={d} h={d} label="End" onClick={() => { setPlaying(false); seek(end); }}><span style={{ display: "inline-flex", transform: "scaleX(-1)" }}><First /></span></Bubble>
            <div className="flex items-center" style={{ gap: P, marginLeft: 2 * P }}>
              {SPEEDS.map((sp) => (
                <button key={sp} onClick={() => setSpeed(sp)} className="tb-t px-1.5"
                  style={{ height: d * P, ...(speed === sp ? skFill(UI.text) : glass(UI.line)), color: speed === sp ? UI.text : UI.dim }}>{sp}×</button>
              ))}
            </div>
            {frames && <VideoButton rec={rec} frames={frames} onStart={() => setPlaying(false)} />}
          </div>
          <div className="tb-t tabular-nums" style={{ color: UI.dim }}>{label}</div>
        </div>
      </div>
    </div>
  );
}

function SoloReplayViewer({ rec, onBack }) {
  const P = usePx();
  const frames = useMemo(() => soloFrames(rec), [rec]);
  const end = frames[frames.length - 1].t;
  const pb = useTimedPlayback(end);
  const { time, playing } = pb;
  const i = frameAt(frames, time);
  const f = frames[i];
  useReplaySfx(frames, i, playing, false);
  const [stageRef, stage] = useSize();
  const marathon = rec.kind === "marathon";
  const N = marathon ? M_SIZE : S_SIZE, gap = P;
  // As big as the stage allows: the board, and beside it the pieces in hand and next.
  const cols = N + (marathon ? 0 : 3.4);
  const cell = Math.max(4 * P, Math.min(26 * P, Math.floor(Math.min((stage.w - 16 * P) / cols, (stage.h - 30 * P) / N) / P) * P));
  const ink = (v) => (marathon ? M_INK[v] : S_INK_ALL[v]);
  const just = new Set((f.cells || []).map(([r, c]) => r * N + c));
  const clock = marathon ? f.score.toLocaleString("en-US") : fmtClock(rec.kind === "ultra" ? Math.max(0, S_ULTRA_MS - time) : time);
  const half = Math.max(P, Math.floor(cell / 2 / P) * P - P);
  return (
    <ReplayPage onBack={onBack} stageRef={stageRef} pb={pb} rec={rec} frames={frames} ink={marathon ? MODE_INK.marathon : rec.kind === "ultra" ? MODE_INK.ultra : MODE_INK.sprint}
      head={<>{rec.kind.toUpperCase()}{rec.name ? ` · ${rec.name}` : ""} · {fmtDate(rec.date)}</>}
      label={[rec.kind === "ultra" || marathon ? `score ${f.score.toLocaleString("en-US")}` : null, `${f.lines} lines`, !marathon ? `${f.pieces} pieces` : null].filter(Boolean).join(" · ")}>
      <div className="flex flex-col items-center" style={{ gap: 3 * P }}>
        <span className="tb-t tb-b tabular-nums" style={{ color: "var(--tb-you)", fontSize: "1.4em" }}>{clock}</span>
        <div className="flex items-start" style={{ gap: 4 * P }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${N}, ${cell}px)`, gap }}>
            {f.board.map((row, r) => row.map((v, c) => (
              <div key={r * N + c} style={{ width: cell, height: cell, position: "relative", clipPath: Math.round(cell / P) >= 9 ? CLIP : CLIP1, ...(v === null ? GLASS : null) }}>
                {v !== null && <Ink size={cell} color={ink(v)} />}
                {just.has(r * N + c) && <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 0 ${P}px ${UI.text}` }} />}
              </div>
            )))}
          </div>
          {!marathon && (
            <div className="flex flex-col items-start" style={{ gap: 2 * P }}>
              {f.hand.map((id, k) => <div key={k} className="flex items-center justify-center" style={{ width: Math.round(cell * 2.3), height: Math.round(cell * 1.4), ...glass(UI.line) }}><SPiece id={id} cell={half} gap={P} /></div>)}
              <div className="flex flex-col items-center" style={{ gap: 2 * P, padding: 2 * P, ...glass(UI.line) }}>
                {f.queue.map((id, k) => <Ink key={k} size={Math.round(cell * 0.8)} color={S_INK_ALL[id]} />)}
              </div>
            </div>
          )}
        </div>
      </div>
    </ReplayPage>
  );
}


/**
 * A Blitz replay: both boards rebuilt from the seed and the match log, in
 * real time. The log has every placement and every junk landing with its
 * time, so nothing is re-simulated: what you see is what happened.
 */
function blitzFrames(rec) {
  const st = { A: newSprint(rec.seed, Infinity), B: newSprint(rec.seed, Infinity) };
  const sent = { A: 0, B: 0 }, red = { A: 0, B: 0 };
  const snap = (t, side, cells, junk) => ({
    t, side, cells, junk, sent: { ...sent }, red: { ...red },
    A: { board: st.A.board.map((r) => r.slice()), hand: st.A.hand.slice(), queue: st.A.queue.slice(0, S_FORECAST + 1), pieces: st.A.pieces, lines: st.A.lines },
    B: { board: st.B.board.map((r) => r.slice()), hand: st.B.hand.slice(), queue: st.B.queue.slice(0, S_FORECAST + 1), pieces: st.B.pieces, lines: st.B.lines },
  });
  const out = [snap(0)];
  for (const e of rec.moves) {
    const [t, side, slot] = e;
    const s = st[side];
    if (!s) break;
    if (slot === -3) { out.push({ ...snap(t, side, null), redOut: side }); continue; }
    if (slot === -1) {
      sReceiveJunk(s, e[3]);
      sent[side === "A" ? "B" : "A"]++;
      out.push(snap(t, side, null, e[3]));
      continue;
    }
    const [, , , rot, r, c] = e;
    const sh = sShapeOf(s.hand[slot], rot);
    if (!sPlace(s, { slot, id: s.hand[slot], rot, cr: r + sh.h / 2, cc: c + sh.w / 2 })) break;
    red[side] = 0;
    if (s.last.lines) red[side === "A" ? "B" : "A"] += s.last.lines;
    out.push(snap(t, side, s.last.cells));
  }
  return out;
}

function BlitzReplayViewer({ rec, colors, onBack }) {
  const P = usePx();
  const frames = useMemo(() => blitzFrames(rec), [rec]);
  const end = frames[frames.length - 1].t;
  const pb = useTimedPlayback(end);
  const { time, playing } = pb;
  const i = frameAt(frames, time);
  const f = frames[i];
  useReplaySfx(frames, i, playing, true);
  const [stageRef, stage] = useSize();
  const me = rec.you || "A", them = me === "A" ? "B" : "A";
  const gap = P;
  // Two boards with their strips, as big as fit side by side.
  const cell = Math.max(4 * P, Math.min(20 * P, Math.floor(Math.min((stage.w - 24 * P) / (2 * (S_SIZE + 3.2) + 1), (stage.h - 30 * P) / (S_SIZE + 1.6)) / P) * P));
  const half = Math.max(P, Math.floor(cell / 2 / P) * P - P);
  const inkOf = (id) => (sIsJunk(id) ? JUNK_INK : S_INK[id]);
  const lastOf = (side) => { for (let k = i; k > 0; k--) if (frames[k].side === side && frames[k].cells) return frames[k]; return null; };
  const side = (s) => {
    const b = f[s], lp = lastOf(s);
    const just = new Set(lp && time - lp.t < 400 ? lp.cells.map(([r, c]) => r * S_SIZE + c) : []);
    const reds = sRedCells(b.board, f.red?.[s] || 0), redFlash = f.redOut === s || sRedFull(b.board, f.red?.[s] || 0);
    const junkNow = f.side === s && f.junk && time - f.t < 700;
    const secs = Math.max(0.001, time / 1000);
    const bw = S_SIZE * (cell + gap) - gap;
    return (
      <div className="flex flex-col" style={{ gap: 2 * P }}>
        <div className="flex items-center justify-between tb-t" style={{ width: bw }}>
          <span className="truncate" style={{ color: s === me ? colors.you : colors.rival }}>{rec.names?.[s] || s}{rec.winner === s && time >= end ? " ★" : ""}</span>
          {junkNow && <span className="tb-b" style={{ color: UI.bad }}>+ JUNK {f.junk}</span>}
        </div>
        <div className="flex items-start" style={{ gap: 3 * P }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${S_SIZE}, ${cell}px)`, gap }}>
            {b.board.map((row, r) => row.map((v, c) => (
              <div key={r * S_SIZE + c} className={v === null && redFlash && reds.has(r * S_SIZE + c) ? "tb-redflash" : undefined}
                style={{ width: cell, height: cell, position: "relative", clipPath: Math.round(cell / P) >= 9 ? CLIP : CLIP1, ...(v === null ? (reds.has(r * S_SIZE + c) ? RED_SQ : GLASS) : null) }}>
                {v !== null && <Ink size={cell} color={inkOf(v)} />}
                {just.has(r * S_SIZE + c) && <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 0 ${P}px ${UI.text}` }} />}
              </div>
            )))}
          </div>
          <div className="flex flex-col items-start" style={{ gap: 2 * P }}>
            {b.hand.map((id, k) => <div key={k} className="flex items-center justify-center" style={{ width: Math.round(cell * 2.2), height: Math.round(cell * 1.3), ...glass(UI.line) }}><SPiece id={id} cell={sIsJunk(id) ? Math.max(P, Math.floor(half / 2 / P) * P) : half} gap={P} /></div>)}
            <div className="flex flex-col items-center" style={{ gap: 2 * P, padding: 2 * P, ...glass(UI.line) }}>
              {b.queue.map((id, k) => (
                <div key={k} className="relative flex items-center justify-center"><Ink size={Math.round(cell * 0.7)} color={inkOf(id)} />{sIsJunk(id) && <span className="absolute tb-t" style={{ color: UI.text }}>{sJunkLevel(id)}</span>}</div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex tb-t" style={{ gap: 5 * P, color: UI.dim }}>
          <span>SENT <span className="tb-b" style={{ color: UI.text }}>{f.sent[s]}</span></span>
          <span>PIECES <span className="tb-b" style={{ color: UI.text }}>{b.pieces}</span></span>
          <span>PPS <span className="tb-b" style={{ color: UI.text }}>{(b.pieces / secs).toFixed(2)}</span></span>
        </div>
      </div>
    );
  };
  return (
    <ReplayPage onBack={onBack} stageRef={stageRef} pb={pb} rec={rec} frames={frames} ink={MODE_INK.ranked}
      head={<><span style={{ color: colors.you }}>{rec.names?.[me] || "YOU"}</span> vs <span style={{ color: colors.rival }}>{rec.names?.[them] || "?"}</span> · {rec.ranked ? "BLITZ · RANKED" : "BLITZ"} · {fmtDate(rec.date)}</>}
      label={fmtClock(time)}>
      <div className="flex items-start" style={{ gap: 10 * P }}>{side(me)}{side(them)}</div>
    </ReplayPage>
  );
}


/**
 * The rating after a rated match: the rank, the number counting from old to
 * new, the change, progress to the next rank, and a banner on a promotion.
 */
function RatingPanel({ from, to, rdFrom, rdTo }) {
  const P = usePx();
  const trFrom = Math.round(from), trTo = Math.round(to);
  const delta = trTo - trFrom;
  const riFrom = rankIndexFor(trFrom);
  const riTo = rankIndexFor(trTo);
  const rank = RANKS[riTo];
  const deltaInk = delta >= 0 ? UI.good : UI.bad;

  // The rating counts from old to new once the screen has settled.
  const [shown, setShown] = useState(trFrom);
  useEffect(() => {
    const dur = 1100;
    let raf, t0;
    const step = (t) => {
      t0 ??= t;
      const k = Math.min(1, (t - t0) / dur);
      setShown(Math.round(trFrom + (trTo - trFrom) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    const delay = setTimeout(() => { raf = requestAnimationFrame(step); }, 700);
    return () => { clearTimeout(delay); cancelAnimationFrame(raf); };
  }, [trFrom, trTo]);

  const progress = rankProgress(shown);
  const BAR = 40; // pixels
  return (
    <>
      <div className="w-full tb-rise" style={{ padding: 4 * P, ...GLASS, clipPath: CLIP, animationDelay: "200ms" }}>
        <div className="flex items-center" style={{ gap: 4 * P }}>
          <div className="flex flex-col items-center shrink-0" style={{ gap: 2 * P }}>
            <RankIcon rank={rank} size={20 * P} />
            <span className="tb-t" style={{ color: rank.color }}>{rank.name}</span>
          </div>
          <div className="flex-1 min-w-0 flex flex-col items-start" style={{ gap: 3 * P }}>
            <div className="flex items-end" style={{ gap: 4 * P }}>
              <NumBox value={shown} color={UI.text} label={`Rating ${shown}`} />
              <NumBox value={`${delta >= 0 ? "+" : "−"}${Math.abs(delta)}`} color={deltaInk} label={`Change ${delta}`} />
            </div>
            {/* Progress to the next rank, in whole pixels. */}
            <div aria-label={`${Math.round(progress * 100)}% to next rank`}
              style={{ width: BAR * P, height: 5 * P, ...sk(UI.dim), background: "color-mix(in srgb, var(--tb-ground) 60%, black)", position: "relative" }}>
              <div style={{
                position: "absolute", left: P, top: P, bottom: P, width: Math.round(progress * (BAR - 2)) * P,
                background: rank.color, boxShadow: `inset 0 ${P}px 0 rgba(255,255,255,.3)`,
              }} />
            </div>
            {rdTo != null && <div className="tb-t" style={{ color: UI.dim }}>±{Math.round(rdTo)} {rdFrom != null && <span style={{ opacity: 0.6 }}>from ±{Math.round(rdFrom)}</span>}</div>}
          </div>
        </div>
      </div>
      {riTo !== riFrom && (
        <div className="w-full tb-t text-center tb-rise" style={{ padding: 3 * P, ...skFill(rank.color), color: UI.text, animationDelay: "260ms" }}>
          {riTo > riFrom ? `PROMOTED TO ${rank.name}` : `DEMOTED TO ${rank.name}`}
        </div>
      )}
    </>
  );
}


/* ============================================================
   MENU — the title, PLAY, and four small buttons
   ============================================================ */
const CREAM = "#EDE3C4", CREAM_INK = "#4A3D27";
/** A plain dark button with a one-pixel lighter frame. */
const flatBtn = { background: "var(--tb-panel-solid)", boxShadow: `inset 0 0 0 var(--p) var(--tb-line), inset 0 calc(var(--p) * -2) 0 rgba(0,0,0,.35)`, color: UI.text };

function Menu({ status, profile, onPick, onLogout, volume, setVolume, rename }) {
  const [modal, setModal] = useState(null);
  const authed = useAuth() === "authed";
  const verified = !!profile?.emailVerified;
  const online = useOnline();
  const close = () => setModal(null);
  const small = (label, onClick, extra) => (
    <button onClick={onClick} className="tb-t" style={{ height: 34, ...flatBtn, ...extra }}>{label}</button>
  );
  return (
    <div className="tb-screen tb-safe w-full flex items-center justify-center font-mono" style={{ color: UI.text }}>
      <Scaled className="w-full" style={{ maxWidth: 300 }}>
        <div className="flex flex-col items-center" style={{ marginBottom: 56 }}>
          <PixelWord text="TETRA" scale={3} />
          <span className="tb-t" style={{ color: UI.dim, marginTop: 10, letterSpacing: 2 }}>{VERSION_LABEL}</span>
        </div>
        <button onClick={() => setModal("PLAY")} className="w-full flex flex-col items-center justify-center"
          style={{ height: 64, marginBottom: 10, background: CREAM, color: CREAM_INK, boxShadow: "inset 0 0 0 var(--p) #FFF6DC, inset 0 calc(var(--p) * -3) 0 #C9BB92" }}>
          <span style={{ fontFamily: '"Silkscreen", monospace', fontWeight: 700, fontSize: 28, letterSpacing: 6, lineHeight: 1 }}>PLAY</span>
        </button>
        <div className="grid grid-cols-2" style={{ gap: 10 }}>
          {small("REPLAYS", () => onPick("REPLAYS"))}
          <a href="terminal.html" className="tb-t flex items-center justify-center no-underline" style={{ height: 34, ...flatBtn }}>T-TERMINAL</a>
          {small(authed ? (profile?.name || "ACCOUNT").toUpperCase() : "LOG IN", () => setModal(authed ? "ACCOUNT" : "login"), authed && !verified ? { color: GOLD } : null)}
          {small("SETTINGS", () => setModal("SETTINGS"))}
        </div>
        <div className="tb-t text-center" style={{ color: UI.dim, marginTop: 18, opacity: 0.7 }}>
          {status === "online" ? (online ? `${online} online` : "online") : status === "connecting" ? "connecting…" : "offline · solo modes work"}
        </div>
      </Scaled>

      {modal === "PLAY" && <PlayModal status={status} authed={authed} verified={verified} profile={profile} onClose={close}
        onPick={(t) => {
          if (t === "RANKED") { if (!authed) return setModal("login"); if (!verified) return setModal("VERIFY"); return; }
          close(); onPick(t);
        }} />}
      {modal === "SETTINGS" && <SettingsModal profile={profile} rename={rename} status={status} volume={volume} setVolume={setVolume} onClose={close} />}
      {(modal === "login" || modal === "signup") && <AuthModal mode={modal} onClose={close} onSwitch={setModal} />}
      {modal === "reset" && <ResetModal onClose={close} onBack={() => setModal("login")} />}
      {modal === "VERIFY" && profile && <VerifyModal profile={profile} onClose={close} />}
      {modal === "ACCOUNT" && <AccountModal profile={profile} onLogout={() => { close(); onLogout(); }} onClose={close} onDelete={() => setModal("DELETE")} />}
      {modal === "DELETE" && (profile && !profile.guest
        ? <DeleteAccountModal profile={profile} onClose={() => setModal("ACCOUNT")} />
        : <Popup title="ACCOUNT DELETED" onClose={close} maxW={360}><div className="pt-4 pb-2 tb-t">Your account has been deleted.</div></Popup>)}
    </div>
  );
}

/* ============================================================
   PLAY — ranked Blitz and the three solo modes
   ============================================================ */
const queue = { on: false, since: 0, subs: new Set() };
const qemit = () => queue.subs.forEach((f) => f());
const useQueued = () => useSyncExternalStore((f) => { queue.subs.add(f); return () => queue.subs.delete(f); }, () => queue.on);
function setQueued(on) {
  if (queue.on === on) return;
  if (on) net.blitzQueue(); else net.blitzCancel();
  queue.on = on; queue.since = Date.now(); qemit();
}

function PlayModal({ status, authed, verified, profile, onPick, onClose }) {
  const queued = useQueued();
  const now = useTick(1000, queued);
  const online = status === "online";
  const marathon = Math.max(localBest.get(), net.profile?.marathon?.best || 0);
  const sprint = sprintBest.get(), ultra = ultraBest.get();
  let rankedSub;
  if (!online) rankedSub = "needs the server";
  else if (!authed) rankedSub = "log in to play";
  else if (!verified) rankedSub = "verify your email";
  else if (queued) rankedSub = `searching ${fmtWait(now - queue.since)} · click to cancel`;
  else { const i = rankedInfo("blitz", profile); rankedSub = i.placed ? `${i.rank.name} · ${i.tr}` : `${Math.min(i.games, PLACEMENT_GAMES)}/${PLACEMENT_GAMES} placement matches`; }
  const row = (title, sub, onClick, main = false, disabled = false) => (
    <button onClick={onClick} disabled={disabled} className="w-full flex items-center justify-between disabled:opacity-40"
      style={{ height: main ? 56 : 44, padding: "0 14px", ...(main ? { background: CREAM, color: CREAM_INK, boxShadow: "inset 0 0 0 var(--p) #FFF6DC, inset 0 calc(var(--p) * -3) 0 #C9BB92" } : flatBtn) }}>
      <span className="tb-t tb-b">{title}</span>
      <span className="tb-t" style={{ opacity: 0.75 }}>{sub}</span>
    </button>
  );
  return (
    <Popup title="PLAY" onClose={onClose} maxW={420}>
      <div className="flex flex-col" style={{ gap: 8, paddingTop: 14 }}>
        {row("RANKED", rankedSub, () => {
          if (!online) return;
          if (!authed || !verified) return onPick("RANKED");
          setQueued(!queued);
        }, true, !online)}
        {row("MARATHON", marathon ? `best ${marathon.toLocaleString("en-US")}` : "no timer", () => { setQueued(false); onPick("MARATHON"); }, false, queued)}
        {row("SPRINT", sprint ? `best ${fmtClock(sprint)}` : "40 lines", () => { setQueued(false); onPick("SPRINT"); }, false, queued)}
        {row("ULTRA", ultra ? `best ${ultra.toLocaleString("en-US")}` : "2 minutes", () => { setQueued(false); onPick("ULTRA"); }, false, queued)}
      </div>
    </Popup>
  );
}

/* ============================================================
   SETTINGS — name, volume, controls
   ============================================================ */
function SettingsModal({ profile, rename, status, volume, setVolume, onClose }) {
  const [draft, setDraft] = useState(profile?.name ?? "");
  const [err, setErr] = useState(null);
  useEffect(() => net.on("nameError", (msg) => { setErr(msg); setDraft(net.profile?.name ?? ""); }), []);
  return (
    <Popup title="SETTINGS" onClose={onClose} maxW={460}>
      <div className="pt-4 flex flex-col" style={{ gap: 18 }}>
        {profile && (
          <div>
            <div className="tb-t mb-2" style={{ color: UI.dim }}>NAME</div>
            <input value={draft} maxLength={16} onChange={(e) => { setDraft(e.target.value); setErr(null); }} onBlur={() => rename(draft)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-full px-3 tb-t font-mono" style={{ height: 38, background: UI.ground, ...sk(err ? UI.badSoft : UI.line), color: UI.text, outline: "none" }} />
            {err && <div className="tb-t mt-2" style={{ color: UI.bad }}>{err}</div>}
          </div>
        )}
        <Row label="VOLUME">
          <PixelSlider min={0} max={10} value={volume} onChange={setVolume} ink={UI.text} label="Volume" style={{ width: 150 }} />
          <span className="tb-t tabular-nums text-right" style={{ width: 30, color: volume ? UI.text : UI.dim }}>{volume || "OFF"}</span>
        </Row>
        <SprintControlsSection />
        <div className="tb-t" style={{ color: UI.dim }}>
          SERVER {status.toUpperCase()} · {IS_SECURE ? "ENCRYPTED" : "NOT ENCRYPTED"}
          <div className="mt-2"><LegalLinks /></div>
        </div>
      </div>
    </Popup>
  );
}

/* ============================================================
   ROOT
   ============================================================ */
export default function Tetra() {
  const [screen, setScreen] = useState("MENU");
  const [seed, setSeed] = useState(0);
  const [replayId, setReplayId] = useState(null);
  const [volume, setVol] = useState(() => { const v = Number(store.get("tt:volume")); return Number.isFinite(v) && store.get("tt:volume") != null ? v : 7; });
  useEffect(() => { setVolume(volume); store.set("tt:volume", String(volume)); }, [volume]);
  // One pixel size for everything: 2 on phones and small windows, 3 on laptops, 4 on very large screens.
  const pickPx = () => (window.innerWidth >= 1700 && window.innerHeight >= 1100 ? 4 : window.innerWidth >= 900 && window.innerHeight >= 700 ? 3 : 2);
  const [P, setP] = useState(pickPx);
  useEffect(() => { const on = () => setP(pickPx()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);

  const status = useStatus();
  const profile = useProfile();
  const colors = useMemo(() => ({ you: THEME.you, rival: THEME.rival, special: THEME.special }), []);

  useEffect(() => {
    net.connect(store.get("tb:token"));
    const offs = [
      net.on("token", (t) => store.set("tb:token", t)),
      net.on("accountDeleted", () => { store.set("tb:token", ""); setScreen("MENU"); }),
      // A ranked match found: straight in (the game counts down 3-2-1).
      net.on("blitzStart", () => { queue.on = false; qemit(); setScreen("BLITZ"); }),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  const go = (t) => { setSeed((s) => s + 1); setScreen(t); };
  const rename = (n) => { const v = n.trim().slice(0, 16); if (v && v !== net.profile?.name) net.setName(v); };
  const logout = () => { store.set("tb:token", ""); net.logout(); setScreen("MENU"); };
  const toMenu = () => setScreen("MENU");

  let view;
  if (screen === "MENU") view = <Menu status={status} profile={profile} onPick={go} onLogout={logout} volume={volume} setVolume={setVol} rename={rename} />;
  else if (screen === "REPLAYS") view = <ReplayList onOpen={(id) => { setReplayId(id); setScreen("REPLAY"); }} onBack={toMenu} />;
  else if (screen === "REPLAY") {
    const rec = replays.get(replayId);
    view = rec?.kind === "blitz"
      ? <BlitzReplayViewer rec={rec} colors={colors} onBack={() => setScreen("REPLAYS")} />
      : <SoloReplayViewer rec={rec} onBack={() => setScreen("REPLAYS")} />;
  }
  else if (screen === "BLITZ") view = <BlitzGame key={seed} colors={colors} onExit={toMenu} onRequeue={() => { setQueued(true); toMenu(); }} />;
  else if (screen === "SPRINT" || screen === "ULTRA") view = <SprintGame key={`${screen}${seed}`} ultra={screen === "ULTRA"} onExit={toMenu} />;
  else if (screen === "MARATHON") view = <MarathonGame key={seed} theme={THEME} onExit={(again) => (again ? setSeed((s) => s + 1) : toMenu())} />;

  return (
    <PxContext.Provider value={P}>
      <style>{`
        :root { ${THEME_VARS} --p: ${P}px; --pz: ${P / BASE_P}; }
        html, body, #root { background: var(--tb-ground); margin: 0; }
        .tb-screen { height: 100vh; height: 100dvh; overscroll-behavior: none; position: relative; }
        .tb-safe { padding: env(safe-area-inset-top, 0px) max(env(safe-area-inset-right, 0px), 16px) env(safe-area-inset-bottom, 0px) max(env(safe-area-inset-left, 0px), 16px); }
        .tb-scroll { scrollbar-width: none; }
        .tb-scroll::-webkit-scrollbar { display: none; }
        .font-mono { font-family: "Silkscreen", ui-monospace, monospace; font-weight: 400; font-synthesis: none; -webkit-font-smoothing: none; }
        .tb-t { font-size: calc(var(--p) * 8); line-height: calc(var(--p) * 10); }
        .tb-b { font-weight: 700; }
        .tb-scale { --p: ${BASE_P}px; zoom: var(--pz); }
        canvas, svg { image-rendering: pixelated; }
        @keyframes tbDrop { 0% { transform: scale(.25) } 60% { transform: scale(1.15) } 100% { transform: none } }
        .tb-drop { animation: tbDrop .25s steps(4) both; }
        @keyframes tbVanish { 0% { opacity: 1 } 25% { transform: scale(1.1); filter: brightness(3) saturate(0) } 100% { transform: scale(0); opacity: 0 } }
        .tb-vanish { animation: tbVanish 450ms steps(5) both; }
        @keyframes tbRise { from { opacity: 0 } to { opacity: 1 } }
        .tb-rise { animation: tbRise 200ms steps(2) both; }
        @keyframes tbPulse { 0%,100% { opacity: .45 } 50% { opacity: 1 } }
        .tb-pulse { animation: tbPulse 1.2s steps(4) infinite; }
        @keyframes tbRedFlash { 0%,100% { filter: none } 50% { filter: brightness(2.2) } }
        .tb-redflash { animation: tbRedFlash .25s steps(2) infinite; }
        button { cursor: pointer; -webkit-tap-highlight-color: transparent; }
        button:not(:disabled):hover, a:hover { filter: brightness(1.15); }
        button:not(:disabled):active, a:active { transform: translateY(var(--p)); }
        button:focus-visible { outline: 2px solid var(--tb-text); outline-offset: 2px; }
        input::placeholder { color: var(--tb-dim); }
        @media (prefers-reduced-motion: reduce) { .tb-drop, .tb-vanish, .tb-rise, .tb-pulse, .tb-redflash { animation: none !important } }
      `}</style>
      {view}
    </PxContext.Provider>
  );
}
