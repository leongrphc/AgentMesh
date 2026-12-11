import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { findLauncher, installedCandidates } from "../src/harness/launcher.js";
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
