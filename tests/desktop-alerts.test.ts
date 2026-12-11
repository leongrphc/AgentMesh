import test from "node:test";
import assert from "node:assert/strict";
import type { TaskStatus } from "../src/core/contracts.js";
import { AlertTracker, runSummary, type AlertState } from "../src/desktop/alerts.js";

const state = (busy: boolean, tasks: Array<[string, TaskStatus]>, permissions: AlertState["permissions"] = [], projectId = "p"): AlertState =>
  ({ projectId, busy, permissions, tasks: tasks.map(([id, status]) => ({ id, title: `T ${id}`, status })) });

test("opening a project is silent; later changes alert once", () => {
  const tracker = new AlertTracker();
  assert.deepEqual(tracker.next(state(false, [["a", "pending_review"], ["b", "failed"]], [{ id: "x", taskId: "a", kind: "file" }])), []);
  assert.deepEqual(tracker.next(state(false, [["a", "pending_review"], ["b", "failed"]], [{ id: "x", taskId: "a", kind: "file" }])), [], "nothing changed");
  const permission = tracker.next(state(false, [["a", "pending_review"], ["b", "failed"]], [{ id: "y", taskId: "b", kind: "command" }]));
  assert.deepEqual(permission, [{ title: "AgentMesh · İzin bekleniyor", body: "b (komut)" }]);
});

test("a run alerts on reviews and failures, then sends one summary when it ends", () => {
  const tracker = new AlertTracker();
  tracker.next(state(false, [["a", "pending"], ["b", "pending"], ["c", "pending"]]));
  assert.deepEqual(tracker.next(state(true, [["a", "running"], ["b", "running"], ["c", "pending"]])), []);
  assert.deepEqual(tracker.next(state(true, [["a", "pending_review"], ["b", "running"], ["c", "running"]])).map((alert) => alert.title), ["AgentMesh · İnceleme hazır"]);
  const end = tracker.next(state(false, [["a", "pending_review"], ["b", "completed"], ["c", "failed"]]));
  assert.deepEqual(end.map((alert) => alert.title), ["AgentMesh · Görev başarısız", "AgentMesh · Çalışma bitti"]);
  assert.equal(end.at(-1)!.body, "1 tamamlandı · 1 inceleme bekliyor · 1 dikkat gerekiyor");
  assert.deepEqual(tracker.next(state(false, [["a", "pending_review"], ["b", "completed"], ["c", "failed"]])), [], "the summary is not repeated");
});

test("switching projects resets and stays silent", () => {
  const tracker = new AlertTracker();
  tracker.next(state(true, [["a", "running"]]));
  assert.deepEqual(tracker.next(state(false, [["z", "failed"]], [], "other")), []);
});

test("run summary text", () => {
  assert.equal(runSummary([]), undefined);
  assert.equal(runSummary(["running"]), undefined);
  assert.equal(runSummary(["completed", "completed", "cancelled"]), "2 tamamlandı · 1 durduruldu");
});
