import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { cliSource, findLauncher, installedCandidates } from "../src/harness/launcher.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { runCli } from "../src/harness/cli.js";

const base = { platform: "win32" as const, repoRoot: "R", electron: "E/electron.exe" };

test("launcher prefers AGENTMESH_APP, then an installed exe, then the dev build", () => {
  const installed = join("L", "Programs", "AgentMesh", "AgentMesh.exe");
  assert.deepEqual(findLauncher({ ...base, env: { AGENTMESH_APP: "X.exe", LOCALAPPDATA: "L" }, exists: () => true }, "P"),
    { kind: "env", command: "X.exe", args: ["--open", "P"] });
  assert.deepEqual(findLauncher({ ...base, env: { LOCALAPPDATA: "L" }, exists: (path) => path === installed }),
    { kind: "installed", command: installed, args: [] });
  const main = join("R", "dist", "desktop", "main.cjs");
  assert.deepEqual(findLauncher({ ...base, env: {}, exists: (path) => path === main }, "P"),
    { kind: "dev", command: "E/electron.exe", args: [main, "--open", "P"], needsBuild: false });
  assert.equal(findLauncher({ ...base, env: {}, exists: () => false })!.needsBuild, true, "a missing bundle is built first");
  assert.equal(findLauncher({ ...base, electron: undefined, env: {}, exists: () => false }), undefined);
});

test("installed locations per platform", () => {
  assert.deepEqual(installedCandidates({ LOCALAPPDATA: "L", ProgramFiles: "P" }, "win32"),
    [join("L", "Programs", "AgentMesh", "AgentMesh.exe"), join("P", "AgentMesh", "AgentMesh.exe")]);
  assert.equal(installedCandidates({}, "darwin").length, 1);
  assert.deepEqual(installedCandidates({}, "linux"), []);
});

test("agentmesh ui --dry-run prints the launch without starting anything", async () => {
  const out: string[] = [];
  const previous = process.env.AGENTMESH_APP;
  process.env.AGENTMESH_APP = "custom-agentmesh";
  try {
    const code = await runCli(["--json", "-C", process.cwd(), "ui", "--dry-run"], { out: (text = "") => { out.push(text); }, err: () => {} });
    assert.equal(code, 0);
    const result = JSON.parse(out.join("\n")) as { launched: boolean; kind: string; command: string };
    assert.deepEqual([result.launched, result.kind, result.command], [false, "env", "custom-agentmesh"]);
  } finally {
    if (previous === undefined) delete process.env.AGENTMESH_APP; else process.env.AGENTMESH_APP = previous;
  }
});

test("cli source follows bin/agentmesh.mjs: tsx sources, then the bundle", () => {
  const sources = join("R", "src", "cli.ts"), tsx = join("R", "node_modules", "tsx"), bundle = join("R", "dist", "cli.mjs");
  const only = (...paths: string[]) => (path: string) => paths.includes(path);
  assert.deepEqual(cliSource("R", only(sources, tsx, bundle)), { kind: "tsx", path: sources });
  assert.deepEqual(cliSource("R", only(sources, bundle)), { kind: "bundle", path: bundle }, "no tsx installed");
  assert.deepEqual(cliSource("R", only(sources)), { kind: "none" });
});

test("agentmesh doctor reports the CLI source and the desktop app", async () => {
  const dir = mkdtempSync(join(tmpdir(), "agentmesh-doctor-"));
  const out: string[] = [];
  const previous = process.env.AGENTMESH_APP;
  process.env.AGENTMESH_APP = "custom-agentmesh";
  try {
    // Not a repository: no project is opened and no agent is checked.
    await runCli(["--json", "--lang", "en", "-C", dir, "--data", join(dir, "data"), "doctor"], { out: (text = "") => { out.push(text); }, err: () => {} });
    const checks = JSON.parse(out.join("\n")) as Array<{ name: string; ok: boolean | "warn"; detail: string }>;
    const source = checks.find((check) => check.name === "CLI source");
    assert.equal(source?.ok, true);
    assert.match(source!.detail, /tsx|bundle/);
    assert.deepEqual(checks.find((check) => check.name === "Desktop app"), { name: "Desktop app", ok: true, detail: "custom-agentmesh" });
  } finally {
    if (previous === undefined) delete process.env.AGENTMESH_APP; else process.env.AGENTMESH_APP = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
