/**
 * Sound: the TOWER set, synthesised live with Web Audio (no sound files).
 * Bubbles, a low harp, an aquatic chip voice and a soft piano far back in
 * the reverb, all in A major, under a gentle "water" low-pass.
 */

let ctx = null;
let out = null;        // everything dry goes here
let send = null;       // …and this feeds the echo and the reverb
let sfxVol = null;
let comp = null;
let volume = 0.7;      // 0..1 (the slider is 0..10)
let pulse12 = null, pulse25 = null;
let noiseBuf = null;
let crushCurve = null;
let master = null;

const last = {};       // throttles, per sound

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);
const FRAME = 1 / 60; // one console frame: the step size for "pixel" pitch moves

function pulseWave(c, duty) {
  const n = 64, re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
  return c.createPeriodicWave(re, im);
}

/** A dark, wide room: decaying stereo noise with the highs rolled off as it fades. */
function makeReverb(c, seconds = 3.2) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Smooth the noise more and more as it decays: the tail gets darker.
      const k = 0.55 - 0.45 * t;
      lp += k * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t, 2.4) * (i < 400 ? i / 400 : 1);
    }
  }
  const conv = c.createConvolver();
  conv.buffer = buf;
  return conv;
}

function ensure() {
  if (ctx) return ctx;
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC({ latencyHint: "interactive" }); } catch { return null; }

  pulse12 = pulseWave(ctx, 0.125);
  pulse25 = pulseWave(ctx, 0.25);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // Bit-crush: round each sample to one of a few dozen levels. Just a little grit.
  crushCurve = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) {
    const x = (i / 4095) * 2 - 1;
    crushCurve[i] = Math.round(x * 24) / 24;
  }

  master = ctx.createGain();
  master.gain.value = 0.9;
  sfxVol = ctx.createGain();
  sfxVol.gain.value = curve(volume);

  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;

  // Underwater: the whole mix sits under a gentle low-pass.
  const water = ctx.createBiquadFilter();
  water.type = "lowpass";
  water.frequency.value = 6800;
  water.Q.value = 0.6;

  out = ctx.createGain();
  out.gain.value = 1;
  const crush = ctx.createWaveShaper();
  crush.curve = crushCurve;
  const crushMix = ctx.createGain();
  crushMix.gain.value = 0.22;
  out.connect(water);
  out.connect(crush); crush.connect(crushMix); crushMix.connect(water);
  water.connect(sfxVol);

  // Space: a watery echo into a long, dark reverb.
  send = ctx.createGain();
  send.gain.value = 1;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.29;
  const fb = ctx.createGain();
  fb.gain.value = 0.3;
  const dly = ctx.createBiquadFilter();
  dly.type = "lowpass";
  dly.frequency.value = 2200;
  send.connect(delay); delay.connect(dly); dly.connect(fb); fb.connect(delay);
  const verb = makeReverb(ctx);
  const verbIn = ctx.createGain();
  verbIn.gain.value = 0.9;
  send.connect(verbIn); dly.connect(verbIn);
  verbIn.connect(verb);
  const wet = ctx.createGain();
  wet.gain.value = 0.42;
  verb.connect(wet);
  const echoOut = ctx.createGain();
  echoOut.gain.value = 0.22;
  dly.connect(echoOut);
  wet.connect(sfxVol);
  echoOut.connect(sfxVol);

  sfxVol.connect(comp);
  comp.connect(master);
  master.connect(ctx.destination);
  return ctx;
}

const curve = (v) => (v <= 0 ? 0 : Math.pow(v, 1.6));

/** The audio core, for recording a replay video with sound. */
export function core() {
  const c = ensure();
  if (!c) return null;
  return { ctx: c, mix: comp, pulse12, pulse25, noiseBuf, makeReverb };
}

/** Browsers start audio only after a tap or key. Called from those. */
export function unlock() {
  const c = ensure();
  if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => {});
}

/** 0..10, the settings slider. */
export function setVolume(v) {
  volume = Math.max(0, Math.min(10, Number(v) || 0)) / 10;
  if (sfxVol && ctx) sfxVol.gain.setTargetAtTime(curve(volume), ctx.currentTime, 0.02);
}

function ready() {
  if (volume <= 0) return null;
  const c = ensure();
  if (!c || c.state !== "running") return null;
  return c;
}


/** Only one of `name` per `ms`: drags and hovers fire far more often than ears want. */
function throttle(name, ms) {
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now;
  return true;
}

/* ------------------------------------------------------------------
   Voices
   ------------------------------------------------------------------ */

function panner(c, pan) {
  if (!pan || !c.createStereoPanner) return null;
  const p = c.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  return p;
}

/** Route a voice: dry to the mix, plus `wet` of it into the echo and reverb. */
function route(c, node, { pan = 0, wet = 0.2 } = {}) {
  const p = panner(c, pan);
  const head = p || node;
  if (p) node.connect(p);
  head.connect(out);
  if (wet > 0) {
    const s = c.createGain();
    s.gain.value = wet;
    head.connect(s);
    s.connect(send);
  }
}

/**
 * One note.
 *   wave    "sine" | "triangle" | "square" | "p12" | "p25"
 *   f, to   start and end pitch; `steps` moves between them in console frames
 *   a, d    attack and decay (s); `hold` before the decay
 *   lp      an optional low-pass that closes from lp[0] to lp[1]
 */
function tone(c, t, { wave = "p25", f = 440, to = null, glide = 0.1, steps = false, vol = 0.2, a = 0.003, hold = 0, d = 0.2, pan = 0, wet = 0.2, lp = null, vib = 0, detune = 0 }) {
  const o = c.createOscillator();
  if (wave === "p12") o.setPeriodicWave(pulse12);
  else if (wave === "p25") o.setPeriodicWave(pulse25);
  else o.type = wave;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f, t);
  if (to) {
    if (steps) {
      // Pixel pitch: jump frame by frame instead of gliding.
      const n = Math.max(1, Math.round(glide / FRAME));
      for (let i = 1; i <= n; i++) o.frequency.setValueAtTime(f * Math.pow(to / f, i / n), t + i * FRAME);
    } else {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + glide);
    }
  }
  if (vib) {
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.value = 5.5;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(f * vib, t + hold + 0.15);
    l.connect(lg); lg.connect(o.frequency);
    l.start(t); l.stop(t + a + hold + d + 0.05);
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  if (hold) g.gain.setValueAtTime(vol, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  let head = o;
  if (lp) {
    const fl = c.createBiquadFilter();
    fl.type = "lowpass";
    fl.Q.value = lp[2] ?? 4;
    fl.frequency.setValueAtTime(lp[0], t);
    fl.frequency.exponentialRampToValueAtTime(lp[1], t + a + hold + d);
    o.connect(fl);
    head = fl;
  }
  head.connect(g);
  route(c, g, { pan, wet });
  o.start(t);
  o.stop(t + a + hold + d + 0.05);
}

/** Filtered noise: splashes, whooshes, crunches. */
function hiss(c, t, { type = "bandpass", f = 1200, to = null, q = 1.2, vol = 0.15, a = 0.005, hold = 0, d = 0.2, pan = 0, wet = 0.25, crush = false }) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  src.playbackRate.value = crush ? 0.25 : 1; // slowed noise = chunky, pixel-y grit
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (to) fl.frequency.exponentialRampToValueAtTime(to, t + a + hold + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  if (hold) g.gain.setValueAtTime(vol, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  src.connect(fl); fl.connect(g);
  route(c, g, { pan, wet });
  src.start(t, Math.random() * 0.5);
  src.stop(t + a + hold + d + 0.05);
}

/** A bubble: a pure tone whose pitch leaps up as it pops. */
function bubble(c, t, f = 700, vol = 0.12, pan = 0, wet = 0.3) {
  const len = rand(0.045, 0.075);
  tone(c, t, { wave: "sine", f, to: f * rand(2.2, 3.0), glide: len, vol, a: 0.002, d: len + 0.02, pan, wet });
}


/** A run of bubbles rising: `n` of them over `span` seconds. */
function fizz(c, t, n = 5, span = 0.12, { lo = 500, hi = 1500, vol = 0.08, pan = 0, spread = 0.5 } = {}) {
  for (let i = 0; i < n; i++) {
    bubble(c, t + (i / n) * span + rand(0, span / n), rand(lo, hi), vol * rand(0.6, 1), pan + rand(-spread, spread));
  }
}


/* ------------------------------------------------------------------
   The game's sounds
   ------------------------------------------------------------------ */

function play(name, ms, fn) {
  const c = ready();
  if (!c) return;
  if (ms && !throttle(name, ms)) return;
  fn(c, c.currentTime + 0.005);
}

/* ------------------------------------------------------------------
   TOWER sounds: bubbles, a low harp, an aquatic chip voice and a soft
   high piano far back in the reverb. All in A major (the top-out sinks
   down A minor).
   ------------------------------------------------------------------ */

const ZG_MAJOR = [0, 2, 4, 5, 7, 9, 11];
const ZG_MINOR = [0, 2, 3, 5, 7, 8, 10];
const A3 = 57, A5 = 81;
/** Scale degree `d` above `base` (an A) as a MIDI note, in the key the player picked. */
const za = (d, base = A3) => base + 12 * Math.floor(d / 7) + ZG_MAJOR[((d % 7) + 7) % 7];
const spread = (i, n) => (n > 1 ? (i / (n - 1)) * 1.2 - 0.6 : 0);
const COMBO_TOP = 7; // the combo melody climbs one octave of the scale, A to A

/** The chip voice: a pulse wave in a deep, watery room (a low-pass that closes, a little wobble, lots of echo). */
function chip(c, t, m, { vol = 0.03, d = 0.45, duty = "p25", pan = 0, wet = 0.7, steps = null, a = 0.002 } = {}) {
  const f = mtof(m);
  tone(c, t, { wave: duty, f, to: steps ? mtof(steps) : null, glide: 3 * FRAME, steps: !!steps, vol, a, d, pan, wet, lp: [7000, 1400, 1.2], vib: 0.0035 });
  tone(c, t, { wave: "sine", f: f / 2, vol: vol * 0.35, a: a * 2, d: d * 0.8, pan: -pan, wet });
}
/** A low harp string: a soft pluck that darkens as it rings, with a slightly detuned twin. */
function harp(c, t, m, { vol = 0.05, d = 1.6, pan = 0, wet = 0.5 } = {}) {
  const f = mtof(m);
  tone(c, t, { wave: "triangle", f, vol, a: 0.002, d, pan, wet, lp: [Math.min(9000, f * 9), f * 1.3, 0.7] });
  tone(c, t, { wave: "sine", f, vol: vol * 0.5, a: 0.003, d: d * 1.1, pan: -pan, wet, detune: 8 });
}
/**
 * The piano, high and far away: stretched overtones (a real string's are
 * slightly sharp), a pair of detuned strings for the beating, a felt hammer,
 * a fast first decay into a long tail, and nearly all of it sent to the reverb.
 */
function piano(c, t, m, { vol = 0.018, d = 3, pan = 0, wet = 1 } = {}) {
  const f = mtof(m), B = 0.0003;
  [[1, 1], [2, 0.42], [3, 0.2], [4, 0.1], [5, 0.05], [6, 0.03]].forEach(([n, g]) => {
    const fn = n * f * Math.sqrt(1 + B * n * n);
    if (fn > 16000) return;
    tone(c, t, { wave: "sine", f: fn, vol: vol * g, a: 0.002, d: d / Math.pow(n, 0.7), pan, wet });
    if (n === 1) {
      tone(c, t, { wave: "sine", f: fn, vol: vol * 0.55, a: 0.002, d, pan: -pan, wet, detune: 3 });
      tone(c, t, { wave: "sine", f: fn, vol: vol * 0.6, a: 0.002, d: 0.18, pan, wet: wet * 0.5 }); // the bright first moment
    }
  });
  hiss(c, t, { type: "lowpass", f: 2200, q: 0.7, vol: vol * 0.5, d: 0.025, pan, wet: 0.4 });
}
/** The crisp stab: a bright chip A over its third, ringing out under water (`base` moves it by octaves). */
function stab(c, t, { vol = 0.036, base = A5, a = 0.002 } = {}) {
  chip(c, t, za(7, base), { vol, d: 0.7, a });
  chip(c, t, za(4, base), { vol: vol * 0.6, d: 0.7, a });
}
/** A rolled run on the harp through the scale from degree a to b. */
function harpRun(c, t, a, b, { step = 0.04, base = A3, vol = 0.04, d = 1.4 } = {}) {
  const dir = b >= a ? 1 : -1, n = Math.abs(b - a) + 1;
  for (let i = 0; i < n; i++) harp(c, t + i * step, za(a + dir * i, base), { vol, d, pan: spread(i, n) * 0.7 });
  return t + n * step;
}
/** The muffled underwater thump of a piece landing, with a pixel step down in pitch. */
function muffle(c, t, { vol = 0.3, f = 150 } = {}) {
  tone(c, t, { wave: "sine", f, to: f * 0.35, glide: 0.09, vol, a: 0.002, d: 0.16, wet: 0.08 });
  tone(c, t, { wave: "p25", f: f * 0.75, to: f * 0.4, glide: 4 * FRAME, steps: true, vol: vol * 0.12, a: 0.002, d: 0.1, wet: 0.15, lp: [700, 180, 1] });
  hiss(c, t, { type: "lowpass", f: 500, to: 150, q: 1, vol: vol * 0.25, d: 0.1, wet: 0.2 });
}

export const sfx = {
  /** Left or right: a small tick, under water. */
  zgMove() {
    play("zgMove", 22, (c, t) => {
      tone(c, t, { wave: "sine", f: rand(1500, 1700), to: 900, glide: 0.02, vol: 0.022, a: 0.001, d: 0.03, wet: 0.15, lp: [2400, 1200, 1] });
    });
  },
  /** A turn: one small bubble. */
  zgRotate(dir = 1) {
    play("zgRotate", 25, (c, t) => bubble(c, t, dir === 2 ? rand(820, 900) : dir > 0 ? rand(700, 760) : rand(600, 660), 0.05, dir === 2 ? 0 : dir * 0.25, 0.35));
  },
  /** Hold: two bubbles. */
  zgHold() {
    play("zgHold", 50, (c, t) => { bubble(c, t, rand(520, 580), 0.045, -0.2, 0.35); bubble(c, t + 0.05, rand(760, 820), 0.04, 0.2, 0.35); });
  },
  /** Soft drop reaching the floor: a small muffled thump. */
  zgLand() {
    play("zgLand", 50, (c, t) => muffle(c, t, { vol: 0.18, f: 170 }));
  },
  /** Hard drop: the muffled thump, a little heavier, and a bubble. */
  zgDrop() {
    play("zgDrop", 20, (c, t) => { muffle(c, t, { vol: 0.3, f: 150 }); bubble(c, t + 0.03, rand(500, 700), 0.025, rand(-0.3, 0.3), 0.3); });
  },
  /**
   * A clear (or a spin). `combo` counts clears in a row from 0.
   *   1–3 lines  a low harp, bubbles, and the chip on A, a step higher in
   *              the scale for every clear in a row; from the second, the harp
   *              rolls from A up to that note, and at the top of the octave it
   *              runs fast from A to A.
   *   quad, spin double, spin triple (any piece)  their own sharp chip figures.
   *   The piano answers from far back.
   */
  zgClear({ lines = 0, spin = null, combo = 0, b2b = 0, allClear = false } = {}) { // every piece's spin sounds the same
    play("zgClear", 30, (c, t) => {
      // The combo is a scale: A, then one step higher for each clear in a row, peaking on the high A.
      const step = Math.max(0, Math.min(combo, COMBO_TOP));
      const note = za(step, A5);
      // The low harp, by lines.
      if (lines) [0, 4, 7].slice(0, Math.min(lines, 3)).forEach((d, i) => harp(c, t + i * 0.05, za(d, 45), { vol: 0.06, d: 1.8, pan: spread(i, 3) * 0.5 }));
      // The harp rolls up the scale from A to the combo note, and the chip lands on it as the roll arrives
      // (at the top: a fast run all the way from A to the high A).
      let land = t;
      if (lines && combo >= 1) land = harpRun(c, t + 0.02, 0, step, { base: A5, step: step >= COMBO_TOP ? 0.022 : 0.04, vol: 0.03, d: 1.1 }) - 0.02;
      if (spin) {
        // Every spin, any piece: small blips rising into the crisp stab.
        const big = lines >= 2;
        const pre = lines >= 3 ? [0, 2, 4] : lines === 2 ? [2, 4] : [4];
        pre.forEach((d, i) => chip(c, t + i * 0.055, za(d, A5), { vol: 0.024, d: 0.09, duty: "p12" }));
        const at = t + pre.length * 0.055;
        stab(c, at, { vol: big ? 0.04 : 0.03 });
        if (lines >= 3) for (let i = 0; i <= 7; i++) chip(c, at + 0.1 + i * 0.03, za(7 + i, A5), { vol: 0.014, d: 0.12, duty: "p12", pan: spread(i, 8) });
        if (big) harp(c, at, za(0, 33), { vol: 0.07, d: 2.4 });
        if (lines) chip(c, land, note, { vol: 0.026, d: 0.55 });
      } else if (lines >= 4) {
        // The quad: a fast staccato chip run straight up the scale to the high A.
        for (let i = 0; i <= 7; i++) chip(c, t + i * 0.035, za(i, A5), { vol: 0.026, d: i === 7 ? 0.6 : 0.08, duty: "p12", pan: spread(i, 8) * 0.6 });
        // A quad inside a combo (or back to back) lands with the crisp stab on top of the run.
        if (combo >= 1 || b2b > 0) stab(c, t + 0.29, { vol: 0.04 });
        harp(c, t + 0.25, za(0, 33), { vol: 0.07, d: 2.2 });
      } else if (lines) {
        chip(c, land, note, { vol: 0.032, d: 0.55 });
      }
      if (lines) {
        fizz(c, t + 0.02, 2 + Math.min(lines, 4), 0.18, { lo: 450, hi: 1400, vol: 0.045 });
        // The piano, far back: a chord tone two octaves over the harp.
        piano(c, land + 0.02, za(step + 7, A5), { vol: 0.014 }); // the combo note again, an octave up
      }
      if (b2b > 0) chip(c, t + 0.12, za(14, A5), { vol: 0.012, d: 0.6, duty: "p12" });
      if (allClear) {
        const end = harpRun(c, t + 0.2, 0, 7, { step: 0.025, vol: 0.035, d: 1 });
        harpRun(c, end, 7, 14, { step: 0.025, vol: 0.035, d: 1.2 });
        [0, 4, 7, 11, 14].forEach((d, i) => piano(c, end + i * 0.08, za(d, 81), { vol: 0.016 }));
        fizz(c, end, 12, 0.8, { lo: 500, hi: 1800, vol: 0.04, spread: 0.8 });
      }
    });
  },
  /**
   * A big combo has ended (`n` clears in a row): a short melody, 3 to 5
   * notes by size, on the chip with the piano doubling it from far back.
   */
  zgComboEnd(n) {
    play("zgComboEnd", 200, (c, t) => {
      const tunes = [[4, 7, 9], [7, 4, 9], [2, 4, 7, 9], [4, 2, 7, 11], [0, 4, 7, 9, 14], [7, 9, 11, 9, 14]];
      const len = n >= 10 ? 5 : n >= 7 ? 4 : 3;
      const pick = tunes.filter((m) => m.length === len);
      const tune = pick[Math.floor(Math.random() * pick.length)];
      harp(c, t, za(0, 45), { vol: 0.06, d: 2.4 });
      harp(c, t + 0.05, za(4, 45), { vol: 0.045, d: 2.2 });
      tune.forEach((d, i) => {
        const last = i === tune.length - 1;
        chip(c, t + 0.08 + i * 0.14, za(d, A5), { vol: 0.03, d: last ? 0.9 : 0.16 });
        piano(c, t + 0.08 + i * 0.14, za(d, 69), { vol: 0.02, d: last ? 3.5 : 2 });
      });
      fizz(c, t + 0.1, 6, 0.6, { lo: 500, hi: 1500, vol: 0.035, spread: 0.7 });
    });
  },
  /** Forty lines: the harp runs A to A twice, the chip and the piano finish on A. */
  zgFinish() {
    play("zgFinish", 200, (c, t) => {
      const mid = harpRun(c, t, 0, 7, { step: 0.03, vol: 0.04 });
      const end = harpRun(c, mid, 7, 14, { step: 0.03, vol: 0.04 });
      [0, 4, 7, 14].forEach((d, i) => chip(c, end + i * 0.1, za(d, A5), { vol: 0.03, d: i === 3 ? 1 : 0.15 }));
      piano(c, end + 0.3, za(14, 69), { vol: 0.024, d: 4 });
      fizz(c, end, 10, 0.8, { lo: 500, hi: 1600, vol: 0.04, spread: 0.8 });
    });
  },
  /** Topped out: the chip sinking down the minor scale, slowly, under water. */
  zgTopOut() {
    play("zgTopOut", 200, (c, t) => {
      [7, 5, 3, 2, 0].forEach((d, i) => chip(c, t + i * 0.16, A5 + 12 * Math.floor(d / 7) + ZG_MINOR[d % 7], { vol: 0.03, d: 0.4 }));
      harp(c, t + 0.8, 45, { vol: 0.07, d: 2.5 });
      muffle(c, t, { vol: 0.3, f: 110 });
    });
  },
  /** Danger: the stab two octaves down, with its sharp attack; the game repeats it faster the nearer the top you are. */
  zgAlarm() {
    play("zgAlarm", 250, (c, t) => {
      stab(c, t, { vol: 0.04, base: A3 - 12 });
      tone(c, t, { wave: "sine", f: mtof(33), vol: 0.06, a: 0.004, d: 0.3, wet: 0.2 });
    });
  },
  /** Garbage on its way to you: two low chip blips stepping down, and a bubble. More rows, a little louder. */
  zgGarbageIn(n = 1) {
    play("zgGarbageIn", 80, (c, t) => {
      const v = Math.min(0.045, 0.022 + 0.004 * n);
      chip(c, t, za(4, 45), { vol: v, d: 0.12, duty: "p12" });
      chip(c, t + 0.07, za(0, 45), { vol: v, d: 0.2, duty: "p12" });
      bubble(c, t + 0.03, rand(380, 460), 0.04, rand(-0.3, 0.3), 0.3);
    });
  },
  /** Garbage landing: the board shoved up from below, a deep muffled rumble and grit, longer for more rows. */
  zgGarbageLand(n = 1) {
    play("zgGarbageLand", 80, (c, t) => {
      const d = Math.min(0.5, 0.16 + 0.03 * n);
      muffle(c, t, { vol: Math.min(0.42, 0.25 + 0.02 * n), f: 120 });
      hiss(c, t, { type: "lowpass", f: 700, to: 140, q: 0.8, vol: 0.05 + 0.006 * Math.min(n, 8), d, wet: 0.25, crush: true });
      tone(c, t + 0.02, { wave: "p25", f: 70, to: 45, glide: 4 * FRAME, steps: true, vol: 0.035, d, wet: 0.1, lp: [500, 150, 1] });
    });
  },
};

// Browsers start audio only after a tap or a key.
if (typeof document !== "undefined") for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, unlock, true);
