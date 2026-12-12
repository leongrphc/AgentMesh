import test from "node:test";
import assert from "node:assert/strict";
import type { TaskRecord } from "../src/core/contracts.js";
import { blockedChains } from "../desktop/dag-model.js";

const task = (id: string, status: TaskRecord["status"], dependsOn: string[] = []) => ({ id, status, dependsOn }) as unknown as TaskRecord;

test("dependency map marks the failed root and the edges that hold blocked tasks back", () => {
  const tasks = [task("model", "failed"), task("db", "completed"), task("api", "blocked", ["model", "db"]),
    task("ui", "blocked", ["api"]), task("docs", "pending", ["db"])];
  const { roots, edges } = blockedChains(tasks);
  assert.deepEqual([...roots], ["model"]);
  assert.deepEqual([...edges].sort(), ["api:ui", "model:api"]);
});

test("no blocked tasks, nothing marked", () => {
  const { roots, edges } = blockedChains([task("a", "failed"), task("b", "pending", ["a"])]);
  assert.equal(roots.size + edges.size, 0);
});
