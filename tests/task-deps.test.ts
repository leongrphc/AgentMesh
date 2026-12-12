import test from "node:test";
import assert from "node:assert/strict";
import type { TaskRecord } from "../src/core/contracts.js";
import { blockingRoots, waitingOn } from "../src/core/task-deps.js";

const task = (id: string, status: TaskRecord["status"], dependsOn: string[] = []) => ({ id, status, dependsOn }) as unknown as TaskRecord;

test("blockingRoots follows blocked dependencies to the failed root, without duplicates", () => {
  const tasks = [task("model", "failed"), task("api", "blocked", ["model"]), task("db", "completed"),
    task("ui", "blocked", ["api", "model", "db"]), task("e2e", "blocked", ["ui"])];
  assert.deepEqual(blockingRoots(tasks[4]!, tasks).map((root) => root.id), ["model"]);
  assert.deepEqual(blockingRoots(tasks[3]!, tasks).map((root) => root.id), ["model"]);
  assert.deepEqual(blockingRoots(tasks[2]!, tasks), []);
});

test("blockingRoots keeps a blocked dependency whose own cause is gone, and survives cycles", () => {
  const tasks = [task("a", "blocked", ["b"]), task("b", "blocked", ["a"]), task("c", "cancelled"), task("d", "blocked", ["a", "c"])];
  assert.deepEqual(blockingRoots(tasks[3]!, tasks).map((root) => root.id), ["b", "c"]);
});

test("waitingOn lists unfinished and deleted dependencies in declared order", () => {
  const tasks = [task("model", "completed"), task("api", "running"), task("ui", "pending", ["api", "gone", "model"])];
  assert.deepEqual(waitingOn(tasks[2]!, tasks), ["api", "gone"]);
});
