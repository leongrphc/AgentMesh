import { useState } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { ContextPanel } from "./context-panel.js";
import { taskLaneStyle } from "./lanes.js";
import { SafeMarkdown } from "./markdown.js";
import { Messages } from "./messages.js";
import type { LocalePreference } from "./preferences.js";
import { activityText, t } from "./i18n.js";

type Tab = "events" | "context" | "messages";

export function Activity({ state, api, taskId, tab, onTab, locale = "tr" }: {
  state: DesktopState;
  api: DesktopAPI;
  taskId?: string;
  tab: Tab;
  onTab: (tab: Tab) => void;
  locale?: LocalePreference;
}) {
  const [selectedOnly, setSelectedOnly] = useState(!!taskId);
  const { project, context } = state.snapshot;
  const events = [...state.events].reverse().filter((event) => !selectedOnly || event.taskId === taskId);
  const tabs: Array<[Tab, string, number]> = [
    ["events", t(locale, "activity.events"), state.events.length],
    ["context", t(locale, "activity.context"), Object.keys(context).length],
    ["messages", t(locale, "activity.messages"), state.historyCounts.messages],
  ];

  return <section className="activity pane" aria-label={t(locale, "activity.label")}>
    <div className="activity-header">
      <div role="tablist" aria-label={t(locale, "activity.tabs")}>
        {tabs.map(([id, label, count]) => <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id}
          aria-controls={`panel-${id}`} onClick={() => onTab(id)}>{label}<span>{count}</span></button>)}
      </div>
      <label className="history-filter" title={t(locale, "activity.filterTitle")}>
        <input type="checkbox" checked={selectedOnly} onChange={(event) => setSelectedOnly(event.target.checked)} />{t(locale, "activity.selectedOnly")}
      </label>
    </div>
    <div className="activity-body" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
      {tab === "events" && (events.length
        ? <ol className="event-list">{events.map((event, index) => <li className={`event${event.kind ? ` kind-${event.kind}` : ""}`} key={`${event.at}-${index}`} style={taskLaneStyle(state, event.taskId)}>
          <time>{new Date(event.at).toLocaleTimeString(locale === "en" ? "en-US" : "tr-TR")}</time>
          <span className="event-head">
            <span className="event-task">{event.taskId ?? (locale === "en" ? "project" : "proje")}</span>
            {event.tool && <span className={`ev-badge kind-${event.kind ?? "event"}`}>{event.tool}</span>}
          </span>
          <div className="event-msg">
            <p><SafeMarkdown text={activityText(event, locale)} /></p>
            {event.detail && <details className="ev-detail">
              <summary>{t(locale, "activity.details")}</summary>
              <pre>{event.detail}</pre>
            </details>}
          </div>
        </li>)}</ol>
        : <div className="empty"><b>{t(locale, "activity.emptyTitle")}</b><p>{t(locale, "activity.emptyBody")}</p></div>)}
      {tab === "context" && <ContextPanel key={project.id + project.workspaceRoot} state={state} api={api} locale={locale} />}
      {tab === "messages" && <Messages key={project.id + project.workspaceRoot} state={state} api={api} taskId={taskId} selectedOnly={selectedOnly} locale={locale} />}
    </div>
  </section>;
}
