import { useEffect, useRef, useState } from "react";
import type { CrossReviewRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopReview } from "../src/desktop/contracts.js";
import { DiffViewer, type InlineDiffComment } from "./diff-viewer.js";
import { SafeMarkdown } from "./markdown.js";
import { MergeResolution } from "./merge-resolution.js";
import { TestReports } from "./test-reports.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

export function ReviewDialog({ review, api, integrationBranch, crossReview, crossReviewing, onRunCrossReview, onReview, onDirty, onClose, onRefresh, onApprove, onRequestChanges, feedback, pending, error, locale = "tr" }: {
  review: DesktopReview;
  locale?: LocalePreference;
  api: DesktopAPI;
  integrationBranch?: string;
  crossReview?: CrossReviewRecord;
  crossReviewing?: boolean;
  onRunCrossReview?: () => void;
  onReview: (review: DesktopReview) => void;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onRefresh: () => void;
  onApprove: () => void;
  onRequestChanges: (feedback: string) => void;
  feedback?: { text: string; round: number };
  pending: boolean;
  error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [dirty, setDirty] = useState(false);
  const [comment, setComment] = useState("");
  const [inlineComments, setInlineComments] = useState<InlineDiffComment[]>([]);
  const close = () => { if (!dirty || window.confirm(t(locale, "review.discardConfirm"))) onClose(); };
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { setInlineComments([]); }, [review.taskId, review.inspection.digest]);
  const { inspection } = review;

  const compiledFeedback = [
    ...inlineComments.map((item) => `${item.path}:${item.line} — ${item.text}`),
    comment.trim(),
  ].filter(Boolean).join("\n\n");

  return <dialog className="review-dialog" ref={dialog} aria-labelledby="review-title"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(locale, "review.eyebrow")}</div>
        <h2 id="review-title">{review.title}</h2>
      </div>
      <button className="icon-button" aria-label={t(locale, "review.close")} onClick={close}>×</button>
    </header>

    <div className="review-content">
      {error && <p className="task-error" role="alert">{error}</p>}
      <div className="review-summary">
        <div><span className="metric">{inspection.changedPaths.length}</span> {t(locale, "review.filesChanged")}</div>
        <p className="review-digest">SHA-256 <code>{inspection.digest}</code></p>
      </div>
      <TestReports locale={locale} reports={review.tests} stale={review.testsStale} />
      {crossReview && <section className="review-note">
        <div className="cross-review-head">
          <h4>{t(locale, "review.crossTitle")} · @{crossReview.reviewerAgentId}</h4>
          {crossReview.digest !== inspection.digest && <span className="cross-stale">{t(locale, "review.crossStale")}</span>}
        </div>
        <SafeMarkdown text={crossReview.summary} />
      </section>}
      {!!inspection.violations.length && <p className="task-error">{t(locale, "review.violations").replace("{files}", inspection.violations.join(", "))}</p>}
      {!review.canApprove && <p className="review-warning">
        {t(locale, "review.cannotApprove")}
      </p>}
      <MergeResolution locale={locale} review={review} api={api} disabled={pending} onReview={onReview}
        onDirty={(value) => { setDirty(value); onDirty(value); }} />

      <DiffViewer locale={locale} api={api} taskId={review.taskId} paths={inspection.changedPaths} digest={inspection.digest}
        comments={inlineComments}
        onAddComment={(path, line, text) => setInlineComments((prev) => [...prev, { id: `${path}:${line}:${Date.now()}`, path, line, text }])}
        onRemoveComment={(id) => setInlineComments((prev) => prev.filter((item) => item.id !== id))} />
      {inspection.trackedDiff && <details className="raw-diff">
        <summary>{t(locale, "review.rawDiff")}</summary>
        <pre className="diff">{inspection.trackedDiff.split("\n").map((line, index) => <span key={index} className={diffClass(line)}>{line}{"\n"}</span>)}</pre>
      </details>}
      {inspection.untrackedPreviews.map((file) => <section key={file.path}>
        <h3>Yeni dosya: {file.path}</h3>
        {file.truncated && <p className="review-warning">{t(locale, "review.truncated")}</p>}
        {file.binary && <p className="review-warning">{t(locale, "review.binary")}</p>}
        <pre className="diff">{file.preview}</pre>
      </section>)}
      <p className="review-note">
        {t(locale, "review.noteBefore")}{" "}
        {integrationBranch ? <code>{integrationBranch}</code> : t(locale, "review.noteSeparate")}{" "}
        {t(locale, "review.noteAfter").split("{apply}").flatMap((part, index) => index ? [<b key={index}>{t(locale, "banner.apply")}</b>, part] : [part])}
      </p>
    </div>

    <div className="request-changes">
      {feedback && <p className="previous-feedback"><b>{t(locale, "review.previousFeedback").replace("{round}", String(feedback.round))}</b> {feedback.text}</p>}
      {!!inlineComments.length && <div className="diff-comment-tags">
        {inlineComments.map((item) => <span key={item.id} className="diff-comment-tag">
          <code>{item.path}:{item.line}</code> {item.text}
          <button type="button" aria-label={t(locale, "review.removeNote")} onClick={() => setInlineComments((prev) => prev.filter((c) => c.id !== item.id))}>×</button>
        </span>)}
      </div>}
      <label htmlFor="review-feedback">{t(locale, "review.feedbackLabel")}</label>
      <textarea id="review-feedback" rows={3} maxLength={8000} value={comment} disabled={pending}
        placeholder={t(locale, "review.feedbackPlaceholder")} onChange={(event) => setComment(event.target.value)} />
    </div>
    <footer className="review-actions">
      <button disabled={pending || dirty || !compiledFeedback || !!review.merge} onClick={() => onRequestChanges(compiledFeedback.slice(0, 8000))}
        title={t(locale, "review.requestTitle")}>{t(locale, "review.request")}</button>
      <span className="review-actions-spacer" />
      {onRunCrossReview && <button type="button" disabled={pending || dirty || crossReviewing} onClick={onRunCrossReview}>
        {t(locale, crossReviewing ? "review.reviewing" : "action.crossReview")}
      </button>}
      <button disabled={pending || dirty} onClick={onRefresh}>{t(locale, "review.refresh")}</button>
      <button className="primary" disabled={pending || dirty || !review.canApprove} onClick={onApprove}>{t(locale, "review.approve")}</button>
    </footer>
  </dialog>;
}

function diffClass(line: string): string | undefined {
  if (line.startsWith("+++") || line.startsWith("---")) return "diff-file";
  if (line.startsWith("+")) return "diff-add";
  if (line.startsWith("-")) return "diff-del";
  if (line.startsWith("@@")) return "diff-hunk";
  return undefined;
}
