import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteJournal } from "../src/core/sqlite-journal.js";
import { Orchestrator } from "../src/core/orchestrator.js";

const task = { id: "t", projectId: "p", agentId: "a", title: "Task", instruction: "do it", allowedPaths: [], dependsOn: [] };

test("read-only journal reads next to a live writer, takes no lock and refuses every write", () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-readonly-"));
  const path = join(root, "events.sqlite");
  const writer = new SqliteJournal(path);
  try {
    writer.append({ type: "project.created", project: { id: "p", workspaceRoot: root } });
    assert.ok(existsSync(`${path}.lock`));
    const reader = SqliteJournal.openReadOnly(path);
    try {
      assert.equal(reader.all().length, 1);
      writer.append({ type: "task.created", task });
      assert.equal(reader.all().length, 2, "sees what the writer commits after it opened");
      assert.throws(() => reader.append({ type: "task.started", projectId: "p", taskId: "t" }), /salt-okunur/);
      assert.throws(() => reader.saveCheckpoint("{}", null), /salt-okunur/);
      assert.throws(() => reader.compact(join(root, "archive.sqlite")), /salt-okunur/);
    } finally { reader.close(); }
    assert.ok(existsSync(`${path}.lock`), "closing the reader leaves the writer's lock alone");
    writer.append({ type: "task.started", projectId: "p", taskId: "t" });
  } finally { writer.close(); rmSync(root, { recursive: true, force: true }); }
});

test("read-only journal refuses a missing file instead of creating one", () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-readonly-"));
  try {
    assert.throws(() => SqliteJournal.openReadOnly(join(root, "missing.sqlite")), /bulunamadı/);
    assert.equal(existsSync(join(root, "missing.sqlite")), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("replay-only orchestrator leaves running tasks and open permission requests as they are", () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-readonly-"));
  const path = join(root, "events.sqlite");
  const writer = new SqliteJournal(path);
  try {
    writer.append({ type: "project.created", project: { id: "p", workspaceRoot: root } });
    writer.append({ type: "task.created", task });
    writer.append({ type: "task.started", projectId: "p", taskId: "t" });
    writer.append({ type: "permission.requested", projectId: "p", taskId: "t", executionId: "e", requestId: "r", provider: "mock", kind: "command", digest: "d", expiresAt: "2026-01-01" });
    const count = writer.all().length;
    const reader = SqliteJournal.openReadOnly(path);
    try {
      const engine = new Orchestrator(reader, undefined, { replayOnly: true });
      assert.equal(engine.snapshot("p").tasks[0]!.status, "running");
      assert.equal(writer.all().length, count, "no recovery events appended");
      assert.throws(() => engine.cancelTask("t"), /Salt-okunur/);
    } finally { reader.close(); }
  } finally { writer.close(); rmSync(root, { recursive: true, force: true }); }
});

test("read-only replay over a compacted journal with an archive matches the writer's snapshot", () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-readonly-"));
  const path = join(root, "events.sqlite");
  let writer = new SqliteJournal(path);
  try {
    writer.append({ type: "project.created", project: { id: "p", workspaceRoot: root } });
    writer.append({ type: "task.created", task });
    writer.append({ type: "task.completed", projectId: "p", taskId: "t", summary: "done" });
    new Orchestrator(writer).checkpoint();
    writer.close();
    writer = new SqliteJournal(path);
    writer.compact(join(root, "archive.sqlite"));
    writer.append({ type: "task.created", task: { ...task, id: "u", title: "After compaction" } });
    const expected = new Orchestrator(writer).snapshot("p", false);
    const reader = SqliteJournal.openReadOnly(path);
    try {
      assert.deepEqual(new Orchestrator(reader, undefined, { replayOnly: true }).snapshot("p", false), expected);
    } finally { reader.close(); }
  } finally { writer.close(); rmSync(root, { recursive: true, force: true }); }
});
