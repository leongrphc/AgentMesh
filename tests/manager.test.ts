import test from "node:test";
import assert from "node:assert/strict";
import { failedTestFeedback, managerPrompt, nextStep, parseVerdict } from "../src/core/manager.js";

test("verdict is the last valid JSON line; unreadable or empty change requests never count as approval", () => {
  assert.deepEqual(parseVerdict('Looks good.\n{"decision": "approve", "feedback": ""}'), { decision: "approve", feedback: "" });
  assert.deepEqual(parseVerdict('Example: {"decision": "approve"}\nActually:\n{"decision":"changes","feedback":"Handle null input"}'),
    { decision: "changes", feedback: "Handle null input" });
  assert.equal(parseVerdict("I think it is fine."), undefined);
  assert.equal(parseVerdict('{"decision": "maybe"}'), undefined);
  assert.equal(parseVerdict('{"decision": "changes", "feedback": "  "}'), undefined);
  assert.equal(parseVerdict(undefined), undefined);
});

test("rounds: changes until the limit, one escalation with its own rounds, then the user", () => {
  const changes = { decision: "changes" as const, feedback: "fix it" };
  const worker = { agentId: "codex" };
  assert.deepEqual(nextStep({ decision: "approve", feedback: "" }, worker, 5, 3, "claude"), { action: "approve" });
  assert.deepEqual(nextStep(changes, worker, 0, 3, "claude"), { action: "changes", feedback: "fix it" });
  assert.deepEqual(nextStep(changes, worker, 2, 3, "claude"), { action: "changes", feedback: "fix it" });
  assert.deepEqual(nextStep(changes, worker, 3, 3, "claude"), { action: "escalate", agentId: "claude", feedback: "fix it" });
  assert.deepEqual(nextStep(changes, { agentId: "claude" }, 4, 3, "claude"), { action: "changes", feedback: "fix it" });
  assert.equal(nextStep(changes, { agentId: "claude" }, 6, 3, "claude").action, "stuck");
  assert.equal(nextStep(changes, worker, 3, 3).action, "stuck", "no escalation agent: the user decides");
  assert.equal(nextStep(undefined, worker, 0, 3, "claude").action, "stuck");
});

test("failed AgentMesh tests become feedback without a manager call; worker claims do not", () => {
  assert.equal(failedTestFeedback([{ name: "unit", status: "failed" }]), undefined);
  assert.equal(failedTestFeedback([{ name: "npm test", status: "passed", source: "agentmesh", command: "npm test" }]), undefined);
  assert.match(failedTestFeedback([{ name: "npm test", status: "failed", source: "agentmesh", command: "npm test", details: "1 failing" }])!,
    /tests fail[\s\S]*npm test:\n1 failing/);
});

test("manager prompt carries instruction, diff, tests, round and the JSON contract", () => {
  const prompt = managerPrompt({ task: { id: "api", title: "API", instruction: "Add GET /items", agentId: "codex", summary: "done" },
    changedPaths: ["src/api.ts"], diff: "+app.get('/items')", tests: [{ name: "npm test", status: "passed", source: "agentmesh" }],
    round: 1, maxRounds: 3, previousFeedback: "Add pagination", project: "AGENTS.md:\nUse tabs" });
  for (const part of ["Project:\nAGENTS.md:\nUse tabs", "Add GET /items", "src/api.ts", "+app.get('/items')", "npm test: passed", "round 2 of 3", "Add pagination", '"decision"']) {
    assert.ok(prompt.includes(part), part);
  }
});

test("final verdict: report before the JSON line, at most three follow-ups, 'more' without tasks means done", async () => {
  const { parseFinal, finalPrompt } = await import("../src/core/manager.js");
  const done = parseFinal('## Result\nAll good.\n{"decision": "done", "tasks": []}');
  assert.deepEqual(done, { decision: "done", report: "## Result\nAll good.", tasks: [] });
  const more = parseFinal('Missing docs.\n{"decision": "more", "tasks": [{"id": "Docs Page", "title": "Docs", "instruction": "Write docs", "allowedPaths": ["docs/**"]},'
    + '{"title": "B", "instruction": "b"}, {"title": "C", "instruction": "c"}, {"title": "D", "instruction": "d"}, {"title": "", "instruction": "x"}]}');
  assert.equal(more?.decision, "more");
  assert.deepEqual(more?.tasks.map((task) => task.id), ["docs-page", "b", "c"]);
  assert.deepEqual(more?.tasks[1]?.allowedPaths, ["**"]);
  assert.equal(parseFinal('{"decision": "more", "tasks": []}')?.decision, "done");
  assert.equal(parseFinal("no json here"), undefined);
  const prompt = finalPrompt({ goal: "Ship X", tasks: [{ id: "a", title: "A", instruction: `do a ${"x".repeat(900)} END`,
    tests: [{ name: "npm test", status: "passed", source: "agentmesh" }] }], stat: "a.txt | 1 +", diff: "+a", round: 0 });
  assert.match(prompt, /Goal:\nShip X[\s\S]*Final check 1 of 2/);
  assert.match(prompt, /x END\n  Tests: npm test: passed \(run by AgentMesh\)/, "whole instructions and test results reach the final check");
});

test("project conventions come from AGENTS.md, CLAUDE.md and CONTRIBUTING.md when present", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { projectConventions } = await import("../src/desktop/planner.js");
  const root = mkdtempSync(join(tmpdir(), "mesh-conventions-"));
  try {
    assert.equal(projectConventions(root), "");
    writeFileSync(join(root, "AGENTS.md"), "Use tabs.\n");
    writeFileSync(join(root, "CONTRIBUTING.md"), "Write tests.\n");
    assert.equal(projectConventions(root), "AGENTS.md:\nUse tabs.\n\n\nCONTRIBUTING.md:\nWrite tests.\n");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("verdicts with code and braces in the feedback parse (the third real run failed on this)", () => {
  const feedback = "1) In set(): touch(key, { value, ttlMs: entryTtl }); while (entries.size > max) { evict(); }\n2) Add \\\"quoted\\\" tests";
  const answer = `Review notes.\n\n${JSON.stringify({ decision: "changes", feedback })}`;
  assert.deepEqual(parseVerdict(answer), { decision: "changes", feedback });
  assert.deepEqual(parseVerdict('Done.\n```json\n{"decision": "approve", "feedback": "uses {braces} fine"}\n```'), { decision: "approve", feedback: "uses {braces} fine" });
  assert.equal(parseVerdict('{"decision": "changes", "feedback": "unterminated {'), undefined);
});

test("final verdict with nested task objects and a fenced JSON block", async () => {
  const { parseFinal } = await import("../src/core/manager.js");
  const final = parseFinal('## Report\nMissing docs.\n```json\n{"decision": "more", "tasks": [{"id": "docs", "title": "Docs", "instruction": "Write {x} docs", "allowedPaths": ["docs/**"]}]}\n```');
  assert.equal(final?.decision, "more");
  assert.equal(final?.report, "## Report\nMissing docs.");
  assert.equal(final?.tasks[0]?.instruction, "Write {x} docs");
});

test("verdict keys may come in any order", async () => {
  const { parseFinal } = await import("../src/core/manager.js");
  assert.deepEqual(parseVerdict('ok\n{"feedback": "Handle null", "decision": "changes"}'), { decision: "changes", feedback: "Handle null" });
  assert.equal(parseFinal('Report.\n{"tasks": [], "decision": "done"}')?.report, "Report.");
});
