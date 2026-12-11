import { useEffect, useRef } from "react";
import { SHORTCUTS, shortcutKeys } from "./shortcuts.js";
import "./styles/dialogs.css";

export function Keys({ keys }: { keys: string[] }) {
  return <span className="keys">{keys.map((key) => <kbd key={key}>{key}</kbd>)}</span>;
}

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const groups = [...new Set(SHORTCUTS.map((item) => item.group))];
  return <dialog className="review-dialog shortcut-dialog" ref={dialog} aria-labelledby="shortcut-title" onCancel={onClose}
    onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
    <header className="review-header">
      <div>
        <div className="eyebrow">Klavye</div>
        <h2 id="shortcut-title">Kısayollar</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label="Kapat" onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content shortcut-list">
      {groups.map((group) => <section key={group} aria-label={group}>
        <h3>{group}</h3>
        <dl>{SHORTCUTS.filter((item) => item.group === group).map((item) => <div key={item.id}>
          <dt>{item.label}</dt><dd><Keys keys={shortcutKeys(item.id)} /></dd>
        </div>)}</dl>
      </section>)}
      <p className="form-help">Komut paletinde <kbd>↑</kbd> <kbd>↓</kbd> ile gezinip <kbd>Enter</kbd> ile çalıştırın; <kbd>&gt;</kbd> dosya modunda komutlara geçer.</p>
    </div>
  </dialog>;
}
