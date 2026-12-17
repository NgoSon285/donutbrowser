#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
// `pnpm start`: Donut Browser (`tauri dev`), with the optional studio apps (studio/: SUpload, then
// SMUSE) beside it. Donut is the main app: it starts first and decides when everything stops. A studio
// app that cannot start, or stops on its own, is reported and Donut keeps running. Closing Donut or
// Ctrl+C stops everything. Without studio/, or with DONUT_SKIP_STUDIO=1, only Donut starts.
// Extra arguments go to `tauri dev`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIN = process.platform === "win32";
const INSTALL = path.join(ROOT, "studio", "install.mjs");
const START_ALL = path.join(
  ROOT,
  "studio",
  "smuse",
  "scripts",
  "start-all.mjs",
);
const children = [];

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const p of children) if (p.exitCode == null) p.kill("SIGTERM");
  setTimeout(() => process.exit(0), 3_000).unref();
}
for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, stopAll);

function start(cmd, args) {
  const p = spawn(cmd, args, { cwd: ROOT, stdio: "inherit", shell: WIN });
  children.push(p);
  return p;
}

const donut = start("pnpm", ["tauri", "dev", ...process.argv.slice(2)]);
donut.on("exit", (code) => {
  console.log(`[start] Donut stopped (code ${code})`);
  stopAll();
});

if (process.env.DONUT_SKIP_STUDIO === "1" || !fs.existsSync(START_ALL)) {
  console.log("[start] Donut only (no studio/, or DONUT_SKIP_STUDIO=1)");
} else {
  // Brings the studio apps up to date; instant when nothing changed, never fatal.
  spawnSync(process.execPath, [INSTALL], { cwd: ROOT, stdio: "inherit" });
  if (!stopping) {
    const studio = start(process.execPath, [START_ALL, "--supload"]);
    studio.on("exit", (code) => {
      if (!stopping)
        console.log(
          `[start] Studio apps stopped (code ${code}); Donut keeps running`,
        );
    });
  }
}
