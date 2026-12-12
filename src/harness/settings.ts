/** `agentmesh settings`: read and change project settings from the terminal (the orchestrator validates ranges). */
import type { ProjectSettings } from "../core/contracts.js";

export const SETTING_KEYS = ["testCommand", "autoContinue", "fullMode", "maxCostUsd", "maxTokens", "taskTimeoutSec", "autoReviewAgentId",
  "managerAgentId", "managerMaxRounds", "managerEscalateAgentId"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const BOOLEAN: readonly SettingKey[] = ["autoContinue", "fullMode"];
const NUMBER: SettingKey[] = ["maxCostUsd", "maxTokens", "taskTimeoutSec", "managerMaxRounds"];
const INTEGER: SettingKey[] = ["maxTokens", "taskTimeoutSec", "managerMaxRounds"];
const AGENT: SettingKey[] = ["autoReviewAgentId", "managerAgentId", "managerEscalateAgentId"];

export class SettingError extends Error {}

function parseBoolean(key: string, raw: string): boolean {
  const value = raw.trim().toLowerCase();
  if (["true", "on", "yes", "1", "evet", "açık", "acik"].includes(value)) return true;
  if (["false", "off", "no", "0", "hayır", "hayir", "kapalı", "kapali"].includes(value)) return false;
  throw new SettingError(`${key}: true/false`);
}

/**
 * Applies `key=value` assignments and `key` removals to a copy of the settings.
 * An empty value (`maxCostUsd=`) removes the key, like `unset`.
 */
export function changeSettings(current: ProjectSettings | undefined, assignments: readonly string[], removals: readonly string[], agents: readonly string[]): ProjectSettings {
  const next: Record<string, unknown> = { ...(current ?? {}) };
  const known = (key: string): key is SettingKey => (SETTING_KEYS as readonly string[]).includes(key);
  for (const key of removals) {
    if (!known(key)) throw new SettingError(`? ${key}`);
    delete next[key];
  }
  for (const assignment of assignments) {
    const index = assignment.indexOf("=");
    if (index < 1) throw new SettingError(`key=value: ${assignment}`);
    const key = assignment.slice(0, index).trim();
    const raw = assignment.slice(index + 1);
    if (!known(key)) throw new SettingError(`? ${key}`);
    if (!raw.trim()) { delete next[key]; continue; }
    if (BOOLEAN.includes(key)) next[key] = parseBoolean(key, raw);
    else if (NUMBER.includes(key)) {
      const value = Number(raw.trim().replace(",", "."));
      if (!Number.isFinite(value) || (INTEGER.includes(key) && !Number.isInteger(value))) throw new SettingError(`${key}: ${INTEGER.includes(key) ? "integer" : "number"}`);
      next[key] = value;
    } else if (AGENT.includes(key)) {
      if (!agents.includes(raw.trim())) throw new SettingError(`${key}: ${agents.join(", ")}`);
      next[key] = raw.trim();
    } else next[key] = raw.trim();
  }
  return next as ProjectSettings;
}

/** Rows for display, every known key in a fixed order (undefined = not set). */
export function settingRows(settings: ProjectSettings | undefined): Array<[SettingKey, string | number | boolean | undefined]> {
  return SETTING_KEYS.map((key) => [key, settings?.[key] as string | number | boolean | undefined]);
}
