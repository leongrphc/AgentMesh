import { useState } from "react";
import type { DesktopAPI, DesktopState } from "../src/desktop/contracts.js";

export function PermissionPanel({ state, api, pending, act }: {
  state: DesktopState;
  api: DesktopAPI;
  pending: boolean;
  act: (action: () => Promise<unknown>) => void;
}) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  if (!state.permissions.length) return null;
  return <section className="permission-panel" aria-label="Bekleyen izinler">
    <h2>Ajan onayınızı bekliyor <span>{state.permissions.length}</span></h2>
    {state.permissions.map((request) => {
      const reason = reasons[request.id] ?? "";
      return <article key={request.id}>
        <div className="permission-title">
          <b>{request.taskId}</b>
          <span>
            {request.provider} · {request.kind === "command" ? "Komut izni" : "Dosya izni"} ·{" "}
            {new Date(request.expiresAt).toLocaleTimeString("tr-TR")} tarihine kadar
          </span>
        </div>
        <pre>{request.description}</pre>
        <input className="perm-deny-reason" maxLength={300} value={reason} disabled={pending}
          aria-label="Reddetme gerekçesi (isteğe bağlı)"
          placeholder="Reddetme gerekçesi (isteğe bağlı)…"
          onChange={(event) => setReasons((prev) => ({ ...prev, [request.id]: event.target.value }))} />
        <div className="permission-actions">
          <small>Hassas değerler maskelenmiş olabilir. Karar yalnızca bu istek için geçerlidir.</small>
          <button disabled={pending}
            onClick={() => act(() => api.decidePermission(request.id, request.executionId, request.digest, "deny", reason.trim() || undefined))}>Reddet</button>
          <button className="primary" disabled={pending}
            onClick={() => act(() => api.decidePermission(request.id, request.executionId, request.digest, "allow_once"))}>Bir kez izin ver</button>
        </div>
      </article>;
    })}
  </section>;
}
