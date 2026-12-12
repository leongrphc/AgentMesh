import { useEffect, useRef, useState } from "react";
import type { DesktopAPI } from "../src/desktop/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

type Versions = Awaited<ReturnType<DesktopAPI["reviewFile"]>>;

export interface InlineDiffComment {
  id: string;
  path: string;
  line: number;
  text: string;
}

export function DiffViewer({ api, taskId, paths, digest, comments = [], onAddComment, onRemoveComment, locale = "tr" }: {
  api: DesktopAPI;
  locale?: LocalePreference;
  taskId: string;
  paths: string[];
  digest: string;
  comments?: InlineDiffComment[];
  onAddComment?: (path: string, line: number, text: string) => void;
  onRemoveComment?: (id: string) => void;
}) {
  const [selected, setSelected] = useState(paths[0] ?? "");
  const [versions, setVersions] = useState<Versions>();
  const [error, setError] = useState("");
  const [draftLine, setDraftLine] = useState<number>();
  const [draftText, setDraftText] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const selectRef = useRef<(line: number) => void>(() => {});
  selectRef.current = (line: number) => {
    if (!onAddComment) return;
    setDraftLine(line);
    setDraftText("");
  };

  useEffect(() => { if (!paths.includes(selected)) setSelected(paths[0] ?? ""); }, [paths, selected]);
  useEffect(() => { setDraftLine(undefined); setDraftText(""); }, [selected, digest]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    setVersions(undefined); setError("");
    api.reviewFile(taskId, selected).then((value) => { if (live) setVersions(value); }, (e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [api, taskId, selected, digest]);

  useEffect(() => {
    if (!versions || versions.skipped || !host.current) return;
    let dispose: (() => void) | undefined;
    let live = true;
    void import("./monaco-runtime.js").then((runtime) => {
      if (live && host.current) {
        dispose = runtime.createDiff(host.current, versions.path, versions.original ?? "", versions.modified ?? "",
          onAddComment ? (line) => selectRef.current(line) : undefined);
      }
    }, (e) => setError(t(locale, "diff.loadFailed").replace("{error}", String(e))));
    return () => { live = false; dispose?.(); };
  }, [versions, !!onAddComment]);

  if (!paths.length) return null;
  const state = !versions ? undefined : versions.original === null ? t(locale, "diff.new") : versions.modified === null ? t(locale, "diff.deleted") : t(locale, "diff.changed");
  const fileComments = comments.filter((c) => c.path === selected);

  function saveInlineComment() {
    if (!onAddComment || draftLine === undefined || !draftText.trim()) return;
    onAddComment(selected, draftLine, draftText.trim());
    setDraftLine(undefined);
    setDraftText("");
  }

  return <section className="diff-viewer" aria-label={t(locale, "diff.label")}>
    <div className="diff-files" role="tablist" aria-label={t(locale, "diff.files")}>
      {paths.map((path) => {
        const count = comments.filter((c) => c.path === path).length;
        return <button key={path} role="tab" aria-selected={path === selected} title={path} onClick={() => setSelected(path)}>
          {path.split("/").pop()}{count ? ` (${count})` : ""}
          <small>{path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ""}</small>
        </button>;
      })}
    </div>
    <div className="diff-caption">
      <code>{selected}</code>{state && <span>{state}</span>}
      <small>{t(locale, onAddComment ? "diff.hintComment" : "diff.hint")}</small>
    </div>
    {draftLine !== undefined && onAddComment && <div className="diff-comment-draft">
      <code>{selected}:{draftLine}</code>
      <input autoFocus maxLength={500} value={draftText} aria-label={t(locale, "diff.noteAria")} placeholder={t(locale, "diff.notePlaceholder")}
        onChange={(e) => setDraftText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); saveInlineComment(); }
          if (e.key === "Escape") { e.stopPropagation(); setDraftLine(undefined); }
        }} />
      <button type="button" className="primary small" disabled={!draftText.trim()} onClick={saveInlineComment}>Yorum ekle</button>
      <button type="button" className="small" onClick={() => setDraftLine(undefined)}>{t(locale, "form.cancel")}</button>
    </div>}
    {error && <p className="file-error" role="alert">{error}</p>}
    {versions?.skipped && <p className="review-warning">{t(locale, versions.skipped === "binary" ? "diff.binary" : "diff.tooLarge")}</p>}
    {!versions?.skipped && <div className="diff-host" ref={host}>{!versions && !error && <p className="empty">{t(locale, "diff.loading")}</p>}</div>}
    {!!fileComments.length && <ul className="diff-comment-list">
      {fileComments.map((c) => <li key={c.id}>
        <code>:{c.line}</code>
        <span>{c.text}</span>
        {onRemoveComment && <button type="button" className="small" aria-label={t(locale, "diff.removeComment")} onClick={() => onRemoveComment(c.id)}>×</button>}
      </li>)}
    </ul>}
  </section>;
}
