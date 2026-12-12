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
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
