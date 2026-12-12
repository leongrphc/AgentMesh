import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TaskRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { budgetUsage } from "../src/core/budget.js";
import { blockingRoots, waitingOn } from "../src/core/task-deps.js";
import { formatCost, formatTokens } from "../src/desktop/event-text.js";
import { Icon } from "./icons.js";
import { t } from "./i18n.js";
import { laneStyle } from "./lanes.js";
import type { LocalePreference } from "./preferences.js";
import { stepIndex } from "./shortcuts.js";
import { groupTasks, STATUS_LABEL } from "./status.js";

type Act = (action: () => Promise<unknown>) => void;

/** Workspace switcher: open a folder, reopen a recent one, load a config file or return to the demo. */
function ProjectMenu({ state, api, disabled, guard, act, locale }: {
  state: DesktopState; api: DesktopAPI; disabled: boolean; guard: () => boolean; act: Act; locale: LocalePreference;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && menu.current) menu.current.open = false; };
    document.addEventListener("click", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", escape); };
  }, []);
  const run = (action: () => Promise<unknown>) => {
    if (menu.current) menu.current.open = false;
    if (guard()) act(action);
  };
  const root = state.snapshot.project.workspaceRoot;
  const name = state.demo ? "Demo projesi" : root.split(/[\\/]/).pop();

  return <details className="project-menu" ref={menu}>
    <summary aria-label="Proje değiştir" title={root}>
      <Icon.Logo />
      <span className="project-label">
        <strong>{name}</strong>
        <small>{state.demo ? "Örnek akış · model çağırmaz" : t(locale, `source.${state.source}` as const)}</small>
      </span>
      <Icon.Chevron />
    </summary>
    <div className="menu-panel" role="menu">
      <button role="menuitem" disabled={disabled} onClick={() => run(() => api.openFolder())}>
        <Icon.Folder /><span><b>Klasör aç…</b><small>Git deposu değilse başlatılır</small></span>
      </button>
      {!!state.recent.length && <div className="menu-label">Son projeler</div>}
      {state.recent.map((item) => <button role="menuitem" key={item.path} disabled={disabled || item.path.toLowerCase() === root.toLowerCase()}
        onClick={() => run(() => api.openRecent(item.path))}>
        <span className="menu-initial" aria-hidden>{item.name.slice(0, 1).toUpperCase()}</span>
        <span><b>{item.name}</b><small>{item.path}</small></span>
      </button>)}
      <div className="menu-label">Diğer</div>
      <button role="menuitem" disabled={disabled} onClick={() => run(() => api.openConfig())}>
        <Icon.Template /><span><b>Config dosyası aç…</b><small>agentmesh.config.json'dan görev yükle</small></span>
      </button>
      <button role="menuitem" disabled={disabled || state.demo} onClick={() => run(() => api.openDemo())}>
        <Icon.Sparkle /><span><b>Demo projesi</b><small>Gerçek model çağırmayan örnek akış</small></span>
      </button>
    </div>
  </details>;
}

type Filter = "all" | "mine-review" | "active" | "attention";
const FILTERS: Array<[Filter, string]> = [["all", "Tümü"], ["active", "Aktif"], ["mine-review", "İnceleme"], ["attention", "Hata"]];

function NavItem({ icon, label, count, onClick, testId, badge, disabled, active }: {
  icon: ReactNode; label: string; count?: number | string; onClick: () => void; testId?: string; badge?: boolean; disabled?: boolean; active?: boolean;
}) {
  return <button type="button" className={`nav-item ${active ? "on" : ""}`} data-testid={testId} disabled={disabled} onClick={onClick}>
    {icon}<span className="nav-label">{label}</span>
    {badge && <span className="badge" aria-label="Kontrol gerekli" />}
    {count !== undefined && count !== 0 && <span className="pill-count">{count}</span>}
  </button>;
}

export function Sidebar({ state, api, selected, pending, guard, act, onSelect, onCreate, onPlan, onPresets, onIntegration, onDag, onAgents, onPrefs, onStorage, onPalette, locale = "tr" }: {
  state: DesktopState;
  api: DesktopAPI;
  selected?: TaskRecord;
  pending: boolean;
  guard: () => boolean;
  act: Act;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPlan: () => void;
  onPresets: () => void;
  onIntegration: () => void;
  onDag: () => void;
  onAgents: () => void;
  onPrefs: () => void;
  onStorage: () => void;
  onPalette: () => void;
  locale?: LocalePreference;
}) {
  const { tasks } = state.snapshot;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ done: tasks.length > 8 });
  const asking = (task: TaskRecord) => state.permissions.some((request) => request.taskId === task.id);
  const review = tasks.filter((task) => task.status === "pending_review").length;
  const attention = tasks.filter((task) => ["failed", "blocked", "needs_review"].includes(task.status)).length;
  const retryable = tasks.filter((task) => task.status === "failed" || task.status === "blocked").length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === "active" && task.status !== "running" && task.status !== "pending") return false;
      if (filter === "mine-review" && task.status !== "pending_review") return false;
      if (filter === "attention" && !["failed", "blocked", "needs_review", "cancelled"].includes(task.status)) return false;
      if (q && !`${task.title} ${task.id} ${task.agentId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter, query, tasks]);
  const groups = groupTasks(visible);
  const disabled = state.busy || pending;

  const used = tasks.map((task) => task.usage).filter((usage) => !!usage);
  const settings = state.snapshot.project.settings;
  const { costUsd: cost, tokens: tokenTotal, level: budgetState } = budgetUsage(tasks, settings);

  return <aside className="sidebar" aria-label="Gezinme">
    <div className="sidebar-head">
      <ProjectMenu state={state} api={api} disabled={disabled} guard={guard} act={act} locale={locale} />
      <button type="button" className="icon-button new-task" data-testid="create-task" disabled={disabled} onClick={onCreate}
        title="Yeni görev (Ctrl+N)" aria-label="Yeni görev"><Icon.Plus /></button>
    </div>

    <button type="button" className="search-trigger" data-testid="command-palette" onClick={onPalette} aria-label={t(locale, "nav.commandPalette")}>
      <Icon.Search /><span>Ara veya komut çalıştır…</span><kbd>Ctrl K</kbd>
    </button>

    <nav className="nav" aria-label="Bölümler">
      <NavItem icon={<Icon.Inbox />} label="İnceleme" count={review} onClick={() => setFilter(filter === "mine-review" ? "all" : "mine-review")} active={filter === "mine-review"} />
      <NavItem icon={<Icon.Sparkle />} label="Hedefi planlat" testId="plan-tasks" disabled={disabled} onClick={onPlan} />
      <NavItem icon={<Icon.Template />} label="İş akışı şablonları" testId="workflow-presets" disabled={disabled} onClick={onPresets} />
      {!state.demo && <NavItem icon={<Icon.Branch />} label="Entegrasyon" count={state.integrationPending || undefined} onClick={onIntegration} />}
      <NavItem icon={<Icon.Graph />} label="Bağımlılık haritası" disabled={!tasks.length} onClick={onDag} />
      <NavItem icon={<Icon.Agents />} label={t(locale, "nav.agents")} testId="agent-center" count={state.agents.length}
        badge={!state.demo && state.agents.some((agent) => !state.health[agent.id])} onClick={onAgents} />
    </nav>

    <section className="task-section" aria-label="Görevler">
      <header className="section-head">
        <h2>{t(locale, "rail.title")}</h2>
        <span className="pill-count">{tasks.length}</span>
        {attention > 0 && <span className="section-alert" title="Dikkat gerektiren görevler">{attention} hata</span>}
      </header>
      {!!tasks.length && <div className="task-tools">
        <input type="search" value={query} aria-label="Görevlerde ara" placeholder="Filtrele…" onChange={(event) => setQuery(event.target.value)} />
        <div className="segmented" role="tablist" aria-label="Görev filtresi">
          {FILTERS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
      </div>}
      {filter === "attention" && retryable > 0 && <div className="filter-action">
        <button type="button" className="ghost small" data-testid="retry-failed" disabled={disabled}
          onClick={() => act(() => api.retryFailed())}><Icon.Play />Başarısızları yeniden sıraya al ({retryable})</button>
      </div>}
      <div className="task-list" onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".task-row")];
        const next = stepIndex(rows.length, rows.indexOf(document.activeElement as HTMLButtonElement), event.key);
        if (next === undefined) return;
        event.preventDefault();
        rows[next]!.focus();
        rows[next]!.click();
      }}>
        {!tasks.length && <div className="task-list-empty">
          <p>Henüz görev yok.</p>
          <button type="button" className="ghost small" disabled={disabled} onClick={onCreate}><Icon.Plus />Görev oluştur</button>
        </div>}
        {!!tasks.length && !visible.length && <p className="empty">Filtreyle eşleşen görev yok.</p>}
        {groups.map((group) => {
          const closed = !!collapsed[group.id] && !query;
          return <div className="task-group" key={group.id} data-group={group.id}>
            <button type="button" className="group-head" aria-expanded={!closed} onClick={() => setCollapsed((old) => ({ ...old, [group.id]: !closed }))}>
              <Icon.ChevronRight /><span>{group.label}</span><span className="group-count">{group.tasks.length}</span>
            </button>
            {!closed && group.tasks.map((task) => {
              const ask = asking(task);
              const roots = task.status === "blocked" ? blockingRoots(task, tasks) : [];
              const waits = task.status === "pending" ? waitingOn(task, tasks).length : 0;
              return <button key={task.id} type="button" style={laneStyle(state, task.agentId)}
                className={`task-row ${selected?.id === task.id ? "selected" : ""}`} onClick={() => onSelect(task.id)}
                aria-current={selected?.id === task.id ? "true" : undefined}>
                <span className={`stop ${ask ? "asking" : task.status}`} aria-hidden />
                <span className="task-title">
                  <strong>{task.title}</strong>
                  <small><span className="agent-name">@{task.agentId}</span>{roots.length ? <span className="waits blocked-root" title={`Engelleyen: ${roots.map((root) => root.title).join(", ")}`}>⊘ {roots.map((root) => root.title).join(", ")}</span>
                    : waits ? <span className="waits">{waits} bağımlılık bekliyor</span> : null}</small>
                </span>
                {ask && <span className="row-flag">İzin</span>}
                <span className={`status ${ask ? "asking" : task.status}`}>{ask ? t(locale, "task.asking") : STATUS_LABEL[task.status]}</span>
              </button>;
            })}
          </div>;
        })}
      </div>
    </section>

    <footer className="sidebar-foot">
      {!!state.agents.length && <ul className="agent-strip" aria-label="Ajanlar">
        {state.agents.map((agent) => {
          const working = tasks.some((task) => task.agentId === agent.id && task.status === "running");
          return <li key={agent.id} style={laneStyle(state, agent.id)} className={working ? "working" : ""}
            title={`${agent.id}${state.demo ? " · demo" : ` · ${[agent.provider, agent.model].filter(Boolean).join(" · ")}`}${working ? " · çalışıyor" : ""}`}>
            <span className="agent-dot" />{agent.id}
          </li>;
        })}
      </ul>}
      <div className="foot-row">
        <label className="parallel-control" title="Aynı anda çalışabilecek en fazla ajan">
          <span>Paralel</span>
          <select aria-label="Paralel ajan sayısı" value={state.maxParallel} disabled={disabled}
            onChange={(event) => act(() => api.setParallelism(Number(event.target.value)))}>
            {Array.from({ length: 8 }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1}</option>)}
          </select>
        </label>
        {(cost > 0 || tokenTotal > 0 || settings?.maxCostUsd !== undefined || settings?.maxTokens !== undefined) && <span
          className={`usage-meter ${budgetState === "ok" ? "" : budgetState}`} title="Bu projedeki tüm ajan çalışmalarının toplamı">
          {used.some((usage) => usage.costUsd !== undefined) || settings?.maxCostUsd !== undefined
            ? `${formatCost(cost)}${settings?.maxCostUsd !== undefined ? ` / ${formatCost(settings.maxCostUsd)}` : ""}`
            : `${formatTokens(tokenTotal)} tok`}
        </span>}
        <span className="foot-spacer" />
        <button type="button" className="icon-button" title="Depolama ve bakım" aria-label="Depolama ve bakım" onClick={onStorage}><Icon.Storage /></button>
        <button type="button" className="icon-button" data-testid="preferences-open" title={t(locale, "nav.prefs")} aria-label={t(locale, "nav.prefs")} onClick={onPrefs}><Icon.Settings /></button>
      </div>
    </footer>
  </aside>;
}
