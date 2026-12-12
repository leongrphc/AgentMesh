export type ThemePreference = "system" | "dark" | "light";
export type LocalePreference = "tr" | "en";

export interface UiPreferences {
  theme: ThemePreference;
  fontSize: number;
  locale: LocalePreference;
  notifications: boolean;
}

const PREFS_KEY = "agentmesh.prefs";

export const DEFAULT_PREFS: UiPreferences = {
  theme: "system",
  fontSize: 13,
  locale: "tr",
  notifications: true,
};

export function clampFontSize(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.fontSize;
  return Math.min(18, Math.max(11, Math.round(num)));
}

export function normalizePreferences(raw: unknown): UiPreferences {
  const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const theme = record.theme === "dark" || record.theme === "light" || record.theme === "system" ? record.theme : DEFAULT_PREFS.theme;
  const locale = record.locale === "tr" || record.locale === "en" ? record.locale : DEFAULT_PREFS.locale;
  const notifications = typeof record.notifications === "boolean" ? record.notifications : DEFAULT_PREFS.notifications;
  return { theme, fontSize: clampFontSize(record.fontSize), locale, notifications };
}

export function readPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? normalizePreferences(JSON.parse(raw)) : { ...DEFAULT_PREFS };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writePreferences(prefs: UiPreferences): void {
  const clean = normalizePreferences(prefs);
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
  } catch {
    /* Storage disabled; apply to current session only. */
  }
  applyPreferences(clean);
}

export function applyPreferences(prefs: UiPreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
  root.lang = prefs.locale;
  root.style.setProperty("--editor-font-size", `${prefs.fontSize}px`);
  window.dispatchEvent(new CustomEvent("agentmesh:prefs-changed", { detail: prefs }));
}

export function isLightThemeActive(): boolean {
  if (typeof document !== "undefined") {
    const explicit = document.documentElement.dataset.theme;
    if (explicit === "light") return true;
    if (explicit === "dark") return false;
  }
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches;
}
