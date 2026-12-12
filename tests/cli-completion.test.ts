import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/harness/cli.js";
import { completionScript, SPEC } from "../src/harness/completion.js";

async function cli(...argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const code = await runCli(["--no-color", "--lang", "tr", ...argv], { out: (text = "") => { out.push(text); }, err: (text) => { err.push(text); } });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("completion scripts cover every command, subcommand and flag for each shell", () => {
  for (const shell of ["powershell", "bash", "zsh"]) {
    const script = completionScript(shell)!;
    assert.ok(script, shell);
    for (const [name, entry] of Object.entries(SPEC.commands)) {
      assert.ok(script.includes(name), `${shell}: ${name}`);
      for (const word of [...(entry.subcommands ?? []), ...(entry.flags ?? [])]) assert.ok(script.includes(word), `${shell}: ${name} ${word}`);
    }
    for (const key of SPEC.settingKeys) assert.ok(script.includes(key), `${shell}: setting ${key}`);
    assert.ok(script.includes("agentmesh __ids"), `${shell} completes task ids live`);
  }
  assert.match(completionScript("powershell")!, /Register-ArgumentCompleter -Native -CommandName agentmesh/);
  assert.match(completionScript("bash")!, /complete -F _agentmesh agentmesh/);
  assert.match(completionScript("zsh")!, /^#compdef agentmesh/);
  assert.equal(completionScript("fish"), undefined);
});

const hasBash = (() => { try { execFileSync("bash", ["--version"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("bash completion script parses and completes", { skip: !hasBash }, () => {
  const dir = mkdtempSync(join(tmpdir(), "agentmesh-comp-"));
  try {
    const file = join(dir, "c.bash");
    writeFileSync(file, completionScript("bash")!);
    execFileSync("bash", ["-n", file]);
    const reply = execFileSync("bash", ["-c", `source "${file.replace(/\\/g, "/")}"; COMP_WORDS=(agentmesh task s); COMP_CWORD=2; _agentmesh; echo "\${COMPREPLY[@]}"`], { encoding: "utf8" });
    assert.equal(reply.trim(), "show");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("bash completion offers setting keys and file paths", { skip: !hasBash }, () => {
  const dir = mkdtempSync(join(tmpdir(), "agentmesh-comp-"));
  try {
    const file = join(dir, "c.bash");
    writeFileSync(file, completionScript("bash")!);
    writeFileSync(join(dir, "plan.json"), "{}");
    const complete = (line: string) => execFileSync("bash", ["-c", `cd "${dir.replace(/\\/g, "/")}"; source c.bash; COMP_WORDS=(${line}); COMP_CWORD=$(( \${#COMP_WORDS[@]} - 1 )); _agentmesh; echo "\${COMPREPLY[@]}"`], { encoding: "utf8" }).trim();
    assert.equal(complete("agentmesh settings set max"), "maxCostUsd= maxTokens=");
    assert.equal(complete("agentmesh settings unset auto"), "autoContinue autoReviewAgentId");
    assert.equal(complete("agentmesh settings set autoContinue = t"), "true", "default COMP_WORDBREAKS splits on =");
    assert.equal(complete("agentmesh settings set fullMode ="), "true false");
    assert.equal(complete("agentmesh settings set autoContinue=f"), "autoContinue=false", "no split on =");
    assert.equal(complete("agentmesh settings set maxTokens = 1"), "", "numbers are not guessed");
    assert.equal(complete("agentmesh import pl"), "plan.json");
    assert.equal(complete("agentmesh export --output pl"), "plan.json");
    assert.equal(complete("agentmesh tasks --status fa"), "failed");
    assert.equal(complete("agentmesh tasks --status failed,bl"), "failed,blocked", "after a comma");
    assert.equal(complete("agentmesh task list --status pending"), "pending pending_review");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const hasPwsh = (() => { try { execFileSync("pwsh", ["-NoProfile", "-Command", "1"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("powershell completion offers setting keys and file paths", { skip: !hasPwsh }, () => {
  const dir = mkdtempSync(join(tmpdir(), "agentmesh-comp-"));
  try {
    writeFileSync(join(dir, "c.ps1"), completionScript("powershell")!);
    writeFileSync(join(dir, "plan.json"), "{}");
    const complete = (line: string) => execFileSync("pwsh", ["-NoProfile", "-Command",
      `Set-Location '${dir}'; . ./c.ps1; (TabExpansion2 -inputScript '${line}' -cursorColumn ${line.length}).CompletionMatches.CompletionText -join ' '`], { encoding: "utf8" }).trim();
    assert.equal(complete("agentmesh settings set max"), "maxCostUsd= maxTokens=");
    assert.equal(complete("agentmesh settings get test"), "testCommand");
    assert.equal(complete("agentmesh settings set autoContinue=t"), "autoContinue=true");
    assert.equal(complete("agentmesh import pl"), "plan.json");
    assert.equal(complete("agentmesh tasks --status fa"), "failed");
    assert.equal(complete("agentmesh tasks --status pending"), "pending pending_review");
    assert.equal(complete("agentmesh tasks --status failed,bl"), "blocked", "pwsh splits the comma list and replaces only the last item");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("completion command prints a script or a usage error; __ids lists task ids silently", async () => {
  const ok = await cli("completion", "bash");
  assert.equal(ok.code, 0);
  assert.match(ok.out, /_agentmesh/);
  const missing = await cli("completion");
  assert.equal(missing.code, 2);
  assert.match(missing.err, /powershell\|bash\|zsh/);

  const root = mkdtempSync(join(tmpdir(), "agentmesh-ids-"));
  try {
    const project = join(root, "p"), data = join(root, "d");
    mkdirSync(project);
    writeFileSync(join(project, "a.txt"), "a\n");
    const base = ["--dir", project, "--data", data];
    const none = await cli(...base, "__ids");
    assert.deepEqual([none.code, none.out, none.err], [0, "", ""], "not a repository: no output, no error");
    assert.equal((await cli(...base, "init")).code, 0);
    await cli(...base, "task", "add", "Birinci");
    await cli(...base, "task", "add", "İkinci");
    const ids = await cli(...base, "__ids");
    assert.deepEqual(ids.out.split("\n"), ["birinci", "ikinci"]);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
