import type { ReactNode } from "react";
import type { DesktopState } from "../src/desktop/contracts.js";
import { laneStyle } from "./lanes.js";
import { formatCost, formatTokens } from "../src/desktop/event-text.js";
import type { LocalePreference } from "./preferences.js";
import { t } from "./i18n.js";

function Icon({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 24 24" aria-hidden className="icon">{children}</svg>;
}

export function ActivityBar({ sidebar, panel, onSidebar, onPanel, onAgents, onPrefs, onSearch, onPalette, canSearch, agentsNeedAttention, agentCount, locale = "tr" }: {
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
  agentCount?: number;
  locale?: LocalePreference;
}) {
  return <nav className="view-controls" aria-label="Görünümler">
    <button type="button" className={sidebar ? "on" : ""} aria-pressed={sidebar} title={`${t(locale, "nav.tasks")} (Ctrl+B)`} aria-label="Görevler paneli" onClick={onSidebar}>
      <Icon><path d="M5 4v16" /><circle cx="5" cy="7.5" r="1.75" /><circle cx="5" cy="16.5" r="1.75" /><path d="M10 7.5h9M10 12h6M10 16.5h9" /></Icon>
      <span>{t(locale, "nav.tasks")}</span><kbd>^B</kbd>
    </button>
    <button type="button" className={panel ? "on" : ""} aria-pressed={panel} title={`${t(locale, "nav.terminal")} (Ctrl+J)`} aria-label="Alt panel" onClick={onPanel}>
      <Icon><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M3.5 13.5h17M7 16.5h4.5" /></Icon>
      <span>{t(locale, "nav.terminal")}</span><kbd>^J</kbd>
    </button>
    <button type="button" data-testid="worktree-search" disabled={!canSearch} title="Çalışma alanında ara (Ctrl+Shift+F)" aria-label="Çalışma alanında ara" onClick={onSearch}>
      <Icon><circle cx="11" cy="11" r="6" /><path d="m20 20-4.2-4.2" /></Icon>
    </button>
    <button type="button" data-testid="command-palette" title={`${t(locale, "nav.commandPalette")} (Ctrl+K)`} aria-label={t(locale, "nav.commandPalette")} onClick={onPalette}>
      <Icon><path d="M7 8l4 4-4 4M13 16h5" /></Icon>
      <kbd>^K</kbd>
    </button>
    <button type="button" data-testid="agent-center" title={t(locale, "nav.agents")} aria-label={t(locale, "nav.agents")} onClick={onAgents}>
      <Icon><circle cx="9" cy="8.5" r="2.75" /><path d="M4 18.5c.7-2.9 2.6-4.5 5-4.5s4.3 1.6 5 4.5" /><path d="M15.8 6a2.7 2.7 0 0 1 0 5M17.2 14.4c1.5.7 2.5 2.1 2.8 4.1" /></Icon>
      <span>{t(locale, "nav.agents")}</span>
      {agentCount !== undefined && <span className="pill-count">{agentCount}</span>}
      {agentsNeedAttention && <span className="badge" aria-label="Kontrol edilmemiş bağlantı" />}
    </button>
    <button type="button" data-testid="preferences-open" title={t(locale, "nav.prefs")} aria-label={t(locale, "nav.prefs")} onClick={onPrefs}>
      <Icon><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" /><circle cx="15" cy="7" r="1.8" /><circle cx="9" cy="12" r="1.8" /><circle cx="17" cy="17" r="1.8" /></Icon>
    </button>
  </nav>;
}

export function StatusBar({ state, locale = "tr" }: { state: DesktopState; locale?: LocalePreference }) {
  const running = state.snapshot.tasks.filter((task) => task.status === "running");
  const review = state.snapshot.tasks.filter((task) => task.status === "pending_review").length;
  return <footer className="status-bar" role="status">
    <span className={`sb-item ${state.busy ? "live" : ""}`}><span className="status-light" />{state.busy ? `${running.length} ${t(locale, "status.runningSuffix")}` : t(locale, "status.idle")}</span>
    {state.integrationBranch && <span className="sb-item" title="Onaylı işlerin toplandığı dal">
      <svg viewBox="0 0 24 24" aria-hidden className="icon small-icon"><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="9" r="2" /><path d="M6 7v10M18 11c0 4-6 3-12 6" /></svg>
      <code>{state.integrationBranch}</code>
      {state.integrationPending > 0 && <b className="sb-pending">{state.integrationPending} {t(locale, "status.integrationWaiting")}</b>}
    </span>}
    {review > 0 && <span className="sb-item sb-review">{review} {t(locale, "status.reviewWaiting")}</span>}
    <span className="sb-spacer" />
    {state.agents.map((agent) => <span key={agent.id} className="sb-item sb-agent" style={laneStyle(state, agent.id)}
      title={running.some((task) => task.agentId === agent.id) ? `${agent.id} çalışıyor` : agent.id}>
      <span className={`sb-line ${running.some((task) => task.agentId === agent.id) ? "active" : ""}`} />{agent.id}
    </span>)}
    {(() => {
      const used = state.snapshot.tasks.map((task) => task.usage).filter((usage) => !!usage);
      const settings = state.snapshot.project.settings;
      const cost = used.reduce((sum, usage) => sum + (usage.costUsd ?? 0), 0);
      const tokens = used.reduce((sum, usage) => sum + (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0), 0);
      const maxCost = settings?.maxCostUsd;
      const maxTokens = settings?.maxTokens;
      if (!used.length && maxCost === undefined && maxTokens === undefined) return null;
      const costRatio = maxCost ? cost / maxCost : 0;
      const tokenRatio = maxTokens ? tokens / maxTokens : 0;
      const peak = Math.max(costRatio, tokenRatio);
      const cls = peak >= 1 ? "sb-danger" : peak >= 0.8 ? "sb-warn" : "";
      const hasCost = used.some((usage) => usage.costUsd !== undefined) || maxCost !== undefined;
      return <span className={`sb-item ${cls}`} title="Bu projedeki tüm ajan çalışmalarının toplamı">
        {hasCost ? `${formatCost(cost)}${maxCost !== undefined ? ` / ${formatCost(maxCost)}` : ""}` : null}
        {(tokens || maxTokens !== undefined) ? ` ${formatTokens(tokens)}${maxTokens !== undefined ? ` / ${formatTokens(maxTokens)}` : ""} token` : null}
      </span>;
    })()}
    <span className="sb-item">{t(locale, "status.maxParallel")} {state.maxParallel} {t(locale, "status.parallelUnit")}</span>
    {state.uncommittedChanges && <span className="sb-item sb-warn">{t(locale, "status.uncommitted")}</span>}
    <span className="sb-item sb-keys" aria-hidden><kbd>^K</kbd> komut · <kbd>^P</kbd> dosya · <kbd>^B</kbd> {t(locale, "status.keysHint")} · <kbd>^J</kbd> terminal</span>
  </footer>;
}
