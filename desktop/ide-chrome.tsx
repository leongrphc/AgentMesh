import type { ReactNode } from "react";
import type { DesktopState } from "../src/desktop/contracts.js";
import { laneStyle } from "./lanes.js";
import { formatCost, formatTokens } from "../src/desktop/event-text.js";

function Icon({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 24 24" aria-hidden className="icon">{children}</svg>;
}

/** Compact top-bar view switches and agent center trigger. */
export function ActivityBar({ sidebar, panel, onSidebar, onPanel, onAgents, agentsNeedAttention, agentCount }: {
  sidebar: boolean;
  panel: boolean;
  onSidebar: () => void;
  onPanel: () => void;
  onAgents: () => void;
  agentsNeedAttention: boolean;
  agentCount?: number;
}) {
  return <nav className="view-controls" aria-label="Görünümler">
    <button type="button" className={sidebar ? "on" : ""} aria-pressed={sidebar} title="Görevler (Ctrl+B)" aria-label="Görevler paneli" onClick={onSidebar}>
      <Icon><path d="M5 4v16" /><circle cx="5" cy="7.5" r="1.75" /><circle cx="5" cy="16.5" r="1.75" /><path d="M10 7.5h9M10 12h6M10 16.5h9" /></Icon>
      <span>Görevler</span><kbd>^B</kbd>
    </button>
    <button type="button" className={panel ? "on" : ""} aria-pressed={panel} title="Terminal (Ctrl+J)" aria-label="Alt panel" onClick={onPanel}>
      <Icon><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M3.5 13.5h17M7 16.5h4.5" /></Icon>
      <span>Terminal</span><kbd>^J</kbd>
    </button>
    <button type="button" data-testid="agent-center" title="Ajanlar ve bağlantılar" aria-label="Ajanlar" onClick={onAgents}>
      <Icon><circle cx="9" cy="8.5" r="2.75" /><path d="M4 18.5c.7-2.9 2.6-4.5 5-4.5s4.3 1.6 5 4.5" /><path d="M15.8 6a2.7 2.7 0 0 1 0 5M17.2 14.4c1.5.7 2.5 2.1 2.8 4.1" /></Icon>
      <span>Ajanlar</span>
      {agentCount !== undefined && <span className="pill-count">{agentCount}</span>}
      {agentsNeedAttention && <span className="badge" aria-label="Kontrol edilmemiş bağlantı" />}
    </button>
  </nav>;
}

/** Bottom strip with the facts worth a glance: activity, integration branch, agent lines, parallelism. */
export function StatusBar({ state }: { state: DesktopState }) {
  const running = state.snapshot.tasks.filter((task) => task.status === "running");
  const review = state.snapshot.tasks.filter((task) => task.status === "pending_review").length;
  return <footer className="status-bar" role="status">
    <span className={`sb-item ${state.busy ? "live" : ""}`}><span className="status-light" />{state.busy ? `${running.length} ajan çalışıyor` : "Boşta"}</span>
    {state.integrationBranch && <span className="sb-item" title="Onaylı işlerin toplandığı dal">
      <svg viewBox="0 0 24 24" aria-hidden className="icon small-icon"><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="9" r="2" /><path d="M6 7v10M18 11c0 4-6 3-12 6" /></svg>
      <code>{state.integrationBranch}</code>
      {state.integrationPending > 0 && <b className="sb-pending">{state.integrationPending} uygulanmayı bekliyor</b>}
    </span>}
    {review > 0 && <span className="sb-item sb-review">{review} inceleme bekliyor</span>}
    <span className="sb-spacer" />
    {state.agents.map((agent) => <span key={agent.id} className="sb-item sb-agent" style={laneStyle(state, agent.id)}
      title={running.some((task) => task.agentId === agent.id) ? `${agent.id} çalışıyor` : agent.id}>
      <span className={`sb-line ${running.some((task) => task.agentId === agent.id) ? "active" : ""}`} />{agent.id}
    </span>)}
    {(() => {
      const used = state.snapshot.tasks.map((task) => task.usage).filter((usage) => !!usage);
      if (!used.length) return null;
      const cost = used.reduce((sum, usage) => sum + (usage.costUsd ?? 0), 0);
      const tokens = used.reduce((sum, usage) => sum + (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0), 0);
      return <span className="sb-item" title="Bu projedeki tüm ajan çalışmalarının toplamı">
        {used.some((usage) => usage.costUsd !== undefined) ? formatCost(cost) : null}
        {tokens ? ` ${formatTokens(tokens)} token` : null}
      </span>;
    })()}
    <span className="sb-item">En fazla {state.maxParallel} paralel</span>
    {state.uncommittedChanges && <span className="sb-item sb-warn">Commit edilmemiş değişiklik</span>}
    <span className="sb-item sb-keys" aria-hidden><kbd>^B</kbd> kuyruk · <kbd>^J</kbd> terminal</span>
  </footer>;
}
