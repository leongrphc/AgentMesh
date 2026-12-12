import { useEffect, useRef, useState } from "react";
import type { DesktopAPI, DesktopState, TaskDraft } from "../src/desktop/contracts.js";
import { laneStyle } from "./lanes.js";
import { ModelPicker } from "./model-picker.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

/**
 * Goal → plan → tasks. Normal mode lets the user review the drafts before adding them.
 * Full Mode accepts the generated plan and starts its tasks immediately.
 */
export function PlanDialog({ state, api, onClose, onCreated, locale = "tr" }: {
  state: DesktopState; api: DesktopAPI; onClose: () => void; onCreated: (firstTaskId: string) => void; locale?: LocalePreference;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [goal, setGoal] = useState("");
  const manager = state.snapshot.project.settings?.managerAgentId;
  // In manager mode the manager plans by default: it will also judge the results.
  const [planner, setPlanner] = useState(manager && state.agents.some((agent) => agent.id === manager) ? manager : state.agents[0]?.id ?? "");
  const [drafts, setDrafts] = useState<TaskDraft[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function plan() {
    setBusy(true); setError("");
    try {
      const planned = await api.planTasks(goal.trim(), planner);
      setDrafts(planned);
      if (state.snapshot.project.settings?.fullMode) {
        for (const draft of planned) await api.createTask(draft);
        await api.start();
        onCreated(planned[0]!.id);
      }
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function create() {
    if (!drafts?.length) return;
    setBusy(true); setError("");
    const ids = new Set(drafts.map((draft) => draft.id));
    const existing = new Set(state.snapshot.tasks.map((task) => task.id));
    try {
      // Drafts arrive dependencies-first; dependencies on removed drafts are dropped.
      for (const draft of drafts) await api.createTask({ ...draft, dependsOn: draft.dependsOn.filter((id) => ids.has(id) || existing.has(id)) });
      if (manager) await api.start();
      onCreated(drafts[0]!.id);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const update = (index: number, change: Partial<TaskDraft>) => setDrafts((list) => list?.map((draft, i) => i === index ? { ...draft, ...change } : draft));
  const titleOf = (id: string) => drafts?.find((draft) => draft.id === id)?.title ?? state.snapshot.tasks.find((task) => task.id === id)?.title ?? id;

  return <dialog className="review-dialog plan-dialog" ref={dialog} aria-labelledby="plan-title"
    onCancel={(event) => { event.preventDefault(); if (busy) void api.cancelPlan(); else onClose(); }}>
    <header className="review-header">
      <div><div className="eyebrow">{t(locale, "plan.eyebrow")}</div><h2 id="plan-title">{drafts ? t(locale, "plan.count").replace("{n}", String(drafts.length)) : t(locale, "plan.heading")}</h2></div>
      <button className="icon-button" aria-label={t(locale, "plan.close")} disabled={busy} onClick={onClose}>×</button>
    </header>
    <div className="review-content">
      {error && <p className="file-error" role="alert">{error}</p>}
      {!drafts ? <>
        <label className="plan-goal">{t(locale, "plan.goal")}
          <textarea rows={5} maxLength={4000} autoFocus value={goal} disabled={busy} onChange={(event) => setGoal(event.target.value)}
            placeholder={t(locale, "plan.goalPlaceholder")} />
        </label>
        <label className="plan-goal">{t(locale, "plan.planner")}
          <select value={planner} disabled={busy} onChange={(event) => setPlanner(event.target.value)}>
            {state.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.id}</option>)}
          </select>
        </label>
        <p className="form-help">{t(locale, "plan.readOnly")} {t(locale, state.snapshot.project.settings?.fullMode ? "plan.fullMode" : "plan.review")}</p>
        {manager && <p className="form-help" data-testid="plan-manager-note">{t(locale, "plan.managerNote").replace("{manager}", manager)}</p>}
      </> : <ol className="plan-list">
        {drafts.map((draft, index) => <li key={draft.id} style={laneStyle(state, draft.agentId)}>
          <div className="plan-row">
            <input aria-label={t(locale, "plan.taskTitle")} value={draft.title} maxLength={200} disabled={busy} onChange={(event) => update(index, { title: event.target.value })} />
            <select aria-label={t(locale, "plan.agent")} value={draft.agentId} disabled={busy} onChange={(event) => update(index, { agentId: event.target.value, model: undefined })}>
              {state.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.id}</option>)}
            </select>
            <button type="button" className="icon-button" aria-label={t(locale, "plan.remove").replace("{title}", draft.title)} disabled={busy}
              onClick={() => setDrafts((list) => list?.filter((_, i) => i !== index))}>×</button>
          </div>
          <ModelPicker locale={locale} api={api} provider={state.agents.find((agent) => agent.id === draft.agentId)?.provider ?? "codex"}
            codexHome={state.agents.find((agent) => agent.id === draft.agentId)?.codexHome}
            label={t(locale, "form.model")} ariaLabel={t(locale, "plan.taskModel").replace("{title}", draft.title)}
            value={draft.model ?? ""} onChange={(model) => update(index, { model: model.trim() || undefined })} disabled={busy}
            placeholder={state.agents.find((agent) => agent.id === draft.agentId)?.model ?? t(locale, "props.providerDefault")} />
          <textarea aria-label={t(locale, "plan.instruction")} rows={3} maxLength={16000} value={draft.instruction} disabled={busy} onChange={(event) => update(index, { instruction: event.target.value })} />
          <small>{draft.dependsOn.length ? t(locale, "plan.after").replace("{titles}", draft.dependsOn.map(titleOf).join(", ")) : t(locale, "plan.independent")} · {t(locale, "plan.files")} <code>{draft.allowedPaths.join(" ")}</code></small>
        </li>)}
      </ol>}
    </div>
    <footer className="review-actions">
      {drafts && <button type="button" disabled={busy} onClick={() => setDrafts(undefined)}>{t(locale, "plan.changeGoal")}</button>}
      <span className="review-actions-spacer" />
      {busy && !drafts && <button type="button" onClick={() => void api.cancelPlan()}>{t(locale, "plan.cancel")}</button>}
      {!drafts
        ? <button className="primary" data-testid="make-plan" disabled={busy || !goal.trim() || !planner} onClick={() => void plan()}>{t(locale, busy ? "plan.making" : "plan.make")}</button>
        : <button className="primary" data-testid="add-plan" disabled={busy || !drafts.length} onClick={() => void create()}>{busy ? t(locale, "form.adding") : t(locale, manager ? "plan.addManaged" : "plan.add").replace("{n}", String(drafts.length))}</button>}
    </footer>
  </dialog>;
}
