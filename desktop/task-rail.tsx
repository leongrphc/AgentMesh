import { useMemo, useState } from "react";
import type { TaskRecord, TaskStatus } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { laneStyle } from "./lanes.js";
import type { LocalePreference } from "./preferences.js";
import { t } from "./i18n.js";

export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: "Sırada", running: "Çalışıyor", completed: "Tamamlandı", failed: "Başarısız", blocked: "Engellendi",
  pending_review: "İnceleme bekliyor", cancelled: "İptal edildi", needs_review: "Kontrol gerekli",
};

const STATUS_GLYPH: Record<TaskStatus, string> = {
  pending: "○", running: "●", completed: "✓", failed: "×", blocked: "×",
  pending_review: "◐", cancelled: "–", needs_review: "×",
};

type StatusFilter = "all" | "active" | "pending_review" | "pending" | "completed" | "attention";

export function TaskRail({ state, api, selected, pending, onSelect, onCreate, onPlan, onPresets, onIntegration, act, locale = "tr" }: {
  state: DesktopState;
  api: DesktopAPI;
  selected?: TaskRecord;
  pending: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onPlan: () => void;
  onPresets?: () => void;
  onIntegration?: () => void;
  act: (action: () => Promise<unknown>) => void;
  locale?: LocalePreference;
}) {
  const { tasks } = state.snapshot;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [agentFilter, setAgentFilter] = useState("all");
  const done = tasks.filter((task) => task.status === "completed").length;

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (agentFilter !== "all" && task.agentId !== agentFilter) return false;
      if (statusFilter === "active" && task.status !== "running" && !state.permissions.some((req) => req.taskId === task.id)) return false;
      if (statusFilter === "pending_review" && task.status !== "pending_review") return false;
      if (statusFilter === "pending" && task.status !== "pending") return false;
      if (statusFilter === "completed" && task.status !== "completed") return false;
      if (statusFilter === "attention" && !["failed", "blocked", "needs_review", "cancelled"].includes(task.status)) return false;
      if (q && !task.title.toLowerCase().includes(q) && !task.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [agentFilter, query, state.permissions, statusFilter, tasks]);

  const filtering = !!query.trim() || statusFilter !== "all" || agentFilter !== "all";

  return <aside className="task-rail pane" aria-label="Görevler">
    <header className="rail-heading">
      <div className="rail-title">
        <span className="pane-idx">01</span>
        <h2>{t(locale, "rail.title")}</h2>
        <small>{tasks.length ? (filtering ? `${filteredTasks.length}/${tasks.length}` : `${done}/${tasks.length}`) : "0"}</small>
      </div>
      <div className="rail-actions">
        {onPresets && <button className="small" data-testid="workflow-presets" disabled={state.busy || pending} onClick={onPresets} title="Hazır çoklu ajan iş akışı şablonları">Şablon</button>}
        <button className="small" data-testid="plan-tasks" disabled={state.busy || pending} onClick={onPlan} title="Bir hedefi ajan görevlere bölsün">{t(locale, "rail.plan")}</button>
        <button className="primary small" data-testid="create-task" disabled={state.busy || pending} onClick={onCreate}>{t(locale, "rail.newTask")}</button>
      </div>
    </header>

    {!!tasks.length && <div className="rail-meter" aria-hidden>
      {tasks.map((task) => <span key={task.id} className={`meter-cell ${task.status}`} style={laneStyle(state, task.agentId)} />)}
    </div>}

    {!!tasks.length && <div className="rail-filters">
      <input type="search" value={query} aria-label="Görevlerde ara" placeholder="Kuyrukta filtrele…"
        onChange={(event) => setQuery(event.target.value)} />
      <div className="rail-filters-row">
        <select aria-label="Duruma göre filtrele" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
          <option value="all">Tüm durumlar</option>
          <option value="active">Çalışıyor</option>
          <option value="pending_review">İnceleme bekliyor</option>
          <option value="pending">Sırada</option>
          <option value="completed">Tamamlandı</option>
          <option value="attention">Hata / Engelli</option>
        </select>
        <select aria-label="Ajana göre filtrele" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
          <option value="all">Tüm ajanlar</option>
          {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id}</option>)}
        </select>
        {filtering && <button type="button" title="Filtreyi sıfırla" aria-label="Filtreyi temizle"
          onClick={() => { setQuery(""); setStatusFilter("all"); setAgentFilter("all"); }}>×</button>}
      </div>
    </div>}

    <div className="task-list">
      {filtering && !filteredTasks.length && <div className="empty">Filtreyle eşleşen görev yok.</div>}
      {filteredTasks.map((task) => {
        const asking = state.permissions.some((request) => request.taskId === task.id);
        const waitsFor = task.dependsOn.map((id) => tasks.find((other) => other.id === id)?.title ?? id);
        return <button key={task.id} style={laneStyle(state, task.agentId)}
          className={`task-row ${selected?.id === task.id ? "selected" : ""}`} onClick={() => onSelect(task.id)}>
          <span className={`task-symbol stop ${asking ? "asking" : task.status}`} aria-hidden>
            {asking ? "!" : STATUS_GLYPH[task.status]}
          </span>
          <span className="task-title">
            <strong>{task.title}</strong>
            <small><span className="agent-name">@{task.agentId}</span>{waitsFor.length ? ` · ← ${waitsFor.join(", ")}` : ""}</small>
          </span>
          <span className={`status ${asking ? "asking" : task.status}`}>{asking ? t(locale, "task.asking") : t(locale, `task.${task.status}` as const)}</span>
        </button>;
      })}
      {!state.demo && !!tasks.length && <div className={`terminus ${state.integrationPending ? "waiting" : ""}`}>
        <span className="terminus-icon" aria-hidden>⎇</span>
        <span style={{ flex: 1 }}>
          <strong>{t(locale, "rail.integration")}</strong>
          <small>{state.integrationPending ? `${state.integrationPending} ${t(locale, "rail.integrationSuffix")}` : t(locale, "rail.integrationUpToDate")}</small>
        </span>
        {onIntegration && <button type="button" className="small" onClick={onIntegration} title="Entegrasyon geçmişi ve PR özeti">Geçmiş</button>}
      </div>}
    </div>

    <footer className="rail-foot">
      <ul className="agent-list" aria-label="Ajan hatları">
        {state.agents.map((agent) => {
          const working = tasks.some((task) => task.agentId === agent.id && task.status === "running");
          const profile = agent.codexHome && state.codexProfiles.find((item) => item.path === agent.codexHome)?.name;
          return <li className="agent" key={agent.id} style={laneStyle(state, agent.id)}>
            <span className={`agent-line ${working ? "active" : ""}`} />
            <strong>{agent.id}</strong>
            <small>{state.demo ? "demo" : [agent.provider, profile, agent.model].filter(Boolean).join(" · ")}</small>
          </li>;
        })}
      </ul>
      <label className="parallel-control">{t(locale, "rail.maxConcurrent")}
        <select aria-label="Paralel ajan sayısı" value={state.maxParallel} disabled={state.busy || pending}
          onChange={(event) => act(() => api.setParallelism(Number(event.target.value)))}>
          {Array.from({ length: 8 }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1} {t(locale, "rail.agentUnit")}</option>)}
        </select>
      </label>
    </footer>
  </aside>;
}
