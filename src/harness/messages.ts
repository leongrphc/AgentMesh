/**
 * Every user-facing string of the agentmesh CLI, in Turkish and English.
 *
 * Language: `--lang tr|en`, then AGENTMESH_LANG, then LC_ALL / LC_MESSAGES / LANG, then the
 * system locale. Anything that does not start with "tr" is English. Messages coming from the
 * core (service errors, agent reports) are passed through as they are.
 */
import type { TaskStatus } from "../core/contracts.js";
import { providerName, type ProviderErrorHint } from "../core/provider-errors.js";

export const LANGS = ["tr", "en"] as const;
export type Lang = (typeof LANGS)[number];

type Paint = (text: string | number) => string;
export interface HelpColors { bold: Paint; dim: Paint }

const tr = {
  locale: "tr-TR",
  status: {
    pending: "Sırada", running: "Çalışıyor", completed: "Tamamlandı", failed: "Başarısız", blocked: "Engellendi",
    pending_review: "İnceleme bekliyor", cancelled: "İptal edildi", needs_review: "Kontrol gerekli",
  } as Record<TaskStatus, string>,
  groups: { attention: "Dikkat gerekiyor", review: "İnceleme bekliyor", running: "Çalışıyor", pending: "Sırada", completed: "Tamamlandı", cancelled: "Durduruldu" },
  ms: (n: number) => `${n} ms`, sec: (n: number) => `${n} sn`, minSec: (m: number, s: number) => `${m} dk ${s} sn`,

  needsValue: (name: string) => `${name} bir değer bekliyor`,
  badLang: "--lang tr veya en olmalı",
  badStatus: (value: string, allowed: string) => `Bilinmeyen durum: ${value}. Geçerli: ${allowed}`,
  missingDep: "silinmiş",
  waitingOn: (ids: string) => `Başlamak için bekliyor: ${ids}`,
  blockedBy: (deps: string) => `Engelleyen: ${deps}. Önce onu düzeltin; sonra ikisini de yeniden sıraya alın.`,
  error: "Hata:",
  unknownCommand: (name: string) => `Bilinmeyen komut: ${name}. Komutlar için: agentmesh help`,
  folderNotFound: (dir: string) => `Klasör bulunamadı: ${dir}`,
  projectLocked: (pid: number, owner?: "desktop" | "cli"): string => owner === "desktop"
    ? `Bu proje masaüstü uygulamasında açık (PID ${pid}). Önce uygulamayı kapatın ya da işi orada sürdürün.`
    : owner === "cli" ? `Bu proje başka bir agentmesh komutunda açık (PID ${pid}). O bitince yeniden deneyin.`
      : `Bu proje başka bir AgentMesh işleminde açık (PID ${pid}). Önce onu kapatın.`,
  notRepo: (dir: string) => `${dir} commit'li bir Git deposu değil. Önce: agentmesh init`,

  hintReview: (id: string) => `İncele: agentmesh review ${id} --diff   ·   onayla: agentmesh approve ${id}`,
  hintFailed: (id: string) => `Hatayı gör: agentmesh task show ${id}   ·   yeniden dene: agentmesh task retry ${id}`,
  hintFailedMany: (n: number) => `${n} görev başarısız ya da engellendi. Hepsini yeniden dene: agentmesh task retry --failed   ·   ayrıntı: agentmesh tasks`,
  hintRoot: (ids: string) => `Kök neden: ${ids}.`,
  hintRootRetry: (ids: string, id: string) => `Kök neden: ${ids}. Önce onu düzeltin: agentmesh task show ${id}   ·   yeniden dene: agentmesh task retry ${id}`,
  hintRun: "Çalıştır: agentmesh run",
  hintApply: (n: number) => `Projeye uygula: agentmesh apply  (${n} onaylı commit bekliyor)`,
  hintAdd: 'Görev ekle: agentmesh task add "Başlık" -m "Talimat"   ·   ya da: agentmesh plan "hedef"',
  noTasks: "Görev yok.",

  projectReady: "Proje hazır:",
  folder: "Klasör", integration: "Entegrasyon", agents: "Ajanlar", data: "Veri", parallel: "Paralel",
  waitingCommits: (n: number) => `${n} commit uygulanmayı bekliyor`,
  upToDate: "güncel",
  uncommitted: "Depoda commit edilmemiş değişiklik var; ajanlar son commit'ten başlar.",

  idRequired: "Görev kimliği gerekli",
  taskNotFound: (id: string) => `Görev bulunamadı: ${id}`,
  titleRequired: 'Başlık gerekli: agentmesh task add "Başlık" -m "Talimat"',
  agentNotFound: (id: string, all: string) => `Ajan bulunamadı: ${id}. Ajanlar: ${all}`,
  taskAdded: "Görev eklendi:",
  id: "Kimlik", agent: "Ajan", deps: "Bağımlılık", scope: "Kapsam", branch: "Dal", usage: "Kullanım",
  handoff: (from: string) => `(${from} ajanından devralındı)`,
  usageLine: (runs: number, time: string) => `${runs} çalışma · ${time}`,
  instruction: "Talimat", feedback: "Geri bildirim", report: "Rapor", crossReview: "Çapraz inceleme",
  round: (n: number, addressed: boolean) => `tur ${n}${addressed ? " · ele alındı" : ""}`,
  whatToDo: "Ne yapmalı",
  stoppedHint: (status: "cancelled" | "needs_review", id: string) => `${status === "cancelled" ? "Görev durduruldu." : "Çalışma yarıda kesildi (uygulama kapandı ya da ajan süreci sonlandı)."} Yeniden sıraya al: agentmesh task retry ${id}   ·   başka ajana ver: agentmesh task assign ${id} <ajan>`,
  errorHint: (advice: ProviderErrorHint, _provider?: string): string => advice.hint,
  requeued: (id: string) => `${id} yeniden sıraya alındı.`,
  requeuedMany: (count: number) => `${count} görev yeniden sıraya alındı:`,
  noFailedTasks: "Başarısız ya da engellenmiş görev yok.",
  retryFailedNoId: "--failed görev kimliği almaz: agentmesh task retry --failed",
  agentRequired: "Ajan gerekli: agentmesh task assign <id> <ajan>",
  deleted: (id: string) => `${id} silindi.`,
  unknownTaskSub: (sub: string) => `Bilinmeyen görev komutu: ${sub} (add, list, show, edit, retry, assign, cancel, rm)`,
  cancelled: (id: string) => `${id} iptal edildi (yeniden başlatmak için: agentmesh task retry)`,
  messageOrFile: "-m ve --file birlikte kullanılamaz",
  fileNotFound: (path: string) => `Dosya bulunamadı: ${path}`,
  fileEmpty: (path: string) => `Dosya boş: ${path}`,
  selfDependency: "Görev kendisine bağımlı olamaz",
  nothingToEdit: "Değişiklik yok: --title, -m/--file, -a, --after, --paths veya --model verin",
  emptyScope: "Kapsam boş olamaz (--paths)",
  taskUpdated: (id: string) => `${id} güncellendi:`,

  goalRequired: 'Hedef gerekli: agentmesh plan "Giriş sayfasına şifre sıfırlama ekle"',
  planning: (agent: string) => `${agent} planlıyor… (salt okunur, en çok 4 dk)`,
  plan: "Plan",
  nTasks: (n: number) => `${n} görev`,
  tasksAdded: "Görevler eklendi.",
  addWithYes: "Eklemek için aynı komutu --yes ile çalıştırın.",

  parallelRange: "--parallel 1–8 arası olmalı",
  nothingToRun: "Çalıştırılacak görev yok.",
  starting: "başlıyor",
  parallelN: (n: number) => `paralel ${n}`,
  allAllowed: " · tüm izinler açık", filesOnly: " · yalnız dosya izinleri", willAsk: " · izinler sorulacak", denied: " · izinler reddedilir",
  permissionFailed: "İzin kararı uygulanamadı:",
  wants: (kind: "command" | "file"): string => kind === "command" ? "komut çalıştırmak istiyor:" : "dosya değiştirmek istiyor:",
  allow: "İzin verilsin mi?", yesNo: "[e]vet / [h]ayır",
  filesOnlyReason: "CLI: yalnız dosya düzenlemeye izin verildi",
  nonInteractiveReason: "CLI etkileşimsiz: --yes veya --allow-files verilmedi",
  stopping: "Durduruluyor…", forceExit: "(zorla çıkmak için tekrar Ctrl+C)",
  result: "Sonuç",
  noActivity: "Etkinlik yok.",
  managerHistory: "Yönetici geçmişi",
  managerRole: "yönetici",
  noReport: "Henüz yönetici raporu yok (yönetici modunda tüm görevler kabul edilince yazılır).",
  reportTitle: "Yönetici raporu",
  managerLabel: "Yönetici",
  reportHint: (at: string) => `Yönetici raporu (${at}): agentmesh report`,
  watchManager: (id: string, rounds: number, escalate?: string) => `Yönetici modu: @${id} · tur sınırı ${rounds}${escalate ? ` · yedek @${escalate}` : ""}`,
  managerResumes: "Çalıştırılacak yeni görev yok; yönetici bekleyen sonuçları inceliyor",
  managerDecision: { approve: "Kabul", changes: "Düzeltme istendi", escalate: "Yedek ajana devredildi", stuck: "Size bırakıldı" } as Record<"approve" | "changes" | "escalate" | "stuck", string>,
  goalNeedsManager: (agents: string) => `Yönetici ajan gerekli: --manager <ajan> (${agents}) ya da agentmesh settings set managerAgentId=<ajan>`,
  roundsRange: "--rounds 1 ile 10 arasında olmalı",
  goalManager: (id: string) => `yönetici: ${id}`,
  goalDryRun: "Deneme: hiçbir görev eklenmedi. Başlatmak için --dry-run olmadan çalıştırın.",
  watchNoProject: (root: string) => `Bu klasör için AgentMesh projesi yok: ${root}. Önce agentmesh init çalıştırın ya da masaüstünde açın.`,
  watchBadInterval: "--interval 0.5 ile 60 saniye arasında olmalı",
  watchUpdated: (time: string) => `güncellendi ${time}`,
  watchRunning: (n: number) => `${n} görev çalışıyor`,
  watchIdle: "boşta",
  watchRecent: "Son etkinlik",
  watchExit: "Çıkmak için Ctrl+C · salt okunur: hiçbir şey yazılmaz",
  watchRetry: (error: string) => `Okunamadı, yeniden denenecek: ${error}`,
  exportExists: (path: string) => `Dosya zaten var: ${path}. Üzerine yazmak için --force ekleyin.`,
  noUsage: "Henüz kullanım kaydı yok.",
  settingsUsage: "Kullanım: agentmesh settings [get [anahtar] | set anahtar=değer… | unset anahtar…]",
  unknownSetting: (key: string) => `Bilinmeyen ayar: ${key} (testCommand, autoContinue, fullMode, maxCostUsd, maxTokens, taskTimeoutSec, autoReviewAgentId, managerAgentId, managerMaxRounds, managerEscalateAgentId)`,
  badSetting: (detail: string) => `Geçersiz ayar: ${detail}`,
  settingsSaved: "Ayarlar kaydedildi.",
  permissionRules: (n: number) => `${n} izin kuralı (masaüstünde Proje ayarları'ndan düzenlenir)`,
  exported: (n: number, path: string) => `${n} görev dışa aktarıldı: ${path}`,
  importUsage: "Dosya gerekli: agentmesh import plan.json [--agent ajan] [--dry-run]",
  badPlan: (path: string, detail: string) => `Geçersiz plan dosyası ${path}: ${detail}`,
  imported: (n: number) => `${n} görev içe aktarıldı.`,
  wouldImport: (n: number) => `${n} görev içe aktarılacak (--dry-run, değişiklik yok).`,
  renamedId: (from: string, to: string) => `${from} zaten vardı → ${to}`,
  reassignedAgent: (from: string, to: string) => `${from} ajanı bu projede yok → ${to}`,
  byAgent: "Ajana göre", byTask: "Göreve göre", total: "Toplam", budget: "Bütçe",
  time: "Süre", runs: "Çalışma", tokensIn: "Giriş", tokensOut: "Çıkış", cost: "Maliyet", tokens: "Token",
  noBudget: "Bütçe sınırı yok; masaüstünde Proje ayarları'ndan maliyet ya da token sınırı koyabilirsiniz.",

  noPendingReview: "İnceleme bekleyen görev yok.",
  pendingReviews: "İnceleme bekleyenler",
  filesChanged: (n: number) => `${n} dosya değişti`,
  violations: (n: number) => ` · ${n} kapsam ihlali`,
  tests: "Testler", testsStale: "  (diff değişti, sonuçlar eski)", agentClaim: "  (ajanın beyanı)",
  conflict: "Çakışma", resolveInApp: "masaüstü uygulamasında çözün.",
  newFile: "+++ yeni dosya:", binary: "  (ikili dosya)",
  approveHint: (id: string) => `Onayla: agentmesh approve ${id}   ·   değişiklik iste: agentmesh changes ${id} "..."`,
  cannotApprove: "Şu an onaylanamaz.",
  approveIdRequired: "Görev kimliği gerekli: agentmesh approve <id> (ya da --all)",
  outOfScope: (paths: string) => `kapsam dışı değişiklik: ${paths}`,
  notApprovable: "onaylanabilir durumda değil",
  merged: "entegrasyon dalına birleştirildi.",
  applyHint: "Projeye uygula: agentmesh apply",
  changesUsage: 'Kullanım: agentmesh changes <id> "geri bildirim"',
  changesRequested: (id: string) => `${id} için değişiklik istendi.`,
  applied: (commits: number, branch: string, fastForward: boolean) => `${commits} commit ${branch} dalına ${fastForward ? "eklendi" : "birleştirildi"}`,
  cleaned: (n: number) => ` · ${n} worktree temizlendi`,
  committed: (n: number) => `${n} dosya commit edildi.`,
  nothingToCommit: "Commit edilecek değişiklik yok.",
  secretsSkipped: (files: string) => `Gizli görünen dosyalar dışarıda bırakıldı: ${files}`,

  checkingAgents: "Ajanlar sınanıyor…",
  defaultModel: "varsayılan model",
  checkHint: "Bağlantıyı sınamak için: agentmesh agents check",
  nodeAdvice: " (22+ önerilir)",
  gitMissing: "bulunamadı — https://git-scm.com",
  codexProfiles: "Codex profilleri", noProfiles: "~/.codex-profiles altında profil yok",
  dataFolder: "Veri klasörü", project: "Proje",
  cliSource: "CLI kaynağı", cliTsx: (path: string) => `TypeScript kaynağı (tsx): ${path}`, cliBundle: (path: string) => `paket: ${path}`,
  cliNone: "ne tsx ne dist/cli.mjs var; npm install && npm run build:cli",
  desktopApp: "Masaüstü uygulaması", appNeedsBuild: (path: string) => `${path} · ilk açılışta derlenecek (npm run desktop:build)`,
  notRepoShort: (dir: string) => `${dir} commit'li Git deposu değil (agentmesh init)`,
  agentCheck: (id: string) => `Ajan ${id}`,
  untested: "sınanmadı",

  demoInfo: (n: number, agents: string) => `· ${n} görev · ajanlar: ${agents} · model çağrısı yok`,
  approved: "onaylandı",
  demoTry: 'Kendi projende: agentmesh init && agentmesh task add "…" && agentmesh run',
  shellRequired: (shells: string) => `Kabuk gerekli: agentmesh completion ${shells}`,
  noApp: "Masaüstü uygulaması bulunamadı. Kurun ya da depoda npm install çalıştırın; özel yol için AGENTMESH_APP.",
  buildingApp: "Masaüstü paketi derleniyor…",
  appStarted: "Masaüstü uygulaması açılıyor",

  help: (c: HelpColors, version: string) => `${c.bold("agentmesh")} ${c.dim(`v${version}`)} — birden çok kodlama ajanını tek depoda, ayrı worktree'lerde çalıştırır.

${c.bold("Kullanım")}
  agentmesh <komut> [seçenekler]

${c.bold("Proje")}
  init [klasör]                 Klasörü AgentMesh projesi olarak aç (Git yoksa başlatır)
  status                        Proje, görevler, entegrasyon ve ajan özeti
  doctor                        Git, Node, ajan CLI'ları ve oturumları kontrol et

${c.bold("Görevler")}
  task add <başlık>             Görev ekle  [-m talimat | --file talimat.md] [-a ajan] [--after id,id] [--paths glob,glob] [--id id] [--model m]
  task edit <id>                Sıradaki görevi düzenle  [--title] [-m | --file] [-a] [--after] [--paths] [--model]
  task list | tasks             Görevleri duruma göre grupla  [--status failed,pending]
  task show <id>                Görev ayrıntısı, rapor ve hata
  task retry <id>|--failed      Başarısız/iptal görevi (ya da tüm başarısız/engellenmişleri) yeniden sıraya al
  task assign <id> <ajan>       Görevi başka ajana devret (aynı worktree'de sürer)
  task cancel <id>              Sıradaki ya da çalışan görevi iptal et
  task rm <id>                  Görevi sil
  plan <hedef>                  Ajanın hedefi görevlere bölmesini iste  [-a ajan] [--yes: görevleri ekle]
  export [-o plan.json]         Görev listesini JSON olarak dışa aktar (durum ve raporlar hariç)
  import <plan.json|->          Görev listesini içe aktar (- = stdin)  [-a ajan: hepsini ona ver] [--dry-run]

${c.bold("Çalıştırma")}
  run                           Hazır görevleri çalıştır, etkinliği canlı göster
                                  izinler: etkileşimli sorar; --yes hepsine izin; --allow-files yalnız dosya düzenleme
                                  [--parallel N] [--full: onaylı işi otomatik birleştir ve uygula]
  log                           Son etkinlik  [-n 40] [--task id]
  goal "<hedef>"                Otonom: yönetici planlar, çalışanlar yapar, yönetici inceleyip kabul eder
                                  --manager ajan [--workers a,b] [--escalate ajan] [--rounds 3] [--model m] [--dry-run]
  report                        Yöneticinin son raporu (salt okunur)
  watch                         Canlı durum panosu; salt okunur, masaüstü açıkken de çalışır  [--interval 2] [--once]
  usage                         Görev/ajan bazında süre, token, maliyet ve bütçe yüzdesi
  settings [set k=v | unset k]  Proje ayarları: test komutu, bütçe, zaman aşımı, Full Mode…

${c.bold("İnceleme ve birleştirme")}
  review <id>                   Değişen dosyalar, kapsam ihlalleri, testler  [--diff]
  approve <id>|--all            İncelenen diff'i entegrasyon dalına birleştir
  changes <id> <geri bildirim>  Ajandan değişiklik iste
  apply                         Entegrasyon dalını çalışma dalına uygula
  commit [-m mesaj]             Bekleyen yerel değişiklikleri commit et (gizli dosyalar hariç)

${c.bold("Ajanlar")}
  agents                        Ajanları listele
  agents check                  Ajan bağlantılarını ve oturumlarını sına

${c.bold("Diğer")}
  ui                            Masaüstü uygulamasını bu projeyle aç  [--dry-run]
  demo                          Model çağırmadan tam akışı geçici bir projede göster
  completion <kabuk>            Kabuk tamamlama betiği: powershell, bash, zsh

${c.bold("Genel seçenekler")}
  -C, --dir <klasör>            Proje klasörü (varsayılan: geçerli klasör)
  --json                        Makine okunur çıktı
  --data <klasör>               Veri klasörü (varsayılan: masaüstü uygulamasıyla aynı; AGENTMESH_DATA)
  --lang tr|en                  Çıktı dili (varsayılan: AGENTMESH_LANG ya da sistem dili)
  --no-color, -h/--help, -v/--version

Eski config modu hâlâ çalışır: agentmesh --config agentmesh.config.json [--execute | --review | ...]`,
};

export type Messages = typeof tr;

const en: Messages = {
  locale: "en-GB",
  status: {
    pending: "Queued", running: "Running", completed: "Completed", failed: "Failed", blocked: "Blocked",
    pending_review: "Awaiting review", cancelled: "Cancelled", needs_review: "Needs attention",
  },
  groups: { attention: "Needs attention", review: "Awaiting review", running: "Running", pending: "Queued", completed: "Completed", cancelled: "Stopped" },
  ms: (n) => `${n} ms`, sec: (n) => `${n}s`, minSec: (m, s) => `${m}m ${s}s`,

  needsValue: (name) => `${name} expects a value`,
  badLang: "--lang must be tr or en",
  badStatus: (value, allowed) => `Unknown status: ${value}. Valid: ${allowed}`,
  missingDep: "deleted",
  waitingOn: (ids) => `Waiting to start on: ${ids}`,
  blockedBy: (deps) => `Blocked by: ${deps}. Fix that first, then requeue both.`,
  error: "Error:",
  unknownCommand: (name) => `Unknown command: ${name}. For commands: agentmesh help`,
  folderNotFound: (dir) => `Folder not found: ${dir}`,
  projectLocked: (pid, owner) => owner === "desktop"
    ? `This project is open in the desktop app (PID ${pid}). Close the app first, or continue there.`
    : owner === "cli" ? `This project is open in another agentmesh command (PID ${pid}). Try again when it finishes.`
      : `This project is open in another AgentMesh process (PID ${pid}). Close it first.`,
  notRepo: (dir) => `${dir} is not a Git repository with a commit. First: agentmesh init`,

  hintReview: (id) => `Review: agentmesh review ${id} --diff   ·   approve: agentmesh approve ${id}`,
  hintFailed: (id) => `See the error: agentmesh task show ${id}   ·   retry: agentmesh task retry ${id}`,
  hintFailedMany: (n) => `${n} tasks failed or are blocked. Retry them all: agentmesh task retry --failed   ·   details: agentmesh tasks`,
  hintRoot: (ids) => `Root cause: ${ids}.`,
  hintRootRetry: (ids, id) => `Root cause: ${ids}. Fix it first: agentmesh task show ${id}   ·   retry: agentmesh task retry ${id}`,
  hintRun: "Run: agentmesh run",
  hintApply: (n) => `Apply to the project: agentmesh apply  (${n} approved commit(s) waiting)`,
  hintAdd: 'Add a task: agentmesh task add "Title" -m "Instruction"   ·   or: agentmesh plan "goal"',
  noTasks: "No tasks.",

  projectReady: "Project ready:",
  folder: "Folder", integration: "Integration", agents: "Agents", data: "Data", parallel: "Parallel",
  waitingCommits: (n) => `${n} commit(s) waiting to be applied`,
  upToDate: "up to date",
  uncommitted: "The repository has uncommitted changes; agents start from the last commit.",

  idRequired: "Task id required",
  taskNotFound: (id) => `Task not found: ${id}`,
  titleRequired: 'Title required: agentmesh task add "Title" -m "Instruction"',
  agentNotFound: (id, all) => `Agent not found: ${id}. Agents: ${all}`,
  taskAdded: "Task added:",
  id: "Id", agent: "Agent", deps: "Depends on", scope: "Scope", branch: "Branch", usage: "Usage",
  handoff: (from) => `(handed over from ${from})`,
  usageLine: (runs, time) => `${runs} run(s) · ${time}`,
  instruction: "Instruction", feedback: "Feedback", report: "Report", crossReview: "Cross-review",
  round: (n, addressed) => `round ${n}${addressed ? " · addressed" : ""}`,
  whatToDo: "What to do",
  stoppedHint: (status, id) => `${status === "cancelled" ? "The task was stopped." : "The run was interrupted (the app closed or the agent process ended)."} Requeue: agentmesh task retry ${id}   ·   hand to another agent: agentmesh task assign ${id} <agent>`,
  errorHint: (advice, provider) => {
    const name = providerName(provider) ?? "The agent";
    switch (advice.kind) {
      case "missing_cli": return `${name} CLI was not found. Install it or add it to PATH, then: agentmesh agents check`;
      case "auth": return `${name} is not logged in or the session expired. Log in from a terminal${advice.command ? `: ${advice.command.replace("(sonra /login)", "(then /login)")}` : ""}, then retry the task.`;
      case "quota": return `${name} hit its usage or rate limit. Retry once the limit resets, or hand the task to another agent: agentmesh task assign <id> <agent>`;
      case "model": return `${name} cannot use this model (not on the account, or a wrong name). Hand the task to another agent: agentmesh task assign <id> <agent>, or pick a model for new tasks with --model.`;
      case "timeout": return "The task ran past its time limit. Split it into smaller tasks or raise the timeout in the project settings, then retry.";
      case "network": return `${name} could not reach its provider. Check the internet, proxy or local bridge settings and retry.`;
    }
  },
  requeued: (id) => `${id} queued again.`,
  requeuedMany: (count) => `${count} task${count === 1 ? "" : "s"} queued again:`,
  noFailedTasks: "No failed or blocked tasks.",
  retryFailedNoId: "--failed takes no task id: agentmesh task retry --failed",
  agentRequired: "Agent required: agentmesh task assign <id> <agent>",
  deleted: (id) => `${id} deleted.`,
  unknownTaskSub: (sub) => `Unknown task command: ${sub} (add, list, show, edit, retry, assign, cancel, rm)`,
  cancelled: (id) => `${id} cancelled (to restart it: agentmesh task retry)`,
  messageOrFile: "-m and --file cannot be used together",
  fileNotFound: (path) => `File not found: ${path}`,
  fileEmpty: (path) => `File is empty: ${path}`,
  selfDependency: "A task cannot depend on itself",
  nothingToEdit: "Nothing to change: give --title, -m/--file, -a, --after, --paths or --model",
  emptyScope: "Scope cannot be empty (--paths)",
  taskUpdated: (id) => `${id} updated:`,

  goalRequired: 'Goal required: agentmesh plan "Add password reset to the login page"',
  planning: (agent) => `${agent} is planning… (read-only, up to 4 min)`,
  plan: "Plan",
  nTasks: (n) => `${n} task${n === 1 ? "" : "s"}`,
  tasksAdded: "Tasks added.",
  addWithYes: "Run the same command with --yes to add them.",

  parallelRange: "--parallel must be between 1 and 8",
  nothingToRun: "Nothing to run.",
  starting: "starting",
  parallelN: (n) => `parallel ${n}`,
  allAllowed: " · all permissions granted", filesOnly: " · file edits only", willAsk: " · permissions will be asked", denied: " · permissions denied",
  permissionFailed: "Could not apply the permission decision:",
  wants: (kind) => kind === "command" ? "wants to run a command:" : "wants to change a file:",
  allow: "Allow?", yesNo: "[y]es / [n]o",
  filesOnlyReason: "CLI: only file edits were allowed",
  nonInteractiveReason: "CLI non-interactive: neither --yes nor --allow-files was given",
  stopping: "Stopping…", forceExit: "(press Ctrl+C again to force quit)",
  result: "Result",
  noActivity: "No activity.",
  managerHistory: "Manager history",
  managerRole: "manager",
  noReport: "No manager report yet (it is written when all tasks are accepted in manager mode).",
  reportTitle: "Manager report",
  managerLabel: "Manager",
  reportHint: (at) => `Manager report (${at}): agentmesh report`,
  watchManager: (id, rounds, escalate) => `Manager mode: @${id} · round limit ${rounds}${escalate ? ` · escalation @${escalate}` : ""}`,
  managerResumes: "No new task to run; the manager reviews the waiting results",
  managerDecision: { approve: "Accepted", changes: "Changes requested", escalate: "Handed to escalation agent", stuck: "Left to you" },
  goalNeedsManager: (agents) => `A manager agent is required: --manager <agent> (${agents}) or agentmesh settings set managerAgentId=<agent>`,
  roundsRange: "--rounds must be between 1 and 10",
  goalManager: (id) => `manager: ${id}`,
  goalDryRun: "Dry run: no tasks were added. Run without --dry-run to start.",
  watchNoProject: (root) => `No AgentMesh project for this folder: ${root}. Run agentmesh init first or open it in the desktop app.`,
  watchBadInterval: "--interval must be between 0.5 and 60 seconds",
  watchUpdated: (time) => `updated ${time}`,
  watchRunning: (n) => `${n} task(s) running`,
  watchIdle: "idle",
  watchRecent: "Recent activity",
  watchExit: "Ctrl+C to exit · read-only: nothing is written",
  watchRetry: (error) => `Could not read, retrying: ${error}`,
  exportExists: (path) => `File already exists: ${path}. Add --force to overwrite it.`,
  noUsage: "No usage recorded yet.",
  settingsUsage: "Usage: agentmesh settings [get [key] | set key=value… | unset key…]",
  unknownSetting: (key) => `Unknown setting: ${key} (testCommand, autoContinue, fullMode, maxCostUsd, maxTokens, taskTimeoutSec, autoReviewAgentId, managerAgentId, managerMaxRounds, managerEscalateAgentId)`,
  badSetting: (detail) => `Invalid setting: ${detail}`,
  settingsSaved: "Settings saved.",
  permissionRules: (n) => `${n} permission rule(s) (edit them in the desktop app's project settings)`,
  exported: (n, path) => `${n} task(s) exported: ${path}`,
  importUsage: "File required: agentmesh import plan.json [--agent agent] [--dry-run]",
  badPlan: (path, detail) => `Invalid plan file ${path}: ${detail}`,
  imported: (n) => `${n} task(s) imported.`,
  wouldImport: (n) => `${n} task(s) would be imported (--dry-run, nothing changed).`,
  renamedId: (from, to) => `${from} already existed → ${to}`,
  reassignedAgent: (from, to) => `agent ${from} is not in this project → ${to}`,
  byAgent: "By agent", byTask: "By task", total: "Total", budget: "Budget",
  time: "Time", runs: "Runs", tokensIn: "In", tokensOut: "Out", cost: "Cost", tokens: "Tokens",
  noBudget: "No budget limit; set a cost or token limit in the desktop app's project settings.",

  noPendingReview: "No task awaiting review.",
  pendingReviews: "Awaiting review",
  filesChanged: (n) => `${n} file${n === 1 ? "" : "s"} changed`,
  violations: (n) => ` · ${n} scope violation${n === 1 ? "" : "s"}`,
  tests: "Tests", testsStale: "  (diff changed, results are stale)", agentClaim: "  (reported by the agent)",
  conflict: "Conflict", resolveInApp: "resolve it in the desktop app.",
  newFile: "+++ new file:", binary: "  (binary file)",
  approveHint: (id) => `Approve: agentmesh approve ${id}   ·   request changes: agentmesh changes ${id} "..."`,
  cannotApprove: "Cannot be approved right now.",
  approveIdRequired: "Task id required: agentmesh approve <id> (or --all)",
  outOfScope: (paths) => `changes outside the scope: ${paths}`,
  notApprovable: "not in an approvable state",
  merged: "merged into the integration branch.",
  applyHint: "Apply to the project: agentmesh apply",
  changesUsage: 'Usage: agentmesh changes <id> "feedback"',
  changesRequested: (id) => `Changes requested for ${id}.`,
  applied: (commits, branch, fastForward) => `${commits} commit(s) ${fastForward ? "added to" : "merged into"} ${branch}`,
  cleaned: (n) => ` · ${n} worktree(s) cleaned up`,
  committed: (n) => `${n} file(s) committed.`,
  nothingToCommit: "Nothing to commit.",
  secretsSkipped: (files) => `Files that look secret were left out: ${files}`,

  checkingAgents: "Checking agents…",
  defaultModel: "default model",
  checkHint: "To test the connection: agentmesh agents check",
  nodeAdvice: " (22+ recommended)",
  gitMissing: "not found — https://git-scm.com",
  codexProfiles: "Codex profiles", noProfiles: "no profiles under ~/.codex-profiles",
  dataFolder: "Data folder", project: "Project",
  cliSource: "CLI source", cliTsx: (path: string) => `TypeScript sources (tsx): ${path}`, cliBundle: (path: string) => `bundle: ${path}`,
  cliNone: "neither tsx nor dist/cli.mjs; npm install && npm run build:cli",
  desktopApp: "Desktop app", appNeedsBuild: (path: string) => `${path} · built on first launch (npm run desktop:build)`,
  notRepoShort: (dir) => `${dir} is not a Git repository with a commit (agentmesh init)`,
  agentCheck: (id) => `Agent ${id}`,
  untested: "not checked",

  demoInfo: (n, agents) => `· ${n} tasks · agents: ${agents} · no model calls`,
  approved: "approved",
  demoTry: 'In your own project: agentmesh init && agentmesh task add "…" && agentmesh run',
  shellRequired: (shells) => `Shell required: agentmesh completion ${shells}`,
  noApp: "Desktop app not found. Install it, or run npm install in the repository; set AGENTMESH_APP for a custom path.",
  buildingApp: "Building the desktop bundle…",
  appStarted: "Opening the desktop app",

  help: (c, version) => `${c.bold("agentmesh")} ${c.dim(`v${version}`)} — runs several coding agents in one repository, each in its own worktree.

${c.bold("Usage")}
  agentmesh <command> [options]

${c.bold("Project")}
  init [folder]                 Open the folder as an AgentMesh project (starts Git if needed)
  status                        Project, tasks, integration and agent summary
  doctor                        Check Git, Node, agent CLIs and sessions

${c.bold("Tasks")}
  task add <title>              Add a task  [-m instruction | --file instruction.md] [-a agent] [--after id,id] [--paths glob,glob] [--id id] [--model m]
  task edit <id>                Edit a queued task  [--title] [-m | --file] [-a] [--after] [--paths] [--model]
  task list | tasks             Tasks grouped by status  [--status failed,pending]
  task show <id>                Task details, report and error
  task retry <id>|--failed      Queue a failed/cancelled task (or every failed/blocked one) again
  task assign <id> <agent>      Hand the task to another agent (continues in the same worktree)
  task cancel <id>              Cancel a queued or running task
  task rm <id>                  Delete the task
  plan <goal>                   Ask an agent to split the goal into tasks  [-a agent] [--yes: add the tasks]
  export [-o plan.json]         Export the task list as JSON (no status or reports)
  import <plan.json|->          Import a task list (- = stdin)  [-a agent: give all to it] [--dry-run]

${c.bold("Running")}
  run                           Run ready tasks and stream their activity
                                  permissions: asked interactively; --yes allows all; --allow-files file edits only
                                  [--parallel N] [--full: merge and apply approved work automatically]
  log                           Recent activity  [-n 40] [--task id]
  goal "<goal>"                 Autonomous: the manager plans, workers build, the manager reviews and accepts
                                  --manager agent [--workers a,b] [--escalate agent] [--rounds 3] [--model m] [--dry-run]
  report                        The manager's last report (read-only)
  watch                         Live status board; read-only, works while the desktop app runs  [--interval 2] [--once]
  usage                         Time, tokens and cost per task and agent, and budget use
  settings [set k=v | unset k]  Project settings: test command, budget, timeout, Full Mode…

${c.bold("Review and merge")}
  review <id>                   Changed files, scope violations, tests  [--diff]
  approve <id>|--all            Merge the reviewed diff into the integration branch
  changes <id> <feedback>       Ask the agent for changes
  apply                         Apply the integration branch to the working branch
  commit [-m message]           Commit pending local changes (secret files excluded)

${c.bold("Agents")}
  agents                        List agents
  agents check                  Test agent connections and sessions

${c.bold("Other")}
  ui                            Open the desktop app on this project  [--dry-run]
  demo                          Show the whole flow in a temporary project without calling a model
  completion <shell>            Shell completion script: powershell, bash, zsh

${c.bold("Global options")}
  -C, --dir <folder>            Project folder (default: current folder)
  --json                        Machine-readable output
  --data <folder>               Data folder (default: same as the desktop app; AGENTMESH_DATA)
  --lang tr|en                  Output language (default: AGENTMESH_LANG or the system language)
  --no-color, -h/--help, -v/--version

Legacy config mode still works: agentmesh --config agentmesh.config.json [--execute | --review | ...]`,
};

const DICT: Record<Lang, Messages> = { tr, en };

/** The whole dictionary of one language (tests check it; code goes through `T`). */
export function dictionary(lang: Lang): Messages { return DICT[lang]; }

export function normalizeLang(value?: string): Lang | undefined {
  if (!value) return undefined;
  const lower = value.toLowerCase();
  if (lower.startsWith("tr")) return "tr";
  if (lower === "c" || lower.startsWith("c.") || lower === "posix") return undefined;
  return "en";
}

/** Language from the environment and system, without any --lang flag. */
export function detectLang(env: NodeJS.ProcessEnv = process.env): Lang {
  for (const value of [env.AGENTMESH_LANG, env.LC_ALL, env.LC_MESSAGES, env.LANG]) {
    const lang = normalizeLang(value);
    if (lang) return lang;
  }
  try { return normalizeLang(Intl.DateTimeFormat().resolvedOptions().locale) ?? "en"; } catch { return "en"; }
}

let current: Lang = detectLang();
export function setLang(lang: Lang) { current = lang; }
export function currentLang(): Lang { return current; }
export function getLang(): Lang { return current; }

/** The current language's messages; read at call time, so setLang applies everywhere. */
export const T: Messages = new Proxy({} as Messages, { get: (_, key) => DICT[current][key as keyof Messages] });
