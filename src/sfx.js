/**
 * Sound: short recorded samples, in the style of Teserra. A real keyboard
 * click for everything you touch, and Teserra's own sounds for clears and
 * big moments. No reverb tails, no live synthesis.
 *
 * Nothing plays the same way twice: every hit is nudged a little in pitch,
 * volume, timing and stereo position, the way a real key or a real hand is
 * never exactly the same.
 */
import click from "./assets/sfx/click.ogg";
import pop from "./assets/sfx/pop.ogg";
import drop from "./assets/sfx/drop.ogg";
import clear1 from "./assets/sfx/clear1.ogg";
import clear2 from "./assets/sfx/clear2.ogg";
import clear3 from "./assets/sfx/clear3.ogg";
import clear4 from "./assets/sfx/clear4.ogg";
import allclear from "./assets/sfx/allclear.ogg";
import topout from "./assets/sfx/topout.ogg";
import junk from "./assets/sfx/junk.ogg";
import junkbig from "./assets/sfx/junkbig.ogg";
import levelup from "./assets/sfx/levelup.ogg";
import finish from "./assets/sfx/finish.ogg";

const FILES = { click, pop, drop, clear1, clear2, clear3, clear4, allclear, topout, junk, junkbig, levelup, finish };
const CLEARS = ["clear1", "clear2", "clear3", "clear4"];
// The combo climbs the major scale, a step per clear in a row, up to the octave.
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

let ctx = null;
let mix = null;    // everything ends here (the replay video taps it too)
let vol = null;
let volume = 0.7;  // 0..1 (the slider is 0..10)
const buffers = {};
const last = {};

const rand = (a, b) => a + Math.random() * (b - a);
const cents = (c) => Math.pow(2, c / 1200);
const curve = (v) => (v <= 0 ? 0 : Math.pow(v, 1.6));

function ensure() {
  if (ctx) return ctx;
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC({ latencyHint: "interactive" }); } catch { return null; }
  vol = ctx.createGain();
  vol.gain.value = curve(volume);
  // A gentle limiter, so a pile of clicks never clips.
  mix = ctx.createDynamicsCompressor();
  mix.threshold.value = -10;
  mix.ratio.value = 6;
  mix.attack.value = 0.002;
  mix.release.value = 0.12;
  vol.connect(mix);
  mix.connect(ctx.destination);
  for (const [name, url] of Object.entries(FILES)) {
    fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[name] = buf; }).catch(() => {});
  }
  return ctx;
}

/** The audio core, for recording a replay video with sound. */
export function core() {
  const c = ensure();
  return c ? { ctx: c, mix } : null;
}

/** Browsers start audio only after a tap or a key. */
export function unlock() {
  const c = ensure();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

/** 0..10, the settings slider. */
export function setVolume(v) {
  volume = Math.max(0, Math.min(10, Number(v) || 0)) / 10;
  if (vol && ctx) vol.gain.setTargetAtTime(curve(volume), ctx.currentTime, 0.02);
}

/**
 * Plays a sample once.
 *   rate   playback speed (pitch); `wobble` cents of random detune on top
 *   gain   loudness, with `spread` of random variation (0.15 = ±15%)
 *   pan    stereo position, plus a little random drift
 *   at     seconds from now (a few ms of random slop is added)
 */
function hit(name, { rate = 1, wobble = 25, gain = 1, spread = 0.15, pan = 0, at = 0 } = {}) {
  if (volume <= 0 || !ctx || ctx.state !== "running") return;
  const buf = buffers[name];
  if (!buf) return;
  const t = ctx.currentTime + 0.004 + at + rand(0, 0.006);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate * cents(rand(-wobble, wobble));
  const g = ctx.createGain();
  g.gain.value = gain * rand(1 - spread, 1 + spread * 0.4);
  src.connect(g);
  let head = g;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan + rand(-0.12, 0.12)));
    g.connect(p);
    head = p;
  }
  head.connect(vol);
  src.start(t);
}

/** Only one of `name` per `ms`: drags and key repeats fire far more often than ears want. */
function throttle(name, ms) {
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now;
  return true;
}

export const sfx = {
  /** Picking, moving, ticking a slider: the key itself. */
  zgMove() {
    if (throttle("move", 28)) hit("click", { rate: rand(0.97, 1.05), gain: 0.55 });
  },
  /** A turn: the key, a touch higher for clockwise, lower the other way. */
  zgRotate(dir = 1) {
    if (throttle("rotate", 30)) hit("click", { rate: dir === 2 ? 1.22 : dir > 0 ? 1.1 : 0.92, gain: 0.6, pan: dir === 2 ? 0 : dir * 0.15 });
  },
  /** Swap: a deeper key and a soft pop under it. */
  zgHold() {
    if (!throttle("hold", 50)) return;
    hit("click", { rate: 0.8, gain: 0.6 });
    hit("pop", { rate: 0.9, gain: 0.25, at: 0.012 });
  },
  /** A piece placed: the key going down hard, with the drop's thump under it. */
  zgDrop() {
    if (!throttle("drop", 22)) return;
    hit("click", { rate: rand(0.86, 0.94), gain: 0.75 });
    hit("drop", { wobble: 40, gain: 0.7 });
  },
  /** A clear: Teserra's clear for that many lines, pitched up the scale for each clear in a row. */
  zgClear({ lines = 0, combo = 0, allClear = false } = {}) {
    if (!lines || !throttle("clear", 30)) return;
    const step = SCALE[Math.max(0, Math.min(combo, SCALE.length - 1))];
    hit(CLEARS[Math.min(lines, 4) - 1], { rate: Math.pow(2, step / 12), wobble: 12, gain: 0.9, spread: 0.1 });
    if (allClear) hit("allclear", { wobble: 8, gain: 0.8, at: 0.12 });
  },
  /** A level up (Marathon), or a draw: Teserra's little key-change phrase. */
  zgComboEnd() {
    if (throttle("levelup", 200)) hit("levelup", { wobble: 8, gain: 0.8 });
  },
  /** A run finished, a match won. */
  zgFinish() {
    if (throttle("finish", 200)) hit("finish", { wobble: 6, gain: 0.85 });
  },
  /** Topped out, a match lost, a forfeit. */
  zgTopOut() {
    if (throttle("topout", 200)) hit("topout", { wobble: 6, gain: 0.85 });
  },
  /** Junk on its way to you (or a move that doesn't fit): heavier for more. */
  zgGarbageIn(n = 1) {
    if (throttle("junk", 80)) hit(n >= 4 ? "junkbig" : "junk", { gain: Math.min(1, 0.6 + 0.08 * n) });
  },
};

if (typeof document !== "undefined") {
  for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, unlock, true);
  // Every button in the menus clicks like a key.
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest?.("button, a[href]");
    if (b && !b.disabled && throttle("move", 40)) hit("click", { rate: rand(1.0, 1.08), gain: 0.5 });
  }, true);
}
