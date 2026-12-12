import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, runCli, UsageError } from "../src/harness/cli.js";

async function cli(...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", "--lang", "tr", ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("argument parser handles aliases, values, inline values and the -- separator", () => {
  const parsed = parseArgs(["task", "add", "Başlık", "-m", "Talimat", "-a", "codex", "--after=a,b", "--json", "--", "--literal"]);
  assert.deepEqual(parsed.positional, ["task", "add", "Başlık", "--literal"]);
  assert.equal(parsed.flags.get("--message"), "Talimat");
  assert.equal(parsed.flags.get("--agent"), "codex");
  assert.equal(parsed.flags.get("--after"), "a,b");
  assert.equal(parsed.flags.get("--json"), true);
  assert.throws(() => parseArgs(["task", "add", "-m"]), UsageError);
});

test("help, version and unknown commands", async () => {
  assert.match((await cli("help")).out, /agentmesh .*task add <başlık>/s);
  assert.match((await cli("--version")).out, /^\d+\.\d+\.\d+$/);
  const unknown = await cli("bogus");
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /Bilinmeyen komut: bogus/);
});

test("folder workflow: init, add tasks, list, show and remove without running agents", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-cli-"));
  const project = join(root, "project");
  const data = join(root, "data");
  try {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(project);
    writeFileSync(join(project, "math.ts"), "export const add = (a: number, b: number) => a + b;\n");
    const base = ["--dir", project, "--data", data];
    const before = await cli(...base, "status");
    assert.equal(before.code, 2, "status must not silently create a repository");
    assert.match(before.err, /agentmesh init/);

    const init = await cli(...base, "--json", "init");
    assert.equal(init.code, 0, init.err);
    const created = JSON.parse(init.out) as { projectId: string; agents: string[]; notice?: string };
    assert.ok(created.projectId);
    assert.match(created.notice ?? "", /ilk commit/);

    assert.equal((await cli(...base, "task", "add", "Çarpma ekle", "-m", "multiply ekle")).code, 0);
    const second = await cli(...base, "--json", "task", "add", "Testleri yaz", "--after", "carpma-ekle", "--paths", "tests/**");
    assert.equal(second.code, 0, second.err);
    assert.deepEqual(JSON.parse(second.out).dependsOn, ["carpma-ekle"]);
    assert.deepEqual(JSON.parse(second.out).allowedPaths, ["tests/**"]);
    const duplicate = await cli(...base, "--json", "task", "add", "Çarpma ekle");
    assert.equal(JSON.parse(duplicate.out).id, "carpma-ekle-2", "a repeated title gets a free id");
    const missingDep = await cli(...base, "task", "add", "X", "--after", "yok");
    assert.equal(missingDep.code, 2);

    const status = JSON.parse((await cli(...base, "--json", "status")).out) as { counts: Record<string, number>; next: string };
    assert.equal(status.counts.pending, 3);
    assert.match(status.next, /agentmesh run/);

    const human = await cli(...base, "tasks");
    assert.match(human.out, /Sırada 3/);
    assert.match(human.out, /testleri-yaz .*← carpma-ekle/);

    assert.match((await cli(...base, "task", "show", "testleri-yaz")).out, /Bağımlılık\s+carpma-ekle/);
    assert.equal((await cli(...base, "task", "rm", "carpma-ekle-2")).code, 0);
    assert.equal(JSON.parse((await cli(...base, "--json", "tasks")).out).length, 2);
    assert.equal((await cli(...base, "task", "show", "carpma-ekle-2")).code, 2);

    const approve = await cli(...base, "approve", "carpma-ekle");
    assert.equal(approve.code, 1, "a task that never ran cannot be approved");

    const log = JSON.parse((await cli(...base, "--json", "log")).out) as Array<{ text: string }>;
    assert.equal(log.filter((event) => event.text === "Ajan ayarları kaydedildi").length, 1, "reopening the project adds no config noise");
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test("demo runs the whole flow with mock agents and reports every task completed", async () => {
  const result = await cli("--json", "demo");
  assert.equal(result.code, 0, result.err);
  const json = result.out.slice(result.out.lastIndexOf('{\n  "type": "result"'));
  const summary = JSON.parse(json) as { tasks: Array<{ status: string }> };
  assert.ok(summary.tasks.length >= 2);
  assert.ok(summary.tasks.every((task) => task.status === "completed"));
});
