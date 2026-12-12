import { useState } from "react";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";

export function PermissionPanel({ state, api, pending, act, locale = "tr" }: {
  locale?: LocalePreference;
  state: DesktopState;
  api: DesktopAPI;
  pending: boolean;
  act: (action: () => Promise<unknown>) => void;
}) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  if (!state.permissions.length) return null;
  return <section className="permission-panel" aria-label={t(locale, "perm.label")}>
    <h2>{t(locale, "perm.title")} <span>{state.permissions.length}</span></h2>
    {state.permissions.map((request) => {
      const reason = reasons[request.id] ?? "";
      return <article key={request.id}>
        <div className="permission-title">
          <b>{request.taskId}</b>
          <span>
            {request.provider} · {t(locale, request.kind === "command" ? "perm.command" : "perm.file")} ·{" "}
            {t(locale, "perm.until").replace("{time}", new Date(request.expiresAt).toLocaleTimeString(locale === "en" ? "en-US" : "tr-TR"))}
          </span>
        </div>
        <pre>{request.description}</pre>
        <input className="perm-deny-reason" maxLength={300} value={reason} disabled={pending}
          aria-label={t(locale, "perm.reason")}
          placeholder={t(locale, "perm.reasonPlaceholder")}
          onChange={(event) => setReasons((prev) => ({ ...prev, [request.id]: event.target.value }))} />
        <div className="permission-actions">
          <small>{t(locale, "perm.note")}</small>
          <button disabled={pending}
            onClick={() => act(() => api.decidePermission(request.id, request.executionId, request.digest, "deny", reason.trim() || undefined))}>{t(locale, "perm.deny")}</button>
          <button className="primary" disabled={pending}
            onClick={() => act(() => api.decidePermission(request.id, request.executionId, request.digest, "allow_once"))}>{t(locale, "perm.allow")}</button>
        </div>
      </article>;
    })}
  </section>;
}
