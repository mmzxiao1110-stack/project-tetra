// Builds the game and packs it into the desktop app (Neutralinojs).
// Every build gets a fresh id in the start address and in the page links,
// so the app's web view never runs a cached copy of an older build.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, cpSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: "inherit", env: { ...process.env, TETRA_BUILD: build } });
const build = Date.now().toString(36);
const { version } = JSON.parse(readFileSync(`${root}package.json`, "utf8"));

run("npx vite build");
rmSync(`${root}desktop/resources`, { recursive: true, force: true });
cpSync(`${root}dist`, `${root}desktop/resources`, { recursive: true });
cpSync(`${root}desktop/icon.png`, `${root}desktop/resources/icon.png`);

const cfgPath = `${root}desktop/neutralino.config.json`;
const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
cfg.version = version;
cfg.url = `/index.html?b=${build}`;
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");

run("npx -y @neutralinojs/neu update", `${root}desktop`);
run("npx -y @neutralinojs/neu build --release --embed-resources", `${root}desktop`);
console.log(`Tetra ${version} (build ${build}): desktop/dist/Tetra/Tetra-win_x64.exe`);
