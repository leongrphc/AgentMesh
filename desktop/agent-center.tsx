import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import type { ProviderMessageInput, ProviderMessageResult } from "../src/adapters/provider-message.js";
import type { TerminalInfo } from "../src/desktop/terminals.js";
import { AgentSettings } from "./agent-settings.js";
import { ProjectSettings } from "./project-settings.js";
import { ModelPicker } from "./model-picker.js";
import { DEFAULT_FREE_OPENCODE_MODEL } from "../src/core/model-defaults.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import "./styles/dialogs.css";
const NativeTerminal = lazy(() => import("./terminal.js").then((module) => ({ default: module.TerminalView })));

export function AgentCenter({ state, api, onOpenStorage, onClose, locale = "tr" }: {
  state: DesktopState; api: DesktopAPI; onOpenStorage?: () => void; onClose: () => void; locale?: LocalePreference;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState<ProviderMessageInput["provider"]>("codex");
  const [model, setModel] = useState("");
  const [transport, setTransport] = useState<"terminal" | "exec" | "server">("terminal");
  const [native, setNative] = useState<TerminalInfo>();
  const nativeRef = useRef<TerminalInfo>(undefined);
  const live = useRef(true);
  const [message, setMessage] = useState("Selam");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ProviderMessageResult>();
  const [sentMessage, setSentMessage] = useState("");
  function close() { if (sending) void api.cancelProviderTest(); onClose(); }
  useEffect(() => { dialog.current?.showModal(); return () => {
    live.current = false;
    if (nativeRef.current) void api.terminalClose(nativeRef.current.id).catch(() => {});
  }; }, [api]);
  return <dialog ref={dialog} className={`review-dialog agent-center${native ? " native-mode" : ""}`} aria-labelledby="agent-center-title" onCancel={close}>
    <div className="review-header"><div><div className="eyebrow">{t(locale, "center.eyebrow")}</div><h2 id="agent-center-title">{t(locale, "center.title")}</h2></div><div className="dialog-close-wrap"><kbd className="esc-hint" aria-hidden>ESC</kbd><button className="icon-button" aria-label={t(locale, "center.close")} onClick={close}>×</button></div></div>
    <div className="review-content"><p className="agent-center-intro">{t(locale, "center.intro")}</p>
      {!state.demo && <ProjectSettings key={state.snapshot.project.id} state={state} api={api} locale={locale} />}
      {error && <p className="file-error" role="alert">{error}</p>}
      <div className="agent-grid">{state.agents.map((agent) => { const health = state.health[agent.id]; return <article className="agent-card" key={agent.id}>
        <div className="agent-card-header"><h3>{agent.id}</h3><span className={`health-status ${health?.status ?? "unchecked"}`}>{t(locale, health ? `health.${health.status}` : "health.unchecked")}</span></div>
        <dl><dt>{t(locale, "center.provider")}</dt><dd>{state.demo ? "Mock" : agent.provider}</dd><dt>{t(locale, "center.connection")}</dt><dd>{state.demo ? t(locale, "center.localDemo") : agent.provider === "copilot" ? "Native CLI / Official SDK" : agent.transport === "app-server" ? "CLI / App Server" : agent.transport === "server" ? "CLI / HTTP Server" : "CLI / exec"}</dd><dt>Model</dt><dd>{agent.model ?? t(locale, state.demo ? "center.unused" : "props.providerDefault")}</dd>{agent.provider === "codex" && !state.demo && <><dt>{t(locale, "center.profile")}</dt><dd>{agent.codexHome ? state.codexProfiles.find((profile) => profile.path === agent.codexHome)?.name ?? agent.codexHome : t(locale, "center.defaultProfile")}</dd></>}<dt>{t(locale, "center.role")}</dt><dd>{agent.role ?? agent.id}</dd><dt>{t(locale, "center.permissions")}</dt><dd>{t(locale, agent.interactivePermissions ? "center.permInteractive" : "center.permNone")}</dd></dl>
        {health && <><p>{health.detail}</p><small>{t(locale, "center.lastCheck").replace("{time}", new Date(health.checkedAt).toLocaleString(locale === "en" ? "en-US" : "tr-TR"))}</small></>}
        <p>{t(locale, "center.messages").replace("{how}", t(locale, agent.liveMessages ? "center.messagesLive" : "center.messagesNext"))}</p>
      </article>; })}</div>
      <AgentSettings state={state} api={api} locale={locale} />
      <section className="provider-test" aria-labelledby="provider-test-title">
        <h3 id="provider-test-title">{t(locale, "center.testTitle")}</h3>
        <p>{t(locale, "center.testIntro")}</p>
        <form onSubmit={async (event) => {
          event.preventDefault(); setError(""); setResult(undefined); setSending(true); setSentMessage(message);
          try {
            if (provider === "opencode" && transport === "terminal") {
              const info = await api.openProviderTerminal(model.trim() || undefined);
              if (!live.current) { await api.terminalClose(info.id); return; }
              nativeRef.current = info; setNative(info);
            } else setResult(await api.testProvider({ provider, message, ...(provider === "opencode" ? { transport: transport as "exec" | "server" } : {}), ...(model.trim() ? { model: model.trim() } : {}) }));
          }
          catch (e) { setError(String(e)); } finally { setSending(false); }
        }}>
          <div className="provider-test-fields"><label>{t(locale, "center.provider")}<select aria-label={t(locale, "center.testProvider")} value={provider} disabled={sending || !!native} onChange={(e) => { setProvider(e.target.value as ProviderMessageInput["provider"]); setModel(e.target.value === "opencode" ? DEFAULT_FREE_OPENCODE_MODEL : ""); }}><option value="codex">Codex · App Server</option><option value="opencode">OpenCode</option><option value="antigravity">Antigravity · CLI</option><option value="claude">{t(locale, "center.claudeKey")}</option><option value="copilot">GitHub Copilot · Native SDK</option></select></label>
          <ModelPicker locale={locale} api={api} provider={provider} value={model} onChange={setModel} disabled={sending || !!native}
            ariaLabel={t(locale, "center.testModel")}
            placeholder={provider === "opencode" ? t(locale, "center.opencodeDefault") : t(locale, "props.providerDefault")} /></div>
          {provider === "opencode" && <label>{t(locale, "center.connection")}<select aria-label={t(locale, "center.opencodeConnection")} value={transport} disabled={sending || !!native} onChange={(e) => setTransport(e.target.value as typeof transport)}><option value="terminal">{t(locale, "center.terminalOption")}</option><option value="exec">{t(locale, "center.execOption")}</option><option value="server">{t(locale, "center.serverOption")}</option></select></label>}
          {provider === "opencode" && transport !== "terminal" && <p className="terminal-note">{t(locale, "center.freeNote")}</p>}
          {provider === "opencode" && transport === "terminal" ? <p className="terminal-note">{t(locale, "center.terminalNote")}</p> : <label>{t(locale, "center.message")}<textarea aria-label={t(locale, "center.messageAria")} maxLength={2000} rows={3} value={message} disabled={sending} onChange={(e) => setMessage(e.target.value)} /></label>}
          <div className="provider-test-actions"><small>{t(locale, provider === "opencode" && transport === "terminal" ? "center.nativeNote" : "center.sendNote")}</small>{sending && <button type="button" onClick={() => void api.cancelProviderTest()}>{t(locale, "center.cancelTest")}</button>}<button type="submit" className="primary" data-testid="send-provider-message" disabled={sending || !!native || !!state.testingProvider || state.busy || state.checkingAgents || !message.trim()}>{t(locale, sending ? "center.preparing" : provider === "opencode" && transport === "terminal" ? "center.openTerminal" : "center.send")}</button></div>
        </form>
        {native && <div className="provider-tui" data-native-terminal-id={native.id}><button type="button" data-testid="close-native-opencode" onClick={async () => {
          try { await api.terminalClose(native.id); nativeRef.current = undefined; setNative(undefined); }
          catch (e) { setError(String(e)); }
        }}>{t(locale, "center.closeOpencode")}</button><Suspense fallback={<p>{t(locale, "center.terminalLoading")}</p>}><NativeTerminal info={native} api={api} visible autoFocus /></Suspense></div>}
        {result && <div className="provider-test-result" role="status"><small>{result.provider}{result.transport ? ` / ${result.transport}` : ""} · {result.model ?? t(locale, "center.defaultModel")} · {t(locale, "center.answered").replace("{s}", (result.elapsedMs / 1000).toFixed(1))}</small><p><b>{t(locale, "center.you")}</b> {sentMessage}</p><pre>{result.response}</pre></div>}
      </section>
    </div><div className="review-actions">{onOpenStorage && <button type="button" onClick={() => { onClose(); onOpenStorage(); }}>{t(locale, "center.storage")}</button>}<span className="review-actions-spacer" /><button data-testid="check-agents" className="primary" disabled={state.busy || state.checkingAgents} onClick={async () => { setError(""); try { await api.checkAgents(); } catch (e) { setError(String(e)); } }}>{t(locale, state.checkingAgents ? "center.checking" : "center.check")}</button></div>
  </dialog>;
}
