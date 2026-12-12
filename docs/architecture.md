# Mimari kararı — Hibrit Multi-Agent IDE

## Hedef

Bir proje için birden fazla bağımsız ajanı (Codex, OpenCode, Claude, Antigravity veya doğrudan API modeli) çalıştırmak. Kullanıcı, ajan rolünü ve bağlantı yöntemini seçebilir: CLI / SDK / API. Ajanlar görevler, ortak proje hafızası ve mesaj kuyruğu üzerinden birlikte çalışır. Yönetici rolü değiştirilebilir; **orkestratör kendisi deterministik bir servistir**.

## Bileşenler

```text
Electron Desktop (React + Monaco + xterm.js)
                |
           IPC / local API
                v
      Orchestrator (Node/TypeScript)
       |            |           |
       |            |           +-- Event log / görev kartları
       |            +-------------- Shared Context / mesaj kutusu
       +--------------------------- Worktree + onay + merge kuyruğu
                |
       AdapterRegistry (capability discovery)
        |           |             |             |
    Codex SDK  OpenCode SDK  Claude Agent SDK  Python sidecar
        |           |             |             |
       CLI      CLI/server   API anahtarı     Antigravity SDK
                              (izinlere göre)   (API anahtarı)

       Direct model API provider'ları da ayrı adapter olabilir.
```

**MVP uygulama sırası:** çekirdek, SQLite, worktree, Codex/OpenCode CLI adaptörleri, insan onaylı entegrasyon dalı, canlı CLI olay aboneliği ve iptal eklendi. Electron/React kabuğu, dar preload/IPC, Monaco dosya editörü, PTY terminalleri, Task Board, kalıcı ajan ayarları, test raporları ve diff/merge çözüm akışı çalışır. Codex App Server ve OpenCode Server izin köprüleri ile modelsiz bağlantı kontrolleri var. Claude API anahtarlı ve Antigravity headless adaptörleri de eklendi. Görev bazlı kalıcı inbox ve Codex App Server canlı mesaj teslimi eklendi; diğer native canlı bağlantılar, doğrudan API sağlayıcıları ve ileri editör işleri devam ediyor. [Teslim semantiği](messages.md). Adaptör sınırları sağlayıcı sürümlerinden bağımsız tutulur.

## CLI / harness katmanı

`agentmesh` CLI (`src/cli.ts` → `src/harness/`), masaüstü uygulamasının kullandığı `DesktopService`'i başsız çalıştırır:
aynı proje verisi, journal, worktree'ler ve inceleme kuralları. CLI'de açılan klasör uygulamada görünür, tersi de.

```text
bin/agentmesh.mjs ── tsx ──> src/cli.ts
                              ├── eski config modu (--config ...)
                              └── src/harness/cli.ts  runCli(argv, io)
                                    ├── messages.ts    tr/en sözlük (--lang, AGENTMESH_LANG, sistem dili)
                                    ├── format.ts      renk, tablo, durum rozeti, süre
                                    ├── completion.ts  powershell/bash/zsh betikleri (tek spec)
                                    ├── usage.ts       görev/ajan kullanım özeti + bütçe yüzdesi
                                    ├── launcher.ts    `agentmesh ui` için uygulama yolu
                                    └── DesktopService (src/desktop/service.ts)
                                          └── Orchestrator + SqliteJournal + WorktreeManager + adaptörler
```

- `runCli` saf bir giriş noktasıdır: argümanlar ve `out`/`err` dışarıdan verilir, çıkış kodu döner; testler süreç açmadan çağırır.
- Her komut `--json` ile makine okunur çıktı verir; `run` ve `demo` satır başına bir JSON olayı yayar.
  Komutu durduran hata stdout'a değil, stderr'e tek satır `{"error": "…", "code": 1|2}` olarak yazılır
  (`code` = çıkış kodu: 2 kullanım, 1 başarısızlık); böylece stdout her zaman ayrıştırılabilir kalır.
- Journal özel kilit alır: masaüstü aynı projeyi açıkken CLI yazamaz (ve tersi).
- Sağlayıcı hataları `src/core/provider-errors.ts` ile sınıflanır; masaüstü görev ayrıntısı ve `task show` aynı ipucunu gösterir.
- Ayrıntılı komut listesi: [cli.md](cli.md).

### Paylaşılan eylemler

Bir eylemin kuralları (doğrulama, çalışma sırasında engelleme, journal olayları) tek yerde, `DesktopService`'te durur;
masaüstü IPC işleyicisi ve CLI komutu yalnızca onu çağırır. Yeni bir eylem eklerken mantığı önce servise koyun.

| Eylem | `DesktopService` | Masaüstü | CLI |
|---|---|---|---|
| Başarısız/engellenmişleri yeniden sırala | `retryFailed()` | palet, "Hata" filtresi düğmesi (`mesh:retry-failed`) | `task retry --failed` |
| Tek görevi yeniden sırala / devret | `retry()`, `reassignTask()` | görev ayrıntısı | `task retry`, `task assign` |
| Görev ekle / düzenle / sil | `createTask()`, `updateTask()`, `deleteTask()` | görev formu | `task add\|edit\|rm` |
| Planı dışa / içe aktar | `exportPlan()`, `importPlan()` (`plan-file.ts`) | palet, kaydet/aç dialogları | `export`, `import` |
| Hedefi planlat | `planTasks()` | "Hedefi planlat" | `plan` |
| Proje ayarları | `updateSettings()` (orkestratör aralık denetimi) | Proje ayarları | `settings set\|unset` (`settings.ts` ayrıştırır) |
| İnceleme / onay | `review()`, `approve()` | inceleme ekranı | `review`, `approve` |

Eylem olmayan, yalnızca durumdan türetilen bilgiler saf çekirdek yardımcılarındadır; iki arayüz aynı fonksiyonu çağırır,
böylece CLI ve masaüstü aynı şeyi söyler:

| Yardımcı | Ne hesaplar | Masaüstü | CLI |
|---|---|---|---|
| `src/core/provider-errors.ts` `classifyProviderError()` | hata türü (CLI yok, giriş, kota, zaman aşımı, ağ) + komut | "Ne yapmalı" notu | `task show` (`errorKind`, `errorHint`) |
| `src/core/budget.ts` `budgetUsage()` | maliyet/token oranı, `ok` / `near` (%80) / `over` (%100) | kenar çubuğu kullanım ölçeri | `usage`, `status` bütçe satırı (`level`) |
| `src/core/task-deps.ts` `blockingRoots()` | engelli görevin kökü (engelli zincir boyunca başarısız/iptal görev) | "Engelleyen" notu | `task show` (`blockedBy`), `tasks` `⊘`, `status` ipucu |
| `src/core/task-deps.ts` `waitingOn()` | tamamlanmamış (ya da silinmiş) bağımlılıklar | "Başlamak için bekliyor" notu, sonraki adım cümlesi | `task show` bekleme satırı |

Tablo görünümü (`src/harness/usage.ts`) ve metinler arayüzde kalır; yeni türetilmiş bilgi eklerken önce çekirdeğe koyun.

### Arayüz dili (tr / en)

İki arayüzün dil katmanı ayrıdır ama aynı kurallara uyar:

- **Masaüstü:** her görünür metin, `title` ve `aria-label` `desktop/i18n.ts` sözlüğündedir (`TR` ve onun anahtarlarıyla
  tiplenmiş `EN`). Bileşen `locale` prop'u alır ve `t(locale, "alan.anahtar")` çağırır; anahtarlar alana göre önekli
  (`side.*`, `props.*`, `cmd.*`, `banner.*`, `task.<durum>` …). Değişken parça `{n}`, `{title}` gibi yer tutucuyla yazılır
  ve `.replace()` ile doldurulur; tarih/saat `locale === "en" ? "en-US" : "tr-TR"`.
- **Olay satırları:** journal metin değil olay saklar. Ana süreç (`src/desktop/event-text.ts`) alan olayları için Türkçe
  `text` yanında İngilizce `textEn` üretir; renderer `activityText(event, locale)` ile seçer. Ajan çıktı satırları
  sağlayıcıdan geldiği için tek dildedir.
- **CLI:** `src/harness/messages.ts` (`--lang`, `AGENTMESH_LANG`, sistem dili); ayrıntı [cli.md](cli.md).
- **Koruma:** `tests/desktop-i18n-dict.test.ts` ve `tests/preferences-i18n.test.ts` (anahtarlar eşit, boş yok, EN'de Türkçe
  harf yok, yer tutucular eşleşir), `tests/event-text-i18n.test.ts` (her olay etiketinin İngilizce eşi), `tests/messages-dict.test.ts`
  (CLI). `npm run desktop:smoke` dili tercihlerden İngilizceye çevirip kenar çubuğu, araç çubuğu, görev başlığı, şeritler,
  ayrıntı ve özelliklerde Türkçe harf arar (`dist/desktop-task-en.png`).

Yeni metin eklerken: anahtarı iki sözlüğe birlikte ekleyin; testler eksik ya da Türkçe kalmış İngilizceyi yakalar.

## Yönetici modu

Saf karar mantığı `src/core/manager.ts`'te (`managerPrompt`, `parseVerdict`, `failedTestFeedback`, `nextStep`); döngü
`DesktopService.managerPass()`'te, çünkü worktree, adaptör ve çalıştırma döngüsüne ihtiyaç duyar.

- Her `start()` bitişinde ayar varsa `managerPass` çalışır: incelemedeki her görev için önce AgentMesh testleri ve kapsam
  ihlali (yöneticiye sormadan geri gönder), sonra yönetici ajan salt okunur, konuşma kipinde (`conversationAdapter`) çağrılır.
- Yanıtın son JSON satırı karar: `approve` → `approveTask` (entegrasyon dalı), `changes` → `requestChanges` (aynı çalışan,
  aynı worktree). Okunamayan yanıt asla onay sayılmaz; görev kullanıcıya kalır.
- Tur = görevin `feedback.round`'u. Sınırda bir kez `managerEscalateAgentId`'ye devir (`reassignTask`), onun da kendi
  turları var; sonra görev "stuck" olur ve incelemede bekler. Kota/giriş/CLI hatasıyla düşen görev de yedeğe geçer.
- Bir şey değiştiyse ve çalışabilir görev varsa `start()` yeniden çağrılır; onun bitişi bir sonraki geçişi tetikler.
  `agentmesh run` `managerBusy` bitene kadar bekler.
- Orkestratörde yönetici varken izinler Full Mode gibi otomatik verilir, ama Full Mode'un kalite bakmadan onaylaması
  devre dışıdır. Projeye uygulama yalnız Full Mode da açıksa otomatiktir.
- Her karar `task.manager.reviewed` olayıyla görevin `managerHistory`'sine yazılır; yönetici çağrılarının süre/token/maliyeti
  `task.usage.recorded` (`role: "manager"`) ile görev toplamına ve bütçeye girer, çalıştırma sayılmaz.
- Final kontrol (`managerFinal`): tüm görevler kabul edilince entegrasyon diff'i (`WorktreeManager.integrationDiff`) ve hedef
  yöneticiye verilir; `parseFinal` → rapor ya da en çok 3 ek görev, en çok 2 final turu.
- `planGoal` (CLI `goal`): yönetici ayarlarını yazar, yöneticiye planlatır, görevleri ya hep ya hiç ekler.
- Testler sağlayıcı çağırmaz: `DesktopService` `adapters` seçeneği betikli çalışanlar, `conversation` (planlama + inceleme) ya da `managerJudge` sahte yönetici alır.

## Neden Electron?

Windows'ta Codex/OpenCode CLI süreçlerini çalıştırmak, PTY sunmak, Node SDK'larını kullanmak ve Monaco editörü sunmak doğal bir eşleşme. Electron main process arka plan servisinden ayrılır; renderer'a doğrudan shell veya API anahtarı erişimi verilmez. Tauri gelecekte alternatif olarak değerlendirilebilir.

## Gerçek "ortak context" nasıl olur?

Her sağlayıcının özel konuşma geçmişini birleştirmeye çalışmayacağız. Bunun yerine üç ayrı kayıt türü var:

1. **Kanıtlanabilir gerçekler:** API sözleşmesi, dosya yolu, test sonucu, alınan karar (anahtar + değer + kaynak görev + zaman).
2. **Mesajlar:** gönderen, hedef ajan, görev, mesaj türü ve ilişki kimliği.
3. **Ajan oturumları:** sağlayıcıya özel session/thread ID'leri. Ajanın native konuşma geçmişi kendi sağlayıcısında kalır.

Her ajan çağrısından önce Orchestrator bir **context paketi** oluşturur: proje yönergeleri, ilgili gerçekler, önceki görev sonuçları, kendisine gelen mesajlar, dosya durum özeti. Paket boyutu sınırlanmalı ve yalnızca ilgili anahtarlar aktarılmalıdır. Güncelleme çakışmalarında tek bir “son yazan kazanır” davranışı yeterli olmaz; mimari/API kararlarına sürüm ve inceleme kuralı eklenir.

## İş yürütme ve Git izolasyonu

- Her görev bir proje ve belirli bir ajanla ilişkilidir; `dependsOn` başka görevlerin bitmesini şart koşar.
- Bağımsız görevler aynı anda çalışır. Aynı dosyalara yazacak görevler **ayrı Git worktree** içinde tutulur; paralellik sadece izin verilen dosya/branch sınırları içinde açılır.
- Dosya değiştiren görevler `pending_review` olur. SHA-256 digest ile onaylanan değişiklik görev branch'inde commit edilir ve **AgentMesh entegrasyon worktree'sine** merge edilir. Bağımlı görevler yeni kodu buradan alır. Ana dal değiştirilmez; çakışma otomatik çözülmez.
- İnceleme task `baseCommit` değerinden yapılır; ajanın commit ettiği dosyalar da denetlenir. Digest stage/commit durumundan bağımsız içerik kimliğidir. Çakışmada entegrasyon merge'i geri alınır; kullanıcı görev worktree'sinde çözüm hazırlar ve yeni digest'i onaylar. Ayrıntılar: [merge-review.md](merge-review.md).
- Değişiklikler özet, diff, test ve review aşamasından geçmeden ana dalda birleştirilmez.
- Ajanın komut çalıştırma / ağ / dosya erişim izinleri adapter kapasitelerine göre tanımlanır. Riskli dış etkiler için kullanıcı onayı gerekir.
- Çöken veya kesilen görev doğrudan tekrar yürütülmez. `needs_review` durumuna alınır; kullanıcı veya yönetici ajan çalışma ağacını inceleyip yeniden dener.
- Başarısız görev bağımlıları `blocked` durumuna alınır.

## Veri modeli — hedef

MVP çekirdeğinde **SQLite WAL** tek-yazıcı olay günlüğü ve JSONL'den ilk veri aktarımı var. Şu an olay replay'iyle state kuruluyor; aşağıdaki ilişkisel tablolar ileri sürüm hedefidir:

| Tablo | İşlev |
| --- | --- |
| `projects` | Workspace kökü, repo, proje ayarları |
| `agents` | Ajan örneği, sağlayıcı, bağlantı yöntemi, yetenekler |
| `sessions` | Proje/ajan/sağlayıcı oturum eşleşmesi |
| `tasks` | ID, rol, bağımlılıklar, durum, iş ağacı, izinler |
| `task_events` | Zaman damgalı izlenebilir olaylar |
| `messages` | Ajanlar arası posta kutusu, teslim/okundu işaretleri |
| `facts` | Context girdileri, kaynak, sürüm, kapsam |
| `artifacts` | Diff, test raporu, plan dosyası, çıktı |
| `approvals` | Komut/diff/merge izin istekleri ve kararlar |

API anahtarları SQLite içine düz metin koyulmaz; masaüstü işletim sistemi credential store'unda tutulur. Prompt / log içindeki sırlar ayrıca filtrelenir.

## Hibrit sağlayıcı kararı

| Sağlayıcı | Gerçek entegrasyon yolu | Kritik not |
| --- | --- | --- |
| Codex | `exec --json` veya `app-server` stdio JSON-RPC (uygulandı); SDK ileride alternatif | App Server thread/turn ve tek isteklik komut/dosya onayı sağlar. Native oturum ID ayrı saklanır; kimlik doğrulama sağlayıcı ayarlarına bağlıdır. |
| OpenCode | `run --format json` veya sahipli `serve --pure` HTTP/SSE (uygulandı); SDK/ACP alternatif hedef | Server 1.19.x v1 şeması, rastgele Basic auth/port, loopback ve dizin kontrolü. Son deny/ask oturum bloğu ve once/reject köprüsü; gerçek model smoke ayrıca açık. |
| Claude | Resmî headless CLI harness uygulandı; SDK callback'leri ileride | Ürün bağlantısı `--bare` ve `ANTHROPIC_API_KEY` kullanır; abonelik OAuth girişi sunulmaz. Init/session ve terminal success doğrulanır. |
| Antigravity | Resmî `agy` CLI stream-json uygulandı; Python SDK alternatif | Erken conversation ID, açık resume ve SUCCESS sonucu. Native izin ayarları ve sandbox talebi; interaktif izin köprüsü yok. Gerçek kısa mesaj başarılı. |
| Diğerleri | Resmî API SDK'sı veya ACP adaptörü | Model konuşması tek başına dosya/terminal kullanan kod ajanı değildir; gereken tool-loop'u adaptör sağlamalıdır. |

**ACP** editör–ajan iletişiminde standartlaştırılabilen işlemler için kullanılır. **MCP** ajanlara ortak araçlar (context sorgulama, mesaj gönderme, görev durumu, dosya sorgulama) sunmak için kullanılabilir. **Bizim dahili event protokolümüz** ise görevler ve ajanlar arası orkestrasyon içindir. Üçü birbirinin yerine geçmez.

## Proje ilerledikçe klasörleme

```text
apps/
  desktop/             # Electron main/preload + React renderer
  daemon/              # Yerel HTTP/IPC servis
packages/
  core/                # Orchestrator, scheduler, journal
  protocol/            # Validasyonlu dahili sözleşmeler
  adapters/            # Codex, OpenCode, Claude, Antigravity, API
  workspaces/          # Git worktree + diff + merge
  storage/             # SQLite ve migration'lar
  shared-context/      # Paketleme, seçme, kaynak, arama
```

Bu bir **hedef yapı**dır; şu an `src/core`, `src/adapters`, `src/desktop` ve `desktop` (renderer) altında geliştirme sürer. `scripts/build-desktop.mjs` main/preload için esbuild, renderer için Vite kullanır. Üretim renderer'ı özel yerel protokol üzerinden yüklenir; Node erişimi yoktur. Main süreç IPC kaynağı ve argümanlarını doğrular. Görev/paralellik ayarları journal'dan replay edilir; UI olay paneli son 200 olayı tutar. Terminal sekmeleri doğrulanmış görev worktree'sinde ayrı sahipli PTY yardımcı süreçlerine bağlanır; geçici çıktı ve kapanış politikası [terminals.md](terminals.md) içinde.

## Referanslar (18 Ekim 2026 itibarıyla)

- Codex SDK: https://github.com/openai/codex/blob/main/sdk/typescript/README.md
- OpenCode SDK: https://docs.opencode.ai/docs/sdk/
- OpenCode server: https://docs.opencode.ai/docs/server/
- Claude Agent SDK: https://code.claude.com/docs/en/agent-sdk/overview
- Antigravity Python SDK: https://www.antigravity.google/docs/sdk/overview
- ACP TypeScript: https://agentclientprotocol.com/libraries/typescript
