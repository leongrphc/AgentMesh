import type { TaskRecord, TaskStatus } from "../src/core/contracts.js";

export type TaskGroupId = "attention" | "review" | "running" | "queued" | "done" | "stopped";

/** Sidebar groups, in the order the user should look at them: what needs them first. Labels: `group.<id>` in i18n.ts. */
export const TASK_GROUPS: Array<{ id: TaskGroupId; statuses: TaskStatus[] }> = [
  { id: "attention", statuses: ["failed", "blocked", "needs_review"] },
  { id: "review", statuses: ["pending_review"] },
  { id: "running", statuses: ["running"] },
  { id: "queued", statuses: ["pending"] },
  { id: "done", statuses: ["completed"] },
  { id: "stopped", statuses: ["cancelled"] },
];

export function groupTasks<T extends Pick<TaskRecord, "status">>(tasks: T[]) {
  return TASK_GROUPS
    .map((group) => ({ ...group, tasks: tasks.filter((task) => group.statuses.includes(task.status)) }))
    .filter((group) => group.tasks.length);
}
