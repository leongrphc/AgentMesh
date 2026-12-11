import { useState } from "react";
import type { PermissionRule, PermissionRuleAction } from "../src/core/permissions.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";

const ACTION_LABEL: Record<PermissionRuleAction, string> = { allow: "Otomatik izin", ask: "Daima sor", deny: "Engelle" };
const KIND_LABEL: Record<PermissionRule["kind"], string> = { any: "Tümü", command: "Komut", file: "Dosya" };

export function ProjectSettings({ state, api }: { state: DesktopState; api: DesktopAPI }) {
  const current = state.snapshot.project.settings ?? {};
  const [testCommand, setTestCommand] = useState(current.testCommand ?? "");
  const [autoContinue, setAutoContinue] = useState(!!current.autoContinue);
  const [maxCostUsd, setMaxCostUsd] = useState(current.maxCostUsd !== undefined ? String(current.maxCostUsd) : "");
  const [maxTokens, setMaxTokens] = useState(current.maxTokens !== undefined ? String(current.maxTokens) : "");
  const [taskTimeoutSec, setTaskTimeoutSec] = useState(current.taskTimeoutSec !== undefined ? String(current.taskTimeoutSec) : "");
  const [autoReviewAgentId, setAutoReviewAgentId] = useState(current.autoReviewAgentId ?? "");
  const [rules, setRules] = useState<PermissionRule[]>(() => current.permissionRules ?? []);
  const [ruleKind, setRuleKind] = useState<PermissionRule["kind"]>("command");
  const [ruleAction, setRuleAction] = useState<PermissionRuleAction>("allow");
  const [rulePattern, setRulePattern] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const parsedCost = maxCostUsd.trim() ? Number(maxCostUsd.trim()) : undefined;
  const parsedTokens = maxTokens.trim() ? Number(maxTokens.trim()) : undefined;
  const parsedTimeout = taskTimeoutSec.trim() ? Number(taskTimeoutSec.trim()) : undefined;

  const changed = testCommand.trim() !== (current.testCommand ?? "")
    || autoContinue !== !!current.autoContinue
    || parsedCost !== current.maxCostUsd
    || parsedTokens !== current.maxTokens
    || parsedTimeout !== current.taskTimeoutSec
    || (autoReviewAgentId || undefined) !== current.autoReviewAgentId
    || JSON.stringify(rules) !== JSON.stringify(current.permissionRules ?? []);

  function addRule() {
    const pattern = rulePattern.trim();
    if (!pattern || rules.length >= 50) return;
    setRules((prev) => [...prev, { id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind: ruleKind, pattern, action: ruleAction }]);
    setRulePattern("");
  }

  return <section className="provider-test project-settings" aria-labelledby="project-settings-title">
    <h3 id="project-settings-title">Proje ayarları</h3>
    <form onSubmit={async (event) => {
      event.preventDefault(); setSaving(true); setMessage("");
      try {
        await api.updateSettings({
          ...current,
          testCommand: testCommand.trim() || undefined,
          autoContinue,
          maxCostUsd: parsedCost,
          maxTokens: parsedTokens,
          taskTimeoutSec: parsedTimeout,
          autoReviewAgentId: autoReviewAgentId || undefined,
          permissionRules: rules.length ? rules : undefined,
        });
        setMessage("Kaydedildi.");
      } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
      finally { setSaving(false); }
    }}>
      <label>Test komutu
        <input name="testCommand" value={testCommand} maxLength={1000} disabled={state.busy || saving}
          placeholder="ör. npm ci && npm test" onChange={(event) => setTestCommand(event.target.value)} />
        <span className="form-help">Her görev bittiğinde AgentMesh bu komutu görevin çalışma alanında kendisi çalıştırır ve sonucu incelemede “Doğrulandı” olarak gösterir. Boş bırakılırsa çalıştırılmaz.</span>
      </label>

      <div className="settings-grid">
        <label>Maks. maliyet (USD)
          <input type="number" step="0.01" min="0.01" max="10000" value={maxCostUsd} disabled={state.busy || saving}
            placeholder="Sınırsız" onChange={(e) => setMaxCostUsd(e.target.value)} />
        </label>
        <label>Maks. token bütçesi
          <input type="number" step="1000" min="1" max="1000000000" value={maxTokens} disabled={state.busy || saving}
            placeholder="Sınırsız" onChange={(e) => setMaxTokens(e.target.value)} />
        </label>
        <label>Görev zaman aşımı (sn)
          <input type="number" step="10" min="10" max="86400" value={taskTimeoutSec} disabled={state.busy || saving}
            placeholder="Sınırsız" onChange={(e) => setTaskTimeoutSec(e.target.value)} />
        </label>
      </div>

      <fieldset className="perm-rules-box">
        <legend>İzin kuralları (Full Mode önceliği)</legend>
        {!!rules.length && <ul className="perm-rule-list">
          {rules.map((rule) => <li key={rule.id}>
            <span className={`perm-rule-badge ${rule.action}`}>{ACTION_LABEL[rule.action]}</span>
            <span className="perm-rule-kind">{KIND_LABEL[rule.kind]}</span>
            <code>{rule.pattern}</code>
            <button type="button" className="small" disabled={state.busy || saving}
              aria-label="Kuralı sil" onClick={() => setRules((prev) => prev.filter((item) => item.id !== rule.id))}>×</button>
          </li>)}
        </ul>}
        <div className="perm-rule-add">
          <select aria-label="Kural türü" value={ruleKind} disabled={state.busy || saving}
            onChange={(e) => setRuleKind(e.target.value as PermissionRule["kind"])}>
            <option value="command">Komut</option>
            <option value="file">Dosya</option>
            <option value="any">Tümü</option>
          </select>
          <select aria-label="Kural eylemi" value={ruleAction} disabled={state.busy || saving}
            onChange={(e) => setRuleAction(e.target.value as PermissionRuleAction)}>
            <option value="allow">Otomatik izin</option>
            <option value="ask">Daima sor</option>
            <option value="deny">Engelle</option>
          </select>
          <input value={rulePattern} aria-label="Kural deseni" maxLength={300} disabled={state.busy || saving}
            placeholder="ör. *npm test* veya *git push*"
            onChange={(e) => setRulePattern(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRule(); } }} />
          <button type="button" className="small" disabled={state.busy || saving || !rulePattern.trim()} onClick={addRule}>Kural ekle</button>
        </div>
      </fieldset>

      <label>Otomatik çapraz inceleme ajanı
        <select aria-label="Otomatik çapraz inceleme ajanı" value={autoReviewAgentId} disabled={state.busy || saving}
          onChange={(e) => setAutoReviewAgentId(e.target.value)}>
          <option value="">Kapalı (yalnızca elle tetiklenir)</option>
          {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id} ({agent.provider})</option>)}
        </select>
        <span className="form-help">Seçilirse incelemeye düşen görevler ikinci ajan tarafından salt okunur incelenir (Full Mode kapalıyken).</span>
      </label>

      <label className="check-row">
        <input type="checkbox" checked={autoContinue} disabled={state.busy || saving} onChange={(event) => setAutoContinue(event.target.checked)} />
        <span><b>Otomatik devam</b> · Onayladığınızda ya da değişiklik istediğinizde, başlamaya hazır görevler beklemeden başlar.</span>
      </label>
      <div className="provider-test-actions">
        <small role="status">{message}</small>
        <button className="primary" disabled={state.busy || saving || !changed}>{saving ? "Kaydediliyor…" : "Ayarları kaydet"}</button>
      </div>
    </form>
  </section>;
}
