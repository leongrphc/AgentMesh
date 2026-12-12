import { useCallback, useEffect, useState } from "react";
import { PagedHistory } from "./paged-history.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import type { ContextChoice, ContextConflict, Fact, ContextHistoryPage } from "../src/core/contracts.js";

function History({ fact, state, api, locale }: { fact: Fact; state: DesktopState; api: DesktopAPI; locale: LocalePreference }) {
  const [open, setOpen] = useState(false);
  const [cursors, setCursors] = useState<number[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState<ContextHistoryPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const before = cursors.at(-1);
  const { id, workspaceRoot } = state.snapshot.project;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true); setError(""); setPage(undefined);
    void api.contextHistory(id, workspaceRoot, fact.key, before).then(result => {
      if (!cancelled) setPage(result);
    }, reason => { if (!cancelled) setError(String(reason)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, id, workspaceRoot, fact.key, before, refresh, api]);
  return <details onToggle={event => setOpen(event.currentTarget.open)}><summary>{t(locale, "ctx.versions").replace("{n}", String(fact.revision ?? 0))}</summary>
    {loading && <p role="status">{t(locale, "ctx.versionsLoading")}</p>}
    {error && <p role="alert" className="file-error">{error}</p>}
    {page && <><ol>{page.entries.map(version => <li key={version.revision}><b>{t(locale, "ctx.version").replace("{n}", String(version.revision))}</b><p>{version.value}</p><small>{version.sourceTaskId} · {version.updatedAt}</small></li>)}</ol>
      {!page.entries.length && <p>{t(locale, "ctx.noVersions")}</p>}
      {page.latestRevision !== fact.revision && <p>{t(locale, "ctx.newerVersions")}</p>}</>}
    <div className="context-actions">
      <button disabled={loading || !cursors.length} onClick={() => setCursors(previous => previous.slice(0, -1))}>{t(locale, "history.prev")}</button>
      <button disabled={loading || !page?.nextBefore} onClick={() => { if (page?.nextBefore) setCursors(previous => [...previous, page.nextBefore!]); }}>{t(locale, "history.next")}</button>
      <button disabled={loading} onClick={() => { setCursors([]); setRefresh(value => value + 1); }}>{t(locale, "ctx.latestVersions")}</button>
    </div>
  </details>;
}

function Conflict({ conflict, current, api, busy, locale }: { conflict: ContextConflict; current: Fact; api: DesktopAPI; busy: boolean; locale: LocalePreference }) {
  const [value, setValue] = useState(conflict.proposal.value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function decide(choice: ContextChoice) {
    setSaving(true); setError("");
    try { await api.resolveContext(conflict.id, current.revision!, choice, choice === "custom" ? value : undefined); }
    catch (e) { setError(String(e)); }
    finally { setSaving(false); }
  }
  return <article className="context-conflict" data-context-conflict={conflict.id}>
    <h3><code>{conflict.key}</code> · {t(locale, "ctx.pendingDecision")}</h3>
    <div className="context-choices">
      <section><b>{t(locale, "ctx.current").replace("{n}", String(current.revision))}</b><pre>{current.value}</pre><small>{t(locale, "ctx.source").replace("{task}", current.sourceTaskId)}</small></section>
      <section><b>{t(locale, "ctx.proposal")}</b><pre>{conflict.proposal.value}</pre><small>{t(locale, "ctx.compared").replace("{task}", conflict.proposal.sourceTaskId).replace("{n}", String(conflict.baseRevision))}</small></section>
    </div>
    <div className="context-actions">
      <button disabled={busy || saving} onClick={() => void decide("keep")}>{t(locale, "ctx.keep")}</button>
      <button disabled={busy || saving} onClick={() => void decide("accept")}>{t(locale, "ctx.accept")}</button>
    </div>
    <details><summary>{t(locale, "ctx.custom")}</summary><form onSubmit={(event) => { event.preventDefault(); void decide("custom"); }}>
      <label>{t(locale, "ctx.merged")}<textarea aria-label={t(locale, "ctx.decisionAria").replace("{key}", conflict.key)} maxLength={16384} rows={4} value={value}
        disabled={busy || saving} onChange={(event) => setValue(event.target.value)} /></label>
      <button disabled={busy || saving || !value.trim()}>{t(locale, "ctx.saveCustom")}</button>
    </form></details>
    {error && <p className="file-error" role="alert">{error}</p>}
  </article>;
}

export function ContextPanel({ state, api, locale = "tr" }: { state: DesktopState; api: DesktopAPI; locale?: LocalePreference }) {
  const { context, contextConflicts } = state.snapshot;
  const pending = contextConflicts.filter((conflict) => conflict.status === "pending");
  const { id, workspaceRoot } = state.snapshot.project;
  const loadResolved = useCallback((before?: number) => api.resolvedContext(id, workspaceRoot, before), [api, id, workspaceRoot]);
  return <div className="context-panel">
    {!!pending.length && <p role="status">{t(locale, "ctx.pending").replace("{n}", String(pending.length))}{state.busy ? t(locale, "ctx.waitRunning") : ""}</p>}
    {pending.map((conflict) => <Conflict key={conflict.id} conflict={conflict} current={context[conflict.key]!} api={api} busy={state.busy} locale={locale} />)}
    {Object.values(context).map((fact) => <article className="context-item" key={fact.key}>
      <code>{fact.key}</code><p>{fact.value}</p><small>{t(locale, "ctx.fact").replace("{n}", String(fact.revision)).replace("{task}", fact.sourceTaskId)}</small>
      <History fact={fact} state={state} api={api} locale={locale} />
    </article>)}
    {!Object.keys(context).length && <p className="empty">{t(locale, "ctx.empty")}</p>}
    {!!state.historyCounts.resolvedDecisions && <PagedHistory locale={locale} title={t(locale, "ctx.resolved")} total={state.historyCounts.resolvedDecisions} load={loadResolved} testId="resolved-context" render={entries => entries.map((conflict) => <article key={conflict.id}>
        <p><code>{conflict.key}</code> · {t(locale, conflict.resolution?.choice === "keep" ? "ctx.kept" : conflict.resolution?.choice === "custom" ? "ctx.customSaved" : "ctx.accepted")} · {t(locale, "ctx.revision").replace("{n}", String(conflict.resolution?.revision))}</p>
        <p>{t(locale, "ctx.proposalLine").replace("{value}", conflict.proposal.value)}</p><small>{t(locale, "ctx.source").replace("{task}", conflict.proposal.sourceTaskId)} · {conflict.resolution?.at}</small>
      </article>)} />}
  </div>;
}
