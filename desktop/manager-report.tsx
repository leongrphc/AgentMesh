import { useEffect, useRef } from "react";
import { SafeMarkdown } from "./markdown.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

/** The manager's final report for the job, as Markdown. */
export function ManagerReport({ report, onClose, locale = "tr" }: { report: { at: string; agentId: string; text: string }; onClose: () => void; locale?: LocalePreference }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className="review-dialog manager-report-dialog" ref={dialog} aria-labelledby="manager-report-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(locale, "report.eyebrow").replace("{agent}", report.agentId)} · {new Date(report.at).toLocaleString(locale === "en" ? "en-US" : "tr-TR")}</div>
        <h2 id="manager-report-title">{t(locale, "report.title")}</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(locale, "report.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content"><div className="block-body"><SafeMarkdown text={report.text} /></div></div>
  </dialog>;
}
