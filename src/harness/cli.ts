/**
 * agentmesh — command-line harness for the AgentMesh orchestrator.
 *
 * Runs the same DesktopService the desktop app uses, headless: the same project data,
 * journal, worktrees and review rules. A folder opened here shows up in the app and back.
 */
import { createInterface } from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DesktopService } from "../desktop/service.js";
import type { DesktopState, TaskDraft } from "../desktop/contracts.js";
import type { TaskRecord } from "../core/contracts.js";
import type { PermissionRequest } from "../core/permissions.js";
import { listCodexProfiles } from "../adapters/codex-profiles.js";
import { safeLog } from "../core/safe-log.js";
import { completionScript, SHELLS } from "./completion.js";
import { c, colorDiff, duration, setColor, statusBadge, table, TASK_GROUPS, time, truncate, STATUS_TEXT } from "./format.js";

export const VERSION = (() => {
  try { return (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version; }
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
  "-n", "--parallel", "--task", "--reviewer", "--timeout"]);
const ALIASES: Record<string, string> = { "-C": "--dir", "-a": "--agent", "-m": "--message", "-n": "--limit", "-y": "--yes", "-h": "--help", "-v": "--version", "-f": "--follow" };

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
      if (value === undefined || (value.startsWith("-") && value !== "-")) throw new UsageError(`${name} bir değer bekliyor`);
      flags.set(key, value); index += 1;
    } else flags.set(key, true);
  }
  return { positional, flags };
}

const str = (options: Options, name: string) => { const value = options.flags.get(name); return typeof value === "string" ? value : undefined; };
const has = (options: Options, name: string) => options.flags.has(name);
const list = (value?: string) => value ? value.split(",").map((item) => item.trim()).filter(Boolean) : [];

interface Context {
  options: Options;
  json: boolean;
  out: (text?: string) => void;
  err: (text: string) => void;
  dataRoot: string;
  dir: string;
  service?: DesktopService;
}

const HELP = `${c.bold("agentmesh")} ${c.dim(`v${VERSION}`)} — birden çok kodlama ajanını tek depoda, ayrı worktree'lerde çalıştırır.

${c.bold("Kullanım")}
  agentmesh <komut> [seçenekler]

${c.bold("Proje")}
  init [klasör]                 Klasörü AgentMesh projesi olarak aç (Git yoksa başlatır)
  status                        Proje, görevler, entegrasyon ve ajan özeti
  doctor                        Git, Node, ajan CLI'ları ve oturumları kontrol et

${c.bold("Görevler")}
  task add <başlık>             Görev ekle  [-m talimat] [-a ajan] [--after id,id] [--paths glob,glob] [--id id] [--model m]
  task list | tasks             Görevleri duruma göre grupla
  task show <id>                Görev ayrıntısı, rapor ve hata
  task retry <id>               Başarısız/iptal görevi yeniden sıraya al
  task assign <id> <ajan>       Görevi başka ajana devret (aynı worktree'de sürer)
  task rm <id>                  Görevi sil
  plan <hedef>                  Ajanın hedefi görevlere bölmesini iste  [-a ajan] [--yes: görevleri ekle]

${c.bold("Çalıştırma")}
  run                           Hazır görevleri çalıştır, etkinliği canlı göster
                                  izinler: etkileşimli sorar; --yes hepsine izin; --allow-files yalnız dosya düzenleme
                                  [--parallel N] [--full: onaylı işi otomatik birleştir ve uygula]
  log                           Son etkinlik  [-n 40] [--task id]

${c.bold("İnceleme ve birleştirme")}
  review <id>                   Değişen dosyalar, kapsam ihlalleri, testler  [--diff]
  approve <id>|--all            İncelenen diff'i entegrasyon dalına birleştir
  changes <id> <geri bildirim>  Ajandan değişiklik iste
  apply                         Entegrasyon dalını çalışma dalına uygula
  commit [-m mesaj]             Bekleyen yerel değişiklikleri commit et (gizli dosyalar hariç)

${c.bold("Ajanlar")}
  agents                        Ajanları listele
  agents check                  Ajan bağlantılarını ve oturumlarını sına

${c.bold("Diğer")}
  demo                          Model çağırmadan tam akışı geçici bir projede göster
  completion <kabuk>            Kabuk tamamlama betiği: powershell, bash, zsh

${c.bold("Genel seçenekler")}
  -C, --dir <klasör>            Proje klasörü (varsayılan: geçerli klasör)
  --json                        Makine okunur çıktı
  --data <klasör>               Veri klasörü (varsayılan: masaüstü uygulamasıyla aynı; AGENTMESH_DATA)
  --no-color, -h/--help, -v/--version

Eski config modu hâlâ çalışır: agentmesh --config agentmesh.config.json [--execute | --review | ...]`;

export async function runCli(argv: readonly string[], io = { out: (text = "") => console.log(text), err: (text: string) => console.error(text) }): Promise<number> {
  let options: Options;
  try { options = parseArgs(argv); }
  catch (error) { io.err(c.red(`Hata: ${(error as Error).message}`)); return 2; }
  if (has(options, "--no-color")) setColor(false);
  const json = has(options, "--json");
  if (json) setColor(false);
  const [command, ...rest] = options.positional;
  if (has(options, "--version")) { io.out(json ? JSON.stringify({ version: VERSION }) : VERSION); return 0; }
  if (!command || command === "help" || (has(options, "--help") && !command)) { io.out(HELP); return 0; }
  const ctx: Context = { options: { ...options, positional: rest }, json, out: io.out, err: io.err,
    dataRoot: str(options, "--data") ? resolve(str(options, "--data")!) : defaultDataRoot(),
    dir: resolve(str(options, "--dir") ?? process.cwd()) };
  const handler = COMMANDS[command];
  try {
    if (!handler) throw new UsageError(`Bilinmeyen komut: ${command}. Komutlar için: agentmesh help`);
    if (has(options, "--help")) { io.out(HELP); return 0; }
    return await handler(ctx) ?? 0;
  } catch (error) {
    const message = safeLog(error instanceof Error ? error.message : String(error));
    if (json) io.out(JSON.stringify({ error: message }));
    else io.err(`${c.red("Hata:")} ${message}`);
    return error instanceof UsageError ? 2 : 1;
  } finally {
    await ctx.service?.close();
  }
}

type Handler = (ctx: Context) => Promise<number | void> | number | void;

/** Opens the project for the working folder; only `init` may turn a plain folder into a repository. */
function open(ctx: Context, allowCreate = false): DesktopState {
  if (!existsSync(ctx.dir)) throw new UsageError(`Klasör bulunamadı: ${ctx.dir}`);
  if (!allowCreate) {
    let ok = false;
    try { execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" }); ok = true; } catch { ok = false; }
    if (!ok) throw new UsageError(`${ctx.dir} commit'li bir Git deposu değil. Önce: agentmesh init`);
  }
  ctx.service = new DesktopService(ctx.dataRoot);
  return ctx.service.openFolder(ctx.dir);
}

const emit = (ctx: Context, value: unknown) => ctx.out(JSON.stringify(value, null, 2));

function taskSummary(task: TaskRecord) {
  return { id: task.id, title: task.title, status: task.status, agentId: task.agentId, dependsOn: task.dependsOn,
    allowedPaths: task.allowedPaths, summary: task.summary, error: task.error, branch: task.worktree?.branch,
    integratedCommit: task.integratedCommit, usage: task.usage, feedback: task.feedback, handoff: task.handoff };
}

function nextHint(state: DesktopState): string | undefined {
  const tasks = state.snapshot.tasks;
  const review = tasks.find((task) => task.status === "pending_review");
  if (review) return `İncele: agentmesh review ${review.id} --diff   ·   onayla: agentmesh approve ${review.id}`;
  const failed = tasks.find((task) => task.status === "failed" || task.status === "needs_review");
  if (failed) return `Hatayı gör: agentmesh task show ${failed.id}   ·   yeniden dene: agentmesh task retry ${failed.id}`;
  if (tasks.some((task) => task.status === "pending")) return "Çalıştır: agentmesh run";
  if (state.integrationPending > 0) return `Projeye uygula: agentmesh apply  (${state.integrationPending} onaylı commit bekliyor)`;
  if (!tasks.length) return 'Görev ekle: agentmesh task add "Başlık" -m "Talimat"   ·   ya da: agentmesh plan "hedef"';
  return undefined;
}

function printTasks(ctx: Context, tasks: TaskRecord[]) {
  if (!tasks.length) { ctx.out(c.dim("  Görev yok.")); return; }
  for (const group of TASK_GROUPS) {
    const items = tasks.filter((task) => group.statuses.includes(task.status));
    if (!items.length) continue;
    ctx.out(`  ${c.bold(group.label)} ${c.dim(String(items.length))}`);
    ctx.out(table(items.map((task) => [statusBadge(task.status).split(" ")[0]!, c.bold(task.id), truncate(task.title, 56), c.dim(task.agentId),
      task.dependsOn.length ? c.dim(`← ${task.dependsOn.join(", ")}`) : ""]), "    "));
  }
}

const COMMANDS: Record<string, Handler> = {
  init(ctx) {
    if (ctx.options.positional[0]) ctx.dir = resolve(ctx.dir, ctx.options.positional[0]);
    const state = open(ctx, true);
    if (ctx.json) return emit(ctx, { projectId: state.snapshot.project.id, root: state.snapshot.project.workspaceRoot,
      integrationBranch: state.integrationBranch, agents: state.agents.map((agent) => agent.id), notice: state.openNotice });
    ctx.out(`${c.green("✓")} Proje hazır: ${c.bold(state.snapshot.project.id)}`);
    ctx.out(table([[c.dim("Klasör"), state.snapshot.project.workspaceRoot], [c.dim("Entegrasyon"), state.integrationBranch ?? "—"],
      [c.dim("Ajanlar"), state.agents.map((agent) => agent.id).join(", ")], [c.dim("Veri"), ctx.dataRoot]]));
    if (state.openNotice) ctx.out(`\n  ${c.yellow("!")} ${state.openNotice}`);
    ctx.out(`\n  ${c.dim(nextHint(state) ?? "")}`);
  },

  status(ctx) {
    const state = open(ctx);
    const tasks = state.snapshot.tasks;
    if (ctx.json) return emit(ctx, { projectId: state.snapshot.project.id, root: state.snapshot.project.workspaceRoot,
      integrationBranch: state.integrationBranch, integrationPending: state.integrationPending, uncommittedChanges: state.uncommittedChanges,
      maxParallel: state.maxParallel, fullMode: !!state.snapshot.project.settings?.fullMode, agents: state.agents.map((agent) => ({ id: agent.id, provider: agent.provider, model: agent.model })),
      counts: Object.fromEntries(Object.keys(STATUS_TEXT).map((status) => [status, tasks.filter((task) => task.status === status).length])),
      tasks: tasks.map(taskSummary), next: nextHint(state) });
    ctx.out(`${c.accent("◆")} ${c.bold(state.snapshot.project.id)}  ${c.dim(state.snapshot.project.workspaceRoot)}`);
    const integration = state.integrationBranch ? `${state.integrationBranch}${state.integrationPending ? c.yellow(`  ${state.integrationPending} commit uygulanmayı bekliyor`) : c.dim("  güncel")}` : "—";
    ctx.out(table([
      [c.dim("Entegrasyon"), integration],
      [c.dim("Ajanlar"), state.agents.map((agent) => `${agent.id}${agent.model ? c.dim(`/${agent.model}`) : ""}`).join(", ")],
      [c.dim("Paralel"), String(state.maxParallel) + (state.snapshot.project.settings?.fullMode ? c.yellow("  · Full Mode") : "")],
    ]));
    if (state.uncommittedChanges) ctx.out(`\n  ${c.yellow("!")} Depoda commit edilmemiş değişiklik var; ajanlar son commit'ten başlar. ${c.dim("agentmesh commit")}`);
    ctx.out("");
    printTasks(ctx, tasks);
    const hint = nextHint(state);
    if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
  },

  tasks(ctx) { ctx.options.positional = ["list"]; return COMMANDS.task!(ctx); },

  async task(ctx) {
    const [sub = "list", ...args] = ctx.options.positional;
    const state = open(ctx);
    const service = ctx.service!;
    const find = (id?: string) => {
      if (!id) throw new UsageError("Görev kimliği gerekli");
      const task = service.state().snapshot.tasks.find((item) => item.id === id);
      if (!task) throw new UsageError(`Görev bulunamadı: ${id}`);
      return task;
    };
    switch (sub) {
      case "list": case "ls": {
        if (ctx.json) return emit(ctx, state.snapshot.tasks.map(taskSummary));
        printTasks(ctx, state.snapshot.tasks);
        return;
      }
      case "add": case "new": {
        const title = args.join(" ").trim();
        if (!title) throw new UsageError('Başlık gerekli: agentmesh task add "Başlık" -m "Talimat"');
        const agentId = str(ctx.options, "--agent") ?? state.agents[0]?.id;
        if (!agentId || !state.agents.some((agent) => agent.id === agentId)) throw new UsageError(`Ajan bulunamadı: ${agentId}. Ajanlar: ${state.agents.map((agent) => agent.id).join(", ")}`);
        const taken = new Set(state.snapshot.tasks.map((task) => task.id));
        let id = str(ctx.options, "--id") ?? slug(title);
        if (!str(ctx.options, "--id")) for (let n = 2; taken.has(id); n += 1) id = `${slug(title)}-${n}`;
        const dependsOn = list(str(ctx.options, "--after"));
        for (const dep of dependsOn) find(dep);
        const draft: TaskDraft = { id, title, instruction: str(ctx.options, "--message") ?? title, agentId, dependsOn,
          allowedPaths: list(str(ctx.options, "--paths")).length ? list(str(ctx.options, "--paths")) : state.defaultAllowedPaths,
          ...(str(ctx.options, "--model") ? { model: str(ctx.options, "--model") } : {}) };
        service.createTask(draft);
        if (ctx.json) return emit(ctx, taskSummary(find(id)));
        ctx.out(`${c.green("✓")} Görev eklendi: ${c.bold(id)} ${c.dim(`· ${agentId}${dependsOn.length ? ` · ← ${dependsOn.join(", ")}` : ""}`)}`);
        ctx.out(`  ${c.dim("Çalıştır: agentmesh run")}`);
        return;
      }
      case "show": case "view": {
        const task = find(args[0]);
        if (ctx.json) return emit(ctx, { ...taskSummary(task), instruction: task.instruction, tests: task.tests, crossReview: task.crossReview });
        ctx.out(`${statusBadge(task.status)}  ${c.bold(task.title)}`);
        ctx.out(table([
          [c.dim("Kimlik"), task.id], [c.dim("Ajan"), task.agentId + (task.model ? c.dim(` / ${task.model}`) : "") + (task.handoff ? c.dim(`  (${task.handoff.from} ajanından devralındı)`) : "")],
          [c.dim("Bağımlılık"), task.dependsOn.join(", ") || "—"], [c.dim("Kapsam"), task.allowedPaths.join(", ")],
          [c.dim("Dal"), task.worktree?.branch ?? "—"],
          ...(task.usage ? [[c.dim("Kullanım"), `${task.usage.runs} çalışma · ${duration(task.usage.durationMs)}${task.usage.costUsd ? ` · $${task.usage.costUsd.toFixed(4)}` : ""}`]] : []),
        ]));
        ctx.out(`\n  ${c.bold("Talimat")}\n${indent(task.instruction)}`);
        if (task.feedback) ctx.out(`\n  ${c.bold("Geri bildirim")} ${c.dim(`tur ${task.feedback.round}${task.feedback.addressed ? " · ele alındı" : ""}`)}\n${indent(task.feedback.text)}`);
        if (task.error) ctx.out(`\n  ${c.red(c.bold("Hata"))}\n${indent(task.error)}`);
        if (task.summary) ctx.out(`\n  ${c.bold("Rapor")}\n${indent(task.summary)}`);
        if (task.crossReview) ctx.out(`\n  ${c.bold("Çapraz inceleme")} ${c.dim(task.crossReview.reviewerAgentId)}\n${indent(task.crossReview.summary)}`);
        const hint = task.status === "pending_review" ? `agentmesh review ${task.id} --diff` : task.status === "failed" || task.status === "cancelled" ? `agentmesh task retry ${task.id}` : undefined;
        if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
        return;
      }
      case "retry": {
        const task = find(args[0]);
        service.retry(task.id);
        if (ctx.json) return emit(ctx, taskSummary(find(task.id)));
        ctx.out(`${c.green("✓")} ${c.bold(task.id)} yeniden sıraya alındı. ${c.dim("agentmesh run")}`);
        return;
      }
      case "assign": {
        const task = find(args[0]);
        if (!args[1]) throw new UsageError("Ajan gerekli: agentmesh task assign <id> <ajan>");
        service.reassignTask(task.id, args[1]);
        if (ctx.json) return emit(ctx, taskSummary(find(task.id)));
        ctx.out(`${c.green("✓")} ${c.bold(task.id)} → ${args[1]}`);
        return;
      }
      case "rm": case "remove": case "delete": {
        const task = find(args[0]);
        service.deleteTask(task.id);
        if (ctx.json) return emit(ctx, { deleted: task.id });
        ctx.out(`${c.green("✓")} ${c.bold(task.id)} silindi.`);
        return;
      }
      default: throw new UsageError(`Bilinmeyen görev komutu: ${sub} (add, list, show, retry, assign, rm)`);
    }
  },

  async plan(ctx) {
    const goal = ctx.options.positional.join(" ").trim();
    if (!goal) throw new UsageError('Hedef gerekli: agentmesh plan "Giriş sayfasına şifre sıfırlama ekle"');
    const state = open(ctx);
    const agentId = str(ctx.options, "--agent") ?? state.agents[0]!.id;
    if (!ctx.json) ctx.err(c.dim(`${agentId} planlıyor… (salt okunur, en çok 4 dk)`));
    const drafts = await ctx.service!.planTasks(goal, agentId);
    const create = has(ctx.options, "--yes");
    if (create) for (const draft of drafts) ctx.service!.createTask(draft);
    if (ctx.json) return emit(ctx, { created: create, tasks: drafts });
    ctx.out(`${c.bold("Plan")} ${c.dim(`${drafts.length} görev`)}`);
    for (const draft of drafts) {
      ctx.out(`  ${c.accent("•")} ${c.bold(draft.id)}  ${draft.title} ${c.dim(`· ${draft.agentId}${draft.dependsOn.length ? ` · ← ${draft.dependsOn.join(", ")}` : ""}`)}`);
      ctx.out(c.dim(indent(truncate(draft.instruction.replace(/\s+/g, " "), 160), "      ")));
    }
    ctx.out(create ? `\n${c.green("✓")} Görevler eklendi. ${c.dim("agentmesh run")}` : `\n  ${c.dim("Eklemek için aynı komutu --yes ile çalıştırın.")}`);
  },

  async run(ctx) {
    const state = open(ctx);
    const service = ctx.service!;
    const parallel = str(ctx.options, "--parallel");
    if (parallel) {
      const value = Number(parallel);
      if (!Number.isInteger(value) || value < 1 || value > 8) throw new UsageError("--parallel 1–8 arası olmalı");
      service.setParallelism(value);
    }
    if (has(ctx.options, "--full") && !state.snapshot.project.settings?.fullMode) {
      service.updateSettings({ ...state.snapshot.project.settings, fullMode: true });
    }
    const runnable = state.snapshot.tasks.filter((task) => task.status === "pending");
    if (!runnable.length) {
      if (ctx.json) return emit(ctx, { started: false, reason: "no_pending_tasks", tasks: state.snapshot.tasks.map(taskSummary) });
      ctx.out(c.dim("Çalıştırılacak görev yok."));
      const hint = nextHint(state);
      if (hint) ctx.out(`  ${c.dim("→")} ${hint}`);
      return;
    }
    const allowAll = has(ctx.options, "--yes");
    const allowFiles = has(ctx.options, "--allow-files");
    const interactive = !allowAll && !ctx.json && !!process.stdin.isTTY;
    const started = Date.now();
    const before = new Map(state.snapshot.tasks.map((task) => [task.id, task.status]));
    if (!ctx.json) ctx.out(`${c.accent("▶")} ${c.bold(`${runnable.length} görev`)} başlıyor ${c.dim(`· paralel ${service.state().maxParallel}${allowAll ? " · tüm izinler açık" : allowFiles ? " · yalnız dosya izinleri" : interactive ? " · izinler sorulacak" : " · izinler reddedilir"}`)}\n`);

    const asked = new Set<string>();
    const queue: PermissionRequest[] = [];
    let prompting = false;
    const rl = interactive ? createInterface({ input: process.stdin, output: process.stderr }) : undefined;
    const decide = (request: PermissionRequest, allow: boolean, reason?: string) => {
      try { service.decidePermission(request.id, request.executionId, request.digest, allow ? "allow_once" : "deny", reason); }
      catch (error) { ctx.err(c.dim(`İzin kararı uygulanamadı: ${(error as Error).message}`)); }
    };
    const pump = async () => {
      if (prompting || !rl) return;
      prompting = true;
      while (queue.length) {
        const request = queue.shift()!;
        if (!service.state().permissions.some((item) => item.id === request.id)) continue;
        const answer = (await rl.question(`\n${c.yellow("?")} ${c.bold(request.taskId)} ${request.kind === "command" ? "komut çalıştırmak" : "dosya değiştirmek"} istiyor:\n  ${request.description}\n  İzin verilsin mi? ${c.dim("[e]vet / [h]ayır")} `)).trim().toLowerCase();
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
        ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 18).padEnd(18)) : " ".repeat(18)}  ${tag ? `${tag} ` : ""}${truncate(event.text.replace(/\s+/g, " "), 140)}`);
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
        else if (allowFiles) decide(request, request.kind === "file", request.kind === "file" ? undefined : "CLI: yalnız dosya düzenlemeye izin verildi");
        else if (interactive) { queue.push(request); void pump(); }
        else decide(request, false, "CLI etkileşimsiz: --yes veya --allow-files verilmedi");
      }
    });
    let interrupts = 0;
    const onSigint = () => {
      interrupts += 1;
      if (interrupts === 1) { ctx.err(`\n${c.yellow("■")} Durduruluyor… ${c.dim("(zorla çıkmak için tekrar Ctrl+C)")}`); service.cancel(); }
      else process.exit(130);
    };
    process.on("SIGINT", onSigint);
    try {
      service.start();
      while (service.state().busy) await new Promise((done) => setTimeout(done, 250));
    } finally {
      process.off("SIGINT", onSigint);
      unsubscribe();
      rl?.close();
    }
    const after = service.state();
    const touched = after.snapshot.tasks.filter((task) => before.get(task.id) !== task.status || runnable.some((item) => item.id === task.id));
    if (ctx.json) emit(ctx, { type: "result", durationMs: Date.now() - started, cancelled: interrupts > 0, tasks: touched.map(taskSummary), integrationPending: after.integrationPending, next: nextHint(after) });
    else {
      ctx.out(`\n${c.bold("Sonuç")} ${c.dim(duration(Date.now() - started))}`);
      ctx.out(table(touched.map((task) => [statusBadge(task.status), c.bold(task.id), truncate(task.error ?? task.title, 70)])));
      const hint = nextHint(after);
      if (hint) ctx.out(`\n  ${c.dim("→")} ${hint}`);
    }
    if (interrupts) return 130;
    return touched.some((task) => ["failed", "blocked", "needs_review"].includes(task.status)) ? 1 : 0;
  },

  log(ctx) {
    const state = open(ctx);
    const limit = Number(str(ctx.options, "--limit") ?? 40);
    const taskId = str(ctx.options, "--task") ?? ctx.options.positional[0];
    const events = state.events.filter((event) => !taskId || event.taskId === taskId).slice(-Math.max(1, limit));
    if (ctx.json) return emit(ctx, events);
    if (!events.length) { ctx.out(c.dim("Etkinlik yok.")); return; }
    for (const event of events) {
      ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 18).padEnd(18)) : " ".repeat(18)}  ${event.kind === "error" ? c.red(event.text) : event.text.replace(/\s+/g, " ")}`);
    }
  },

  review(ctx) {
    const id = ctx.options.positional[0];
    const state = open(ctx);
    if (!id) {
      const pending = state.snapshot.tasks.filter((task) => task.status === "pending_review");
      if (ctx.json) return emit(ctx, pending.map(taskSummary));
      if (!pending.length) { ctx.out(c.dim("İnceleme bekleyen görev yok.")); return; }
      ctx.out(c.bold("İnceleme bekleyenler"));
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
    ctx.out(`  ${inspection.changedPaths.length} dosya değişti${inspection.violations.length ? c.red(` · ${inspection.violations.length} kapsam ihlali`) : ""}`);
    for (const path of inspection.changedPaths) ctx.out(`    ${inspection.violations.includes(path) ? c.red("✕") : c.green("~")} ${path}`);
    if (review.tests?.length) {
      ctx.out(`\n  ${c.bold("Testler")}${review.testsStale ? c.yellow("  (diff değişti, sonuçlar eski)") : ""}`);
      for (const test of review.tests) ctx.out(`    ${test.status === "passed" ? c.green("✓") : test.status === "failed" ? c.red("✕") : c.dim("·")} ${test.name}${test.command ? c.dim(`  ${test.command}`) : ""}${test.source === "agentmesh" ? "" : c.dim("  (ajanın beyanı)")}`);
    }
    if (review.merge?.unresolved.length) ctx.out(`\n  ${c.red("Çakışma")}: ${review.merge.unresolved.join(", ")} — masaüstü uygulamasında çözün.`);
    if (has(ctx.options, "--diff")) {
      ctx.out("");
      if (inspection.trackedDiff) ctx.out(colorDiff(inspection.trackedDiff));
      for (const file of inspection.untrackedPreviews) {
        ctx.out(c.bold(`+++ yeni dosya: ${file.path}`));
        ctx.out(file.binary ? c.dim("  (ikili dosya)") : colorDiff(file.preview.split("\n").map((line) => `+${line}`).join("\n")) + (file.truncated ? c.dim("\n  …") : ""));
      }
    }
    ctx.out(`\n  ${review.canApprove ? `${c.dim("→")} Onayla: agentmesh approve ${id}   ·   değişiklik iste: agentmesh changes ${id} "..."` : c.yellow("Şu an onaylanamaz.")}`);
  },

  approve(ctx) {
    const state = open(ctx);
    const ids = has(ctx.options, "--all")
      ? state.snapshot.tasks.filter((task) => task.status === "pending_review").map((task) => task.id)
      : ctx.options.positional;
    if (!ids.length) throw new UsageError("Görev kimliği gerekli: agentmesh approve <id> (ya da --all)");
    const results: Array<{ id: string; ok: boolean; error?: string }> = [];
    for (const id of ids) {
      try {
        const review = ctx.service!.review(id);
        if (!review.canApprove) throw new Error(review.inspection.violations.length ? `kapsam dışı değişiklik: ${review.inspection.violations.join(", ")}` : "onaylanabilir durumda değil");
        ctx.service!.approve(id, review.inspection.digest);
        results.push({ id, ok: true });
        if (!ctx.json) ctx.out(`${c.green("✓")} ${c.bold(id)} entegrasyon dalına birleştirildi.`);
      } catch (error) {
        results.push({ id, ok: false, error: (error as Error).message });
        if (!ctx.json) ctx.err(`${c.red("✕")} ${c.bold(id)}: ${(error as Error).message}`);
      }
    }
    const after = ctx.service!.state();
    if (ctx.json) emit(ctx, { results, integrationPending: after.integrationPending });
    else if (after.integrationPending) ctx.out(`  ${c.dim("→")} Projeye uygula: agentmesh apply`);
    return results.every((item) => item.ok) ? 0 : 1;
  },

  changes(ctx) {
    const [id, ...words] = ctx.options.positional;
    const feedback = (str(ctx.options, "--message") ?? words.join(" ")).trim();
    if (!id || !feedback) throw new UsageError('Kullanım: agentmesh changes <id> "geri bildirim"');
    open(ctx);
    ctx.service!.requestChanges(id, feedback);
    if (ctx.json) return emit(ctx, { taskId: id, requested: true });
    ctx.out(`${c.green("✓")} ${c.bold(id)} için değişiklik istendi. ${c.dim("agentmesh run")}`);
  },

  apply(ctx) {
    open(ctx);
    const result = ctx.service!.applyIntegration();
    if (ctx.json) return emit(ctx, result);
    ctx.out(`${c.green("✓")} ${result.commits} commit ${c.bold(result.branch)} dalına ${result.fastForward ? "eklendi" : "birleştirildi"}${result.cleaned ? c.dim(` · ${result.cleaned} worktree temizlendi`) : ""}.`);
  },

  commit(ctx) {
    open(ctx);
    const result = ctx.service!.commitChanges();
    if (ctx.json) return emit(ctx, result);
    ctx.out(result.files ? `${c.green("✓")} ${result.files} dosya commit edildi.` : c.dim("Commit edilecek değişiklik yok."));
    if (result.skipped.length) ctx.out(`  ${c.yellow("!")} Gizli görünen dosyalar dışarıda bırakıldı: ${result.skipped.join(", ")}`);
  },

  async agents(ctx) {
    const state = open(ctx);
    const checking = ctx.options.positional[0] === "check";
    if (checking) {
      if (!ctx.json) ctx.err(c.dim("Ajanlar sınanıyor…"));
      await ctx.service!.checkAgents();
    }
    const current = ctx.service!.state();
    if (ctx.json) return emit(ctx, current.agents.map((agent) => ({ id: agent.id, provider: agent.provider, transport: agent.transport ?? "exec",
      model: agent.model, codexHome: agent.codexHome, interactivePermissions: !!agent.interactivePermissions, health: current.health[agent.id] })));
    ctx.out(table(current.agents.map((agent) => {
      const health = current.health[agent.id];
      const mark = !health ? c.dim("·") : health.status === "configured" ? c.green("✓") : health.status === "installed" ? c.yellow("~") : c.red("✕");
      return [mark, c.bold(agent.id), `${agent.provider}${c.dim(`/${agent.transport ?? "exec"}`)}`, agent.model ?? c.dim("varsayılan model"),
        health ? c.dim(truncate(health.detail.replace(/\s+/g, " "), 70)) : agent.codexHome ? c.dim(agent.codexHome) : ""];
    })));
    if (!checking) ctx.out(`\n  ${c.dim("Bağlantıyı sınamak için: agentmesh agents check")}`);
    void state;
  },

  async doctor(ctx) {
    const checks: Array<{ name: string; ok: boolean | "warn"; detail: string }> = [];
    const major = Number(process.versions.node.split(".")[0]);
    checks.push({ name: "Node.js", ok: major >= 22 ? true : "warn", detail: `v${process.versions.node}${major >= 22 ? "" : " (22+ önerilir)"}` });
    try { checks.push({ name: "Git", ok: true, detail: execFileSync("git", ["--version"], { encoding: "utf8" }).trim() }); }
    catch { checks.push({ name: "Git", ok: false, detail: "bulunamadı — https://git-scm.com" }); }
    const profiles = listCodexProfiles();
    checks.push({ name: "Codex profilleri", ok: profiles.length ? true : "warn", detail: profiles.length ? profiles.map((item) => item.name).join(", ") : "~/.codex-profiles altında profil yok" });
    checks.push({ name: "Veri klasörü", ok: true, detail: ctx.dataRoot });
    let isRepo = false;
    try { execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" }); isRepo = true; } catch { isRepo = false; }
    checks.push({ name: "Proje", ok: isRepo ? true : "warn", detail: isRepo ? ctx.dir : `${ctx.dir} commit'li Git deposu değil (agentmesh init)` });
    if (isRepo) {
      open(ctx);
      if (!ctx.json) ctx.err(c.dim("Ajanlar sınanıyor…"));
      await ctx.service!.checkAgents();
      const state = ctx.service!.state();
      for (const agent of state.agents) {
        const health = state.health[agent.id];
        checks.push({ name: `Ajan ${agent.id}`, ok: health?.status === "configured" ? true : health?.status === "installed" || health?.status === "needs_login" ? "warn" : false,
          detail: health ? health.detail.replace(/\s+/g, " ") : "sınanmadı" });
      }
    }
    if (ctx.json) return emit(ctx, checks);
    for (const check of checks) ctx.out(`  ${check.ok === true ? c.green("✓") : check.ok === "warn" ? c.yellow("!") : c.red("✕")} ${check.name.padEnd(18)} ${c.dim(truncate(check.detail, 100))}`);
    return checks.some((check) => check.ok === false) ? 1 : 0;
  },

  completion(ctx) {
    const shell = ctx.options.positional[0];
    const script = shell ? completionScript(shell) : undefined;
    if (!script) throw new UsageError(`Kabuk gerekli: agentmesh completion ${SHELLS.join("|")}`);
    ctx.out(script.trimEnd());
  },

  /** Hidden: task ids one per line for shell completion; silent on any failure. */
  __ids(ctx) {
    try {
      execFileSync("git", ["-C", ctx.dir, "rev-parse", "--verify", "HEAD"], { stdio: "ignore" });
      ctx.service = new DesktopService(ctx.dataRoot);
      for (const task of ctx.service.openFolder(ctx.dir).snapshot.tasks) ctx.out(task.id);
    } catch { /* completion must never print errors */ }
  },

  async demo(ctx) {
    const root = mkdtempSync(join(tmpdir(), "agentmesh-demo-"));
    ctx.service = new DesktopService(root);
    const service = ctx.service;
    try {
      let state = service.openDemo();
      if (!ctx.json) ctx.out(`${c.accent("◆")} ${c.bold("Demo")} ${c.dim(`· ${state.snapshot.tasks.length} görev · ajanlar: ${state.agents.map((agent) => agent.id).join(", ")} · model çağrısı yok`)}\n`);
      let printed = state.events.length;
      service.subscribe((current) => {
        for (const event of current.events.slice(printed)) {
          if (ctx.json) ctx.out(JSON.stringify({ type: "activity", ...event }));
          else ctx.out(`${c.dim(time(event.at))}  ${event.taskId ? c.bold(truncate(event.taskId, 14).padEnd(14)) : " ".repeat(14)}  ${truncate(event.text.replace(/\s+/g, " "), 120)}`);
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
            if (!ctx.json) ctx.out(`${c.green("✓")} ${c.bold(task.id)} onaylandı ${c.dim(`(${review.inspection.changedPaths.join(", ")})`)}`);
          }
        }
      }
      state = service.state();
      if (ctx.json) emit(ctx, { type: "result", tasks: state.snapshot.tasks.map(taskSummary) });
      else {
        ctx.out(`\n${c.bold("Sonuç")}`);
        ctx.out(table(state.snapshot.tasks.map((task) => [statusBadge(task.status), c.bold(task.id), truncate(task.title, 60)])));
        ctx.out(`\n  ${c.dim("Kendi projende: agentmesh init && agentmesh task add \"…\" && agentmesh run")}`);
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
