import { useEffect, useMemo, useRef, useState } from "react";
import type { IntegrationCommit } from "../src/core/worktrees.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import type { LocalePreference } from "./preferences.js";
import { buildPrSummary } from "./pr-summary.js";
import "./dialogs.css";
import "./overlays.css";

export function IntegrationPanel({ state, api, locale, onChanged, onClose }: {
  state: DesktopState;
  api: DesktopAPI;
  locale: LocalePreference;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"history" | "pr">("history");
  const [history, setHistory] = useState<IntegrationCommit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyHash, setBusyHash] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function refresh() {
    setLoading(true);
    setError("");
    try { setHistory(await api.integrationHistory()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    dialog.current?.showModal();
    void refresh();
  }, []);

  const markdown = useMemo(() => buildPrSummary(state, history, locale), [state, history, locale]);

  async function revert(commit: IntegrationCommit) {
    if (!window.confirm(`"${commit.shortHash}" entegrasyon commit'i güvenli revert ile geri alınsın mı?\n\nKullanıcı dalınız değişmez; yalnızca entegrasyon dalına ters commit eklenir.`)) return;
    setBusyHash(commit.hash);
    setError("");
    try {
      await api.revertIntegrationCommit(commit.hash);
      await onChanged();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyHash("");
    }
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return <dialog className="review-dialog ops-dialog" ref={dialog} aria-labelledby="ops-integration-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">ENTEGRASYON VE RAPOR</div>
        <h2 id="ops-integration-title">Entegrasyon geçmişi ve PR özeti</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label="Entegrasyon penceresini kapat" onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      <div className="ops-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>
          Entegrasyon geçmişi ({history.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === "pr"} onClick={() => setTab("pr")}>
          PR / Changelog özeti
        </button>
      </div>
      {error && <p className="file-error" role="alert">{error}</p>}

      {tab === "history" && (
        loading ? <p className="empty">Geçmiş okunuyor…</p> :
        history.length ? <ul className="ops-list">
          {history.map((item) => <li key={item.hash} className="ops-row">
            <div className="ops-row-main">
              <div className="ops-row-head">
                <code>{item.shortHash}</code>
                {item.taskId && <span className="agent-token">{item.taskId}</span>}
                <span className={`status ${item.pending ? "pending_review" : "completed"}`}>
                  {item.pending ? "Uygulanmayı bekliyor" : "Dalda mevcut"}
                </span>
                <small>{new Date(item.date).toLocaleString("tr-TR")}</small>
              </div>
              <strong>{item.subject}</strong>
            </div>
            <button type="button" className="small"
              disabled={state.busy || !!busyHash || state.demo || item.subject.startsWith("Revert ")}
              onClick={() => void revert(item)}>
              {busyHash === item.hash ? "Geri alınıyor…" : "Geri al"}
            </button>
          </li>)}
        </ul> : <div className="empty"><b>Entegrasyon commit&apos;i yok.</b><p>{state.demo ? "Demo modunda Git entegrasyon geçmişi oluşmaz." : "Görevleri onayladığınızda commit geçmişi burada listelenir."}</p></div>
      )}

      {tab === "pr" && <div className="pr-wrap">
        <textarea className="pr-preview" rows={16} readOnly aria-label="PR Markdown özeti" value={markdown} />
      </div>}
    </div>
    <footer className="review-actions">
      <button type="button" disabled={loading || !!busyHash} onClick={() => void refresh()}>Yenile</button>
      <span className="review-actions-spacer" />
      {tab === "pr" && <button type="button" className="primary" onClick={() => void copyMarkdown()}>
        {copied ? "Kopyalandı ✓" : "Panoya kopyala"}
      </button>}
      <button type="button" onClick={onClose}>Kapat</button>
    </footer>
  </dialog>;
}
