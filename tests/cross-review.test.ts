import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MockAgent } from "../src/adapters/mock.js";
import { Orchestrator } from "../src/core/orchestrator.js";
import { SqliteJournal } from "../src/core/sqlite-journal.js";
import { DesktopService } from "../src/desktop/service.js";

test("recordCrossReview persists across SQLite checkpoints and clears on changes or retry", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-cross-review-"));
  const db = join(root, "events.sqlite");
  const journal = new SqliteJournal(db);
  try {
    const engine = new Orchestrator(journal);
    engine.registerAgent(new MockAgent("dev", async () => ({ summary: "done" })));
    engine.registerAgent(new MockAgent("rev", async () => ({ summary: "rev" })));
    engine.createProject({ id: "p", workspaceRoot: root });
    engine.updateSettings("p", { autoReviewAgentId: "rev" });
    engine.addTask({ id: "t1", projectId: "p", agentId: "dev", title: "İş", instruction: "yap", dependsOn: [], allowedPaths: ["**"] });

    assert.throws(() => engine.recordCrossReview("t1", {
      reviewerAgentId: "rev", summary: "ok", digest: "short", at: new Date().toISOString(),
    }), /Geçersiz çapraz inceleme/);

    const digest = "a".repeat(64);
    journal.append({
      type: "task.review.requested",
      projectId: "p",
      taskId: "t1",
      digest,
      result: { summary: "done" },
    });
    const engineWithReview = new Orchestrator(journal);
    engineWithReview.recordCrossReview("t1", {
      reviewerAgentId: "rev", summary: "- Kenar durum kontrol edildi", digest, at: new Date().toISOString(),
    });
    assert.equal(engineWithReview.snapshot("p", false).tasks[0]?.crossReview?.reviewerAgentId, "rev");

    engineWithReview.checkpoint();
    journal.close();

    const reopened = new SqliteJournal(db);
    try {
      const engine2 = new Orchestrator(reopened);
      const snap = engine2.snapshot("p", false);
      assert.equal(snap.project.settings?.autoReviewAgentId, "rev");
      assert.equal(snap.tasks[0]?.crossReview?.digest, digest);
      engine2.requestChanges("t1", "Düzelt");
      assert.equal(engine2.snapshot("p", false).tasks[0]?.crossReview, undefined);
    } finally {
      reopened.close();
    }
  } finally {
    journal.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("DesktopService runCrossReview works read-only in demo mode", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-demo-cr-"));
  const service = new DesktopService(root);
  try {
    service.openDemo();
    const record = await service.runCrossReview("plan", "reviewer");
    assert.equal(record.reviewerAgentId, "reviewer");
    assert.match(record.summary, /@reviewer/);
    assert.equal(service.state().snapshot.tasks.find((t) => t.id === "plan")?.crossReview?.reviewerAgentId, "reviewer");
  } finally {
    await service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
