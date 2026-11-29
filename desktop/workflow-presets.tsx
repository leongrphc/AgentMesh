import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { AgentConfig } from "../src/core/config.js";
import type { DesktopAPI, DesktopState, TaskDraft } from "../src/desktop/contracts.js";
import { laneStyle } from "./lanes.js";
import "./dialogs.css";
import "./overlays.css";

interface PresetStep {
  key: string;
  titlePrefix: string;
  instructionPrefix: string;
  hints: string[];
  after?: string[];
}

interface PresetDef {
  id: string;
  name: string;
  description: string;
  steps: PresetStep[];
}

const PRESETS: PresetDef[] = [
  {
    id: "feature",
    name: "Özellik Geliştir",
    description: "Mimari → Uygulama → Test → Kod incelemesi zinciri",
    steps: [
      { key: "mimari", titlePrefix: "Tasarla", instructionPrefix: "Hedef için teknik tasarımı, API/dosya sınırlarını ve ortak kararları belirle:", hints: ["architect", "plan", "lead"] },
      { key: "uygula", titlePrefix: "Uygula", instructionPrefix: "Mimari karara göre özelliği temiz ve kapsam içi uygula:", hints: ["backend", "frontend", "dev", "code"], after: ["mimari"] },
      { key: "test", titlePrefix: "Test et", instructionPrefix: "Uygulama için birim/entegrasyon testleri yaz ve doğrula:", hints: ["test", "qa", "verify"], after: ["uygula"] },
      { key: "incele", titlePrefix: "İncele", instructionPrefix: "Değişiklikleri kenar durumları, güvenlik ve regresyon riskleri açısından gözden geçir:", hints: ["review", "audit"], after: ["test"] },
    ],
  },
  {
    id: "bugfix",
    name: "Bug Avı & Düzeltme",
    description: "Kök neden analizi → Düzeltme → Regresyon testi",
    steps: [
      { key: "analiz", titlePrefix: "Kök neden analizi", instructionPrefix: "Sorunun kök nedenini tespit et ve yeniden üretim adımlarını raporla:", hints: ["architect", "debug", "backend"] },
      { key: "duzelt", titlePrefix: "Hatayı düzelt", instructionPrefix: "Tespit edilen kök nedeni minimal ve güvenli şekilde düzelt:", hints: ["backend", "frontend", "fix"], after: ["analiz"] },
      { key: "regresyon", titlePrefix: "Regresyon testi", instructionPrefix: "Sorunun tekrarlamaması için otomatik test ekle ve çalıştır:", hints: ["reviewer", "test", "qa"], after: ["duzelt"] },
    ],
  },
  {
    id: "audit",
    name: "Kod Denetimi & Refactor",
    description: "Denetim → İyileştirme → Son doğrulama",
    steps: [
      { key: "denetim", titlePrefix: "Kalite ve güvenlik denetimi", instructionPrefix: "Kapsamdaki kodda hata, karmaşıklık ve güvenlik risklerini çıkar:", hints: ["review", "audit", "architect"] },
      { key: "refactor", titlePrefix: "Refactor uygula", instructionPrefix: "Denetim notlarına göre davranışı bozmadan kodu sadeleştir:", hints: ["backend", "frontend", "dev"], after: ["denetim"] },
      { key: "dogrula", titlePrefix: "Son doğrulama", instructionPrefix: "Refactor sonrası tüm test ve tip kontrollerini doğrula:", hints: ["test", "review"], after: ["refactor"] },
    ],
  },
];

function pickAgent(agents: AgentConfig[], hints: string[], index: number): string {
  for (const hint of hints) {
    const found = agents.find((a) => `${a.id} ${a.role ?? ""}`.toLowerCase().includes(hint));
    if (found) return found.id;
  }
  return agents[index % agents.length]?.id ?? agents[0]?.id ?? "";
}

function slug(text: string): string {
  return text.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "is-akisi";
}

export function WorkflowPresets({ state, api, onClose, onCreated }: {
  state: DesktopState;
  api: DesktopAPI;
  onClose: () => void;
  onCreated: (firstId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [presetId, setPresetId] = useState(PRESETS[0]!.id);
  const [goal, setGoal] = useState("");
  const [allowedText, setAllowedText] = useState(state.defaultAllowedPaths.join("\n"));
  const [agentMap, setAgentMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]!, [presetId]);

  function stepAgent(step: PresetStep, index: number): string {
    const key = `${preset.id}:${step.key}`;
    const chosen = agentMap[key];
    if (chosen && state.agents.some((a) => a.id === chosen)) return chosen;
    return pickAgent(state.agents, step.hints, index);
  }

  async function apply(event: FormEvent) {
    event.preventDefault();
    const goalText = goal.trim();
    const allowedPaths = allowedText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!goalText || !allowedPaths.length || !state.agents.length) return;
    setSaving(true); setError("");
    const taken = new Set(state.snapshot.tasks.map((t) => t.id));
    const base = slug(goalText);
    const idByKey = new Map<string, string>();
    const drafts: TaskDraft[] = preset.steps.map((step, index) => {
      let id = `${base}-${step.key}`;
      while (taken.has(id)) id = `${base}-${step.key}-${Math.random().toString(36).slice(2, 6)}`;
      taken.add(id);
      idByKey.set(step.key, id);
      const shortGoal = goalText.length > 56 ? `${goalText.slice(0, 55)}…` : goalText;
      return {
        id,
        title: `${step.titlePrefix}: ${shortGoal}`,
        instruction: `${step.instructionPrefix}\n\n${goalText}`,
        agentId: stepAgent(step, index),
        dependsOn: (step.after ?? []).map((key) => idByKey.get(key)!).filter(Boolean),
        allowedPaths,
      };
    });
    try {
      for (const draft of drafts) await api.createTask(draft);
      onCreated(drafts[0]!.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return <dialog className="review-dialog preset-dialog" ref={dialog} aria-labelledby="preset-title"
    onCancel={(event) => { if (saving) event.preventDefault(); else onClose(); }}>
    <header className="review-header">
      <div>
        <div className="eyebrow">İŞ AKIŞI ŞABLONLARI</div>
        <h2 id="preset-title">Hazır çoklu ajan zinciri başlat</h2>
      </div>
      <div className="dialog-close-wrap">
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" disabled={saving} aria-label="Şablon penceresini kapat" onClick={onClose}>×</button>
      </div>
    </header>
    <form onSubmit={(e) => void apply(e)}>
      <div className="review-content">
        {error && <p className="file-error" role="alert">{error}</p>}
        <div className="preset-cards" role="radiogroup" aria-label="Şablon seçimi">
          {PRESETS.map((item) => <button key={item.id} type="button" role="radio" aria-checked={item.id === preset.id}
            className={`preset-card ${item.id === preset.id ? "on" : ""}`} onClick={() => setPresetId(item.id)}>
            <strong>{item.name}</strong>
            <small>{item.description}</small>
          </button>)}
        </div>
        <label className="plan-goal">Hedef / Kapsam açıklaması
          <textarea required rows={3} maxLength={4000} value={goal} disabled={saving}
            placeholder="ör. Kullanıcı ayarları sayfasına tema ve bildirim tercihleri ekle"
            onChange={(e) => setGoal(e.target.value)} />
        </label>
        <label className="plan-goal">İzinli dosya desenleri
          <textarea required rows={2} value={allowedText} disabled={saving}
            onChange={(e) => setAllowedText(e.target.value)} />
        </label>
        <ol className="preset-steps">
          {preset.steps.map((step, index) => {
            const chosenAgent = stepAgent(step, index);
            return <li key={step.key} style={laneStyle(state, chosenAgent)}>
              <div className="preset-step-row">
                <span className="preset-step-idx">ADIM 0{index + 1}</span>
                <strong>{step.titlePrefix}</strong>
                <select aria-label={`${step.titlePrefix} ajanı`} value={chosenAgent} disabled={saving}
                  onChange={(e) => setAgentMap((prev) => ({ ...prev, [`${preset.id}:${step.key}`]: e.target.value }))}>
                  {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id}</option>)}
                </select>
              </div>
              <small>{step.instructionPrefix} {step.after?.length ? ` · Önce: ${step.after.join(", ")}` : " · Bağımsız başlar"}</small>
            </li>;
          })}
        </ol>
      </div>
      <footer className="review-actions">
        <button type="button" disabled={saving} onClick={onClose}>Vazgeç</button>
        <button type="submit" className="primary" disabled={saving || !goal.trim() || !state.agents.length}>
          {saving ? "Oluşturuluyor…" : `Şablonu uygula (${preset.steps.length} görev)`}
        </button>
      </footer>
    </form>
  </dialog>;
}
