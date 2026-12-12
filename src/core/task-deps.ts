/**
 * Dependency facts about a task, shared by the desktop task detail and the CLI (`task show`, `status`).
 */
import type { TaskRecord } from "./contracts.js";

const STUCK: readonly string[] = ["failed", "blocked", "needs_review", "cancelled"];

/** The dependencies (followed through blocked ones) that keep a blocked task from running, without duplicates. */
export function blockingRoots(task: Pick<TaskRecord, "dependsOn">, tasks: readonly TaskRecord[], seen = new Set<string>()): TaskRecord[] {
  const roots: TaskRecord[] = [];
  for (const id of task.dependsOn) {
    const dep = tasks.find((item) => item.id === id);
    if (!dep || seen.has(dep.id) || !STUCK.includes(dep.status)) continue;
    seen.add(dep.id);
    const deeper = dep.status === "blocked" ? blockingRoots(dep, tasks, seen) : [];
    roots.push(...(deeper.length ? deeper : [dep]));
  }
  return roots;
}

/** Ids of the dependencies that have not completed yet (deleted ones included), in declared order. */
export function waitingOn(task: Pick<TaskRecord, "dependsOn">, tasks: readonly TaskRecord[]): string[] {
  return task.dependsOn.filter((id) => tasks.find((item) => item.id === id)?.status !== "completed");
}
