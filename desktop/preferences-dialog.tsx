import { useEffect, useRef } from "react";
import { clampFontSize, DEFAULT_PREFS, type LocalePreference, type ThemePreference, type UiPreferences } from "./preferences.js";
import { t } from "./i18n.js";
import "./styles/dialogs.css";

export function PreferencesDialog({ prefs, onChange, onClose }: {
  prefs: UiPreferences;
  onChange: (next: UiPreferences) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const loc = prefs.locale;

  return <dialog className="review-dialog prefs-dialog" ref={dialog} aria-labelledby="prefs-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(loc, "prefs.eyebrow")}</div>
        <h2 id="prefs-title">{t(loc, "prefs.title")}</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(loc, "prefs.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content">
      <label>{t(loc, "prefs.theme")}
        <select aria-label={t(loc, "prefs.theme")} value={prefs.theme}
          onChange={(e) => onChange({ ...prefs, theme: e.target.value as ThemePreference })}>
          <option value="system">{t(loc, "prefs.themeSystem")}</option>
          <option value="dark">{t(loc, "prefs.themeDark")}</option>
          <option value="light">{t(loc, "prefs.themeLight")}</option>
        </select>
      </label>

      <label>{t(loc, "prefs.fontSize")}
        <div className="prefs-range">
          <input type="range" min={11} max={18} step={1} aria-label={t(loc, "prefs.fontSize")}
            value={prefs.fontSize} onChange={(e) => onChange({ ...prefs, fontSize: clampFontSize(e.target.value) })} />
          <code>{prefs.fontSize} px</code>
        </div>
      </label>

      <label>{t(loc, "prefs.locale")}
        <select aria-label={t(loc, "prefs.locale")} value={prefs.locale}
          onChange={(e) => onChange({ ...prefs, locale: e.target.value as LocalePreference })}>
          <option value="tr">{t(loc, "prefs.localeTr")}</option>
          <option value="en">{t(loc, "prefs.localeEn")}</option>
        </select>
      </label>

      <label className="check-row">
        <input type="checkbox" checked={prefs.notifications}
          onChange={(e) => onChange({ ...prefs, notifications: e.target.checked })} />
        <span>
          <b>{t(loc, "prefs.notifications")}</b>
          <br /><small>{t(loc, "prefs.notificationsNote")}</small>
        </span>
      </label>
    </div>
    <footer className="review-actions">
      <button type="button" onClick={() => onChange({ ...DEFAULT_PREFS })}>{t(loc, "prefs.reset")}</button>
      <span className="review-actions-spacer" />
      <button className="primary" type="button" onClick={onClose}>{t(loc, "prefs.close")}</button>
    </footer>
  </dialog>;
}
