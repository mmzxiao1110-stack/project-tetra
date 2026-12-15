/**
 * Sound: every effect is the same real keyboard click, recorded once and
 * played back like a person typing. Higher or lower, softer or harder,
 * muffled into a thud, or as a quick run of keys. No synthesis, no reverb.
 *
 * Nothing plays the same way twice: each key is nudged a little in pitch,
 * loudness, timing and stereo position, and runs of keys never keep
 * perfect time.
 */
import clickUrl from "./assets/sfx/click.ogg";

let ctx = null;
let mix = null;    // everything ends here (the replay video taps it too)
let vol = null;
let volume = 0.7;  // 0..1 (the slider is 0..10)
let click = null;  // the decoded recording
const last = {};

const rand = (a, b) => a + Math.random() * (b - a);
const semi = (n) => Math.pow(2, n / 12);
const curve = (v) => (v <= 0 ? 0 : Math.pow(v, 1.6));

function ensure() {
  if (ctx) return ctx;
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC({ latencyHint: "interactive" }); } catch { return null; }
  vol = ctx.createGain();
  vol.gain.value = curve(volume);
  // A gentle limiter, so a pile of keys never clips.
  mix = ctx.createDynamicsCompressor();
  mix.threshold.value = -10;
  mix.ratio.value = 6;
  mix.attack.value = 0.002;
  mix.release.value = 0.12;
  vol.connect(mix);
  mix.connect(ctx.destination);
  fetch(clickUrl).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => { click = buf; }).catch(() => {});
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
 * One key.
 *   pitch  semitones up or down (the recording sped up or slowed down)
 *   gain   loudness; every key varies by up to ±15% on its own
 *   muffle a low-pass cutoff in Hz: the key pressed into something soft
 *   pan    stereo position, plus a little drift
 *   at     seconds from now; a few ms of human slop is always added
 */
function key({ pitch = 0, gain = 0.6, muffle = 0, pan = 0, at = 0 } = {}) {
  if (volume <= 0 || !ctx || ctx.state !== "running" || !click) return;
  const t = ctx.currentTime + 0.003 + at + rand(0, 0.007);
  const src = ctx.createBufferSource();
  src.buffer = click;
  src.playbackRate.value = semi(pitch + rand(-0.3, 0.3));
  const g = ctx.createGain();
  g.gain.value = gain * rand(0.85, 1.06);
  let head = src;
  if (muffle) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = muffle * rand(0.9, 1.1);
    f.Q.value = 0.7;
    src.connect(f);
    head = f;
  }
  head.connect(g);
  let out = g;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan + rand(-0.15, 0.15)));
    g.connect(p);
    out = p;
  }
  out.connect(vol);
  src.start(t);
}

/** A run of keys, like a burst of typing: never quite even, drifting across the stereo field. */
function run(pitches, { gap = 0.045, gain = 0.55, at = 0, muffle = 0, swing = 0.25 } = {}) {
  let t = at;
  pitches.forEach((p, i) => {
    key({ pitch: p, gain, muffle, at: t, pan: pitches.length > 1 ? (i / (pitches.length - 1)) * 0.6 - 0.3 : 0 });
    t += gap * rand(1 - swing, 1 + swing);
  });
  return t;
}

/** Only one of `name` per `ms`: drags and key repeats fire far more often than ears want. */
function throttle(name, ms) {
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now;
  return true;
}

// The steps a combo climbs (semitones): a major scale, up to the octave.
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

export const sfx = {
  /** Picking a piece, a slider tick: one light key. */
  zgMove() {
    if (throttle("move", 28)) key({ pitch: rand(-0.5, 0.5), gain: 0.5 });
  },
  /** A turn: a key a little higher clockwise, lower the other way. */
  zgRotate(dir = 1) {
    if (throttle("rotate", 30)) key({ pitch: dir === 2 ? 4 : dir > 0 ? 2 : -2, gain: 0.55, pan: dir === 2 ? 0 : dir * 0.2 });
  },
  /** Swap: a quick double tap. */
  zgHold() {
    if (throttle("hold", 50)) run([-1, 1], { gap: 0.038, gain: 0.5 });
  },
  /** A piece placed: a firm key, with a muffled low one under it for weight. */
  zgDrop() {
    if (!throttle("drop", 22)) return;
    key({ pitch: -3, gain: 0.7 });
    key({ pitch: -14, gain: 0.85, muffle: 900 });
  },
  /**
   * A clear: a quick run of keys, one more for each line, climbing a step
   * higher for each clear in a row. An all clear types a whole line out.
   */
  zgClear({ lines = 0, combo = 0, allClear = false } = {}) {
    if (!lines || !throttle("clear", 30)) return;
    const base = SCALE[Math.max(0, Math.min(combo, SCALE.length - 1))];
    const n = Math.min(lines, 4) + 1;
    const end = run(Array.from({ length: n }, (_, i) => base + i * 2), { gap: 0.04, gain: 0.55 });
    key({ pitch: base + n * 2 - 2, gain: 0.45, at: end + 0.01 }); // the last key let go
    if (allClear) {
      const t = run(Array.from({ length: 12 }, (_, i) => base + 3 + (i % 5) * 2), { gap: 0.032, gain: 0.45, at: end + 0.12 });
      key({ pitch: -10, gain: 0.8, muffle: 1200, at: t + 0.05 }); // and the return key
    }
  },
  /** A level up (Marathon), or a draw: three keys up and a firm one on top. */
  zgComboEnd() {
    if (!throttle("levelup", 200)) return;
    const t = run([0, 4, 7], { gap: 0.07, gain: 0.55, swing: 0.15 });
    key({ pitch: 12, gain: 0.6, at: t + 0.04 });
  },
  /** A run finished, a match won: a confident burst of typing, then the return key. */
  zgFinish() {
    if (!throttle("finish", 200)) return;
    const t = run([0, 2, 4, 0, 5, 7, 4, 9, 12], { gap: 0.05, gain: 0.55 });
    key({ pitch: -8, gain: 0.85, muffle: 1400, at: t + 0.1 });
    key({ pitch: 12, gain: 0.5, at: t + 0.1 });
  },
  /** Topped out, a match lost: keys slowing down and sinking, then a dull thump. */
  zgTopOut() {
    if (!throttle("topout", 200)) return;
    let t = 0;
    [0, -2, -4, -7, -9].forEach((p, i) => { key({ pitch: p, gain: 0.6 - i * 0.05, at: t }); t += 0.09 + i * 0.045; });
    key({ pitch: -16, gain: 0.9, muffle: 600, at: t + 0.05 });
  },
  /** Junk on its way (or a move that doesn't fit): low, muffled knocks, more for more. */
  zgGarbageIn(n = 1) {
    if (!throttle("junk", 80)) return;
    run(Array.from({ length: n >= 4 ? 3 : 2 }, () => -9), { gap: 0.06, gain: Math.min(0.9, 0.6 + 0.05 * n), muffle: 1100 });
  },
};

if (typeof document !== "undefined") {
  for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, unlock, true);
  // Every button in the menus clicks like a key.
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest?.("button, a[href]");
    if (b && !b.disabled && throttle("move", 40)) key({ pitch: rand(0, 1), gain: 0.45 });
  }, true);
}
