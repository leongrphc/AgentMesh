import type { ProjectSnapshot } from "../core/orchestrator.js";
import type { IntegrationCommit, WorktreeInspection } from "../core/worktrees.js";
import type { ConflictFile, WorkspaceEntry, WorkspaceFile, WorkspaceSearchResult } from "../core/workspace-files.js";
import type { AgentTask, CrossReviewRecord, TestReport, MessageDraft, ContextChoice } from "../core/contracts.js";
import type { StructuredActivity } from "./event-text.js";
import type { PermissionRequest, PermissionDecision } from "../core/permissions.js";
import type { ProviderHealth } from "../adapters/provider-health.js";
import type { TerminalInfo, TerminalOutput } from "./terminals.js";
import type { ProviderMessageInput, ProviderMessageResult } from "../adapters/provider-message.js";
import type { AgentConfig } from "../core/config.js";
import type { ModelOption } from "../adapters/model-catalog.js";
import type { RecentProject } from "./folder-project.js";

export type TaskDraft = Omit<AgentTask, "projectId">;

export interface ActivityEvent extends StructuredActivity {
  at: string;
  taskId?: string;
}

export interface StorageWorktreeInfo {
  name: string;
  path: string;
  bytes: number;
  taskId?: string;
  status?: string;
  removable: boolean;
}

export interface StorageStats {
  worktreesBytes: number;
  journalBytes: number;
  archivesBytes: number;
  totalBytes: number;
  activeEvents: number;
  archiveCount: number;
  worktrees: StorageWorktreeInfo[];
}

export interface DesktopReview {
  taskId: string;
  title: string;
  inspection: WorktreeInspection;
  canApprove: boolean;
  expectedDigest?: string;
  tests?: TestReport[];
  testsStale?: boolean;
  merge?: { paths: string[]; integrationCommit: string; active: boolean; unresolved: string[] };
}

export interface DesktopState {
  historyCounts: { resolvedDecisions: number; contextPackages: Record<string, number>; messages: number; messageRevision: string };
  snapshot: ProjectSnapshot;
  busy: boolean;
  demo: boolean;
  /** How the current project was opened. */
  source: "demo" | "folder" | "config";
  recent: RecentProject[];
  /** Uncommitted changes in the repository are invisible to agents, which start from HEAD. */
  uncommittedChanges: boolean;
  /** A planner agent is currently drafting tasks. */
  planning: boolean;
  /** Codex accounts found under ~/.codex-profiles, selectable per Codex agent. */
  codexProfiles: Array<{ name: string; path: string }>;
  /** Approved commits on the integration branch that the user's checked-out branch does not have yet. */
  integrationPending: number;
  /** What opening the project changed, e.g. a Git repository was created for the folder. */
  openNotice?: string;
  /** Branch that receives approved changes (absent for the demo). */
  integrationBranch?: string;
  /** File scope suggested for new tasks. */
  defaultAllowedPaths: string[];
  agents: Array<AgentConfig & { interactivePermissions?: boolean; liveMessages?: boolean }>;
  permissions: PermissionRequest[];
  health: Record<string, ProviderHealth>;
  checkingAgents: boolean;
  testingProvider?: string;
  maxParallel: number;
  crossReviewing?: string;
  /** Task the manager agent is reviewing right now (manager mode). */
  managerReviewing?: string;
  /** A manager pass is running (reviewing, deciding or checking the whole job). */
  managerBusy?: boolean;
  /** The manager's last final report for the job (manager mode). */
  managerReport?: { at: string; agentId: string; text: string };
  events: ActivityEvent[];
}

export interface DesktopAPI {
  messageHistory(projectId: string, workspaceRoot: string, taskId?: string, before?: number): Promise<import("../core/contracts.js").HistoryPage<import("../core/contracts.js").MessageHistoryEntry>>;
  resolvedContext(projectId: string, workspaceRoot: string, before?: number): Promise<import("../core/contracts.js").HistoryPage<import("../core/contracts.js").ContextConflict>>;
  contextPackages(projectId: string, workspaceRoot: string, taskId: string, before?: number): Promise<import("../core/contracts.js").HistoryPage<import("../core/contracts.js").ContextPackage>>;
  contextHistory(projectId: string, workspaceRoot: string, key: string, before?: number): Promise<import("../core/contracts.js").ContextHistoryPage>;
  resolveContext(conflictId: string, revision: number, choice: ContextChoice, value?: string): Promise<void>;
  sendMessage(message: MessageDraft): Promise<string>;
  openProviderTerminal(model?: string): Promise<TerminalInfo>;
  /** Models the provider can currently run, discovered from its own CLI/SDK. */
  listModels(provider: AgentConfig["provider"], codexHome?: string): Promise<ModelOption[]>;
  testProvider(input: ProviderMessageInput): Promise<ProviderMessageResult>;
  cancelProviderTest(): Promise<void>;
  terminalOpen(taskId: string, cols: number, rows: number): Promise<TerminalInfo>;
  terminalRead(id: string, offset: number): Promise<TerminalOutput>;
  terminalWrite(id: string, data: string): Promise<void>;
  terminalResize(id: string, cols: number, rows: number): Promise<void>;
  terminalClose(id: string): Promise<void>;
  state(): Promise<DesktopState | undefined>;
  openConfig(): Promise<DesktopState | undefined>;
  openDemo(): Promise<DesktopState>;
  openFolder(): Promise<DesktopState | undefined>;
  openRecent(path: string): Promise<DesktopState>;
  /** Recently opened folders; available before any project is open (welcome screen). */
  recentProjects(): Promise<RecentProject[]>;
  /** Removes a folder from the recent list and returns the new list. */
  forgetRecent(path: string): Promise<RecentProject[]>;
  /** Merges approved work into the checked-out branch. */
  applyIntegration(): Promise<{ branch: string; commits: number; fastForward: boolean; cleaned: number }>;
  /** Commits the working tree (secret-looking untracked files excluded) so agents start from it. */
  commitChanges(): Promise<{ files: number; skipped: string[] }>;
  /** Saves the task list as a plan file chosen in a save dialog; undefined when cancelled. */
  exportPlan(): Promise<{ path: string; tasks: number } | undefined>;
  /** Adds the tasks of a plan file chosen in an open dialog; undefined when cancelled. */
  importPlan(): Promise<{ tasks: string[]; renamed: Record<string, string>; reassigned: Record<string, string> } | undefined>;
  integrationHistory(): Promise<IntegrationCommit[]>;
  revertIntegrationCommit(commit: string): Promise<{ revertCommit: string }>;
  storageStats(): Promise<StorageStats>;
  cleanStorage(options: { releaseWorktrees?: boolean; compactJournal?: boolean }): Promise<{ released: number; compacted: boolean; stats: StorageStats }>;
  start(): Promise<void>;
  cancel(taskId?: string): Promise<void>;
  retry(taskId: string): Promise<void>;
  retryFailed(): Promise<string[]>;
  /** Manager mode: review waiting results again, including tasks it left to the user (one task, or all). */
  managerReview(taskId?: string): Promise<void>;
  reassign(taskId: string, agentId: string): Promise<void>;
  requestChanges(taskId: string, feedback: string): Promise<void>;
  reviewFile(taskId: string, path: string): Promise<{ path: string; original: string | null; modified: string | null; skipped?: "binary" | "large" }>;
  planTasks(goal: string, agentId: string): Promise<TaskDraft[]>;
  cancelPlan(): Promise<void>;
  updateSettings(settings: import("../core/contracts.js").ProjectSettings): Promise<void>;
  review(taskId: string, refresh?: boolean): Promise<DesktopReview>;
  prepareMergeResolution(taskId: string, digest: string, integrationCommit: string): Promise<DesktopReview>;
  conflictFile(taskId: string, path: string): Promise<ConflictFile>;
  resolveConflict(taskId: string, path: string, content: string | null, digest: string | null, keepCurrent?: boolean): Promise<DesktopReview>;
  approve(taskId: string, digest: string): Promise<boolean>;
  runCrossReview(taskId: string, reviewerAgentId?: string): Promise<CrossReviewRecord>;
  files(taskId: string, path?: string): Promise<{ root: string; writable: boolean; entries: WorkspaceEntry[] }>;
  listAllFiles(taskId: string): Promise<string[]>;
  searchFiles(taskId: string, query: string, options?: { regex?: boolean; caseSensitive?: boolean }): Promise<WorkspaceSearchResult>;
  createEntry(taskId: string, path: string, directory: boolean): Promise<WorkspaceEntry>;
  readFile(taskId: string, path: string): Promise<WorkspaceFile>;
  saveFile(taskId: string, path: string, content: string, digest: string): Promise<WorkspaceFile>;
  createTask(task: TaskDraft): Promise<void>;
  updateTask(task: TaskDraft): Promise<void>;
  deleteTask(taskId: string): Promise<void>;
  saveAgent(agent: AgentConfig): Promise<void>;
  setParallelism(value: number): Promise<void>;
  decidePermission(requestId: string, executionId: string, digest: string, decision: PermissionDecision, reason?: string): Promise<void>;
  checkAgents(): Promise<void>;
  setTheme(theme: "system" | "dark" | "light"): Promise<void>;
  /** Notification switch and the language their texts use. */
  setNotifications(enabled: boolean, locale?: "tr" | "en"): Promise<void>;
  subscribe(listener: (state: DesktopState) => void): () => void;
}
