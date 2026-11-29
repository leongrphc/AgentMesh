import { useEffect, useRef, useState } from "react";
import type { DesktopAPI, DesktopState, StorageStats } from "../src/desktop/contracts.js";
import { formatBytes } from "./pr-summary.js";
import "./dialogs.css";
import "./overlays.css";

export function StoragePanel({ state, api, onChanged, onClose }: {
  state: DesktopState;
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
      if (res.released) notes.push(`${res.released} worktree kaldırıldı`);
      if (res.compacted) notes.push("journal arşive sıkıştırıldı");
      setMessage(notes.length ? notes.join(" · ") : "Temizlenecek ek öğe bulunamadı.");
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
        <div className="eyebrow">DİSK VE BAKIM</div>
        <h2 id="storage-title">Çalışma alanı depolama tanısı</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label="Depolama penceresini kapat" onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      {error && <p className="file-error" role="alert">{error}</p>}
      {message && <p className="review-note" role="status">{message}</p>}
      {loading && !stats && <p className="empty">Disk boyutları ölçülüyor…</p>}
      {stats && <>
        <div className="storage-grid">
          <div className="storage-card"><span>Toplam</span><strong>{formatBytes(stats.totalBytes)}</strong></div>
          <div className="storage-card"><span>Worktree alanları</span><strong>{formatBytes(stats.worktreesBytes)}</strong></div>
          <div className="storage-card"><span>SQLite Journal ({stats.activeEvents} olay)</span><strong>{formatBytes(stats.journalBytes)}</strong></div>
          <div className="storage-card"><span>Arşivler ({stats.archiveCount} kopya)</span><strong>{formatBytes(stats.archivesBytes)}</strong></div>
        </div>
        {!!stats.worktrees.length ? <ul className="ops-list">
          {stats.worktrees.map((wt) => <li key={wt.path} className="ops-row">
            <div className="ops-row-main">
              <div className="ops-row-head">
                <code>{wt.taskId ?? wt.name}</code>
                {wt.status && <span className={`status ${wt.status}`}>{wt.status}</span>}
                {wt.removable && <span className="status completed">Temizlenebilir</span>}
              </div>
              <small>{wt.path}</small>
            </div>
            <code>{formatBytes(wt.bytes)}</code>
          </li>)}
        </ul> : <div className="empty">Aktif .agentmesh worktree klasörü yok.</div>}
      </>}
    </div>
    <footer className="review-actions">
      <button type="button" disabled={state.busy || cleaning || !removableCount}
        onClick={() => void clean({ releaseWorktrees: true })}>
        Bitmiş worktree&apos;leri temizle ({removableCount})
      </button>
      <button type="button" disabled={state.busy || cleaning || !stats?.activeEvents}
        onClick={() => void clean({ compactJournal: true })}>
        Journal&apos;ı sıkıştır (arşivle)
      </button>
      <span className="review-actions-spacer" />
      <button type="button" onClick={onClose}>Kapat</button>
    </footer>
  </dialog>;
}
