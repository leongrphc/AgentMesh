import { useEffect, useMemo, useRef, useState } from "react";
import type { TaskRecord, TaskStatus } from "../src/core/contracts.js";
import type { DesktopState } from "../src/desktop/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";
import { blockedChains } from "./dag-model.js";
import "./styles/dialogs.css";

const STATUS_COLOR: Record<TaskStatus, string> = {
  pending: "var(--st-pending)",
  running: "var(--st-running)",
  completed: "var(--st-done)",
  pending_review: "var(--st-review)",
  failed: "var(--st-failed)",
  blocked: "var(--st-failed)",
  needs_review: "var(--st-failed)",
  cancelled: "var(--st-cancel)",
};

export function DagView({ state, selectedId, onSelect, onClose, locale = "tr" }: {
  state: DesktopState;
  locale?: LocalePreference;
  selectedId?: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { tasks } = state.snapshot;
  const [zoom, setZoom] = useState(1);
  const [focusId, setFocusId] = useState(selectedId ?? tasks[0]?.id ?? "");

  useEffect(() => { dialog.current?.showModal(); }, []);

  const layout = useMemo(() => {
    const known = new Map(tasks.map((task) => [task.id, task]));
    const ranks = new Map<string, number>();
    const visiting = new Set<string>();
    function rank(id: string): number {
      if (ranks.has(id)) return ranks.get(id)!;
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const parents = known.get(id)?.dependsOn.filter((p) => known.has(p)) ?? [];
      const val = parents.length ? Math.max(...parents.map(rank)) + 1 : 0;
      ranks.set(id, val); visiting.delete(id); return val;
    }
    const slots = new Map<number, number>();
    const pos = new Map<string, { x: number; y: number }>();
    for (const task of tasks) {
      const col = rank(task.id);
      const row = slots.get(col) ?? 0;
      slots.set(col, row + 1);
      pos.set(task.id, { x: 24 + col * 240, y: 24 + row * 82 });
    }
    const width = pos.size ? Math.max(...[...pos.values()].map((p) => p.x)) + 230 : 400;
    const height = pos.size ? Math.max(...[...pos.values()].map((p) => p.y)) + 86 : 240;
    return { pos, width, height };
  }, [tasks]);

  const chains = useMemo(() => blockedChains(tasks), [tasks]);
  const activeTask: TaskRecord | undefined = tasks.find((t) => t.id === focusId) ?? tasks[0];

  return <dialog className="review-dialog dag-dialog" ref={dialog} aria-labelledby="dag-title" onCancel={onClose}>
    <header className="review-header">
      <div>
        <div className="eyebrow">{t(locale, "dag.eyebrow")}</div>
        <h2 id="dag-title">{t(locale, "dag.title").replace("{n}", String(tasks.length))}</h2>
      </div>
      <div className="dialog-close-wrap">
        <div className="dag-zoom" role="group" aria-label={t(locale, "dag.zoom")}>
          {[0.75, 1, 1.25, 1.5].map((z) => <button key={z} type="button" className={`small ${zoom === z ? "primary" : ""}`}
            onClick={() => setZoom(z)}>{Math.round(z * 100)}%</button>)}
        </div>
        <kbd className="esc-hint" aria-hidden>ESC</kbd>
        <button className="icon-button" aria-label={t(locale, "dag.close")} onClick={onClose}>×</button>
      </div>
    </header>
    <div className="review-content dag-canvas">
      {!tasks.length ? <p className="empty">{t(locale, "dag.empty")}</p> : <svg
        className="dag-svg"
        width={Math.round(layout.width * zoom)}
        height={Math.round(layout.height * zoom)}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="group" aria-label={t(locale, "dag.canvas")}>
        {tasks.flatMap((task) => task.dependsOn.filter((id) => layout.pos.has(id)).map((parent) => {
          const a = layout.pos.get(parent)!;
          const b = layout.pos.get(task.id)!;
          const highlighted = focusId === parent || focusId === task.id;
          return <path key={`${parent}:${task.id}`}
            className={`dag-edge${highlighted ? " hot" : ""}${chains.edges.has(`${parent}:${task.id}`) ? " stuck" : ""}`}
            d={`M ${a.x + 200} ${a.y + 28} C ${a.x + 220} ${a.y + 28}, ${b.x - 20} ${b.y + 28}, ${b.x} ${b.y + 28}`} />;
        }))}
        {tasks.map((task) => {
          const p = layout.pos.get(task.id)!;
          const selected = focusId === task.id;
          const linked = activeTask && (activeTask.dependsOn.includes(task.id) || task.dependsOn.includes(activeTask.id));
          return <g key={task.id} transform={`translate(${p.x},${p.y})`} tabIndex={0} role="button"
            className={`dag-node ${selected ? "selected" : ""} ${linked ? "linked" : ""} ${chains.roots.has(task.id) ? "root-cause" : ""}`}
            aria-label={`${task.title} · ${t(locale, `task.${task.status}`)}${chains.roots.has(task.id) ? ` · ${t(locale, "dag.rootLabel")}` : ""}`}
            onClick={() => setFocusId(task.id)}
            onDoubleClick={() => { onSelect(task.id); onClose(); }}
            onKeyDown={(e) => { if (e.key === "Enter") { onSelect(task.id); onClose(); } }}>
            <rect width={200} height={56} rx={5} style={{ stroke: STATUS_COLOR[task.status] }} />
            <circle cx={14} cy={18} r={4} className={task.status === "running" ? "dag-pulse" : ""} style={{ fill: STATUS_COLOR[task.status] }} />
            <text x={24} y={22} className="dag-title">{task.title.length > 22 ? `${task.title.slice(0, 20)}…` : task.title}</text>
            <text x={12} y={42} className="dag-sub">@{task.agentId} · {t(locale, `task.${task.status}`)}{chains.roots.has(task.id) ? ` · ${t(locale, "dag.root")}` : ""}</text>
          </g>;
        })}
      </svg>}
    </div>
    <footer className="review-actions dag-foot">
      {activeTask ? <>
        <span className={`status ${activeTask.status}`}>{t(locale, `task.${activeTask.status}`)}</span>
        <strong>{activeTask.title}</strong>
        <code className="agent-token">@{activeTask.agentId}</code>
        <small>{activeTask.dependsOn.length ? t(locale, "dag.after").replace("{ids}", activeTask.dependsOn.join(", ")) : t(locale, "props.independent")}</small>
      </> : null}
      <span className="review-actions-spacer" />
      {activeTask && <button type="button" className="primary" onClick={() => { onSelect(activeTask.id); onClose(); }}>{t(locale, "dag.select")}</button>}
    </footer>
  </dialog>;
}
