import { useEffect, useRef, type ReactNode } from "react";
import { SHORTCUTS, shortcutKeys } from "./shortcuts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

const GROUP_KEY = { "Genel": "shortcutGroup.general", "Görünüm": "shortcutGroup.view", "Görevler": "shortcutGroup.tasks" } as const;
import "./styles/dialogs.css";

export function Keys({ keys }: { keys: string[] }) {
  return <span className="keys">{keys.map((key) => <kbd key={key}>{key}</kbd>)}</span>;
}

export function ShortcutHelp({ onClose, locale = "tr" }: { onClose: () => void; locale?: LocalePreference }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const groups = [...new Set(SHORTCUTS.map((item) => item.group))];
  return <dialog className="review-dialog shortcut-dialog" ref={dialog} aria-labelledby="shortcut-title" onCancel={onClose}
    onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(locale, "help.eyebrow")}</div>
        <h2 id="shortcut-title">{t(locale, "help.title")}</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(locale, "help.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content shortcut-list">
      {groups.map((group) => <section key={group} aria-label={t(locale, GROUP_KEY[group])}>
        <h3>{t(locale, GROUP_KEY[group])}</h3>
        <dl>{SHORTCUTS.filter((item) => item.group === group).map((item) => <div key={item.id}>
          <dt>{t(locale, `shortcut.${item.id}`)}</dt><dd><Keys keys={shortcutKeys(item.id)} /></dd>
        </div>)}</dl>
      </section>)}
      <p className="form-help">{t(locale, "help.paletteHint").split(/(\{up\}|\{down\}|\{enter\}|\{gt\})/).map((part, index) => ({ "{up}": <kbd key={index}>↑</kbd>, "{down}": <kbd key={index}>↓</kbd>, "{enter}": <kbd key={index}>Enter</kbd>, "{gt}": <kbd key={index}>&gt;</kbd> } as Record<string, ReactNode>)[part] ?? part)}</p>
    </div>
  </dialog>;
}
