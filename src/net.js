/**
 * Client half of the wire protocol: accounts, ranked Blitz and the solo
 * leaderboards. Keeps the server's state on `net.profile` and `net.blitz` and
 * emits an event whenever one changes.
 *
 * Tetra plays on the Tesella server. VITE_SERVER_URL picks it at build time;
 * the dev server falls back to a local one on :8787.
 */
const isDev = import.meta.env?.DEV;
const SERVER_URL = import.meta.env?.VITE_SERVER_URL || (isDev ? `ws://${location.hostname}:8787/ws` : "wss://tesella.io/ws");
const KEEPALIVE_MS = 25_000; // hosts close a socket that stays silent
const RETRY_MS = [800, 1500, 3000, 5000, 10000];
const AUTH_MSGS = ["signup", "login", "verify", "resend", "resetRequest", "resetConfirm"];

export const IS_SECURE = SERVER_URL.startsWith("wss://");

class Net {
  constructor() {
    this.ws = null;
    this.status = "offline"; // offline | connecting | online | kicked
    this.profile = null;
    this.blitz = null;
    this.token = null;
    this.auth = "anon"; // anon | authed
    this.authError = null;
    this.authBusy = false;
    this.codeSent = false;
    this.resetSent = false;
    this.online = null;
    // Bumped on every auth change: a failed login goes anon -> anon, so `auth` alone wouldn't re-render.
    this.authRev = 0;
    this.attempt = 0;
    this.outbox = [];
    this.closing = false;
    this.listeners = new Map();
  }

  on(evt, fn) {
    if (!this.listeners.has(evt)) this.listeners.set(evt, new Set());
    this.listeners.get(evt).add(fn);
    return () => this.listeners.get(evt)?.delete(fn);
  }
  emit(evt, data) {
    this.listeners.get(evt)?.forEach((fn) => { try { fn(data); } catch (e) { console.error("[net]", e); } });
  }
  bumpAuth() { this.authRev++; this.emit("auth", this.authRev); }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit("status", s); } }
  setProfile(p) { this.profile = p; this.emit("profile", p); }

  /* ---------- connection ---------- */
  connect(token) {
    this.token = token || null;
    this.closing = false;
    this.attempt = 0;
    this.open();
  }
  open() {
    if (this.ws && this.ws.readyState <= 1) return;
    this.setStatus("connecting");
    let ws;
    try { ws = new WebSocket(SERVER_URL); } catch { return this.retry(); }
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      clearInterval(this.keepalive);
      this.keepalive = setInterval(() => { if (this.ws === ws && ws.readyState === 1) ws.send('{"t":"ping"}'); }, KEEPALIVE_MS);
      this.raw({ t: "hello", token: this.token });
      const pending = this.outbox;
      this.outbox = [];
      pending.forEach((m) => this.raw(m));
    };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } this.handle(m); };
    ws.onclose = () => {
      if (this.ws === ws) clearInterval(this.keepalive);
      this.setStatus("offline");
      if (!this.closing) this.retry();
    };
  }
  retry() {
    const wait = RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)];
    setTimeout(() => { if (!this.closing) this.open(); }, wait);
  }

  /* ---------- outbound ---------- */
  raw(obj) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  send(obj) {
    if (this.ws?.readyState === 1) return this.raw(obj);
    // Auth requests are time-sensitive: queueing them silently looks like a hang.
    if (AUTH_MSGS.includes(obj.t)) {
      this.authBusy = false;
      this.authError = "Can't reach the server. Check your connection and try again.";
      this.bumpAuth();
      this.open();
      return;
    }
    this.outbox.push(obj);
  }
  authSend(obj) {
    this.authBusy = true;
    this.authError = null;
    this.bumpAuth();
    this.send(obj);
  }

  signup(username, email, password) { this.authSend({ t: "signup", username, email, password }); }
  login(username, password) { this.authSend({ t: "login", username, password }); }
  verify(code) { this.authSend({ t: "verify", code, token: this.token }); }
  resend() { this.authError = null; this.codeSent = false; this.bumpAuth(); this.send({ t: "resend", token: this.token }); }
  requestReset(email) { this.resetSent = false; this.authSend({ t: "resetRequest", email }); }
  confirmReset(email, code, password) { this.authSend({ t: "resetConfirm", email, code, password }); }
  setName(name) { this.send({ t: "setName", name }); }
  deleteAccount({ password, confirm }) { this.send({ t: "deleteAccount", password, confirm }); }
  logout() {
    this.send({ t: "logout", token: this.token });
    this.token = null;
    this.auth = "anon";
    this.setProfile(null);
    this.bumpAuth();
  }

  blitzQueue() { this.blitz = null; this.send({ t: "blitzQueue" }); }
  blitzCancel() { this.send({ t: "unqueue" }); }
  blitzPlace(slot, rot, r, c) { this.send({ t: "blitzPlace", slot, rot, r, c }); }
  forfeit() { this.send({ t: "forfeit" }); }
  /** Sprint/Ultra: ask for a seed; the finished run is replayed against it to rank it. */
  soloStart(mode) { this.send({ t: "soloStart", mode }); }
  soloEnd(mode, seed, moves) { this.send({ t: "soloEnd", mode, seed, moves }); }
  /** Marathon: a seed, the finished game, or an unfinished one kept to come back to. */
  marathonStart() { this.send({ t: "marathonStart" }); }
  marathonEnd(seed, moves) { this.send({ t: "marathonEnd", seed, moves }); }
  marathonSave(seed, moves) { this.send({ t: "marathonSave", seed, moves }); }

  /* ---------- inbound ---------- */
  handle(m) {
    switch (m.t) {
      case "needAuth":
        this.auth = "anon";
        this.authBusy = false;
        this.setStatus("online");
        this.setProfile(null);
        this.bumpAuth();
        break;
      case "auth":
        this.token = m.token;
        this.auth = "authed";
        this.authBusy = false;
        this.authError = null;
        this.setStatus("online");
        this.emit("token", m.token);
        this.setProfile(m.profile);
        this.bumpAuth();
        break;
      case "authError":
        this.authBusy = false;
        this.authError = m.msg;
        this.bumpAuth();
        break;
      case "profile":
      case "welcome":
        if (m.profile) this.setProfile(m.profile);
        if (m.t === "welcome") this.setStatus("online");
        break;
      case "verified":
        this.authBusy = false;
        this.authError = null;
        this.setProfile(m.profile);
        this.bumpAuth();
        break;
      case "resetSent":
        this.authBusy = false;
        this.resetSent = true;
        this.bumpAuth();
        break;
      case "codeSent":
        this.codeSent = true;
        this.authError = null;
        this.bumpAuth();
        break;
      case "needVerify":
        this.authError = "Verify your email first.";
        this.bumpAuth();
        break;
      case "online":
        this.online = m.n;
        this.emit("online", m.n);
        break;
      case "nameError":
      case "deleteError":
        this.emit(m.t, m.msg);
        break;
      case "accountDeleted":
        this.token = null;
        this.auth = "anon";
        this.setProfile(null);
        this.emit("accountDeleted");
        this.bumpAuth();
        break;

      case "blitzStart":
        this.blitz = { id: m.id, you: m.you, seed: m.seed, countdown: m.countdown, opponent: m.opponent, resume: !!m.resume, over: false, got: Date.now() };
        this.emit("blitzStart", this.blitz);
        this.emit("blitz", this.blitz);
        break;
      case "blitzState":
      case "blitzJunk":
        this.emit(m.t, m);
        break;
      case "blitzEnd":
        if (this.blitz) { this.blitz = { ...this.blitz, over: true }; this.emit("blitz", this.blitz); }
        if (m.ratings && this.profile) {
          const b = this.profile.blitz || {};
          this.setProfile({ ...this.profile, blitz: { ...b, rating: { ...(b.rating || {}), r: m.ratings[m.you]?.after } } });
        }
        this.emit("blitzEnd", m);
        break;

      case "soloSeed":
      case "marathonSeed":
        this.emit(m.t, m);
        break;
      case "soloResult":
        if (m.saved && m.mode && this.profile) this.setProfile({ ...this.profile, [m.mode]: { ...(this.profile[m.mode] || {}), best: m.best } });
        this.emit("soloResult", m);
        break;
      case "marathonSaved":
        if (m.ok && this.profile) this.setProfile({ ...this.profile, marathonOpen: { score: m.score, lines: m.lines, at: Date.now() } });
        break;
      case "marathonResult":
        if (this.profile) {
          const best = m.saved ? Math.max(m.best || 0, this.profile.marathon?.best || 0) : this.profile.marathon?.best;
          this.setProfile({ ...this.profile, marathonOpen: null, marathon: { ...(this.profile.marathon || {}), best } });
        }
        this.emit("marathonResult", m);
        break;

      case "kicked":
        // Another session took over this account: stop, or the two keep booting each other.
        this.closing = true;
        this.setStatus("kicked");
        break;
      case "error":
        console.warn("[net] server said:", m.msg);
        break;
    }
  }
}

export const net = new Net();
