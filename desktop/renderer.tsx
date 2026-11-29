import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";
import type React from "react";
import { createRoot } from "react-dom/client";
import type { DesktopAPI, DesktopReview, DesktopState } from "../src/desktop/contracts.js";
import { Activity } from "./activity.js";
import { t } from "./i18n.js";
import { StatusBar } from "./ide-chrome.js";
import { PermissionPanel } from "./permission-panel.js";
import { applyPreferences, readPreferences, writePreferences, type LocalePreference, type UiPreferences } from "./preferences.js";
import { TaskGraph } from "./task-board.js";
import { TaskDetail } from "./task-detail.js";
import { TaskRail } from "./task-rail.js";
import { TopBar } from "./top-bar.js";
import "./style.css";

const FileEditor = lazy(() => import("./editor.js").then((module) => ({ default: module.FileEditor })));
const TerminalPanel = lazy(() => import("./terminal.js").then((module) => ({ default: module.TerminalPanel })));
const AgentCenter = lazy(() => import("./agent-center.js").then((module) => ({ default: module.AgentCenter })));
const PlanDialog = lazy(() => import("./plan-dialog.js").then((module) => ({ default: module.PlanDialog })));
const ReviewDialog = lazy(() => import("./review-dialog.js").then((module) => ({ default: module.ReviewDialog })));
const TaskForm = lazy(() => import("./task-form.js").then((module) => ({ default: module.TaskForm })));
const PreferencesDialog = lazy(() => import("./preferences-dialog.js").then((module) => ({ default: module.PreferencesDialog })));
const CommandPalette = lazy(() => import("./command-palette.js").then((module) => ({ default: module.CommandPalette })));
const SearchPanel = lazy(() => import("./search-panel.js").then((module) => ({ default: module.SearchPanel })));
const WorkflowPresets = lazy(() => import("./workflow-presets.js").then((module) => ({ default: module.WorkflowPresets })));
const IntegrationPanel = lazy(() => import("./integration-panel.js").then((module) => ({ default: module.IntegrationPanel })));
const StoragePanel = lazy(() => import("./storage-panel.js").then((module) => ({ default: module.StoragePanel })));
const DagView = lazy(() => import("./dag-view.js").then((module) => ({ default: module.DagView })));

declare global { interface Window { agentmesh: DesktopAPI } }

/** Panel layout is a per-viewer convenience; storage may be unavailable, so every access is guarded. */
const LAYOUT_KEY = "agentmesh.layout";
function readLayout<T>(key: string, fallback: T): T {
  try {
    const value = (JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as Record<string, unknown>)[key];
    return typeof value === typeof fallback ? value as T : fallback;
  } catch { return fallback; }
}
function writeLayout(value: Record<string, unknown>) {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(value)); } catch { /* Layout simply resets next time. */ }
}

function Onboarding({ state, onCreate, onOpenFolder, disabled, locale }: {
  state: DesktopState; onCreate: () => void; onOpenFolder: () => void; disabled: boolean; locale: LocalePreference;
}) {
  const folder = state.demo ? (locale === "en" ? "your project" : "projenizin") : state.snapshot.project.workspaceRoot.split(/[\\/]/).pop();
  return <section className="onboarding launchpad">
    <div className="launchpad-bar">
      <span className="launchpad-dot" aria-hidden />
      <span>agentmesh</span>
      <span className="brand-version">v2.0</span>
      <span className="launchpad-state">ready</span>
    </div>
    <div className="launchpad-body">
      <div className="welcome-eyebrow">WORKTREE ORKESTRASYONU</div>
      <h1>{t(locale, "app.title")}</h1>
      <p className="lede">Her görev {folder} klasöründeki <code>.agentmesh/</code> altında, kendi dalında çalışır. Siz onaylamadan dosyalarınız değişmez.</p>
      <ol className="route">
        <li><b>Görevi yazın</b><span>Ne yapılacağını ve kabul kriterlerini tanımlayın. Bağımlı görevler sırayla bağlanır.</span></li>
        <li><b>Ajanları başlatın</b><span>Bağımsız görevler farklı ajanlarda paralel çalışır; diğerleri onay bekler.</span></li>
        <li><b>İnceleyin ve uygulayın</b><span>Değişiklikleri diff olarak görüp onaylayın, sonra <b>Projeme uygula</b> ile dalınıza alın.</span></li>
      </ol>
      <div className="onboarding-actions">
        <button className="primary" disabled={disabled} onClick={onCreate}>{t(locale, "app.firstTask")}</button>
        {state.demo && <button disabled={disabled} onClick={onOpenFolder}>{t(locale, "app.openOwnProject")}</button>}
      </div>
    </div>
    <div className="launchpad-foot" aria-hidden>
      <span><kbd>^B</kbd> {t(locale, "nav.tasks")}</span>
      <span><kbd>^J</kbd> Terminal</span>
    </div>
  </section>;
}

function App() {
  const api = window.agentmesh;
  const [state, setState] = useState<DesktopState>();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState<"events" | "context" | "messages">("events");
  const [pending, setPending] = useState(false);
  const [review, setReview] = useState<DesktopReview>();
  const [editorDirty, setEditorDirty] = useState(false);
  const [mergeDirty, setMergeDirty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [taskModal, setTaskModal] = useState<{ mode: "create" | "edit"; initial?: import("../src/desktop/contracts.js").TaskDraft }>();
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [dagOpen, setDagOpen] = useState(false);
  const [agentCenter, setAgentCenter] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<"commands" | "files">();
  const [searchOpen, setSearchOpen] = useState(false);
  const [openTarget, setOpenTarget] = useState<{ taskId: string; path: string; line?: number; column?: number; seq: number }>();
  const [prefs, setPrefs] = useState<UiPreferences>(() => readPreferences());
  const [sidebar, setSidebar] = useState(() => readLayout("sidebar", true));
  const [panel, setPanel] = useState(() => readLayout("panel", true));
  const [panelHeight, setPanelHeight] = useState(() => readLayout("panelHeight", 280));
  useEffect(() => { writeLayout({ sidebar, panel, panelHeight }); }, [sidebar, panel, panelHeight]);
  useEffect(() => {
    applyPreferences(prefs);
    void api.setTheme?.(prefs.theme).catch(() => {});
    void api.setNotifications?.(prefs.notifications).catch(() => {});
  }, [api, prefs]);
  const updatePrefs = (next: UiPreferences) => { writePreferences(next); setPrefs(next); };
  const locale = prefs.locale;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key === "f") { event.preventDefault(); setSearchOpen(true); return; }
      if (event.shiftKey) return;
      if (key === "b") { event.preventDefault(); setSidebar((value) => !value); }
      else if (key === "j") { event.preventDefault(); setPanel((value) => !value); }
      else if (key === "k") { event.preventDefault(); setPaletteMode("commands"); }
      else if (key === "p") { event.preventDefault(); setPaletteMode("files"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const resizePanel = (height: number) => setPanelHeight(Math.round(Math.min(Math.max(height, 140), window.innerHeight * 0.7)));
  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startY = event.clientY, startHeight = panelHeight;
    const move = (moveEvent: PointerEvent) => resizePanel(startHeight + startY - moveEvent.clientY);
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
    return !editorDirty || window.confirm("Kaydedilmemiş değişiklikler var. Yerel kurtarma kaydı mevcutsa dönüşte açılır. Yine de devam edilsin mi?");
  }

  if (!state) return <main className="loading">
    {!loaded ? <div className="loading-boot"><b>agentmesh <span className="brand-version">v2.0</span></b><p>{error || t(locale, "app.openingWorkspace")}</p></div>
      : <section className="onboarding launchpad" data-testid="welcome">
        <div className="launchpad-bar">
          <span className="launchpad-dot" aria-hidden />
          <span>agentmesh</span>
          <span className="brand-version">v2.0</span>
          <span className="launchpad-state">{t(locale, "app.waitingSession")}</span>
        </div>
        <div className="launchpad-body">
          <div className="welcome-eyebrow">ÇOKLU AJAN ÇALIŞMA ALANI</div>
          <h1>{t(locale, "app.welcomeTitle")}</h1>
          <p className="lede">{t(locale, "app.welcomeBody")}</p>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="onboarding-actions">
            <button className="primary" disabled={pending} onClick={() => void act(() => api.openFolder())}>{t(locale, "app.openFolder")}</button>
            <button disabled={pending} onClick={() => void act(() => api.openConfig())}>{t(locale, "app.openConfig")}</button>
          </div>
        </div>
      </section>}
  </main>;

  const { tasks, project } = state.snapshot;
  const contextPending = state.snapshot.contextConflicts.filter((conflict) => conflict.status === "pending").length;
  const task = tasks.find((item) => item.id === selected) ?? tasks[0];
  const ready = tasks.some((item) => item.status === "pending");
  const select = (id: string) => { if (id === task?.id || canLeaveFile()) setSelected(id); };
  const start = () => {
    if (editorDirty) setError("Başlatmadan önce dosya değişikliklerini kaydedin veya dosyayı yeniden açın.");
    else void act(() => api.start());
  };

  const banners = <>
    {error && <div role="alert" className="error"><span>{error}</span><button className="icon-button" aria-label="Hatayı kapat" onClick={() => setError("")}>×</button></div>}
    {state.demo && <div className="banner info">
      <p><b>Demo modu.</b> Ajanlar sahte; model çağrılmaz, dosya değişmez.</p>
      <button disabled={state.busy || pending} onClick={() => { if (canLeaveFile()) void act(() => api.openFolder()); }}>Klasör aç…</button>
    </div>}
    {state.uncommittedChanges && <div className="banner warn" role="status">
      <p><b>Commit edilmemiş değişiklik var.</b> Ajanlar yalnızca son commit'i görür; ilk çalıştırma temiz depo ister.</p>
    </div>}
    {!!contextPending && <div className="banner warn context-alert" role="status">
      <p>{contextPending} ortak karar çakışıyor. Yeni görevler karar bekliyor.</p>
      <button onClick={() => { setPanel(true); setTab("context"); }}>Kararları incele</button>
    </div>}
    {!state.busy && tasks.some((item) => item.status === "completed") && tasks.some((item) => item.status === "pending"
      && item.dependsOn.every((id) => tasks.find((other) => other.id === id)?.status === "completed")) && <div className="banner info" role="status">
      <p><b>Sıradaki görevler hazır.</b> Onayladığınız işlere bağlı görevler başlayabilir.</p>
      <button className="primary" disabled={pending || !!contextPending} onClick={start}>▶ Devam et</button>
    </div>}
    {!state.demo && state.integrationPending > 0 && <div className="banner ok" role="status">
      <p><b>{state.integrationPending} onaylı değişiklik uygulanmayı bekliyor.</b> Klasörünüzdeki dosyalar henüz değişmedi.</p>
      <button className="primary" disabled={state.busy || pending} onClick={() => void act(async () => {
        const result = await api.applyIntegration();
        if (result) setNotice(`${result.commits} onaylı commit "${result.branch}" dalına ${result.fastForward ? "eklendi" : "birleştirildi"}. Dosyalar klasörünüzde.${result.cleaned ? ` Biten ${result.cleaned} görevin çalışma alanı temizlendi.` : ""}`);
      })}>Projeme uygula</button>
    </div>}
    {state.openNotice && <div className="banner info" role="status"><p>{state.openNotice}</p></div>}
    {notice && <div className="banner ok" role="status"><p>{notice}</p><button className="icon-button" aria-label="Bildirimi kapat" onClick={() => setNotice("")}>×</button></div>}
    <PermissionPanel state={state} api={api} pending={pending} act={(action) => void act(action)} />
  </>;

  return <div className="app" style={{ "--panel-h": `${panel ? panelHeight : 0}px` } as CSSProperties}>
    <TopBar state={state} api={api} pending={pending} ready={ready} blocked={!!contextPending} guard={canLeaveFile}
      act={(action) => void act(action)} onStart={start}
      sidebar={sidebar} panel={panel} onSidebar={() => setSidebar((value) => !value)} onPanel={() => setPanel((value) => !value)}
      onAgents={() => setAgentCenter(true)} onPrefs={() => setPrefsOpen(true)}
      onSearch={() => setSearchOpen(true)} onPalette={() => setPaletteMode("commands")} canSearch={!!task} locale={locale}
      agentsNeedAttention={!state.demo && state.agents.some((agent) => !state.health[agent.id])} />

    <div className={`workbench ${sidebar ? "" : "no-sidebar"}`}>
      <TaskRail state={state} api={api} selected={task} pending={pending} onSelect={select} locale={locale}
        onCreate={() => setCreating(true)} onPlan={() => setPlanning(true)} onPresets={() => setPresetsOpen(true)}
        onIntegration={() => setIntegrationOpen(true)}
        act={(action) => void act(action)} />

      <div className={`center-column ${panel ? "" : "panel-closed"}`}>
        <main className="editor-pane pane" aria-label="Kod">
          {!task ? <Onboarding state={state} disabled={state.busy || pending} onCreate={() => setCreating(true)} locale={locale}
            onOpenFolder={() => { if (canLeaveFile()) void act(() => api.openFolder()); }} />
            : <Suspense fallback={<p className="empty">Editör hazırlanıyor…</p>}>
              <FileEditor key={`${project.id}:${project.workspaceRoot}:${task.id}:${task.worktree?.path ?? "repo"}`} taskId={task.id}
                scope={JSON.stringify([project.id, project.workspaceRoot, task.id, task.worktree?.path ?? "repo"])}
                api={api} busy={state.busy} onDirty={setEditorDirty}
                openTarget={openTarget?.taskId === task.id ? openTarget : undefined} />
            </Suspense>}
        </main>

        <div className="panel-resizer" role="separator" aria-orientation="horizontal" aria-label="Alt paneli yeniden boyutlandır"
          aria-valuenow={panelHeight} tabIndex={0} onPointerDown={startResize}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") { event.preventDefault(); resizePanel(panelHeight + 24); }
            if (event.key === "ArrowDown") { event.preventDefault(); resizePanel(panelHeight - 24); }
          }} />

        <section className="terminal-dock pane" aria-label="Terminal">
          <Suspense fallback={<p className="empty">Terminal hazırlanıyor…</p>}>
            <TerminalPanel key={`${project.id}:${project.workspaceRoot}`} api={api} taskId={task?.id} busy={state.busy}
              available={state.demo || !!task?.worktree && !["running", "completed"].includes(task.status)} />
          </Suspense>
        </section>
      </div>

      <aside className="session-column" aria-label="Görev ve oturum">
        <div className="inspector pane" aria-label="Görev denetçisi">
          <div className="pane-bar">
            <span className="pane-idx">04</span>
            <span className="pane-title">{t(locale, "inspector.heading")}</span>
            {task && <code className="pane-meta">@{task.agentId}</code>}
          </div>
          <div className="inspector-scroll">
            {banners}
            {task ? <TaskDetail task={task} state={state} api={api} pending={pending} act={(action) => void act(action)}
              onReview={() => void act(async () => setReview(await api.review(task.id)))}
              onEdit={(item) => setTaskModal({ mode: "edit", initial: {
                id: item.id, title: item.title, instruction: item.instruction, agentId: item.agentId,
                ...(item.model ? { model: item.model } : {}), dependsOn: item.dependsOn,
                allowedPaths: item.allowedPaths, ...(item.contextKeys !== undefined ? { contextKeys: item.contextKeys } : {}),
              } })}
              onDuplicate={(item) => setTaskModal({ mode: "create", initial: {
                id: "", title: `${item.title} (kopya)`, instruction: item.instruction, agentId: item.agentId,
                ...(item.model ? { model: item.model } : {}), dependsOn: item.dependsOn,
                allowedPaths: item.allowedPaths, ...(item.contextKeys !== undefined ? { contextKeys: item.contextKeys } : {}),
              } })}
              onDelete={(taskId) => void act(async () => { await api.deleteTask(taskId); if (selected === taskId) setSelected(""); })} />
              : <div className="inspector-empty"><b>{t(locale, "inspector.emptyTitle")}</b><p>{t(locale, "inspector.emptyBody")}</p></div>}
            {tasks.length > 1 && <details className="graph-panel">
              <summary>
                <span>{t(locale, "inspector.dag")}</span>
                <button type="button" className="small" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDagOpen(true); }}>Tam ekran</button>
              </summary>
              <TaskGraph tasks={tasks} selected={task?.id} onSelect={select} />
            </details>}
          </div>
        </div>
        <Activity state={state} api={api} taskId={task?.id} tab={tab} onTab={setTab} locale={locale} />
      </aside>
    </div>

    <StatusBar state={state} locale={locale} />

    <Suspense fallback={null}>
      {review && <ReviewDialog review={review} api={api} integrationBranch={state.integrationBranch} onReview={setReview}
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
      {(creating || taskModal) && <TaskForm state={state} api={api} mode={taskModal?.mode ?? "create"} initial={taskModal?.initial}
        onClose={() => { setCreating(false); setTaskModal(undefined); }}
        onCreate={async (draft) => {
          if (taskModal?.mode === "edit") await api.updateTask(draft);
          else await api.createTask(draft);
          setState(await api.state());
          setSelected(draft.id);
        }} />}
      {presetsOpen && <WorkflowPresets state={state} api={api} onClose={() => setPresetsOpen(false)}
        onCreated={async (firstId) => { setPresetsOpen(false); setState(await api.state()); setSelected(firstId); }} />}
      {planning && <PlanDialog state={state} api={api} onClose={() => setPlanning(false)}
        onCreated={async (id) => { setPlanning(false); setState(await api.state()); setSelected(id); }} />}
      {agentCenter && <AgentCenter state={state} api={api} onOpenStorage={() => setStorageOpen(true)} onClose={() => setAgentCenter(false)} />}
      {integrationOpen && <IntegrationPanel state={state} api={api} locale={locale}
        onChanged={async () => setState(await api.state())} onClose={() => setIntegrationOpen(false)} />}
      {storageOpen && <StoragePanel state={state} api={api}
        onChanged={async () => setState(await api.state())} onClose={() => setStorageOpen(false)} />}
      {dagOpen && <DagView state={state} selectedId={task?.id} onSelect={select} onClose={() => setDagOpen(false)} />}
      {prefsOpen && <PreferencesDialog prefs={prefs} onChange={updatePrefs} onClose={() => setPrefsOpen(false)} />}
      {paletteMode && <CommandPalette state={state} api={api} taskId={task?.id} initialMode={paletteMode}
        onClose={() => setPaletteMode(undefined)}
        onSelectTask={select}
        onOpenFile={(path) => { if (task) setOpenTarget({ taskId: task.id, path, seq: (openTarget?.seq ?? 0) + 1 }); }}
        actions={[
          { id: "new-task", label: "Yeni görev oluştur", disabled: state.busy || pending, run: () => setCreating(true) },
          { id: "workflow-presets", label: "İş akışı şablonları", disabled: state.busy || pending, run: () => setPresetsOpen(true) },
          { id: "plan", label: "Hedefi ajanlara planlat", disabled: state.busy || pending, run: () => setPlanning(true) },
          { id: "start", label: "Ajanları başlat", disabled: state.busy || !ready || pending || !!contextPending, run: start },
          { id: "stop", label: "Çalışan ajanları durdur", disabled: !state.busy || pending, run: () => void act(() => api.cancel()) },
          { id: "review", label: "Seçili görevi incele", disabled: !task?.worktree || task.status === "running",
            run: () => { if (task) void act(async () => setReview(await api.review(task.id))); } },
          { id: "integration-pr", label: "Entegrasyon geçmişi ve PR özeti", run: () => setIntegrationOpen(true) },
          { id: "dag-view", label: "Bağımlılık haritası (DAG)", disabled: !tasks.length, run: () => setDagOpen(true) },
          { id: "storage", label: "Depolama ve bakım tanısı", run: () => setStorageOpen(true) },
          { id: "search", label: "Çalışma alanında ara", shortcut: "^⇧F", disabled: !task, run: () => setSearchOpen(true) },
          { id: "agents", label: "Ajan merkezi ve bağlantılar", run: () => setAgentCenter(true) },
          { id: "prefs", label: "Tema, yazı boyutu ve dil tercihleri", run: () => setPrefsOpen(true) },
          { id: "toggle-sidebar", label: "Görev kuyruğunu aç/kapat", shortcut: "^B", run: () => setSidebar((v) => !v) },
          { id: "toggle-panel", label: "Terminal panelini aç/kapat", shortcut: "^J", run: () => setPanel((v) => !v) },
        ]} />}
      {searchOpen && task && <SearchPanel api={api} taskId={task.id} onClose={() => setSearchOpen(false)}
        onOpenMatch={(path, line, column) => setOpenTarget({ taskId: task.id, path, line, column, seq: (openTarget?.seq ?? 0) + 1 })} />}
    </Suspense>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
