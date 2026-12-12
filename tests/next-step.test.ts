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

test("next step follows the UI language", () => {
  const tasks = [task("model", "running"), task("ui", "pending", ["model"])];
  assert.match(nextStep(tasks[1]!, true, tasks, "en")!, /^Waiting on its dependencies\./);
  assert.match(nextStep(tasks[1]!, false, tasks, "en")!, /“Start agents” runs them first/);
  assert.match(nextStep(task("x", "blocked"), false, tasks, "en")!, /^It did not start because a task it depends on/);
  for (const status of ["pending", "running", "pending_review", "blocked", "failed", "needs_review", "cancelled"] as const) {
    const en = nextStep(task("t", status), false, [], "en")!;
    assert.ok(en && !/[ğüşıöçİĞÜŞÖÇ]/.test(en), `${status}: ${en}`);
    assert.notEqual(en, nextStep(task("t", status), false, [], "tr"));
  }
});
