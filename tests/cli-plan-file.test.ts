import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TaskRecord } from "../src/core/contracts.js";
import { runCli } from "../src/harness/cli.js";
import { exportPlan, parsePlan, PlanError, planImport, type PlanFile } from "../src/desktop/plan-file.js";

const plan = (tasks: Array<Partial<PlanFile["tasks"][number]> & { id: string }>): PlanFile => ({
  format: "agentmesh-tasks", version: 1, exportedAt: "2026-12-12T00:00:00.000Z",
  tasks: tasks.map((task) => ({ title: task.id, instruction: task.id, agentId: "claude", dependsOn: [], allowedPaths: ["**"], ...task })),
});

test("export keeps the plan and drops run state", () => {
  const file = exportPlan([{ id: "a", projectId: "p", title: "A", instruction: "do a", agentId: "claude", dependsOn: [], allowedPaths: ["src/**"],
    status: "completed", summary: "done", model: "opus", usage: { durationMs: 1, runs: 1 } } as TaskRecord], "p", new Date(0));
  assert.deepEqual(file, { format: "agentmesh-tasks", version: 1, exportedAt: "1970-01-01T00:00:00.000Z", project: "p",
    tasks: [{ id: "a", title: "A", instruction: "do a", agentId: "claude", dependsOn: [], allowedPaths: ["src/**"], model: "opus" }] });
  assert.deepEqual(parsePlan(JSON.parse(JSON.stringify(file))), file);
});

test("parse rejects foreign, future and malformed files", () => {
  assert.throws(() => parsePlan({}), PlanError);
  assert.throws(() => parsePlan({ ...plan([]), version: 2 }), /version/);
  assert.throws(() => parsePlan(plan([{ id: "a", title: "" }])), /title/);
  assert.throws(() => parsePlan(plan([{ id: "../x" }])), /id/);
  assert.throws(() => parsePlan(plan([{ id: "a", allowedPaths: [] }])), /allowedPaths/);
  assert.throws(() => parsePlan(plan([{ id: "a" }, { id: "a" }])), /duplicate/);
});

test("import renames colliding ids, follows dependencies, falls back on unknown agents and orders by dependency", () => {
  const result = planImport(plan([{ id: "ui", dependsOn: ["api"], agentId: "gemini" }, { id: "api" }, { id: "docs", dependsOn: ["setup"] }]),
    ["api", "setup", "api-2"], ["claude", "codex"], "claude");
  assert.deepEqual(result.renamed, { api: "api-3" });
  assert.deepEqual(result.reassigned, { gemini: "claude" });
  assert.deepEqual(result.drafts.map((draft) => draft.id), ["api-3", "ui", "docs"]);
  assert.deepEqual(result.drafts.find((draft) => draft.id === "ui")!.dependsOn, ["api-3"]);
  assert.deepEqual(result.drafts.find((draft) => draft.id === "docs")!.dependsOn, ["setup"], "existing project task stays");
  assert.equal(planImport(plan([{ id: "x" }]), [], ["claude", "codex"], "claude", "codex").drafts[0]!.agentId, "codex");
  assert.throws(() => planImport(plan([{ id: "x", dependsOn: ["nowhere"] }]), [], ["claude"], "claude"), /x → nowhere/);
  assert.throws(() => planImport(plan([{ id: "x", dependsOn: ["y"] }, { id: "y", dependsOn: ["x"] }]), [], ["claude"], "claude"), /cycle/);
});

test("export → import round trip between two projects through the CLI", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-plan-"));
  try {
    const data = join(root, "d");
    const make = (name: string) => { const dir = join(root, name); mkdirSync(dir); writeFileSync(join(dir, "a.txt"), "a\n"); return dir; };
    const one = make("one"), two = make("two");
    const run = async (dir: string, ...argv: string[]) => {
      const out: string[] = [], err: string[] = [];
      const code = await runCli(["--no-color", "--lang", "en", "--dir", dir, "--data", data, ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    for (const dir of [one, two]) assert.equal((await run(dir, "init")).code, 0);
    await run(one, "task", "add", "API", "-m", "build the api");
    await run(one, "task", "add", "UI", "--after", "api");
    await run(two, "task", "add", "API");
    const exported = await run(one, "export", "-o", "plan.json");
    assert.equal(exported.code, 0, exported.err);
    assert.match(exported.out, /2 task\(s\) exported/);
    const file = JSON.parse(readFileSync(join(one, "plan.json"), "utf8")) as PlanFile;
    assert.deepEqual(file.tasks.map((task) => task.id), ["api", "ui"]);

    const dry = await run(two, "--json", "import", join(one, "plan.json"), "--dry-run");
    assert.deepEqual(JSON.parse(dry.out), { imported: false, tasks: ["api-2", "ui"], renamed: { api: "api-2" }, reassigned: {} });
    assert.equal(JSON.parse((await run(two, "--json", "task", "list")).out).length, 1, "dry run changes nothing");

    const real = await run(two, "import", join(one, "plan.json"));
    assert.equal(real.code, 0, real.err);
    assert.match(real.out, /2 task\(s\) imported[\s\S]*api already existed → api-2/);
    const tasks = JSON.parse((await run(two, "--json", "task", "list")).out) as Array<{ id: string; dependsOn: string[] }>;
    assert.deepEqual(tasks.map((task) => [task.id, task.dependsOn]), [["api", []], ["api-2", []], ["ui", ["api-2"]]]);

    writeFileSync(join(two, "bad.json"), "{ not json");
    const bad = await run(two, "import", "bad.json");
    assert.equal(bad.code, 2);
    assert.match(bad.err, /Invalid plan file/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("desktop service import is all or nothing and honours dry runs", async () => {
  const { DesktopService } = await import("../src/desktop/service.js");
  const root = mkdtempSync(join(tmpdir(), "agentmesh-plan-svc-"));
  const service = new DesktopService(join(root, "d"));
  try {
    const project = join(root, "p");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    service.openFolder(project);
    const agent = service.state().agents[0]!.id;
    const file = plan([{ id: "one", agentId: agent }, { id: "two", agentId: agent, dependsOn: ["one"] }]);
    assert.deepEqual(service.importPlan(file, { dryRun: true }).drafts.map((draft) => draft.id), ["one", "two"]);
    assert.equal(service.state().snapshot.tasks.length, 0);
    assert.throws(() => service.importPlan(file, { agentId: "nobody" }), /Ajan bulunamadı/);
    service.importPlan(file);
    assert.deepEqual(service.state().snapshot.tasks.map((task) => task.id), ["one", "two"]);
    assert.equal(service.exportPlan().tasks.length, 2);
    // A plan whose second task is invalid for the project leaves nothing behind.
    const broken = plan([{ id: "three", agentId: agent }, { id: "four", agentId: agent, allowedPaths: [] }]);
    assert.throws(() => service.importPlan(broken));
    assert.deepEqual(service.state().snapshot.tasks.map((task) => task.id), ["one", "two"]);
  } finally { await service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("import - reads the plan from standard input", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentmesh-plan-stdin-"));
  try {
    const data = join(root, "d"), project = join(root, "p");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const run = async (stdin: string | undefined, ...argv: string[]) => {
      const out: string[] = [], err: string[] = [];
      const code = await runCli(["--no-color", "--lang", "en", "--dir", project, "--data", data, ...argv],
        { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); }, ...(stdin === undefined ? {} : { stdin: () => stdin }) });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    assert.equal((await run(undefined, "init")).code, 0);
    const exported = await run(undefined, "export");
    assert.deepEqual(JSON.parse(exported.out).tasks, [], "export without -o prints the plan");
    const piped = await run(JSON.stringify(plan([{ id: "from-pipe", agentId: "x" }])), "--json", "import", "-");
    assert.equal(piped.code, 0, piped.err);
    assert.deepEqual(JSON.parse(piped.out).tasks, ["from-pipe"]);
    assert.match((await run("nope", "import", "-")).err, /Invalid plan file stdin/);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
