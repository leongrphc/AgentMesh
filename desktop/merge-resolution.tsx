import { useState } from "react";
import type { DesktopAPI, DesktopReview } from "../src/desktop/contracts.js";
import type { ConflictFile } from "../src/core/workspace-files.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

export function MergeResolution({ review, api, disabled, onReview, onDirty, locale = "tr" }: {
  review: DesktopReview; api: DesktopAPI; disabled: boolean; locale?: LocalePreference;
  onReview: (review: DesktopReview) => void; onDirty: (dirty: boolean) => void;
}) {
  const [file, setFile] = useState<ConflictFile>();
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const merge = review.merge;
  if (!merge) return null;
  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); } catch (error) { setError(String(error)); }
    finally { setBusy(false); }
  }
  const blocked = disabled || busy;
  return <section className="merge-resolution" aria-label={t(locale, "merge.title")}>
    <h3>{t(locale, "merge.title")}</h3>
    <p>{t(locale, "merge.body")}</p>
    {error && <p className="file-error" role="alert">{error}</p>}
    {!merge.active ? <>
      <p>{t(locale, "merge.paths").replace("{files}", merge.paths.join(", "))}</p>
      <button disabled={blocked || dirty} onClick={() => void run(async () =>
        onReview(await api.prepareMergeResolution(review.taskId, review.inspection.digest, merge.integrationCommit))
      )}>{t(locale, "merge.open")}</button>
    </> : <>
      <p>{merge.unresolved.length ? t(locale, "merge.pending").replace("{n}", String(merge.unresolved.length)) : t(locale, "merge.resolved")}</p>
      <ul className="merge-file-list">{merge.unresolved.map((path) => <li key={path}>
        <button disabled={blocked} onClick={() => void run(async () => {
          if (dirty && !window.confirm(t(locale, "review.discardConfirm"))) return;
          const next = await api.conflictFile(review.taskId, path);
          setFile(next); setContent(next.content ?? ""); setDirty(false); onDirty(false);
        })}>{path}</button>
      </li>)}</ul>
      {file && merge.unresolved.includes(file.path) && <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const next = await api.resolveConflict(review.taskId, file.path, content, file.digest);
          setFile(undefined); setDirty(false); onDirty(false); onReview(next);
        });
      }}>
        {file.binary ? <p>{t(locale, "merge.binary")}</p>
          : <label>{t(locale, "merge.resolution")} · {file.path}<textarea aria-label={t(locale, "merge.resolutionAria")} rows={14} value={content} disabled={blocked} spellCheck={false}
            onChange={(event) => { setContent(event.target.value); setDirty(true); onDirty(true); }} /></label>}
        <div className="merge-actions">
          {!file.binary && <button className="primary" type="submit" disabled={blocked}>{t(locale, "merge.save")}</button>}
          {file.binary && <button type="button" disabled={blocked} onClick={() => void run(async () => {
            const next = await api.resolveConflict(review.taskId, file.path, null, file.digest, true);
            setFile(undefined); setDirty(false); onDirty(false); onReview(next);
          })}>{t(locale, "merge.keep")}</button>}
          <button type="button" disabled={blocked} onClick={() => void run(async () => {
            if (!window.confirm(t(locale, "merge.deleteConfirm").replace("{path}", file.path))) return;
            const next = await api.resolveConflict(review.taskId, file.path, null, file.digest);
            setFile(undefined); setDirty(false); onDirty(false); onReview(next);
          })}>{t(locale, "merge.delete")}</button>
        </div>
      </form>}
    </>}
  </section>;
}
