import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DesktopService } from "../src/desktop/service.js";
import { buildPrSummary, formatBytes } from "../desktop/pr-summary.js";

test("storageStats reports demo journal footprint and cleanStorage compacts active journal", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-storage-"));
  const service = new DesktopService(root);
  try {
    service.openDemo();
    const before = service.storageStats();
    assert.equal(before.worktreesBytes, 0);
    assert.ok(before.journalBytes > 0);
    assert.ok(before.activeEvents >= 5);
    assert.equal(before.archiveCount, 0);

    const cleaned = service.cleanStorage({ compactJournal: true });
    assert.equal(cleaned.compacted, true);
    assert.equal(cleaned.stats.activeEvents, 0);
    assert.equal(cleaned.stats.archiveCount, 1);
    assert.ok(cleaned.stats.archivesBytes > 0);
  } finally {
    await service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("buildPrSummary distinguishes verified tests from self-reported tests and integration commits", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-pr-"));
  const repo = join(root, "repo");
  mkdirSync(join(repo, "src"), { recursive: true });
  execFileSync("git", ["-C", repo, "init", "-b", "main"]);
  execFileSync("git", ["-C", repo, "config", "user.name", "AgentMesh"]);
  execFileSync("git", ["-C", repo, "config", "user.email", "agentmesh@example.invalid"]);
  writeFileSync(join(repo, "src", "app.ts"), "export const v = 1;\n");
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", ["-C", repo, "commit", "-m", "init"]);

  const service = new DesktopService(join(root, "data"));
  try {
    const state = service.openFolder(repo);
    state.snapshot.tasks.push({
      id: "t1", projectId: state.snapshot.project.id, title: "Özellik A", instruction: "x",
      agentId: state.agents[0]!.id, dependsOn: [], allowedPaths: ["**"], status: "completed",
      summary: "A tamamlandı",
      tests: [
        { name: "npm test", status: "passed", command: "npm test", source: "agentmesh" },
        { name: "Lint", status: "passed" },
      ],
      usage: { durationMs: 5000, runs: 1, costUsd: 0.02, inputTokens: 1200 },
    });
    const md = buildPrSummary(state, [
      { hash: "a".repeat(40), shortHash: "aaaaaaa", subject: "Merge commit 'x'", date: new Date().toISOString(), parents: 2, pending: true, taskId: "t1" },
    ], "tr");
    assert.match(md, /1\/1 görev tamamlandı/);
    assert.match(md, /\[Doğrulandı\] npm test/);
    assert.match(md, /\[Ajan raporu\] Lint/);
    assert.match(md, /aaaaaaa.*\[t1\]/);
    assert.equal(formatBytes(1536), "1.5 KB");
  } finally {
    await service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
