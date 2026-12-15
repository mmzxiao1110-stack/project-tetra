# Tetra

A minimal pixel block game: ranked Blitz 1v1, Marathon, Sprint (40 lines) and Ultra (2 minutes), with replays and T-Terminal (players and leaderboards). Dark grey, no backgrounds, no music. Every sound is one real keyboard-click recording, played back like someone typing (pitched, muffled, in quick uneven runs), so nothing is synthesised and nothing repeats exactly.

Tetra plays on the Tesella server (`wss://tesella.io/ws`). Set `VITE_SERVER_URL` at build time to use another one.

## Develop

```bash
npm install
npm run dev
```

The dev build looks for a local server on port 8787.

## Build

```bash
npm run build
```

Output goes to `dist/`: the game (`index.html`) and T-Terminal (`terminal.html`).

## Windows app

```bash
npm run desktop
```

This builds the game (with a fresh build id, so the app never shows a cached page) and wraps it with [Neutralinojs](https://neutralino.js.org) into one file, `desktop/dist/Tetra/Tetra-win_x64.exe` (about 3 MB). It uses the WebView2 runtime that ships with Windows 10 and 11. The same command also produces Linux and macOS builds.

## Layout

- `src/Tetra.jsx`: the whole game (menu, modes, replays, settings, account)
- `src/sfx.js` and `src/assets/sfx/`: sound effects
- `src/net.js`: the server connection
- `src/site/`: T-Terminal
- `shared/`: game rules (`sprint.js` for Blitz/Sprint/Ultra, `marathon.js`) and ratings (`glicko.js`)
- `desktop/`: the Neutralinojs config for the Windows app

Silkscreen font: SIL Open Font License 1.1 (`src/assets/fonts/OFL.txt`).
