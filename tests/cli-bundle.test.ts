import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the bundled CLI (dist/cli.mjs) runs without tsx", { timeout: 120_000 }, () => {
  const root = process.cwd();
  execFileSync(process.execPath, [join(root, "scripts", "build-cli.mjs")], { cwd: root, stdio: "pipe" });
  const cli = join(root, "dist", "cli.mjs");
  const version = execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" }).trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.notEqual(version, "0.0.0", "package.json is found from the bundle");
  const data = mkdtempSync(join(tmpdir(), "agentmesh-bundle-"));
  try {
    const out = execFileSync(process.execPath, [cli, "--json", "--data", data, "demo"], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
    const result = JSON.parse(out.slice(out.lastIndexOf("\n{") + 1)) as { type: string; tasks: Array<{ status: string }> };
    assert.equal(result.type, "result");
    assert.ok(result.tasks.length > 0 && result.tasks.every((task) => task.status === "completed"));
  } finally { rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
