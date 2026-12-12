/**
 * Task list exchange for `agentmesh export` / `agentmesh import`: a plan made in one project
 * (or by one person) can be loaded into another. Only the plan travels — no status, reports or usage.
 */
import type { TaskRecord } from "../core/contracts.js";
import type { TaskDraft } from "./contracts.js";

export const PLAN_FORMAT = "agentmesh-tasks";
export const PLAN_VERSION = 1;

export interface PlanTask {
  id: string;
  title: string;
  instruction: string;
  agentId: string;
  dependsOn: string[];
  allowedPaths: string[];
  model?: string;
  contextKeys?: string[];
}

export interface PlanFile { format: typeof PLAN_FORMAT; version: number; exportedAt: string; project?: string; tasks: PlanTask[] }

export function exportPlan(tasks: readonly TaskRecord[], project?: string, now = new Date()): PlanFile {
  return {
    format: PLAN_FORMAT, version: PLAN_VERSION, exportedAt: now.toISOString(), ...(project ? { project } : {}),
    tasks: tasks.map((task) => ({ id: task.id, title: task.title, instruction: task.instruction, agentId: task.agentId,
      dependsOn: [...task.dependsOn], allowedPaths: [...task.allowedPaths],
      ...(task.model ? { model: task.model } : {}), ...(task.contextKeys?.length ? { contextKeys: [...task.contextKeys] } : {}) })),
  };
}

export class PlanError extends Error {}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** Validates an untrusted file. Messages are short English/Turkish-neutral facts; the CLI adds context. */
export function parsePlan(value: unknown): PlanFile {
  const file = value as Partial<PlanFile> | null;
  if (!file || typeof file !== "object" || file.format !== PLAN_FORMAT) throw new PlanError(`format != ${PLAN_FORMAT}`);
  if (file.version !== PLAN_VERSION) throw new PlanError(`version ${String(file.version)} != ${PLAN_VERSION}`);
  if (!Array.isArray(file.tasks)) throw new PlanError("tasks[]");
  const seen = new Set<string>();
  file.tasks.forEach((task, index) => {
    const where = `tasks[${index}]`;
    if (!task || typeof task !== "object") throw new PlanError(where);
    for (const key of ["id", "title", "instruction", "agentId"] as const) {
      if (typeof task[key] !== "string" || !task[key].trim()) throw new PlanError(`${where}.${key}`);
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(task.id)) throw new PlanError(`${where}.id "${task.id}"`);
    if (!isStrings(task.dependsOn)) throw new PlanError(`${where}.dependsOn`);
    if (!isStrings(task.allowedPaths) || !task.allowedPaths.length) throw new PlanError(`${where}.allowedPaths`);
    if (task.model !== undefined && typeof task.model !== "string") throw new PlanError(`${where}.model`);
    if (task.contextKeys !== undefined && !isStrings(task.contextKeys)) throw new PlanError(`${where}.contextKeys`);
    if (seen.has(task.id)) throw new PlanError(`${where}.id "${task.id}" duplicate`);
    seen.add(task.id);
  });
  return file as PlanFile;
}

export interface ImportPlan {
  /** Drafts in an order where every dependency comes first. */
  drafts: TaskDraft[];
  /** File id → new id, for ids that already existed in the project. */
  renamed: Record<string, string>;
  /** File agent → project agent, for agents the project does not have. */
  reassigned: Record<string, string>;
}

/**
 * Maps a plan onto a project: colliding ids get a free suffix (dependencies follow), unknown agents
 * fall back to `fallbackAgent`, and dependencies must point inside the file or at existing tasks.
 */
export function planImport(file: PlanFile, existingIds: readonly string[], agents: readonly string[], fallbackAgent: string, forceAgent?: string): ImportPlan {
  const taken = new Set(existingIds);
  const renamed: Record<string, string> = {};
  const reassigned: Record<string, string> = {};
  const inFile = new Set(file.tasks.map((task) => task.id));
  for (const task of file.tasks) {
    if (!taken.has(task.id)) { taken.add(task.id); continue; }
    // Keep renamed ids within the 80-character id limit.
    const withSuffix = (n: number) => `${task.id.slice(0, 80 - String(n).length - 1)}-${n}`;
    let n = 2;
    while (taken.has(withSuffix(n)) || inFile.has(withSuffix(n))) n += 1;
    renamed[task.id] = withSuffix(n);
    taken.add(renamed[task.id]!);
  }
  const mapId = (id: string) => renamed[id] ?? id;
  const drafts = file.tasks.map((task): TaskDraft => {
    for (const dep of task.dependsOn) {
      if (!inFile.has(dep) && !existingIds.includes(dep)) throw new PlanError(`${task.id} → ${dep}`);
    }
    let agentId = forceAgent ?? task.agentId;
    if (!agents.includes(agentId)) { reassigned[agentId] = fallbackAgent; agentId = fallbackAgent; }
    return { id: mapId(task.id), title: task.title, instruction: task.instruction, agentId,
      dependsOn: task.dependsOn.map((dep) => inFile.has(dep) ? mapId(dep) : dep), allowedPaths: task.allowedPaths,
      ...(task.model ? { model: task.model } : {}), ...(task.contextKeys?.length ? { contextKeys: task.contextKeys } : {}) };
  });
  return { drafts: topological(drafts), renamed, reassigned };
}

function topological(drafts: TaskDraft[]): TaskDraft[] {
  const byId = new Map(drafts.map((draft) => [draft.id, draft]));
  const done = new Set<string>();
  const visiting = new Set<string>();
  const out: TaskDraft[] = [];
  const visit = (draft: TaskDraft) => {
    if (done.has(draft.id)) return;
    if (visiting.has(draft.id)) throw new PlanError(`cycle at ${draft.id}`);
    visiting.add(draft.id);
    for (const dep of draft.dependsOn) { const next = byId.get(dep); if (next) visit(next); }
    visiting.delete(draft.id);
    done.add(draft.id);
    out.push(draft);
  };
  drafts.forEach(visit);
  return out;
}
