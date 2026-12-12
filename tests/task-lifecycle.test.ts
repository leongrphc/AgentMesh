import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MockAgent } from "../src/adapters/mock.js";
import { Orchestrator } from "../src/core/orchestrator.js";
import { SqliteJournal } from "../src/core/sqlite-journal.js";

test("pending tasks can be edited, validated against cycles and deleted cleanly across SQLite checkpoints", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-lifecycle-"));
  const db = join(root, "events.sqlite");
  const journal = new SqliteJournal(db);
  try {
    const engine = new Orchestrator(journal);
    engine.registerAgent(new MockAgent("a", async () => ({ summary: "a ok" })));
    engine.registerAgent(new MockAgent("b", async () => ({ summary: "b ok" })));
    engine.createProject({ id: "p", workspaceRoot: root });
    engine.addTask({ id: "t1", projectId: "p", agentId: "a", title: "Birinci", instruction: "ilk", dependsOn: [], allowedPaths: ["src/**"] });
    engine.addTask({ id: "t2", projectId: "p", agentId: "b", title: "İkinci", instruction: "sonra", dependsOn: ["t1"], allowedPaths: ["src/**"] });
    engine.addTask({ id: "t3", projectId: "p", agentId: "b", title: "Üçüncü", instruction: "silinecek", dependsOn: [], allowedPaths: ["src/**"] });

    assert.throws(() => engine.deleteTask("t1"), /bağımlı başka görevler/);
    assert.throws(() => engine.updateTask({
      id: "t1", projectId: "p", agentId: "a", title: "Döngü", instruction: "döngü", dependsOn: ["t2"], allowedPaths: ["src/**"],
    }), /Döngüsel/);

    engine.updateTask({
      id: "t1", projectId: "p", agentId: "b", model: "custom-1", title: "Birinci güncel",
      instruction: "yeni talimat", dependsOn: [], allowedPaths: ["docs/**"], contextKeys: ["k1"],
    });
    engine.deleteTask("t3");

    let snap = engine.snapshot("p", false);
    assert.equal(snap.tasks.length, 2);
    const updated = snap.tasks.find((t) => t.id === "t1")!;
    assert.equal(updated.title, "Birinci güncel");
    assert.equal(updated.agentId, "b");
    assert.equal(updated.model, "custom-1");
    assert.deepEqual(updated.allowedPaths, ["docs/**"]);
    assert.deepEqual(updated.contextKeys, ["k1"]);

    engine.checkpoint();
    journal.close();

    const reopenedJournal = new SqliteJournal(db);
    try {
      const reopened = new Orchestrator(reopenedJournal);
      reopened.registerAgent(new MockAgent("a", async () => ({ summary: "a ok" })));
      reopened.registerAgent(new MockAgent("b", async () => ({ summary: "b ok" })));
      snap = reopened.snapshot("p", false);
      assert.equal(snap.tasks.length, 2);
      assert.equal(snap.tasks.find((t) => t.id === "t1")?.title, "Birinci güncel");
      assert.equal(snap.tasks.find((t) => t.id === "t3"), undefined);

      await reopened.run("p", 2);
      assert.throws(() => reopened.updateTask({
        id: "t1", projectId: "p", agentId: "a", title: "Geç", instruction: "x", dependsOn: [], allowedPaths: ["src/**"],
      }), /henüz başlamamış/);
      assert.throws(() => reopened.deleteTask("t2"), /henüz başlamamış/);
    } finally {
      reopenedJournal.close();
    }
  } finally {
    journal.close();
    rmSync(root, { recursive: true, force: true });
  }
});
