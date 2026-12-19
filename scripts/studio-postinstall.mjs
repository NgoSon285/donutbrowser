#!/usr/bin/env node
import { spawnSync } from "node:child_process";
// postinstall: sets up the optional studio apps (studio/install.mjs) when they are in the checkout.
// Donut's own install never depends on them: without studio/ this does nothing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const install = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "studio",
  "install.mjs",
);
if (fs.existsSync(install))
  spawnSync(process.execPath, [install], { stdio: "inherit" });
