/**
 * Which OS notifications a state change deserves. Pure: main.ts feeds it every state and shows
 * what comes back only while the window is in the background and notifications are enabled.
 */
import type { TaskStatus } from "../core/contracts.js";

export interface AlertState {
  projectId: string;
  busy: boolean;
  permissions: ReadonlyArray<{ id: string; taskId: string; kind: string }>;
  tasks: ReadonlyArray<{ id: string; title: string; status: TaskStatus }>;
}

export interface Alert { title: string; body: string }

export class AlertTracker {
  private projectId?: string;
  private busy = false;
  private readonly permissions = new Set<string>();
  private readonly statuses = new Map<string, TaskStatus>();
  /** Status changes seen during the current run, for the closing summary. */
  private run = new Map<string, TaskStatus>();

  next(state: AlertState): Alert[] {
    if (state.projectId !== this.projectId) {
      this.projectId = state.projectId;
      this.busy = state.busy;
      this.permissions.clear();
      this.statuses.clear();
      this.run.clear();
      for (const request of state.permissions) this.permissions.add(request.id);
      for (const task of state.tasks) this.statuses.set(task.id, task.status);
      return [];
    }
    const alerts: Alert[] = [];
    const active = new Set(state.permissions.map((request) => request.id));
    for (const id of [...this.permissions]) if (!active.has(id)) this.permissions.delete(id);
    for (const request of state.permissions) {
      if (this.permissions.has(request.id)) continue;
      this.permissions.add(request.id);
      alerts.push({ title: "AgentMesh · İzin bekleniyor", body: `${request.taskId} (${request.kind === "command" ? "komut" : request.kind === "file" ? "dosya" : request.kind})` });
    }
    for (const task of state.tasks) {
      const previous = this.statuses.get(task.id);
      this.statuses.set(task.id, task.status);
      if (!previous || previous === task.status) continue;
      this.run.set(task.id, task.status);
      // While a run is going, single reviews and failures are worth an interruption; the rest waits for the summary.
      if (task.status === "pending_review") alerts.push({ title: "AgentMesh · İnceleme hazır", body: task.title });
      else if (task.status === "failed") alerts.push({ title: "AgentMesh · Görev başarısız", body: task.title });
    }
    if (this.busy && !state.busy) {
      const summary = runSummary([...this.run.values()]);
      if (summary) alerts.push({ title: "AgentMesh · Çalışma bitti", body: summary });
      this.run.clear();
    }
    if (!this.busy && state.busy) this.run.clear();
    this.busy = state.busy;
    return alerts;
  }
}

/** "3 tamamlandı · 1 inceleme bekliyor · 1 başarısız", or undefined when nothing finished. */
export function runSummary(statuses: readonly TaskStatus[]): string | undefined {
  const count = (wanted: TaskStatus[]) => statuses.filter((status) => wanted.includes(status)).length;
  const parts = [
    [count(["completed"]), "tamamlandı"], [count(["pending_review"]), "inceleme bekliyor"],
    [count(["failed", "blocked", "needs_review"]), "dikkat gerekiyor"], [count(["cancelled"]), "durduruldu"],
  ] as const;
  const text = parts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`).join(" · ");
  return text || undefined;
}
