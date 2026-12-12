/**
 * Manager mode: a lead agent reviews each worker result and either accepts it or sends it back with
 * feedback, until it is right or the round limit is reached. Pure helpers here; the loop lives in
 * DesktopService (it needs worktrees, adapters and the run cycle).
 */
import type { TaskRecord, TestReport } from "./contracts.js";

export const DEFAULT_MANAGER_ROUNDS = 3;

/** Added when asking again after an answer without a verdict line. */
export const MANAGER_RETRY_NOTE = "Your previous answer did not end with the required JSON line. Answer again and end with exactly one line: {\"decision\": \"approve\" | \"changes\", \"feedback\": \"...\"}";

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
  /** File list, README and the project's rules for agents, so the review judges against the project's conventions. */
  project?: string;
}

/** Prompt for the manager: read-only review that ends in one JSON verdict line. */
export function managerPrompt(input: ManagerReviewInput): string {
  const { task } = input;
  const tests = input.tests?.length
    ? input.tests.map((report) => `- ${report.name}: ${report.status}${report.source === "agentmesh" ? " (AgentMesh ran it)" : " (reported by the worker)"}${report.command ? ` [${report.command}]` : ""}${report.details ? ` — ${report.details.slice(0, 1500)}` : ""}`).join("\n")
    : "No test results.";
  return [
    "You are the lead engineer (manager) of a multi-agent team. A worker agent finished the task below.",
    "Review its result read-only: do not edit any file. Judge whether it fully and correctly does what the instruction asks,",
    "without bugs, regressions, missing parts or changes outside the task. Workers may be less capable than you: be strict, but",
    "only ask for changes that matter, and say exactly what to change.",
    `Review round ${input.round + 1} of ${input.maxRounds}.`,
    `Task: ${task.title} (${task.id}, worker: ${task.agentId})`,
    input.project ? `Project:\n${input.project.slice(0, 12000)}` : "",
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
/**
 * JSON objects in free text that start with a "decision" key, last first, with where they start. Braces
 * inside JSON strings (code in the feedback, for one) are skipped, so nested or code-heavy answers parse.
 */
export function decisionObjects(text: string): Array<{ raw: string; index: number }> {
  const found: Array<{ raw: string; index: number }> = [];
  // Every "{" may open the verdict, whatever the key order; only objects that parse with a "decision" key count.
  for (let start = text.lastIndexOf("{"); start >= 0; start = start ? text.lastIndexOf("{", start - 1) : -1) {
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i]!;
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{") depth++;
      else if (char === "}" && --depth === 0) {
        const raw = text.slice(start, i + 1);
        try {
          const value = JSON.parse(raw) as unknown;
          if (value && typeof value === "object" && !Array.isArray(value) && "decision" in value) found.push({ raw, index: start });
        } catch { /* not JSON: a brace in prose or code */ }
        break;
      }
    }
  }
  return found;
}

export function parseVerdict(text: string | undefined): ManagerVerdict | undefined {
  if (!text) return undefined;
  for (const { raw } of decisionObjects(text)) {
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

export const MAX_FINAL_ROUNDS = 2;
export const MAX_FOLLOW_UPS = 3;

export interface FinalVerdict {
  decision: "done" | "more";
  report: string;
  tasks: Array<{ id: string; title: string; instruction: string; allowedPaths: string[] }>;
}

/** Prompt for the final check: the whole accepted work against the goal. */
export function finalPrompt(input: { goal?: string; tasks: ReadonlyArray<Pick<TaskRecord, "id" | "title" | "instruction" | "tests">>; stat: string; diff: string; round: number }): string {
  const tests = (task: Pick<TaskRecord, "tests">) => task.tests?.length
    ? task.tests.map((report) => `${report.name}: ${report.status}${report.source === "agentmesh" ? " (run by AgentMesh)" : ""}`).join("; ") : "no test results";
  return [
    "You are the lead engineer (manager). Every task of this job has been reviewed and accepted one by one.",
    "Now check the whole result read-only (do not edit files): does it fully achieve the goal, and do the parts fit together?",
    input.goal ? `Goal:\n${input.goal.slice(0, 4000)}` : "",
    // Full instructions (each up to 2000 characters) and each task's test results, so the check does not work from fragments.
    `Accepted tasks:\n${input.tasks.map((task) => `- ${task.id}: ${task.title}\n  Instruction: ${task.instruction.replace(/\s+/g, " ").slice(0, 2000)}\n  Tests: ${tests(task)}`).join("\n")}`,
    `Changed files (stat):\n${input.stat.slice(0, 4000) || "(none)"}`,
    input.diff ? `Combined diff:\n${input.diff.slice(0, 60000)}` : "",
    `Final check ${input.round + 1} of ${MAX_FINAL_ROUNDS}. Only ask for more work that is clearly missing or broken, at most ${MAX_FOLLOW_UPS} small tasks.`,
    "Write a short Markdown report for the user (what was built, how it was verified, anything to watch), then end with exactly one line of JSON:",
    '{"decision": "done" | "more", "tasks": [{"id": "kebab-id", "title": "...", "instruction": "...", "allowedPaths": ["src/**"]}]}',
  ].filter(Boolean).join("\n\n");
}

/** Reads the final verdict; the report is the text before the JSON line. Undefined when unreadable. */
export function parseFinal(text: string | undefined): FinalVerdict | undefined {
  if (!text) return undefined;
  let value: { decision?: unknown; tasks?: unknown } | undefined;
  let start = 0;
  for (const candidate of decisionObjects(text)) {
    try {
      const parsed = JSON.parse(candidate.raw) as { decision?: unknown; tasks?: unknown };
      if (parsed.decision === "done" || parsed.decision === "more") { value = parsed; start = candidate.index; break; }
    } catch { /* try the previous one */ }
  }
  if (!value) return undefined;
  // The report is what comes before the verdict, without a code fence left open around it.
  const report = text.slice(0, start).replace(/```(?:json)?\s*$/, "").trim().slice(0, 12000);
  const tasks = Array.isArray(value.tasks) ? value.tasks.flatMap((raw) => {
    const item = raw as Record<string, unknown>;
    if (typeof item?.title !== "string" || !item.title.trim() || typeof item.instruction !== "string" || !item.instruction.trim()) return [];
    const id = (typeof item.id === "string" ? item.id : item.title).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "follow-up";
    const allowedPaths = Array.isArray(item.allowedPaths) ? item.allowedPaths.filter((path): path is string => typeof path === "string" && !!path.trim()).slice(0, 20) : [];
    return [{ id, title: item.title.trim().slice(0, 200), instruction: item.instruction.trim().slice(0, 16000), allowedPaths: allowedPaths.length ? allowedPaths : ["**"] }];
  }).slice(0, MAX_FOLLOW_UPS) : [];
  if (value.decision === "more" && !tasks.length) return { decision: "done", report, tasks: [] };
  return { decision: value.decision === "more" ? "more" : "done", report, tasks };
}

/** Times the manager sends a merge conflict back to the worker before leaving it to the user. */
export const MAX_CONFLICT_ROUNDS = 2;

/** Feedback for a worker whose result conflicts with work the manager already accepted. */
export function conflictFeedback(paths: readonly string[]): string {
  return [
    "Your result conflicts with work that was already accepted on the integration branch.",
    "That accepted work has been merged into your workspace; these files now contain Git conflict markers (<<<<<<<, =======, >>>>>>>):",
    ...paths.map((path) => `- ${path}`),
    "Resolve every conflict by editing the files: keep the accepted changes and your task's changes together where both are needed, and remove all markers.",
    "Do not run git commit, git merge, git reset or git checkout; the merge is finished for you after review.",
  ].join("\n");
}
