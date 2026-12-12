import { configJournalPath } from "../core/journal-location.js";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve, join, matchesGlob } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { SqliteJournal } from "../core/sqlite-journal.js";
import { Orchestrator } from "../core/orchestrator.js";
import { WorktreeManager, integrationBranch, worktreesRoot } from "../core/worktrees.js";
import { validate, reconcileTasks, type Config, type AgentConfig } from "../core/config.js";
import { cleanAgent, resolveAgentSettings, savedSourceAgents, validateAgentEdit } from "../core/agent-settings.js";
import { MockAgent } from "../adapters/mock.js";
import { configuredAdapter } from "../adapters/registry.js";
import type { PermissionDecision } from "../core/permissions.js";
import { probeCodex, probeOpenCode, probeOpenCodeServer, probeHeadlessProvider, probeCopilot, type ProviderHealth } from "../adapters/provider-health.js";
import { safeLog } from "../core/safe-log.js";
import { createWorkspaceEntry, listWorkspace, listAllWorkspaceFiles, readWorkspaceFile, saveWorkspaceFile, searchWorkspace, readConflictFile, writeConflictResolution } from "../core/workspace-files.js";
import type { DesktopState, DesktopReview, StorageStats, StorageWorktreeInfo, TaskDraft } from "./contracts.js";
import { Terminals } from "./terminals.js";
import { sendProviderMessage, validateProviderMessage, type ProviderMessageInput, type ProviderMessageResult } from "../adapters/provider-message.js";
import type { AgentAdapter, AgentUsage, CrossReviewRecord, MessageDraft, TaskRecord } from "../core/contracts.js";
import { maintainJournal } from "../core/journal-maintenance.js";
import { listCodexProfiles } from "../adapters/codex-profiles.js";
import { CodexAppServerAdapter } from "../adapters/codex-app-server.js";
import { HeadlessCliAdapter } from "../adapters/headless-cli.js";
import { CopilotSdkAdapter } from "../adapters/copilot-sdk.js";
import { listProviderModels, type ModelOption } from "../adapters/model-catalog.js";
import { buildPlanPrompt, parsePlan, projectConventions, projectOverview } from "./planner.js";
import { describeEventEntry, describeOutputEntry, englishManagerNote, eventTaskId, type StructuredActivity } from "./event-text.js";
import { exportPlan, planImport, type ImportPlan, type PlanFile } from "./plan-file.js";
import { DEFAULT_MANAGER_ROUNDS, MANAGER_RETRY_NOTE, MAX_CONFLICT_ROUNDS, MAX_FINAL_ROUNDS, conflictFeedback, decisionObjects, failedTestFeedback, finalPrompt, managerPrompt, nextStep, parseFinal, parseVerdict } from "../core/manager.js";
import { classifyProviderError } from "../core/provider-errors.js";
import { blockingRoots } from "../core/task-deps.js";
import { type RecentProject, forgetRecent, DEFAULT_ALLOWED_PATHS, folderConfig, commitWorkingChanges, hasUncommittedChanges, readRecent, rememberRecent, prepareRepository, repositoryKey } from "./folder-project.js";

export class DesktopService {
  readonly terminals = new Terminals();
  private readonly providerTerminalRoots = new Map<string, string>();

  async openProviderTerminal(model?: string) {
    if (this.running || this.healthAbort || this.messageAbort) throw new Error("Önce aktif işlemi bitirin");
    validateProviderMessage({ provider: "opencode", message: "native terminal", model });
    const root = mkdtempSync(join(tmpdir(), "agentmesh-opencode-tui-"));
    try {
      const info = await this.terminals.open("OpenCode", root, 100, 28, { model });
      this.providerTerminalRoots.set(info.id, root);
      return info;
    } catch (error) { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); throw error; }
  }

  async listModels(provider: AgentConfig["provider"], codexHome?: string): Promise<ModelOption[]> {
    if (this.running) throw new Error("Model listesini almak için önce çalışmayı durdurun");
    if (codexHome !== undefined && (provider !== "codex" || typeof codexHome !== "string")) throw new Error("Geçersiz model listesi isteği");
    // Demo agents are local mocks; asking a real provider for its catalog only spawns a CLI for nothing.
    if (this.demo) return [];
    return listProviderModels(provider, { cwd: this.config?.repoPath ?? process.cwd(), codexHome });
  }

  async closeTerminal(id: string) {
    await this.terminals.close(id);
    const root = this.providerTerminalRoots.get(id);
    if (root) { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); this.providerTerminalRoots.delete(id); }
  }

  openTerminal(taskId: string, cols: number, rows: number) {
    const { root, writable } = this.workspace(taskId);
    if (!writable && !(this.demo && !this.running)) throw new Error("Terminal için durdurulmuş görev worktree’si gerekli");
    return this.terminals.open(taskId, root, cols, rows);
  }

  private requireClosedTerminals() {
    if (this.terminals.active) throw new Error("Önce açık terminal süreçlerini kapatın");
  }
  private journal?: SqliteJournal;
  private journalPath?: string;
  private engine?: Orchestrator;
  private config?: Config;
  private sourceAgents: AgentConfig[] = [];
  private demo = true;
  private source: DesktopState["source"] = "demo";
  private uncommitted = false;
  private integration?: string;
  private integrationPending = 0;
  /** One-off message about what opening the project changed (e.g. a repository was created). */
  private openNotice?: string;
  private codexProfiles = listCodexProfiles();
  private running?: Promise<void>;
  private abort?: AbortController;
  private events: DesktopState["events"] = [];
  private health: Record<string, ProviderHealth> = {};
  private healthAbort?: AbortController;
  private messageAbort?: AbortController;
  private messageRun?: Promise<ProviderMessageResult>;
  private testingProvider?: string;
  private crossReviewingTask?: string;
  /** Manager mode: the task under review, whether a manager pass is running, and tasks left to the user. */
  private managerTask?: string;
  private managing = false;
  private readonly managerStuck = new Set<string>();
  /** Times the manager handed a task's merge conflict back to its worker (manager mode). */
  private readonly conflictRounds = new Map<string, number>();
  /** The goal given to `planGoal`, for the manager's final check, and how many final checks ran for it. */
  private managerGoal?: string;
  private finalRounds = 0;
  /** Stop (cancel) and close abort a manager pass too, so nothing is accepted or started after them. */
  private managerAbort = new AbortController();
  /** Set while the manager's own follow-up tasks are added, which must not reset the final-check count. */
  private addingFollowUps = false;
  /**
   * Produces the manager's raw answer for a prompt. Real agents by default; tests and the demo
   * replace it so no model is called.
   */
  managerJudge?: (prompt: string, task: { id: string; title: string }) => Promise<string>;
  private readonly listeners = new Set<(state: DesktopState) => void>();

  /**
   * `adapters` replaces how agents are built (tests run real worktrees with scripted workers, no provider).
   */
  constructor(private readonly dataRoot: string, private readonly options: {
    adapters?: (agent: AgentConfig) => AgentAdapter;
    /** Read-only conversations (planning, manager reviews) in tests, instead of the provider. */
    conversation?: (agent: AgentConfig, prompt: string) => Promise<string>;
  } = {}) {}

  subscribe(listener: (state: DesktopState) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  currentState(): DesktopState | undefined {
    return this.engine && this.config ? this.state() : undefined;
  }

  state(): DesktopState {
    if (!this.engine || !this.config) throw new Error("Önce proje açın");
    const snapshot = this.engine.snapshot(this.config.projectId, false);
    return structuredClone({ snapshot, historyCounts: this.engine.historyCounts(this.config.projectId), busy: !!this.running,
      demo: this.demo, source: this.source, recent: readRecent(this.dataRoot), uncommittedChanges: this.uncommitted, integrationBranch: this.integration, integrationPending: this.integrationPending, openNotice: this.openNotice, codexProfiles: this.codexProfiles, planning: !!this.planAbort,
      defaultAllowedPaths: this.source === "folder" ? DEFAULT_ALLOWED_PATHS : ["src/**"], agents: this.config.agents.map((agent) => ({ ...agent,
        liveMessages: this.demo || (agent.provider === "codex" && agent.transport === "app-server"),
        interactivePermissions: this.demo || agent.provider === "copilot" || (agent.provider === "codex" && agent.transport === "app-server") || (agent.provider === "opencode" && agent.transport === "server") })),
      permissions: this.engine.pendingPermissions(this.config.projectId), events: this.events,
      health: this.health, checkingAgents: !!this.healthAbort, testingProvider: this.testingProvider,
      crossReviewing: this.crossReviewingTask,
      ...(this.managerTask ? { managerReviewing: this.managerTask } : {}),
      ...(this.managing ? { managerBusy: true } : {}),
      ...(snapshot.project.managerReport ? { managerReport: snapshot.project.managerReport } : {}),
      maxParallel: snapshot.project.maxParallel ?? this.config.maxParallel ?? 2 });
  }

  contextHistory(projectId: string, workspaceRoot: string, key: string, before?: number) {
    this.requireHistoryScope(projectId, workspaceRoot);
    return this.engine!.contextHistoryPage(projectId, key, before);
  }

  messageHistory(projectId: string, workspaceRoot: string, taskId?: string, before?: number) {
    this.requireHistoryScope(projectId, workspaceRoot);
    return this.engine!.messageHistoryPage(projectId, taskId, before);
  }

  resolvedContext(projectId: string, workspaceRoot: string, before?: number) {
    this.requireHistoryScope(projectId, workspaceRoot);
    return this.engine!.resolvedContextPage(projectId, before);
  }

  contextPackages(projectId: string, workspaceRoot: string, taskId: string, before?: number) {
    this.requireHistoryScope(projectId, workspaceRoot);
    return this.engine!.contextPackagesPage(projectId, taskId, before);
  }

  private requireHistoryScope(projectId: string, workspaceRoot: string) {
    if (!this.engine || !this.config || projectId !== this.config.projectId
      || workspaceRoot !== this.engine.snapshot(projectId, false).project.workspaceRoot) throw new Error("Proje değişti; context geçmişini yeniden açın");
  }

  openDemo(): DesktopState {
    mkdirSync(this.dataRoot, { recursive: true });
    const sample = join(this.dataRoot, "DEMO.md");
    if (!existsSync(sample)) writeFileSync(sample, "# AgentMesh demo\n\nGörevler bağımlılık sırasıyla çalışır. Bu demo dosya değiştirmez veya model çağırmaz.\n", "utf8");
    const projectId = "desktop-demo";
    const config: Config = {
      projectId, repoPath: this.dataRoot, maxParallel: 2,
      agents: ["architect", "backend", "frontend", "reviewer"].map((id) => ({ id, provider: "codex" })),
      tasks: [
        ["plan", "architect", [], "API sözleşmesini belirle"],
        ["backend", "backend", ["plan"], "Giriş servisini geliştir"],
        ["frontend", "frontend", ["plan"], "Giriş ekranını geliştir"],
        ["review", "reviewer", ["backend", "frontend"], "Sonuçları birlikte incele"],
      ].map(([id, agentId, dependsOn, title]) => ({ id: id as string, agentId: agentId as string,
        dependsOn: dependsOn as string[], title: title as string, instruction: title as string,
        projectId, allowedPaths: ["src/**"] })),
    };
    return this.open(config, join(this.dataRoot, "demo.sqlite"), true, "demo");
  }

  /** Opens any Git repository as a project without a hand-written config file. */
  openFolder(folder: string): DesktopState {
    const { root, notice } = prepareRepository(folder);
    this.open(folderConfig(root, listCodexProfiles()), join(this.dataRoot, "repos", repositoryKey(root), "events.sqlite"), false, "folder");
    rememberRecent(this.dataRoot, root);
    this.openNotice = notice;
    return this.state();
  }

  /** Recently opened folders, newest first; folders that are gone are marked `missing`. */
  recentProjects(): RecentProject[] {
    return readRecent(this.dataRoot).map((item) => existsSync(item.path) ? item : { ...item, missing: true });
  }

  /** Removes a folder from the recent list; only paths already in the list are accepted. */
  forgetRecent(path: string): RecentProject[] {
    if (!readRecent(this.dataRoot).some((item) => item.path === path)) throw new Error("Proje son açılanlar listesinde yok");
    forgetRecent(this.dataRoot, path);
    return this.recentProjects();
  }

  /** Reopens the most recent folder project; returns false when there is none or it can no longer be opened. */
  openLastProject(): boolean {
    const [last] = readRecent(this.dataRoot);
    if (!last) return false;
    try { this.openFolder(last.path); return true; }
    catch { return false; }
  }

  openConfig(file: string): DesktopState {
    const config = JSON.parse(readFileSync(file, "utf8")) as Config;
    validate(config);
    config.repoPath = realpathSync(resolve(dirname(file), config.repoPath));
    return this.open(config, configJournalPath(config.repoPath), false, "config");
  }

  private open(config: Config, path: string, demo: boolean, source: DesktopState["source"]): DesktopState {
    if (this.messageAbort) throw new Error("Önce mesaj testini bitirin veya iptal edin");
    if (this.running) throw new Error("Proje değiştirmeden önce çalışan görevleri durdurun");
    if (this.terminals.count) throw new Error("Proje değiştirmeden önce terminal sekmelerini kapatın");
    this.healthAbort?.abort(); this.healthAbort = undefined; this.health = {};
    const normalized = process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
    const reused = this.journalPath === normalized && this.journal;
    const journal = reused || new SqliteJournal(path);
    try {
      // Folder projects have no source file: keep the agent list they were created with so a newer
      // default agent list never blocks reopening an existing project.
      const adopted = source === "folder" ? savedSourceAgents(config.projectId, journal.latestAgentSettings(config.projectId)) : undefined;
      if (adopted) config = { ...config, agents: adopted };
      const sourceAgents = structuredClone(config.agents);
      config = resolveAgentSettings(config, journal.latestAgentSettings(config.projectId));
      const engine = new Orchestrator(journal, new WorktreeManager());
      for (const agent of config.agents) {
        engine.registerAgent(this.makeAdapter(agent, demo));
      }
      let existing;
      try { existing = engine.snapshot(config.projectId, false); }
      catch { engine.createProject({ id: config.projectId, workspaceRoot: config.repoPath }); }
      if (existing && realpathSync(existing.project.workspaceRoot) !== realpathSync(config.repoPath)) {
        throw new Error("Proje kimliği başka depoya ait");
      }
      const tasks = engine.snapshot(config.projectId, false).tasks;
      const reserved = journal.reservedTaskIds(config.projectId);
      for (const task of reconcileTasks(config, tasks, reserved)) engine.addTask(task);
      engine.configureAgents(config.projectId, config.agents, sourceAgents);
      if (!reused) { this.maintainJournal(); this.journal?.close(); }
      this.journal = journal;
      this.journalPath = normalized;
      this.engine = engine;
      this.config = config;
      this.sourceAgents = sourceAgents;
      this.demo = demo;
      this.source = source;
      this.openNotice = undefined;
      this.uncommitted = !demo && hasUncommittedChanges(config.repoPath);
      // Informational only: a config may point at a folder that becomes a repository later.
      try { this.integration = demo ? undefined : integrationBranch(config.repoPath); }
      catch { this.integration = undefined; }
      this.codexProfiles = listCodexProfiles();
      this.refreshIntegration();
      this.events = journal.recent(config.projectId).map((event) => {
        const entry = describeEventEntry(event.payload);
        return sanitizeActivity(new Date(event.at).toISOString(), eventTaskId(event.payload), entry);
      });
      engine.subscribe((notice) => {
        const entry = notice.kind === "event" ? describeEventEntry(notice.event.payload) : describeOutputEntry(notice.output);
        if (!entry) return;
        this.events.push(sanitizeActivity(new Date().toISOString(), notice.kind === "output" ? notice.taskId : eventTaskId(notice.event.payload), entry));
        this.events = this.events.slice(-200);
        this.publish();
      });
      this.maintainJournal();
      this.publish();
      return this.state();
    } catch (error) { if (!reused) journal.close(); throw error; }
  }

  start(): void {
    if (this.messageAbort) throw new Error("Önce mesaj testini bitirin veya iptal edin");
    this.requireClosedTerminals();
    if (this.running) throw new Error("Görevler zaten çalışıyor");
    if (!this.engine || !this.config) throw new Error("Önce proje açın");
    if (this.state().snapshot.contextConflicts.some((conflict) => conflict.status === "pending")) throw new Error("Önce Ortak context sekmesindeki çakışmaları çözün");
    this.healthAbort?.abort(); this.healthAbort = undefined;
    if (!this.demo) this.uncommitted = hasUncommittedChanges(this.config.repoPath);
    this.requireIntegrationArea();
    this.abort = new AbortController();
    // Defer execution so busy is visible before the first synchronous domain event.
    this.running = Promise.resolve().then(() => this.engine!.run(this.config!.projectId,
      this.state().maxParallel, this.abort!.signal, false)).then(() => {}, (error: unknown) => {
        this.events.push({ at: new Date().toISOString(), text: safeLog(String(error)) });
      }).finally(() => {
        const cancelled = this.abort?.signal.aborted;
        this.running = undefined; this.abort = undefined;
        this.maintainJournal(); this.refreshIntegration();
        const snapshot = this.engine!.snapshot(this.config!.projectId, false);
        if (!cancelled && snapshot.project.settings?.managerAgentId) void this.managerPass();
        else if (!cancelled && snapshot.project.settings?.fullMode && !this.demo && this.integrationPending > 0
          && snapshot.tasks.every((task) => task.status === "completed")
          && !snapshot.contextConflicts.some((conflict) => conflict.status === "pending")) {
          try { this.applyIntegration(); }
          catch (error) { this.events.push({ at: new Date().toISOString(), kind: "error", tool: "ERR", text: safeLog(`Full Mode durdu: ${String(error)}`) }); }
        } else if (!cancelled && !this.demo && snapshot.project.settings?.autoReviewAgentId && !snapshot.project.settings?.fullMode) {
          const reviewerId = snapshot.project.settings.autoReviewAgentId;
          const queue = snapshot.tasks.filter((task) => task.status === "pending_review" && task.review && task.crossReview?.digest !== task.review.digest);
          if (queue.length) {
            void (async () => {
              for (const pendingTask of queue) {
                if (this.running || this.planAbort || !this.engine || !this.config) break;
                try { await this.runCrossReview(pendingTask.id, reviewerId); }
                catch (err) {
                  this.events.push({ at: new Date().toISOString(), taskId: pendingTask.id, kind: "error", tool: "ERR", text: safeLog(`Otomatik çapraz inceleme atlandı: ${String(err)}`) });
                  this.events = this.events.slice(-200);
                  this.publish();
                }
              }
            })();
          }
        }
        this.publish();
      });
    this.publish();
  }

  cancel(taskId?: string): void {
    if (taskId) this.engine!.cancelTask(this.requireTask(taskId));
    else { this.abort?.abort(); this.managerAbort.abort(); }
  }

  retry(taskId: string): void {
    this.requireClosedTerminals();
    if (this.running) throw new Error("Yeniden denemeden önce çalışmanın bitmesini bekleyin");
    this.engine!.retryTask(this.requireTask(taskId));
  }

  /** Queues every failed or blocked task again (after a limit or login problem hit several); returns their ids. */
  retryFailed(): string[] {
    this.requireClosedTerminals();
    if (this.running) throw new Error("Yeniden denemeden önce çalışmanın bitmesini bekleyin");
    const ids = this.state().snapshot.tasks.filter((task) => task.status === "failed" || task.status === "blocked").map((task) => task.id);
    for (const id of ids) this.engine!.retryTask(id);
    return ids;
  }

  private planAbort?: AbortController;

  /**
   * Asks one agent to break a goal into tasks. Nothing is created: the drafts go back to the user,
   * who edits and confirms them. The agent runs read-only and sees the file list and README.
   */
  async planTasks(goal: string, agentId: string): Promise<TaskDraft[]> {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running || this.planAbort) throw new Error("Önce aktif işlemin bitmesini bekleyin");
    const text = typeof goal === "string" ? goal.trim() : "";
    if (!text || text.length > 4000) throw new Error("Hedefi 1–4000 karakter arasında yazın.");
    const snapshot = this.engine.snapshot(this.config.projectId, false);
    if (this.demo) {
      // The demo never calls a model; a fixed two-step plan shows how the dialog works.
      return parsePlan(JSON.stringify({ tasks: [
        { id: "plan-tasarim", title: `Tasarla: ${text.slice(0, 60)}`, instruction: `Şunu tasarla: ${text}`, agentId: this.config.agents[0]!.id },
        { id: "plan-uygula", title: `Uygula: ${text.slice(0, 60)}`, instruction: `Tasarıma göre uygula: ${text}`, agentId: this.config.agents[1]?.id ?? this.config.agents[0]!.id, dependsOn: ["plan-tasarim"] },
      ] }), this.config.agents, snapshot.tasks);
    }
    const agent = this.config.agents.find((item) => item.id === agentId);
    if (!agent) throw new Error(`Bu projede böyle bir ajan yok: ${agentId}`);
    if (this.options.conversation) {
      const prompt = buildPlanPrompt(text, this.config.agents, projectOverview(this.config.repoPath), snapshot.tasks);
      return parsePlan(await this.options.conversation(agent, prompt), this.config.agents, snapshot.tasks);
    }
    const adapter = conversationAdapter(agent);
    if (!adapter) throw new Error("Planlama şimdilik Claude, Codex, Copilot ve Antigravity ajanlarıyla yapılabilir.");
    const abort = new AbortController();
    this.planAbort = abort;
    this.publish();
    try {
      const prompt = buildPlanPrompt(text, this.config.agents, projectOverview(this.config.repoPath), snapshot.tasks);
      const result = await adapter.execute({ workspaceRoot: this.config.repoPath, context: {}, inbox: [],
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(4 * 60 * 1000)]),
        task: { id: "plan", projectId: this.config.projectId, agentId: agent.id, title: "Plan", instruction: prompt, dependsOn: [], allowedPaths: [] } });
      return parsePlan(result.summary, this.config.agents, this.engine.snapshot(this.config.projectId, false).tasks);
    } catch (error) {
      if (abort.signal.aborted) throw new Error("Planlama iptal edildi");
      throw error;
    } finally { this.planAbort = undefined; this.publish(); }
  }

  cancelPlan(): void { this.planAbort?.abort(); }

  /**
   * Autonomous start (`agentmesh goal`): turns manager mode on with the given agents, lets the manager
   * plan the goal read-only and adds the tasks (all or nothing). Workers, when given, take the tasks the
   * planner gave to anyone else. The caller then starts the run; the manager takes it from there.
   */
  /**
   * Every task starts from the integration branch's worktree, which can only be created from a clean repository.
   * Creating it here (once) turns that failure into one clear error before anything runs, instead of every task failing.
   */
  private requireIntegrationArea(): void {
    if (this.demo || !this.config) return;
    try { new WorktreeManager().integration(this.config.repoPath); }
    catch (error) {
      if (/ana depo temiz olmalı/.test(String(error))) {
        throw new Error("Projede commit edilmemiş değişiklikler var; AgentMesh ilk çalıştırmada entegrasyon alanını temiz depodan kurar. Değişiklikleri commit edin ya da saklayın (git stash), sonra yeniden başlatın.");
      }
      throw error;
    }
  }

  async planGoal(goal: string, options: { managerAgentId: string; workers?: string[]; escalateAgentId?: string; maxRounds?: number; dryRun?: boolean;
    /** Model for the planned tasks (e.g. when the worker's default model is not on the account). */
    model?: string }): Promise<TaskDraft[]> {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    const agents = this.config.agents.map((agent) => agent.id);
    for (const id of [options.managerAgentId, ...(options.workers ?? []), ...(options.escalateAgentId ? [options.escalateAgentId] : [])]) {
      if (!agents.includes(id)) throw new Error(`Bu projede böyle bir ajan yok: ${id} (${agents.join(", ")})`);
    }
    // Before any model is asked: a run that cannot start (dirty repository) should not cost a plan.
    if (!options.dryRun) this.requireIntegrationArea();
    const drafts = await this.planTasks(goal, options.managerAgentId);
    if (!drafts.length) throw new Error("Yönetici bu hedef için görev çıkarmadı");
    const workers = options.workers?.length ? options.workers : undefined;
    let next = 0;
    for (const draft of drafts) if (workers && !workers.includes(draft.agentId)) draft.agentId = workers[next++ % workers.length]!;
    if (options.model?.trim()) for (const draft of drafts) draft.model = options.model.trim();
    if (options.dryRun) return drafts;
    this.managerGoal = goal.trim();
    this.finalRounds = 0;
    const current = this.state().snapshot.project.settings ?? {};
    this.updateSettings({ ...current, managerAgentId: options.managerAgentId,
      ...(options.escalateAgentId ? { managerEscalateAgentId: options.escalateAgentId } : {}),
      ...(options.maxRounds ? { managerMaxRounds: options.maxRounds } : {}) });
    const created: string[] = [];
    try { for (const draft of drafts) { this.createTask(draft); created.push(draft.id); } }
    catch (error) {
      for (const id of created.reverse()) { try { this.deleteTask(id); } catch { /* best effort */ } }
      throw error;
    }
    return drafts;
  }

  updateSettings(settings: import("../core/contracts.js").ProjectSettings): void {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running || this.planAbort) throw new Error("Ayarları değiştirmeden önce çalışmanın bitmesini bekleyin");
    this.engine.updateSettings(this.config.projectId, settings);
  }

  /**
   * With the project's auto-continue setting on, starts the agents as soon as a task is ready to run
   * (queued, every dependency completed, no open context decision), so approvals flow straight on.
   */
  private autoContinue(): void {
    if (!this.engine || !this.config || this.running || this.terminals.active || this.messageAbort) return;
    const snapshot = this.engine.snapshot(this.config.projectId, false);
    if (!snapshot.project.settings?.autoContinue) return;
    if (snapshot.contextConflicts.some((conflict) => conflict.status === "pending")) return;
    const done = new Set(snapshot.tasks.filter((task) => task.status === "completed").map((task) => task.id));
    if (!snapshot.tasks.some((task) => task.status === "pending" && task.dependsOn.every((id) => done.has(id)))) return;
    this.start();
  }

  /** Returns a reviewed task to its agent with feedback; it revises the work in the same worktree and session. */
  requestChanges(taskId: string, feedback: string): void {
    this.requireClosedTerminals();
    if (this.running) throw new Error("Değişiklik istemeden önce çalışmanın bitmesini bekleyin");
    this.engine!.requestChanges(this.requireTask(taskId), feedback);
    this.autoContinue();
  }

  /** Old and new text of one changed file, for the side-by-side diff in the review dialog. */
  reviewFile(taskId: string, path: string) {
    const task = this.state().snapshot.tasks.find((item) => item.id === this.requireTask(taskId))!;
    if (!task.worktree) throw new Error("Görevin çalışma alanı yok");
    if (typeof path !== "string" || !path) throw new Error("Geçersiz dosya yolu");
    const manager = new WorktreeManager();
    const lease = manager.reopen(this.config!.repoPath, task.worktree);
    if (!manager.inspectTask(this.config!.repoPath, lease, task.allowedPaths).changedPaths.includes(path)) throw new Error("Bu dosya görevde değişmedi");
    return { path, ...manager.fileVersions(this.config!.repoPath, lease, path) };
  }

  /** Hands a stopped task to another agent, which continues in the same worktree. */
  reassignTask(taskId: string, agentId: string): void {
    this.requireClosedTerminals();
    if (this.running) throw new Error("Görevi devretmeden önce çalışmanın bitmesini bekleyin");
    if (!this.config?.agents.some((agent) => agent.id === agentId)) throw new Error(`Bu projede böyle bir ajan yok: ${agentId}`);
    this.engine!.reassignTask(this.requireTask(taskId), agentId);
  }

  createTask(draft: TaskDraft): void {
    // New work from the user (not the manager's follow-ups) is a new job: it gets its own final checks.
    if (!this.addingFollowUps) this.finalRounds = 0;
    if (this.running) throw new Error("Görev eklemeden önce çalışmayı durdurun");
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("Geçersiz görev");
    const task = { id: draft.id, title: draft.title, instruction: draft.instruction, agentId: draft.agentId,
      dependsOn: draft.dependsOn, allowedPaths: draft.allowedPaths, contextKeys: draft.contextKeys, model: draft.model, projectId: this.config!.projectId };
    validate({ ...this.config!, tasks: [...this.state().snapshot.tasks, task] });
    this.engine!.addTask(task);
  }

  /** The open project's task list as a shareable plan (no status, reports or usage). */
  exportPlan(): PlanFile {
    const { snapshot } = this.state();
    return exportPlan(snapshot.tasks, snapshot.project.id);
  }

  /**
   * Adds a plan's tasks: colliding ids get a suffix, unknown agents fall back to the first agent
   * (or every task goes to `agentId`). All or nothing; `dryRun` only computes the result.
   */
  importPlan(plan: PlanFile, options: { agentId?: string; dryRun?: boolean } = {}): ImportPlan {
    if (this.running) throw new Error("Plan içe aktarmadan önce çalışmayı durdurun");
    const state = this.state();
    const agents = state.agents.map((agent) => agent.id);
    if (options.agentId && !agents.includes(options.agentId)) throw new Error(`Ajan bulunamadı: ${options.agentId}`);
    const result = planImport(plan, state.snapshot.tasks.map((task) => task.id), agents, agents[0]!, options.agentId);
    if (options.dryRun) return result;
    const created: string[] = [];
    try { for (const draft of result.drafts) { this.createTask(draft); created.push(draft.id); } }
    catch (error) {
      // A half-imported plan leaves dangling dependencies.
      for (const id of created.reverse()) { try { this.deleteTask(id); } catch { /* best effort */ } }
      throw error;
    }
    return result;
  }

  updateTask(draft: TaskDraft): void {
    if (this.running) throw new Error("Görev düzenlemeden önce çalışmayı durdurun");
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("Geçersiz görev");
    this.requireTask(draft.id);
    const task = { id: draft.id, title: draft.title, instruction: draft.instruction, agentId: draft.agentId,
      dependsOn: draft.dependsOn, allowedPaths: draft.allowedPaths, contextKeys: draft.contextKeys, model: draft.model, projectId: this.config!.projectId };
    const tasks = this.state().snapshot.tasks.map((item) => (item.id === task.id ? task : item));
    validate({ ...this.config!, tasks });
    this.engine!.updateTask(task);
  }

  /** Model of a stopped task (failed, blocked, cancelled…), keeping its worktree and history. */
  setTaskModel(taskId: string, model: string | undefined): void {
    if (this.running) throw new Error("Model değiştirmeden önce çalışmanın bitmesini bekleyin");
    this.engine!.setTaskModel(this.requireTask(taskId), model);
    this.publish();
  }

  deleteTask(taskId: string): void {
    if (this.running) throw new Error("Görev silmeden önce çalışmayı durdurun");
    this.engine!.deleteTask(this.requireTask(taskId));
  }

  sendMessage(message: MessageDraft): string {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    return this.engine.sendMessage(this.config.projectId, message);
  }

  resolveContext(id: string, revision: number, choice: import("../core/contracts.js").ContextChoice, value?: string): void {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running) throw new Error("Context kararından önce çalışmanın bitmesini bekleyin");
    this.engine.resolveContext(this.config.projectId, id, revision, choice, value);
  }

  saveAgent(draft: AgentConfig): void {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running || this.healthAbort || this.messageAbort) throw new Error("Ajan ayarlarından önce aktif işlemi bitirin");
    this.requireClosedTerminals();
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("Geçersiz ajan");
    // Pick only supported fields; credentials and renderer-supplied extras never enter the journal.
    const agent = cleanAgent(draft);
    const agents = this.config.agents.filter((item) => item.id !== agent.id).concat(agent);
    const config = { ...this.config, agents, tasks: this.state().snapshot.tasks };
    validate(config);
    validateAgentEdit(this.config.agents, agent, config.tasks);
    const adapter = this.makeAdapter(agent, this.demo);
    this.engine.configureAgents(config.projectId, agents, this.sourceAgents);
    this.engine.replaceAgent(adapter);
    this.config = { ...this.config, agents };
    delete this.health[agent.id];
    this.publish();
  }

  private makeAdapter(agent: AgentConfig, demo: boolean) {
    if (this.options.adapters) return this.options.adapters(agent);
    if (!demo) return configuredAdapter(agent);
    return new MockAgent(agent.id, async (input) => {
      const stop = input.subscribeInbox?.(async (message) => {
        input.onOutput?.({ channel: "stdout", data: { text: `Demo canlı mesaj alındı: ${message.id}` } });
        return true;
      });
      try {
      input.onOutput?.({ channel: "stdout", data: { text: `${input.task.title} başladı` } });
      let permissionNote = "";
      if (input.task.id === "plan" && input.requestPermission) {
        const decision = await input.requestPermission({ provider: "mock", sessionId: "demo-session", nativeRequestId: "demo-command",
          kind: "command", description: "Demo: npm test için izin akışını dene. Gerçek komut çalıştırılmayacak." });
        permissionNote = decision === "allow_once" ? " Demo izni verildi; gerçek komut çalıştırılmadı." : " Demo izni reddedildi; gerçek komut çalıştırılmadı.";
      }
      await delay(1000, undefined, { signal: input.signal });
      return { summary: `${input.task.title} tamamlandı (demo).${permissionNote}`,
        tests: [{ name: "Gerçek proje testleri", status: "not_run", details: "Demo yalnızca orkestrasyon akışını gösterir; proje testleri çalıştırılmadı." }],
        facts: [{ key: `${input.task.id}.result`, value: "Demo doğrulaması başarılı" }],
        messages: [{ to: "*", kind: "handoff", body: `${input.task.title} sonucu hazır.` }] };
      } finally { await stop?.(); }
    });
  }

  setParallelism(value: number): void {
    if (this.running) throw new Error("Paralelliği değiştirmeden önce çalışmayı durdurun");
    this.engine!.setParallelism(this.config!.projectId, value);
  }

  decidePermission(requestId: string, executionId: string, digest: string, decision: PermissionDecision, reason?: string): void {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    this.engine.decidePermission(this.config.projectId, requestId, executionId, digest, decision, reason);
  }

  async checkAgents(): Promise<void> {
    if (this.running || this.healthAbort || this.messageAbort) throw new Error("Bağlantı kontrolünden önce aktif işlemi bitirin");
    this.codexProfiles = listCodexProfiles();
    const state = this.state();
    const abort = new AbortController(); this.healthAbort = abort; this.publish();
    try {
      const probes = new Map<string, Promise<ProviderHealth>>();
      const key = (agent: DesktopState["agents"][number]) => JSON.stringify([agent.provider, agent.transport ?? "exec", agent.model ?? "", agent.codexHome ?? ""]);
      for (const agent of state.agents) if (!probes.has(key(agent))) probes.set(key(agent),
        state.demo ? Promise.resolve({ status: "configured", checkedAt: new Date().toISOString(), detail: "Yerel mock ajan; model veya CLI çağrısı yapılmaz." })
          : agent.provider === "codex" ? probeCodex(state.snapshot.project.workspaceRoot, abort.signal, undefined, undefined, agent.codexHome)
          : agent.provider === "copilot" ? probeCopilot(state.snapshot.project.workspaceRoot, abort.signal)
          : agent.provider === "antigravity" || agent.provider === "claude" ? probeHeadlessProvider(agent.provider, state.snapshot.project.workspaceRoot, abort.signal)
          : agent.transport === "server" ? probeOpenCodeServer(state.snapshot.project.workspaceRoot, agent.model, abort.signal)
          : probeOpenCode(state.snapshot.project.workspaceRoot, abort.signal));
      const results = await Promise.all(state.agents.map(async (agent) => [agent.id, await probes.get(key(agent))!] as const));
      if (this.healthAbort === abort && !abort.signal.aborted) this.health = Object.fromEntries(results);
    } finally { if (this.healthAbort === abort) { this.healthAbort = undefined; this.publish(); } }
  }

  review(taskId: string, refresh = false): DesktopReview {
    this.requireTask(taskId);
    if (refresh) {
      this.requireClosedTerminals();
      if (this.running) throw new Error("İncelemeyi yenilemeden önce çalışmayı durdurun");
      this.engine!.refreshReview(taskId);
    }
    const task = this.state().snapshot.tasks.find((item) => item.id === taskId)!;
    if (task.status === "running" || !task.worktree) throw new Error("İncelenecek durdurulmuş çalışma alanı yok");
    const manager = new WorktreeManager();
    const lease = manager.reopen(this.config!.repoPath, task.worktree);
    const inspection = manager.inspectTask(this.config!.repoPath, lease, task.allowedPaths);
    const merge = task.mergeConflict ? manager.mergeState(this.config!.repoPath, lease) : undefined;
    return { taskId, title: task.title, inspection, expectedDigest: task.review?.digest,
      tests: task.tests, testsStale: !!task.tests?.length && task.testDigest !== inspection.digest,
      merge: merge && { paths: task.mergeConflict!.paths, integrationCommit: merge.integrationCommit, active: !!merge.mergeHead, unresolved: merge.paths },
      canApprove: !this.running && !this.terminals.active && task.status === "pending_review" && !inspection.violations.length
        && !merge?.paths.length && (inspection.changedPaths.length > 0 || !!merge?.mergeHead) && inspection.digest === task.review?.digest };
  }

  prepareMergeResolution(taskId: string, digest: string, integrationCommit: string): DesktopReview {
    this.requireClosedTerminals();
    if (this.running || this.messageAbort || this.healthAbort) throw new Error("Önce aktif işlemi bitirin");
    this.engine!.prepareMergeResolution(this.requireTask(taskId), digest, integrationCommit);
    return this.review(taskId);
  }

  conflictFile(taskId: string, path: string) {
    const { root, task } = this.workspace(taskId);
    if (!task.mergeConflict || !this.review(taskId).merge?.unresolved.includes(path)) throw new Error("Çözülmemiş çakışma dosyası seçin");
    return readConflictFile(root, path);
  }

  resolveConflict(taskId: string, path: string, content: string | null, digest: string | null, keepCurrent = false): DesktopReview {
    this.requireClosedTerminals();
    if (this.running || this.messageAbort || this.healthAbort) throw new Error("Önce aktif işlemi bitirin");
    const { root, task, writable } = this.workspace(taskId);
    if (!writable || !task.mergeConflict || !task.worktree || !this.review(taskId).merge?.unresolved.includes(path)) throw new Error("Çözülmemiş çakışma dosyası seçin");
    writeConflictResolution(root, path, content, digest, task.allowedPaths, keepCurrent);
    new WorktreeManager().stageResolution(this.config!.repoPath, task.worktree, path);
    this.engine!.refreshReview(taskId);
    return this.review(taskId);
  }

  testProvider(input: ProviderMessageInput): Promise<ProviderMessageResult> {
    validateProviderMessage(input);
    if (this.running || this.healthAbort || this.messageAbort) throw new Error("Mesaj testinden önce aktif işlemi bitirin");
    const abort = new AbortController(); this.messageAbort = abort; this.testingProvider = input.provider;
    this.messageRun = Promise.resolve().then(() => sendProviderMessage(input, abort.signal)).finally(() => {
      this.messageAbort = undefined; this.messageRun = undefined; this.testingProvider = undefined; this.publish();
    });
    this.publish();
    return this.messageRun;
  }

  cancelProviderTest() { this.messageAbort?.abort(); }

  approve(taskId: string, digest: string): void {
    this.requireClosedTerminals();
    if (this.running) throw new Error("Onaydan önce aktif çalışmanın bitmesini bekleyin");
    this.requireTask(taskId);
    if (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) throw new Error("Geçersiz inceleme digest'i");
    this.engine!.approveTask(taskId, digest);
    this.refreshIntegration();
    this.publish();
    this.autoContinue();
  }

  /**
   * Manager mode, one pass after a run: the manager reviews every task waiting for review and accepts
   * it or sends it back; failed tasks hit by limits or login go to the escalation agent. When something
   * changed, the next run starts by itself, and its end triggers the next pass. The user is only
   * needed for tasks the manager could not get accepted (they stay in review, with a note).
   */
  /**
   * Asks the manager again: forgets that it left these tasks to the user (one, or all) and starts a run,
   * whose end is a manager pass. Used by "Let the manager review" in the app.
   */
  managerReview(taskId?: string): void {
    if (!this.state().snapshot.project.settings?.managerAgentId) throw new Error("Yönetici modu kapalı");
    if (this.running || this.managing) throw new Error("Önce aktif çalışmanın bitmesini bekleyin");
    if (taskId) this.managerStuck.delete(this.requireTask(taskId)); else this.managerStuck.clear();
    this.start();
  }

  /** True while a manager pass is reviewing or deciding (between runs). */
  get managerBusy(): boolean { return this.managing; }

  /**
   * Manager mode: a task whose result conflicts with accepted work. When the worker has resolved the conflict
   * markers, the files are staged ("ready": review it normally). Otherwise the accepted work is merged into the
   * task's workspace and the task goes back to its worker with the conflicting files ("handed"), at most
   * MAX_CONFLICT_ROUNDS times; then, or when Git refuses, it is left to the user ("stuck").
   */
  private workerConflict(task: TaskRecord, managerId: string): "ready" | "handed" | "stuck" {
    if (!this.engine || !task.mergeConflict || !task.worktree) return "stuck";
    try {
      let review = this.review(task.id);
      if (!review.merge) return "stuck";
      if (review.merge.active) {
        const root = new WorktreeManager().reopen(this.config!.repoPath, task.worktree).path;
        const marked = review.merge.unresolved.filter((path) => {
          try { return /^(<{7}|>{7})(\s|$)/m.test(readFileSync(join(root, path), "utf8")); } catch { return false; }
        });
        if (!marked.length) {
          for (const path of review.merge.unresolved) new WorktreeManager().stageResolution(this.config!.repoPath, task.worktree, path);
          this.engine.refreshReview(task.id);
          return "ready";
        }
      }
      const rounds = this.conflictRounds.get(task.id) ?? 0;
      if (rounds >= MAX_CONFLICT_ROUNDS) return "stuck";
      if (!review.merge.active) {
        this.engine.prepareMergeResolution(task.id, review.inspection.digest, review.merge.integrationCommit);
        review = this.review(task.id);
      }
      const paths = review.merge?.unresolved.length ? review.merge.unresolved : task.mergeConflict.paths;
      const feedback = conflictFeedback(paths);
      this.conflictRounds.set(task.id, rounds + 1);
      this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "changes", agentId: task.agentId, feedback, by: managerId });
      this.engine.requestChanges(task.id, feedback);
      this.managerNote(task.id, `Yönetici: görev kabul edilmiş işle çakışıyor (${paths.join(", ")}); çözmesi için ${task.agentId} ajanına geri gönderildi`);
      return "handed";
    } catch (error) {
      this.managerNote(task.id, `Yönetici çakışmayı ajana devredemedi: ${String(error)}`, true);
      return "stuck";
    }
  }

  async managerPass(): Promise<void> {
    if (this.managing || this.running || !this.engine || !this.config) return;
    const settings = this.state().snapshot.project.settings;
    const managerId = settings?.managerAgentId;
    if (!managerId) return;
    this.managing = true;
    if (this.managerAbort.signal.aborted) this.managerAbort = new AbortController();
    const signal = this.managerAbort.signal;
    let changed = false;
    try {
      const maxRounds = settings.managerMaxRounds ?? DEFAULT_MANAGER_ROUNDS;
      const escalate = settings.managerEscalateAgentId && this.config.agents.some((agent) => agent.id === settings.managerEscalateAgentId)
        ? settings.managerEscalateAgentId : undefined;
      type Verdict = { decision: "approve" | "changes"; feedback: string };
      type Item = { task: TaskRecord; round: number; review: DesktopReview; verdict?: Verdict; byAgentmesh: boolean; ask: boolean };
      const items: Item[] = [];
      // 1. Failures and conflicts need no manager call.
      for (const task of this.state().snapshot.tasks) {
        if (this.running || !this.engine) return;
        if (task.status === "failed" && !this.managerStuck.has(task.id)) {
          // A task that failed before any agent ran (dirty repository, missing worktree…) is not the worker's
          // fault: another agent would fail the same way.
          if (!task.usage) {
            this.managerStuck.add(task.id);
            this.managerNote(task.id, `Yönetici: görev ajan çalışmadan başarısız oldu (${(task.error ?? "").slice(0, 200)}); ortamı düzeltip yeniden deneyin`, true);
            continue;
          }
          // Whatever stopped the worker (limit, login, unusable model, crash), the escalation agent gets one go.
          if (escalate && task.agentId !== escalate) {
            const kind = classifyProviderError(task.error, this.config.agents.find((agent) => agent.id === task.agentId)?.provider)?.kind;
            this.managerNote(task.id, `Yönetici: ${task.agentId} görevi bitiremedi${kind ? ` (${kind})` : ""}; görev ${escalate} ajanına devredildi`);
            this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "escalate", agentId: task.agentId, feedback: task.error?.slice(0, 500), by: managerId });
            this.engine.reassignTask(task.id, escalate);
            changed = true;
          } else {
            this.managerStuck.add(task.id);
            this.managerNote(task.id, `Yönetici: görev başarısız oldu${escalate ? " (yedek ajan da bitiremedi)" : ""}; karar sizde`, true);
          }
          continue;
        }
        if (task.status === "pending_review" && task.mergeConflict && !this.managerStuck.has(task.id)) {
          // The worker resolves its own conflict with accepted work: once its files are free of markers they are
          // staged and the result is reviewed like any other; otherwise it is sent back (twice at most).
          const outcome = this.workerConflict(task, managerId);
          if (outcome === "handed") { changed = true; continue; }
          if (outcome === "stuck") {
            this.managerStuck.add(task.id);
            this.managerNote(task.id, `Yönetici: görev kabul edilmiş işle çakışıyor (${task.mergeConflict.paths.join(", ")}); çözüm incelemenizde bekliyor`, true);
            continue;
          }
        }
        const current = this.state().snapshot.tasks.find((item) => item.id === task.id) ?? task;
        if (current !== task) Object.assign(task, current);
        if (task.status !== "pending_review" || !task.review || this.managerStuck.has(task.id)) continue;
        let review: DesktopReview;
        try { review = this.review(task.id); }
        catch (error) {
          this.managerStuck.add(task.id);
          this.managerNote(task.id, `Yönetici sonucu okuyamadı: ${String(error)}; görev incelemenizde bekliyor`, true);
          continue;
        }
        const testFeedback = failedTestFeedback(task.tests);
        const verdict = testFeedback ? { decision: "changes" as const, feedback: testFeedback }
          : review.inspection.violations.length ? { decision: "changes" as const,
            feedback: `Only change files inside the task scope (${task.allowedPaths.join(", ")}). Revert: ${review.inspection.violations.join(", ")}` }
          : undefined;
        items.push({ task, round: task.feedback?.round ?? 0, review, verdict, byAgentmesh: !!verdict, ask: !verdict });
      }
      // 2. Ask the manager about the rest, several at once (up to the parallel agent count).
      const queue = items.filter((item) => item.ask);
      // The project summary (file list, README, rules) is read once per pass, not once per review.
      const project = queue.length ? this.projectSummary() : "";
      const limit = Math.max(1, this.state().maxParallel);
      const inFlight = new Set<string>();
      const showing = () => { this.managerTask = inFlight.size ? [...inFlight].join(", ") : undefined; this.publish(); };
      const worker = async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          if (this.running || !this.engine || signal.aborted) return;
          inFlight.add(item.task.id); showing();
          try { item.verdict = await this.judgeTask(managerId, item.task, item.review, item.round, maxRounds, signal, project); }
          catch (error) {
            if (signal.aborted) return;
            this.managerNote(item.task.id, `Yönetici incelemesi yapılamadı: ${String(error)}`, true);
            this.managerStuck.add(item.task.id);
            item.ask = false; item.verdict = undefined; item.round = -1;
          } finally { inFlight.delete(item.task.id); showing(); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker));
      // 3. Apply the decisions in task order, so merges into the integration branch stay deterministic.
      for (const { task, round, review, verdict, byAgentmesh } of items) {
        if (signal.aborted) break;
        if (this.running || !this.engine) return;
        if (round < 0) continue;
        const next = nextStep(verdict, task, round, maxRounds, escalate);
        if (next.action === "approve") {
          if (!review.canApprove) {
            // An open terminal only blocks for now: close it and ask the manager again. Anything else needs the user.
            if (this.terminals.active) { this.managerNote(task.id, "Yönetici kabul etti; terminal sekmeleri açık olduğu için birleştirilmedi. Terminalleri kapatıp yöneticiye yeniden inceletin.", true); continue; }
            this.managerStuck.add(task.id); this.managerNote(task.id, "Yönetici kabul etti ama inceleme onaylanabilir durumda değil; karar sizde", true); continue;
          }
          try { this.engine.approveTask(task.id, task.review!.digest); }
          catch (error) {
            const conflict = this.state().snapshot.tasks.find((item) => item.id === task.id)?.mergeConflict;
            // A conflict with work accepted earlier goes back to the worker to resolve; failing that, to the user.
            if (conflict && this.workerConflict(this.state().snapshot.tasks.find((item) => item.id === task.id)!, managerId) === "handed") { changed = true; continue; }
            this.managerStuck.add(task.id);
            this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "stuck", agentId: task.agentId, by: managerId,
              feedback: conflict ? `merge conflict: ${conflict.paths.join(", ")}` : String(error) });
            this.managerNote(task.id, conflict
              ? `Yönetici kabul etti ama kabul edilmiş işle çakışıyor (${conflict.paths.join(", ")}); çözüm incelemenizde bekliyor`
              : `Yönetici kabul etti ama birleştirilemedi: ${String(error)}`, true);
            continue;
          }
          this.conflictRounds.delete(task.id);
          this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "approve", agentId: task.agentId, by: managerId });
          this.refreshIntegration();
          this.managerNote(task.id, `Yönetici kabul etti (${round} düzeltme turu)`);
        } else if (next.action === "changes") {
          this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "changes", agentId: task.agentId, feedback: next.feedback,
            by: byAgentmesh ? "agentmesh" : managerId });
          this.engine.requestChanges(task.id, next.feedback);
          this.managerNote(task.id, `Yönetici düzeltme istedi (tur ${round + 1}/${maxRounds}): ${next.feedback.split("\n")[0]}`);
        } else if (next.action === "escalate") {
          this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "escalate", agentId: task.agentId, feedback: next.feedback, by: managerId });
          this.engine.requestChanges(task.id, next.feedback);
          this.engine.reassignTask(task.id, next.agentId);
          this.managerNote(task.id, `Yönetici: ${maxRounds} turda kabul edilmedi; görev ${next.agentId} ajanına devredildi`);
        } else {
          this.managerStuck.add(task.id);
          this.engine.recordManagerReview(task.id, { at: new Date().toISOString(), decision: "stuck", agentId: task.agentId, feedback: next.reason, by: managerId });
          this.managerNote(task.id, `Yönetici karar veremedi (${next.reason}); görev incelemenizde bekliyor`, true);
          continue;
        }
        changed = true;
      }
      // Tasks blocked only by work that is now queued again can run once their dependencies finish.
      for (const task of signal.aborted ? [] : this.state().snapshot.tasks) {
        if (task.status !== "blocked" || !this.engine) continue;
        const tasks = this.state().snapshot.tasks;
        if (!blockingRoots(task, tasks).length) { this.engine.retryTask(task.id); changed = true; }
      }
    } catch (error) {
      this.managerNote(undefined, `Yönetici durdu: ${String(error)}`, true);
    } finally {
      this.managing = false;
      this.publish();
    }
    if (signal.aborted) { this.managerNote(undefined, "Yönetici durduruldu"); return; }
    const snapshot = this.state().snapshot;
    const runnable = snapshot.tasks.some((task) => task.status === "pending"
      && task.dependsOn.every((id) => snapshot.tasks.find((other) => other.id === id)?.status === "completed"));
    if (changed && runnable && !this.running) {
      try { this.start(); } catch (error) { this.managerNote(undefined, `Yönetici sonraki turu başlatamadı: ${String(error)}`, true); }
      return;
    }
    if (snapshot.tasks.length && snapshot.tasks.every((task) => task.status === "completed")) {
      if (await this.managerFinal(managerId, settings.managerEscalateAgentId)) return;
      this.managerNote(undefined, "Yönetici: tüm görevler kabul edildi. Sonuç entegrasyon dalında; projeye uygulamak size kalmış.");
      if (settings.fullMode && !this.demo && this.integrationPending > 0) {
        try { this.applyIntegration(); } catch (error) { this.managerNote(undefined, `Projeye uygulanamadı: ${String(error)}`, true); }
      }
    }
  }

  /**
   * One manager review: asks (again once when the call fails or the answer has no verdict), records the
   * cost and keeps the reasoning on the task. Undefined when there is still no verdict.
   */
  private async judgeTask(managerId: string, task: TaskRecord, review: DesktopReview, round: number, maxRounds: number, signal?: AbortSignal, project?: string) {
    const prompt = managerPrompt({ task, changedPaths: review.inspection.changedPaths, diff: review.inspection.trackedDiff,
      newFiles: review.inspection.untrackedPreviews, tests: task.tests, round, maxRounds, previousFeedback: task.feedback?.text,
      project: project ?? this.projectSummary() });
    let answer = "";
    let verdict: ReturnType<typeof parseVerdict>;
    for (let attempt = 0; attempt < 2 && !verdict; attempt++) {
      const started = Date.now();
      try {
        if (signal?.aborted) throw new Error("Yönetici durduruldu");
        const reply = await this.askManager(managerId, attempt ? `${prompt}\n\n${MANAGER_RETRY_NOTE}` : prompt, task, signal);
        this.engine!.recordManagerUsage(task.id, Date.now() - started, reply.usage);
        answer = reply.text;
        verdict = parseVerdict(answer);
      } catch (error) {
        if (attempt) throw error;
        this.managerNote(task.id, `Yönetici yanıt vermedi, yeniden soruluyor: ${String(error).slice(0, 200)}`);
      }
    }
    // Keep the manager's reasoning on the task, where the cross-review card shows it.
    const last = decisionObjects(answer)[0];
    const reasoning = (last ? answer.slice(0, last.index).replace(/```(?:json)?\s*$/, "") : answer).trim();
    if (reasoning || verdict) {
      this.engine!.recordCrossReview(task.id, { reviewerAgentId: managerId, digest: review.inspection.digest, at: new Date().toISOString(),
        summary: safeLog(`${verdict ? `**${verdict.decision === "approve" ? "Kabul" : "Düzeltme istendi"}** · ` : ""}${reasoning || verdict!.feedback || "—"}`).slice(0, 8000) });
    }
    return verdict;
  }

  /**
   * Final check once everything is accepted: the manager looks at the whole integration diff against the
   * goal. Missing work becomes up to three follow-up tasks (at most MAX_FINAL_ROUNDS times); otherwise
   * its report is kept in the activity. True when follow-ups were started.
   */
  private async managerFinal(managerId: string, escalateId?: string): Promise<boolean> {
    if (this.finalRounds >= MAX_FINAL_ROUNDS || this.demo || !this.config || !this.engine) return false;
    const tasks = this.state().snapshot.tasks;
    let stat = "", diff = "";
    try { ({ stat, diff } = new WorktreeManager().integrationDiff(this.config.repoPath)); } catch { return false; }
    if (!stat) return false;
    this.managing = true;
    this.managerTask = "final"; this.publish();
    let verdict;
    try {
      const started = Date.now();
      const { text, usage } = await this.askManager(managerId, finalPrompt({ goal: this.managerGoal, tasks, stat, diff, round: this.finalRounds }), { id: "final", title: "Final" }, this.managerAbort.signal);
      if (this.managerAbort.signal.aborted) return false;
      const last = tasks.at(-1)!;
      this.engine.recordManagerUsage(last.id, Date.now() - started, usage);
      verdict = parseFinal(text);
    } catch (error) {
      this.managerNote(undefined, `Yönetici final kontrolü yapılamadı: ${String(error)}`, true);
      return false;
    } finally { this.managing = false; this.managerTask = undefined; this.publish(); }
    this.finalRounds++;
    if (!verdict) { this.managerNote(undefined, "Yönetici final raporu okunamadı", true); return false; }
    if (verdict.decision === "done") {
      if (verdict.report) this.engine.recordManagerReport(this.config.projectId, { at: new Date().toISOString(), agentId: managerId, text: verdict.report });
      this.managerNote(undefined, `Yönetici final raporu: iş tamam. ${verdict.report.split("\n").find((line) => line.trim())?.replace(/^#+\s*/, "") ?? ""}`, false, verdict.report);
      return false;
    }
    // Follow-ups go to whoever did the work so far (the escalation agent when it had to take over).
    const worker = escalateId && tasks.some((task) => task.agentId === escalateId) ? escalateId
      : tasks.find((task) => task.agentId !== managerId)?.agentId ?? tasks[0]!.agentId;
    const taken = new Set(tasks.map((task) => task.id));
    const added: string[] = [];
    for (const item of verdict.tasks) {
      let id = item.id, n = 2;
      while (taken.has(id)) id = `${item.id}-${n++}`;
      taken.add(id);
      this.addingFollowUps = true;
      try { this.createTask({ id, title: item.title, instruction: item.instruction, agentId: worker, dependsOn: [], allowedPaths: item.allowedPaths }); added.push(id); }
      catch (error) { this.managerNote(undefined, `Ek görev eklenemedi (${item.title}): ${String(error)}`, true); }
      finally { this.addingFollowUps = false; }
    }
    if (!added.length) return false;
    this.managerNote(undefined, `Yönetici final kontrolü: eksikler var, ${added.length} ek görev açıldı (${added.join(", ")})`, false, verdict.report);
    try { this.start(); } catch (error) { this.managerNote(undefined, `Ek görevler başlatılamadı: ${String(error)}`, true); return false; }
    return true;
  }

  /** File list, README and the project's rules for agents, for the manager's prompts. */
  private projectSummary(): string {
    return [projectOverview(this.config!.repoPath), projectConventions(this.config!.repoPath)].filter(Boolean).join("\n\n");
  }

  private managerNote(taskId: string | undefined, text: string, error = false, detail?: string) {
    const textEn = englishManagerNote(text);
    this.events.push({ at: new Date().toISOString(), ...(taskId ? { taskId } : {}), kind: error ? "error" : "event", tool: "MGR", text: safeLog(text),
      ...(textEn ? { textEn: safeLog(textEn) } : {}),
      ...(detail ? { detail: safeLog(detail).slice(0, 12000) } : {}) });
    this.events = this.events.slice(-200);
    this.publish();
  }

  /** The manager's raw answer: the injected judge, a stub in the demo, otherwise the agent read-only. */
  private async askManager(managerId: string, prompt: string, task: { id: string; title: string }, signal?: AbortSignal): Promise<{ text: string; usage?: AgentUsage }> {
    if (this.managerJudge) return { text: await this.managerJudge(prompt, task) };
    if (this.options.conversation) {
      const agent = this.config!.agents.find((item) => item.id === managerId);
      if (!agent) throw new Error(`Yönetici ajan bu projede yok: ${managerId}`);
      return { text: await this.options.conversation(agent, prompt) };
    }
    if (this.demo) return { text: '{"decision": "approve", "feedback": ""}' };
    const agent = this.config!.agents.find((item) => item.id === managerId);
    if (!agent) throw new Error(`Yönetici ajan bu projede yok: ${managerId}`);
    const adapter = conversationAdapter(agent);
    if (!adapter) throw new Error("Yönetici Claude, Codex, Copilot ya da Antigravity ajanı olmalı");
    const result = await adapter.execute({
      workspaceRoot: this.config!.repoPath, context: {}, inbox: [],
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5 * 60 * 1000)]) : AbortSignal.timeout(5 * 60 * 1000),
      task: { id: `${task.id}-manager-review`, projectId: this.config!.projectId, agentId: agent.id, title: "Yönetici incelemesi",
        instruction: prompt, dependsOn: [], allowedPaths: [] },
    });
    return { text: result.summary ?? "", ...(result.usage ? { usage: result.usage } : {}) };
  }

  async runCrossReview(taskId: string, reviewerAgentId?: string): Promise<CrossReviewRecord> {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running || this.planAbort || this.crossReviewingTask) throw new Error("Önce aktif işlemin bitmesini bekleyin");
    const task = this.state().snapshot.tasks.find((item) => item.id === this.requireTask(taskId))!;
    const settings = this.state().snapshot.project.settings;
    const chosenId = reviewerAgentId ?? settings?.autoReviewAgentId
      ?? this.config.agents.find((a) => a.id !== task.agentId)?.id
      ?? this.config.agents[0]?.id;
    const reviewer = this.config.agents.find((a) => a.id === chosenId);
    if (!reviewer) throw new Error(`Bu projede böyle bir inceleme ajanı yok: ${chosenId}`);

    this.crossReviewingTask = taskId;
    this.publish();
    try {
      if (this.demo) {
        const digest = task.review?.digest ?? createHash("sha256").update(`${task.id}:${task.summary ?? ""}`).digest("hex");
        const review: CrossReviewRecord = {
          reviewerAgentId: reviewer.id,
          digest,
          at: new Date().toISOString(),
          summary: `@${reviewer.id} çapraz inceleme (demo): "${task.title}" çıktısı ve \`${task.allowedPaths.join(", ")}\` kapsamı doğrulandı.\n- Kritik risk veya regresyon tespit edilmedi.`,
        };
        this.engine.recordCrossReview(taskId, review);
        this.publish();
        return review;
      }
      if (!task.worktree) throw new Error("İncelenecek çalışma alanı yok");
      const manager = new WorktreeManager();
      const lease = manager.reopen(this.config.repoPath, task.worktree);
      const inspection = manager.inspectTask(this.config.repoPath, lease, task.allowedPaths);
      if (!inspection.changedPaths.length) throw new Error("İncelenecek dosya değişikliği yok");

      const adapter = conversationAdapter(reviewer);
      if (!adapter) throw new Error("Çapraz inceleme Claude, Codex, Copilot ve Antigravity ajanlarıyla yapılabilir.");

      const prompt = [
        "Yalnızca okuma amaçlı kod incelemesi yap. Hiçbir dosyayı düzenleme.",
        `Görev: ${task.title} (${task.id}, ajan: ${task.agentId})`,
        `Talimat:\n${task.instruction.slice(0, 4000)}`,
        `Değişen dosyalar:\n${inspection.changedPaths.join("\n")}`,
        inspection.trackedDiff ? `Diff:\n${inspection.trackedDiff.slice(0, 24000)}` : "",
        inspection.untrackedPreviews.map((u) => `Yeni dosya ${u.path}:\n${u.preview.slice(0, 4000)}`).join("\n\n"),
        "Kısa Türkçe maddeler halinde olası bug, kenar durum, güvenlik veya regresyon risklerini ve genel kararı (Sorunsuz / Uyarı / Kritik) yaz.",
      ].filter(Boolean).join("\n\n");

      const result = await adapter.execute({
        workspaceRoot: this.config.repoPath,
        context: {},
        inbox: [],
        signal: AbortSignal.timeout(2 * 60 * 1000),
        task: { id: `${task.id}-cross-review`, projectId: this.config.projectId, agentId: reviewer.id, title: "Çapraz inceleme", instruction: prompt, dependsOn: [], allowedPaths: [] },
      });
      const review: CrossReviewRecord = {
        reviewerAgentId: reviewer.id,
        summary: safeLog(result.summary || "İnceleme notu üretilmedi.").slice(0, 8000),
        digest: inspection.digest,
        at: new Date().toISOString(),
      };
      this.engine.recordCrossReview(taskId, review);
      this.publish();
      return review;
    } finally {
      this.crossReviewingTask = undefined;
      this.publish();
    }
  }

  /** Approved commits waiting on the integration branch; kept as a cached count for the UI. */
  private refreshIntegration() {
    if (this.demo || !this.config) { this.integrationPending = 0; return; }
    try { this.integrationPending = new WorktreeManager().pendingIntegration(this.config.repoPath); }
    catch { this.integrationPending = 0; }
  }

  /** Commits the user's working tree so the next agent run starts from it. */
  commitChanges(): { files: number; skipped: string[] } {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.demo) throw new Error("Demo projesinde commit edilecek değişiklik yok");
    if (this.running) throw new Error("Önce çalışan görevlerin bitmesini bekleyin");
    try { return commitWorkingChanges(this.config.repoPath); }
    finally { this.uncommitted = hasUncommittedChanges(this.config.repoPath); this.publish(); }
  }

  /** Merges approved work into the user's checked-out branch, so it appears in the selected folder. */
  applyIntegration(): { branch: string; commits: number; fastForward: boolean; cleaned: number } {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.demo) throw new Error("Demo projesinde uygulanacak gerçek değişiklik yok");
    if (this.running) throw new Error("Önce çalışan görevlerin bitmesini bekleyin");
    this.requireClosedTerminals();
    try {
      const applied = new WorktreeManager().applyIntegration(this.config.repoPath);
      // Work that is now in the user's branch no longer needs its worktree.
      return { ...applied, cleaned: this.engine.releaseFinishedWorktrees(this.config.projectId).length };
    } finally {
      this.uncommitted = hasUncommittedChanges(this.config.repoPath);
      this.refreshIntegration();
      this.publish();
    }
  }

  integrationHistory() {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.demo) return [];
    return new WorktreeManager().integrationHistory(this.config.repoPath);
  }

  revertIntegrationCommit(commit: string): { revertCommit: string } {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.demo) throw new Error("Demo projesinde geri alınacak gerçek değişiklik yok");
    if (this.running) throw new Error("Önce çalışan görevlerin bitmesini bekleyin");
    this.requireClosedTerminals();
    const result = new WorktreeManager().revertIntegrationCommit(this.config.repoPath, commit);
    this.events.push({ at: new Date().toISOString(), text: `Entegrasyon commit'i geri alındı: ${commit.slice(0, 7)} → ${result.revertCommit.slice(0, 7)}` });
    this.events = this.events.slice(-200);
    this.refreshIntegration();
    this.publish();
    return result;
  }

  storageStats(): StorageStats {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    const tasks = this.engine.snapshot(this.config.projectId, false).tasks;
    const byWorktree = new Map<string, { id: string; status: string }>();
    for (const task of tasks) {
      if (task.worktree?.path) byWorktree.set(resolve(task.worktree.path).toLowerCase(), { id: task.id, status: task.status });
    }
    const worktrees: StorageWorktreeInfo[] = [];
    let worktreesBytes = 0;
    const wtRoot = worktreesRoot(this.config.repoPath);
    if (existsSync(wtRoot)) {
      for (const entry of readdirSync(wtRoot, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
        const full = join(wtRoot, entry.name);
        const bytes = dirSize(full);
        worktreesBytes += bytes;
        const matched = byWorktree.get(resolve(full).toLowerCase());
        worktrees.push({
          name: entry.name,
          path: full,
          bytes,
          ...(matched ? { taskId: matched.id, status: matched.status } : {}),
          removable: entry.name !== "integration" && matched?.status === "completed",
        });
      }
      worktrees.sort((a, b) => b.bytes - a.bytes);
    }
    let journalBytes = 0;
    let archivesBytes = 0;
    let archiveCount = 0;
    if (this.journalPath) {
      for (const suffix of ["", "-wal", "-shm"]) journalBytes += fileSize(this.journalPath + suffix);
      const archivesDir = join(dirname(this.journalPath), "archives");
      if (existsSync(archivesDir)) {
        for (const entry of readdirSync(archivesDir, { withFileTypes: true })) {
          if (entry.isSymbolicLink() || !entry.isFile()) continue;
          archivesBytes += fileSize(join(archivesDir, entry.name));
          if (entry.name.endsWith(".sqlite")) archiveCount++;
        }
      }
    }
    const activeEvents = this.journal?.activeStorageStats(false, false).activeEvents ?? 0;
    return {
      worktreesBytes,
      journalBytes,
      archivesBytes,
      totalBytes: worktreesBytes + journalBytes + archivesBytes,
      activeEvents,
      archiveCount,
      worktrees,
    };
  }

  cleanStorage(options: { releaseWorktrees?: boolean; compactJournal?: boolean }): { released: number; compacted: boolean; stats: StorageStats } {
    if (!this.config || !this.engine) throw new Error("Önce proje açın");
    if (this.running) throw new Error("Bakım yapmadan önce çalışan görevlerin bitmesini bekleyin");
    this.requireClosedTerminals();
    let released = 0;
    let compacted = false;
    if (options.releaseWorktrees) {
      released = this.engine.releaseFinishedWorktrees(this.config.projectId).length;
    }
    if (options.compactJournal && this.journal && this.journalPath) {
      const stats = this.journal.activeStorageStats(false, false);
      if (stats.activeEvents > 0) {
        this.engine.checkpoint();
        const destination = join(dirname(this.journalPath), "archives", `journal-${Date.now()}-${randomUUID()}.sqlite`);
        this.journal.compact(destination, true);
        compacted = true;
      }
    }
    if (released || compacted) {
      const parts: string[] = [];
      if (released) parts.push(`${released} bitmiş worktree kaldırıldı`);
      if (compacted) parts.push("journal doğrulanan arşive sıkıştırıldı");
      this.events.push({ at: new Date().toISOString(), text: `Depolama bakımı: ${parts.join(", ")}.` });
      this.events = this.events.slice(-200);
      this.publish();
    }
    return { released, compacted, stats: this.storageStats() };
  }

  private workspace(taskId: string) {
    this.requireTask(taskId);
    const task = this.state().snapshot.tasks.find((item) => item.id === taskId)!;
    const root = task.worktree ? new WorktreeManager().reopen(this.config!.repoPath, task.worktree).path : this.config!.repoPath;
    const writable = !!task.worktree && !this.running && !["running", "completed"].includes(task.status);
    return { root, task, writable };
  }

  files(taskId: string, path = "") {
    const { root, writable } = this.workspace(taskId);
    return { root, writable, entries: listWorkspace(root, path) };
  }

  listAllFiles(taskId: string) {
    const { root } = this.workspace(taskId);
    return listAllWorkspaceFiles(root);
  }

  searchFiles(taskId: string, query: string, options?: { regex?: boolean; caseSensitive?: boolean }) {
    const { root } = this.workspace(taskId);
    return searchWorkspace(root, query, options);
  }

  createEntry(taskId: string, path: string, directory: boolean) {
    const { root, writable, task } = this.workspace(taskId);
    if (!writable) throw new Error("Yalnızca durdurulmuş görev worktree'si düzenlenebilir");
    return createWorkspaceEntry(root, path, directory, task.allowedPaths);
  }

  readFile(taskId: string, path: string) {
    const { root, writable, task } = this.workspace(taskId);
    const file = readWorkspaceFile(root, path);
    return { ...file, writable: writable && task.allowedPaths.some((pattern) => {
      // Save rechecks the same policy before touching disk.
      return matchesGlob(path.replace(/\\/g, "/"), pattern.replace(/\\/g, "/"));
    }) };
  }

  saveFile(taskId: string, path: string, content: string, digest: string) {
    const { root, writable, task } = this.workspace(taskId);
    if (!writable) throw new Error("Yalnızca durdurulmuş görev worktree'si düzenlenebilir");
    return saveWorkspaceFile(root, path, content, digest, task.allowedPaths);
  }

  private requireTask(taskId: string): string {
    if (typeof taskId !== "string" || !this.state().snapshot.tasks.some((task) => task.id === taskId)) {
      throw new Error("Geçersiz görev");
    }
    return taskId;
  }

  private publish() {
    for (const listener of this.listeners) {
      try { listener(this.state()); } catch { /* UI cannot interrupt execution. */ }
    }
  }

  private maintainJournal() {
    if (!this.journal || !this.engine || !this.config?.journalMaintenance || !this.journalPath || this.running) return;
    try {
      const result = maintainJournal(this.journal, this.engine, this.journalPath, this.config.journalMaintenance);
      if (result.status === "compacted") this.events.push({ at: new Date().toISOString(),
        text: result.maintenanceError ? `Journal arşivlendi; fiziksel küçültme tamamlanamadı: ${safeLog(result.maintenanceError)}` : `Journal bakımı: ${result.activeEvents} aktif olay doğrulanan arşive taşındı.` });
      if (result.status !== "disabled" && result.retention) {
        if (result.retention.removed) this.events.push({ at: new Date().toISOString(), text: `Arşiv bakımı: ${result.retention.removed} eski yönetilen kopya kaldırıldı; olay geçmişi korundu.` });
        for (const error of result.retention.errors) this.events.push({ at: new Date().toISOString(), text: `Arşiv kopyası temizlenemedi: ${safeLog(error)}` });
      }
    } catch (error) {
      this.events.push({ at: new Date().toISOString(), text: `Journal bakımı tamamlanamadı: ${safeLog(String(error))}` });
    }
    this.events = this.events.slice(-200);
  }

  async close() {
    this.messageAbort?.abort(); await this.messageRun?.catch(() => {});
    await this.terminals.closeAll();
    for (const root of this.providerTerminalRoots.values()) rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    this.providerTerminalRoots.clear();
    this.healthAbort?.abort(); this.healthAbort = undefined; this.abort?.abort(); this.managerAbort.abort(); await this.running;
    this.maintainJournal();
    this.journal?.close(); this.journal = undefined; this.journalPath = undefined;
  }
}

function fileSize(path: string): number {
  try {
    const stat = lstatSync(path);
    return !stat.isSymbolicLink() && stat.isFile() ? stat.size : 0;
  } catch { return 0; }
}

function sanitizeActivity(at: string, taskId: string | undefined, entry: StructuredActivity) {
  return {
    at,
    ...(taskId ? { taskId } : {}),
    text: safeLog(entry.text),
    ...(entry.textEn ? { textEn: safeLog(entry.textEn) } : {}),
    ...(entry.kind ? { kind: entry.kind } : {}),
    ...(entry.tool ? { tool: entry.tool } : {}),
    ...(entry.target ? { target: safeLog(entry.target) } : {}),
    ...(entry.detail ? { detail: safeLog(entry.detail) } : {}),
  };
}

function dirSize(path: string): number {
  let total = 0;
  try {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = join(path, entry.name);
      if (entry.isDirectory()) total += dirSize(full);
      else if (entry.isFile()) total += fileSize(full);
    }
  } catch { /* Directory inaccessible or removed mid-scan. */ }
  return total;
}

/** A read-only, conversation-only adapter for reviews (cross review, manager); undefined for providers without one. */
function conversationAdapter(agent: AgentConfig) {
  return agent.provider === "codex"
    ? new CodexAppServerAdapter(agent.id, { model: agent.model, codexHome: agent.codexHome, conversationOnly: true })
    : agent.provider === "copilot"
      ? new CopilotSdkAdapter(agent.id, { model: agent.model, conversationOnly: true, readOnlyTools: true })
      : agent.provider === "claude" || agent.provider === "antigravity"
        ? new HeadlessCliAdapter(agent.id, agent.provider, { model: agent.model, conversationOnly: true, readOnlyTools: true })
        : undefined;
}
