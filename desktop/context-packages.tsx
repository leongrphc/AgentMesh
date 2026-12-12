import { useCallback } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { PagedHistory } from "./paged-history.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

export function ContextPackages({ state, api, taskId, locale = "tr" }: { state: DesktopState; api: DesktopAPI; taskId: string; locale?: LocalePreference }) {
  const { id, workspaceRoot } = state.snapshot.project;
  const load = useCallback((before?: number) => api.contextPackages(id, workspaceRoot, taskId, before), [api, id, workspaceRoot, taskId]);
  const total = state.historyCounts.contextPackages[taskId] ?? 0;
  if (!total) return null;
  return <PagedHistory locale={locale} title={t(locale, "packages.title")} total={total} load={load} testId="context-packages" render={entries => <>
    <p>{t(locale, "packages.intro")}</p>
    {entries.map(entry => <details key={entry.executionId}><summary>{t(locale, "packages.summary").replace("{n}", String(entry.entries.length)).replace("{bytes}", entry.bytes.toLocaleString(locale === "en" ? "en-US" : "tr-TR")).replace("{id}", entry.executionId.slice(0, 8))}</summary>
      <p style={{ overflowWrap: "anywhere" }}>SHA-256: {entry.digest}</p>
      <ul>{entry.entries.map(fact => <li key={fact.key} style={{ overflowWrap: "anywhere" }}>{fact.key} · v{fact.revision}</li>)}</ul>
      {!entry.entries.length && <p>{t(locale, "packages.empty")}</p>}
    </details>)}
  </>} />;
}
