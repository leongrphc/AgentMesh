import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { DesktopAPI, DesktopState, TaskDraft } from "../src/desktop/contracts.js";
import { ModelPicker } from "./model-picker.js";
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

export function TaskForm({ state, api, mode = "create", initial, onClose, onCreate }: {
  state: DesktopState;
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
      <div><div className="eyebrow">{editing ? "Görevi düzenle" : "Yeni görev"}</div><h2 id="new-task-title">{editing ? initial!.title : "Ajan ne yapsın?"}</h2></div>
      <button className="icon-button" disabled={saving} aria-label="Görev formunu kapat" onClick={onClose}>×</button>
    </header>
    <form onSubmit={submit}>
      <div className="review-content">
        {error && <p className="file-error" role="alert">{error}</p>}
        <label>Başlık<input name="title" ref={titleRef} required maxLength={200} defaultValue={initial?.title ?? ""}
          placeholder="Giriş ekranına şifre sıfırlama ekle" /></label>
        <label>Talimat<textarea name="instruction" required rows={6} maxLength={16000} defaultValue={initial?.instruction ?? ""}
          placeholder="Ne yapılmalı, hangi dosyalar etkilenir, iş ne zaman bitmiş sayılır? Kabul kriterlerini yazın." /></label>
        <label>Ajan<select name="agentId" required value={agentId} onChange={(event) => { setAgentId(event.target.value); setModel(""); }}>{state.agents.map((item) => <option key={item.id} value={item.id}>
          {[item.id, state.demo ? "demo" : item.provider === item.id ? undefined : item.provider, item.model].filter(Boolean).join(" · ")}</option>)}</select></label>
        <ModelPicker api={api} provider={agent?.provider ?? "codex"} codexHome={agent?.codexHome}
          name="model" label="Görev modeli (isteğe bağlı)" ariaLabel="Görev modeli"
          value={model} onChange={setModel}
          placeholder={agent?.model ? `Ajan varsayılanı: ${agent.model}` : agent?.provider === "opencode" ? "provider/model" : "Sağlayıcı varsayılanı"} />
        <p className="form-help">Listeden seçin veya özel model kimliği girin. Boş bırakırsanız ajanın veya sağlayıcının varsayılanı kullanılır. Bu seçim yalnızca bu görevi etkiler; modelin hesabınızda kullanılabilir olması gerekir.</p>

        {!!depOptions.length && <fieldset>
          <legend>Önce bitmesi gereken görevler</legend>
          <div className="dependency-options">{depOptions.map((task) => <label key={task.id}>
            <input type="checkbox" name="dependsOn" value={task.id} defaultChecked={initialDeps.has(task.id)} /><span>{task.title}<small>{task.id}</small></span>
          </label>)}</div>
          <p className="form-help">Seçilen görevler onaylanınca bu görev onların sonucunu ve özetini görerek başlar.</p>
        </fieldset>}

        <details className="advanced" open={editing}>
          <summary>Gelişmiş ayarlar</summary>
          <label>Görev kimliği<input name="id" maxLength={128} disabled={editing}
            defaultValue={editing ? initial?.id : ""} placeholder="Boş bırakılırsa başlıktan üretilir" /></label>
          <label>İzinli dosya desenleri<textarea name="allowedPaths" required rows={2}
            defaultValue={(initial?.allowedPaths ?? state.defaultAllowedPaths).join("\n")} /></label>
          <p className="form-help">Her satıra bir glob deseni. Ajan bunların dışında dosya değiştirirse inceleme onaylanamaz. <code>**</code> gizli olmayan tüm dosyalar demektir.</p>
          <label>Ortak context kapsamı<select name="contextMode" value={contextMode} onChange={(event) => setContextMode(event.target.value)}>
            <option value="all">Tüm proje kararları</option><option value="selected">Seçtiğim anahtarlar</option>
          </select></label>
          {contextMode === "selected" && <label>Context anahtarları<textarea name="contextKeys" rows={2}
            defaultValue={(initial?.contextKeys ?? []).join("\n")} placeholder="api.contract" />
            <span className="form-help">Her satıra tam bir anahtar. Boş bırakırsanız yalnızca bağımlı görevlerin özetleri eklenir.</span></label>}
        </details>
      </div>
      <footer className="review-actions">
        <button type="button" disabled={saving} onClick={onClose}>Vazgeç</button>
        <button className="primary" disabled={saving || !state.agents.length}>
          {saving ? (editing ? "Kaydediliyor…" : "Ekleniyor…") : (editing ? "Değişiklikleri kaydet" : "Görevi ekle")}
        </button>
      </footer>
    </form>
  </dialog>;
}
