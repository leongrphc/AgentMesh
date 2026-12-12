import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, Notification, protocol } from "electron";
import { resolve, relative, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DesktopService } from "./service.js";
import { AlertTracker } from "./alerts.js";
import { openArgument } from "./launch-args.js";
import { parsePlan } from "./plan-file.js";
import { rememberRecent } from "./folder-project.js";
import { safeLog } from "../core/safe-log.js";
import type { TaskDraft } from "./contracts.js";
import type { AgentConfig } from "../core/config.js";
import type { ProviderMessageInput } from "../adapters/provider-message.js";
import type { MessageDraft } from "../core/contracts.js";
import { mergeSmoke } from "./merge-smoke.js";
import { adviceSmoke } from "./advice-smoke.js";
import { saveShot } from "./smoke-shot.js";
import { DEFAULT_FREE_OPENCODE_MODEL } from "../core/model-defaults.js";

protocol.registerSchemesAsPrivileged([{ scheme: "agentmesh", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const origin = "agentmesh://desktop";
const welcomeSmoke = process.argv.includes("--welcome-smoke-test");
const windowSmoke = process.argv.includes("--window-smoke-test");
const nativeTuiSmoke = process.argv.includes("--opencode-tui-smoke-test");
const editorSmokeOnly = process.argv.includes("--editor-smoke-test");
const smoke = process.argv.includes("--smoke-test") || windowSmoke || nativeTuiSmoke || welcomeSmoke;
/** `--open <folder>` (from `agentmesh ui`): open that project instead of the last one; falls back when it cannot be opened. */
const openArg = openArgument(process.argv);
function openRequested(): boolean {
  if (!openArg) return false;
  try { service.openFolder(openArg); return true; }
  catch (error) { console.error(safeLog(`--open ${openArg}: ${String(error)}`)); return service.openLastProject(); }
}
// One window per user: a second launch (e.g. `agentmesh ui`) hands its --open folder to this one
// instead of failing on the journal lock. Smoke runs use their own profile and skip this.
if (!smoke && !app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", (_event, argv) => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  const folder = openArgument(argv);
  if (!folder || !service) return;
  if (service.currentState()?.busy) { console.error("--open yok sayıldı: önce çalışmayı durdurun"); return; }
  try { window.webContents.send("mesh:changed", service.openFolder(folder)); }
  catch (error) { console.error(safeLog(`--open ${folder}: ${String(error)}`)); }
});
if (smoke) {
  const smokeProfile = resolve(".agentmesh", "desktop-smoke", String(process.pid), "electron-profile");
  mkdirSync(smokeProfile, { recursive: true });
  app.setPath("userData", smokeProfile);
}
let window: BrowserWindow | undefined;
let service: DesktopService;
let quitting = false;
let notificationsEnabled = true;
const smokeAssetRequests = new Set<string>();
/** Per-run smoke data. scripts/run-desktop.mjs removes it after a successful run; failures keep it for debugging. */
const smokeDataRoot = resolve(".agentmesh", "desktop-smoke", String(process.pid));


/** Native window buttons drawn over the app's own title bar, coloured to match the active theme. */
const titleBarOverlay = () => nativeTheme.shouldUseDarkColors
  ? { color: "#0d0d10", symbolColor: "#a3a3ad", height: 44 }
  : { color: "#fbfbfc", symbolColor: "#55555f", height: 44 };

async function createWindow() {
  window = new BrowserWindow({ width: 1440, height: 950, minWidth: 1024, minHeight: 640,
    show: false, backgroundColor: nativeTheme.shouldUseDarkColors ? "#0d0d10" : "#fbfbfc", title: "AgentMesh",
    // The renderer draws the title bar (project switcher, run controls); Windows keeps its own buttons.
    titleBarStyle: "hidden", titleBarOverlay: titleBarOverlay(),
    webPreferences: { preload: join(__dirname, "preload.cjs"), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false, backgroundThrottling: !smoke },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const themed = window;
  const syncTitleBar = () => {
    if (themed.isDestroyed()) return;
    themed.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#09090b" : "#e9e6de");
    if (process.platform !== "darwin") themed.setTitleBarOverlay(titleBarOverlay());
  };
  nativeTheme.on("updated", syncTitleBar);
  themed.on("focus", () => { if (!themed.isDestroyed()) themed.flashFrame(false); });
  themed.once("closed", () => nativeTheme.off("updated", syncTitleBar));
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  const current = window;
  let closing = false;
  let checkingClose = false;
  current.on("close", (event) => {
    if (closing) return;
    event.preventDefault();
    if (checkingClose) return;
    checkingClose = true;
    void (async () => {
      await current.webContents.executeJavaScript(`window.dispatchEvent(new Event('agentmesh:flush-drafts'))`).catch(() => {});
      const dirty = await current.webContents.executeJavaScript(`document.documentElement.dataset.unsaved === 'true'`).catch(() => false);
      if (dirty) {
        const result = await dialog.showMessageBox(current, { type: "question", title: "Kaydedilmemiş değişiklikler",
          message: "Dosya değişikliklerini kaydetmeden çıkılsın mı?", buttons: ["Çalışmaya dön", "Kaydetmeden çık"], defaultId: 0, cancelId: 0 });
        if (result.response !== 1) return;
      }
      closing = true;
      await service.close();
      current.destroy();
    })().catch((error) => console.error(safeLog(String(error)))).finally(() => { checkingClose = false; });
  });
  await window.loadURL(`${origin}/index.html`);
  if (!smoke || windowSmoke || welcomeSmoke) {
    window.show();
    window.focus();
    console.log("AgentMesh penceresi açıldı");
  }
  if (windowSmoke && !window.isVisible()) throw new Error("Masaüstü penceresi görünür değil");
  if (smoke) {
    try {
      if (welcomeSmoke) {
        await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Ana ekran açılmadı')), 10000);
          const check = setInterval(() => {
            if (!document.querySelector('[data-testid="welcome"]')) return;
            clearInterval(check); clearTimeout(timeout); resolve(true);
          }, 50);
        })`);
        if (service.currentState()) throw new Error("Ana ekranda proje açık olmamalı");
        const recent = await window.webContents.executeJavaScript("window.agentmesh.recentProjects()");
        if (!Array.isArray(recent) || recent.length !== 2 || recent.filter((item) => item.missing).length !== 1) throw new Error("Son projeler ana ekrandan okunamadı");
        await window.webContents.executeJavaScript(`(async () => {
          const wait = async (find, label) => {
            for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
            throw new Error('Son projeler smoke zaman aşımı: ' + label);
          };
          const items = await wait(() => { const list = document.querySelectorAll('.welcome-recent li'); return list.length === 2 && list; }, 'iki son proje');
          const missing = [...items].find(e => e.classList.contains('missing'));
          if (!missing?.textContent.includes('bulunamadı') || !missing.querySelector('button').disabled) throw new Error('Olmayan klasör işaretlenmedi');
          await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})));
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        })()`);
        await saveShot(window, resolve("dist", "desktop-welcome-recent.png"));
        await window.webContents.executeJavaScript(`(async () => {
          document.querySelector('.welcome-recent li.missing [aria-label^="Listeden kaldır"]').click();
          for (let i = 0; i < 200; i++) {
            if (document.querySelectorAll('.welcome-recent li').length === 1 && !document.querySelector('.welcome-recent li.missing')) return;
            await new Promise(r => setTimeout(r, 50));
          }
          throw new Error('Olmayan klasör listeden kaldırılmadı');
        })()`);
        if (service.recentProjects().length !== 1) throw new Error("Listeden kaldırma kaydedilmedi");
        const opened = await window.webContents.executeJavaScript(`(async () => {
          const state = await window.agentmesh.openDemo();
          return state.demo;
        })()`);
        if (!opened) throw new Error("Ana ekrandan proje açılamadı");
        await adviceSmoke(window, service);
        console.log("Ana ekran smoke testi geçti");
        await service.close(); app.exit(0); return;
      }
      if (editorSmokeOnly) {
        await mergeSmoke(window, service);
        await service.close(); app.exit(0); return;
      }
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Renderer hazır değil')), 10000);
        const check = setInterval(() => { if (document.querySelector('[data-testid="start"]')) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      const isolation = await window.webContents.executeJavaScript(`({ node: typeof window.require, api: typeof window.agentmesh?.start })`);
      if (isolation.node !== "undefined" || isolation.api !== "function") throw new Error("Preload izolasyonu başarısız");
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="view-code"]').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Monaco veya dosya ağacı açılmadı')), 10000);
        const check = setInterval(() => {
          const file = [...document.querySelectorAll('.file-tree>button')].find((button) => button.textContent.includes('DEMO.md'));
          if (document.querySelector('.monaco-host') && file) {
            if (document.querySelector('.monaco-editor')) { clearInterval(check); clearTimeout(timeout); reject(new Error('Monaco dosya açılmadan kuruldu')); return; }
            clearInterval(check); clearTimeout(timeout); resolve(true);
          }
        }, 50);
      })`);
      if ([...smokeAssetRequests].some((path) => /monaco-runtime-/.test(path))) throw new Error("Monaco dosya seçimi öncesinde indirildi");
      await window.webContents.executeJavaScript(`[...document.querySelectorAll('.file-tree>button')].find(button => button.textContent.includes('DEMO.md')).click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Demo dosyası editörde görüntülenmedi')), 10000);
        const check = setInterval(() => {
          if (document.querySelector('.view-lines')?.textContent.replace(/\u00a0/g, ' ').includes('AgentMesh demo')) {
            clearInterval(check); clearTimeout(timeout); resolve(true);
          }
        }, 50);
      })`);
      if (![...smokeAssetRequests].some((path) => /monaco-runtime-.*\.js$/.test(path))) throw new Error("İlk dosya Monaco modülünü yüklemedi");
      await window.webContents.executeJavaScript(`(async () => {
        async function waitFor(check, label) {
          for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 50)); }
          throw new Error(label);
        }
        await waitFor(() => document.querySelector('[data-testid="terminal-open"]'), 'Terminal paneli açılmadı');
        document.querySelector('[data-testid="terminal-open"]').click();
        await waitFor(() => document.querySelector('[data-terminal-id]') && document.querySelector('.xterm'), 'PTY veya xterm açılmadı');
        const id = document.querySelector('[data-terminal-id]').dataset.terminalId;
        await window.agentmesh.terminalResize(id, 105, 28);
        await window.agentmesh.terminalWrite(id, 'echo DESKTOP_PTY_OK> terminal-smoke.txt\\r');
        await window.agentmesh.terminalWrite(id, ${JSON.stringify(process.platform === "win32" ? "type terminal-smoke.txt\r" : "cat terminal-smoke.txt\r")});
        await waitFor(async () => (await window.agentmesh.terminalRead(id, 0)).data.includes('DESKTOP_PTY_OK'), 'PTY çıktısı alınmadı');
        document.querySelector('.terminal-panel').scrollIntoView();
        await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
      })()`);
      const terminalBounds = await window.webContents.executeJavaScript(`(() => {
        const r = document.querySelector('.terminal-panel').getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      })()`);
      // The IDE layout is viewport-sized, so the terminal is always on screen. CDP's captureScreenshot
      // waits for a new frame, which a hidden, static window never produces; capturePage does not.
      let captureTimeout: ReturnType<typeof setTimeout> | undefined;
      const terminalShot = await Promise.race([
        window.capturePage(terminalBounds),
        new Promise<never>((_, reject) => { captureTimeout = setTimeout(() => reject(new Error("Terminal ekran görüntüsü 15 saniyede alınamadı")), 15000); }),
      ]).finally(() => clearTimeout(captureTimeout));
      writeFileSync(resolve("dist", "desktop-terminal.png"), terminalShot.toPNG());
      await window.webContents.executeJavaScript(`(async () => {
        document.querySelector('[data-testid="terminal-close"]').click();
        for (let i = 0; i < 200; i++) {
          if (!document.querySelector('[data-terminal-id]')) return;
          await new Promise(r => setTimeout(r, 50));
        }
        throw new Error('Terminal kapatılamadı');
      })()`);
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="view-overview"]').click()`);
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="start"]').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('İzin paneli açılmadı')), 10000);
        const check = setInterval(() => {
          const deny = [...document.querySelectorAll('.permission-panel button')].find((button) => button.textContent === 'Reddet');
          if (deny) { clearInterval(check); clearTimeout(timeout); resolve(true); }
        }, 50);
      })`);
      writeFileSync(resolve("dist", "desktop-permission.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`(async () => {
        document.querySelector('[data-testid="view-activity"]').click();
        document.getElementById('tab-messages').click();
        for (let i = 0; i < 100; i++) {
          if (document.querySelector('[data-testid="project-message-form"]')) break;
          await new Promise(r => setTimeout(r, 50));
        }
        const form = document.querySelector('[data-testid="project-message-form"]');
        const field = form.querySelector('[aria-label="Proje mesajı"]');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'SMOKE_LIVE_INBOX');
        field.dispatchEvent(new Event('input', {bubbles:true}));
        await new Promise(r => setTimeout(r, 100));
        form.requestSubmit();
        for (let i = 0; i < 100; i++) {
          const state = await window.agentmesh.state();
          const page = await window.agentmesh.messageHistory(state.snapshot.project.id, state.snapshot.project.workspaceRoot, 'plan');
          const message = page.entries.find(entry => entry.message.body === 'SMOKE_LIVE_INBOX');
          const accepted = message && message.deliveries.some(d => d.taskId === 'plan' && d.status === 'accepted' && d.mode === 'live');
          if (accepted && document.querySelector('.message-deliveries')?.textContent.includes('Kabul edildi')) {
            document.querySelector('.messages-panel').scrollIntoView({block:'center'});
            await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
            return;
          }
          await new Promise(r => setTimeout(r, 50));
        }
        throw new Error('Canlı inbox formu veya teslim kaydı doğrulanamadı');
      })()`);
      writeFileSync(resolve("dist", "desktop-messages.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`document.getElementById('tab-events').click(); document.querySelector('[data-testid="view-overview"]').click()`);
      await window.webContents.executeJavaScript(`[...document.querySelectorAll('.permission-panel button')].find((button) => button.textContent === 'Reddet').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Demo ekranı tamamlanmadı')), 15000);
        const check = setInterval(() => { if (document.querySelectorAll('.task-row .status.completed').length === 4
          && document.querySelector('[data-testid="start"]').textContent.includes('Ajanları başlat')) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      if (!service.state().snapshot.tasks.every((task) => task.status === "completed")) throw new Error("Demo tamamlanmadı");
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="create-task"]').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Görev formu açılmadı')), 5000);
        const check = setInterval(() => { if (document.querySelector('.task-form form')) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      await window.webContents.executeJavaScript(`(() => {
        const mode = document.querySelector('[name="contextMode"]');
        mode.value = 'selected'; mode.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Context seçimi açılmadı')), 5000);
        const check = setInterval(() => { if (document.querySelector('[name="contextKeys"]')) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      await window.webContents.executeJavaScript(`(() => {
        const form = document.querySelector('.task-form form');
        form.querySelector('[name="id"]').value = 'smoke-followup';
        form.querySelector('[name="title"]').value = 'Demo sonuçlarını doğrula';
        form.querySelector('[name="instruction"]').value = 'Ortak context sonuçlarını kontrol et.';
        form.querySelector('[name="dependsOn"][value="review"]').checked = true;
        form.requestSubmit();
      })()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Yeni görev kaydedilmedi')), 5000);
        const check = setInterval(() => { if (!document.querySelector('.task-form') && document.querySelectorAll('.task-row').length === 5) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      if (!service.state().snapshot.tasks.some((task) => task.id === "smoke-followup" && task.dependsOn.includes("review"))) throw new Error("Görev bağımlılığı kaydedilmedi");
      if (service.state().snapshot.tasks.find((task) => task.id === "smoke-followup")?.contextKeys?.length !== 0) throw new Error("Boş context seçimi kaydedilmedi");
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="start"]').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Yeni görev tamamlanmadı')), 10000);
        const check = setInterval(() => { if (document.querySelectorAll('.task-row .status.completed').length === 5) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      const root = resolve("dist");
      const scope = service.state().snapshot.project;
      const prepared = service.contextPackages(scope.id, scope.workspaceRoot, "smoke-followup").entries[0];
      if (!prepared || prepared.entries.some((entry) => !entry.key.startsWith("task.")) || !prepared.entries.some((entry) => entry.key === "task.review.summary")) throw new Error("Context paketi bağımlılık seçimi yanlış");
      const previousTitle = await window.webContents.executeJavaScript(`document.querySelector('.task-row.selected .task-title strong').textContent`);
      await window.webContents.executeJavaScript(`([...document.querySelectorAll('.task-row')].find(node => node.textContent.includes('Demo sonuçlarını doğrula'))).click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Context görev detayı açılmadı')), 5000);
        const check = setInterval(() => { if (document.querySelector('[data-testid="task-id"]')?.textContent === 'smoke-followup') {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      await window.webContents.executeJavaScript(`(async () => {
        const audit = [...document.querySelectorAll('.task-detail > details')].find(node => node.textContent.includes('Hazırlanan context'));
        if (!audit) throw new Error('Context geçmişi bulunamadı');
        audit.open = true;
        for (let i = 0; i < 100 && !audit.textContent.includes('SHA-256:'); i++) await new Promise(resolve => setTimeout(resolve, 50));
        if (!audit.textContent.includes('SHA-256:') || !audit.textContent.includes('task.review.summary')) throw new Error('Context sürümleri gösterilmedi');
        audit.querySelectorAll('details').forEach(node => { node.open = true; });
        audit.scrollIntoView({ block: 'center' });
      })()`);
      mkdirSync(root, { recursive: true });
      await new Promise((resolve) => setTimeout(resolve, 250));
      writeFileSync(join(root, "desktop-context-package.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`([...document.querySelectorAll('.task-row')].find(node => node.querySelector('.task-title strong').textContent === ${JSON.stringify(previousTitle)})).click()`);
      await window.webContents.executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      await window.webContents.executeJavaScript(`(() => {
        const reports = document.querySelector('.task-detail .test-reports');
        if (!reports?.textContent.includes('Çalıştırılmadı') || !reports.textContent.includes('bağımsız olarak çalıştırmadı')) {
          throw new Error('Test raporu veya kaynak açıklaması gösterilmedi');
        }
      })()`);
      mkdirSync(root, { recursive: true });
      await window.webContents.executeJavaScript(`(async () => {
        document.querySelector('.task-detail .test-reports').scrollIntoView({ block: 'center' });
        await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
      })()`);
      writeFileSync(join(root, "desktop-test-reports.png"), (await window.capturePage()).toPNG());
      writeFileSync(join(root, "desktop-smoke.png"), (await window.capturePage()).toPNG());
      const unnamed = await window.webContents.executeJavaScript(`(() => {
        const named = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim()
          || (el.id && document.querySelector('label[for="' + el.id + '"]')) || el.closest('label') || el.getAttribute('aria-labelledby') || el.getAttribute('placeholder');
        return [...document.querySelectorAll('button, [role="button"], input:not([type="hidden"]), select, textarea')]
          .filter((el) => el.offsetParent !== null && !named(el)).map((el) => el.outerHTML.slice(0, 120));
      })()`) as string[];
      if (unnamed.length) throw new Error(`Erişilebilir adı olmayan denetimler: ${unnamed.join(" | ")}`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        document.activeElement?.blur?.();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true }));
        const timeout = setTimeout(() => reject(new Error('Kısayol yardımı açılmadı')), 5000);
        const check = setInterval(() => {
          const dialog = document.querySelector('dialog.shortcut-dialog[open]');
          if (!dialog) return;
          clearInterval(check); clearTimeout(timeout);
          if (dialog.querySelectorAll('dd kbd').length < 8) reject(new Error('Kısayol rozetleri eksik'));
          else requestAnimationFrame(() => requestAnimationFrame(resolve));
        }, 50);
      })`);
      writeFileSync(join(root, "desktop-shortcuts.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`(() => { document.querySelector('dialog.shortcut-dialog [aria-label="Kapat"]').click(); })()`);
      await window.webContents.executeJavaScript(`(async () => {
        const rows = () => [...document.querySelectorAll('.task-list .task-row')];
        const selectedIndex = () => rows().findIndex(row => row.classList.contains('selected'));
        const press = async (key) => {
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        };
        const start = selectedIndex();
        if (start < 0 || rows().length < 2) throw new Error('Klavye gezinmesi için seçili görev yok');
        rows()[start].focus();
        const [go, back] = start < rows().length - 1 ? ['ArrowDown', 'ArrowUp'] : ['ArrowUp', 'ArrowDown'];
        await press(go);
        const moved = selectedIndex();
        if (moved === start || document.activeElement !== rows()[moved]) throw new Error('Ok tuşu görev seçimini taşımadı');
        await press(back);
        if (selectedIndex() !== start) throw new Error('Ok tuşu ile geri dönülemedi');
      })()`);
      await window.webContents.executeJavaScript(`(async () => {
        document.querySelector('[data-testid="view-code"]').click();
        await new Promise(resolve => { const timer = setTimeout(resolve, 400); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
      })()`);
      writeFileSync(join(root, "desktop-editor.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`document.querySelector('[data-testid="agent-center"]').click()`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Ajan merkezi açılmadı')), 5000);
        const check = setInterval(() => {
          const button = document.querySelector('[data-testid="check-agents"]');
          if (button) { button.click(); clearInterval(check); clearTimeout(timeout); resolve(true); }
        }, 50);
      })`);
      await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Ajan bağlantı sonucu gösterilmedi')), 5000);
        const check = setInterval(() => { if (document.querySelectorAll('.health-status.configured').length === 4) {
          clearInterval(check); clearTimeout(timeout); resolve(true);
        } }, 50);
      })`);
      await window.webContents.executeJavaScript(`(async () => {
        const form = document.querySelector('[data-testid="agent-settings-form"]');
        const set = (name, value, prototype) => {
          const field = form.querySelector('[name="' + name + '"]');
          Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        };
        set('agentId', 'smoke-agent', HTMLInputElement.prototype);
        const modelSelect = form.querySelector('[name="agentModel"]');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(modelSelect, '__custom__');
        modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 100));
        const modelInput = form.querySelector('[aria-label="Model özel"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(modelInput, 'demo-model');
        modelInput.dispatchEvent(new Event('input', { bubbles: true }));
        set('agentRole', 'Test kapsamını incele', HTMLTextAreaElement.prototype);
        await new Promise(r => setTimeout(r, 100));
        form.requestSubmit();
        for (let i = 0; i < 100; i++) {
          const state = await window.agentmesh.state();
          const agent = state.agents.find(a => a.id === 'smoke-agent');
          if (agent?.role === 'Test kapsamını incele' && agent?.model === 'demo-model'
            && form.querySelector('[role="status"]')?.textContent.includes('kaydedildi')) return;
          await new Promise(r => setTimeout(r, 50));
        }
        throw new Error('Ajan ayarları formu veya IPC kaydı doğrulanamadı');
      })()`);
      writeFileSync(join(root, "desktop-agents.png"), (await window.capturePage()).toPNG());
      await window.webContents.executeJavaScript(`(async () => {
        const input = document.querySelector('[aria-label="Test mesajı"]');
        const provider = document.querySelector('[aria-label="Test sağlayıcısı"]');
        const providers = Array.from(provider?.options ?? [], option => option.value);
        if (input?.value !== 'Selam' || !['codex', 'opencode', 'antigravity', 'claude', 'copilot'].every(value => providers.includes(value))) throw new Error('Mesaj testi formu eksik');
        document.querySelector('[data-testid="send-provider-message"]').click();
        for (let i = 0; i < 100; i++) {
          if (document.querySelector('.agent-center .file-error')?.textContent.includes('Smoke testinde gerçek model çağrısı kapalı')) return;
          await new Promise(r => setTimeout(r, 50));
        }
        throw new Error('Mesaj testi IPC veya hata görünümü doğrulanamadı');
      })()`);
      if (nativeTuiSmoke) {
        await window.webContents.executeJavaScript(`(async () => {
          const select = document.querySelector('[aria-label="Test sağlayıcısı"]');
          select.value = 'opencode'; select.dispatchEvent(new Event('change', {bubbles:true}));
          await new Promise(r => setTimeout(r, 100));
          if (document.querySelector('[aria-label="Test modeli"]').value !== ${JSON.stringify(DEFAULT_FREE_OPENCODE_MODEL)}) throw new Error('Free model varsayılanı yanlış');
          document.querySelector('[data-testid="send-provider-message"]').click();
          for (let i = 0; i < 600; i++) {
            const terminal = document.querySelector('[data-native-terminal-id]');
            if (terminal && document.querySelector('.provider-tui .xterm')) {
              const output = await window.agentmesh.terminalRead(terminal.dataset.nativeTerminalId, 0);
              if (/free/i.test(output.data) && Number(terminal.querySelector('.terminal-screen').dataset.outputOffset) >= output.data.search(/free/i) + 4) {
                terminal.scrollIntoView(); await new Promise(r => setTimeout(r, 600)); return;
              }
            }
            await new Promise(r => setTimeout(r, 100));
          }
          throw new Error('Native OpenCode TUI açılmadı');
        })()`);
        window.webContents.debugger.attach("1.3");
        try {
          const screenshot = await window.webContents.debugger.sendCommand("Page.captureScreenshot", { format: "png" });
          writeFileSync(join(root, "desktop-opencode-tui.png"), Buffer.from(screenshot.data, "base64"));
        } finally { window.webContents.debugger.detach(); }
        await window.webContents.executeJavaScript(`(async () => {
          document.querySelector('[data-testid="close-native-opencode"]').click();
          for(let i=0;i<150;i++) { if (!document.querySelector('[data-native-terminal-id]')) return; await new Promise(r=>setTimeout(r,100)); }
          throw new Error('Native OpenCode kapanmadı');
        })()`);
      }
      await window.webContents.executeJavaScript(`document.querySelector('[aria-label="Ajan merkezini kapat"]').click()`);
      await mergeSmoke(window, service);
      console.log("Desktop smoke başarılı: sandbox, preload, Monaco, gerçek PTY, demo görevleri ve görev listesi klavye gezinmesi doğrulandı");
      app.quit();
    } catch (error) {
      console.error(error);
      writeFileSync(resolve("dist", "desktop-error.png"), (await window.capturePage()).toPNG());
      await service.close(); app.exit(1);
    }
  }
}

app.whenReady().then(async () => {
  // No File/Edit/View/Window menu: every action lives in the app's own title bar.
  Menu.setApplicationMenu(null);
  service = new DesktopService(smoke ? smokeDataRoot : join(app.getPath("userData"), "projects"));
  if (smoke && !welcomeSmoke) service.openDemo();
  if (welcomeSmoke) seedWelcomeRecent(smokeDataRoot);
  else if (!openRequested()) service.openLastProject();
  const rendererRoot = resolve(__dirname, "../renderer");
  protocol.handle("agentmesh", (request) => {
    const url = new URL(request.url);
    if (url.host !== "desktop" || request.method !== "GET") return new Response(null, { status: 403 });
    let path: string;
    try { path = resolve(rendererRoot, `.${decodeURIComponent(url.pathname)}`); }
    catch { return new Response(null, { status: 400 }); }
    const suffix = relative(rendererRoot, path);
    if (suffix.startsWith("..") || isAbsolute(suffix)) return new Response(null, { status: 403 });
    if (smoke) smokeAssetRequests.add(path);
    return net.fetch(pathToFileURL(path).href);
  });
  function handle(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
        || !event.senderFrame.url.startsWith(`${origin}/`)) throw new Error("Yetkisiz IPC kaynağı");
      try { return await action(...args); }
      catch (error) { throw new Error(safeLog(error instanceof Error ? error.message : String(error))); }
    });
  }
  handle("mesh:state", () => service.currentState());
  handle("mesh:provider-terminal", (model) => service.openProviderTerminal(model as string | undefined));
  handle("mesh:list-models", (provider, codexHome) => smoke ? []
    : service.listModels(provider as import("../core/config.js").AgentConfig["provider"], codexHome as string | undefined));
  handle("mesh:test-provider", (input) => {
    if (smoke) throw new Error("Smoke testinde gerçek model çağrısı kapalı");
    return service.testProvider(input as ProviderMessageInput);
  });
  handle("mesh:cancel-provider-test", () => service.cancelProviderTest());
  handle("mesh:terminal-open", (taskId, cols, rows) => service.openTerminal(taskId as string, cols as number, rows as number));
  handle("mesh:terminal-read", (id, offset) => service.terminals.read(id as string, offset as number));
  handle("mesh:terminal-write", (id, data) => service.terminals.write(id as string, data as string));
  handle("mesh:terminal-resize", (id, cols, rows) => service.terminals.resize(id as string, cols as number, rows as number));
  handle("mesh:terminal-close", (id) => service.closeTerminal(id as string));
  handle("mesh:check-agents", () => service.checkAgents());
  handle("mesh:demo", () => service.openDemo());
  handle("mesh:open", async () => {
    if (service.currentState()?.busy) throw new Error("Proje açmadan önce çalışmayı durdurun");
    const result = await dialog.showOpenDialog(window!, { title: "AgentMesh proje ayarlarını aç",
      properties: ["openFile"], filters: [{ name: "AgentMesh config", extensions: ["json"] }] });
    return result.canceled ? service.currentState() : service.openConfig(result.filePaths[0]!);
  });
  handle("mesh:export-plan", async () => {
    const plan = service.exportPlan();
    const result = await dialog.showSaveDialog(window!, { title: "Planı dışa aktar", defaultPath: `${plan.project ?? "agentmesh"}-plan.json`,
      filters: [{ name: "AgentMesh plan", extensions: ["json"] }] });
    if (result.canceled || !result.filePath) return undefined;
    writeFileSync(result.filePath, `${JSON.stringify(plan, null, 2)}\n`);
    return { path: result.filePath, tasks: plan.tasks.length };
  });
  handle("mesh:import-plan", async () => {
    if (service.currentState()?.busy) throw new Error("Plan içe aktarmadan önce çalışmayı durdurun");
    const result = await dialog.showOpenDialog(window!, { title: "Plan içe aktar", properties: ["openFile"],
      filters: [{ name: "AgentMesh plan", extensions: ["json"] }] });
    if (result.canceled || !result.filePaths[0]) return undefined;
    let plan;
    try { plan = parsePlan(JSON.parse(readFileSync(result.filePaths[0], "utf8").replace(/^\uFEFF/, ""))); }
    catch (error) { throw new Error(`Geçersiz plan dosyası: ${error instanceof Error ? error.message : String(error)}`); }
    const imported = service.importPlan(plan);
    return { tasks: imported.drafts.map((draft) => draft.id), renamed: imported.renamed, reassigned: imported.reassigned };
  });
  handle("mesh:open-folder", async () => {
    if (service.currentState()?.busy) throw new Error("Proje açmadan önce çalışmayı durdurun");
    const result = await dialog.showOpenDialog(window!, { title: "Proje klasörünü seç", properties: ["openDirectory"] });
    return result.canceled ? service.currentState() : service.openFolder(result.filePaths[0]!);
  });
  handle("mesh:open-recent", (path) => {
    if (typeof path !== "string") throw new Error("Geçersiz proje yolu");
    if (service.currentState()?.busy) throw new Error("Proje açmadan önce çalışmayı durdurun");
    // Only paths the service itself remembered can be reopened from the renderer.
    if (!service.recentProjects().some((item) => item.path === path)) throw new Error("Proje son açılanlar listesinde yok");
    return service.openFolder(path);
  });
  handle("mesh:recent", () => service.recentProjects());
  handle("mesh:forget-recent", (path) => {
    if (typeof path !== "string") throw new Error("Geçersiz proje yolu");
    return service.forgetRecent(path);
  });
  handle("mesh:apply-integration", () => service.applyIntegration());
  handle("mesh:commit-changes", () => service.commitChanges());
  handle("mesh:integration-history", () => service.integrationHistory());
  handle("mesh:revert-integration", (commit) => {
    if (typeof commit !== "string") throw new Error("Geçersiz commit özeti");
    return service.revertIntegrationCommit(commit);
  });
  handle("mesh:storage-stats", () => service.storageStats());
  handle("mesh:clean-storage", (options) => {
    if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("Geçersiz temizleme isteği");
    const opts = options as { releaseWorktrees?: unknown; compactJournal?: unknown };
    if (opts.releaseWorktrees !== undefined && typeof opts.releaseWorktrees !== "boolean") throw new Error("Geçersiz temizleme seçeneği");
    if (opts.compactJournal !== undefined && typeof opts.compactJournal !== "boolean") throw new Error("Geçersiz temizleme seçeneği");
    return service.cleanStorage(opts as { releaseWorktrees?: boolean; compactJournal?: boolean });
  });
  handle("mesh:start", () => service.start());
  handle("mesh:cancel", (taskId) => {
    if (taskId !== undefined && typeof taskId !== "string") throw new Error("Geçersiz görev kimliği");
    service.cancel(taskId as string | undefined);
  });
  handle("mesh:retry", (taskId) => {
    if (typeof taskId !== "string") throw new Error("Geçersiz görev kimliği");
    service.retry(taskId);
  });
  handle("mesh:retry-failed", () => service.retryFailed());
  handle("mesh:manager-review", (taskId) => {
    if (taskId !== undefined && typeof taskId !== "string") throw new Error("Geçersiz görev");
    service.managerReview(taskId);
  });
  handle("mesh:settings", (settings) => service.updateSettings(settings as import("../core/contracts.js").ProjectSettings));
  handle("mesh:plan", (goal, agentId) => {
    if (typeof goal !== "string" || typeof agentId !== "string") throw new Error("Geçersiz plan isteği");
    return service.planTasks(goal, agentId);
  });
  handle("mesh:cancel-plan", () => service.cancelPlan());
  handle("mesh:review-file", (taskId, path) => {
    if (typeof taskId !== "string" || typeof path !== "string") throw new Error("Geçersiz dosya isteği");
    return service.reviewFile(taskId, path);
  });
  handle("mesh:request-changes", (taskId, feedback) => {
    if (typeof taskId !== "string" || typeof feedback !== "string") throw new Error("Geçersiz değişiklik isteği");
    service.requestChanges(taskId, feedback);
  });
  handle("mesh:reassign", (taskId, agentId) => {
    if (typeof taskId !== "string" || typeof agentId !== "string") throw new Error("Geçersiz devir isteği");
    service.reassignTask(taskId, agentId);
  });
  handle("mesh:review", (taskId, refresh = false) => {
    if (typeof taskId !== "string" || typeof refresh !== "boolean") throw new Error("Geçersiz görev kimliği");
    return service.review(taskId, refresh);
  });
  handle("mesh:prepare-merge", (taskId, digest, integrationCommit) => {
    if (typeof taskId !== "string" || typeof digest !== "string" || typeof integrationCommit !== "string") throw new Error("Geçersiz çözüm isteği");
    return service.prepareMergeResolution(taskId, digest, integrationCommit);
  });
  handle("mesh:conflict-file", (taskId, path) => {
    if (typeof taskId !== "string" || typeof path !== "string") throw new Error("Geçersiz çakışma dosyası");
    return service.conflictFile(taskId, path);
  });
  handle("mesh:resolve-conflict", (taskId, path, content, digest, keepCurrent = false) => {
    if (typeof taskId !== "string" || typeof path !== "string" || (content !== null && typeof content !== "string")
      || (digest !== null && typeof digest !== "string") || typeof keepCurrent !== "boolean") throw new Error("Geçersiz çakışma çözümü");
    return service.resolveConflict(taskId, path, content, digest, keepCurrent);
  });
  handle("mesh:approve", async (taskId, digest) => {
    if (typeof taskId !== "string" || typeof digest !== "string") throw new Error("Geçersiz onay");
    const review = service.review(taskId);
    if (!review.canApprove || review.inspection.digest !== digest) throw new Error("Değişiklikler yeniden incelenmeli");
    service.approve(taskId, digest);
    return true;
  });
  handle("mesh:run-cross-review", (taskId, reviewerAgentId) => {
    if (typeof taskId !== "string" || (reviewerAgentId !== undefined && typeof reviewerAgentId !== "string")) {
      throw new Error("Geçersiz çapraz inceleme isteği");
    }
    return service.runCrossReview(taskId, reviewerAgentId);
  });
  handle("mesh:files", (taskId, path = "") => {
    if (typeof taskId !== "string" || typeof path !== "string") throw new Error("Geçersiz dosya isteği");
    return service.files(taskId, path);
  });
  handle("mesh:list-all-files", (taskId) => {
    if (typeof taskId !== "string") throw new Error("Geçersiz dosya listesi isteği");
    return service.listAllFiles(taskId);
  });
  handle("mesh:search-files", (taskId, query, options) => {
    if (typeof taskId !== "string" || typeof query !== "string") throw new Error("Geçersiz arama isteği");
    if (options !== undefined && (typeof options !== "object" || options === null || Array.isArray(options))) throw new Error("Geçersiz arama seçeneği");
    const opts = options as { regex?: unknown; caseSensitive?: unknown } | undefined;
    if (opts?.regex !== undefined && typeof opts.regex !== "boolean") throw new Error("Geçersiz arama seçeneği");
    if (opts?.caseSensitive !== undefined && typeof opts.caseSensitive !== "boolean") throw new Error("Geçersiz arama seçeneği");
    return service.searchFiles(taskId, query, opts as { regex?: boolean; caseSensitive?: boolean } | undefined);
  });
  handle("mesh:read-file", (taskId, path) => {
    if (typeof taskId !== "string" || typeof path !== "string") throw new Error("Geçersiz dosya isteği");
    return service.readFile(taskId, path);
  });
  handle("mesh:create-entry", (taskId, path, directory) => {
    if (typeof taskId !== "string" || typeof path !== "string" || typeof directory !== "boolean") throw new Error("Geçersiz yeni öğe isteği");
    return service.createEntry(taskId, path, directory);
  });
  handle("mesh:save-file", (taskId, path, content, digest) => {
    if ([taskId, path, content, digest].some((value) => typeof value !== "string")) throw new Error("Geçersiz kayıt isteği");
    return service.saveFile(taskId as string, path as string, content as string, digest as string);
  });
  handle("mesh:create-task", (task) => service.createTask(task as TaskDraft));
  handle("mesh:update-task", (task) => service.updateTask(task as TaskDraft));
  handle("mesh:delete-task", (taskId) => {
    if (typeof taskId !== "string") throw new Error("Geçersiz görev kimliği");
    service.deleteTask(taskId);
  });
  handle("mesh:send-message", (message) => service.sendMessage(message as MessageDraft));
  handle("mesh:message-history", (projectId, workspaceRoot, taskId, before) => {
    if ([projectId, workspaceRoot].some(value => typeof value !== "string") || (taskId !== undefined && typeof taskId !== "string") || (before !== undefined && typeof before !== "number")) throw new Error("Geçersiz mesaj geçmişi isteği");
    return service.messageHistory(projectId as string, workspaceRoot as string, taskId as string | undefined, before as number | undefined);
  });
  handle("mesh:resolved-context", (projectId, workspaceRoot, before) => {
    if ([projectId, workspaceRoot].some(value => typeof value !== "string") || (before !== undefined && typeof before !== "number")) throw new Error("Geçersiz geçmiş isteği");
    return service.resolvedContext(projectId as string, workspaceRoot as string, before as number | undefined);
  });
  handle("mesh:context-packages", (projectId, workspaceRoot, taskId, before) => {
    if ([projectId, workspaceRoot, taskId].some(value => typeof value !== "string") || (before !== undefined && typeof before !== "number")) throw new Error("Geçersiz geçmiş isteği");
    return service.contextPackages(projectId as string, workspaceRoot as string, taskId as string, before as number | undefined);
  });
  handle("mesh:context-history", (projectId, workspaceRoot, key, before) => {
    if ([projectId, workspaceRoot, key].some(value => typeof value !== "string") || (before !== undefined && typeof before !== "number")) throw new Error("Geçersiz context geçmişi isteği");
    return service.contextHistory(projectId as string, workspaceRoot as string, key as string, before as number | undefined);
  });
  handle("mesh:resolve-context", (id, revision, choice, value) => {
    if (typeof id !== "string" || typeof revision !== "number" || !["keep", "accept", "custom"].includes(String(choice))
      || (value !== undefined && typeof value !== "string")) throw new Error("Geçersiz context kararı");
    return service.resolveContext(id, revision, choice as "keep" | "accept" | "custom", value as string | undefined);
  });
  handle("mesh:save-agent", (agent) => service.saveAgent(agent as AgentConfig));
  handle("mesh:parallelism", (value) => {
    if (typeof value !== "number") throw new Error("Geçersiz paralellik");
    service.setParallelism(value);
  });
  handle("mesh:permission", async (requestId, executionId, digest, decision, reason) => {
    if ([requestId, executionId, digest].some((value) => typeof value !== "string")
      || !["allow_once", "deny"].includes(String(decision))
      || (reason !== undefined && typeof reason !== "string")) throw new Error("Geçersiz izin kararı");
    const request = service.state().permissions.find((item) => item.id === requestId && item.executionId === executionId && item.digest === digest);
    if (!request) throw new Error("İzin isteği artık geçerli değil");
    service.decidePermission(requestId as string, executionId as string, digest as string, decision as "allow_once" | "deny", reason as string | undefined);
  });
  handle("mesh:set-theme", (theme) => {
    if (theme !== "system" && theme !== "dark" && theme !== "light") throw new Error("Geçersiz tema");
    nativeTheme.themeSource = theme;
    if (window && !window.isDestroyed()) {
      window.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#09090b" : "#e9e6de");
      if (process.platform !== "darwin") window.setTitleBarOverlay(titleBarOverlay());
    }
  });
  const alerts = new AlertTracker();
  handle("mesh:set-notifications", (enabled, locale) => {
    if (typeof enabled !== "boolean") throw new Error("Geçersiz bildirim tercihi");
    notificationsEnabled = enabled;
    if (locale === "tr" || locale === "en") alerts.locale = locale;
  });
  const pushDesktopAlert = (title: string, body: string) => {
    if (smoke || !notificationsEnabled || !window || window.isDestroyed() || window.isFocused()) return;
    window.flashFrame(true);
    if (!Notification.isSupported()) return;
    const notice = new Notification({ title, body });
    notice.on("click", () => {
      if (!window || window.isDestroyed()) return;
      if (window.isMinimized()) window.restore();
      window.focus();
    });
    notice.show();
  };
  let updateTimer: ReturnType<typeof setTimeout> | undefined;
  service.subscribe(() => {
    if (updateTimer) return;
    updateTimer = setTimeout(() => {
      updateTimer = undefined;
      const current = service.currentState();
      if (current) {
        for (const alert of alerts.next({ projectId: current.snapshot.project.id, busy: current.busy, permissions: current.permissions, tasks: current.snapshot.tasks, events: current.events })) {
          pushDesktopAlert(alert.title, alert.body);
        }
      }
      if (window && !window.isDestroyed()) window.webContents.send("mesh:changed", current ?? service.state());
    }, 50);
  });
  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) { service.openLastProject(); void createWindow(); }
  });
}).catch((error) => { console.error(safeLog(String(error))); app.exit(1); });

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", (event) => {
  if (quitting || !service) return;
  event.preventDefault();
  if (window && !window.isDestroyed()) { window.close(); return; }
  quitting = true;
  void service.close().finally(() => app.quit());
});

/** Welcome smoke: one recent folder that exists and one that is gone, in the smoke data folder only. */
function seedWelcomeRecent(dataRoot: string) {
  const present = join(dataRoot, "recent-fixture", "mevcut-proje");
  mkdirSync(present, { recursive: true });
  rememberRecent(dataRoot, join(dataRoot, "recent-fixture", "silinmis-proje"));
  rememberRecent(dataRoot, present);
}
