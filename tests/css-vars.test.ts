import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "desktop");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? files(join(dir, entry.name)) : /\.(css|tsx?)$/.test(entry.name) ? [join(dir, entry.name)] : []);
}

test("every CSS variable the desktop UI reads is defined somewhere", () => {
  const used = new Map<string, string>(), defined = new Set<string>();
  for (const file of files(ROOT)) {
    const text = readFileSync(file, "utf8");
    for (const [, name] of text.matchAll(/var\((--[a-zA-Z0-9-]+)/g)) if (!used.has(name!)) used.set(name!, file);
    // Declarations in stylesheets (`--x:`) and inline style objects (`"--x":`).
    for (const [, name] of text.matchAll(/["']?(--[a-zA-Z0-9-]+)["']?\s*:/g)) defined.add(name!);
  }
  // `var(--lane-${index})` in lanes.ts builds the name at runtime from --lane-1 … --lane-6.
  const missing = [...used].filter(([name]) => !defined.has(name) && !(name === "--lane-" && defined.has("--lane-1")));
  assert.ok(used.size > 30, `found ${used.size} variables`);
  assert.deepEqual(missing.map(([name, file]) => `${name} (${file.slice(ROOT.length + 1)})`), []);
});
