import test from "node:test";
import assert from "node:assert/strict";
import { budgetLevel, budgetUsage } from "../src/core/budget.js";

const run = (costUsd?: number, inputTokens?: number, outputTokens?: number) =>
  ({ usage: { durationMs: 1, runs: 1, costUsd, inputTokens, outputTokens } });

test("budget usage sums cost and tokens and takes the larger ratio", () => {
  const tasks = [run(0.5, 100, 50), run(0.3, 200), { usage: undefined }];
  const usage = budgetUsage(tasks, { maxCostUsd: 1, maxTokens: 1000 });
  assert.equal(usage.costUsd, 0.8);
  assert.equal(usage.tokens, 350);
  assert.equal(usage.tokenRatio, 0.35);
  assert.ok(Math.abs(usage.ratio - 0.8) < 1e-9);
  assert.equal(usage.level, "near");
});

test("no limits means ratio 0 and level ok; levels switch at 80% and 100%", () => {
  const usage = budgetUsage([run(5, 1e6)], undefined);
  assert.deepEqual([usage.ratio, usage.level, usage.costRatio, usage.tokenRatio], [0, "ok", undefined, undefined]);
  assert.equal(budgetLevel(0.79), "ok");
  assert.equal(budgetLevel(0.8), "near");
  assert.equal(budgetLevel(1), "over");
  assert.equal(budgetUsage([run(2)], { maxCostUsd: 1 }).level, "over");
});
