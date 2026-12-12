import type { TaskRecord } from "../src/core/contracts.js";
import { blockingRoots } from "../src/core/task-deps.js";

const STUCK: readonly string[] = ["failed", "blocked", "needs_review", "cancelled"];

/**
 * What the dependency map marks for blocked work: the root causes (blockingRoots of every blocked task)
 * and the edges ("parent:child") through which a stuck dependency holds a blocked task back.
 */
export function blockedChains(tasks: readonly TaskRecord[]): { roots: Set<string>; edges: Set<string> } {
  const roots = new Set<string>(), edges = new Set<string>();
  for (const task of tasks) {
    if (task.status !== "blocked") continue;
    for (const root of blockingRoots(task, tasks)) roots.add(root.id);
    for (const id of task.dependsOn) {
      if (STUCK.includes(tasks.find((item) => item.id === id)?.status ?? "")) edges.add(`${id}:${task.id}`);
    }
  }
  return { roots, edges };
}
