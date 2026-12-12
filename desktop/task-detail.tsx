import { useState } from "react";
import type { TaskRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { classifyProviderError, providerName } from "../src/core/provider-errors.js";
import { blockingRoots, waitingOn } from "../src/core/task-deps.js";
import { activityText, t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import { formatCost, formatDuration, formatTokens } from "../src/desktop/event-text.js";
import { ContextPackages } from "./context-packages.js";
import { laneStyle, taskLaneStyle } from "./lanes.js";
import { SafeMarkdown } from "./markdown.js";
import { TestReports } from "./test-reports.js";
import { nextStep } from "./next-step.js";

type Act = (action: () => Promise<unknown>) => void;
const REASSIGNABLE = ["pending", "failed", "blocked", "needs_review", "cancelled"];

/** Primary and secondary actions for the selected task. */
export function TaskActions({ task, state, api, pending, act, onReview, onEdit, onDuplicate, onDelete, locale = "tr" }: {
  task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act; locale?: LocalePreference;
  onReview: () => void; onEdit?: (task: TaskRecord) => void; onDuplicate?: (task: TaskRecord) => void; onDelete?: (taskId: string) => void;
}) {
  const { tasks } = state.snapshot;
  const editablePending = task.status === "pending" && !task.worktree && !task.usage;
  const hasDependents = tasks.some((other) => other.id !== task.id && other.dependsOn.includes(task.id));
  const canCrossReview = !state.busy && !state.crossReviewing && !pending
    && ((!!task.worktree && task.status !== "running") || (state.demo && task.status === "completed"));
  return <div className="detail-actions">
    {["failed", "cancelled", "blocked", "needs_review"].includes(task.status) && <button disabled={state.busy || pending} onClick={() => act(() => api.retry(task.id))}>{t(locale, "action.requeue")}</button>}
    {["running", "pending"].includes(task.status) && <button disabled={pending} onClick={() => act(() => api.cancel(task.id))}>{t(locale, "action.cancel")}</button>}
    {editablePending && onDelete && <button className="ghost danger" disabled={state.busy || pending || hasDependents}
      title={t(locale, hasDependents ? "action.deleteBlocked" : "action.deleteTitle")}
      onClick={() => { if (window.confirm(t(locale, "action.deleteConfirm").replace("{title}", task.title))) onDelete(task.id); }}>{t(locale, "action.delete")}</button>}
    {onDuplicate && <button className="ghost" disabled={state.busy || pending} onClick={() => onDuplicate(task)}>{t(locale, "action.duplicate")}</button>}
    {editablePending && onEdit && <button className="ghost" disabled={state.busy || pending} onClick={() => onEdit(task)}>{t(locale, "action.edit")}</button>}
    {canCrossReview && <button disabled={pending} onClick={() => act(() => api.runCrossReview(task.id))}>
      {t(locale, state.crossReviewing === task.id ? "action.crossReviewing" : "action.crossReview")}
    </button>}
    {state.snapshot.project.settings?.managerAgentId && task.status === "pending_review" && !task.mergeConflict
      && <button data-testid="manager-review-task" disabled={pending || state.busy || !!state.managerReviewing}
        onClick={() => act(() => api.managerReview(task.id))}>{t(locale, "detail.managerReviewAgain")}</button>}
    {task.worktree && task.status !== "running" && <button className={task.status === "pending_review" ? "primary" : ""} disabled={pending} onClick={onReview}>{t(locale, "action.review")}</button>}
  </div>;
}

/** Hand a stopped task to another agent; it continues in the same worktree from where the last one stopped. */
function Handoff({ task, state, api, pending, act, locale }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act; locale: LocalePreference }) {
  const others = state.agents.filter((agent) => agent.id !== task.agentId);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  if (!REASSIGNABLE.includes(task.status) || !others.length) return null;
  const chosen = others.some((agent) => agent.id === target) ? target : others[0]!.id;
  return <form className="handoff" onSubmit={(event) => { event.preventDefault(); act(() => api.reassign(task.id, chosen)); }}>
    <div className="handoff-row">
      <select aria-label={t(locale, "handoff.select")} value={chosen} disabled={state.busy || pending} onChange={(event) => setTarget(event.target.value)}>
        {others.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id}</option>)}
      </select>
      <button disabled={state.busy || pending}>{t(locale, "handoff.submit")}</button>
    </div>
    <small>{t(locale, task.worktree ? "handoff.continue" : "handoff.notStarted")}</small>
  </form>;
}

/** A related task in the property list: a button that selects it when navigation is available. */
function DepLink({ dep, onSelectTask, locale }: { dep: TaskRecord; onSelectTask?: (id: string) => void; locale: LocalePreference }) {
  const body = <><span className={`stop ${dep.status}`} aria-hidden /><span className="clip">{dep.title}</span></>;
  if (!onSelectTask) return <span className="dep-link" title={dep.title}>{body}</span>;
  return <button type="button" className="dep-link" title={dep.title} data-task-id={dep.id}
    aria-label={`${t(locale, "blocked.go")}: ${dep.title} (${t(locale, `task.${dep.status}`)})`} onClick={() => onSelectTask(dep.id)}>{body}</button>;
}

/** Right-hand property list, Linear style: one fact per row. */
export function TaskProperties({ task, state, api, pending, act, onSelectTask, locale = "tr" }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act; onSelectTask?: (id: string) => void; locale?: LocalePreference }) {
  const { tasks } = state.snapshot;
  const agent = state.agents.find((item) => item.id === task.agentId);
  const deps = task.dependsOn.map((id) => tasks.find((other) => other.id === id)).filter((item): item is TaskRecord => !!item);
  const dependents = tasks.filter((other) => other.dependsOn.includes(task.id));
  return <aside className="task-props" aria-label={t(locale, "props.label")}>
    <dl>
      <dt>{t(locale, "props.status")}</dt><dd><span className={`status ${task.status}`}>{t(locale, `task.${task.status}`)}</span></dd>
      <dt>{t(locale, "props.agent")}</dt><dd style={laneStyle(state, task.agentId)}><span className="agent-chip"><span className="agent-dot" />{task.agentId}</span>
        {agent && !state.demo && <small>{agent.provider}</small>}</dd>
      <dt>{t(locale, "props.model")}</dt><dd>{(task.model ?? agent?.model) ? <span className="clip" title={task.model ?? agent?.model}>{task.model ?? agent?.model}</span> : <span className="muted">{t(locale, "props.providerDefault")}</span>}</dd>
      {task.worktree && <><dt>{t(locale, "props.branch")}</dt><dd><code className="branch clip" title={`${task.worktree.branch}\n${task.worktree.path}`}>{task.worktree.branch}</code></dd></>}
      <dt>{t(locale, "props.deps")}</dt><dd>{deps.length ? <ul className="dep-list">{deps.map((dep) => <li key={dep.id} style={taskLaneStyle(state, dep.id)}>
        <DepLink dep={dep} onSelectTask={onSelectTask} locale={locale} /></li>)}</ul> : <span className="muted">{t(locale, "props.independent")}</span>}</dd>
      {!!dependents.length && <><dt>{t(locale, "props.dependents")}</dt><dd><ul className="dep-list">{dependents.map((dep) => <li key={dep.id}>
        <DepLink dep={dep} onSelectTask={onSelectTask} locale={locale} /></li>)}</ul></dd></>}
      <dt>{t(locale, "props.scope")}</dt><dd><div className="path-chips">{task.allowedPaths.map((path) => <code key={path} title={path}>{path}</code>)}</div></dd>
      {task.usage && <><dt>{t(locale, "props.usage")}</dt><dd className="usage-line" title={t(locale, "props.usageTitle")}>
        {formatDuration(task.usage.durationMs, locale)}
        {task.usage.costUsd !== undefined && <> · {formatCost(task.usage.costUsd)}</>}
        {(task.usage.inputTokens || task.usage.outputTokens) ? <> · {formatTokens((task.usage.inputTokens ?? 0) + (task.usage.outputTokens ?? 0))} {t(locale, "props.tokens")}</> : null}
        {task.usage.runs > 1 && <> · {t(locale, "props.runs").replace("{n}", String(task.usage.runs))}</>}
        {!!task.usage.managerReviews && <> · {t(locale, "props.managerReviews").replace("{n}", String(task.usage.managerReviews))}</>}
      </dd></>}
    </dl>
    {REASSIGNABLE.includes(task.status) && state.agents.length > 1 && <div className="props-section">
      <h4>{t(locale, "advice.handoff")}</h4>
      <Handoff key={task.id} task={task} state={state} api={api} pending={pending} act={act} locale={locale} />
    </div>}
  </aside>;
}

/** Tasks this one depends on that keep it from starting, each with a jump to it. */
function DependencyNote({ kind, tasks, locale, onSelectTask }: { kind: "blocked" | "waiting"; tasks: readonly TaskRecord[]; locale: LocalePreference; onSelectTask?: (id: string) => void }) {
  return <div className={`note dep-note ${kind === "blocked" ? "warn" : ""}`} role="note" data-testid={kind === "blocked" ? "blocked-by" : "waiting-on"}>
    <b>{t(locale, `${kind}.title`)}</b><p>{t(locale, `${kind}.body`)}</p>
    <ul className="dep-roots">{tasks.map((dep) => <li key={dep.id}>
      <span className={`status ${dep.status}`}>{t(locale, `task.${dep.status}`)}</span>
      <span className="clip" title={dep.title}>{dep.title}</span>
      {onSelectTask && <button type="button" className="small" aria-label={`${t(locale, "blocked.go")}: ${dep.title}`} onClick={() => onSelectTask(dep.id)}>{t(locale, "blocked.go")}</button>}
    </li>)}</ul>
  </div>;
}

/** Main column of the overview tab: what happened and what to do next. */
export function TaskDetail({ task, state, api, onOpenAgents, onSelectTask, locale = "tr" }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; onOpenAgents?: () => void; onSelectTask?: (id: string) => void; locale?: LocalePreference }) {
  const { project } = state.snapshot;
  const hint = nextStep(task, state.busy, state.snapshot.tasks, locale);
  const recent = state.events.filter((event) => event.taskId === task.id).slice(-4).reverse();
  const provider = state.agents.find((agent) => agent.id === task.agentId)?.provider;
  const advice = ["failed", "blocked", "needs_review"].includes(task.status) ? classifyProviderError(task.error, provider) : undefined;
  const adviceText = advice && t(locale, `advice.${advice.kind}`)
    .replace("{name}", providerName(provider) ?? t(locale, "advice.agent"))
    .replace("{command}", advice.command ? `: ${locale === "en" ? advice.command.replace("(sonra /login)", "(then /login)") : advice.command}` : "");
  const roots = task.status === "blocked" ? blockingRoots(task, state.snapshot.tasks) : [];
  const dateLocale = locale === "en" ? "en-US" : "tr-TR";
  const stopped = !advice && (task.status === "cancelled" || task.status === "needs_review") ? task.status : undefined;
  const canHandOff = REASSIGNABLE.includes(task.status) && state.agents.length > 1;
  const focusHandOff = () => document.querySelector<HTMLSelectElement>(".handoff select")?.focus();
  const waiting = task.status === "pending" ? waitingOn(task, state.snapshot.tasks)
    .map((id) => state.snapshot.tasks.find((other) => other.id === id)).filter((item): item is TaskRecord => !!item) : [];
  return <section className="task-detail" aria-label={t(locale, "detail.label")}>
    {hint && <p className={`next-step ${task.status}`}>{hint}</p>}
    {task.feedback && !task.feedback.addressed && <div className="note warn"><b>{t(locale, "detail.feedback").replace("{round}", String(task.feedback.round))}</b><p className="feedback-note">{task.feedback.text}</p></div>}
    {task.handoff && <p className="handoff-note">{t(locale, "detail.handedOff").replace("{from}", task.handoff.from)} · {new Date(task.handoff.at).toLocaleString(dateLocale)}</p>}
    {task.error && <pre className="task-error">{task.error}</pre>}
    {stopped && <div className="note warn error-advice" role="note" data-testid="stopped-advice">
      <b>{t(locale, "advice.title")}</b><p>{t(locale, `advice.${stopped}`)}</p>
      {canHandOff && <button type="button" className="small" onClick={focusHandOff}>{t(locale, "advice.handoff")}</button>}
    </div>}
    {!!roots.length && <DependencyNote kind="blocked" tasks={roots} locale={locale} onSelectTask={onSelectTask} />}
    {!!waiting.length && <DependencyNote kind="waiting" tasks={waiting} locale={locale} onSelectTask={onSelectTask} />}
    {advice && <div className="note warn error-advice" role="note">
      <b>{t(locale, "advice.title")}</b><p>{adviceText}</p>
      {(() => {
        if ((advice.kind === "quota" || advice.kind === "model") && canHandOff) return <button type="button" className="small" onClick={focusHandOff}>{t(locale, "advice.handoff")}</button>;
        if (!onOpenAgents) return null;
        return <button type="button" className="small" onClick={onOpenAgents}>{t(locale, advice.kind === "timeout" ? "advice.setTimeout" : "advice.openAgents")}</button>;
      })()}
    </div>}

    {task.summary && <article className="block result"><h4>{t(locale, "detail.report")}</h4><div className="block-body"><SafeMarkdown text={task.summary} /></div></article>}
    {task.crossReview && <article className="block cross-review-card">
      <div className="cross-review-head">
        <h4>{t(locale, task.managerHistory?.length && task.crossReview.reviewerAgentId === state.snapshot.project.settings?.managerAgentId
          ? "detail.managerReview" : "detail.crossReview")} · @{task.crossReview.reviewerAgentId}</h4>
        <small>{new Date(task.crossReview.at).toLocaleTimeString(dateLocale)}</small>
      </div>
      {task.review && task.crossReview.digest !== task.review.digest && <small className="cross-stale">{t(locale, "detail.crossStale")}</small>}
      <div className="cross-review-body block-body"><SafeMarkdown text={task.crossReview.summary} /></div>
    </article>}

    {!!task.managerHistory?.length && <article className="block manager-history" data-testid="manager-history">
      <h4>{t(locale, "history.title")}</h4>
      <ol className="mini-feed">{task.managerHistory.map((entry, index) => <li key={`${entry.at}-${index}`}>
        <time>{new Date(entry.at).toLocaleTimeString(dateLocale, { hour: "2-digit", minute: "2-digit" })}</time>
        <span><b>{t(locale, `history.${entry.decision}`)}</b> · @{entry.agentId}{entry.by === "agentmesh" ? ` · ${t(locale, "history.byAgentmesh")}` : ` · @${entry.by}`}
          {entry.feedback && <><br /><small>{entry.feedback.split("\n")[0]!.slice(0, 240)}</small></>}</span>
      </li>)}</ol>
    </article>}

    <article className="block instruction"><h4>{t(locale, "detail.instruction")}</h4><div className="block-body"><p>{task.instruction}</p></div></article>

    {!!recent.length && <article className="block recent">
      <h4>{t(locale, "detail.recent")}</h4>
      <ol className="mini-feed">{recent.map((event, index) => <li key={`${event.at}-${index}`}>
        <time>{new Date(event.at).toLocaleTimeString(dateLocale, { hour: "2-digit", minute: "2-digit" })}</time>
        <span>{activityText(event, locale).split("\n")[0]}</span>
      </li>)}</ol>
    </article>}

    {!!task.tests?.length && <TestReports locale={locale} reports={task.tests} stale={!!task.review && task.testDigest !== task.review.digest} />}
    <ContextPackages key={JSON.stringify([project.id, project.workspaceRoot, task.id])} state={state} api={api} taskId={task.id} locale={locale} />
  </section>;
}
