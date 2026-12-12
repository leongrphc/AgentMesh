import { useEffect, useRef, useState } from "react";
import type { DesktopAPI, DesktopState, StorageStats } from "../src/desktop/contracts.js";
import type { TaskStatus } from "../src/core/contracts.js";
import { formatBytes } from "./pr-summary.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

export function StoragePanel({ state, api, onChanged, onClose, locale = "tr" }: {
  state: DesktopState;
  locale?: LocalePreference;
  api: DesktopAPI;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stats, setStats] = useState<StorageStats>();
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try { setStats(await api.storageStats()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    dialog.current?.showModal();
    void load();
  }, []);

  async function clean(options: { releaseWorktrees?: boolean; compactJournal?: boolean }) {
    setCleaning(true);
    setError("");
    setMessage("");
    try {
      const res = await api.cleanStorage(options);
      setStats(res.stats);
      await onChanged();
      const notes: string[] = [];
      if (res.released) notes.push(t(locale, "storage.released").replace("{n}", String(res.released)));
      if (res.compacted) notes.push(t(locale, "storage.compacted"));
      setMessage(notes.length ? notes.join(" · ") : t(locale, "storage.nothing"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCleaning(false);
    }
  }

  const removableCount = stats?.worktrees.filter((w) => w.removable).length ?? 0;

  return <dialog className="review-dialog ops-dialog" ref={dialog} aria-labelledby="storage-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(locale, "storage.eyebrow")}</div>
        <h2 id="storage-title">{t(locale, "storage.title")}</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(locale, "storage.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      {error && <p className="file-error" role="alert">{error}</p>}
      {message && <p className="review-note" role="status">{message}</p>}
      {loading && !stats && <p className="empty">{t(locale, "storage.measuring")}</p>}
      {stats && <>
        <div className="storage-grid">
          <div className="storage-card"><span>{t(locale, "storage.total")}</span><strong>{formatBytes(stats.totalBytes)}</strong></div>
          <div className="storage-card"><span>{t(locale, "storage.worktrees")}</span><strong>{formatBytes(stats.worktreesBytes)}</strong></div>
          <div className="storage-card"><span>{t(locale, "storage.journal").replace("{n}", String(stats.activeEvents))}</span><strong>{formatBytes(stats.journalBytes)}</strong></div>
          <div className="storage-card"><span>{t(locale, "storage.archives").replace("{n}", String(stats.archiveCount))}</span><strong>{formatBytes(stats.archivesBytes)}</strong></div>
        </div>
        {!!stats.worktrees.length ? <ul className="ops-list">
          {stats.worktrees.map((wt) => <li key={wt.path} className="ops-row">
            <div className="ops-row-main">
              <div className="ops-row-head">
                <code>{wt.taskId ?? wt.name}</code>
                {wt.status && <span className={`status ${wt.status}`}>{t(locale, `task.${wt.status as TaskStatus}`) || wt.status}</span>}
                {wt.removable && <span className="status completed">{t(locale, "storage.removable")}</span>}
              </div>
              <small>{wt.path}</small>
            </div>
            <code>{formatBytes(wt.bytes)}</code>
          </li>)}
        </ul> : <div className="empty">{t(locale, "storage.none")}</div>}
      </>}
    </div>
    <footer className="review-actions">
      <button type="button" disabled={state.busy || cleaning || !removableCount}
        onClick={() => void clean({ releaseWorktrees: true })}>
        {t(locale, "storage.release").replace("{n}", String(removableCount))}
      </button>
      <button type="button" disabled={state.busy || cleaning || !stats?.activeEvents}
        onClick={() => void clean({ compactJournal: true })}>
        {t(locale, "storage.compact")}
      </button>
      <span className="review-actions-spacer" />
      <button type="button" onClick={onClose}>{t(locale, "storage.closeButton")}</button>
    </footer>
  </dialog>;
}
