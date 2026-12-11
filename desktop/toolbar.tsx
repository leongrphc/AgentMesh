import type { TaskRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { Icon } from "./icons.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

/** Top of the main column: where you are, and the controls that run the whole project. */
export function Toolbar({ state, api, task, pending, ready, blocked, act, onStart, onToggleSidebar, onSearch, locale = "tr" }: {
  state: DesktopState;
  api: DesktopAPI;
  task?: TaskRecord;
  pending: boolean;
  ready: boolean;
  blocked: boolean;
  act: (action: () => Promise<unknown>) => void;
  onStart: () => void;
  onToggleSidebar: () => void;
  onSearch: () => void;
  locale?: LocalePreference;
}) {
  const running = state.snapshot.tasks.filter((item) => item.status === "running").length;
  const fullMode = !!state.snapshot.project.settings?.fullMode;
  const project = state.demo ? "Demo projesi" : state.snapshot.project.workspaceRoot.split(/[\\/]/).pop();
  return <header className="toolbar">
    <button type="button" className="icon-button" title="Kenar çubuğu (Ctrl+B)" aria-label="Kenar çubuğunu aç/kapat" onClick={onToggleSidebar}><Icon.Sidebar /></button>
    <nav className="crumbs" aria-label="Konum">
      <span>{project}</span>
      <Icon.ChevronRight />
      <span className={task ? "" : "current"}>{t(locale, "nav.tasks")}</span>
      {task && <><Icon.ChevronRight /><span className="current" title={task.title}>{task.title}</span></>}
    </nav>
    {state.demo && <span className="tag">Demo</span>}

    <div className="toolbar-actions">
      <span className={`run-state ${state.busy ? "live" : ""}`} role="status">
        <span className="run-dot" />
        {state.busy ? `${running} ${t(locale, "status.runningSuffix")}` : t(locale, "status.idle")}
      </span>
      <button type="button" className="icon-button" data-testid="worktree-search" disabled={!task} onClick={onSearch}
        title="Çalışma alanında ara (Ctrl+Shift+F)" aria-label="Çalışma alanında ara"><Icon.Search /></button>
      <button type="button" className={`switch ${fullMode ? "on" : ""}`} role="switch" aria-checked={fullMode} aria-pressed={fullMode} data-testid="full-mode"
        disabled={state.busy || state.planning || pending}
        title="Full Mode: araç izinleri, değişiklik onayı ve projeye uygulama otomatik. Çakışma ve başarısız testte durur."
        onClick={() => act(() => api.updateSettings({ ...state.snapshot.project.settings, fullMode: !fullMode }))}>
        <span className="switch-track"><span className="switch-thumb" /></span>
        <span>{fullMode ? t(locale, "run.fullModeOn") : t(locale, "run.fullModeOff")}</span>
      </button>
      {state.busy && <button type="button" disabled={pending} onClick={() => act(() => api.cancel())}><Icon.Stop />{t(locale, "run.stop")}</button>}
      <button type="button" className="primary" data-testid="start" disabled={state.busy || !ready || pending || blocked} onClick={onStart}>
        {state.busy ? <span className="spinner" aria-hidden /> : <Icon.Play />}
        {state.busy ? t(locale, "run.running") : t(locale, "run.start")}
      </button>
    </div>
  </header>;
}
