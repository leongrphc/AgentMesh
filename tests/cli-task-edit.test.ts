import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";

test("task add --file and task edit change only what is given", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-edit-"));
  try {
    const project = join(root, "p"), data = join(root, "d");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    writeFileSync(join(project, "brief.md"), "﻿# Görev\n\nGiriş sayfasına şifre sıfırlama ekle.\n");
    writeFileSync(join(project, "empty.md"), "  \n");
    const run = async (...argv: string[]) => {
      const out: string[] = [], err: string[] = [];
      const code = await runCli(["--no-color", "--lang", "tr", "--dir", project, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    const json = async (...argv: string[]) => { const result = await run("--json", ...argv); assert.equal(result.code, 0, result.out + result.err); return JSON.parse(result.out); };
    assert.equal((await run("init")).code, 0);

    await json("task", "add", "Temel");
    const added = await json("task", "add", "Şifre sıfırlama", "--file", "brief.md");
    assert.equal((await json("task", "show", added.id)).instruction, "# Görev\n\nGiriş sayfasına şifre sıfırlama ekle.", "BOM and outer whitespace are trimmed");
    assert.equal((await run("task", "add", "X", "--file", "yok.md")).code, 2);
    assert.equal((await run("task", "add", "X", "--file", "empty.md")).code, 2);
    assert.equal((await run("task", "add", "X", "--file", "brief.md", "-m", "y")).code, 2);

    const edited = await json("task", "edit", added.id, "--title", "Şifre sıfırlama akışı", "--after", "temel", "--paths", "src/**,tests/**");
    assert.deepEqual(edited.changed, ["title", "dependsOn", "allowedPaths"]);
    assert.equal(edited.title, "Şifre sıfırlama akışı");
    assert.deepEqual(edited.dependsOn, ["temel"]);
    assert.deepEqual(edited.allowedPaths, ["src/**", "tests/**"]);
    const shown = await json("task", "show", added.id);
    assert.match(shown.instruction, /şifre sıfırlama/, "instruction kept");

    const cleared = await json("task", "edit", added.id, "--after", "", "-m", "Yeni talimat");
    assert.deepEqual(cleared.changed, ["instruction", "dependsOn"]);
    assert.deepEqual(cleared.dependsOn, []);

    const nothing = await run("task", "edit", added.id);
    assert.equal(nothing.code, 2);
    assert.match(nothing.err, /Değişiklik yok/);
    assert.match((await run("task", "edit", added.id, "--after", added.id)).err, /kendisine bağımlı/);
    assert.match((await run("task", "edit", added.id, "-a", "yok")).err, /Ajan bulunamadı/);
    assert.match((await run("task", "edit", "yok", "--title", "x")).err, /Görev bulunamadı/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("a task that already ran can still get another model and agent, nothing else", async () => {
  const { SqliteJournal } = await import("../src/core/sqlite-journal.js");
  const { repositoryKey } = await import("../src/desktop/folder-project.js");
  const root = mkdtempSync(join(tmpdir(), "agentmesh-edit-model-"));
  const project = join(root, "project"), data = join(root, "data");
  const run = async (...argv: string[]) => {
    const out: string[] = [], err: string[] = [];
    const code = await runCli(["--no-color", "--lang", "en", "--dir", project, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
    return { code, out: out.join("\n"), err: err.join("\n") };
  };
  try {
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const init = JSON.parse((await run("--json", "init")).out) as { projectId: string; root: string };
    await run("task", "add", "Model", "--id", "model", "-a", "codex");
    const journal = new SqliteJournal(join(data, "repos", repositoryKey(init.root), "events.sqlite"));
    try {
      journal.append({ type: "task.started", projectId: init.projectId, taskId: "model" });
      journal.append({ type: "task.failed", projectId: init.projectId, taskId: "model", error: "The 'gpt-x' model is not supported" });
    } finally { journal.close(); }
    const modelOnly = await run("task", "edit", "model", "--model", "gpt-6.1-sol");
    assert.equal(modelOnly.code, 0, modelOnly.err);
    assert.equal((JSON.parse((await run("--json", "task", "show", "model")).out) as { status: string }).status, "failed", "a model change alone does not requeue");
    const title = await run("task", "edit", "model", "--title", "New title");
    assert.equal(title.code, 1, "other fields stay locked once a task ran");
    const handed = await run("task", "edit", "model", "--agent", "claude");
    assert.equal(handed.code, 0, handed.err);
    const shown = JSON.parse((await run("--json", "task", "show", "model")).out) as { agentId: string; status: string };
    assert.deepEqual([shown.agentId, shown.status], ["claude", "pending"], "handing over queues it again");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
