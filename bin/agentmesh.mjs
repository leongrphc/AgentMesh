#!/usr/bin/env node
// Entry for `npm link` / `npx agentmesh`. In a checkout with dev dependencies the TypeScript sources run
// through tsx (always current); otherwise the prebuilt bundle (npm run build:cli → dist/cli.mjs) runs.
import { existsSync } from "node:fs";

let tsx;
if (existsSync(new URL("../src/cli.ts", import.meta.url))) {
  try { tsx = await import("tsx/esm/api"); } catch { tsx = undefined; }
}
if (tsx) {
  tsx.register();
  await import("../src/cli.ts");
} else if (existsSync(new URL("../dist/cli.mjs", import.meta.url))) {
  await import("../dist/cli.mjs");
} else {
  console.error("agentmesh: neither tsx nor dist/cli.mjs is available. Run: npm install && npm run build:cli");
  process.exit(1);
}
