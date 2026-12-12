import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { HeadlessCliAdapter } from "../src/adapters/headless-cli.js";
import { MockAgent } from "../src/adapters/mock.js";
import { Journal } from "../src/core/journal.js";
import { Orchestrator } from "../src/core/orchestrator.js";
import type { AgentExecution } from "../src/core/contracts.js";
import { describeEvent, formatCost, formatDuration, formatTokens } from "../src/desktop/event-text.js";

const execution = (): AgentExecution => ({ workspaceRoot: process.cwd(), context: {}, inbox: [],
  task: { id: "t", projectId: "p", agentId: "a", title: "T", instruction: "x", dependsOn: [], allowedPaths: ["**"] } });

test("Claude results carry their billed cost and token totals, cached input included", async () => {
  const adapter = new HeadlessCliAdapter("a", "claude", { runner: async () => ({ stderr: "", events: [
    { type: "system", subtype: "init", session_id: "s" },
    { type: "result", session_id: "s", subtype: "success", is_error: false, result: "Ready", total_cost_usd: 0.0418,
      usage: { input_tokens: 8, cache_creation_input_tokens: 3342, cache_read_input_tokens: 23836, output_tokens: 513 } },
  ] }) });
  assert.deepEqual((await adapter.execute(execution())).usage, { costUsd: 0.0418, inputTokens: 27186, outputTokens: 513 });
  const silent = new HeadlessCliAdapter("a", "claude", { runner: async () => ({ stderr: "", events: [
    { type: "system", subtype: "init", session_id: "s" }, { type: "result", session_id: "s", subtype: "success", is_error: false, result: "Ready" },
  ] }) });
  assert.equal((await silent.execute(execution())).usage, undefined);
});

test("every run of a task is added up, failed runs count their time, and bad numbers are dropped", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-usage-"));
  try {
    const engine = new Orchestrator(new Journal(join(root, "events.jsonl")));
    engine.createProject({ id: "p", workspaceRoot: root });
    let run = 0;
    engine.registerAgent(new MockAgent("a", async () => {
      run += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (run === 1) throw new Error("kota");
      return { summary: "ok", usage: { costUsd: 0.05, inputTokens: 1000, outputTokens: -5 } };
    }));
    engine.addTask({ id: "t", projectId: "p", agentId: "a", title: "T", instruction: "x", dependsOn: [], allowedPaths: [] });
    await engine.run("p");
    const failed = engine.snapshot("p").tasks[0]!.usage!;
    assert.equal(failed.runs, 1);
    assert.ok(failed.durationMs >= 15);
    assert.equal(failed.costUsd, undefined);
    engine.retryTask("t");
    await engine.run("p");
    const total = engine.snapshot("p").tasks[0]!.usage!;
    assert.deepEqual([total.runs, total.costUsd, total.inputTokens, total.outputTokens], [2, 0.05, 1000, undefined]);
    assert.ok(total.durationMs >= failed.durationMs + 15);
    const replayed = new Orchestrator(new Journal(join(root, "events.jsonl")));
    assert.deepEqual(replayed.snapshot("p").tasks[0]!.usage, total);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("usage reads naturally in Turkish", () => {
  assert.equal(formatDuration(34_400), "34 sn");
  assert.equal(formatDuration(125_000), "2 dk 5 sn");
  assert.equal(formatCost(0.0418), "$0,04");
  assert.equal(formatCost(0.004), "<$0,01");
  assert.equal(formatTokens(27_699), "28 B");
  assert.equal(formatTokens(1_250_000), "1,3 M");
  assert.equal(describeEvent({ type: "task.usage.recorded", projectId: "p", taskId: "t", durationMs: 16_000, usage: { costUsd: 0.05, inputTokens: 900, outputTokens: 100 } }),
    "Ajan çalışması bitti: 16 sn · $0,05 · 1 B token");
});

test("project cost budget stops subsequent waves and task timeout records failure cleanly", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "mesh-budget-"));
  try {
    const engine = new Orchestrator(new Journal(join(root, "events.jsonl")));
    engine.createProject({ id: "p", workspaceRoot: root });
    engine.updateSettings("p", { maxCostUsd: 0.05, taskTimeoutSec: 10 });
    let ranSecond = false;
    engine.registerAgent(new MockAgent("a", async ({ task }) => {
      if (task.id === "t2") {
        ranSecond = true;
        return { summary: "should not run" };
      }
      return { summary: "first", usage: { costUsd: 0.06, inputTokens: 500 } };
    }));
    engine.addTask({ id: "t1", projectId: "p", agentId: "a", title: "İlk", instruction: "x", dependsOn: [], allowedPaths: [] });
    engine.addTask({ id: "t2", projectId: "p", agentId: "a", title: "İkinci", instruction: "y", dependsOn: ["t1"], allowedPaths: [] });
    const notices: string[] = [];
    engine.subscribe((n) => { if (n.kind === "output" && n.output.channel === "stderr") notices.push(n.output.data); });
    const afterBudget = await engine.run("p", 1);
    assert.equal(afterBudget.tasks.find((task) => task.id === "t1")?.status, "completed");
    assert.equal(afterBudget.tasks.find((task) => task.id === "t2")?.status, "pending");
    assert.equal(ranSecond, false);
    assert.ok(notices.some((line) => line.includes("Bütçe koruması")));

    // Verify taskTimeoutSec using mocked timers so tests stay instant.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const engine2 = new Orchestrator(new Journal(join(root, "timeout.jsonl")));
    engine2.createProject({ id: "p2", workspaceRoot: root });
    engine2.updateSettings("p2", { taskTimeoutSec: 10 });
    engine2.registerAgent(new MockAgent("a", async ({ signal }) => {
      await new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new Error("aborted"))));
      return { summary: "never" };
    }));
    engine2.addTask({ id: "slow", projectId: "p2", agentId: "a", title: "Yavaş", instruction: "x", dependsOn: [], allowedPaths: [] });
    const running = engine2.run("p2", 1);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    t.mock.timers.tick(10_050);
    const afterTimeout = await running;
    t.mock.timers.reset();
    assert.equal(afterTimeout.tasks[0]?.status, "failed");
    assert.match(afterTimeout.tasks[0]?.error ?? "", /zaman aşımına uğradı/);
    assert.equal(afterTimeout.tasks[0]?.usage?.runs, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("manager reviews count toward the budget and the task totals, but not as runs", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-budget-manager-"));
  try {
    const engine = new Orchestrator(new Journal(join(root, "events.jsonl")));
    engine.createProject({ id: "p", workspaceRoot: root });
    engine.updateSettings("p", { maxCostUsd: 0.05 });
    let ran = false;
    engine.registerAgent(new MockAgent("a", async () => { ran = true; return { summary: "ok" }; }));
    engine.addTask({ id: "t1", projectId: "p", agentId: "a", title: "One", instruction: "x", dependsOn: [], allowedPaths: [] });
    engine.recordManagerUsage("t1", 1500, { costUsd: 0.06, inputTokens: 900, outputTokens: 100 });
    const usage = engine.snapshot("p").tasks[0]!.usage!;
    assert.deepEqual([usage.runs, usage.managerReviews, usage.costUsd, usage.durationMs], [0, 1, 0.06, 1500]);
    await engine.run("p", 1);
    assert.equal(ran, false, "the manager's spending alone stops the next wave");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
