import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { DesktopService } from "../src/desktop/service.js";
import { worktreesRoot } from "../src/core/worktrees.js";
import type { AgentAdapter, AgentExecution, AgentResult } from "../src/core/contracts.js";
import type { AgentConfig } from "../src/core/config.js";

type Worker = (input: AgentExecution, agent: AgentConfig) => AgentResult | Promise<AgentResult>;

/** A Git repo with one config project; workers are scripted, the manager is a judge function. No provider runs. */
function fixture(agents: AgentConfig[], worker: Worker, extra: Array<{ id: string; dependsOn: string[] }> = []) {
  const root = mkdtempSync(join(tmpdir(), "mesh-manager-"));
  const repo = join(root, "repo");
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-b", "main", repo]);
  git("config", "user.name", "Test"); git("config", "user.email", "test@example.invalid");
  writeFileSync(join(repo, "initial.txt"), "initial\n"); git("add", "."); git("commit", "-m", "initial");
  const calls: string[] = [];
  const adapters = (agent: AgentConfig): AgentAdapter => ({ id: agent.id, provider: "test", connection: "cli",
    async execute(input) { calls.push(`${agent.id}:${input.task.id}`); return worker(input, agent); } });
  const service = new DesktopService(join(root, "data"), { adapters });
  const config = join(root, "config.json");
  const task = { id: "feature", projectId: "p", agentId: agents[0]!.id, title: "Feature", instruction: "Write v2 into feature.txt", dependsOn: [], allowedPaths: ["feature.txt"] };
  const more = extra.map((item) => ({ ...task, id: item.id, title: item.id, dependsOn: item.dependsOn, allowedPaths: [`${item.id}.txt`] }));
  writeFileSync(config, JSON.stringify({ projectId: "p", repoPath: repo, agents, tasks: [task, ...more] }));
  service.openConfig(config);
  return { root, repo, git, service, calls, cleanup: async () => { await service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } };
}

async function until(service: DesktopService, done: () => boolean, label: string) {
  for (let i = 0; i < 400; i++) {
    const state = service.state();
    if (!state.busy && !state.managerReviewing && done()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`timeout: ${label}`);
}

const writes = (text: string): Worker => (input) => { writeFileSync(join(input.workspaceRoot, "feature.txt"), `${text}\n`); return { summary: `wrote ${text}` }; };
const status = (service: DesktopService) => service.state().snapshot.tasks[0]!;
const notes = (service: DesktopService) => {
  const events = service.state().events.filter((event) => event.tool === "MGR");
  // Every manager note has an English twin for the English UI and --lang en.
  const missing = events.filter((event) => !event.textEn).map((event) => event.text);
  assert.deepEqual(missing, [], "manager notes without English");
  return events.map((event) => event.text);
};

test("manager sends a weak result back with feedback and accepts the fix, without the user", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, (input) => writes(input.task.instruction.includes("Use v2") ? "v2" : "v1")(input, agents[0]!));
  try {
    const seen: string[] = [];
    f.service.managerJudge = async (prompt) => {
      seen.push(prompt);
      return prompt.includes("wrote v2") ? 'ok\n{"decision": "approve", "feedback": ""}' : '{"decision": "changes", "feedback": "Use v2, not v1"}';
    };
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    await until(f.service, () => status(f.service).status === "completed", "accepted");
    assert.deepEqual(f.calls, ["worker:feature", "worker:feature"]);
    assert.equal(seen.filter((prompt) => !prompt.includes("Final check")).length, 2, "two task reviews (plus the final check)");
    assert.equal(status(f.service).usage?.runs, 2, "manager reviews are not worker runs");
    assert.equal(status(f.service).usage?.managerReviews, 3, "but they are counted on the task (two reviews + the final check)");
    assert.match(seen[1]!, /Your previous feedback to the worker:\nUse v2, not v1/);
    assert.ok(f.service.state().integrationPending > 0, "accepted work waits on the integration branch for the user");
    assert.equal(readFileSync(join(f.repo, "initial.txt"), "utf8").replace(/\r\n/g, "\n"), "initial\n");
    assert.ok(notes(f.service).some((text) => /düzeltme istedi \(tur 1\/3\): Use v2/.test(text)));
    assert.ok(notes(f.service).some((text) => /tüm görevler kabul edildi/.test(text)));
    assert.deepEqual(status(f.service).managerHistory?.map((entry) => [entry.decision, entry.by, entry.feedback ?? ""]),
      [["changes", "lead", "Use v2, not v1"], ["approve", "lead", ""]]);
    const record = status(f.service).crossReview;
    assert.equal(record?.reviewerAgentId, "lead");
    assert.match(record!.summary, /^\*\*Kabul\*\* · ok$/, "the manager reasoning is kept on the task");
  } finally { await f.cleanup(); }
});

test("after the rounds the task moves to the escalation agent; without one it waits for the user", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }, { id: "senior", provider: "claude" }];
  const f = fixture(agents, (input, agent) => writes(agent.id === "senior" ? "v2" : "v1")(input, agent));
  try {
    f.service.managerJudge = async (prompt) => prompt.includes("wrote v2") ? '{"decision": "approve"}' : '{"decision": "changes", "feedback": "Still v1"}';
    f.service.updateSettings({ managerAgentId: "lead", managerMaxRounds: 1, managerEscalateAgentId: "senior" });
    f.service.start();
    await until(f.service, () => status(f.service).status === "completed", "escalated and accepted");
    assert.deepEqual(f.calls, ["worker:feature", "worker:feature", "senior:feature"]);
    assert.equal(status(f.service).agentId, "senior");
  } finally { await f.cleanup(); }

  const g = fixture(agents.slice(0, 2), writes("v1"));
  try {
    g.service.managerJudge = async () => '{"decision": "changes", "feedback": "Still v1"}';
    g.service.updateSettings({ managerAgentId: "lead", managerMaxRounds: 1 });
    g.service.start();
    await until(g.service, () => notes(g.service).some((text) => /incelemenizde bekliyor/.test(text)), "left to the user");
    assert.equal(status(g.service).status, "pending_review");
    assert.deepEqual(g.calls, ["worker:feature", "worker:feature"]);
  } finally { await g.cleanup(); }
});

test("failed project tests go back to the worker without asking the manager; a limit hit moves the task", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }, { id: "senior", provider: "claude" }];
  let attempt = 0;
  const f = fixture(agents, (input, agent) => {
    if (agent.id === "worker" && attempt++ === 0) throw new Error("Codex usage limit reached. Try again later.");
    return writes(input.task.instruction.includes("tests fail") ? "fixed" : "broken")(input, agent);
  });
  try {
    let asked = 0;
    f.service.managerJudge = async (prompt) => { if (!prompt.includes("Final check")) asked++; return '{"decision": "approve"}'; };
    f.service.updateSettings({ managerAgentId: "lead", managerEscalateAgentId: "senior",
      testCommand: `node -e "process.exit(require('fs').readFileSync('feature.txt','utf8').includes('fixed') ? 0 : 1)"` });
    f.service.start();
    await until(f.service, () => status(f.service).status === "completed", "recovered");
    assert.deepEqual(f.calls, ["worker:feature", "senior:feature", "senior:feature"]);
    assert.equal(asked, 1, "the manager only saw the version whose tests pass");
    assert.ok(notes(f.service).some((text) => /bitiremedi \(quota\)/.test(text)));
  } finally { await f.cleanup(); }
});

test("any worker failure goes to the escalation agent once, and its blocked dependents run after it", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }, { id: "senior", provider: "claude" }];
  const f = fixture(agents, (input, agent) => {
    if (agent.id === "worker" && input.task.id === "feature") throw new Error("Codex turu tamamlanmadı: failed — The 'gpt-x' model is not supported");
    const file = input.task.id === "feature" ? "feature.txt" : `${input.task.id}.txt`;
    writeFileSync(join(input.workspaceRoot, file), "ok\n");
    return { summary: `wrote ${input.task.id}` };
  }, [{ id: "docs", dependsOn: ["feature"] }]);
  try {
    f.service.managerJudge = async () => '{"decision": "approve"}';
    f.service.updateSettings({ managerAgentId: "lead", managerEscalateAgentId: "senior" });
    f.service.start();
    await until(f.service, () => f.service.state().snapshot.tasks.every((task) => task.status === "completed"), "all accepted");
    assert.deepEqual(f.calls, ["worker:feature", "senior:feature", "worker:docs"]);
    assert.ok(notes(f.service).some((text) => /worker görevi bitiremedi \(model\); görev senior/.test(text)));
  } finally { await f.cleanup(); }
});

test("goal: the manager plans, workers build, the manager accepts — from one call, no user", async () => {
  const root = mkdtempSync(join(tmpdir(), "mesh-goal-"));
  const repo = join(root, "repo");
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-b", "main", repo]);
  git("config", "user.name", "Test"); git("config", "user.email", "test@example.invalid");
  writeFileSync(join(repo, "initial.txt"), "initial\n"); git("add", "."); git("commit", "-m", "initial");
  const agents: AgentConfig[] = [{ id: "codex", provider: "codex" }, { id: "claude", provider: "claude" }];
  const calls: string[] = [];
  const service = new DesktopService(join(root, "data"), {
    adapters: (agent) => ({ id: agent.id, provider: "test", connection: "cli", async execute(input) {
      calls.push(`${agent.id}:${input.task.id}`);
      writeFileSync(join(input.workspaceRoot, `${input.task.id}.txt`), "done\n");
      return { summary: `built ${input.task.id}` };
    } }),
    conversation: async (agent, prompt) => {
      if (prompt.includes("Final check 1 of")) {
        calls.push(`${agent.id}:final-1`);
        return 'The docs are missing.\n{"decision": "more", "tasks": [{"id": "docs", "title": "Docs", "instruction": "Write docs", "allowedPaths": ["docs.txt"]}]}';
      }
      if (prompt.includes("Final check 2 of")) { calls.push(`${agent.id}:final-2`); return "## Done\nAPI, UI and docs are in.\n{\"decision\": \"done\", \"tasks\": []}"; }
      calls.push(`${agent.id}:${prompt.includes("lead engineer") ? "review" : "plan"}`);
      return prompt.includes("lead engineer") ? '{"decision": "approve"}'
        : JSON.stringify({ tasks: [
          { id: "api", title: "API", instruction: "Build the API", agentId: "claude", allowedPaths: ["api.txt"] },
          { id: "ui", title: "UI", instruction: "Build the UI", agentId: "claude", dependsOn: ["api"], allowedPaths: ["ui.txt"] },
        ] });
    },
  });
  try {
    const config = join(root, "config.json");
    writeFileSync(config, JSON.stringify({ projectId: "p", repoPath: repo, agents, tasks: [] }));
    service.openConfig(config);
    await assert.rejects(service.planGoal("Ship it", { managerAgentId: "nobody" }), /nobody/);
    const dry = await service.planGoal("Ship it", { managerAgentId: "claude", workers: ["codex"], dryRun: true, model: "gpt-x" });
    assert.deepEqual(dry.map((draft) => [draft.id, draft.agentId, draft.model]), [["api", "codex", "gpt-x"], ["ui", "codex", "gpt-x"]]);
    assert.equal(service.state().snapshot.tasks.length, 0, "a dry run adds nothing");

    const drafts = await service.planGoal("Ship it", { managerAgentId: "claude", workers: ["codex"] });
    assert.equal(drafts.length, 2);
    assert.equal(service.state().snapshot.project.settings?.managerAgentId, "claude");
    service.start();
    await until(service, () => service.state().events.some((event) => /final raporu: iş tamam/.test(event.text)), "goal done");
    assert.deepEqual(calls, ["claude:plan", "claude:plan", "codex:api", "claude:review", "codex:ui", "claude:review",
      "claude:final-1", "codex:docs", "claude:review", "claude:final-2"]);
    assert.ok(service.state().snapshot.tasks.every((task) => task.status === "completed"));
    const report = service.state().events.find((event) => /final raporu/.test(event.text));
    assert.match(report!.detail!, /API, UI and docs are in/);
    assert.deepEqual([service.state().managerReport?.agentId, service.state().managerReport?.text], ["claude", "## Done\nAPI, UI and docs are in."],
      "the report is kept for the app's report banner");
  } finally { await service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("results left in review (e.g. an interrupted run) are reviewed by the next start, even with nothing new to run", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    f.service.start();
    await until(f.service, () => status(f.service).status === "pending_review", "waiting in review");
    f.service.managerJudge = async () => '{"decision": "approve"}';
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    await until(f.service, () => status(f.service).status === "completed", "reviewed later");
    assert.deepEqual(f.calls, ["worker:feature"], "the worker did not run again");
  } finally { await f.cleanup(); }
});

test("a failed or unreadable manager answer is asked again once before the task is left to the user", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    const answers = [() => { throw new Error("socket hang up"); }, () => "Looks fine to me.", () => '{"decision": "approve"}'];
    let reviews = 0;
    f.service.managerJudge = async (prompt) => {
      if (prompt.includes("Final check")) return '{"decision": "done", "tasks": []}';
      return answers[Math.min(reviews++, answers.length - 1)]!();
    };
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    // Attempt 1 throws, attempt 2 has no JSON → left to the user; the next start asks again and gets a verdict.
    await until(f.service, () => notes(f.service).some((text) => /incelemenizde bekliyor/.test(text)), "left after two tries");
    assert.equal(reviews, 2);
    assert.ok(notes(f.service).some((text) => /yeniden soruluyor: Error: socket hang up/.test(text)));
  } finally { await f.cleanup(); }

  const g = fixture(agents, writes("v2"));
  try {
    let reviews = 0;
    g.service.managerJudge = async (prompt) => {
      if (prompt.includes("Final check")) return '{"decision": "done", "tasks": []}';
      reviews++;
      return prompt.includes("did not end with the required JSON line") ? '{"decision": "approve"}' : "Seems right.";
    };
    g.service.updateSettings({ managerAgentId: "lead" });
    g.service.start();
    await until(g.service, () => status(g.service).status === "completed", "accepted on the reminder");
    assert.equal(reviews, 2);
  } finally { await g.cleanup(); }
});

function conflictFixture(resolve: (input: AgentExecution) => void) {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, (input) => {
    // "feature" and "clash" both write feature.txt differently; "other" writes its own file.
    if (input.task.instruction.includes("conflict markers")) { resolve(input); return { summary: "resolved" }; }
    const file = input.task.id === "other" ? "other.txt" : "feature.txt";
    writeFileSync(join(input.workspaceRoot, file), `${input.task.id}\n`);
    return { summary: `wrote ${input.task.id}` };
  }, [{ id: "clash", dependsOn: [] }, { id: "other", dependsOn: [] }]);
  // The fixture gives extra tasks their own file scope; widen "clash" to feature.txt so it can collide.
  const clash = f.service.state().snapshot.tasks.find((task) => task.id === "clash")!;
  f.service.updateTask({ ...clash, allowedPaths: ["feature.txt"] });
  f.service.managerJudge = async (prompt) => prompt.includes("Final check") ? '{"decision": "done", "tasks": []}' : '{"decision": "approve"}';
  f.service.updateSettings({ managerAgentId: "lead" });
  return f;
}

test("a merge conflict with accepted work goes back to the worker, who resolves it; the manager then accepts", async () => {
  const f = conflictFixture((input) => writeFileSync(join(input.workspaceRoot, "feature.txt"), "feature\nclash\n"));
  try {
    f.service.start();
    await until(f.service, () => f.service.state().snapshot.tasks.every((task) => task.status === "completed"), "all accepted");
    const branch = f.git("branch", "--list", "--format=%(refname:short)", "agentmesh/integration-*");
    assert.equal(f.git("show", `${branch}:feature.txt`).replace(/\r\n/g, "\n"), "feature\nclash", "the worker's resolution is integrated");
    assert.ok(notes(f.service).some((text) => /çakışıyor \(feature\.txt\); çözmesi için worker ajanına geri gönderildi/.test(text)));
    const conflicted = f.service.state().snapshot.tasks.find((task) => task.managerHistory?.some((entry) => /conflict markers/.test(entry.feedback ?? "")));
    assert.ok(conflicted, "the hand-off is in the manager history");
    assert.ok(!f.service.state().snapshot.tasks.some((task) => task.mergeConflict), "no conflict left");
  } finally { await f.cleanup(); }
});

test("a worker that leaves the conflict markers gets two tries; then the conflict is left to the user and the rest goes on", async () => {
  const f = conflictFixture(() => { /* leaves the markers in place */ });
  try {
    f.service.start();
    await until(f.service, () => notes(f.service).some((text) => /çözüm incelemenizde bekliyor/.test(text))
      && f.service.state().snapshot.tasks.filter((task) => task.status === "completed").length === 2, "conflict left, others accepted");
    const left = f.service.state().snapshot.tasks.find((task) => task.status === "pending_review")!;
    assert.ok(left.mergeConflict, "still conflicted");
    assert.equal(notes(f.service).filter((text) => /geri gönderildi/.test(text)).length, 2, "two hand-offs");
    assert.ok(!notes(f.service).some((text) => /Yönetici durdu/.test(text)), "the pass did not stop");
  } finally { await f.cleanup(); }
});

test("the manager reviews several results at once, up to the parallel agent count, and accepts them in task order", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, (input) => {
    writeFileSync(join(input.workspaceRoot, input.task.id === "feature" ? "feature.txt" : `${input.task.id}.txt`), "ok\n");
    return { summary: `wrote ${input.task.id}` };
  }, [{ id: "two", dependsOn: [] }, { id: "three", dependsOn: [] }]);
  try {
    let active = 0, peak = 0;
    f.service.managerJudge = async (prompt) => {
      if (prompt.includes("Final check")) return '{"decision": "done", "tasks": []}';
      active++; peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 150));
      active--;
      return '{"decision": "approve"}';
    };
    f.service.setParallelism(2);
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    await until(f.service, () => f.service.state().snapshot.tasks.every((task) => task.status === "completed"), "all accepted");
    assert.equal(peak, 2, "two reviews ran at the same time, never more");
    const accepted = notes(f.service).filter((text) => /kabul etti \(/.test(text));
    assert.equal(accepted.length, 3);
  } finally { await f.cleanup(); }
});

test("asking the manager again reviews a task it had left to the user", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    let answer = "I am not sure.";
    f.service.managerJudge = async (prompt) => prompt.includes("Final check") ? '{"decision": "done", "tasks": []}' : answer;
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    await until(f.service, () => notes(f.service).some((text) => /incelemenizde bekliyor/.test(text)), "left to the user");
    // A plain start skips it: it stays the user's.
    f.service.start();
    await until(f.service, () => true, "idle");
    assert.equal(status(f.service).status, "pending_review");
    answer = '{"decision": "approve"}';
    assert.throws(() => f.service.managerReview("ghost"), /Geçersiz görev/);
    f.service.managerReview("feature");
    await until(f.service, () => status(f.service).status === "completed", "accepted when asked again");
  } finally { await f.cleanup(); }
});

test("with Full Mode on too, the accepted job is applied to the project after the final check", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    f.service.managerJudge = async (prompt) => prompt.includes("Final check") ? 'Done.\n{"decision": "done", "tasks": []}' : '{"decision": "approve"}';
    f.service.updateSettings({ managerAgentId: "lead", fullMode: true });
    f.service.start();
    await until(f.service, () => f.service.state().integrationPending === 0 && status(f.service).status === "completed"
      && existsSync(join(f.repo, "feature.txt")), "applied");
    assert.equal(readFileSync(join(f.repo, "feature.txt"), "utf8").replace(/\r\n/g, "\n"), "v2\n");
    assert.equal(f.git("status", "--porcelain"), "", "the folder is clean after applying");
  } finally { await f.cleanup(); }
});

test("Stop during a manager review accepts nothing and starts nothing; it is not left to the user either", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    let release!: () => void;
    const asked = new Promise<void>((resolve) => {
      f.service.managerJudge = async () => { resolve(); await new Promise<void>((done) => { release = done; }); return '{"decision": "approve"}'; };
    });
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.start();
    await asked;
    f.service.cancel();
    release();
    await until(f.service, () => !f.service.state().managerBusy, "pass ended");
    assert.equal(status(f.service).status, "pending_review", "nothing accepted after Stop");
    assert.ok(notes(f.service).some((text) => /Yönetici durduruldu/.test(text)));
    assert.ok(!notes(f.service).some((text) => /incelemenizde bekliyor|yapılamadı/.test(text)));
    f.service.managerJudge = async (prompt) => prompt.includes("Final check") ? '{"decision": "done", "tasks": []}' : '{"decision": "approve"}';
    f.service.managerReview();
    await until(f.service, () => status(f.service).status === "completed", "reviewed when asked again");
  } finally { await f.cleanup(); }
});

test("a result whose worktree is gone is left to the user and the others are still reviewed", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, (input) => {
    writeFileSync(join(input.workspaceRoot, input.task.id === "feature" ? "feature.txt" : `${input.task.id}.txt`), "ok\n");
    return { summary: "ok" };
  }, [{ id: "other", dependsOn: [] }]);
  try {
    f.service.start();
    await until(f.service, () => f.service.state().snapshot.tasks.every((task) => task.status === "pending_review"), "both in review");
    rmSync(status(f.service).worktree!.path, { recursive: true, force: true });
    f.service.managerJudge = async (prompt) => prompt.includes("Final check") ? '{"decision": "done", "tasks": []}' : '{"decision": "approve"}';
    f.service.updateSettings({ managerAgentId: "lead" });
    f.service.managerReview();
    await until(f.service, () => f.service.state().snapshot.tasks.find((task) => task.id === "other")?.status === "completed", "other accepted");
    assert.ok(notes(f.service).some((text) => /sonucu okuyamadı/.test(text)));
    assert.ok(!notes(f.service).some((text) => /Yönetici durdu:/.test(text)));
  } finally { await f.cleanup(); }
});

test("a dirty repository stops the run before anything starts, with a clear error; no task fails", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    writeFileSync(join(f.repo, "initial.txt"), "edited but not committed\n");
    f.service.updateSettings({ managerAgentId: "lead" });
    assert.throws(() => f.service.start(), /commit edilmemiş değişiklikler var/);
    await assert.rejects(f.service.planGoal("anything", { managerAgentId: "lead" }), /commit edilmemiş değişiklikler var/, "no plan is paid for");
    assert.deepEqual(f.calls, []);
    assert.equal(status(f.service).status, "pending");
  } finally { await f.cleanup(); }
});

test("a task that fails before any agent runs is not handed on; the note says to fix the environment", async () => {
  const agents: AgentConfig[] = [{ id: "worker", provider: "codex" }, { id: "lead", provider: "claude" }, { id: "senior", provider: "claude" }];
  const f = fixture(agents, writes("v2"));
  try {
    // Something already sits where the task's worktree goes, so preparing it fails before the worker runs.
    const blocker = join(worktreesRoot(f.repo), createHash("sha256").update("feature").digest("hex").slice(0, 16));
    mkdirSync(blocker, { recursive: true });
    f.service.managerJudge = async () => '{"decision": "approve"}';
    f.service.updateSettings({ managerAgentId: "lead", managerEscalateAgentId: "senior" });
    f.service.start();
    await until(f.service, () => notes(f.service).some((text) => /ajan çalışmadan başarısız oldu/.test(text)), "left with a note");
    assert.deepEqual(f.calls, [], "no agent ran");
    assert.equal(status(f.service).agentId, "worker", "not handed to the escalation agent");
  } finally { await f.cleanup(); }
});
