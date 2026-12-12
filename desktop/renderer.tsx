import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";
import type React from "react";
import { createRoot } from "react-dom/client";
import type { TaskRecord } from "../src/core/contracts.js";
import type { DesktopAPI, DesktopReview, DesktopState, TaskDraft } from "../src/desktop/contracts.js";
import type { RecentProject } from "../src/desktop/folder-project.js";
import { Activity } from "./activity.js";
import { t } from "./i18n.js";
import { Icon } from "./icons.js";
import { laneStyle } from "./lanes.js";
import { PermissionPanel } from "./permission-panel.js";
import { applyPreferences, readPreferences, writePreferences, type LocalePreference, type UiPreferences } from "./preferences.js";
import { isTyping, matchShortcut, shortcutKeys } from "./shortcuts.js";
import { Sidebar } from "./sidebar.js";
import { TaskActions, TaskDetail, TaskProperties } from "./task-detail.js";
import { Toolbar } from "./toolbar.js";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";

const FileEditor = lazy(() => import("./editor.js").then((module) => ({ default: module.FileEditor })));
const TerminalPanel = lazy(() => import("./terminal.js").then((module) => ({ default: module.TerminalPanel })));
const AgentCenter = lazy(() => import("./agent-center.js").then((module) => ({ default: module.AgentCenter })));
const PlanDialog = lazy(() => import("./plan-dialog.js").then((module) => ({ default: module.PlanDialog })));
const ReviewDialog = lazy(() => import("./review-dialog.js").then((module) => ({ default: module.ReviewDialog })));
const TaskForm = lazy(() => import("./task-form.js").then((module) => ({ default: module.TaskForm })));
const ShortcutHelp = lazy(() => import("./shortcut-help.js").then((module) => ({ default: module.ShortcutHelp })));
const ManagerReport = lazy(() => import("./manager-report.js").then((module) => ({ default: module.ManagerReport })));
const PreferencesDialog = lazy(() => import("./preferences-dialog.js").then((module) => ({ default: module.PreferencesDialog })));
const CommandPalette = lazy(() => import("./command-palette.js").then((module) => ({ default: module.CommandPalette })));
const SearchPanel = lazy(() => import("./search-panel.js").then((module) => ({ default: module.SearchPanel })));
const WorkflowPresets = lazy(() => import("./workflow-presets.js").then((module) => ({ default: module.WorkflowPresets })));
const IntegrationPanel = lazy(() => import("./integration-panel.js").then((module) => ({ default: module.IntegrationPanel })));
const StoragePanel = lazy(() => import("./storage-panel.js").then((module) => ({ default: module.StoragePanel })));
const DagView = lazy(() => import("./dag-view.js").then((module) => ({ default: module.DagView })));

declare global { interface Window { agentmesh: DesktopAPI } }

type ViewTab = "overview" | "code" | "activity";

/** Panel layout is a per-viewer convenience; storage may be unavailable, so every access is guarded. */
const LAYOUT_KEY = "agentmesh.layout.v3";
function readLayout<T>(key: string, fallback: T): T {
  try {
    const value = (JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as Record<string, unknown>)[key];
    return typeof value === typeof fallback ? value as T : fallback;
  } catch { return fallback; }
}
function writeLayout(value: Record<string, unknown>) {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(value)); } catch { /* Layout simply resets next time. */ }
}

function Onboarding({ state, onCreate, onPlan, onOpenFolder, disabled, locale }: {
  state: DesktopState; onCreate: () => void; onPlan: () => void; onOpenFolder: () => void; disabled: boolean; locale: LocalePreference;
}) {
  const folder = state.demo ? t(locale, "onb.yourProject") : state.snapshot.project.workspaceRoot.split(/[\\/]/).pop();
  return <section className="onboarding">
    <div className="onboarding-card">
      <Icon.Logo />
      <h1>{t(locale, "app.title")}</h1>
      <p className="lede">{t(locale, "onb.lede").replace("{folder}", folder ?? "").split("{dir}").flatMap((part, index) => index ? [<code key={index}>.agentmesh/</code>, part] : [part])}</p>
      <ol className="steps">
        <li><span>1</span><div><b>{t(locale, "onb.step1")}</b><p>{t(locale, "onb.step1Body")}</p></div></li>
        <li><span>2</span><div><b>{t(locale, "onb.step2")}</b><p>{t(locale, "onb.step2Body")}</p></div></li>
        <li><span>3</span><div><b>{t(locale, "onb.step3")}</b><p>{t(locale, "onb.step3Body").split("{apply}").flatMap((part, index) => index ? [<b key={index}>{t(locale, "banner.apply")}</b>, part] : [part])}</p></div></li>
      </ol>
      <div className="onboarding-actions">
        <button className="primary" disabled={disabled} onClick={onCreate}><Icon.Plus />{t(locale, "app.firstTask")}</button>
        <button disabled={disabled} onClick={onPlan}><Icon.Sparkle />{t(locale, "side.plan")}</button>
        {state.demo && <button className="ghost" disabled={disabled} onClick={onOpenFolder}>{t(locale, "app.openOwnProject")}</button>}
      </div>
      <p className="hint">{t(locale, "onb.hint").split(/(\{k\}|\{n\}|\{q\})/).map((part, index) => part === "{k}" ? <kbd key={index}>Ctrl K</kbd> : part === "{n}" ? <kbd key={index}>Ctrl N</kbd> : part === "{q}" ? <kbd key={index}>?</kbd> : part)}</p>
    </div>
  </section>;
}

function Welcome({ error, pending, onOpenFolder, onOpenConfig, onOpenDemo, onOpenRecent, loadRecent, forgetRecent, locale }: {
  error: string; pending: boolean; onOpenFolder: () => void; onOpenConfig: () => void; onOpenDemo: () => void;
  onOpenRecent: (path: string) => void; loadRecent?: () => Promise<RecentProject[]>; forgetRecent?: (path: string) => Promise<RecentProject[]>; locale: LocalePreference;
}) {
  const [recent, setRecent] = useState<RecentProject[]>([]);
  useEffect(() => { void loadRecent?.().then((items) => setRecent(items.slice(0, 5)), () => setRecent([])); }, [loadRecent]);
  return <main className="welcome" data-testid="welcome">
    <div className="welcome-card">
      <Icon.Logo />
      <h1>{t(locale, "app.welcomeTitle")}</h1>
      <p className="lede">{t(locale, "app.welcomeBody")}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="onboarding-actions">
        <button className="primary" disabled={pending} onClick={onOpenFolder}><Icon.Folder />{t(locale, "app.openFolder")}</button>
        <button disabled={pending} onClick={onOpenConfig}>{t(locale, "app.openConfig")}</button>
        <button className="ghost" disabled={pending} onClick={onOpenDemo}><Icon.Sparkle />Demoyu dene</button>
      </div>
      {!!recent.length && <nav className="welcome-recent" aria-label={t(locale, "app.recent")}>
        <h2>{t(locale, "app.recent")}</h2>
        <ul>{recent.map((item) => <li key={item.path} className={item.missing ? "missing" : undefined}>
          <button className="ghost" disabled={pending || item.missing} onClick={() => onOpenRecent(item.path)} title={item.path}>
            <Icon.Folder /><b>{item.name}</b><small>{item.missing ? t(locale, "app.recentMissing") : item.path}</small>
          </button>
          {forgetRecent && <button className="icon-button" aria-label={`${t(locale, "app.recentForget")}: ${item.name}`} title={t(locale, "app.recentForget")}
            disabled={pending} onClick={() => void forgetRecent(item.path).then((items) => setRecent(items.slice(0, 5)), () => {})}><Icon.Close /></button>}
        </li>)}</ul>
      </nav>}
    </div>
  </main>;
}

function App() {
  const api = window.agentmesh;
  const [state, setState] = useState<DesktopState>();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<ViewTab>("overview");
  const [tab, setTab] = useState<"events" | "context" | "messages">("events");
  const [pending, setPending] = useState(false);
  const [review, setReview] = useState<DesktopReview>();
  const [editorDirty, setEditorDirty] = useState(false);
  const [mergeDirty, setMergeDirty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [taskModal, setTaskModal] = useState<{ mode: "create" | "edit"; initial?: TaskDraft }>();
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [dagOpen, setDagOpen] = useState(false);
  const [agentCenter, setAgentCenter] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSeen, setReportSeen] = useState("");
  const [paletteMode, setPaletteMode] = useState<"commands" | "files">();
  const [searchOpen, setSearchOpen] = useState(false);
  const [openTarget, setOpenTarget] = useState<{ taskId: string; path: string; line?: number; column?: number; seq: number }>();
  const [prefs, setPrefs] = useState<UiPreferences>(() => readPreferences());
  const [sidebar, setSidebar] = useState(() => readLayout("sidebar", true));
  const [terminal, setTerminal] = useState(() => readLayout("terminal", true));
  const [terminalHeight, setTerminalHeight] = useState(() => readLayout("terminalHeight", 260));
  useEffect(() => { writeLayout({ sidebar, terminal, terminalHeight }); }, [sidebar, terminal, terminalHeight]);
  useEffect(() => {
    applyPreferences(prefs);
    void api.setTheme?.(prefs.theme).catch(() => {});
    void api.setNotifications?.(prefs.notifications, prefs.locale).catch(() => {});
  }, [api, prefs]);
  const updatePrefs = (next: UiPreferences) => { writePreferences(next); setPrefs(next); };
  const locale = prefs.locale;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = matchShortcut(event, isTyping(event.target));
      if (!shortcut) return;
      // `?` must not open help on top of another dialog.
      if (shortcut === "help" && document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (shortcut === "search") setSearchOpen(true);
      else if (shortcut === "sidebar") setSidebar((value) => !value);
      else if (shortcut === "terminal") { setView("code"); setTerminal((value) => !value); }
      else if (shortcut === "palette") setPaletteMode("commands");
      else if (shortcut === "files") setPaletteMode("files");
      else if (shortcut === "newTask") setCreating(true);
      else if (shortcut === "help") setHelpOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const resizeTerminal = (height: number) => setTerminalHeight(Math.round(Math.min(Math.max(height, 120), window.innerHeight * 0.7)));
  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startY = event.clientY, startHeight = terminalHeight;
    const move = (moveEvent: PointerEvent) => resizeTerminal(startHeight + startY - moveEvent.clientY);
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); document.body.classList.remove("resizing"); };
    document.body.classList.add("resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  useEffect(() => { document.documentElement.dataset.unsaved = String(editorDirty || mergeDirty); }, [editorDirty, mergeDirty]);
  useEffect(() => {
    let live = true;
    let received = false;
    const unsubscribe = api.subscribe((value) => { received = true; if (live) { setState(value); setLoaded(true); } });
    api.state().then((value) => { if (live && !received) { setState(value); setLoaded(true); } }).catch((e) => { if (live) setError(String(e)); });
    return () => { live = false; unsubscribe(); };
  }, [api]);

  async function act(action: () => Promise<unknown>) {
    setError(""); setPending(true);
    try { await action(); setState(await api.state()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setPending(false); }
  }

  function canLeaveFile() {
    return !editorDirty || window.confirm(t(locale, "app.leaveConfirm"));
  }

  if (!state) return !loaded
    ? <main className="boot"><Icon.Logo /><p>{error || t(locale, "app.openingWorkspace")}</p></main>
    : <Welcome error={error} pending={pending} locale={locale}
      onOpenFolder={() => void act(() => api.openFolder())} onOpenConfig={() => void act(() => api.openConfig())}
      onOpenDemo={() => void act(() => api.openDemo())} onOpenRecent={(path) => void act(() => api.openRecent(path))}
      loadRecent={api.recentProjects} forgetRecent={api.forgetRecent} />;

  const { tasks, project } = state.snapshot;
  const contextPending = state.snapshot.contextConflicts.filter((conflict) => conflict.status === "pending").length;
  const task = tasks.find((item) => item.id === selected) ?? tasks[0];
  const ready = tasks.some((item) => item.status === "pending");
  const failedCount = tasks.filter((item) => item.status === "failed" || item.status === "blocked").length;
  const select = (id: string) => { if (id === task?.id || canLeaveFile()) setSelected(id); };
  const start = () => {
    if (editorDirty) setError(t(locale, "app.saveBeforeStart"));
    else void act(() => api.start());
  };
  const openReview = (id: string) => void act(async () => setReview(await api.review(id)));
  const draftOf = (item: TaskRecord, copy = false): TaskDraft => ({
    id: copy ? "" : item.id, title: copy ? `${item.title} (kopya)` : item.title, instruction: item.instruction, agentId: item.agentId,
    ...(item.model ? { model: item.model } : {}), dependsOn: item.dependsOn,
    allowedPaths: item.allowedPaths, ...(item.contextKeys !== undefined ? { contextKeys: item.contextKeys } : {}),
  });
  const terminalAvailable = state.demo || !!task?.worktree && !["running", "completed"].includes(task.status);
  const eventCount = task ? state.events.filter((event) => event.taskId === task.id).length : 0;

  const banners = <>
    {error && <div role="alert" className="error"><span>{error}</span><button className="icon-button" aria-label={t(locale, "banner.closeError")} onClick={() => setError("")}><Icon.Close /></button></div>}
    {state.demo && <div className="banner info">
      <p><b>{t(locale, "banner.demoTitle")}</b> {t(locale, "banner.demoBody")}</p>
      <button className="small" disabled={state.busy || pending} onClick={() => { if (canLeaveFile()) void act(() => api.openFolder()); }}>{t(locale, "app.openFolder")}</button>
    </div>}
    {state.uncommittedChanges && <div className="banner warn" role="status">
      <p><b>{t(locale, "banner.dirtyTitle")}</b> {t(locale, "banner.dirtyBody")}</p>
      <button className="small" data-testid="commit-changes" disabled={state.busy || pending} onClick={() => void act(async () => {
        const result = await api.commitChanges();
        setNotice(result.files
          ? t(locale, "banner.committed").replace("{n}", String(result.files)) + (result.skipped.length ? t(locale, "banner.skipped").replace("{n}", String(result.skipped.length))
            .replace("{files}", `${result.skipped.slice(0, 3).join(", ")}${result.skipped.length > 3 ? "…" : ""}`) : "")
          : t(locale, "banner.nothingToCommit") + (result.skipped.length ? t(locale, "banner.skippedManual").replace("{files}", result.skipped.slice(0, 3).join(", ")) : ""));
      })}>{t(locale, "banner.commitNow")}</button>
    </div>}
    {!!contextPending && <div className="banner warn context-alert" role="status">
      <p><b>{t(locale, "banner.conflictTitle").replace("{n}", String(contextPending))}</b> {t(locale, "banner.conflictBody")}</p>
      <button className="small" onClick={() => { setView("activity"); setTab("context"); }}>{t(locale, "banner.conflictAction")}</button>
    </div>}
    {!state.busy && tasks.some((item) => item.status === "completed") && tasks.some((item) => item.status === "pending"
      && item.dependsOn.every((id) => tasks.find((other) => other.id === id)?.status === "completed")) && <div className="banner info" role="status">
      <p><b>{t(locale, "banner.readyTitle")}</b> {t(locale, "banner.readyBody")}</p>
      <button className="primary small" disabled={pending || !!contextPending} onClick={start}><Icon.Play />{t(locale, "banner.continue")}</button>
    </div>}
    {!state.demo && state.integrationPending > 0 && <div className="banner ok" role="status">
      <p><b>{t(locale, "banner.applyTitle").replace("{n}", String(state.integrationPending))}</b> {t(locale, "banner.applyBody")}</p>
      <button className="primary small" disabled={state.busy || pending} onClick={() => void act(async () => {
        const result = await api.applyIntegration();
        if (result) setNotice(t(locale, "banner.applied").replace("{n}", String(result.commits)).replace("{branch}", result.branch)
          .replace("{how}", t(locale, result.fastForward ? "banner.appliedFf" : "banner.appliedMerge"))
          + (result.cleaned ? t(locale, "banner.cleaned").replace("{n}", String(result.cleaned)) : ""));
      })}>{t(locale, "banner.apply")}</button>
    </div>}
    {state.openNotice && <div className="banner info" role="status"><p>{state.openNotice}</p></div>}
    {state.managerReport && reportSeen !== state.managerReport.at && <div className="banner ok" role="status" data-testid="manager-report-banner">
      <p><b>{t(locale, "report.banner")}</b> {t(locale, "report.bannerBody")}</p>
      <button className="small" onClick={() => setReportOpen(true)}>{t(locale, "report.open")}</button>
      <button className="icon-button" aria-label={t(locale, "banner.closeNotice")} onClick={() => setReportSeen(state.managerReport!.at)}><Icon.Close /></button>
    </div>}
    {notice && <div className="banner ok" role="status"><p>{notice}</p><button className="icon-button" aria-label={t(locale, "banner.closeNotice")} onClick={() => setNotice("")}><Icon.Close /></button></div>}
    <PermissionPanel locale={locale} state={state} api={api} pending={pending} act={(action) => void act(action)} />
  </>;

  const tabs: Array<[ViewTab, string, number | undefined]> = [["overview", t(locale, "view.overview"), undefined], ["code", t(locale, "view.code"), undefined], ["activity", t(locale, "view.activity"), eventCount || undefined]];

  return <div className={`app ${sidebar ? "" : "no-sidebar"}`} style={{ "--terminal-h": `${terminalHeight}px` } as CSSProperties}>
    {sidebar && <Sidebar state={state} api={api} selected={task} pending={pending} guard={canLeaveFile} locale={locale}
      act={(action) => void act(action)} onSelect={select}
      onCreate={() => setCreating(true)} onPlan={() => setPlanning(true)} onPresets={() => setPresetsOpen(true)}
      onIntegration={() => setIntegrationOpen(true)} onDag={() => setDagOpen(true)} onAgents={() => setAgentCenter(true)}
      onPrefs={() => setPrefsOpen(true)} onStorage={() => setStorageOpen(true)} onPalette={() => setPaletteMode("commands")} />}

    <div className="main">
      <Toolbar state={state} api={api} task={task} pending={pending} ready={ready} blocked={!!contextPending} locale={locale}
        act={(action) => void act(action)} onStart={start} onToggleSidebar={() => setSidebar((value) => !value)} onSearch={() => setSearchOpen(true)}
        onManager={() => setAgentCenter(true)} />
      <div className="banners">{banners}</div>

      {!task ? <Onboarding state={state} disabled={state.busy || pending} locale={locale}
        onCreate={() => setCreating(true)} onPlan={() => setPlanning(true)}
        onOpenFolder={() => { if (canLeaveFile()) void act(() => api.openFolder()); }} />
        : <section className="task-view" style={laneStyle(state, task.agentId)} aria-label={t(locale, "view.task")}>
          <header className="task-view-head">
            <div className="task-meta">
              <span className={`status ${task.status}`}>{t(locale, `task.${task.status}`)}</span>
              <span className="agent-chip"><span className="agent-dot" />{task.agentId}</span>
              {task.worktree && <code className="branch" title={task.worktree.path}><Icon.Branch />{task.worktree.branch}</code>}
              <code className="task-id" data-testid="task-id">{task.id}</code>
            </div>
            <div className="task-title-row">
              <h1 className="task-view-title">{task.title}</h1>
              <TaskActions task={task} state={state} api={api} pending={pending} act={(action) => void act(action)} locale={locale}
                onReview={() => openReview(task.id)}
                onEdit={(item) => setTaskModal({ mode: "edit", initial: draftOf(item) })}
                onDuplicate={(item) => setTaskModal({ mode: "create", initial: draftOf(item, true) })}
                onDelete={(taskId) => void act(async () => { await api.deleteTask(taskId); if (selected === taskId) setSelected(""); })} />
            </div>
            <div className="tabs" role="tablist" aria-label={t(locale, "view.tabs")}>
              {tabs.map(([id, label, count]) => <button key={id} type="button" role="tab" data-testid={`view-${id}`} aria-selected={view === id}
                className={view === id ? "on" : ""} onClick={() => setView(id)}>{label}{count !== undefined && <span className="pill-count">{count}</span>}</button>)}
            </div>
          </header>

          <div className="task-view-body">
            <div className="view-panel overview" role="tabpanel" hidden={view !== "overview"}>
              <TaskDetail task={task} state={state} api={api} onOpenAgents={() => setAgentCenter(true)} onSelectTask={select} locale={locale} />
              <TaskProperties task={task} state={state} api={api} pending={pending} act={(action) => void act(action)} onSelectTask={select} locale={locale} />
            </div>

            <div className={`view-panel code-view ${terminal ? "" : "terminal-closed"}`} role="tabpanel" hidden={view !== "code"}>
              <main className="editor-pane" aria-label={t(locale, "view.code")}>
                <Suspense fallback={<p className="empty">{t(locale, "app.editorLoading")}</p>}>
                  <FileEditor locale={locale} key={`${project.id}:${project.workspaceRoot}:${task.id}:${task.worktree?.path ?? "repo"}`} taskId={task.id}
                    scope={JSON.stringify([project.id, project.workspaceRoot, task.id, task.worktree?.path ?? "repo"])}
                    api={api} busy={state.busy} onDirty={setEditorDirty}
                    openTarget={openTarget?.taskId === task.id ? openTarget : undefined} />
                </Suspense>
              </main>
              <div className="panel-resizer" role="separator" aria-orientation="horizontal" aria-label={t(locale, "app.resizeTerminal")}
                aria-valuenow={terminalHeight} tabIndex={0} onPointerDown={startResize}
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp") { event.preventDefault(); resizeTerminal(terminalHeight + 24); }
                  if (event.key === "ArrowDown") { event.preventDefault(); resizeTerminal(terminalHeight - 24); }
                }} />
              <section className="terminal-dock" aria-label="Terminal">
                <Suspense fallback={<p className="empty">{t(locale, "app.terminalLoading")}</p>}>
                  <TerminalPanel locale={locale} key={`${project.id}:${project.workspaceRoot}`} api={api} taskId={task.id} busy={state.busy} available={terminalAvailable}
                    onToggle={() => setTerminal((value) => !value)} open={terminal} />
                </Suspense>
              </section>
            </div>

            <div className="view-panel activity-view" role="tabpanel" hidden={view !== "activity"}>
              <Activity state={state} api={api} taskId={task.id} tab={tab} onTab={setTab} locale={locale} />
            </div>
          </div>
        </section>}
    </div>

    <Suspense fallback={null}>
      {review && <ReviewDialog locale={locale} review={review} api={api} integrationBranch={state.integrationBranch} onReview={setReview}
        crossReview={tasks.find((item) => item.id === review.taskId)?.crossReview}
        crossReviewing={state.crossReviewing === review.taskId}
        onRunCrossReview={() => void act(() => api.runCrossReview(review.taskId))}
        onDirty={setMergeDirty} pending={pending} error={error}
        onClose={() => { setMergeDirty(false); setReview(undefined); }}
        onRefresh={() => void act(async () => setReview(await api.review(review.taskId, true)))}
        feedback={tasks.find((item) => item.id === review.taskId)?.feedback}
        onRequestChanges={(feedback) => void act(async () => { await api.requestChanges(review.taskId, feedback); setReview(undefined); })}
        onApprove={() => void act(async () => {
          try { if (await api.approve(review.taskId, review.inspection.digest)) setReview(undefined); }
          catch (approveError) { setReview(await api.review(review.taskId)); throw approveError; }
        })} />}
      {(creating || taskModal) && <TaskForm locale={locale} state={state} api={api} mode={taskModal?.mode ?? "create"} initial={taskModal?.initial}
        onClose={() => { setCreating(false); setTaskModal(undefined); }}
        onCreate={async (draft) => {
          if (taskModal?.mode === "edit") await api.updateTask(draft);
          else await api.createTask(draft);
          setState(await api.state());
          setSelected(draft.id);
        }} />}
      {presetsOpen && <WorkflowPresets locale={locale} state={state} api={api} onClose={() => setPresetsOpen(false)}
        onCreated={async (firstId) => { setPresetsOpen(false); setState(await api.state()); setSelected(firstId); }} />}
      {planning && <PlanDialog locale={locale} state={state} api={api} onClose={() => setPlanning(false)}
        onCreated={async (id) => { setPlanning(false); setState(await api.state()); setSelected(id); }} />}
      {agentCenter && <AgentCenter locale={locale} state={state} api={api} onOpenStorage={() => setStorageOpen(true)} onClose={() => setAgentCenter(false)} />}
      {integrationOpen && <IntegrationPanel state={state} api={api} locale={locale}
        onChanged={async () => setState(await api.state())} onClose={() => setIntegrationOpen(false)} />}
      {storageOpen && <StoragePanel locale={locale} state={state} api={api}
        onChanged={async () => setState(await api.state())} onClose={() => setStorageOpen(false)} />}
      {dagOpen && <DagView state={state} selectedId={task?.id} onSelect={select} onClose={() => setDagOpen(false)} locale={locale} />}
      {helpOpen && <ShortcutHelp locale={locale} onClose={() => setHelpOpen(false)} />}
      {reportOpen && state.managerReport && <ManagerReport locale={locale} report={state.managerReport}
        onClose={() => { setReportOpen(false); setReportSeen(state.managerReport!.at); }} />}
      {prefsOpen && <PreferencesDialog prefs={prefs} onChange={updatePrefs} onClose={() => setPrefsOpen(false)} />}
      {paletteMode && <CommandPalette state={state} api={api} taskId={task?.id} initialMode={paletteMode} locale={locale}
        onClose={() => setPaletteMode(undefined)}
        onSelectTask={select}
        onOpenFile={(path) => { if (task) { setView("code"); setOpenTarget({ taskId: task.id, path, seq: (openTarget?.seq ?? 0) + 1 }); } }}
        actions={[
          { id: "new-task", label: t(locale, "cmd.new-task"), shortcut: shortcutKeys("newTask"), disabled: state.busy || pending, run: () => setCreating(true) },
          { id: "workflow-presets", label: t(locale, "cmd.workflow-presets"), disabled: state.busy || pending, run: () => setPresetsOpen(true) },
          { id: "plan", label: t(locale, "cmd.plan"), disabled: state.busy || pending, run: () => setPlanning(true) },
          { id: "start", label: t(locale, "cmd.start"), disabled: state.busy || !ready || pending || !!contextPending, run: start },
          { id: "manager-review", label: t(locale, "cmd.manager-review"),
            disabled: !state.snapshot.project.settings?.managerAgentId || state.busy || !!state.managerBusy || pending || !tasks.some((item) => item.status === "pending_review" || item.status === "failed"),
            run: () => void act(() => api.managerReview()) },
          { id: "stop", label: t(locale, "cmd.stop"), disabled: !state.busy || pending, run: () => void act(() => api.cancel()) },
          { id: "retry-failed", label: t(locale, "cmd.retry-failed"), hint: t(locale, "cmdHint.retry-failed").replace("{n}", String(failedCount)), disabled: !failedCount || state.busy || pending, run: () => void act(async () => {
            const ids = await api.retryFailed();
            setNotice(t(locale, "notice.requeued").replace("{n}", String(ids.length)));
          }) },
          { id: "review", label: t(locale, "cmd.review"), disabled: !task?.worktree || task.status === "running", run: () => { if (task) openReview(task.id); } },
          { id: "view-overview", label: t(locale, "cmd.view-overview"), run: () => setView("overview") },
          { id: "view-code", label: t(locale, "cmd.view-code"), run: () => setView("code") },
          { id: "view-activity", label: t(locale, "cmd.view-activity"), run: () => setView("activity") },
          { id: "integration-pr", label: t(locale, "cmd.integration-pr"), run: () => setIntegrationOpen(true) },
          { id: "manager-report", label: t(locale, "cmd.manager-report"), disabled: !state.managerReport, run: () => setReportOpen(true) },
          { id: "export-plan", label: t(locale, "cmd.export-plan"), hint: t(locale, "cmdHint.export-plan"), disabled: !tasks.length || pending, run: () => void act(async () => {
            const result = await api.exportPlan();
            if (result) setNotice(t(locale, "notice.exported").replace("{n}", String(result.tasks)).replace("{path}", result.path));
          }) },
          { id: "import-plan", label: t(locale, "cmd.import-plan"), hint: t(locale, "cmdHint.import-plan"), disabled: state.busy || pending, run: () => void act(async () => {
            const result = await api.importPlan();
            if (!result) return;
            const renamed = Object.entries(result.renamed).map(([from, to]) => `${from} → ${to}`);
            const reassigned = Object.entries(result.reassigned).map(([from, to]) => t(locale, "notice.agentRenamed").replace("{from}", from).replace("{to}", to));
            setNotice(`${t(locale, "notice.imported").replace("{n}", String(result.tasks.length))}${[...renamed, ...reassigned].length ? ` ${[...renamed, ...reassigned].join(", ")}.` : ""}`);
          }) },
          { id: "dag-view", label: t(locale, "cmd.dag-view"), disabled: !tasks.length, run: () => setDagOpen(true) },
          { id: "storage", label: t(locale, "cmd.storage"), run: () => setStorageOpen(true) },
          { id: "search", label: t(locale, "cmd.search"), shortcut: shortcutKeys("search"), disabled: !task, run: () => setSearchOpen(true) },
          { id: "agents", label: t(locale, "cmd.agents"), run: () => setAgentCenter(true) },
          { id: "prefs", label: t(locale, "cmd.prefs"), run: () => setPrefsOpen(true) },
          { id: "toggle-sidebar", label: t(locale, "cmd.toggle-sidebar"), shortcut: shortcutKeys("sidebar"), run: () => setSidebar((v) => !v) },
          { id: "toggle-panel", label: t(locale, "cmd.toggle-panel"), shortcut: shortcutKeys("terminal"), run: () => { setView("code"); setTerminal((v) => !v); } },
          { id: "shortcuts", label: t(locale, "cmd.shortcuts"), shortcut: shortcutKeys("help"), run: () => setHelpOpen(true) },
        ]} />}
      {searchOpen && task && <SearchPanel locale={locale} api={api} taskId={task.id} onClose={() => setSearchOpen(false)}
        onOpenMatch={(path, line, column) => { setView("code"); setOpenTarget({ taskId: task.id, path, line, column, seq: (openTarget?.seq ?? 0) + 1 }); }} />}
    </Suspense>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
