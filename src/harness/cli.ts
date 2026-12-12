/**
 * agentmesh — command-line harness for the AgentMesh orchestrator.
 *
 * Runs the same DesktopService the desktop app uses, headless: the same project data,
 * journal, worktrees and review rules. A folder opened here shows up in the app and back.
 */
import { createInterface } from "node:readline/promises";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DesktopService } from "../desktop/service.js";
import type { DesktopState, TaskDraft } from "../desktop/contracts.js";
import type { TaskRecord } from "../core/contracts.js";
import type { PermissionRequest } from "../core/permissions.js";
import { listCodexProfiles } from "../adapters/codex-profiles.js";
import { safeLog } from "../core/safe-log.js";
import { classifyProviderError } from "../core/provider-errors.js";
import { JournalLockedError, SqliteJournal } from "../core/sqlite-journal.js";
import { Orchestrator } from "../core/orchestrator.js";
import { folderConfig, repositoryKey, resolveRepository } from "../desktop/folder-project.js";
import { describeEvent, eventTaskId } from "../desktop/event-text.js";
import { completionScript, SHELLS } from "./completion.js";
import { changeSettings, SettingError, settingRows } from "./settings.js";
import { parsePlan, PlanError } from "../desktop/plan-file.js";
import { cliSource, devElectron, findLauncher } from "./launcher.js";
import { costText, tokenText, usageReport, type UsageRow } from "./usage.js";
import { budgetLevel } from "../core/budget.js";
import { blockingRoots, waitingOn } from "../core/task-deps.js";
import { c, colorDiff, duration, setColor, statusBadge, table, TASK_GROUPS, time, truncate, STATUSES } from "./format.js";
import { currentLang, detectLang, LANGS, normalizeLang, setLang, T, type Lang } from "./messages.js";

/** The checkout/package root: the nearest folder above this module with AgentMesh's package.json (works from src/ and from the dist/cli.mjs bundle). */
export function packageRoot(from = dirname(fileURLToPath(import.meta.url))): string | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    try { if ((JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { name?: string }).name === "agentmesh-ide") return dir; }
    catch { /* keep walking */ }
    if (dirname(dir) === dir) return undefined;
  }
}

export const VERSION = (() => {
  const root = packageRoot();
  try { return root ? (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version : "0.0.0"; }
  catch { return "0.0.0"; }
})();

/** Same folder the desktop app keeps its projects in, so both see one state. */
export function defaultDataRoot(): string {
  if (process.env.AGENTMESH_DATA) return resolve(process.env.AGENTMESH_DATA);
  const base = process.platform === "win32" ? process.env.APPDATA ?? join(homedir(), "AppData", "Roaming")
    : process.platform === "darwin" ? join(homedir(), "Library", "Application Support")
      : process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  return join(base, "agentmesh-ide", "projects");
}

export class UsageError extends Error {}

interface Options {
  positional: string[];
  flags: Map<string, string | true>;
}

const VALUE_FLAGS = new Set(["-C", "--dir", "--data", "--agent", "-a", "--after", "--paths", "--id", "-m", "--message", "--model",
  "-n", "--parallel", "--task", "--reviewer", "--timeout", "--lang", "--title", "--file", "--output", "--status", "--interval",
  "--manager", "--workers", "--escalate", "--rounds"]);
const ALIASES: Record<string, string> = { "-o": "--output", "-C": "--dir", "-a": "--agent", "-m": "--message", "-n": "--limit", "-y": "--yes", "-h": "--help", "-v": "--version", "-f": "--follow" };

export function parseArgs(argv: readonly string[]): Options {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index]!;
    if (raw === "--") { positional.push(...argv.slice(index + 1)); break; }
    if (!raw.startsWith("-") || raw === "-") { positional.push(raw); continue; }
    const [name, inline] = raw.startsWith("--") && raw.includes("=") ? [raw.slice(0, raw.indexOf("=")), raw.slice(raw.indexOf("=") + 1)] : [raw, undefined];
    const key = ALIASES[name] ?? name;
    if (inline !== undefined) { flags.set(key, inline); continue; }
    if (VALUE_FLAGS.has(name) || VALUE_FLAGS.has(key) || key === "--limit") {
      const value = argv[index + 1];
      if (value === undefined || (value.startsWith("-") && value !== "-")) throw new UsageError(T.needsValue(name));
      flags.set(key, value); index += 1;
    } else flags.set(key, true);
  }
  return { positional, flags };
}

const str = (options: Options, name: string) => { const value = options.flags.get(name); return typeof value === "string" ? value : undefined; };
const has = (options: Options, name: string) => options.flags.has(name);
const list = (value?: string) => value ? value.split(",").map((item) => item.trim()).filter(Boolean) : [];

/** Instruction text from -m or --file (a Markdown/text file, relative to the project folder). */
function instructionFrom(ctx: Context): string | undefined {
  const file = str(ctx.options, "--file");
  if (file !== undefined && str(ctx.options, "--message") !== undefined) throw new UsageError(T.messageOrFile);
  if (file === undefined) return str(ctx.options, "--message");
  const path = resolve(ctx.dir, file);
  if (!existsSync(path)) throw new UsageError(T.fileNotFound(path));
  const text = readFileSync(path, "utf8").replace(/^\uFEFF/, "").trim();
  if (!text) throw new UsageError(T.fileEmpty(path));
  return text;
}

interface Context {
  options: Options;
  json: boolean;
  out: (text?: string) => void;
  err: (text: string) => void;
  dataRoot: string;
  dir: string;
  service?: DesktopService;
  /** Whole standard input (for `import -`); injectable for tests. */
  stdin: () => string;
}

const help = () => T.help(c, VERSION);

export interface CliIO { out: (text?: string) => void; err: (text: string) => void; stdin?: () => string }

export async function runCli(argv: readonly string[], io: CliIO = { out: (text = "") => console.log(text), err: (text: string) => console.error(text) }): Promise<number> {
  const langIndex = argv.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  const langArg = langIndex < 0 ? undefined : argv[langIndex]!.includes("=") ? argv[langIndex]!.slice(7) : argv[langIndex + 1];
  const lang = langArg === undefined ? detectLang() : (LANGS as readonly string[]).includes(langArg.toLowerCase()) ? langArg.toLowerCase() as Lang : undefined;
  setLang(lang ?? normalizeLang(langArg) ?? "en");
  let options: Options;
  try {
    options = parseArgs(argv);
    if (langIndex >= 0 && !lang) throw new UsageError(T.badLang);
  } catch (error) {
    const message = (error as Error).message;
    io.err(argv.includes("--json") ? jsonError(message, 2) : c.red(`${T.error} ${message}`));
    return 2;
  }
  if (has(options, "--no-color")) setColor(false);
  const json = has(options, "--json");
  if (json) setColor(false);
  const [command, ...rest] = options.positional;
  if (has(options, "--version")) { io.out(json ? JSON.stringify({ version: VERSION }) : VERSION); return 0; }
  if (!command || command === "help" || (has(options, "--help") && !command)) { io.out(help()); return 0; }
  const ctx: Context = { options: { ...options, positional: rest }, json, out: io.out, err: io.err,
    dataRoot: str(options, "--data") ? resolve(str(options, "--data")!) : defaultDataRoot(),
    dir: resolve(str(options, "--dir") ?? process.cwd()), stdin: io.stdin ?? (() => readFileSync(0, "utf8")) };
  const handler = COMMANDS[command];
  try {
    if (!handler) throw new UsageError(T.unknownCommand(command));
    if (has(options, "--help")) { io.out(help()); return 0; }
    return await handler(ctx) ?? 0;
  } catch (error) {
    const message = safeLog(error instanceof JournalLockedError ? T.projectLocked(error.pid, error.owner)
      : error instanceof Error ? error.message : String(error));
    const code = error instanceof UsageError ? 2 : 1;
    io.err(json ? jsonError(message, code) : `${c.red(T.error)} ${message}`);
    return code;
  } finally {
    await ctx.service?.close();
  }
}

/** Activity line in the CLI language: domain events carry an English twin. */
function localText(event: { text: string; textEn?: string }): string {
  return currentLang() === "en" && event.textEn ? event.textEn : event.text;
}

/** The folder's project journal, for read-only commands (watch, report, completion). */
function readOnlyProject(ctx: Context) {
  let root: string;
  try { root = resolveRepository(ctx.dir); } catch (error) { throw new UsageError((error as Error).message); }
  const path = join(ctx.dataRoot, "repos", repositoryKey(root), "events.sqlite");
  if (!existsSync(path)) throw new UsageError(T.watchNoProject(root));
  return { root, path, projectId: folderConfig(root).projectId };
}

/** One read-only look at the journal: replay without recovery, then close so the writer is never held up. */
function watchFrame(path: string, projectId: string) {
  const journal = SqliteJournal.openReadOnly(path);
  try {
    const engine = new Orchestrator(journal, undefined, { replayOnly: true });
    const snapshot = engine.snapshot(projectId, false);
    const recent = journal.recent(projectId, 8);
    return { tasks: snapshot.tasks, settings: snapshot.project.settings, report: snapshot.project.managerReport, recent, lastEventId: recent.at(-1)?.id ?? "" };
  } finally { journal.close(); }
}

/** With `--json`, failures go to stderr as one object (stdout stays parseable): code 2 = usage, 1 = failure. */
function jsonError(message: string, code: 1 | 2): string {
  return JSON.stringify({ error: message, code });
}

type Handler = (ctx: Context) => Promise<number | void> | number | void;

/** Opens the project for the working folder; only `init` may turn a plain folder into a repository. */
function open(ctx: Context, allowCreate = false): DesktopState {
  if (!existsSync(ctx.dir)) throw new UsageError(T.folderNotFound(ctx.dir));
  if (!allowCreate) {
    let ok = false;
    try { execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" }); ok = true; } catch { ok = false; }
    if (!ok) throw new UsageError(T.notRepo(ctx.dir));
  }
  ctx.service = new DesktopService(ctx.dataRoot);
  return ctx.service.openFolder(ctx.dir);
}

const emit = (ctx: Context, value: unknown) => ctx.out(JSON.stringify(value, null, 2));

function taskSummary(task: TaskRecord) {
  return { id: task.id, title: task.title, status: task.status, agentId: task.agentId, dependsOn: task.dependsOn,
    allowedPaths: task.allowedPaths, summary: task.summary, error: task.error, branch: task.worktree?.branch,
    integratedCommit: task.integratedCommit, usage: task.usage, feedback: task.feedback, handoff: task.handoff,
    ...(task.managerHistory?.length ? { managerHistory: task.managerHistory } : {}) };
}

function nextHint(state: DesktopState): string | undefined {
  const tasks = state.snapshot.tasks;
  const review = tasks.find((task) => task.status === "pending_review");
  if (review) return T.hintReview(review.id);
  const roots = [...new Map(tasks.filter((task) => task.status === "blocked")
    .flatMap((task) => blockingRoots(task, tasks)).map((root) => [root.id, root])).values()];
  const rootIds = roots.map((root) => root.id).join(", ");
  // A root that is not plain "failed" (cancelled, needs review) is not requeued by --failed: name it.
  const stubborn = roots.find((root) => root.status !== "failed");
  if (stubborn) return T.hintRootRetry(rootIds, stubborn.id);
  const retryable = tasks.filter((task) => task.status === "failed" || task.status === "blocked").length;
  if (retryable > 1) return `${roots.length ? `${T.hintRoot(rootIds)}  ` : ""}${T.hintFailedMany(retryable)}`;
  const failed = tasks.find((task) => task.status === "failed" || task.status === "needs_review");
  if (failed) return T.hintFailed(failed.id);
  if (tasks.some((task) => task.status === "pending")) return T.hintRun;
  if (state.integrationPending > 0) return T.hintApply(state.integrationPending);
  if (!tasks.length) return T.hintAdd;
  return undefined;
}

/** 20-cell bar: green under 80 %, yellow from 80 %, red at the limit. */
function budgetBar(pct: number, width = 20) {
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)));
  const level = budgetLevel(pct / 100);
  const paint = level === "over" ? c.red : level === "near" ? c.yellow : c.green;
  return paint("\u2588".repeat(filled)) + c.dim("\u2591".repeat(width - filled));
}

/** One row per budget limit, or none when the project has no limit. */
function budgetLines(report: ReturnType<typeof usageReport>): string[][] {
  const { budget, total } = report;
  const rows: string[][] = [];
  if (budget.maxCostUsd !== undefined) rows.push([c.dim(T.cost), budgetBar(budget.costPercent!), `${budget.costPercent}%`, c.dim(`$${total.costUsd.toFixed(2)} / $${budget.maxCostUsd.toFixed(2)}`)]);
  if (budget.maxTokens !== undefined) rows.push([c.dim(T.tokens), budgetBar(budget.tokenPercent!), `${budget.tokenPercent}%`, c.dim(`${tokenText(total.inputTokens + total.outputTokens)} / ${tokenText(budget.maxTokens)}`)]);
  return rows;
}

/** Dependency column: the declared ones, and for a blocked task the root cause after `⊘`. */
function depNote(task: TaskRecord, all: readonly TaskRecord[]) {
  const deps = task.dependsOn.length ? c.dim(`← ${task.dependsOn.join(", ")}`) : "";
  const roots = task.status === "blocked" ? blockingRoots(task, all).map((root) => root.id) : [];
  return roots.length ? `${deps}  ${c.red(`⊘ ${roots.join(", ")}`)}` : deps;
}

/** `all` is the whole project, so a filtered list still finds what blocks a task. */
function printTasks(ctx: Context, tasks: TaskRecord[], all: readonly TaskRecord[] = tasks) {
  if (!tasks.length) { ctx.out(c.dim(`  ${T.noTasks}`)); return; }
  for (const group of TASK_GROUPS) {
    const items = tasks.filter((task) => group.statuses.includes(task.status));
    if (!items.length) continue;
    ctx.out(`  ${c.bold(T.groups[group.key])} ${c.dim(String(items.length))}`);
    ctx.out(table(items.map((task) => [statusBadge(task.status).split(" ")[0]!, c.bold(task.id), truncate(task.title, 56), c.dim(task.agentId),
      depNote(task, all)]), "    "));
  }
}

const COMMANDS: Record<string, Handler> = {
  init(ctx) {
    if (ctx.options.positional[0]) ctx.dir = resolve(ctx.dir, ctx.options.positional[0]);
    const state = open(ctx, true);
    if (ctx.json) return emit(ctx, { projectId: state.snapshot.project.id, root: state.snapshot.project.workspaceRoot,
      integrationBranch: state.integrationBranch, agents: state.agents.map((agent) => agent.id), notice: state.openNotice });
    ctx.out(`${c.green("✓")} ${T.projectReady} ${c.bold(state.snapshot.project.id)}`);
    ctx.out(table([[c.dim(T.folder), state.snapshot.project.workspaceRoot], [c.dim(T.integration), state.integrationBranch ?? "—"],
      [c.dim(T.agents), state.agents.map((agent) => agent.id).join(", ")], [c.dim(T.data), ctx.dataRoot]]));
    if (state.openNotice) ctx.out(`\n  ${c.yellow("!")} ${state.openNotice}`);
    ctx.out(`\n  ${c.dim(nextHint(state) ?? "")}`);
  },

  status(ctx) {
    const state = open(ctx);
    const tasks = state.snapshot.tasks;
    if (ctx.json) return emit(ctx, { projectId: state.snapshot.project.id, root: state.snapshot.project.workspaceRoot,
      integrationBranch: state.integrationBranch, integrationPending: state.integrationPending, uncommittedChanges: state.uncommittedChanges,
      maxParallel: state.maxParallel, fullMode: !!state.snapshot.project.settings?.fullMode, agents: state.agents.map((agent) => ({ id: agent.id, provider: agent.provider, model: agent.model })),
      counts: Object.fromEntries(STATUSES.map((status) => [status, tasks.filter((task) => task.status === status).length])),
      tasks: tasks.map(taskSummary), budget: usageReport(tasks, state.snapshot.project.settings).budget,
      blocked: tasks.filter((task) => task.status === "blocked").map((task) => ({ id: task.id, roots: blockingRoots(task, tasks).map((root) => root.id) })),
      ...(state.snapshot.project.settings?.managerAgentId ? { manager: { agentId: state.snapshot.project.settings.managerAgentId,
        maxRounds: state.snapshot.project.settings.managerMaxRounds ?? 3, escalateAgentId: state.snapshot.project.settings.managerEscalateAgentId,
        report: state.managerReport ? { at: state.managerReport.at } : null } } : {}),
      next: nextHint(state) });
    ctx.out(`${c.accent("◆")} ${c.bold(state.snapshot.project.id)}  ${c.dim(state.snapshot.project.workspaceRoot)}`);
    const integration = state.integrationBranch ? `${state.integrationBranch}${state.integrationPending ? c.yellow(`  ${T.waitingCommits(state.integrationPending)}`) : c.dim(`  ${T.upToDate}`)}` : "—";
    ctx.out(table([
      [c.dim(T.integration), integration],
      [c.dim(T.agents), state.agents.map((agent) => `${agent.id}${agent.model ? c.dim(`/${agent.model}`) : ""}`).join(", ")],
      [c.dim(T.parallel), String(state.maxParallel) + (state.snapshot.project.settings?.fullMode ? c.yellow("  · Full Mode") : "")],
      ...(state.snapshot.project.settings?.managerAgentId ? [[c.dim(T.managerLabel), T.watchManager(state.snapshot.project.settings.managerAgentId,
        state.snapshot.project.settings.managerMaxRounds ?? 3, state.snapshot.project.settings.managerEscalateAgentId)]] : []),
    ]));
    const budget = budgetLines(usageReport(tasks, state.snapshot.project.settings));
    if (budget.length) ctx.out(table(budget.map(([label, ...rest]) => [`${c.dim(`${T.budget} ·`)} ${label}`, ...rest])));
    if (state.uncommittedChanges) ctx.out(`\n  ${c.yellow("!")} ${T.uncommitted} ${c.dim("agentmesh commit")}`);
    ctx.out("");
    printTasks(ctx, tasks);
    const hint = nextHint(state);
    if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
    if (state.managerReport) ctx.out(`  ${c.dim("→")} ${T.reportHint(time(state.managerReport.at))}`);
  },

  tasks(ctx) { ctx.options.positional = ["list"]; return COMMANDS.task!(ctx); },

  async task(ctx) {
    const [sub = "list", ...args] = ctx.options.positional;
    const state = open(ctx);
    const service = ctx.service!;
    const find = (id?: string) => {
      if (!id) throw new UsageError(T.idRequired);
      const task = service.state().snapshot.tasks.find((item) => item.id === id);
      if (!task) throw new UsageError(T.taskNotFound(id));
      return task;
    };
    switch (sub) {
      case "list": case "ls": {
        const wanted = list(str(ctx.options, "--status"));
        const unknown = wanted.filter((status) => !(STATUSES as string[]).includes(status));
        if (unknown.length) throw new UsageError(T.badStatus(unknown.join(", "), STATUSES.join(", ")));
        const tasks = wanted.length ? state.snapshot.tasks.filter((item) => wanted.includes(item.status)) : state.snapshot.tasks;
        if (ctx.json) return emit(ctx, tasks.map(taskSummary));
        printTasks(ctx, tasks, state.snapshot.tasks);
        return;
      }
      case "add": case "new": {
        const title = args.join(" ").trim();
        if (!title) throw new UsageError(T.titleRequired);
        const agentId = str(ctx.options, "--agent") ?? state.agents[0]?.id;
        if (!agentId || !state.agents.some((agent) => agent.id === agentId)) throw new UsageError(T.agentNotFound(String(agentId), state.agents.map((agent) => agent.id).join(", ")));
        const taken = new Set(state.snapshot.tasks.map((task) => task.id));
        let id = str(ctx.options, "--id") ?? slug(title);
        if (!str(ctx.options, "--id")) for (let n = 2; taken.has(id); n += 1) id = `${slug(title)}-${n}`;
        const dependsOn = list(str(ctx.options, "--after"));
        for (const dep of dependsOn) find(dep);
        const draft: TaskDraft = { id, title, instruction: instructionFrom(ctx) ?? title, agentId, dependsOn,
          allowedPaths: list(str(ctx.options, "--paths")).length ? list(str(ctx.options, "--paths")) : state.defaultAllowedPaths,
          ...(str(ctx.options, "--model") ? { model: str(ctx.options, "--model") } : {}) };
        service.createTask(draft);
        if (ctx.json) return emit(ctx, taskSummary(find(id)));
        ctx.out(`${c.green("✓")} ${T.taskAdded} ${c.bold(id)} ${c.dim(`· ${agentId}${dependsOn.length ? ` · ← ${dependsOn.join(", ")}` : ""}`)}`);
        ctx.out(`  ${c.dim(T.hintRun)}`);
        return;
      }
      case "show": case "view": {
        const task = find(args[0]);
        const provider = state.agents.find((agent) => agent.id === task.agentId)?.provider;
        const advice = task.status === "failed" || task.status === "needs_review" || task.status === "blocked" ? classifyProviderError(task.error, provider) : undefined;
        const deps = task.dependsOn.map((id) => ({ id, status: state.snapshot.tasks.find((other) => other.id === id)?.status }));
        const waiting = waitingOn(task, state.snapshot.tasks);
        // Cancelled or interrupted without a classified provider error: say how to get it going again.
        const stopped = !advice && (task.status === "cancelled" || task.status === "needs_review") ? T.stoppedHint(task.status, task.id) : undefined;
        if (ctx.json) return emit(ctx, { ...taskSummary(task), instruction: task.instruction, tests: task.tests, crossReview: task.crossReview,
          dependsOnStatus: Object.fromEntries(deps.map((dep) => [dep.id, dep.status ?? "missing"])),
          ...(task.status === "blocked" ? { blockedBy: blockingRoots(task, state.snapshot.tasks).map((root) => root.id) } : {}),
          ...(advice ? { errorKind: advice.kind, errorHint: T.errorHint(advice, provider) } : {}), ...(stopped ? { hint: stopped } : {}) });
        ctx.out(`${statusBadge(task.status)}  ${c.bold(task.title)}`);
        ctx.out(table([
          [c.dim(T.id), task.id], [c.dim(T.agent), task.agentId + (task.model ? c.dim(` / ${task.model}`) : "") + (task.handoff ? c.dim(`  ${T.handoff(task.handoff.from)}`) : "")],
          [c.dim(T.deps), deps.map((dep) => `${dep.id} ${dep.status ? statusBadge(dep.status) : c.red(T.missingDep)}`).join(", ") || "—"], [c.dim(T.scope), task.allowedPaths.join(", ")],
          [c.dim(T.branch), task.worktree?.branch ?? "—"],
          ...(task.usage ? [[c.dim(T.usage), `${T.usageLine(task.usage.runs, duration(task.usage.durationMs))}${task.usage.costUsd ? ` · $${task.usage.costUsd.toFixed(4)}` : ""}`]] : []),
        ]));
        const roots = task.status === "blocked" ? blockingRoots(task, state.snapshot.tasks) : [];
        if (roots.length) ctx.out(`\n  ${c.red("⊘")} ${T.blockedBy(roots.map((root) => `${root.id} (${T.status[root.status]})`).join(", "))}\n  ${c.dim("→")} ${roots.every((root) => root.status === "failed") ? "agentmesh task retry --failed" : `agentmesh task retry ${roots[0]!.id}`}`);
        if (task.status === "pending" && waiting.length) ctx.out(`\n  ${c.yellow("◷")} ${T.waitingOn(waiting.join(", "))}`);
        ctx.out(`\n  ${c.bold(T.instruction)}\n${indent(task.instruction)}`);
        if (task.feedback) ctx.out(`\n  ${c.bold(T.feedback)} ${c.dim(T.round(task.feedback.round, !!task.feedback.addressed))}\n${indent(task.feedback.text)}`);
        if (task.error) ctx.out(`\n  ${c.red(c.bold(T.error.replace(":", "")))}\n${indent(task.error)}`);
        if (advice) ctx.out(`\n  ${c.yellow(c.bold(T.whatToDo))}\n${indent(T.errorHint(advice, provider))}`);
        if (task.summary) ctx.out(`\n  ${c.bold(T.report)}\n${indent(task.summary)}`);
        if (task.crossReview) ctx.out(`\n  ${c.bold(T.crossReview)} ${c.dim(task.crossReview.reviewerAgentId)}\n${indent(task.crossReview.summary)}`);
        if (task.managerHistory?.length) {
          ctx.out(`\n  ${c.bold(T.managerHistory)}`);
          for (const entry of task.managerHistory) {
            ctx.out(`  ${c.dim(time(entry.at))}  ${T.managerDecision[entry.decision]}  ${c.dim(`@${entry.agentId} · ${entry.by === "agentmesh" ? "AgentMesh" : `@${entry.by}`}`)}${entry.feedback ? `\n${indent(truncate(entry.feedback.replace(/\s+/g, " "), 200), "      ")}` : ""}`);
          }
        }
        if (stopped) ctx.out(`\n  ${c.yellow(c.bold(T.whatToDo))}\n${indent(stopped)}`);
        const hint = task.status === "pending_review" ? `agentmesh review ${task.id} --diff` : task.status === "failed" ? `agentmesh task retry ${task.id}` : undefined;
        if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
        return;
      }
      case "edit": case "update": {
        const task = find(args[0]);
        const agentId = str(ctx.options, "--agent");
        if (agentId && !state.agents.some((agent) => agent.id === agentId)) throw new UsageError(T.agentNotFound(agentId, state.agents.map((agent) => agent.id).join(", ")));
        const after = str(ctx.options, "--after");
        const dependsOn = after === undefined ? task.dependsOn : list(after);
        for (const dep of dependsOn) { find(dep); if (dep === task.id) throw new UsageError(T.selfDependency); }
        const paths = str(ctx.options, "--paths");
        const model = str(ctx.options, "--model");
        const instruction = instructionFrom(ctx);
        const draft: TaskDraft = { id: task.id, title: str(ctx.options, "--title")?.trim() || task.title, instruction: instruction ?? task.instruction,
          agentId: agentId ?? task.agentId, dependsOn, allowedPaths: paths === undefined ? task.allowedPaths : list(paths),
          ...(task.contextKeys ? { contextKeys: task.contextKeys } : {}),
          ...(model === undefined ? task.model ? { model: task.model } : {} : model ? { model } : {}) };
        const changed = (["title", "instruction", "agentId", "dependsOn", "allowedPaths", "model"] as const)
          .filter((key) => JSON.stringify(draft[key]) !== JSON.stringify(task[key]));
        if (!changed.length) throw new UsageError(T.nothingToEdit);
        // A task that already ran (e.g. failed on an unusable model) can still get another model and agent.
        const started = task.status !== "pending" || !!task.worktree || !!task.usage;
        if (started && changed.every((key) => key === "model" || key === "agentId")) {
          if (changed.includes("model")) service.setTaskModel(task.id, draft.model);
          if (changed.includes("agentId")) service.reassignTask(task.id, draft.agentId);
          if (ctx.json) return emit(ctx, { ...taskSummary(find(task.id)), changed });
          ctx.out(`${c.green("✓")} ${T.taskUpdated(c.bold(task.id))} ${c.dim(changed.join(", "))}`);
          return;
        }
        if (!draft.allowedPaths.length) throw new UsageError(T.emptyScope);
        service.updateTask(draft);
        if (ctx.json) return emit(ctx, { ...taskSummary(find(task.id)), changed });
        ctx.out(`${c.green("✓")} ${T.taskUpdated(c.bold(task.id))} ${c.dim(changed.join(", "))}`);
        return;
      }
      case "retry": {
        if (has(ctx.options, "--failed")) {
          if (args[0]) throw new UsageError(T.retryFailedNoId);
          const ids = service.retryFailed();
          if (ctx.json) return emit(ctx, ids.map((id) => taskSummary(find(id))));
          ctx.out(ids.length ? `${c.green("✓")} ${T.requeuedMany(ids.length)} ${c.dim(ids.join(", "))}\n  ${c.dim("agentmesh run")}` : c.dim(T.noFailedTasks));
          return;
        }
        const task = find(args[0]);
        service.retry(task.id);
        if (ctx.json) return emit(ctx, taskSummary(find(task.id)));
        ctx.out(`${c.green("✓")} ${T.requeued(c.bold(task.id))} ${c.dim("agentmesh run")}`);
        return;
      }
      case "assign": {
        const task = find(args[0]);
        if (!args[1]) throw new UsageError(T.agentRequired);
        service.reassignTask(task.id, args[1]);
        if (ctx.json) return emit(ctx, taskSummary(find(task.id)));
        ctx.out(`${c.green("✓")} ${c.bold(task.id)} → ${args[1]}`);
        return;
      }
      case "rm": case "remove": case "delete": {
        const task = find(args[0]);
        service.deleteTask(task.id);
        if (ctx.json) return emit(ctx, { deleted: task.id });
        ctx.out(`${c.green("✓")} ${T.deleted(c.bold(task.id))}`);
        return;
      }
      case "cancel": case "stop": {
        const task = find(args[0]);
        service.cancel(task.id);
        if (ctx.json) return emit(ctx, taskSummary(find(task.id)));
        ctx.out(`${c.green("✓")} ${T.cancelled(c.bold(task.id))}`);
        return;
      }
      default: throw new UsageError(T.unknownTaskSub(sub));
    }
  },

  async plan(ctx) {
    const goal = ctx.options.positional.join(" ").trim();
    if (!goal) throw new UsageError(T.goalRequired);
    const state = open(ctx);
    // In manager mode the manager plans by default (as in the app's plan dialog): it also judges the results.
    const manager = state.snapshot.project.settings?.managerAgentId;
    const agentId = str(ctx.options, "--agent") ?? (manager && state.agents.some((agent) => agent.id === manager) ? manager : state.agents[0]!.id);
    if (!ctx.json) ctx.err(c.dim(T.planning(agentId)));
    const drafts = await ctx.service!.planTasks(goal, agentId);
    const create = has(ctx.options, "--yes");
    if (create) for (const draft of drafts) ctx.service!.createTask(draft);
    if (ctx.json) return emit(ctx, { created: create, tasks: drafts });
    ctx.out(`${c.bold(T.plan)} ${c.dim(T.nTasks(drafts.length))}`);
    for (const draft of drafts) {
      ctx.out(`  ${c.accent("•")} ${c.bold(draft.id)}  ${draft.title} ${c.dim(`· ${draft.agentId}${draft.dependsOn.length ? ` · ← ${draft.dependsOn.join(", ")}` : ""}`)}`);
      ctx.out(c.dim(indent(truncate(draft.instruction.replace(/\s+/g, " "), 160), "      ")));
    }
    ctx.out(create ? `\n${c.green("✓")} ${T.tasksAdded} ${c.dim("agentmesh run")}` : `\n  ${c.dim(T.addWithYes)}`);
  },

  /**
   * Autonomous run: the manager plans the goal, workers build, the manager reviews and sends work back
   * until it is right. The user gives the goal and, at most, applies the result.
   */
  async goal(ctx) {
    const goal = ctx.options.positional.join(" ").trim();
    if (!goal) throw new UsageError(T.goalRequired);
    const state = open(ctx);
    const settings = state.snapshot.project.settings;
    const agents = state.agents.map((agent) => agent.id);
    const manager = str(ctx.options, "--manager") ?? settings?.managerAgentId;
    if (!manager) throw new UsageError(T.goalNeedsManager(agents.join(", ")));
    const rounds = str(ctx.options, "--rounds");
    const maxRounds = rounds === undefined ? undefined : Number(rounds);
    if (maxRounds !== undefined && (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 10)) throw new UsageError(T.roundsRange);
    const workers = list(str(ctx.options, "--workers"));
    const escalate = str(ctx.options, "--escalate");
    for (const id of [manager, ...workers, ...(escalate ? [escalate] : [])]) {
      if (!agents.includes(id)) throw new UsageError(T.agentNotFound(id, agents.join(", ")));
    }
    const dryRun = has(ctx.options, "--dry-run");
    if (!ctx.json) ctx.err(c.dim(T.planning(manager)));
    const drafts = await ctx.service!.planGoal(goal, { managerAgentId: manager, workers, escalateAgentId: escalate, maxRounds, dryRun,
      ...(str(ctx.options, "--model") ? { model: str(ctx.options, "--model") } : {}) });
    if (ctx.json && dryRun) return emit(ctx, { created: false, manager, tasks: drafts });
    if (ctx.json) ctx.out(JSON.stringify({ type: "plan", manager, workers, escalate, tasks: drafts }));
    if (!ctx.json) {
      ctx.out(`${c.bold(T.plan)} ${c.dim(T.nTasks(drafts.length))}  ${c.dim(T.goalManager(manager))}`);
      for (const draft of drafts) ctx.out(`  ${c.accent("•")} ${c.bold(draft.id)}  ${truncate(draft.title, 60)} ${c.dim(`· ${draft.agentId}${draft.dependsOn.length ? ` · ← ${draft.dependsOn.join(", ")}` : ""}`)}`);
    }
    if (dryRun) { ctx.out(`\n  ${c.dim(T.goalDryRun)}`); return; }
    // Hand over to run: it waits for the manager's passes and prints the result. Reopen so it owns the project.
    await ctx.service!.close();
    ctx.service = undefined;
    ctx.options.flags.set("--yes", true);
    return COMMANDS.run!(ctx);
  },

  async run(ctx) {
    const state = open(ctx);
    const service = ctx.service!;
    const parallel = str(ctx.options, "--parallel");
    if (parallel) {
      const value = Number(parallel);
      if (!Number.isInteger(value) || value < 1 || value > 8) throw new UsageError(T.parallelRange);
      service.setParallelism(value);
    }
    if (has(ctx.options, "--full") && !state.snapshot.project.settings?.fullMode) {
      service.updateSettings({ ...state.snapshot.project.settings, fullMode: true });
    }
    const runnable = state.snapshot.tasks.filter((task) => task.status === "pending");
    // In manager mode, results left unreviewed (e.g. an interrupted run) are work too: an empty run ends in a manager pass.
    const managerWork = !!state.snapshot.project.settings?.managerAgentId
      && state.snapshot.tasks.some((task) => task.status === "pending_review" || task.status === "failed");
    if (!runnable.length && !managerWork) {
      if (ctx.json) return emit(ctx, { started: false, reason: "no_pending_tasks", tasks: state.snapshot.tasks.map(taskSummary) });
      ctx.out(c.dim(T.nothingToRun));
      const hint = nextHint(state);
      if (hint) ctx.out(`  ${c.dim("→")} ${hint}`);
      return;
    }
    const allowAll = has(ctx.options, "--yes");
    const allowFiles = has(ctx.options, "--allow-files");
    const interactive = !allowAll && !ctx.json && !!process.stdin.isTTY;
    const started = Date.now();
    const before = new Map(state.snapshot.tasks.map((task) => [task.id, task.status]));
    if (!ctx.json && !runnable.length) ctx.out(`${c.accent("▶")} ${T.managerResumes}\n`);
    else if (!ctx.json) ctx.out(`${c.accent("▶")} ${c.bold(T.nTasks(runnable.length))} ${T.starting} ${c.dim(`· ${T.parallelN(service.state().maxParallel)}${allowAll ? T.allAllowed : allowFiles ? T.filesOnly : interactive ? T.willAsk : T.denied}`)}\n`);

    const asked = new Set<string>();
    const queue: PermissionRequest[] = [];
    let prompting = false;
    const rl = interactive ? createInterface({ input: process.stdin, output: process.stderr }) : undefined;
    const decide = (request: PermissionRequest, allow: boolean, reason?: string) => {
      try { service.decidePermission(request.id, request.executionId, request.digest, allow ? "allow_once" : "deny", reason); }
      catch (error) { ctx.err(c.dim(`${T.permissionFailed} ${(error as Error).message}`)); }
    };
    const pump = async () => {
      if (prompting || !rl) return;
      prompting = true;
      while (queue.length) {
        const request = queue.shift()!;
        if (!service.state().permissions.some((item) => item.id === request.id)) continue;
        const answer = (await rl.question(`\n${c.yellow("?")} ${c.bold(request.taskId)} ${T.wants(request.kind === "command" ? "command" : "file")}\n  ${request.description}\n  ${T.allow} ${c.dim(T.yesNo)} `)).trim().toLowerCase();
        decide(request, answer === "e" || answer === "evet" || answer === "y" || answer === "yes");
      }
      prompting = false;
    };
    let lastKey: string | undefined;
    const printEvents = (current: DesktopState) => {
      const keys = current.events.map((event) => `${event.at}|${event.taskId ?? ""}|${event.text}`);
      const from = lastKey ? keys.lastIndexOf(lastKey) + 1 : 0;
      for (const event of current.events.slice(from)) {
        if (ctx.json) { ctx.out(JSON.stringify({ type: "activity", ...event })); continue; }
        const tag = event.kind === "error" ? c.red(event.tool ?? "ERR") : event.kind === "command" ? c.yellow(event.tool ?? "CMD")
          : event.kind === "file" ? c.cyan(event.tool ?? "FILE") : event.tool ? c.magenta(event.tool) : "";
        ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 18).padEnd(18)) : " ".repeat(18)}  ${tag ? `${tag} ` : ""}${truncate(localText(event).replace(/\s+/g, " "), 140)}`);
        // The manager's final report is the result the user reads: print it whole.
        if (event.tool === "MGR" && event.detail) ctx.out(c.dim(indent(event.detail, "      ")));
      }
      if (keys.length) lastKey = keys[keys.length - 1];
    };
    lastKey = state.events.length ? `${state.events.at(-1)!.at}|${state.events.at(-1)!.taskId ?? ""}|${state.events.at(-1)!.text}` : undefined;
    const unsubscribe = service.subscribe((current) => {
      printEvents(current);
      for (const request of current.permissions) {
        if (asked.has(request.id)) continue;
        asked.add(request.id);
        if (ctx.json) ctx.out(JSON.stringify({ type: "permission", ...request }));
        if (allowAll) decide(request, true);
        else if (allowFiles) decide(request, request.kind === "file", request.kind === "file" ? undefined : T.filesOnlyReason);
        else if (interactive) { queue.push(request); void pump(); }
        else decide(request, false, T.nonInteractiveReason);
      }
    });
    let interrupts = 0;
    const onSigint = () => {
      interrupts += 1;
      if (interrupts === 1) { ctx.err(`\n${c.yellow("■")} ${T.stopping} ${c.dim(T.forceExit)}`); service.cancel(); }
      else process.exit(130);
    };
    process.on("SIGINT", onSigint);
    try {
      service.start();
      // In manager mode a run ends, the manager reviews, and the next run starts by itself: wait for all of it.
      while (service.state().busy || service.managerBusy) await new Promise((done) => setTimeout(done, 250));
    } finally {
      process.off("SIGINT", onSigint);
      unsubscribe();
      rl?.close();
    }
    const after = service.state();
    const touched = after.snapshot.tasks.filter((task) => before.get(task.id) !== task.status || runnable.some((item) => item.id === task.id));
    // One JSON object per line (activity, permission, plan, result), so scripts can read the stream as it comes.
    if (ctx.json) ctx.out(JSON.stringify({ type: "result", durationMs: Date.now() - started, cancelled: interrupts > 0, tasks: touched.map(taskSummary), integrationPending: after.integrationPending, next: nextHint(after) }));
    else {
      ctx.out(`\n${c.bold(T.result)} ${c.dim(duration(Date.now() - started))}`);
      ctx.out(table(touched.map((task) => [statusBadge(task.status), c.bold(task.id), truncate(task.error ?? task.title, 70)])));
      const hint = nextHint(after);
      if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
    }
    if (interrupts) return 130;
    return touched.some((task) => ["failed", "blocked", "needs_review"].includes(task.status)) ? 1 : 0;
  },

  /** Read-only live board: re-reads the journal next to a running writer, never takes the lock or appends. */
  async watch(ctx) {
    const seconds = Number(str(ctx.options, "--interval") ?? 2);
    if (!Number.isFinite(seconds) || seconds < 0.5 || seconds > 60) throw new UsageError(T.watchBadInterval);
    const { root, path, projectId } = readOnlyProject(ctx);
    const once = has(ctx.options, "--once");
    const clear = !ctx.json && !once && process.stdout.isTTY;
    let last = "";
    let stop = false;
    let wake: (() => void) | undefined;
    const onSigint = () => { stop = true; wake?.(); };
    process.on("SIGINT", onSigint);
    let failing = "";
    try {
      while (!stop) {
        let frame: ReturnType<typeof watchFrame>;
        try { frame = watchFrame(path, projectId); failing = ""; }
        catch (error) {
          // The writer may hold the database (compaction, VACUUM) for a moment: keep the last frame and retry.
          if (once) throw error;
          const message = safeLog(error instanceof Error ? error.message : String(error));
          if (message !== failing) {
            failing = message;
            ctx.out(ctx.json ? JSON.stringify({ type: "error", at: new Date().toISOString(), error: message }) : `  ${c.yellow("!")} ${c.dim(T.watchRetry(message))}`);
          }
          await new Promise<void>((done) => { wake = done; setTimeout(done, seconds * 1000); });
          continue;
        }
        const key = JSON.stringify([frame.lastEventId, frame.tasks.map((task) => [task.id, task.status])]);
        if (key !== last) {
          last = key;
          if (ctx.json) ctx.out(JSON.stringify({ type: "state", at: new Date().toISOString(), projectId, root,
            tasks: frame.tasks.map(taskSummary), budget: usageReport(frame.tasks, frame.settings).budget,
            recent: frame.recent.map((event) => ({ at: event.at, taskId: eventTaskId(event.payload), text: describeEvent(event.payload, currentLang()) })) }));
          else {
            if (clear) ctx.out("\x1b[2J\x1b[H");
            const running = frame.tasks.filter((task) => task.status === "running").length;
            ctx.out(`${c.bold("agentmesh watch")}  ${c.dim(root)}  ${running ? c.yellow(T.watchRunning(running)) : c.dim(T.watchIdle)}  ${c.dim(T.watchUpdated(time(new Date().toISOString())))}`);
            const lead = frame.settings?.managerAgentId;
            if (lead) ctx.out(c.dim(`  ${T.watchManager(lead, frame.settings?.managerMaxRounds ?? 3, frame.settings?.managerEscalateAgentId)}`));
            ctx.out("");
            printTasks(ctx, frame.tasks);
            const budget = budgetLines(usageReport(frame.tasks, frame.settings));
            if (budget.length) ctx.out(`\n${table(budget.map(([label, ...rest]) => [`${c.dim(`${T.budget} ·`)} ${label}`, ...rest]))}`);
            if (frame.recent.length) {
              ctx.out(`\n  ${c.bold(T.watchRecent)}`);
              for (const event of frame.recent) {
                const taskId = eventTaskId(event.payload) ?? "";
                ctx.out(`  ${c.dim(time(event.at))}  ${c.bold(truncate(taskId, 18).padEnd(18))}  ${truncate(describeEvent(event.payload, currentLang()).replace(/\s+/g, " "), 90)}`);
              }
            }
            if (!once) ctx.out(`\n  ${c.dim(T.watchExit)}`);
          }
        }
        if (once) break;
        await new Promise<void>((done) => { wake = done; setTimeout(done, seconds * 1000); });
      }
    } finally {
      process.off("SIGINT", onSigint);
    }
  },

  /** The manager's last final report; read-only, so it works while the app or a run has the project open. */
  report(ctx) {
    const { path, projectId } = readOnlyProject(ctx);
    const report = watchFrame(path, projectId).report;
    if (ctx.json) return emit(ctx, { report: report ?? null });
    if (!report) { ctx.out(c.dim(T.noReport)); return; }
    ctx.out(`${c.bold(T.reportTitle)}  ${c.dim(`@${report.agentId} · ${time(report.at)}`)}\n`);
    ctx.out(report.text);
  },

  log(ctx) {
    const state = open(ctx);
    const limit = Number(str(ctx.options, "--limit") ?? 40);
    const taskId = str(ctx.options, "--task") ?? ctx.options.positional[0];
    const events = state.events.filter((event) => !taskId || event.taskId === taskId).slice(-Math.max(1, limit));
    if (ctx.json) return emit(ctx, events);
    if (!events.length) { ctx.out(c.dim(T.noActivity)); return; }
    for (const event of events) {
      ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 18).padEnd(18)) : " ".repeat(18)}  ${event.kind === "error" ? c.red(localText(event)) : localText(event).replace(/\s+/g, " ")}`);
    }
  },

  export(ctx) {
    open(ctx);
    const plan = ctx.service!.exportPlan();
    const text = `${JSON.stringify(plan, null, 2)}\n`;
    const output = str(ctx.options, "--output");
    if (!output) { ctx.out(text.trimEnd()); return; }
    const path = resolve(ctx.dir, output);
    if (existsSync(path) && !has(ctx.options, "--force")) throw new UsageError(T.exportExists(path));
    writeFileSync(path, text);
    if (ctx.json) return emit(ctx, { path, tasks: plan.tasks.length });
    ctx.out(`${c.green("✓")} ${T.exported(plan.tasks.length, path)}`);
  },

  import(ctx) {
    const file = ctx.options.positional[0];
    if (!file) throw new UsageError(T.importUsage);
    const path = file === "-" ? "stdin" : resolve(ctx.dir, file);
    if (file !== "-" && !existsSync(path)) throw new UsageError(T.fileNotFound(path));
    const text = file === "-" ? ctx.stdin() : readFileSync(path, "utf8");
    const state = open(ctx);
    const agents = state.agents.map((agent) => agent.id);
    const forced = str(ctx.options, "--agent");
    if (forced && !agents.includes(forced)) throw new UsageError(T.agentNotFound(forced, agents.join(", ")));
    const dryRun = has(ctx.options, "--dry-run");
    let plan;
    try {
      plan = ctx.service!.importPlan(parsePlan(JSON.parse(text.replace(/^\uFEFF/, ""))), { agentId: forced, dryRun });
    } catch (error) {
      if (error instanceof PlanError || error instanceof SyntaxError) throw new UsageError(T.badPlan(path, error.message));
      throw error;
    }
    if (ctx.json) return emit(ctx, { imported: !dryRun, tasks: plan.drafts.map((draft) => draft.id), renamed: plan.renamed, reassigned: plan.reassigned });
    ctx.out(`${dryRun ? c.dim("○") : c.green("✓")} ${dryRun ? T.wouldImport(plan.drafts.length) : T.imported(plan.drafts.length)}`);
    for (const draft of plan.drafts) ctx.out(`  ${c.accent("•")} ${c.bold(draft.id)}  ${truncate(draft.title, 56)} ${c.dim(`· ${draft.agentId}${draft.dependsOn.length ? ` · ← ${draft.dependsOn.join(", ")}` : ""}`)}`);
    for (const [from, to] of Object.entries(plan.renamed)) ctx.out(`  ${c.yellow("!")} ${T.renamedId(from, to)}`);
    for (const [from, to] of Object.entries(plan.reassigned)) ctx.out(`  ${c.yellow("!")} ${T.reassignedAgent(from, to)}`);
    if (!dryRun) ctx.out(`  ${c.dim(T.hintRun)}`);
  },

  settings(ctx) {
    const [sub = "get", ...args] = ctx.options.positional;
    const state = open(ctx);
    const current = state.snapshot.project.settings;
    const show = (settings = current) => {
      if (ctx.json) return emit(ctx, { ...(settings ?? {}), permissionRules: settings?.permissionRules ?? [] });
      ctx.out(table(settingRows(settings).map(([key, value]) => [c.dim(key), value === undefined ? c.dim("—") : String(value)])));
      if (settings?.permissionRules?.length) ctx.out(c.dim(`  ${T.permissionRules(settings.permissionRules.length)}`));
    };
    if (sub === "get" || sub === "show" || sub === "list") {
      if (!args[0]) return show();
      const row = settingRows(current).find(([key]) => key === args[0]);
      if (!row) throw new UsageError(T.unknownSetting(args[0]));
      ctx.out(ctx.json ? JSON.stringify({ [row[0]]: row[1] ?? null }) : String(row[1] ?? ""));
      return;
    }
    if (sub !== "set" && sub !== "unset") throw new UsageError(T.settingsUsage);
    if (!args.length) throw new UsageError(T.settingsUsage);
    let next;
    try { next = changeSettings(current, sub === "set" ? args : [], sub === "unset" ? args : [], state.agents.map((agent) => agent.id)); }
    catch (error) { if (error instanceof SettingError) throw new UsageError(T.badSetting(error.message)); throw error; }
    ctx.service!.updateSettings(next);
    const saved = ctx.service!.state().snapshot.project.settings;
    if (!ctx.json) ctx.out(`${c.green("✓")} ${T.settingsSaved}`);
    show(saved);
  },

  usage(ctx) {
    const state = open(ctx);
    const report = usageReport(state.snapshot.tasks, state.snapshot.project.settings);
    if (ctx.json) return emit(ctx, report);
    if (!report.tasks.length) { ctx.out(c.dim(T.noUsage)); return; }
    const cells = (row: UsageRow) => [duration(row.durationMs), c.dim(`${row.runs}×`), tokenText(row.inputTokens), tokenText(row.outputTokens), costText(row.costUsd)];
    const head = [T.time, T.runs, T.tokensIn, T.tokensOut, T.cost].map((label) => c.dim(label));
    ctx.out(c.bold(T.byAgent));
    ctx.out(table([[c.dim(T.agent), ...head], ...report.agents.map((row) => [c.bold(row.agentId) + (row.role === "manager" ? c.dim(` (${T.managerRole})`) : ""), ...cells(row)]), [c.bold(T.total), ...cells(report.total)]]));
    ctx.out(`\n${c.bold(T.byTask)}`);
    ctx.out(table([[c.dim(T.id), ...head], ...report.tasks.map((row) => [c.bold(truncate(row.id, 28)), ...cells(row)])]));
    const { budget } = report;
    if (budget.maxCostUsd === undefined && budget.maxTokens === undefined) { ctx.out(`\n  ${c.dim(T.noBudget)}`); return; }
    ctx.out(`\n${c.bold(T.budget)}`);
    ctx.out(table(budgetLines(report)));
  },

  review(ctx) {
    const id = ctx.options.positional[0];
    const state = open(ctx);
    if (!id) {
      const pending = state.snapshot.tasks.filter((task) => task.status === "pending_review");
      if (ctx.json) return emit(ctx, pending.map(taskSummary));
      if (!pending.length) { ctx.out(c.dim(T.noPendingReview)); return; }
      ctx.out(c.bold(T.pendingReviews));
      ctx.out(table(pending.map((task) => [c.accent("◆"), c.bold(task.id), truncate(task.title, 60), c.dim(task.agentId)])));
      ctx.out(`\n  ${c.dim("→")} agentmesh review <id> --diff`);
      return;
    }
    const review = ctx.service!.review(id, has(ctx.options, "--refresh"));
    const { inspection } = review;
    if (ctx.json) return emit(ctx, { taskId: id, canApprove: review.canApprove, digest: inspection.digest, changedPaths: inspection.changedPaths,
      violations: inspection.violations, tests: review.tests, testsStale: review.testsStale, merge: review.merge,
      ...(has(ctx.options, "--diff") ? { diff: inspection.trackedDiff, untracked: inspection.untrackedPreviews } : {}) });
    ctx.out(`${c.bold(review.title)} ${c.dim(id)}`);
    ctx.out(`  ${T.filesChanged(inspection.changedPaths.length)}${inspection.violations.length ? c.red(T.violations(inspection.violations.length)) : ""}`);
    for (const path of inspection.changedPaths) ctx.out(`    ${inspection.violations.includes(path) ? c.red("✕") : c.green("~")} ${path}`);
    if (review.tests?.length) {
      ctx.out(`\n  ${c.bold(T.tests)}${review.testsStale ? c.yellow(T.testsStale) : ""}`);
      for (const test of review.tests) ctx.out(`    ${test.status === "passed" ? c.green("✓") : test.status === "failed" ? c.red("✕") : c.dim("·")} ${test.name}${test.command ? c.dim(`  ${test.command}`) : ""}${test.source === "agentmesh" ? "" : c.dim(T.agentClaim)}`);
    }
    if (review.merge?.unresolved.length) ctx.out(`\n  ${c.red(T.conflict)}: ${review.merge.unresolved.join(", ")} — ${T.resolveInApp}`);
    if (has(ctx.options, "--diff")) {
      ctx.out("");
      if (inspection.trackedDiff) ctx.out(colorDiff(inspection.trackedDiff));
      for (const file of inspection.untrackedPreviews) {
        ctx.out(c.bold(`${T.newFile} ${file.path}`));
        ctx.out(file.binary ? c.dim(T.binary) : colorDiff(file.preview.split("\n").map((line) => `+${line}`).join("\n")) + (file.truncated ? c.dim("\n  …") : ""));
      }
    }
    ctx.out(`\n  ${review.canApprove ? `${c.dim("→")} ${T.approveHint(id)}` : c.yellow(T.cannotApprove)}`);
  },

  approve(ctx) {
    const state = open(ctx);
    const ids = has(ctx.options, "--all")
      ? state.snapshot.tasks.filter((task) => task.status === "pending_review").map((task) => task.id)
      : ctx.options.positional;
    if (!ids.length) throw new UsageError(T.approveIdRequired);
    const results: Array<{ id: string; ok: boolean; error?: string }> = [];
    for (const id of ids) {
      try {
        const review = ctx.service!.review(id);
        if (!review.canApprove) throw new Error(review.inspection.violations.length ? T.outOfScope(review.inspection.violations.join(", ")) : T.notApprovable);
        ctx.service!.approve(id, review.inspection.digest);
        results.push({ id, ok: true });
        if (!ctx.json) ctx.out(`${c.green("✓")} ${c.bold(id)} ${T.merged}`);
      } catch (error) {
        results.push({ id, ok: false, error: (error as Error).message });
        if (!ctx.json) ctx.err(`${c.red("✕")} ${c.bold(id)}: ${(error as Error).message}`);
      }
    }
    const after = ctx.service!.state();
    if (ctx.json) emit(ctx, { results, integrationPending: after.integrationPending });
    else if (after.integrationPending) ctx.out(`  ${c.dim("→")} ${T.applyHint}`);
    return results.every((item) => item.ok) ? 0 : 1;
  },

  changes(ctx) {
    const [id, ...words] = ctx.options.positional;
    const feedback = (str(ctx.options, "--message") ?? words.join(" ")).trim();
    if (!id || !feedback) throw new UsageError(T.changesUsage);
    open(ctx);
    ctx.service!.requestChanges(id, feedback);
    if (ctx.json) return emit(ctx, { taskId: id, requested: true });
    ctx.out(`${c.green("✓")} ${T.changesRequested(c.bold(id))} ${c.dim("agentmesh run")}`);
  },

  apply(ctx) {
    open(ctx);
    const result = ctx.service!.applyIntegration();
    if (ctx.json) return emit(ctx, result);
    ctx.out(`${c.green("✓")} ${T.applied(result.commits, c.bold(result.branch), result.fastForward)}${result.cleaned ? c.dim(T.cleaned(result.cleaned)) : ""}.`);
  },

  commit(ctx) {
    open(ctx);
    const result = ctx.service!.commitChanges();
    if (ctx.json) return emit(ctx, result);
    ctx.out(result.files ? `${c.green("✓")} ${T.committed(result.files)}` : c.dim(T.nothingToCommit));
    if (result.skipped.length) ctx.out(`  ${c.yellow("!")} ${T.secretsSkipped(result.skipped.join(", "))}`);
  },

  async agents(ctx) {
    const state = open(ctx);
    const checking = ctx.options.positional[0] === "check";
    if (checking) {
      if (!ctx.json) ctx.err(c.dim(T.checkingAgents));
      await ctx.service!.checkAgents();
    }
    const current = ctx.service!.state();
    if (ctx.json) return emit(ctx, current.agents.map((agent) => ({ id: agent.id, provider: agent.provider, transport: agent.transport ?? "exec",
      model: agent.model, codexHome: agent.codexHome, interactivePermissions: !!agent.interactivePermissions, health: current.health[agent.id] })));
    ctx.out(table(current.agents.map((agent) => {
      const health = current.health[agent.id];
      const mark = !health ? c.dim("·") : health.status === "configured" ? c.green("✓") : health.status === "installed" ? c.yellow("~") : c.red("✕");
      return [mark, c.bold(agent.id), `${agent.provider}${c.dim(`/${agent.transport ?? "exec"}`)}`, agent.model ?? c.dim(T.defaultModel),
        health ? c.dim(truncate(health.detail.replace(/\s+/g, " "), 70)) : agent.codexHome ? c.dim(agent.codexHome) : ""];
    })));
    if (!checking) ctx.out(`\n  ${c.dim(T.checkHint)}`);
    void state;
  },

  async doctor(ctx) {
    const checks: Array<{ name: string; ok: boolean | "warn"; detail: string }> = [];
    const major = Number(process.versions.node.split(".")[0]);
    checks.push({ name: "Node.js", ok: major >= 22 ? true : "warn", detail: `v${process.versions.node}${major >= 22 ? "" : T.nodeAdvice}` });
    try { checks.push({ name: "Git", ok: true, detail: execFileSync("git", ["--version"], { encoding: "utf8" }).trim() }); }
    catch { checks.push({ name: "Git", ok: false, detail: T.gitMissing }); }
    const profiles = listCodexProfiles();
    checks.push({ name: T.codexProfiles, ok: profiles.length ? true : "warn", detail: profiles.length ? profiles.map((item) => item.name).join(", ") : T.noProfiles });
    checks.push({ name: T.dataFolder, ok: true, detail: ctx.dataRoot });
    const repoRoot = packageRoot() ?? process.cwd();
    const source = cliSource(repoRoot, existsSync);
    checks.push({ name: T.cliSource, ok: source.kind === "none" ? "warn" : true,
      detail: source.kind === "tsx" ? T.cliTsx(source.path!) : source.kind === "bundle" ? T.cliBundle(source.path!) : T.cliNone });
    const launcher = findLauncher({ env: process.env, platform: process.platform, repoRoot, exists: existsSync, electron: devElectron(repoRoot) });
    checks.push({ name: T.desktopApp, ok: !launcher || launcher.needsBuild ? "warn" : true,
      detail: !launcher ? T.noApp : launcher.kind === "dev" ? (launcher.needsBuild ? T.appNeedsBuild(launcher.args[0]!) : launcher.args[0]!) : launcher.command });
    let isRepo = false;
    try { execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" }); isRepo = true; } catch { isRepo = false; }
    checks.push({ name: T.project, ok: isRepo ? true : "warn", detail: isRepo ? ctx.dir : T.notRepoShort(ctx.dir) });
    if (isRepo) {
      open(ctx);
      if (!ctx.json) ctx.err(c.dim(T.checkingAgents));
      await ctx.service!.checkAgents();
      const state = ctx.service!.state();
      for (const agent of state.agents) {
        const health = state.health[agent.id];
        checks.push({ name: T.agentCheck(agent.id), ok: health?.status === "configured" ? true : health?.status === "installed" || health?.status === "needs_login" ? "warn" : false,
          detail: health ? health.detail.replace(/\s+/g, " ") : T.untested });
      }
    }
    if (ctx.json) return emit(ctx, checks);
    for (const check of checks) ctx.out(`  ${check.ok === true ? c.green("✓") : check.ok === "warn" ? c.yellow("!") : c.red("✕")} ${check.name.padEnd(20)} ${c.dim(truncate(check.detail, 100))}`);
    return checks.some((check) => check.ok === false) ? 1 : 0;
  },

  ui(ctx) {
    const repoRoot = packageRoot() ?? process.cwd();
    let isRepo = false;
    try { execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" }); isRepo = true; } catch { isRepo = false; }
    const launcher = findLauncher({ env: process.env, platform: process.platform, repoRoot, exists: existsSync, electron: devElectron(repoRoot) }, isRepo ? ctx.dir : undefined);
    if (!launcher) throw new Error(T.noApp);
    const result = { launched: !has(ctx.options, "--dry-run"), kind: launcher.kind, command: launcher.command, args: launcher.args, open: isRepo ? ctx.dir : undefined };
    if (!result.launched) return ctx.json ? emit(ctx, result) : ctx.out(`${launcher.command} ${launcher.args.join(" ")}`);
    if (launcher.needsBuild) {
      if (!ctx.json) ctx.err(c.dim(T.buildingApp));
      execFileSync(process.execPath, [join(repoRoot, "scripts", "build-desktop.mjs")], { cwd: repoRoot, stdio: ["ignore", "ignore", "inherit"] });
    }
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(launcher.command, launcher.args, { cwd: launcher.kind === "dev" ? repoRoot : ctx.dir, env, detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    if (ctx.json) return emit(ctx, result);
    ctx.out(`${c.green("✓")} ${T.appStarted}${isRepo ? c.dim(` · ${ctx.dir}`) : ""}`);
  },

  completion(ctx) {
    const shell = ctx.options.positional[0];
    const script = shell ? completionScript(shell) : undefined;
    if (!script) throw new UsageError(T.shellRequired(SHELLS.join("|")));
    ctx.out(script.trimEnd());
  },

  /** Hidden: task ids one per line for shell completion; silent on any failure. */
  /** Task ids for shell completion: read-only, so a TAB never creates a project or waits on the app's lock. */
  __ids(ctx) {
    try {
      const root = resolveRepository(ctx.dir);
      const path = join(ctx.dataRoot, "repos", repositoryKey(root), "events.sqlite");
      if (!existsSync(path)) return;
      for (const task of watchFrame(path, folderConfig(root).projectId).tasks) ctx.out(task.id);
    } catch { /* completion must never print errors */ }
  },

  async demo(ctx) {
    const root = mkdtempSync(join(tmpdir(), "agentmesh-demo-"));
    ctx.service = new DesktopService(root);
    const service = ctx.service;
    try {
      let state = service.openDemo();
      if (!ctx.json) ctx.out(`${c.accent("◆")} ${c.bold("Demo")} ${c.dim(T.demoInfo(state.snapshot.tasks.length, state.agents.map((agent) => agent.id).join(", ")))}\n`);
      let printed = state.events.length;
      service.subscribe((current) => {
        for (const event of current.events.slice(printed)) {
          if (ctx.json) ctx.out(JSON.stringify({ type: "activity", ...event }));
          else ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 14).padEnd(14)) : " ".repeat(14)}  ${truncate(localText(event).replace(/\s+/g, " "), 120)}`);
        }
        printed = current.events.length;
        for (const request of current.permissions) service.decidePermission(request.id, request.executionId, request.digest, "allow_once");
      });
      for (let round = 0; round < 8; round += 1) {
        while (service.state().busy) await new Promise((done) => setTimeout(done, 100));
        state = service.state();
        if (!state.snapshot.tasks.some((task) => task.status === "pending")) break;
        service.start();
        while (service.state().busy) await new Promise((done) => setTimeout(done, 100));
        for (const task of service.state().snapshot.tasks.filter((item) => item.status === "pending_review")) {
          const review = service.review(task.id);
          if (review.canApprove) {
            service.approve(task.id, review.inspection.digest);
            if (!ctx.json) ctx.out(`${c.green("✓")} ${c.bold(task.id)} ${T.approved} ${c.dim(`(${review.inspection.changedPaths.join(", ")})`)}`);
          }
        }
      }
      state = service.state();
      if (ctx.json) emit(ctx, { type: "result", tasks: state.snapshot.tasks.map(taskSummary) });
      else {
        ctx.out(`\n${c.bold(T.result)}`);
        ctx.out(table(state.snapshot.tasks.map((task) => [statusBadge(task.status), c.bold(task.id), truncate(task.title, 60)])));
        ctx.out(`\n  ${c.dim(T.demoTry)}`);
      }
    } finally {
      await service.close();
      ctx.service = undefined;
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  },
};

function indent(text: string, prefix = "    ") {
  return text.trimEnd().split("\n").map((line) => prefix + line).join("\n");
}

function slug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "") || "gorev";
}
