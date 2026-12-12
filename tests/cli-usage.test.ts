import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TaskRecord } from "../src/core/contracts.js";
import { runCli } from "../src/harness/cli.js";
import { costText, tokenText, usageReport } from "../src/harness/usage.js";

const task = (id: string, agentId: string, usage?: TaskRecord["usage"]): TaskRecord => ({
  id, projectId: "p", agentId, title: id, instruction: id, dependsOn: [], allowedPaths: ["**"], status: "completed", ...(usage ? { usage } : {}),
}) as TaskRecord;

test("usage report sums per agent and in total, and computes budget percentages", () => {
  const report = usageReport([
    task("a", "claude", { durationMs: 60_000, runs: 2, costUsd: 0.5, inputTokens: 1000, outputTokens: 200 }),
    task("b", "claude", { durationMs: 30_000, runs: 1, costUsd: 0.25, inputTokens: 500, outputTokens: 100 }),
    task("c", "codex", { durationMs: 90_000, runs: 1, inputTokens: 4000, outputTokens: 300 }),
    task("d", "codex"),
  ], { maxCostUsd: 1, maxTokens: 10_000 });
  assert.deepEqual(report.tasks.map((row) => row.id), ["a", "b", "c"], "tasks without usage are left out, costliest first");
  const claude = report.agents.find((row) => row.agentId === "claude")!;
  assert.deepEqual([claude.tasks, claude.runs, claude.durationMs, claude.costUsd, claude.inputTokens], [2, 3, 90_000, 0.75, 1500]);
  assert.equal(report.total.tasks, 3);
  assert.equal(report.total.inputTokens + report.total.outputTokens, 6100);
  assert.deepEqual(report.budget, { maxCostUsd: 1, costPercent: 75, maxTokens: 10_000, tokenPercent: 61, level: "ok" });
  assert.deepEqual(usageReport([], undefined).budget, {});
});

test("token and cost text", () => {
  assert.equal(tokenText(950), "950");
  assert.equal(tokenText(12_345), "12.3k");
  assert.equal(tokenText(2_500_000), "2.5M");
  assert.equal(costText(0), "—");
  assert.equal(costText(0.004), "<$0.01");
  assert.equal(costText(1.234), "$1.23");
});

test("agentmesh usage on a project with no runs", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-usage-"));
  try {
    const project = join(root, "p"), data = join(root, "d");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const run = async (...argv: string[]) => {
      const out: string[] = [];
      const code = await runCli(["--no-color", "--dir", project, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: () => {} });
      return { code, out: out.join("\n") };
    };
    assert.equal((await run("init")).code, 0);
    assert.match((await run("--lang", "en", "usage")).out, /No usage recorded yet/);
    const json = JSON.parse((await run("--json", "usage")).out) as ReturnType<typeof usageReport>;
    assert.deepEqual([json.tasks.length, json.total.runs], [0, 0]);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("manager-mode reviews are reported on the manager's row, not the worker's", async () => {
  const { usageReport } = await import("../src/harness/usage.js");
  const task = (id: string, agentId: string, costUsd: number, manager?: number) => ({ id, title: id, agentId, status: "completed", dependsOn: [], allowedPaths: [], projectId: "p", instruction: "",
    usage: { durationMs: 1000, runs: 1, costUsd, inputTokens: 100, ...(manager ? { managerReviews: 1, manager: { durationMs: 200, costUsd: manager, inputTokens: 40 } } : {}) } });
  const report = usageReport([task("a", "codex", 0.5, 0.2), task("b", "codex", 0.3)] as never, { managerAgentId: "claude" });
  const codex = report.agents.find((row) => row.agentId === "codex")!;
  const lead = report.agents.find((row) => row.role === "manager")!;
  assert.deepEqual([lead.agentId, Math.round(lead.costUsd * 100), lead.inputTokens, lead.runs], ["claude", 20, 40, 0]);
  assert.deepEqual([Math.round(codex.costUsd * 100), codex.inputTokens, codex.tasks], [60, 160, 2]);
  assert.equal(Math.round(report.total.costUsd * 100), 80, "the total is unchanged");
});
