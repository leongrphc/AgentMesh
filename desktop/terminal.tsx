import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import type { DesktopAPI } from "../src/desktop/contracts.js";
import type { TerminalInfo } from "../src/desktop/terminals.js";
import { clampFontSize, isLightThemeActive, type LocalePreference } from "./preferences.js";
import { t as tr } from "./i18n.js";
import "@xterm/xterm/css/xterm.css";

const DARK_TERM_THEME = {
  background: "#0f0f13",
  foreground: "#ececef",
  cursor: "#7a76ff",
  cursorAccent: "#0f0f13",
  selectionBackground: "#7a76ff38",
  black: "#1b1b21",
  red: "#ef6b6b",
  green: "#4cc38a",
  yellow: "#e6b450",
  blue: "#69a7f2",
  magenta: "#d17ad4",
  cyan: "#3fb8c9",
  white: "#a3a3ad",
  brightBlack: "#6f6f7a",
  brightRed: "#ea7f77",
  brightGreen: "#78c998",
  brightYellow: "#e3b65f",
  brightBlue: "#93b5f9",
  brightMagenta: "#c7a4c0",
  brightCyan: "#74c5cf",
  brightWhite: "#ececef",
};

const LIGHT_TERM_THEME = {
  background: "#ffffff",
  foreground: "#18181d",
  cursor: "#5e5ae6",
  cursorAccent: "#ffffff",
  selectionBackground: "#5e5ae62e",
  black: "#18181d",
  red: "#bf362c",
  green: "#1f7a49",
  yellow: "#9a6508",
  blue: "#2d62a3",
  magenta: "#7c4d8a",
  cyan: "#0f7f91",
  white: "#55555f",
  brightBlack: "#8a8a94",
  brightRed: "#cf493f",
  brightGreen: "#2b915a",
  brightYellow: "#b07610",
  brightBlue: "#3b74ba",
  brightMagenta: "#915da0",
  brightCyan: "#1792a6",
  brightWhite: "#18181d",
};

export function TerminalView({ info, api, visible, autoFocus = false, locale = "tr" }: { info: TerminalInfo; api: DesktopAPI; visible: boolean; autoFocus?: boolean; locale?: LocalePreference }) {
  const host = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    const lightMedia = window.matchMedia("(prefers-color-scheme: light)");
    const termFontSize = () => clampFontSize(Number.parseInt(document.documentElement.style.getPropertyValue("--editor-font-size"), 10) || 13);
    const terminal = new Terminal({
      fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
      fontSize: termFontSize(),
      lineHeight: 1.35,
      cursorStyle: "bar",
      scrollback: 2000,
      theme: isLightThemeActive() ? LIGHT_TERM_THEME : DARK_TERM_THEME,
      allowProposedApi: false,
    });
    const fit = new FitAddon(); fitRef.current = fit;
    const onPrefsChange = () => {
      terminal.options.theme = isLightThemeActive() ? LIGHT_TERM_THEME : DARK_TERM_THEME;
      const nextSize = termFontSize();
      if (terminal.options.fontSize !== nextSize) {
        terminal.options.fontSize = nextSize;
        if (host.current?.clientWidth) fit.fit();
      }
    };
    lightMedia.addEventListener("change", onPrefsChange);
    window.addEventListener("agentmesh:prefs-changed", onPrefsChange);
    terminal.loadAddon(fit); terminal.open(host.current!);
    if (autoFocus) terminal.focus();
    let live = true, offset = 0;
    let timer: ReturnType<typeof setTimeout>;
    const fail = (e: unknown) => { if (live) setError(String(e)); };
    let writes = Promise.resolve();
    const input = terminal.onData((data) => {
      for (let start = 0; start < data.length; start += 8192) {
        const chunk = data.slice(start, start + 8192);
        writes = writes.then(() => api.terminalWrite(info.id, chunk)).catch(fail);
      }
    });
    const resize = terminal.onResize(({ cols, rows }) => { void api.terminalResize(info.id, cols, rows).catch(fail); });
    const observer = new ResizeObserver(() => { if (host.current?.clientWidth) fit.fit(); });
    observer.observe(host.current!);
    async function poll() {
      try {
        const result = await api.terminalRead(info.id, offset);
        if (!live) return;
        if (result.truncated) terminal.write(`\r\n${tr(locale, "term.truncated")}\r\n`);
        if (result.data) await new Promise<void>((resolve) => terminal.write(result.data, resolve));
        offset = result.offset;
        if (host.current) host.current.dataset.outputOffset = String(offset);
        if (!live) return;
        if (result.exitCode !== undefined) {
          terminal.write(`\r\n${tr(locale, "term.exited").replace("{code}", String(result.exitCode))}\r\n`);
          terminal.options.disableStdin = true;
        } else timer = setTimeout(() => { void poll(); }, 100);
      } catch (e) { fail(e); }
    }
    void poll();
    return () => { live = false; clearTimeout(timer); lightMedia.removeEventListener("change", onPrefsChange); window.removeEventListener("agentmesh:prefs-changed", onPrefsChange); observer.disconnect(); input.dispose(); resize.dispose(); terminal.dispose(); fitRef.current = undefined; };
  }, [api, info.id, autoFocus]);
  useEffect(() => { if (visible) fitRef.current?.fit(); }, [visible]);
  return <div hidden={!visible}><div className="terminal-screen" ref={host} />{error && <p role="alert" className="task-error">{error}</p>}</div>;
}

export function TerminalPanel({ api, taskId, available, busy, open: expanded = true, onToggle, locale = "tr" }: {
  locale?: LocalePreference;
  api: DesktopAPI; taskId?: string; available: boolean; busy: boolean; open?: boolean; onToggle?: () => void;
}) {
  const [tabs, setTabs] = useState<TerminalInfo[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function open() {
    setPending(true); setError("");
    try { const info = await api.terminalOpen(taskId!, 100, 24); setTabs((old) => [...old, info]); setSelected(info.id); }
    catch (e) { setError(String(e)); } finally { setPending(false); }
  }
  async function close(id: string) {
    setError("");
    try { await api.terminalClose(id); setTabs((old) => old.filter((t) => t.id !== id)); }
    catch (e) { setError(String(e)); }
  }
  const active = tabs.some((t) => t.id === selected) ? selected : tabs[0]?.id;
  return <section className="terminal-panel" aria-label={tr(locale, "term.label")}>
    <div className="section-heading">
      {onToggle && <button type="button" className="icon-button" aria-expanded={expanded} aria-label={tr(locale, expanded ? "term.collapse" : "term.expand")} title="Terminal (Ctrl+J)" onClick={onToggle}>
        <svg viewBox="0 0 24 24" aria-hidden className="icon small-icon" style={{ transform: expanded ? "none" : "rotate(180deg)" }}><path d="m8 10 4 4 4-4" /></svg>
      </button>}
      <h2>Terminal</h2>
      <div className="terminal-tabs" role="tablist" aria-label={tr(locale, "term.tabs")}>{tabs.map((info) => <div key={info.id} data-terminal-id={info.id} className={active === info.id ? "on" : ""}><button role="tab" aria-selected={active === info.id} onClick={() => setSelected(info.id)} title={info.cwd}>{info.taskId}</button><button aria-label={tr(locale, "term.close").replace("{task}", info.taskId)} data-testid="terminal-close" onClick={() => void close(info.id)}>×</button></div>)}</div>
      <span className="terminal-count">{tabs.length} / 4</span>
      <button type="button" className="small" data-testid="terminal-open" disabled={!taskId || !available || busy || pending || tabs.length >= 4}
        title={tr(locale, available ? "term.openTitle" : "term.needWorktree")}
        onClick={() => { if (!expanded) onToggle?.(); void open(); }}>{tr(locale, "term.new")}</button>
    </div>
    <div className="terminal-body" hidden={!expanded}>
      {error && <p className="task-error" role="alert">{error}</p>}
      {tabs.map((info) => <TerminalView key={info.id} info={info} api={api} visible={active === info.id} locale={locale} />)}
      {!tabs.length && <div className="empty"><b>{tr(locale, "term.off")}</b><p>{tr(locale, available ? "term.offHint" : "term.offNeed")}</p></div>}
      {tabs.find((t) => t.id === active) && <code className="terminal-cwd">{tabs.find((t) => t.id === active)!.cwd}</code>}
    </div>
  </section>;
}
