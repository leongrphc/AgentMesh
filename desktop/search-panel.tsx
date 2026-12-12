import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DesktopAPI } from "../src/desktop/contracts.js";
import type { WorkspaceSearchResult } from "../src/core/workspace-files.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

export function SearchPanel({ api, taskId, onOpenMatch, onClose, locale = "tr" }: {
  api: DesktopAPI;
  locale?: LocalePreference;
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
        <div className="eyebrow">{t(locale, "search.eyebrow").replace("{task}", taskId)}</div>
        <h2 id="search-title">{t(locale, "search.title")}</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(locale, "search.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      <form className="search-bar" onSubmit={(e) => void runSearch(e)}>
        <input ref={inputRef} value={query} maxLength={500} placeholder={t(locale, "search.placeholder")}
          aria-label={t(locale, "search.aria")} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className={`search-toggle ${caseSensitive ? "on" : ""}`}
          aria-pressed={caseSensitive} title={t(locale, "search.case")} onClick={() => setCaseSensitive((v) => !v)}>Aa</button>
        <button type="button" className={`search-toggle ${regex ? "on" : ""}`}
          aria-pressed={regex} title={t(locale, "search.regex")} onClick={() => setRegex((v) => !v)}>.*</button>
        <button type="submit" className="primary" disabled={!query || searching}>{t(locale, searching ? "search.searching" : "search.submit")}</button>
      </form>
      {error && <p className="file-error" role="alert">{error}</p>}
      {result && <p className="search-meta">
        {t(locale, "search.meta").replace("{n}", String(result.matches.length)).replace("{files}", String(result.scannedFiles))}{result.truncated ? t(locale, "search.truncated") : ""}
      </p>}
      <ul className="search-results">
        {result && !result.matches.length && <li className="empty">{t(locale, "search.none")}</li>}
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
