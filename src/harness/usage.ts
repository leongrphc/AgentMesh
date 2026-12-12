/** Usage roll-up for `agentmesh usage`: per task, per agent and in total, against the project budget. */
import type { ProjectSettings, TaskRecord } from "../core/contracts.js";
import { budgetUsage, type BudgetLevel } from "../core/budget.js";

export interface UsageRow { durationMs: number; runs: number; inputTokens: number; outputTokens: number; costUsd: number; tasks: number }
export interface UsageReport {
  tasks: Array<UsageRow & { id: string; title: string; agentId: string; status: TaskRecord["status"] }>;
  /** `role: "manager"` rows hold what manager-mode reviews cost, attributed to the manager agent. */
  agents: Array<UsageRow & { agentId: string; role?: "manager" }>;
  total: UsageRow;
  budget: { maxCostUsd?: number; maxTokens?: number; costPercent?: number; tokenPercent?: number; level?: BudgetLevel };
}

const empty = (): UsageRow => ({ durationMs: 0, runs: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, tasks: 0 });
const add = (into: UsageRow, from: UsageRow) => {
  into.durationMs += from.durationMs; into.runs += from.runs; into.inputTokens += from.inputTokens;
  into.outputTokens += from.outputTokens; into.costUsd += from.costUsd; into.tasks += from.tasks;
};
const percent = (ratio?: number) => ratio === undefined ? undefined : Math.round(ratio * 1000) / 10;
const byCost = (a: UsageRow, b: UsageRow) => b.costUsd - a.costUsd || b.durationMs - a.durationMs;

export function usageReport(tasks: readonly TaskRecord[], settings?: ProjectSettings): UsageReport {
  const managerId = settings?.managerAgentId ?? "manager";
  const rows = tasks.filter((task) => task.usage).map((task) => ({
    id: task.id, title: task.title, agentId: task.agentId, status: task.status, tasks: 1,
    durationMs: task.usage!.durationMs, runs: task.usage!.runs, inputTokens: task.usage!.inputTokens ?? 0,
    outputTokens: task.usage!.outputTokens ?? 0, costUsd: task.usage!.costUsd ?? 0,
  }));
  const byAgent = new Map<string, UsageRow & { agentId: string; role?: "manager" }>();
  const total = empty();
  for (const row of rows) {
    // The manager's share of a task goes to the manager's row, the rest to the worker's.
    const share = tasks.find((task) => task.id === row.id)!.usage!.manager;
    const managerPart: UsageRow = share ? { durationMs: share.durationMs, runs: 0, inputTokens: share.inputTokens ?? 0,
      outputTokens: share.outputTokens ?? 0, costUsd: share.costUsd ?? 0, tasks: 0 } : empty();
    const workerPart: UsageRow = { durationMs: row.durationMs - managerPart.durationMs, runs: row.runs, inputTokens: row.inputTokens - managerPart.inputTokens,
      outputTokens: row.outputTokens - managerPart.outputTokens, costUsd: row.costUsd - managerPart.costUsd, tasks: 1 };
    const agent = byAgent.get(row.agentId) ?? { ...empty(), agentId: row.agentId };
    add(agent, workerPart); byAgent.set(row.agentId, agent); add(total, row);
    if (share) {
      const key = `manager:${managerId}`;
      const lead = byAgent.get(key) ?? { ...empty(), agentId: managerId, role: "manager" as const };
      add(lead, managerPart); byAgent.set(key, lead);
    }
  }
  const budget = budgetUsage(tasks, settings);
  const limited = settings?.maxCostUsd !== undefined || settings?.maxTokens !== undefined;
  return {
    tasks: rows.sort(byCost),
    agents: [...byAgent.values()].sort(byCost),
    total,
    budget: {
      ...(settings?.maxCostUsd !== undefined ? { maxCostUsd: settings.maxCostUsd, costPercent: percent(budget.costRatio) } : {}),
      ...(settings?.maxTokens !== undefined ? { maxTokens: settings.maxTokens, tokenPercent: percent(budget.tokenRatio) } : {}),
      ...(limited ? { level: budget.level } : {}),
    },
  };
}

export const tokenText = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
export const costText = (usd: number) => usd === 0 ? "—" : usd < 0.01 ? "<$0.01" : `$${usd.toFixed(2)}`;
