import { useState } from "react";
import type { PermissionRule, PermissionRuleAction } from "../src/core/permissions.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

export function ProjectSettings({ state, api, locale = "tr" }: { state: DesktopState; api: DesktopAPI; locale?: LocalePreference }) {
  const current = state.snapshot.project.settings ?? {};
  const [testCommand, setTestCommand] = useState(current.testCommand ?? "");
  const [autoContinue, setAutoContinue] = useState(!!current.autoContinue);
  const [maxCostUsd, setMaxCostUsd] = useState(current.maxCostUsd !== undefined ? String(current.maxCostUsd) : "");
  const [maxTokens, setMaxTokens] = useState(current.maxTokens !== undefined ? String(current.maxTokens) : "");
  const [taskTimeoutSec, setTaskTimeoutSec] = useState(current.taskTimeoutSec !== undefined ? String(current.taskTimeoutSec) : "");
  const [autoReviewAgentId, setAutoReviewAgentId] = useState(current.autoReviewAgentId ?? "");
  const [managerAgentId, setManagerAgentId] = useState(current.managerAgentId ?? "");
  const [managerMaxRounds, setManagerMaxRounds] = useState(String(current.managerMaxRounds ?? 3));
  const [managerEscalateAgentId, setManagerEscalateAgentId] = useState(current.managerEscalateAgentId ?? "");
  const [rules, setRules] = useState<PermissionRule[]>(() => current.permissionRules ?? []);
  const [ruleKind, setRuleKind] = useState<PermissionRule["kind"]>("command");
  const [ruleAction, setRuleAction] = useState<PermissionRuleAction>("allow");
  const [rulePattern, setRulePattern] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const parsedCost = maxCostUsd.trim() ? Number(maxCostUsd.trim()) : undefined;
  const parsedTokens = maxTokens.trim() ? Number(maxTokens.trim()) : undefined;
  const parsedTimeout = taskTimeoutSec.trim() ? Number(taskTimeoutSec.trim()) : undefined;
  const parsedRounds = managerAgentId ? Number(managerMaxRounds) : undefined;

  const changed = testCommand.trim() !== (current.testCommand ?? "")
    || autoContinue !== !!current.autoContinue
    || parsedCost !== current.maxCostUsd
    || parsedTokens !== current.maxTokens
    || parsedTimeout !== current.taskTimeoutSec
    || (autoReviewAgentId || undefined) !== current.autoReviewAgentId
    || (managerAgentId || undefined) !== current.managerAgentId
    || (managerAgentId ? parsedRounds !== (current.managerMaxRounds ?? 3) : false)
    || ((managerAgentId && managerEscalateAgentId) || undefined) !== current.managerEscalateAgentId
    || JSON.stringify(rules) !== JSON.stringify(current.permissionRules ?? []);

  function addRule() {
    const pattern = rulePattern.trim();
    if (!pattern || rules.length >= 50) return;
    setRules((prev) => [...prev, { id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind: ruleKind, pattern, action: ruleAction }]);
    setRulePattern("");
  }

  return <section className="provider-test project-settings" aria-labelledby="project-settings-title">
    <h3 id="project-settings-title">{t(locale, "settings.title")}</h3>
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
          managerAgentId: managerAgentId || undefined,
          managerMaxRounds: managerAgentId ? parsedRounds : undefined,
          managerEscalateAgentId: managerAgentId ? managerEscalateAgentId || undefined : undefined,
          permissionRules: rules.length ? rules : undefined,
        });
        setMessage(t(locale, "settings.saved"));
      } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
      finally { setSaving(false); }
    }}>
      <label>{t(locale, "settings.testCommand")}
        <input name="testCommand" value={testCommand} maxLength={1000} disabled={state.busy || saving}
          placeholder={t(locale, "settings.testPlaceholder")} onChange={(event) => setTestCommand(event.target.value)} />
        <span className="form-help">{t(locale, "settings.testHelp")}</span>
      </label>

      <div className="settings-grid">
        <label>{t(locale, "settings.maxCost")}
          <input type="number" step="0.01" min="0.01" max="10000" value={maxCostUsd} disabled={state.busy || saving}
            placeholder={t(locale, "settings.unlimited")} onChange={(e) => setMaxCostUsd(e.target.value)} />
        </label>
        <label>{t(locale, "settings.maxTokens")}
          <input type="number" step="1000" min="1" max="1000000000" value={maxTokens} disabled={state.busy || saving}
            placeholder={t(locale, "settings.unlimited")} onChange={(e) => setMaxTokens(e.target.value)} />
        </label>
        <label>{t(locale, "settings.timeout")}
          <input type="number" step="10" min="10" max="86400" value={taskTimeoutSec} disabled={state.busy || saving}
            placeholder={t(locale, "settings.unlimited")} onChange={(e) => setTaskTimeoutSec(e.target.value)} />
        </label>
      </div>

      <fieldset className="perm-rules-box">
        <legend>{t(locale, "settings.rules")}</legend>
        {!!rules.length && <ul className="perm-rule-list">
          {rules.map((rule) => <li key={rule.id}>
            <span className={`perm-rule-badge ${rule.action}`}>{t(locale, `rule.${rule.action}`)}</span>
            <span className="perm-rule-kind">{t(locale, `rule.${rule.kind}`)}</span>
            <code>{rule.pattern}</code>
            <button type="button" className="small" disabled={state.busy || saving}
              aria-label={t(locale, "settings.deleteRule")} onClick={() => setRules((prev) => prev.filter((item) => item.id !== rule.id))}>×</button>
          </li>)}
        </ul>}
        <div className="perm-rule-add">
          <select aria-label={t(locale, "settings.ruleKind")} value={ruleKind} disabled={state.busy || saving}
            onChange={(e) => setRuleKind(e.target.value as PermissionRule["kind"])}>
            <option value="command">{t(locale, "rule.command")}</option>
            <option value="file">{t(locale, "rule.file")}</option>
            <option value="any">{t(locale, "rule.any")}</option>
          </select>
          <select aria-label={t(locale, "settings.ruleAction")} value={ruleAction} disabled={state.busy || saving}
            onChange={(e) => setRuleAction(e.target.value as PermissionRuleAction)}>
            <option value="allow">{t(locale, "rule.allow")}</option>
            <option value="ask">{t(locale, "rule.ask")}</option>
            <option value="deny">{t(locale, "rule.deny")}</option>
          </select>
          <input value={rulePattern} aria-label={t(locale, "settings.rulePattern")} maxLength={300} disabled={state.busy || saving}
            placeholder={t(locale, "settings.rulePlaceholder")}
            onChange={(e) => setRulePattern(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRule(); } }} />
          <button type="button" className="small" disabled={state.busy || saving || !rulePattern.trim()} onClick={addRule}>{t(locale, "settings.addRule")}</button>
        </div>
      </fieldset>

      <label>{t(locale, "settings.autoReview")}
        <select aria-label={t(locale, "settings.autoReview")} value={autoReviewAgentId} disabled={state.busy || saving}
          onChange={(e) => setAutoReviewAgentId(e.target.value)}>
          <option value="">{t(locale, "settings.autoReviewOff")}</option>
          {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id} ({agent.provider})</option>)}
        </select>
        <span className="form-help">{t(locale, "settings.autoReviewHelp")}</span>
      </label>

      <fieldset className="perm-rules-box manager-box">
        <legend>{t(locale, "manager.title")}</legend>
        <label>{t(locale, "manager.agent")}
          <select aria-label={t(locale, "manager.agent")} value={managerAgentId} disabled={state.busy || saving}
            onChange={(e) => setManagerAgentId(e.target.value)} data-testid="manager-agent">
            <option value="">{t(locale, "manager.off")}</option>
            {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id} ({agent.provider})</option>)}
          </select>
          <span className="form-help">{t(locale, "manager.help")}</span>
        </label>
        {managerAgentId && <div className="settings-grid">
          <label>{t(locale, "manager.rounds")}
            <input type="number" min="1" max="10" step="1" value={managerMaxRounds} disabled={state.busy || saving}
              onChange={(e) => setManagerMaxRounds(e.target.value)} />
          </label>
          <label>{t(locale, "manager.escalate")}
            <select aria-label={t(locale, "manager.escalate")} value={managerEscalateAgentId} disabled={state.busy || saving}
              onChange={(e) => setManagerEscalateAgentId(e.target.value)}>
              <option value="">{t(locale, "manager.escalateNone")}</option>
              {state.agents.map((agent) => <option key={agent.id} value={agent.id}>@{agent.id} ({agent.provider})</option>)}
            </select>
          </label>
        </div>}
        {managerAgentId && !managerEscalateAgentId && <span className="form-help">{t(locale, "manager.escalateMissing")}</span>}
        {managerAgentId && <span className="form-help">{t(locale, "manager.escalateHelp")}</span>}
      </fieldset>

      <label className="check-row">
        <input type="checkbox" checked={autoContinue} disabled={state.busy || saving} onChange={(event) => setAutoContinue(event.target.checked)} />
        <span><b>{t(locale, "settings.autoContinue")}</b> · {t(locale, "settings.autoContinueHelp")}</span>
      </label>
      <div className="provider-test-actions">
        <small role="status">{message}</small>
        <button className="primary" disabled={state.busy || saving || !changed}>{t(locale, saving ? "form.saving" : "settings.save")}</button>
      </div>
    </form>
  </section>;
}
