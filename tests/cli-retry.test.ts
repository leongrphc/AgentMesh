import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";
import { SqliteJournal } from "../src/core/sqlite-journal.js";
import { repositoryKey } from "../src/desktop/folder-project.js";

async function cli(...argv: string[]) { return cliIn("tr", ...argv); }

async function cliIn(lang: "tr" | "en", ...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", "--lang", lang, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("task retry --failed queues every failed or blocked task and nothing else", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-retry-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli(...base, "--json", "init")).out) as { projectId: string; root: string };
    for (const title of ["Bir", "İki", "Üç"]) assert.equal((await cli(...base, "task", "add", title)).code, 0);

    const none = await cli(...base, "task", "retry", "--failed");
    assert.equal(none.code, 0);
    assert.match(none.out, /Başarısız ya da engellenmiş görev yok/);

    // No agent runs in tests: record the failures straight into the project's journal.
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.failed", projectId: init.projectId, taskId: "bir", error: "usage limit reached" });
      journal.append({ type: "task.failed", projectId: init.projectId, taskId: "uc", error: "spawn claude ENOENT" });
    } finally { journal.close(); }

    const status = await cli(...base, "status");
    assert.match(status.out, /2 görev başarısız ya da engellendi\. Hepsini yeniden dene: agentmesh task retry --failed/);
    const statusEn = await cliIn("en", ...base, "status");
    assert.match(statusEn.out, /2 tasks failed or are blocked\. Retry them all: agentmesh task retry --failed/);
    const failedOnly = JSON.parse((await cli(...base, "--json", "tasks", "--status", "failed,blocked")).out) as Array<{ id: string }>;
    assert.deepEqual(failedOnly.map((task) => task.id), ["bir", "uc"]);
    const pendingText = await cli(...base, "tasks", "--status=pending");
    assert.match(pendingText.out, /iki/);
    assert.doesNotMatch(pendingText.out, /\bbir\b|\buc\b/);
    const bad = await cli(...base, "tasks", "--status", "failed,nope");
    assert.equal(bad.code, 2);
    assert.match(bad.err, /Bilinmeyen durum: nope/);
    assert.equal((await cli(...base, "task", "retry", "bir", "--failed")).code, 2, "--failed takes no id");
    const retried = await cli(...base, "--json", "task", "retry", "--failed");
    assert.equal(retried.code, 0, retried.err);
    const tasks = JSON.parse(retried.out) as Array<{ id: string; status: string }>;
    assert.deepEqual(tasks.map((task) => [task.id, task.status]), [["bir", "pending"], ["uc", "pending"]]);
    const all = JSON.parse((await cli(...base, "--json", "tasks")).out) as Array<{ id: string; status: string }>;
    assert.ok(all.every((task) => task.status === "pending"));
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
