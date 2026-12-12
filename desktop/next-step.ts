import type { TaskRecord } from "../src/core/contracts.js";
import { waitingOn } from "../src/core/task-deps.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

/** What the user should do next for a task, in one sentence, in the UI language. */
export function nextStep(task: TaskRecord, busy: boolean, tasks: readonly TaskRecord[] = [], locale: LocalePreference = "tr"): string | undefined {
  switch (task.status) {
    case "pending":
      if (waitingOn(task, tasks).length) return t(locale, busy ? "next.waitingBusy" : "next.waitingIdle");
      return t(locale, busy ? "next.queued" : "next.ready");
    case "running": return t(locale, "next.running");
    case "pending_review": return t(locale, "next.review");
    case "blocked": return t(locale, "next.blocked");
    case "failed": return t(locale, "next.failed");
    case "needs_review": return t(locale, "next.needs_review");
    case "cancelled": return t(locale, "next.cancelled");
    default: return undefined;
  }
}
