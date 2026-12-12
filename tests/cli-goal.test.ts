import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";

async function cli(...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", "--lang", "en", ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("goal needs a goal, a known manager and a sane round limit before any agent runs", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-goal-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    await cli(...base, "init");
    const empty = await cli(...base, "goal");
    assert.equal(empty.code, 2);
    const noManager = await cli(...base, "goal", "Ship it");
    assert.equal(noManager.code, 2);
    assert.match(noManager.err, /manager agent is required: --manager <agent> \(claude, codex\)/);
    const unknown = await cli(...base, "goal", "Ship it", "--manager", "claude", "--workers", "ghost");
    assert.equal(unknown.code, 2);
    assert.match(unknown.err, /ghost/);
    const rounds = await cli(...base, "goal", "Ship it", "--manager", "claude", "--rounds", "0");
    assert.equal(rounds.code, 2);
    assert.match(rounds.err, /between 1 and 10/);
    const status = JSON.parse((await cli(...base, "--json", "status")).out) as { tasks: unknown[] };
    assert.equal(status.tasks.length, 0, "nothing was planned or added");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
