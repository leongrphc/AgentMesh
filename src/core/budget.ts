/**
 * Project budget usage, shared by the desktop usage meter and the CLI (`usage`, `status`).
 * The orchestrator's budget guard stops a run at the same point a ratio of 1 marks here.
 */
import type { ProjectSettings, TaskRecord } from "./contracts.js";

export type BudgetLevel = "ok" | "near" | "over";

export interface BudgetUsage {
  costUsd: number;
  tokens: number;
  /** used / limit per limit that is set; undefined when that limit is not set. */
  costRatio?: number;
  tokenRatio?: number;
  /** The larger of the two ratios (0 without limits). */
  ratio: number;
  level: BudgetLevel;
}

/** Share of the budget from which the meter warns. */
export const NEAR_BUDGET = 0.8;

export function budgetUsage(tasks: readonly Pick<TaskRecord, "usage">[], settings?: ProjectSettings): BudgetUsage {
  let costUsd = 0, tokens = 0;
  for (const task of tasks) {
    costUsd += task.usage?.costUsd ?? 0;
    tokens += (task.usage?.inputTokens ?? 0) + (task.usage?.outputTokens ?? 0);
  }
  const costRatio = settings?.maxCostUsd ? costUsd / settings.maxCostUsd : undefined;
  const tokenRatio = settings?.maxTokens ? tokens / settings.maxTokens : undefined;
  const ratio = Math.max(costRatio ?? 0, tokenRatio ?? 0);
  return { costUsd, tokens, costRatio, tokenRatio, ratio, level: budgetLevel(ratio) };
}

export function budgetLevel(ratio: number): BudgetLevel {
  return ratio >= 1 ? "over" : ratio >= NEAR_BUDGET ? "near" : "ok";
}
