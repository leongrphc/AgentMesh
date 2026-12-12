import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";

function findJournal(dir: string): string | undefined {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { const found = findJournal(path); if (found) return found; }
    else if (entry.name.endsWith(".sqlite")) return path;
  }
  return undefined;
}

test("a project open in the desktop app gives a clear message instead of a lock path", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-lock-"));
  try {
    const project = join(root, "p"), data = join(root, "d");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const run = async (...argv: string[]) => {
      const out: string[] = [], err: string[] = [];
      const code = await runCli(["--no-color", "--dir", project, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    assert.equal((await run("init")).code, 0);
    const journal = findJournal(data);
    assert.ok(journal, "journal created");
    // A live process (this one) holding the lock as the desktop app.
    writeFileSync(`${journal}.lock`, JSON.stringify({ pid: process.pid, owner: "desktop", created: new Date().toISOString() }));
    const tr = await run("--lang", "tr", "status");
    assert.equal(tr.code, 1);
    assert.match(tr.err, /masaüstü uygulamasında açık \(PID \d+\)\. Önce uygulamayı kapatın/);
    assert.doesNotMatch(tr.err, /\.lock/);
    const en = await run("--lang", "en", "--json", "status");
    assert.equal(en.out, "", "stdout stays clean for scripts");
    assert.deepEqual(Object.keys(JSON.parse(en.err)), ["error", "code"]);
    assert.match(JSON.parse(en.err).error, /open in the desktop app/);
    assert.equal(JSON.parse(en.err).code, 1);
    writeFileSync(`${journal}.lock`, JSON.stringify({ pid: process.pid, owner: "cli" }));
    assert.match((await run("--lang", "en", "status")).err, /another agentmesh command/);
    rmSync(`${journal}.lock`);
    assert.equal((await run("status")).code, 0, "works again once the lock is gone");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
