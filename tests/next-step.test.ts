import test from "node:test";
import assert from "node:assert/strict";
import type { TaskRecord } from "../src/core/contracts.js";
import { nextStep } from "../desktop/next-step.js";

const task = (id: string, status: TaskRecord["status"], dependsOn: string[] = []) => ({ id, status, dependsOn }) as unknown as TaskRecord;

test("a queued task waiting on dependencies says so instead of 'ready'", () => {
  const tasks = [task("model", "running"), task("ui", "pending", ["model"]), task("docs", "pending")];
  assert.match(nextStep(tasks[1]!, true, tasks)!, /^Bağımlılıklarını bekliyor\. Onlar tamamlanınca/);
  assert.match(nextStep(tasks[1]!, false, tasks)!, /“Ajanları başlat” önce onları çalıştırır/);
  assert.match(nextStep(tasks[2]!, false, tasks)!, /^Hazır\./);
  assert.match(nextStep(tasks[2]!, true, tasks)!, /^Sırada\./);
});

test("completed dependencies leave a queued task ready; blocked differs from failed", () => {
  const tasks = [task("model", "completed"), task("ui", "pending", ["model"])];
  assert.match(nextStep(tasks[1]!, false, tasks)!, /^Hazır\./);
  assert.match(nextStep(task("x", "blocked", ["model"]), false, tasks)!, /^Bağlı olduğu bir görev tamamlanamadığı/);
  assert.match(nextStep(task("y", "failed"), false, tasks)!, /^Görev tamamlanamadı/);
  assert.equal(nextStep(task("z", "completed"), false, tasks), undefined);
});
