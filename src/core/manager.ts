/**
 * Manager mode: a lead agent reviews each worker result and either accepts it or sends it back with
 * feedback, until it is right or the round limit is reached. Pure helpers here; the loop lives in
 * DesktopService (it needs worktrees, adapters and the run cycle).
 */
import type { TaskRecord, TestReport } from "./contracts.js";

export const DEFAULT_MANAGER_ROUNDS = 3;

export interface ManagerVerdict {
  decision: "approve" | "changes";
  feedback: string;
}

export interface ManagerReviewInput {
  task: Pick<TaskRecord, "id" | "title" | "instruction" | "agentId" | "summary">;
  changedPaths: readonly string[];
  diff?: string;
  newFiles?: ReadonlyArray<{ path: string; preview: string }>;
  tests?: readonly TestReport[];
  round: number;
  maxRounds: number;
  previousFeedback?: string;
}

/** Prompt for the manager: read-only review that ends in one JSON verdict line. */
export function managerPrompt(input: ManagerReviewInput): string {
  const { task } = input;
  const tests = input.tests?.length
    ? input.tests.map((report) => `- ${report.name}: ${report.status}${report.source === "agentmesh" ? " (AgentMesh ran it)" : " (reported by the worker)"}${report.details ? ` — ${report.details.slice(0, 600)}` : ""}`).join("\n")
    : "No test results.";
  return [
    "You are the lead engineer (manager) of a multi-agent team. A worker agent finished the task below.",
    "Review its result read-only: do not edit any file. Judge whether it fully and correctly does what the instruction asks,",
    "without bugs, regressions, missing parts or changes outside the task. Workers may be less capable than you: be strict, but",
    "only ask for changes that matter, and say exactly what to change.",
    `Review round ${input.round + 1} of ${input.maxRounds}.`,
    `Task: ${task.title} (${task.id}, worker: ${task.agentId})`,
    `Instruction:\n${task.instruction.slice(0, 6000)}`,
    input.previousFeedback ? `Your previous feedback to the worker:\n${input.previousFeedback.slice(0, 3000)}` : "",
    task.summary ? `Worker report:\n${task.summary.slice(0, 4000)}` : "",
    `Changed files:\n${input.changedPaths.join("\n") || "(none)"}`,
    input.diff ? `Diff:\n${input.diff.slice(0, 40000)}` : "",
    (input.newFiles ?? []).map((file) => `New file ${file.path}:\n${file.preview.slice(0, 4000)}`).join("\n\n"),
    `Tests:\n${tests}`,
    "End your answer with exactly one line of JSON and nothing after it:",
    '{"decision": "approve" | "changes", "feedback": "<what to fix, as concrete steps; empty when approving>"}',
  ].filter(Boolean).join("\n\n");
}

/**
 * Reads the verdict from the manager's answer: the last JSON object that has a valid `decision`.
 * Undefined when there is none, so an unreadable answer never counts as an approval.
 */
export function parseVerdict(text: string | undefined): ManagerVerdict | undefined {
  if (!text) return undefined;
  const candidates = text.match(/\{[^{}]*"decision"[^{}]*\}/g) ?? [];
  for (const raw of candidates.reverse()) {
    try {
      const value = JSON.parse(raw) as { decision?: unknown; feedback?: unknown };
      if (value.decision !== "approve" && value.decision !== "changes") continue;
      const feedback = typeof value.feedback === "string" ? value.feedback.trim().slice(0, 8000) : "";
      if (value.decision === "changes" && !feedback) continue;
      return { decision: value.decision, feedback };
    } catch { /* try the previous candidate */ }
  }
  return undefined;
}

/** Feedback that needs no manager call: AgentMesh's own failed test run. */
export function failedTestFeedback(tests: readonly TestReport[] | undefined): string | undefined {
  const failed = tests?.filter((report) => report.source === "agentmesh" && report.status === "failed") ?? [];
  if (!failed.length) return undefined;
  return ["The project tests fail. Fix the code so they pass:",
    ...failed.map((report) => `- ${report.command ?? report.name}${report.details ? `:\n${report.details.slice(0, 2000)}` : ""}`)].join("\n");
}

export type ManagerNext =
  | { action: "approve" }
  | { action: "changes"; feedback: string }
  | { action: "escalate"; agentId: string; feedback: string }
  | { action: "stuck"; reason: string };

/**
 * What to do with a verdict. `round` counts change requests already sent for this task (its feedback
 * round). After `maxRounds` the task moves once to the escalation agent; after that it waits for the user.
 */
export function nextStep(verdict: ManagerVerdict | undefined, task: Pick<TaskRecord, "agentId">, round: number,
  maxRounds: number, escalateAgentId?: string): ManagerNext {
  if (!verdict) return { action: "stuck", reason: "manager answer had no readable verdict" };
  if (verdict.decision === "approve") return { action: "approve" };
  if (round < maxRounds) return { action: "changes", feedback: verdict.feedback };
  const escalated = !!escalateAgentId && task.agentId === escalateAgentId;
  // The escalation agent gets its own rounds on top of the worker's.
  if (escalated && round < maxRounds * 2) return { action: "changes", feedback: verdict.feedback };
  if (escalateAgentId && !escalated) return { action: "escalate", agentId: escalateAgentId, feedback: verdict.feedback };
  return { action: "stuck", reason: `still not accepted after ${round} round(s)` };
}
