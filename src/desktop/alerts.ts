/**
 * Which OS notifications a state change deserves. Pure: main.ts feeds it every state and shows
 * what comes back only while the window is in the background and notifications are enabled.
 */
import type { TaskStatus } from "../core/contracts.js";

export type AlertLocale = "tr" | "en";

export interface AlertState {
  projectId: string;
  busy: boolean;
  permissions: ReadonlyArray<{ id: string; taskId: string; kind: string }>;
  tasks: ReadonlyArray<{ id: string; title: string; status: TaskStatus }>;
  /** Activity lines; manager notes (tool "MGR") that need the user, or end the job, become alerts. */
  events?: ReadonlyArray<{ at: string; tool?: string; kind?: string; text: string; textEn?: string; detail?: string }>;
}

export interface Alert { title: string; body: string }

const TEXT = {
  tr: {
    permission: "AgentMesh · İzin bekleniyor", command: "komut", file: "dosya",
    review: "AgentMesh · İnceleme hazır", failed: "AgentMesh · Görev başarısız", finished: "AgentMesh · Çalışma bitti",
    manager: "AgentMesh · Yönetici", completed: "tamamlandı", awaiting: "inceleme bekliyor", attention: "dikkat gerekiyor", stopped: "durduruldu",
  },
  en: {
    permission: "AgentMesh · Permission needed", command: "command", file: "file",
    review: "AgentMesh · Review ready", failed: "AgentMesh · Task failed", finished: "AgentMesh · Run finished",
    manager: "AgentMesh · Manager", completed: "completed", awaiting: "awaiting review", attention: "need attention", stopped: "stopped",
  },
} as const;

export class AlertTracker {
  private projectId?: string;
  private busy = false;
  private readonly permissions = new Set<string>();
  private readonly statuses = new Map<string, TaskStatus>();
  /** Status changes seen during the current run, for the closing summary. */
  private run = new Map<string, TaskStatus>();
  private seenManagerNotes = new Set<string>();
  locale: AlertLocale = "tr";

  next(state: AlertState): Alert[] {
    const text = TEXT[this.locale];
    const managerNotes = (state.events ?? []).filter((event) => event.tool === "MGR");
    if (state.projectId !== this.projectId) {
      this.projectId = state.projectId;
      this.busy = state.busy;
      this.permissions.clear();
      this.statuses.clear();
      this.run.clear();
      this.seenManagerNotes = new Set(managerNotes.map(noteKey));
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
      alerts.push({ title: text.permission, body: `${request.taskId} (${request.kind === "command" ? text.command : request.kind === "file" ? text.file : request.kind})` });
    }
    for (const task of state.tasks) {
      const previous = this.statuses.get(task.id);
      this.statuses.set(task.id, task.status);
      if (!previous || previous === task.status) continue;
      this.run.set(task.id, task.status);
      // While a run is going, single reviews and failures are worth an interruption; the rest waits for the summary.
      if (task.status === "pending_review") alerts.push({ title: text.review, body: task.title });
      else if (task.status === "failed") alerts.push({ title: text.failed, body: task.title });
    }
    // Manager notes that need the user (errors) or close the job (final report) are worth a notification.
    for (const note of managerNotes) {
      const key = noteKey(note);
      if (this.seenManagerNotes.has(key)) continue;
      this.seenManagerNotes.add(key);
      if (note.kind === "error" || note.detail) alerts.push({ title: text.manager, body: (this.locale === "en" && note.textEn ? note.textEn : note.text).slice(0, 200) });
    }
    if (this.busy && !state.busy) {
      const summary = runSummary([...this.run.values()], this.locale);
      if (summary) alerts.push({ title: text.finished, body: summary });
      this.run.clear();
    }
    if (!this.busy && state.busy) this.run.clear();
    this.busy = state.busy;
    return alerts;
  }
}

const noteKey = (note: { at: string; text: string }) => `${note.at}|${note.text}`;

/** "3 completed · 1 awaiting review · 1 need attention", or undefined when nothing finished. */
export function runSummary(statuses: readonly TaskStatus[], locale: AlertLocale = "tr"): string | undefined {
  const text = TEXT[locale];
  const count = (wanted: TaskStatus[]) => statuses.filter((status) => wanted.includes(status)).length;
  const parts = [
    [count(["completed"]), text.completed], [count(["pending_review"]), text.awaiting],
    [count(["failed", "blocked", "needs_review"]), text.attention], [count(["cancelled"]), text.stopped],
  ] as const;
  const summary = parts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`).join(" · ");
  return summary || undefined;
}
