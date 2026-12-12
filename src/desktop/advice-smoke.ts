import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BrowserWindow } from "electron";
import type { AgentTask } from "../core/contracts.js";
import { configJournalPath } from "../core/journal-location.js";
import { SqliteJournal } from "../core/sqlite-journal.js";
import { Orchestrator } from "../core/orchestrator.js";
import { WorktreeManager } from "../core/worktrees.js";
import type { DesktopService } from "./service.js";
import { saveShot } from "./smoke-shot.js";

/**
 * Smoke-only fixture: a task whose agent fails with a provider "usage limit" error, opened in the UI to
 * verify the "Ne yapmalı" note and its hand-off action. No model or provider CLI is called. Runs in the
 * welcome smoke, whose window is shown: a hidden window can hand capturePage a stale frame.
 */
export async function adviceSmoke(window: BrowserWindow, service: DesktopService) {
  const root = resolve(".agentmesh", "desktop-smoke", String(process.pid), "advice-fixture");
  const repo = join(root, "repo");
  mkdirSync(join(repo, "src"), { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-b", "main"); git("config", "user.name", "Smoke"); git("config", "user.email", "smoke@example.invalid");
  writeFileSync(join(repo, "src/app.txt"), "initial\n"); git("add", "."); git("commit", "-m", "fixture");
  const task: AgentTask = { id: "quota", agentId: "worker", projectId: "smoke-advice", title: "Smoke kota",
    instruction: "Local fixture only", allowedPaths: ["src/**"], dependsOn: [] };
  const dependent: AgentTask = { id: "after-quota", agentId: "helper", projectId: "smoke-advice", title: "Smoke bekleyen",
    instruction: "Local fixture only", allowedPaths: ["src/**"], dependsOn: ["quota"] };
  const stopped: AgentTask = { id: "stopped", agentId: "worker", projectId: "smoke-advice", title: "Smoke durdurulan",
    instruction: "Local fixture only", allowedPaths: ["src/**"], dependsOn: [] };
  const agents = [{ id: "worker", provider: "claude" }, { id: "helper", provider: "codex" }];
  const journal = new SqliteJournal(configJournalPath(repo));
  try {
    const engine = new Orchestrator(journal, new WorktreeManager());
    engine.createProject({ id: "smoke-advice", workspaceRoot: repo });
    for (const agent of agents) engine.registerAgent({ id: agent.id, provider: agent.provider, connection: "cli", async execute() {
      throw new Error("Claude AI usage limit reached. Your limit will reset at 5am.");
    } });
    // Manager mode on (no run starts here): the toolbar chip and the plan note join the checks, in both languages.
    engine.updateSettings("smoke-advice", { managerAgentId: "helper" });
    engine.addTask(task);
    engine.addTask(dependent);
    engine.addTask(stopped);
    engine.cancelTask(stopped.id);
    await engine.run("smoke-advice", 1);
    if (engine.snapshot("smoke-advice").tasks[0]?.status !== "failed") throw new Error("Kota fikstürü başarısız görev üretmedi");
    // The run loop only blocks dependents in Full Mode; mark it the way the orchestrator would.
    journal.append({ type: "task.blocked", projectId: "smoke-advice", taskId: dependent.id });
  } finally { journal.close(); }
  const config = join(root, "config.json");
  writeFileSync(config, JSON.stringify({ projectId: "smoke-advice", repoPath: repo, agents, tasks: [task, dependent, stopped] }));
  service.openConfig(config);
  const chip = await window.webContents.executeJavaScript(`(async () => {
    for (let i = 0; i < 200; i++) { const node = document.querySelector('[data-testid=manager-chip]'); if (node) return node.textContent; await new Promise(r => setTimeout(r, 50)); }
    return '';
  })()`) as string;
  if (chip !== "Yönetici @helper") throw new Error(`Yönetici çipi görünmedi: "${chip}"`);
  // Dependency map: the failed root and the edge holding the blocked task back are marked, in real status colors.
  await window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('Harita smoke zaman aşımı: ' + label);
    };
    (await wait(() => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Bağımlılık haritası'), 'harita düğmesi')).click();
    const root = await wait(() => document.querySelector('.dag-node.root-cause'), 'kök düğüm');
    if (!root.textContent.includes('Smoke kota')) throw new Error('Haritada kök yanlış: ' + root.textContent);
    await wait(() => document.querySelector('.dag-edge.stuck'), 'engelleyen kenar');
    const stroke = getComputedStyle(root.querySelector('rect')).stroke;
    if (!stroke || stroke === 'none') throw new Error('Harita düğüm rengi tanımsız');
    await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
  })()`);
  await new Promise((done) => setTimeout(done, 250));
  await saveShot(window, resolve("dist", "desktop-dag-blocked.png"));
  await window.webContents.executeJavaScript(`(async () => {
    document.querySelector('button[aria-label="Haritayı kapat"]').click();
    for (let i = 0; i < 100 && document.querySelector('dialog.dag-dialog[open]'); i++) await new Promise(r => setTimeout(r, 50));
    if (document.querySelector('dialog.dag-dialog[open]')) throw new Error('Harita kapanmadı');
  })()`);
  const result = await window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('Ne yapmalı smoke zaman aşımı: ' + label);
    };
    const blockedRow = await wait(() => [...document.querySelectorAll('.task-row')].find(e => e.textContent.includes('Smoke bekleyen')), 'engellenmiş görev satırı');
    if (!blockedRow.querySelector('.blocked-root')?.textContent.includes('Smoke kota')) throw new Error('Kenar çubuğu engel kökünü göstermiyor: ' + blockedRow.textContent);
    blockedRow.click();
    (await wait(() => document.querySelector('[data-testid="view-overview"]'), 'genel bakış sekmesi')).click();
    const blocked = await wait(() => { const node = document.querySelector('.task-detail [data-testid=blocked-by]'); return node?.offsetParent && node; }, 'Engelleyen notu');
    if (!blocked.textContent.includes('Smoke kota')) throw new Error('Engelleyen notu kökü göstermiyor: ' + blocked.textContent);
    (await wait(() => blocked.querySelector('button[aria-label="Göreve git: Smoke kota"]'), 'Göreve git düğmesi')).click();
    await wait(() => document.querySelector('.task-row.selected, .task-row[aria-selected=true]')?.textContent.includes('Smoke kota'), 'kök görev seçildi');
    const note = await wait(() => { const node = document.querySelector('.task-detail .error-advice'); return node?.offsetParent && node; }, 'görünür ipucu notu');
    const text = note.textContent;
    const button = [...note.querySelectorAll('button')].find(e => e.textContent === 'Başka ajana devret');
    if (!button) throw new Error('Devret aksiyonu yok: ' + text);
    button.click();
    await wait(() => document.activeElement?.matches?.('.handoff select'), 'devret seçicisine odak');
    note.scrollIntoView({ block: 'center' });
    await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
    return text;
  })()`) as string;
  if (!result.includes("Ne yapmalı") || !result.includes("kullanım limitine")) throw new Error(`Kota ipucu beklenen metni göstermedi: ${result}`);
  await new Promise((done) => setTimeout(done, 250));
  await saveShot(window, resolve("dist", "desktop-error-advice.png"));
  // Same note and properties panel in the light theme (prefs are untouched: only the root attribute flips).
  await window.webContents.executeJavaScript(`(async () => {
    const root = document.documentElement;
    root.dataset.smokeTheme = root.dataset.theme ?? "";
    root.dataset.theme = "light";
    await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
  })()`);
  await new Promise((done) => setTimeout(done, 250));
  await saveShot(window, resolve("dist", "desktop-error-advice-light.png"));
  await window.webContents.executeJavaScript(`(() => {
    const root = document.documentElement;
    if (root.dataset.smokeTheme) root.dataset.theme = root.dataset.smokeTheme; else delete root.dataset.theme;
    delete root.dataset.smokeTheme;
  })()`);
  await window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = await find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('Yeniden sıraya alma smoke zaman aşımı: ' + label);
    };
    const tab = [...document.querySelectorAll('.segmented button')].find(e => e.textContent === 'Hata');
    if (!tab) throw new Error('Hata filtresi bulunamadı');
    tab.click();
    await wait(() => document.querySelector('[data-testid=retry-failed]'), 'Hata filtresinde yeniden sıraya alma düğmesi');
    document.activeElement?.blur?.();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const item = await wait(() => [...document.querySelectorAll('dialog.palette-dialog[open] .palette-item')]
      .find(e => e.querySelector('strong')?.textContent === 'Başarısızları yeniden sıraya al'), 'palet komutu');
    item.click();
    await wait(async () => (await window.agentmesh.state()).snapshot.tasks.filter(task => task.id !== 'stopped').every(task => task.status === 'pending'), 'görev sırada');
    await wait(() => !document.querySelector('[data-testid=retry-failed]'), 'düğme gizlendi');
    [...document.querySelectorAll('.segmented button')].find(e => e.textContent === 'Tümü')?.click();
    const waitingRow = await wait(() => [...document.querySelectorAll('.task-row')].find(e => e.textContent.includes('Smoke bekleyen')), 'bekleyen görev satırı');
    await wait(() => !waitingRow.querySelector('.blocked-root') && waitingRow.querySelector('.waits')?.textContent === '1 bağımlılık bekliyor', 'kenar çubuğunda bekleme notu');
    waitingRow.click();
    const waiting = await wait(() => { const node = document.querySelector('.task-detail [data-testid=waiting-on]'); return node?.offsetParent && node; }, 'Başlamak için bekliyor notu');
    if (!waiting.textContent.includes('Smoke kota')) throw new Error('Bekleme notu bağımlılığı göstermiyor: ' + waiting.textContent);
    if (document.querySelector('.task-detail [data-testid=blocked-by]')) throw new Error('Sıradaki görevde Engelleyen notu kaldı');
    const selectedRow = () => document.querySelector('.task-row.selected')?.textContent ?? '';
    (await wait(() => document.querySelector('.task-props button.dep-link[data-task-id=quota]'), 'özelliklerde bağımlılık bağlantısı')).click();
    await wait(() => selectedRow().includes('Smoke kota'), 'bağımlılık bağlantısı göreve gitti');
    (await wait(() => document.querySelector('.task-props button.dep-link[data-task-id=after-quota]'), 'özelliklerde Bekleyenler bağlantısı')).click();
    await wait(() => selectedRow().includes('Smoke bekleyen'), 'Bekleyenler bağlantısı göreve gitti');
    (await wait(() => [...document.querySelectorAll('.task-row')].find(e => e.textContent.includes('Smoke durdurulan')), 'durdurulan görev satırı')).click();
    const stoppedNote = await wait(() => { const node = document.querySelector('.task-detail [data-testid=stopped-advice]'); return node?.offsetParent && node; }, 'durdurulan görev notu');
    if (!stoppedNote.textContent.includes('Görev durduruldu')) throw new Error('Durdurulan görev notu beklenen metni göstermedi: ' + stoppedNote.textContent);
    [...stoppedNote.querySelectorAll('button')].find(e => e.textContent === 'Başka ajana devret')?.click();
    await wait(() => document.activeElement?.matches?.('.handoff select'), 'durdurulan görevde devret odağı');
  })()`);
  // English UI: sidebar, toolbar, task header, banners, task detail and properties carry no Turkish UI text. The smoke profile is isolated,
  // so switching the language preference touches no user data; it is switched back afterwards.
  const setLocale = (locale: "tr" | "en") => window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('Dil smoke zaman aşımı: ' + label);
    };
    document.activeElement?.blur?.();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    (await wait(() => [...document.querySelectorAll('dialog.palette-dialog[open] .palette-item')]
      .find(e => /Tema, yazı boyutu|Theme, font size/.test(e.textContent)), 'tercihler komutu')).click();
    const select = await wait(() => [...document.querySelectorAll('dialog.prefs-dialog[open] select')]
      .find(e => [...e.options].some(o => o.value === 'en')), 'dil seçici');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, '${locale}');
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => document.documentElement.lang === '${locale}', 'dil uygulandı');
    document.querySelector('dialog.prefs-dialog[open] .dialog-close-wrap .icon-button').click();
    await wait(() => !document.querySelector('dialog.prefs-dialog[open]'), 'tercihler kapandı');
  })()`);
  await setLocale("en");
  const leftovers = await window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('İngilizce smoke zaman aşımı: ' + label);
    };
    (await wait(() => [...document.querySelectorAll('.task-row')].find(e => e.textContent.includes('Smoke bekleyen')), 'görev satırı')).click();
    await wait(() => document.querySelector('.task-detail [data-testid=waiting-on]')?.textContent.includes('Waiting to start'), 'İngilizce bekleme notu');
    // Agent error output and instructions are not UI text; task titles are user text without Turkish letters here.
    // A notice raised before the switch keeps the language it was written in: dismiss it first.
    document.querySelector('.banners .banner.ok .icon-button')?.click();
    await wait(() => !document.querySelector('.banners .banner.ok'), 'bildirim kapandı');
    const parts = [...document.querySelectorAll('.sidebar, .toolbar, .task-view-head, .banners, .task-detail, .task-props')].map(node => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('.task-error, .block-body').forEach(child => child.remove());
      return copy.textContent + ' ' + [...copy.querySelectorAll('[aria-label],[title]')].map(e => (e.getAttribute('aria-label') ?? '') + ' ' + (e.getAttribute('title') ?? '')).join(' ');
    }).join(' ');
    await new Promise(resolve => { const timer = setTimeout(resolve, 500); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
    return (parts.match(/\\S*[ğüşıöçĞÜŞİÖÇ]\\S*/g) ?? []).join(', ');
  })()`) as string;
  await new Promise((done) => setTimeout(done, 250));
  await saveShot(window, resolve("dist", "desktop-task-en.png"));
  // Dialogs in English: open each, look for Turkish UI text (user content excluded), close it.
  const dialogLeftovers = await window.webContents.executeJavaScript(`(async () => {
    const wait = async (find, label) => {
      for (let i = 0; i < 200; i++) { const value = find(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
      throw new Error('İngilizce dialog smoke zaman aşımı: ' + label);
    };
    const turkish = (node) => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('textarea, .dependency-options small').forEach(child => child.remove());
      const text = copy.textContent + ' ' + [...copy.querySelectorAll('[aria-label],[title],[placeholder]')]
        .map(e => ['aria-label', 'title', 'placeholder'].map(name => e.getAttribute(name) ?? '').join(' ')).join(' ');
      return text.match(/\\S*[ğüşıöçĞÜŞİÖÇ]\\S*/g) ?? [];
    };
    const found = [];
    const dialogs = [
      { name: 'task form', open: () => document.querySelector('[data-testid=create-task]').click(), selector: 'dialog[aria-labelledby=new-task-title][open]' },
      { name: 'review', open: async () => {
        [...document.querySelectorAll('.task-row')].find(e => e.textContent.includes('Smoke kota')).click();
        (await wait(() => [...document.querySelectorAll('.detail-actions button')].find(e => e.textContent === 'Review changes'), 'Review changes')).click();
      }, selector: 'dialog[aria-labelledby=review-title][open]' },
      { name: 'agent center', open: () => document.querySelector('[data-testid=agent-center]').click(), selector: 'dialog[aria-labelledby=agent-center-title][open]' },
      { name: 'plan', open: () => document.querySelector('[data-testid=plan-tasks]').click(), selector: 'dialog[aria-labelledby=plan-title][open]' },
      { name: 'presets', open: () => document.querySelector('[data-testid=workflow-presets]').click(), selector: 'dialog[aria-labelledby=preset-title][open]' },
      { name: 'storage', open: () => document.querySelector('.sidebar-foot .icon-button').click(), selector: 'dialog[aria-labelledby=storage-title][open]' },
      { name: 'integration', open: () => [...document.querySelectorAll('.nav-item')].find(e => e.textContent.includes('Integration')).click(), selector: 'dialog[aria-labelledby=ops-integration-title][open]' },
      { name: 'search', open: () => document.querySelector('[data-testid=worktree-search]').click(), selector: 'dialog[aria-labelledby=search-title][open]' },
      { name: 'shortcuts', open: () => { document.activeElement?.blur?.(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); }, selector: 'dialog[aria-labelledby=shortcut-title][open]' },
    ];
    for (const item of dialogs) {
      await item.open();
      const dialog = await wait(() => document.querySelector(item.selector), item.name);
      await new Promise(r => setTimeout(r, 400));
      found.push(...turkish(dialog).map(word => item.name + ': ' + word));
      dialog.querySelector('.icon-button').click();
      await wait(() => !document.querySelector(item.selector), item.name + ' kapandı');
    }
    // Code view: file tree, editor toolbar and terminal panel.
    document.querySelector('[data-testid=view-code]').click();
    const workspace = await wait(() => document.querySelector('.file-workspace'), 'kod görünümü');
    await wait(() => !workspace.textContent.includes('Opening…'), 'dosya ağacı');
    for (const node of [workspace, document.querySelector('.terminal-panel')].filter(Boolean)) found.push(...turkish(node).map(word => 'code view: ' + word));
    document.querySelector('[data-testid=view-overview]').click();
    return found.join(', ');
  })()`) as string;
  await setLocale("tr");
  if (leftovers) throw new Error(`İngilizce arayüzde Türkçe metin kaldı: ${leftovers}`);
  if (dialogLeftovers) throw new Error(`İngilizce dialoglarda Türkçe metin kaldı: ${dialogLeftovers}`);
  console.log("Ne yapmalı smoke başarılı: kota hatası sınıflandı, devret aksiyonu odağı taşıdı, Engelleyen/bekleyen notları ve özellik bağlantıları göreve gidiyor, durdurulan görev notu devrete odaklıyor, haritada kök işaretli, paletten yeniden sıraya alındı, İngilizce kenar çubuğu, başlık ve görev ayrıntısında Türkçe kalmadı");
}
