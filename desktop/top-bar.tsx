import { useEffect, useRef } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { ActivityBar } from "./ide-chrome.js";
import type { LocalePreference } from "./preferences.js";
import { t } from "./i18n.js";

function Mark() {
  return <svg className="brand-mark" viewBox="0 0 16 16" aria-hidden>
    <path d="M4 3v5c0 2.2 1.8 4 4 4" />
    <path d="M12 3v5c0 2.2-1.8 4-4 4" />
    <circle cx="4" cy="3" r="1.2" />
    <circle cx="12" cy="3" r="1.2" />
    <circle cx="8" cy="12" r="1.5" />
  </svg>;
}

/** Project switcher: open a folder, reopen a recent one, load a config file or return to the demo. */
function ProjectMenu({ state, api, disabled, guard, act }: {
  state: DesktopState;
  api: DesktopAPI;
  disabled: boolean;
  guard: () => boolean;
  act: (action: () => Promise<unknown>) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  const run = (action: () => Promise<unknown>) => {
    if (menu.current) menu.current.open = false;
    if (guard()) act(action);
  };
  const root = state.snapshot.project.workspaceRoot;
  const name = state.demo ? "Demo projesi" : root.split(/[\\/]/).pop();

  return <details className="project-menu" ref={menu}>
    <summary aria-label="Proje değiştir">
      <span className="project-label">
        <strong>{name}</strong>
        <small className={state.demo ? "" : "path"} title={root}>{state.demo ? "Örnek akış · model çağırmaz" : root}</small>
      </span>
      <span className="chevron" aria-hidden>▾</span>
    </summary>
    <div className="menu-panel" role="menu">
      <button role="menuitem" className="menu-primary" disabled={disabled} onClick={() => run(() => api.openFolder())}>
        <b>Klasör aç…</b><small>Herhangi bir proje klasörünü aç; Git deposu değilse başlatılır</small>
      </button>
      {!!state.recent.length && <div className="menu-label">Son projeler</div>}
      {state.recent.map((item) => <button role="menuitem" key={item.path} disabled={disabled || item.path.toLowerCase() === root.toLowerCase()}
        onClick={() => run(() => api.openRecent(item.path))}>
        <b>{item.name}</b><small>{item.path}</small>
      </button>)}
      <div className="menu-label">Diğer</div>
      <button role="menuitem" disabled={disabled} onClick={() => run(() => api.openConfig())}>
        <b>Config dosyası aç…</b><small>Görevleri hazır bir agentmesh.config.json dosyasından yükle</small>
      </button>
      <button role="menuitem" disabled={disabled || state.demo} onClick={() => run(() => api.openDemo())}>
        <b>Demo projesi</b><small>Gerçek model çağırmayan örnek akış</small>
      </button>
    </div>
  </details>;
}

export function TopBar({ state, api, pending, ready, blocked, guard, act, onStart, sidebar, panel, onSidebar, onPanel, onAgents, onPrefs, onSearch, onPalette, canSearch, agentsNeedAttention, locale = "tr" }: {
  state: DesktopState;
  api: DesktopAPI;
  pending: boolean;
  ready: boolean;
  blocked: boolean;
  guard: () => boolean;
  act: (action: () => Promise<unknown>) => void;
  onStart: () => void;
  sidebar: boolean;
  panel: boolean;
  onSidebar: () => void;
  onPanel: () => void;
  onAgents: () => void;
  onPrefs: () => void;
  onSearch: () => void;
  onPalette: () => void;
  canSearch: boolean;
  agentsNeedAttention: boolean;
  locale?: LocalePreference;
}) {
  const running = state.snapshot.tasks.filter((task) => task.status === "running").length;
  const sourceLabel = t(locale, `source.${state.source}` as const);
  return <header className="topbar">
    <div className="brand"><Mark /><span>agentmesh</span><span className="brand-version">v2.0</span></div>
    <span className="topbar-slash" aria-hidden>/</span>
    <ProjectMenu state={state} api={api} disabled={state.busy || pending} guard={guard} act={act} />
    <span className={`mode-tag ${state.source}`}>{sourceLabel}</span>
    <ActivityBar sidebar={sidebar} panel={panel} onSidebar={onSidebar} onPanel={onPanel}
      onAgents={onAgents} onPrefs={onPrefs} onSearch={onSearch} onPalette={onPalette} canSearch={canSearch}
      agentsNeedAttention={agentsNeedAttention} agentCount={state.agents.length} locale={locale} />
    <span className="topbar-divider" aria-hidden />
    <div className={`topbar-status ${state.busy ? "live" : ""}`} role="status">
      <span className="status-light" />
      {state.busy ? `${running} ${t(locale, "status.runningSuffix")}` : t(locale, "status.idle")}
    </div>
    <div className="run-actions">
      <button type="button" className={state.snapshot.project.settings?.fullMode ? "primary" : ""}
        aria-pressed={!!state.snapshot.project.settings?.fullMode} data-testid="full-mode"
        disabled={state.busy || state.planning || pending}
        title="Full Mode: araç izinleri, değişiklik onayı ve projeye uygulama otomatik. Çakışma ve başarısız testte durur."
        onClick={() => act(() => api.updateSettings({ ...state.snapshot.project.settings, fullMode: !state.snapshot.project.settings?.fullMode }))}>
        <span className="mode-dot" aria-hidden />
        {state.snapshot.project.settings?.fullMode ? t(locale, "run.fullModeOn") : t(locale, "run.fullModeOff")}
      </button>
      {state.busy && <button disabled={pending} onClick={() => act(() => api.cancel())}>{t(locale, "run.stop")}</button>}
      <button className="primary" data-testid="start" disabled={state.busy || !ready || pending || blocked} onClick={onStart}>
        {state.busy ? t(locale, "run.running") : t(locale, "run.start")}
      </button>
    </div>
  </header>;
}
