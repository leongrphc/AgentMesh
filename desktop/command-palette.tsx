import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import { Keys } from "./shortcut-help.js";
import "./styles/dialogs.css";

export type PaletteMode = "commands" | "files";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  /** Keys shown as badges, e.g. ["Ctrl", "N"]. */
  shortcut?: string[];
  disabled?: boolean;
  run: () => void;
}

export function CommandPalette({ state, api, taskId, initialMode, actions, onSelectTask, onOpenFile, onClose, locale = "tr" }: {
  state: DesktopState;
  locale?: LocalePreference;
  api: DesktopAPI;
  taskId?: string;
  initialMode: PaletteMode;
  actions: PaletteAction[];
  onSelectTask: (id: string) => void;
  onOpenFile: (path: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<PaletteMode>(initialMode);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [fileError, setFileError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (mode !== "files" || !taskId) return;
    let live = true;
    setLoadingFiles(true);
    setFileError("");
    api.listAllFiles(taskId).then(
      (list) => { if (live) setFiles(list); },
      (e) => { if (live) setFileError(e instanceof Error ? e.message : String(e)); },
    ).finally(() => { if (live) setLoadingFiles(false); });
    return () => { live = false; };
  }, [api, mode, taskId]);

  const trimmed = query.startsWith(">") && mode === "files"
    ? query.slice(1).trim().toLowerCase()
    : query.trim().toLowerCase();

  const effectiveMode: PaletteMode = query.startsWith(">") ? "commands" : mode;

  const items = useMemo(() => {
    if (effectiveMode === "files") {
      return files
        .filter((path) => !trimmed || path.toLowerCase().includes(trimmed))
        .slice(0, 120)
        .map((path) => ({
          id: `file:${path}`,
          title: path.split("/").pop() ?? path,
          subtitle: path,
          meta: t(locale, "palette.file"),
          keys: undefined as string[] | undefined,
          run: () => { onOpenFile(path); onClose(); },
        }));
    }
    const actionEntries = actions
      .filter((action) => !action.disabled)
      .map((action) => ({
        id: action.id,
        title: action.label,
        subtitle: action.hint,
        meta: "",
        keys: action.shortcut,
        run: () => { onClose(); action.run(); },
      }));
    const taskEntries = state.snapshot.tasks.map((task) => ({
      id: `task:${task.id}`,
      title: t(locale, "palette.goToTask").replace("{title}", task.title),
      subtitle: `@${task.agentId} · ${task.id}`,
      meta: t(locale, `task.${task.status}`),
      keys: undefined as string[] | undefined,
      run: () => { onSelectTask(task.id); onClose(); },
    }));
    const all = [...actionEntries, ...taskEntries];
    if (!trimmed) return all.slice(0, 60);
    return all
      .filter((item) => item.title.toLowerCase().includes(trimmed) || (item.subtitle ?? "").toLowerCase().includes(trimmed))
      .slice(0, 60);
  }, [actions, effectiveMode, files, locale, onClose, onOpenFile, onSelectTask, state.snapshot.tasks, trimmed]);

  useEffect(() => { setCursor(0); }, [trimmed, effectiveMode]);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (items.length) setCursor((prev) => (prev + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length) setCursor((prev) => (prev - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && items[cursor]) {
      event.preventDefault();
      items[cursor]!.run();
    }
  }

  return <dialog className="palette-dialog" ref={dialog} aria-label={t(locale, "palette.label")}
    onCancel={onClose} onKeyDown={onKeyDown}>
    <div className="palette-head">
      <span className="palette-prefix" aria-hidden>{effectiveMode === "commands" ? ">" : "⌘"}</span>
      <input ref={inputRef} value={query}
        placeholder={t(locale, effectiveMode === "commands" ? "palette.placeholderCommands" : "palette.placeholderFiles")}
        aria-label={t(locale, "palette.search")}
        onChange={(e) => setQuery(e.target.value)} />
      <div className="palette-tabs">
        <button type="button" className={mode === "commands" ? "on" : ""} onClick={() => setMode("commands")}>{t(locale, "palette.commands")}</button>
        <button type="button" className={mode === "files" ? "on" : ""} disabled={!taskId} onClick={() => setMode("files")}>{t(locale, "palette.files")}</button>
      </div>
    </div>
    {fileError && <p className="file-error" role="alert">{fileError}</p>}
    <ul className="palette-list" role="listbox">
      {mode === "files" && loadingFiles && <li className="empty">{t(locale, "palette.scanning")}</li>}
      {!loadingFiles && !items.length && <li className="empty">{t(locale, "palette.noMatch")}</li>}
      {items.map((item, idx) => <li key={item.id} role="option" aria-selected={idx === cursor}>
        <button type="button" className={`palette-item ${idx === cursor ? "active" : ""}`}
          onMouseEnter={() => setCursor(idx)} onClick={item.run}>
          <span className="palette-item-main">
            <strong>{item.title}</strong>
            {item.subtitle && <small>{item.subtitle}</small>}
          </span>
          {item.keys?.length ? <Keys keys={item.keys} /> : item.meta && <span className="palette-item-meta">{item.meta}</span>}
        </button>
      </li>)}
    </ul>
  </dialog>;
}
