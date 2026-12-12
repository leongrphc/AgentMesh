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
    round: 1, maxRounds: 3, previousFeedback: "Add pagination" });
  for (const part of ["Add GET /items", "src/api.ts", "+app.get('/items')", "npm test: passed", "round 2 of 3", "Add pagination", '"decision"']) {
    assert.ok(prompt.includes(part), part);
  }
});
