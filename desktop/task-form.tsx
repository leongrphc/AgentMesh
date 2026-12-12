import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { DesktopAPI, DesktopState, TaskDraft } from "../src/desktop/contracts.js";
import { ModelPicker } from "./model-picker.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";

function taskId(title: string, taken: Set<string>): string {
  const base = title.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFKD").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 48) || "gorev";
  let id = base;
  while (taken.has(id)) id = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  return id;
}

const lines = (value: FormDataEntryValue | null) => String(value ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

function collectDependents(rootId: string, tasks: DesktopState["snapshot"]["tasks"]): Set<string> {
  const blocked = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const task of tasks) {
      if (!blocked.has(task.id) && task.dependsOn.some((dep) => blocked.has(dep))) {
        blocked.add(task.id);
        added = true;
      }
    }
  }
  return blocked;
}

export function TaskForm({ state, api, mode = "create", initial, onClose, onCreate, locale = "tr" }: {
  state: DesktopState;
  locale?: LocalePreference;
  api: DesktopAPI;
  mode?: "create" | "edit";
  initial?: TaskDraft;
  onClose: () => void;
  onCreate: (task: TaskDraft) => Promise<void>;
}) {
  const editing = mode === "edit" && !!initial;
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [contextMode, setContextMode] = useState(initial?.contextKeys !== undefined ? "selected" : "all");
  const [agentId, setAgentId] = useState(initial?.agentId ?? state.agents[0]?.id ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const agent = state.agents.find((item) => item.id === agentId);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => { dialog.current?.showModal(); titleRef.current?.focus(); }, []);
  const { tasks } = state.snapshot;

  const excludedDeps = useMemo(
    () => (editing && initial ? collectDependents(initial.id, tasks) : new Set<string>()),
    [editing, initial, tasks],
  );
  const depOptions = tasks.filter((item) => !excludedDeps.has(item.id));
  const initialDeps = useMemo(() => new Set(initial?.dependsOn ?? []), [initial]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const titleValue = String(values.get("title")).trim();
    const idValue = editing && initial
      ? initial.id
      : String(values.get("id") ?? "").trim() || taskId(titleValue, new Set(tasks.map((task) => task.id)));
    setSaving(true); setError("");
    try {
      await onCreate({
        id: idValue,
        title: titleValue,
        instruction: String(values.get("instruction")).trim(),
        agentId,
        ...(model.trim() ? { model: model.trim() } : {}),
        dependsOn: values.getAll("dependsOn").map(String),
        allowedPaths: lines(values.get("allowedPaths")),
        ...(contextMode === "selected" ? { contextKeys: lines(values.get("contextKeys")) } : {}),
      });
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  }

  return <dialog className="task-form review-dialog" ref={dialog} aria-labelledby="new-task-title"
    onCancel={(event) => { if (saving) event.preventDefault(); else onClose(); }}>
    <header className="review-header">
      <div><div className="eyebrow">{t(locale, editing ? "form.editEyebrow" : "form.newEyebrow")}</div><h2 id="new-task-title">{editing ? initial!.title : t(locale, "form.heading")}</h2></div>
      <button className="icon-button" disabled={saving} aria-label={t(locale, "form.close")} onClick={onClose}>×</button>
    </header>
    <form onSubmit={submit}>
      <div className="review-content">
        {error && <p className="file-error" role="alert">{error}</p>}
        <label>{t(locale, "form.title")}<input name="title" ref={titleRef} required maxLength={200} defaultValue={initial?.title ?? ""}
          placeholder={t(locale, "form.titlePlaceholder")} /></label>
        <label>{t(locale, "form.instruction")}<textarea name="instruction" required rows={6} maxLength={16000} defaultValue={initial?.instruction ?? ""}
          placeholder={t(locale, "form.instructionPlaceholder")} /></label>
        <label>{t(locale, "form.agent")}<select name="agentId" required value={agentId} onChange={(event) => { setAgentId(event.target.value); setModel(""); }}>{state.agents.map((item) => <option key={item.id} value={item.id}>
          {[item.id, state.demo ? "demo" : item.provider === item.id ? undefined : item.provider, item.model].filter(Boolean).join(" · ")}</option>)}</select></label>
        <ModelPicker locale={locale} api={api} provider={agent?.provider ?? "codex"} codexHome={agent?.codexHome}
          name="model" label={t(locale, "form.model")} ariaLabel={t(locale, "form.modelAria")}
          value={model} onChange={setModel}
          placeholder={agent?.model ? t(locale, "form.agentDefault").replace("{model}", agent.model) : agent?.provider === "opencode" ? "provider/model" : t(locale, "props.providerDefault")} />
        <p className="form-help">{t(locale, "form.modelHelp")}</p>

        {!!depOptions.length && <fieldset>
          <legend>{t(locale, "form.deps")}</legend>
          <div className="dependency-options">{depOptions.map((task) => <label key={task.id}>
            <input type="checkbox" name="dependsOn" value={task.id} defaultChecked={initialDeps.has(task.id)} /><span>{task.title}<small>{task.id}</small></span>
          </label>)}</div>
          <p className="form-help">{t(locale, "form.depsHelp")}</p>
        </fieldset>}

        <details className="advanced" open={editing}>
          <summary>{t(locale, "form.advanced")}</summary>
          <label>{t(locale, "form.id")}<input name="id" maxLength={128} disabled={editing}
            defaultValue={editing ? initial?.id : ""} placeholder={t(locale, "form.idPlaceholder")} /></label>
          <label>{t(locale, "form.paths")}<textarea name="allowedPaths" required rows={2}
            defaultValue={(initial?.allowedPaths ?? state.defaultAllowedPaths).join("\n")} /></label>
          <p className="form-help">{t(locale, "form.pathsHelp").split("{all}").flatMap((part, index) => index ? [<code key={index}>**</code>, part] : [part])}</p>
          <label>{t(locale, "form.context")}<select name="contextMode" value={contextMode} onChange={(event) => setContextMode(event.target.value)}>
            <option value="all">{t(locale, "form.contextAll")}</option><option value="selected">{t(locale, "form.contextSelected")}</option>
          </select></label>
          {contextMode === "selected" && <label>{t(locale, "form.contextKeys")}<textarea name="contextKeys" rows={2}
            defaultValue={(initial?.contextKeys ?? []).join("\n")} placeholder="api.contract" />
            <span className="form-help">{t(locale, "form.contextKeysHelp")}</span></label>}
        </details>
      </div>
      <footer className="review-actions">
        <button type="button" disabled={saving} onClick={onClose}>{t(locale, "form.cancel")}</button>
        <button className="primary" disabled={saving || !state.agents.length}>
          {t(locale, saving ? (editing ? "form.saving" : "form.adding") : (editing ? "form.save" : "form.add"))}
        </button>
      </footer>
    </form>
  </dialog>;
}
