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
