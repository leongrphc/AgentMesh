import type { TaskRecord, TaskStatus } from "../src/core/contracts.js";

export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: "Sırada", running: "Çalışıyor", completed: "Tamamlandı", failed: "Başarısız", blocked: "Engellendi",
  pending_review: "İnceleme bekliyor", cancelled: "İptal edildi", needs_review: "Kontrol gerekli",
};

export type TaskGroupId = "attention" | "review" | "running" | "queued" | "done" | "stopped";

/** Sidebar groups, in the order the user should look at them: what needs them first. */
export const TASK_GROUPS: Array<{ id: TaskGroupId; label: string; statuses: TaskStatus[] }> = [
  { id: "attention", label: "Dikkat gerekiyor", statuses: ["failed", "blocked", "needs_review"] },
  { id: "review", label: "İnceleme bekliyor", statuses: ["pending_review"] },
  { id: "running", label: "Çalışıyor", statuses: ["running"] },
  { id: "queued", label: "Sırada", statuses: ["pending"] },
  { id: "done", label: "Tamamlandı", statuses: ["completed"] },
  { id: "stopped", label: "Durduruldu", statuses: ["cancelled"] },
];

export function groupTasks<T extends Pick<TaskRecord, "status">>(tasks: T[]) {
  return TASK_GROUPS
    .map((group) => ({ ...group, tasks: tasks.filter((task) => group.statuses.includes(task.status)) }))
    .filter((group) => group.tasks.length);
}
