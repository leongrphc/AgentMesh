import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DesktopAPI } from "../src/desktop/contracts.js";
import type { WorkspaceSearchResult } from "../src/core/workspace-files.js";
import "./dialogs.css";
import "./overlays.css";

export function SearchPanel({ api, taskId, onOpenMatch, onClose }: {
  api: DesktopAPI;
  taskId: string;
  onOpenMatch: (path: string, line: number, column: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<WorkspaceSearchResult>();

  useEffect(() => {
    dialog.current?.showModal();
    inputRef.current?.focus();
  }, []);

  async function runSearch(event?: FormEvent) {
    event?.preventDefault();
    if (!query) return;
    setSearching(true);
    setError("");
    try {
      setResult(await api.searchFiles(taskId, query, { caseSensitive, regex }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSearching(false);
    }
  }

  return <dialog className="review-dialog search-dialog" ref={dialog} aria-labelledby="search-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">WORKTREE ARAMA · {taskId}</div>
        <h2 id="search-title">Çalışma alanında ara</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label="Aramayı kapat" onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      <form className="search-bar" onSubmit={(e) => void runSearch(e)}>
        <input ref={inputRef} value={query} maxLength={500} placeholder="Metin veya düzenli ifade arayın…"
          aria-label="Arama metni" onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className={`search-toggle ${caseSensitive ? "on" : ""}`}
          aria-pressed={caseSensitive} title="Büyük/küçük harf duyarlı" onClick={() => setCaseSensitive((v) => !v)}>Aa</button>
        <button type="button" className={`search-toggle ${regex ? "on" : ""}`}
          aria-pressed={regex} title="Düzenli ifade (Regex)" onClick={() => setRegex((v) => !v)}>.*</button>
        <button type="submit" className="primary" disabled={!query || searching}>{searching ? "Aranıyor…" : "Ara"}</button>
      </form>
      {error && <p className="file-error" role="alert">{error}</p>}
      {result && <p className="search-meta">
        {result.matches.length} eşleşme · {result.scannedFiles} dosya tarandı{result.truncated ? " (ilk 200 sonuç)" : ""}
      </p>}
      <ul className="search-results">
        {result && !result.matches.length && <li className="empty">Sonuç bulunamadı.</li>}
        {result?.matches.map((hit, idx) => <li key={`${hit.path}:${hit.line}:${idx}`}>
          <button type="button" className="search-hit" onClick={() => { onOpenMatch(hit.path, hit.line, hit.column); onClose(); }}>
            <span className="search-hit-loc">{hit.path}:{hit.line}:{hit.column}</span>
            <code className="search-hit-line">{hit.preview || " "}</code>
          </button>
        </li>)}
      </ul>
    </div>
  </dialog>;
}
