import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";
import { changeSettings, SettingError } from "../src/harness/settings.js";

test("setting changes parse types, remove empty values and reject unknown keys", () => {
  const next = changeSettings({ testCommand: "npm test", fullMode: true }, ["maxCostUsd=2,5", "maxTokens=100000", "autoContinue=evet", "fullMode=off", "testCommand="], [], ["claude"]);
  assert.deepEqual(next, { maxCostUsd: 2.5, maxTokens: 100000, autoContinue: true, fullMode: false });
  assert.deepEqual(changeSettings(next, [], ["maxTokens", "fullMode"], []), { maxCostUsd: 2.5, autoContinue: true });
  assert.throws(() => changeSettings({}, ["bogus=1"], [], []), SettingError);
  assert.throws(() => changeSettings({}, ["maxTokens=1.5"], [], []), /integer/);
  assert.throws(() => changeSettings({}, ["autoContinue=maybe"], [], []), /true\/false/);
  assert.throws(() => changeSettings({}, ["autoReviewAgentId=nobody"], [], ["claude"]), /claude/);
  assert.deepEqual(changeSettings({}, ["managerAgentId=claude", "managerMaxRounds=2", "managerEscalateAgentId=codex"], [], ["claude", "codex"]),
    { managerAgentId: "claude", managerMaxRounds: 2, managerEscalateAgentId: "codex" });
  assert.throws(() => changeSettings({}, ["managerMaxRounds=1.5"], [], []), /integer/);
  assert.throws(() => changeSettings({}, ["managerAgentId=ghost"], [], ["claude"]), /claude/);
  assert.throws(() => changeSettings({}, ["noequals"], [], []), /key=value/);
});

test("agentmesh settings get, set and unset through the orchestrator", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-settings-"));
  try {
    const project = join(root, "p"), data = join(root, "d");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const run = async (...argv: string[]) => {
      const out: string[] = [], err: string[] = [];
      const code = await runCli(["--no-color", "--lang", "en", "--dir", project, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    assert.equal((await run("init")).code, 0);
    const set = await run("--json", "settings", "set", "maxCostUsd=3", "taskTimeoutSec=600", "testCommand=npm test");
    assert.equal(set.code, 0, set.err);
    assert.deepEqual(JSON.parse(set.out), { maxCostUsd: 3, taskTimeoutSec: 600, testCommand: "npm test", permissionRules: [] });
    assert.equal((await run("settings", "get", "maxCostUsd")).out, "3");
    assert.match((await run("settings")).out, /taskTimeoutSec\s+600/);
    const rejected = await run("settings", "set", "taskTimeoutSec=5");
    assert.equal(rejected.code, 1, "the orchestrator's range check applies");
    const status = await run("status");
    assert.match(status.out, /Budget · Cost\s+\S+\s+0%\s+\$0\.00 \/ \$3\.00/, "status shows the budget once a limit is set");
    assert.deepEqual(JSON.parse((await run("--json", "status")).out).budget, { maxCostUsd: 3, costPercent: 0, level: "ok" });
    const unset = await run("--json", "settings", "unset", "maxCostUsd");
    assert.equal(JSON.parse(unset.out).maxCostUsd, undefined);
    assert.doesNotMatch((await run("status")).out, /Budget/, "no limit, no budget line");
    assert.equal((await run("settings", "get", "nope")).code, 2);
    assert.equal((await run("settings", "frobnicate")).code, 2);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
