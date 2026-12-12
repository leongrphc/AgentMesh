import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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

test("watch shows the board read-only while another process holds the project open", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-watch-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.equal((await cli("tr", ...base, "task", "add", "Model", "--id", "model")).code, 0);
    assert.equal((await cli("tr", ...base, "task", "add", "Ekran", "--id", "ui", "--after", "model")).code, 0);

    // The desktop app keeps the journal (and its lock) open; a running task stays running for the viewer.
    const path = join(data, "repos", repositoryKey(init.root), "events.sqlite");
    const desktop = new SqliteJournal(path);
    try {
      desktop.append({ type: "task.started", projectId: init.projectId, taskId: "model" });
      const before = desktop.all().length;
      assert.match((await cli("tr", ...base, "status")).err, /kilitli|açık/, "a normal command still refuses the locked project");

      const tr = await cli("tr", ...base, "watch", "--once");
      assert.equal(tr.code, 0, tr.err);
      assert.match(tr.out, /agentmesh watch/);
      assert.match(tr.out, /1 görev çalışıyor/);
      assert.match(tr.out, /model\s+Model/);
      assert.match(tr.out, /Son etkinlik/);
      assert.doesNotMatch(tr.out, /Ctrl\+C/, "--once draws one frame without the exit hint");

      const en = JSON.parse((await cli("en", ...base, "--json", "watch", "--once")).out) as {
        type: string; tasks: Array<{ id: string; status: string }>; recent: Array<{ text: string }>;
      };
      assert.equal(en.type, "state");
      assert.deepEqual(en.tasks.map((task) => [task.id, task.status]), [["model", "running"], ["ui", "pending"]]);
      assert.equal(en.recent.at(-1)!.text, "Agent started working");
      assert.equal(desktop.all().length, before, "watching wrote nothing");
    } finally { desktop.close(); }

    const bad = await cli("en", ...base, "watch", "--interval", "0.1");
    assert.equal(bad.code, 2);
    assert.match(bad.err, /between 0.5 and 60/);
    const fresh = join(root, "fresh");
    mkdirSync(fresh);
    writeFileSync(join(fresh, "b.txt"), "b\n");
    await cli("tr", "--dir", fresh, "--data", data, "init");
    rmSync(join(data, "repos"), { recursive: true, force: true });
    const missing = await cli("en", "--dir", fresh, "--data", data, "watch", "--once");
    assert.equal(missing.code, 2);
    assert.match(missing.err, /No AgentMesh project for this folder/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("task id completion is read-only and export refuses to overwrite without --force", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-ids-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    await cli("tr", ...base, "init");
    rmSync(data, { recursive: true, force: true });
    // A TAB in a repository without a project must not create one.
    assert.equal((await cli("tr", ...base, "__ids")).out, "");
    assert.equal(existsSync(data), false);

    await cli("tr", ...base, "task", "add", "Model", "--id", "model");
    const desktop = new SqliteJournal(join(data, "repos", repositoryKey(realpathSync(project)), "events.sqlite"));
    try { assert.equal((await cli("tr", ...base, "__ids")).out, "model", "works while another process holds the lock"); }
    finally { desktop.close(); }

    writeFileSync(join(project, "plan.json"), "keep me\n");
    const refused = await cli("en", ...base, "export", "-o", "plan.json");
    assert.equal(refused.code, 2);
    assert.match(refused.err, /already exists/);
    assert.equal(readFileSync(join(project, "plan.json"), "utf8"), "keep me\n");
    assert.equal((await cli("en", ...base, "export", "-o", "plan.json", "--force")).code, 0);
    assert.match(readFileSync(join(project, "plan.json"), "utf8"), /agentmesh-tasks/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("watch shows manager mode and the manager's decisions", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-watch-mgr-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("tr", ...base, "--json", "init")).out) as { projectId: string; root: string };
    await cli("tr", ...base, "settings", "set", "managerAgentId=claude", "managerEscalateAgentId=claude");
    await cli("tr", ...base, "task", "add", "Model", "--id", "model", "-a", "codex");
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.manager.reviewed", projectId: init.projectId, taskId: "model",
        review: { at: new Date().toISOString(), decision: "changes", agentId: "codex", by: "claude", feedback: "Handle empty input\nand more" } });
    } finally { journal.close(); }
    const tr = (await cli("tr", ...base, "watch", "--once")).out;
    assert.match(tr, /Yönetici modu: @claude · tur sınırı 3 · yedek @claude/);
    assert.match(tr, /Yönetici düzeltme istedi · @codex: Handle empty input/);
    const en = (await cli("en", ...base, "watch", "--once")).out;
    assert.match(en, /Manager asked for changes · @codex: Handle empty input/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("report prints the manager's last report, read-only, also while the app holds the project", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-report-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("en", ...base, "--json", "init")).out) as { projectId: string; root: string };
    assert.match((await cli("en", ...base, "report")).out, /No manager report yet/);
    const desktop = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      desktop.append({ type: "manager.report.recorded", projectId: init.projectId, report: { at: new Date().toISOString(), agentId: "claude", text: "## Done\nAll good." } });
      const text = await cli("en", ...base, "report");
      assert.equal(text.code, 0, text.err);
      assert.match(text.out, /Manager report  @claude[\s\S]*## Done\nAll good\./);
      const json = JSON.parse((await cli("en", ...base, "--json", "report")).out) as { report: { agentId: string; text: string } };
      assert.equal(json.report.text, "## Done\nAll good.");
    } finally { desktop.close(); }
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("status shows manager mode and points at the manager report", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-status-mgr-"));
  const project = join(root, "project"), data = join(root, "data");
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const init = JSON.parse((await cli("en", ...base, "--json", "init")).out) as { projectId: string; root: string };
    await cli("en", ...base, "settings", "set", "managerAgentId=claude", "managerMaxRounds=2");
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try { journal.append({ type: "manager.report.recorded", projectId: init.projectId, report: { at: new Date().toISOString(), agentId: "claude", text: "Done." } }); }
    finally { journal.close(); }
    const text = (await cli("en", ...base, "status")).out;
    assert.match(text, /Manager\s+Manager mode: @claude · round limit 2/);
    assert.match(text, /Manager report \(.+\): agentmesh report/);
    const json = JSON.parse((await cli("en", ...base, "--json", "status")).out) as { manager: { agentId: string; maxRounds: number; report: { at: string } | null } };
    assert.deepEqual([json.manager.agentId, json.manager.maxRounds, !!json.manager.report], ["claude", 2, true]);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
