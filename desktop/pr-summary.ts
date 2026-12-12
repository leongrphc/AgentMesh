import type { IntegrationCommit } from "../src/core/worktrees.js";
import type { DesktopState } from "../src/desktop/contracts.js";
import { formatCost, formatDuration, formatTokens } from "../src/desktop/event-text.js";
import type { LocalePreference } from "./preferences.js";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function buildPrSummary(
  state: DesktopState,
  history: IntegrationCommit[],
  locale: LocalePreference = "tr",
): string {
  const en = locale === "en";
  const { project, tasks } = state.snapshot;
  const projectName = state.demo ? "Demo" : project.workspaceRoot.split(/[\\/]/).pop() ?? project.id;
  const completed = tasks.filter((task) => task.status === "completed");
  const lines: string[] = [];

  lines.push(`## ${projectName}${state.integrationBranch ? ` (\`${state.integrationBranch}\`)` : ""}`);
  lines.push("");
  lines.push(en
    ? `**Progress:** ${completed.length}/${tasks.length} tasks completed`
    : `**Durum:** ${completed.length}/${tasks.length} görev tamamlandı`);

  if (completed.length) {
    lines.push("");
    lines.push(en ? "### Completed Tasks" : "### Tamamlanan Görevler");
    for (const task of completed) {
      lines.push(`- **${task.title}** (\`@${task.agentId}\`, \`${task.id}\`)`);
      if (task.summary) lines.push(`  - ${task.summary.replace(/\r?\n/g, " ").trim()}`);
      if (task.tests?.length) {
        const verified = task.tests.filter((t) => t.source === "agentmesh");
        const selfReported = task.tests.filter((t) => t.source !== "agentmesh");
        for (const r of verified) {
          lines.push(`  - [${en ? "Verified" : "Doğrulandı"}] ${r.name}: ${r.status}${r.command ? ` (\`${r.command}\`)` : ""}`);
        }
        for (const r of selfReported) {
          lines.push(`  - [${en ? "Self-reported" : "Ajan raporu"}] ${r.name}: ${r.status}`);
        }
      }
    }
  }

  if (history.length) {
    lines.push("");
    lines.push(en ? "### Integration Commits" : "### Entegrasyon Commit'leri");
    for (const item of history.slice(0, 15)) {
      const badge = item.pending ? (en ? "pending apply" : "uygulanmayı bekliyor") : (en ? "applied" : "uygulandı");
      lines.push(`- \`${item.shortHash}\` ${item.taskId ? `**[${item.taskId}]** ` : ""}${item.subject} _(${badge})_`);
    }
  }

  const used = tasks.map((t) => t.usage).filter((u) => !!u);
  if (used.length) {
    const durationMs = used.reduce((sum, u) => sum + u.durationMs, 0);
    const costUsd = used.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
    const tokens = used.reduce((sum, u) => sum + (u.inputTokens ?? 0) + (u.outputTokens ?? 0), 0);
    const parts = [formatDuration(durationMs)];
    if (used.some((u) => u.costUsd !== undefined)) parts.push(formatCost(costUsd));
    if (tokens) parts.push(`${formatTokens(tokens)} token`);
    lines.push("");
    lines.push(en ? `### Resource Usage\n- ${parts.join(" · ")}` : `### Kaynak Kullanımı\n- ${parts.join(" · ")}`);
  }

  return lines.join("\n");
}
