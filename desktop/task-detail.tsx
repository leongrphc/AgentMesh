import { useState } from "react";
import type { TaskRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { classifyProviderError, providerName } from "../src/core/provider-errors.js";
import { blockingRoots, waitingOn } from "../src/core/task-deps.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import { formatCost, formatDuration, formatTokens } from "../src/desktop/event-text.js";
import { ContextPackages } from "./context-packages.js";
import { laneStyle, taskLaneStyle } from "./lanes.js";
import { SafeMarkdown } from "./markdown.js";
import { STATUS_LABEL } from "./status.js";
import { TestReports } from "./test-reports.js";

type Act = (action: () => Promise<unknown>) => void;
const REASSIGNABLE = ["pending", "failed", "blocked", "needs_review", "cancelled"];

/** What the user should do next for a task, in one sentence. */
function nextStep(task: TaskRecord, busy: boolean): string | undefined {
  switch (task.status) {
    case "pending": return busy ? "Sırada. Önceki görevler bitince başlayacak." : "Hazır. Başlatmak için sağ üstteki “Ajanları başlat” düğmesini kullanın.";
    case "running": return "Ajan çalışıyor. Ne yaptığını Akış sekmesinden canlı izleyebilirsiniz.";
    case "pending_review": return "Ajan işini bitirdi. Değişiklikleri inceleyip onaylayın; bu göreve bağlı görevler onaydan sonra başlar.";
    case "failed": case "blocked": case "needs_review": return "Görev tamamlanamadı. Hatayı okuyun; yeniden sıraya alabilir ya da başka bir ajana devredebilirsiniz.";
    case "cancelled": return "Görev durduruldu. Yeniden sıraya alabilir ya da başka bir ajana devredebilirsiniz.";
    default: return undefined;
  }
}

/** Primary and secondary actions for the selected task. */
export function TaskActions({ task, state, api, pending, act, onReview, onEdit, onDuplicate, onDelete }: {
  task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act;
  onReview: () => void; onEdit?: (task: TaskRecord) => void; onDuplicate?: (task: TaskRecord) => void; onDelete?: (taskId: string) => void;
}) {
  const { tasks } = state.snapshot;
  const editablePending = task.status === "pending" && !task.worktree && !task.usage;
  const hasDependents = tasks.some((other) => other.id !== task.id && other.dependsOn.includes(task.id));
  const canCrossReview = !state.busy && !state.crossReviewing && !pending
    && ((!!task.worktree && task.status !== "running") || (state.demo && task.status === "completed"));
  return <div className="detail-actions">
    {["failed", "cancelled", "blocked", "needs_review"].includes(task.status) && <button disabled={state.busy || pending} onClick={() => act(() => api.retry(task.id))}>Yeniden sıraya al</button>}
    {["running", "pending"].includes(task.status) && <button disabled={pending} onClick={() => act(() => api.cancel(task.id))}>Görevi iptal et</button>}
    {editablePending && onDelete && <button className="ghost danger" disabled={state.busy || pending || hasDependents}
      title={hasDependents ? "Bu göreve bağımlı başka görevler var" : "Bekleyen görevi sil"}
      onClick={() => { if (window.confirm(`"${task.title}" görevi silinsin mi?`)) onDelete(task.id); }}>Sil</button>}
    {onDuplicate && <button className="ghost" disabled={state.busy || pending} onClick={() => onDuplicate(task)}>Çoğalt</button>}
    {editablePending && onEdit && <button className="ghost" disabled={state.busy || pending} onClick={() => onEdit(task)}>Düzenle</button>}
    {canCrossReview && <button disabled={pending} onClick={() => act(() => api.runCrossReview(task.id))}>
      {state.crossReviewing === task.id ? "Çapraz inceleniyor…" : "Başka ajanla incelet"}
    </button>}
    {task.worktree && task.status !== "running" && <button className={task.status === "pending_review" ? "primary" : ""} disabled={pending} onClick={onReview}>Değişiklikleri incele</button>}
  </div>;
}

/** Hand a stopped task to another agent; it continues in the same worktree from where the last one stopped. */
function Handoff({ task, state, api, pending, act }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act }) {
  const others = state.agents.filter((agent) => agent.id !== task.agentId);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  if (!REASSIGNABLE.includes(task.status) || !others.length) return null;
  const chosen = others.some((agent) => agent.id === target) ? target : others[0]!.id;
  return <form className="handoff" onSubmit={(event) => { event.preventDefault(); act(() => api.reassign(task.id, chosen)); }}>
    <div className="handoff-row">
      <select aria-label="Devredilecek ajan" value={chosen} disabled={state.busy || pending} onChange={(event) => setTarget(event.target.value)}>
        {others.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id}</option>)}
      </select>
      <button disabled={state.busy || pending}>Devret</button>
    </div>
    <small>{task.worktree ? "Yeni ajan aynı çalışma alanında kaldığı yerden devam eder." : "Görev henüz başlamadı; yalnızca ajanı değişir."}</small>
  </form>;
}

/** A related task in the property list: a button that selects it when navigation is available. */
function DepLink({ dep, onSelectTask }: { dep: TaskRecord; onSelectTask?: (id: string) => void }) {
  const body = <><span className={`stop ${dep.status}`} aria-hidden /><span className="clip">{dep.title}</span></>;
  if (!onSelectTask) return <span className="dep-link" title={dep.title}>{body}</span>;
  return <button type="button" className="dep-link" title={dep.title} data-task-id={dep.id}
    aria-label={`Göreve git: ${dep.title} (${STATUS_LABEL[dep.status]})`} onClick={() => onSelectTask(dep.id)}>{body}</button>;
}

/** Right-hand property list, Linear style: one fact per row. */
export function TaskProperties({ task, state, api, pending, act, onSelectTask }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; pending: boolean; act: Act; onSelectTask?: (id: string) => void }) {
  const { tasks } = state.snapshot;
  const agent = state.agents.find((item) => item.id === task.agentId);
  const deps = task.dependsOn.map((id) => tasks.find((other) => other.id === id)).filter((item): item is TaskRecord => !!item);
  const dependents = tasks.filter((other) => other.dependsOn.includes(task.id));
  return <aside className="task-props" aria-label="Görev özellikleri">
    <dl>
      <dt>Durum</dt><dd><span className={`status ${task.status}`}>{STATUS_LABEL[task.status]}</span></dd>
      <dt>Ajan</dt><dd style={laneStyle(state, task.agentId)}><span className="agent-chip"><span className="agent-dot" />{task.agentId}</span>
        {agent && !state.demo && <small>{agent.provider}</small>}</dd>
      <dt>Model</dt><dd>{(task.model ?? agent?.model) ? <span className="clip" title={task.model ?? agent?.model}>{task.model ?? agent?.model}</span> : <span className="muted">Sağlayıcı varsayılanı</span>}</dd>
      {task.worktree && <><dt>Dal</dt><dd><code className="branch clip" title={`${task.worktree.branch}\n${task.worktree.path}`}>{task.worktree.branch}</code></dd></>}
      <dt>Bağımlılık</dt><dd>{deps.length ? <ul className="dep-list">{deps.map((dep) => <li key={dep.id} style={taskLaneStyle(state, dep.id)}>
        <DepLink dep={dep} onSelectTask={onSelectTask} /></li>)}</ul> : <span className="muted">Bağımsız</span>}</dd>
      {!!dependents.length && <><dt>Bekleyenler</dt><dd><ul className="dep-list">{dependents.map((dep) => <li key={dep.id}>
        <DepLink dep={dep} onSelectTask={onSelectTask} /></li>)}</ul></dd></>}
      <dt>Kapsam</dt><dd><div className="path-chips">{task.allowedPaths.map((path) => <code key={path} title={path}>{path}</code>)}</div></dd>
      {task.usage && <><dt>Kullanım</dt><dd className="usage-line" title="Bu görevin tüm çalıştırmalarının toplamı">
        {formatDuration(task.usage.durationMs)}
        {task.usage.costUsd !== undefined && <> · {formatCost(task.usage.costUsd)}</>}
        {(task.usage.inputTokens || task.usage.outputTokens) ? <> · {formatTokens((task.usage.inputTokens ?? 0) + (task.usage.outputTokens ?? 0))} token</> : null}
        {task.usage.runs > 1 && <> · {task.usage.runs} çalıştırma</>}
      </dd></>}
    </dl>
    {REASSIGNABLE.includes(task.status) && state.agents.length > 1 && <div className="props-section">
      <h4>Başka ajana devret</h4>
      <Handoff key={task.id} task={task} state={state} api={api} pending={pending} act={act} />
    </div>}
  </aside>;
}

/** Tasks this one depends on that keep it from starting, each with a jump to it. */
function DependencyNote({ kind, tasks, locale, onSelectTask }: { kind: "blocked" | "waiting"; tasks: readonly TaskRecord[]; locale: LocalePreference; onSelectTask?: (id: string) => void }) {
  return <div className={`note dep-note ${kind === "blocked" ? "warn" : ""}`} role="note" data-testid={kind === "blocked" ? "blocked-by" : "waiting-on"}>
    <b>{t(locale, `${kind}.title`)}</b><p>{t(locale, `${kind}.body`)}</p>
    <ul className="dep-roots">{tasks.map((dep) => <li key={dep.id}>
      <span className={`status ${dep.status}`}>{STATUS_LABEL[dep.status]}</span>
      <span className="clip" title={dep.title}>{dep.title}</span>
      {onSelectTask && <button type="button" className="small" aria-label={`${t(locale, "blocked.go")}: ${dep.title}`} onClick={() => onSelectTask(dep.id)}>{t(locale, "blocked.go")}</button>}
    </li>)}</ul>
  </div>;
}

/** Main column of the overview tab: what happened and what to do next. */
export function TaskDetail({ task, state, api, onOpenAgents, onSelectTask, locale = "tr" }: { task: TaskRecord; state: DesktopState; api: DesktopAPI; onOpenAgents?: () => void; onSelectTask?: (id: string) => void; locale?: LocalePreference }) {
  const { project } = state.snapshot;
  const hint = nextStep(task, state.busy);
  const recent = state.events.filter((event) => event.taskId === task.id).slice(-4).reverse();
  const provider = state.agents.find((agent) => agent.id === task.agentId)?.provider;
  const advice = ["failed", "blocked", "needs_review"].includes(task.status) ? classifyProviderError(task.error, provider) : undefined;
  const adviceText = advice && t(locale, `advice.${advice.kind}`)
    .replace("{name}", providerName(provider) ?? t(locale, "advice.agent"))
    .replace("{command}", advice.command ? `: ${locale === "en" ? advice.command.replace("(sonra /login)", "(then /login)") : advice.command}` : "");
  const roots = task.status === "blocked" ? blockingRoots(task, state.snapshot.tasks) : [];
  const waiting = task.status === "pending" ? waitingOn(task, state.snapshot.tasks)
    .map((id) => state.snapshot.tasks.find((other) => other.id === id)).filter((item): item is TaskRecord => !!item) : [];
  return <section className="task-detail" aria-label="Seçili görev">
    {hint && <p className={`next-step ${task.status}`}>{hint}</p>}
    {task.feedback && !task.feedback.addressed && <div className="note warn"><b>Geri bildiriminiz ({task.feedback.round}. tur)</b><p className="feedback-note">{task.feedback.text}</p></div>}
    {task.handoff && <p className="handoff-note">{task.handoff.from} ajanından devralındı · {new Date(task.handoff.at).toLocaleString("tr-TR")}</p>}
    {task.error && <pre className="task-error">{task.error}</pre>}
    {!!roots.length && <DependencyNote kind="blocked" tasks={roots} locale={locale} onSelectTask={onSelectTask} />}
    {!!waiting.length && <DependencyNote kind="waiting" tasks={waiting} locale={locale} onSelectTask={onSelectTask} />}
    {advice && <div className="note warn error-advice" role="note">
      <b>{t(locale, "advice.title")}</b><p>{adviceText}</p>
      {(() => {
        const canHandOff = advice.kind === "quota" && REASSIGNABLE.includes(task.status) && state.agents.length > 1;
        if (canHandOff) return <button type="button" className="small" onClick={() => document.querySelector<HTMLSelectElement>(".handoff select")?.focus()}>{t(locale, "advice.handoff")}</button>;
        if (!onOpenAgents) return null;
        return <button type="button" className="small" onClick={onOpenAgents}>{t(locale, advice.kind === "timeout" ? "advice.setTimeout" : "advice.openAgents")}</button>;
      })()}
    </div>}

    {task.summary && <article className="block result"><h4>Ajanın raporu</h4><div className="block-body"><SafeMarkdown text={task.summary} /></div></article>}
    {task.crossReview && <article className="block cross-review-card">
      <div className="cross-review-head">
        <h4>Çapraz inceleme · @{task.crossReview.reviewerAgentId}</h4>
        <small>{new Date(task.crossReview.at).toLocaleTimeString("tr-TR")}</small>
      </div>
      {task.review && task.crossReview.digest !== task.review.digest && <small className="cross-stale">Diff değişti; yeniden inceletebilirsiniz.</small>}
      <div className="cross-review-body block-body"><SafeMarkdown text={task.crossReview.summary} /></div>
    </article>}

    <article className="block instruction"><h4>Talimat</h4><div className="block-body"><p>{task.instruction}</p></div></article>

    {!!recent.length && <article className="block recent">
      <h4>Son etkinlik</h4>
      <ol className="mini-feed">{recent.map((event, index) => <li key={`${event.at}-${index}`}>
        <time>{new Date(event.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</time>
        <span>{event.text.split("\n")[0]}</span>
      </li>)}</ol>
    </article>}

    {!!task.tests?.length && <TestReports reports={task.tests} stale={!!task.review && task.testDigest !== task.review.digest} />}
    <ContextPackages key={JSON.stringify([project.id, project.workspaceRoot, task.id])} state={state} api={api} taskId={task.id} />
  </section>;
}
