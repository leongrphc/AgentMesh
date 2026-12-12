import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";
import { SqliteJournal } from "../src/core/sqlite-journal.js";
import { repositoryKey } from "../src/desktop/folder-project.js";

async function cli(lang: "tr" | "en", ...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", "--lang", lang, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("task show lists dependency statuses and what a queued task waits on", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-show-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.equal((await cli("tr", ...base, "task", "add", "Model", "--id", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Api", "--id", "api")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Ekran", "--id", "ui", "--after", "model,api")).code, 0);
    // No agent runs in tests: complete one dependency straight in the journal.
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try { journal.append({ type: "task.completed", projectId: init.projectId, taskId: "model", summary: "done" }); }
    finally { journal.close(); }

    const json = JSON.parse((await cli("tr", ...base, "--json", "task", "show", "ui")).out) as { dependsOnStatus: Record<string, string> };
    assert.deepEqual(json.dependsOnStatus, { model: "completed", api: "pending" });
    const tr = await cli("tr", ...base, "task", "show", "ui");
    assert.match(tr.out, /Başlamak için bekliyor: api/);
    const en = await cli("en", ...base, "task", "show", "ui");
    assert.match(en.out, /Waiting to start on: api/);
    assert.doesNotMatch((await cli("tr", ...base, "task", "show", "model")).out, /bekliyor/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("task show explains a blocked task through blocked dependencies to the failed root", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-blocked-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.equal((await cli("tr", ...base, "task", "add", "Model", "--id", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Ekran", "--id", "ui", "--after", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Test", "--id", "e2e", "--after", "ui")).code, 0);
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.failed", projectId: init.projectId, taskId: "model", error: "usage limit reached" });
      journal.append({ type: "task.blocked", projectId: init.projectId, taskId: "ui" });
      journal.append({ type: "task.blocked", projectId: init.projectId, taskId: "e2e" });
    } finally { journal.close(); }

    const tr = await cli("tr", ...base, "task", "show", "e2e");
    assert.match(tr.out, /Engelleyen: model \(Başarısız\)/);
    assert.match(tr.out, /agentmesh task retry --failed/);
    const en = await cli("en", ...base, "task", "show", "ui");
    assert.match(en.out, /Blocked by: model \(Failed\)/);
    const json = JSON.parse((await cli("tr", ...base, "--json", "task", "show", "e2e")).out) as { blockedBy: string[] };
    assert.deepEqual(json.blockedBy, ["model"]);
    assert.equal((JSON.parse((await cli("tr", ...base, "--json", "task", "show", "model")).out) as { blockedBy?: string[] }).blockedBy, undefined);

    // The task list marks blocked rows with their root, also when filtered down to blocked ones.
    const listed = (await cli("tr", ...base, "tasks", "--status", "blocked")).out;
    assert.match(listed, /e2e .*← ui  ⊘ model/);
    assert.match(listed, /ui .*← model  ⊘ model/);
    assert.match((await cli("tr", ...base, "tasks")).out, /^\s+✕\s+model\s+Model\s+claude\s*$/m);
    const statusJson = JSON.parse((await cli("tr", ...base, "--json", "status")).out) as { blocked: Array<{ id: string; roots: string[] }> };
    assert.deepEqual(statusJson.blocked, [{ id: "ui", roots: ["model"] }, { id: "e2e", roots: ["model"] }]);
    // status names the root cause next to the bulk retry hint.
    assert.match((await cli("tr", ...base, "status")).out, /Kök neden: model\.  3 görev başarısız ya da engellendi\. Hepsini yeniden dene: agentmesh task retry --failed/);
    assert.match((await cli("en", ...base, "status")).out, /Root cause: model\.  3 tasks failed or are blocked\./);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("status points at a cancelled root that retry --failed would not requeue", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-root-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.equal((await cli("tr", ...base, "task", "add", "Model", "--id", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Ekran", "--id", "ui", "--after", "model")).code, 0);
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.cancelled", projectId: init.projectId, taskId: "model" });
      journal.append({ type: "task.blocked", projectId: init.projectId, taskId: "ui" });
    } finally { journal.close(); }
    const tr = await cli("tr", ...base, "status");
    assert.match(tr.out, /Kök neden: model\. Önce onu düzeltin: agentmesh task show model   ·   yeniden dene: agentmesh task retry model/);
    assert.doesNotMatch(tr.out, /retry --failed/);
    const json = JSON.parse((await cli("en", ...base, "--json", "status")).out) as { next: string };
    assert.equal(json.next, "Root cause: model. Fix it first: agentmesh task show model   ·   retry: agentmesh task retry model");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("task show tells how to restart a cancelled or interrupted task", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-stopped-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.equal((await cli("tr", ...base, "task", "add", "Model", "--id", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Api", "--id", "api")).code, 0);
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.cancelled", projectId: init.projectId, taskId: "model" });
      journal.append({ type: "task.interrupted", projectId: init.projectId, taskId: "api" });
    } finally { journal.close(); }
    const cancelled = await cli("tr", ...base, "task", "show", "model");
    assert.match(cancelled.out, /Ne yapmalı\n\s+Görev durduruldu\. Yeniden sıraya al: agentmesh task retry model   ·   başka ajana ver: agentmesh task assign model <ajan>/);
    const interrupted = await cli("en", ...base, "task", "show", "api");
    assert.match(interrupted.out, /What to do\n\s+The run was interrupted .* Requeue: agentmesh task retry api/);
    const json = JSON.parse((await cli("en", ...base, "--json", "task", "show", "model")).out) as { hint?: string };
    assert.equal(json.hint, "The task was stopped. Requeue: agentmesh task retry model   ·   hand to another agent: agentmesh task assign model <agent>");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
