import { useEffect, useState, type ReactNode } from "react";
import type { HistoryPage } from "../src/core/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

export function PagedHistory<T>({ title, total, load, render, testId, locale = "tr" }: {
  locale?: LocalePreference;
  title: string; total: number; load: (before?: number) => Promise<HistoryPage<T>>;
  render: (entries: T[]) => ReactNode; testId: string;
}) {
  const [open, setOpen] = useState(false);
  const [cursors, setCursors] = useState<number[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState<HistoryPage<T>>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const before = cursors.at(-1);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true); setError(""); setPage(undefined);
    void load(before).then(value => { if (!cancelled) setPage(value); },
      reason => { if (!cancelled) setError(String(reason)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, before, refresh, load]);
  return <details data-testid={testId} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{title} · {total}</summary>
    {loading && <p role="status">{t(locale, "history.loading")}</p>}
    {error && <p role="alert" className="file-error">{error}</p>}
    {page && <>{render(page.entries)}{!page.entries.length && <p>{t(locale, "history.empty")}</p>}
      {page.total !== total && <p>{t(locale, "history.newer")}</p>}</>}
    <div className="context-actions">
      <button disabled={loading || !cursors.length} onClick={() => setCursors(previous => previous.slice(0, -1))}>{t(locale, "history.prev")}</button>
      <button disabled={loading || !page?.nextBefore} onClick={() => { if (page?.nextBefore) setCursors(previous => [...previous, page.nextBefore!]); }}>{t(locale, "history.next")}</button>
      <button disabled={loading} onClick={() => { setCursors([]); setRefresh(value => value + 1); }}>{t(locale, "history.latest")}</button>
    </div>
  </details>;
}
