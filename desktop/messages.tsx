import { useEffect, useRef, useState } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";
import type { MessageDraft, HistoryPage, MessageHistoryEntry } from "../src/core/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

export function Messages({ state, api, taskId, selectedOnly, locale = "tr" }: {
  state: DesktopState; api: DesktopAPI; taskId?: string; selectedOnly: boolean; locale?: LocalePreference;
}) {
  const [to, setTo] = useState("*");
  const [kind, setKind] = useState<MessageDraft["kind"]>("progress");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submission = useRef<{ content: string; key: string }>(undefined);
  const inbox = state.snapshot.inboxes.find((inbox) => inbox.taskId === taskId);
  const agent = state.agents.find((agent) => agent.id === to);
  return <div className="messages-panel">
    <form data-testid="project-message-form" onSubmit={async (event) => {
      event.preventDefault(); setSending(true); setError(""); setNotice("");
      const content = JSON.stringify({ to, kind, body });
      if (submission.current?.content !== content) submission.current = { content, key: crypto.randomUUID() };
      try {
        await api.sendMessage({ to, kind, body, idempotencyKey: submission.current.key });
        setBody(""); submission.current = undefined;
        setNotice(t(locale, "msg.saved"));
      } catch (error) { setError(String(error)); }
      finally { setSending(false); }
    }}>
      <div className="message-fields">
        <label>{t(locale, "msg.to")}<select aria-label={t(locale, "msg.toAria")} value={to} disabled={sending} onChange={(event) => setTo(event.target.value)}>
          <option value="*">{t(locale, "msg.all")}</option>{state.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.id}</option>)}
        </select></label>
        <label>{t(locale, "msg.kind")}<select aria-label={t(locale, "msg.kindAria")} value={kind} disabled={sending} onChange={(event) => setKind(event.target.value as MessageDraft["kind"])}>
          <option value="progress">{t(locale, "msg.progress")}</option><option value="question">{t(locale, "msg.question")}</option>
        </select></label>
      </div>
      <label>{t(locale, "msg.body")}<textarea aria-label={t(locale, "msg.bodyAria")} rows={3} maxLength={16384} required value={body} disabled={sending}
        onChange={(event) => setBody(event.target.value)} /></label>
      <p>{t(locale, agent ? agent.liveMessages ? "msg.live" : "msg.nextRun" : "msg.broadcast")}</p>
      <button type="submit" className="primary" disabled={sending || !body.trim()}>{t(locale, sending ? "form.saving" : "msg.send")}</button>
      {error && <p className="file-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
    {inbox && <p className="inbox-status">{t(locale, "msg.inbox").replace("{cursor}", String(inbox.cursor)).replace("{pending}", String(inbox.pending)).replace("{uncertain}", String(inbox.uncertain))}</p>}
    <MessageHistory key={JSON.stringify([taskId, selectedOnly])} locale={locale} state={state} api={api} taskId={selectedOnly ? taskId : undefined} />
  </div>;
}


function MessageHistory({ state, api, taskId, locale }: { state: DesktopState; api: DesktopAPI; taskId?: string; locale: LocalePreference }) {
  const [page, setPage] = useState<HistoryPage<MessageHistoryEntry>>();
  const [cursors, setCursors] = useState<number[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const before = cursors.at(-1);
  const { id, workspaceRoot } = state.snapshot.project;
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError("");
    void api.messageHistory(id, workspaceRoot, taskId, before).then(result => {
      if (!cancelled) setPage(result);
    }, reason => { if (!cancelled) setError(String(reason)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, workspaceRoot, taskId, before, refresh, state.historyCounts.messageRevision, api]);
  return <section aria-label={t(locale, "msg.history")} aria-busy={loading}>
    <h3>{t(locale, "msg.history")}{page ? ` · ${page.total}` : ""}</h3>
    {loading && <p role="status">{t(locale, "msg.loading")}</p>}
    {error && <p className="file-error" role="alert">{error}</p>}
    {page && !page.entries.length && <p className="empty">{t(locale, "msg.none")}</p>}
    {page?.entries.map(({ message, deliveries, deliveryCount }) => <article className="context-item" key={message.id}>
      <b>{message.from === "@user" ? t(locale, "msg.you") : message.from} → {message.to === "*" ? t(locale, "msg.all") : message.to}</b>
      <p>{message.body}</p><small>{message.kind} · {message.taskId === "@user" ? t(locale, "msg.userMessage") : message.taskId}</small>
      <p className="message-deliveries">{deliveries.length ? deliveries.map(delivery =>
        <span key={delivery.taskId}>{delivery.taskId}: {t(locale, `msg.${delivery.status}`)}{t(locale, delivery.mode === "live" ? "msg.modeLive" : "msg.modePrompt")}</span>) : t(locale, "msg.waiting")}</p>
      {deliveryCount > deliveries.length && <p>{t(locale, "msg.more").replace("{n}", String(deliveryCount - deliveries.length))}</p>}
    </article>)}
    <div className="context-actions">
      <button disabled={loading || !cursors.length} onClick={() => setCursors(previous => previous.slice(0, -1))}>{t(locale, "msg.newer")}</button>
      <button disabled={loading || !page?.nextBefore} onClick={() => { if (page?.nextBefore) setCursors(previous => [...previous, page.nextBefore!]); }}>{t(locale, "msg.older")}</button>
      <button disabled={loading} onClick={() => { setCursors([]); setRefresh(value => value + 1); }}>{t(locale, "msg.latest")}</button>
    </div>
  </section>;
}
