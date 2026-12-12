import type { PermissionDecision, PermissionProposal, PermissionRule, PermissionSource } from "./permissions.js";
import type { AgentConfig } from "./config.js";
import type { MergeConflict } from "./worktrees.js";
/** Provider bağımsız dahili sözleşmeler. ACP veya MCP wire formatı değildir. */
export type TaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "blocked"
  | "pending_review"
  | "cancelled"
  | "needs_review";

export interface AgentTask {
  id: string;
  projectId: string;
  title: string;
  instruction: string;
  agentId: string;
  /** Task-local override; omitted uses the agent/provider default. Immutable across retries. */
  model?: string;
  dependsOn: string[];
  /** Daha sonra worktree/izin sınırlarına bağlanacak dosya yolları. */
  allowedPaths: string[];
  /** Undefined selects all project decisions; an array selects exact additional keys. Dependency summaries remain included. */
  contextKeys?: string[];
}

export interface Fact {
  key: string;
  value: string;
  sourceTaskId: string;
  updatedAt: string;
  revision?: number;
}

export interface ContextHistoryPage {
  entries: Fact[];
  latestRevision: number;
  nextBefore?: number;
}

export interface HistoryPage<T> {
  entries: T[];
  total: number;
  nextBefore?: number;
}

export type ContextChoice = "keep" | "accept" | "custom";
export interface ContextConflict {
  id: string;
  key: string;
  proposal: Fact;
  baseRevision: number;
  status: "pending" | "resolved";
  resolution?: { choice: ContextChoice; revision: number; at: string };
}

export interface AgentMessage {
  id: string;
  projectId: string;
  taskId: string;
  from: string;
  to: string;
  kind: "handoff" | "question" | "progress";
  body: string;
  createdAt: string;
  idempotencyKey?: string;
}

export interface MessageDraft {
  to: string;
  kind: "question" | "progress";
  body: string;
  idempotencyKey: string;
}
export interface MessageDelivery {
  taskId: string;
  messageId: string;
  executionId: string;
  status: "sending" | "accepted" | "queued" | "uncertain";
  mode: "prompt" | "live";
}

export interface MessageHistoryEntry {
  message: AgentMessage;
  deliveries: MessageDelivery[];
  deliveryCount: number;
}

export interface AgentExecution {
  task: AgentTask;
  workspaceRoot: string;
  context: Readonly<Record<string, Fact>>;
  inbox: ReadonlyArray<AgentMessage>;
  knownAgentIds?: readonly string[];
  agentRole?: string;
  liveMessages?: boolean;
  sendMessage?: (message: MessageDraft) => string;
  acknowledgeInbox?: () => void;
  subscribeInbox?: (handler: (message: AgentMessage) => Promise<boolean>) => () => Promise<void>;
  sessionId?: string;
  onSession?: (sessionId: string) => void;
  signal?: AbortSignal;
  onOutput?: (output: AgentOutput) => void;
  requestPermission?: (proposal: PermissionProposal, signal?: AbortSignal) => Promise<PermissionDecision>;
}

/** Transient CLI output; consumers must redact secrets before exporting logs. */
export type AgentOutput =
  | { channel: "stdout"; data: Record<string, unknown> }
  | { channel: "stderr"; data: string };

/** What one agent run consumed, as reported by the provider. */
export interface AgentUsage {
  /** Billed cost in US dollars, when the provider reports one (Claude does; ChatGPT-login Codex does not). */
  costUsd?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface AgentResult {
  summary: string;
  sessionId?: string;
  usage?: AgentUsage;
  facts?: ReadonlyArray<{ key: string; value: string }>;
  messages?: ReadonlyArray<Pick<AgentMessage, "to" | "kind" | "body">>;
  tests?: TestReport[];
}

/** Agent-reported evidence, never an independent verification by AgentMesh. */
export interface TestReport {
  name: string;
  status: "passed" | "failed" | "not_run";
  command?: string;
  details?: string;
  /** "agentmesh" when AgentMesh ran the command itself; absent for the agent's own claims. */
  source?: "agentmesh";
}

export interface AgentAdapter {
  readonly id: string;
  readonly provider: string;
  readonly connection: "cli" | "api" | "mock";
  readonly interactivePermissions?: boolean;
  readonly liveMessages?: boolean;
  execute(input: AgentExecution): Promise<AgentResult>;
}

export interface ProjectSettings {
  /** Shell command AgentMesh runs in a task's worktree after the agent finishes, e.g. "npm ci && npm test". */
  testCommand?: string;
  /** Start newly unblocked tasks automatically after an approval or a change request. */
  autoContinue?: boolean;
  /** Automatically approve supported permissions, merge reviewed work and apply it to the project. */
  fullMode?: boolean;
  /** Ordered allow/ask/deny permission rules evaluated before Full Mode. */
  permissionRules?: PermissionRule[];
  /** Cumulative project cost ceiling in USD; stops launching new task waves when reached. */
  maxCostUsd?: number;
  /** Cumulative project token ceiling; stops launching new task waves when reached. */
  maxTokens?: number;
  /** Per-task execution timeout in seconds. */
  taskTimeoutSec?: number;
  /** Optional secondary agent ID to automatically review pending_review diffs read-only. */
  autoReviewAgentId?: string;
  /**
   * Manager mode: this agent reviews every finished task and accepts it or sends it back with
   * feedback, without the user. Permissions are allowed like Full Mode; applying stays with the user.
   */
  managerAgentId?: string;
  /** Change requests per task before escalation (default 3). */
  managerMaxRounds?: number;
  /** Agent that takes over a task the worker could not get accepted within the rounds. */
  managerEscalateAgentId?: string;
}

/** One manager-mode decision: accepted, sent back, handed to the escalation agent, or left to the user. */
export interface ManagerReviewRecord {
  at: string;
  decision: "approve" | "changes" | "escalate" | "stuck";
  /** Worker whose result was judged. */
  agentId: string;
  /** Feedback sent back, or why it was escalated or left. */
  feedback?: string;
  /** Who decided: the manager agent, or AgentMesh itself for failed tests and out-of-scope files. */
  by: string;
}

export interface CrossReviewRecord {
  reviewerAgentId: string;
  summary: string;
  digest: string;
  at: string;
}

export interface Project {
  id: string;
  workspaceRoot: string;
  maxParallel?: number;
  settings?: ProjectSettings;
  /** The manager's last final report (manager mode). */
  managerReport?: ManagerReport;
}

export interface ManagerReport { at: string; agentId: string; text: string }

export interface TaskRecord extends AgentTask {
  contextPackages?: ContextPackage[];
  status: TaskStatus;
  summary?: string;
  error?: string;
  sessionId?: string;
  worktree?: { path: string; branch: string; baseCommit?: string };
  mergeConflict?: MergeConflict;
  review?: { digest: string; result: AgentResult };
  integratedCommit?: string;
  tests?: TestReport[];
  testDigest?: string;
  /** Set when the task was handed to another agent; the new agent continues in the same worktree. */
  handoff?: { from: string; at: string };
  /** Latest reviewer feedback; addressed once the agent has produced a new review. */
  feedback?: { text: string; at: string; round: number; addressed: boolean };
  /** Read-only secondary agent review associated with the inspected diff digest. */
  crossReview?: CrossReviewRecord;
  /** Manager-mode decisions on this task, oldest first (last 30). */
  managerHistory?: ManagerReviewRecord[];
  /** Totals over every run of this task, including change rounds and retries. */
  /** All runs of the task; `managerReviews` counts manager-mode reviews, whose cost is included. */
  usage?: AgentUsage & { durationMs: number; runs: number; managerReviews?: number;
    /** The manager's share of the totals above (manager mode). */
    manager?: AgentUsage & { durationMs: number } };
}

export interface ContextPackage {
  policyVersion: 1;
  executionId: string;
  digest: string;
  bytes: number;
  entries: Array<{ key: string; revision: number }>;
}

export type DomainEvent =
  | { type: "project.created"; project: Project }
  | { type: "project.agents.configured"; projectId: string; agents: AgentConfig[]; sourceAgents: AgentConfig[] }
  | { type: "message.delivery"; projectId: string; delivery: MessageDelivery }
  | { type: "project.parallelism.updated"; projectId: string; maxParallel: number }
  | { type: "project.settings.updated"; projectId: string; settings: ProjectSettings }
  | { type: "manager.report.recorded"; projectId: string; report: ManagerReport }
  | { type: "permission.requested"; projectId: string; taskId: string; executionId: string; requestId: string; provider: string; kind: "command" | "file"; digest: string; expiresAt: string }
  | { type: "permission.resolved"; projectId: string; taskId: string; executionId: string; requestId: string; decision: PermissionDecision; source: PermissionSource; reason?: string }
  | { type: "task.created"; task: AgentTask }
  | { type: "task.updated"; projectId: string; task: AgentTask }
  | { type: "task.deleted"; projectId: string; taskId: string }
  | { type: "task.started"; projectId: string; taskId: string }
  | { type: "task.context.prepared"; projectId: string; taskId: string; package: ContextPackage }
  | { type: "task.completed"; projectId: string; taskId: string; summary: string; tests?: TestReport[] }
  | { type: "task.failed"; projectId: string; taskId: string; error: string }
  | { type: "task.blocked"; projectId: string; taskId: string }
  | { type: "task.interrupted"; projectId: string; taskId: string }
  | { type: "task.cancelled"; projectId: string; taskId: string }
  | { type: "task.retried"; projectId: string; taskId: string }
  | { type: "task.worktree.removed"; projectId: string; taskId: string }
  | { type: "task.usage.recorded"; projectId: string; taskId: string; durationMs: number; usage?: AgentUsage; role?: "manager" }
  | { type: "task.changes.requested"; projectId: string; taskId: string; feedback: string; at: string }
  | { type: "task.reassigned"; projectId: string; taskId: string; agentId: string; previousAgentId: string; at: string }
  | { type: "task.session.saved"; projectId: string; taskId: string; sessionId: string }
  | { type: "task.worktree.prepared"; projectId: string; taskId: string; path: string; branch: string; baseCommit?: string }
  | { type: "task.merge.conflicted"; projectId: string; taskId: string; conflict: MergeConflict }
  | { type: "task.merge.prepared"; projectId: string; taskId: string; baseCommit: string }
  | { type: "task.review.requested"; projectId: string; taskId: string; digest: string; result: AgentResult; testDigest?: string }
  | { type: "task.review.approved"; projectId: string; taskId: string; digest: string; commit: string }
  | { type: "task.cross_review.recorded"; projectId: string; taskId: string; review: CrossReviewRecord }
  | { type: "task.manager.reviewed"; projectId: string; taskId: string; review: ManagerReviewRecord }
  | { type: "context.updated"; projectId: string; fact: Fact }
  | { type: "context.conflict.created"; projectId: string; conflict: ContextConflict }
  | { type: "context.conflict.resolved"; projectId: string; conflictId: string; choice: ContextChoice; revision: number; at: string }
  | { type: "message.sent"; projectId: string; message: AgentMessage };

export interface StoredEvent {
  id: string;
  at: string;
  payload: DomainEvent;
}
