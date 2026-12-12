<div align="center">

<img src="build/icon.png" alt="AgentMesh" width="96" />

# AgentMesh

**Bir proje. Birden fazla ajan. Kontrol sizde.**<br>
**One project. Multiple agents. You stay in control.**

Git worktree tabanlı, yerel çoklu ajan masaüstü IDE’si.<br>
A local desktop IDE for coordinating coding agents through Git worktrees.

[Türkçe](#türkçe) · [English](#english)

</div>

---

## Türkçe

### AgentMesh nedir?

AgentMesh; Codex, Claude Code, OpenCode, Antigravity ve GitHub Copilot gibi kodlama ajanlarını aynı projede yönetmenizi sağlayan bir masaüstü uygulamasıdır. Bir ajana uygulamayı geliştirmesini, diğerine testleri hazırlamasını, üçüncüsüne ise tamamlanan işleri incelemesini verebilirsiniz.

Her görev kendi **Git dalında ve worktree’sinde** yürür. Bağımsız görevler paralel çalışır; birbirine bağlı görevler onaylanan sonuçları bekler. Normal modda değişiklikleri diff üzerinden inceler, onaylar ve projenize ne zaman uygulanacağına siz karar verirsiniz.

> **Durum: aktif geliştirme / çalışan prototip (v0.2.0).** Windows odaklıdır. Sağlayıcı desteği, izinler ve model erişimi kullanılan adaptöre ve yerel kuruluma göre değişir.

**Yeni: yönetici modu.** Hedefi verin, gerisini ajanlar yapsın: `agentmesh goal "hedef" --manager claude --workers codex --escalate claude`. Yönetici planlar, çalışanlar yapar, yönetici her sonucu inceleyip beğenmediğini geri gönderir, beğendiğini kabul eder, en sonda bütün işe bakıp rapor yazar. Siz isterseniz en sonda `agentmesh report` ile bakıp projeye uygularsınız. Ayrıntı: [Yönetici modu](#yönetici-modu), [docs/manager-mode.md](docs/manager-mode.md).

### Öne çıkan özellikler

- **Çoklu ajan çalışma akışı:** Farklı sağlayıcıları tek projede kullanın; görev başına ajan ve model seçin.
- **Paralel ve bağımlı görevler:** 1–8 paralel ajanla çalışın; örneğin incelemeyi uygulama ve test görevlerine bağlayın.
- **Git ile izolasyon:** Görevler ayrı çalışma alanlarında yürür. Onaylı değişiklikler önce entegrasyon dalında birikir.
- **İnceleme ve birleştirme:** Diff, SHA-256 içerik özeti, test sonuçları ve birleştirme akışı üzerinden değişiklikleri denetleyin.
- **Ortak proje bağlamı:** Görev sonuçları, kararlar ve ajanlar arası mesajlar sonraki görevlere aktarılır.
- **Görev devri:** Durdurulmuş veya başarısız görevi başka ajana verin; yeni ajan aynı worktree’de kalan değişikliklerden devam etsin.
- **Neden bekliyor, ne engelliyor:** Engellenmiş görev, zinciri izleyerek asıl başarısız görevi gösterir ("Engelleyen", kenar çubuğunda `⊘`, haritada kök vurgusu); sıradaki görev hangi bağımlılıkları beklediğini söyler. Her birinden tek tıkla o göreve gidilir. CLI aynı bilgiyi `task show`, `tasks` ve `status` ipucunda verir.
- **IDE araçları:** Dosya gezgini, Monaco editörü, terminal, ajan akışı, etkinlik paneli ve görev denetçisi.
- **Yerel kayıt:** Görevler, olaylar ve proje bağlamı SQLite günlüğünde saklanır.
- **İsteğe bağlı Full Mode:** Desteklenen izinleri ve değişiklik onaylarını otomatikleştirin.
- **Klavye öncelikli:** `Ctrl K` komut paleti, `?` tüm kısayollar; pencere arka plandayken izin, inceleme, hata ve "çalışma bitti" bildirimleri.
- **Türkçe ya da İngilizce:** Masaüstü arayüzü (bildirimler ve etkinlik satırları dahil) tercihlerdeki dil seçimine uyar; CLI `--lang tr|en`, `AGENTMESH_LANG` ya da sistem dilini kullanır. Ajanların kendi yazdıkları metin olduğu gibi kalır.

### Gereksinimler ve kurulum

- Windows; mevcut paketleme hedefi Windows x64’tür.
- Node.js **22.12 veya üzeri**, npm ve Git.
- Gerçek görevler için en az bir desteklenen ajan ve o ajanın gerektirdiği giriş/API yapılandırması. Yerel demo model çağırmaz.

```powershell
git clone https://github.com/leongrphc/AgentMesh.git
cd AgentMesh
npm ci
npm run desktop
```

Uygulama son projenizi yeniden açar; kayıtlı proje yoksa karşılama ekranını gösterir. Demo ile gerçek model çağırmadan iş akışını deneyebilirsiniz.

### İlk görevden birleştirmeye

1. **Klasör aç…** ile projenizi seçin. Git deposu değilse AgentMesh depo oluşturur ve mevcut dosyaları ilk commit’e alır; bağımlılık/build çıktıları ve `.env` dosyaları hariç tutulur. Mevcut depolarda önce değişikliklerinizi commit edin: ajanlar son commit’ten başlar.
2. **Ajanlar** penceresinde sağlayıcıları, modelleri ve gerekiyorsa Codex profilini seçin. Ajanın kendi CLI girişini/yapılandırmasını tamamlayın ve bağlantısını kontrol edin.
3. **＋ Yeni görev** ile başlık, talimat ve ajan seçin. İsterseniz bağımlılıklar tanımlayın veya plan oluşturma akışını kullanın.
4. **▶ Ajanları başlat** düğmesine basın. Görevler `.agentmesh/worktrees/` altında kendi dallarında yürür; ilerleme etkinlik panelinde görünür.
5. Görev inceleme beklediğinde **Değişiklikleri incele → Onayla ve birleştir** yolunu izleyin. Onaylı işler `agentmesh/integration-…` dalında birikir.
6. **Projeme uygula** ile entegrasyon sonucunu projenizin açık dalına alın. Çakışmada otomatik uygulama durur; değişiklikler zorla birleştirilmez.

Proje verileri seçtiğiniz klasörün `.agentmesh/` dizininde tutulur. AgentMesh bu dizini `.git/info/exclude` ile Git’ten gizler. `Ctrl+K` komut paleti, `Ctrl+N` yeni görev, `Ctrl+B` kenar çubuğu, `Ctrl+J` terminal, `Ctrl+P` dosya arama.

### Komut satırı: `agentmesh`

Aynı orkestratör terminalden de kullanılır. CLI, masaüstü uygulamasıyla aynı proje verisini okur; terminalde eklenen görev uygulamada görünür (ikisinde aynı anda çalıştırmayın).

```powershell
npm link                      # bir kez: agentmesh komutunu kurar (ya da: npm run agentmesh -- <komut>)
cd C:\projem
agentmesh init                # klasörü projeye çevirir, Git yoksa başlatır
agentmesh task add "Çarpma ekle" -m "math.ts dosyasına multiply ekle" -a claude
agentmesh run --allow-files   # canlı etkinlik; dosya düzenlemelerine izin, komutları reddet
agentmesh review carpma-ekle --diff
agentmesh approve carpma-ekle
agentmesh apply               # entegrasyon dalını çalışma dalına uygula
```

Diğer komutlar: `status`, `tasks`, `task show|edit|retry|assign|rm`, `task add --file talimat.md`, `plan "<hedef>" [--yes]`, `changes <id> "<geri bildirim>"`, `commit`, `log`, `watch` (canlı, salt-okunur durum panosu; masaüstü açıkken de çalışır), `usage` (süre/token/maliyet ve bütçe), `export`/`import` (planı JSON olarak paylaş), `ui` (masaüstünü bu projeyle aç), `agents [check]`, `doctor`, `demo`. Her komut `--json` ile makine okunur çıktı verir; komutu durduran hata stdout'u kirletmez, stderr'e tek satır `{"error": "…", "code": 1|2}` olarak yazılır. Çıkış kodları: `0` başarılı, `1` başarısız (görev düştü, onay/kontrol geçmedi), `2` kullanım hatası, `130` iptal. `tasks --status failed,blocked` durum süzer. `run` izinleri varsayılan olarak etkileşimli sorar; `--yes` hepsine izin verir, `--full` Full Mode'u açar. Başarısız görevde `task show` ne yapılacağını söyler (giriş, kota, CLI eksik, ağ, zaman aşımı); limit ya da giriş sorunu birden çok görevi düşürdüyse `task retry --failed` hepsini yeniden sıraya alır. `doctor` Node, Git, Codex profilleri, hangi CLI derlemesinin çalıştığı (tsx ya da `dist/cli.mjs`), `ui`'nin hangi masaüstü uygulamasını açacağı ve proje içindeyse her ajanın CLI/oturum durumunu gösterir. Çıktı dili `--lang tr|en` ya da `AGENTMESH_LANG`; kabuk tamamlama: `agentmesh completion powershell >> $PROFILE`. Ayrıntılar: [docs/cli.md](docs/cli.md); sık sorunlar: [Sorun giderme](docs/cli.md#troubleshooting).

### Sağlayıcılar

| Sağlayıcı | Bağlantı ve önemli noktalar |
| --- | --- |
| Codex | CLI / App Server; yerel giriş ve ayrı `CODEX_HOME` profilleri. App Server araç izinlerini arayüze iletebilir. |
| Claude Code | Headless CLI; kendi girişi veya `ANTHROPIC_API_KEY`. Dosya kapsamı ve komut kuralları adaptör tarafından uygulanır. |
| OpenCode | CLI / HTTP Server. Server bağlantısı etkileşimli izinleri destekler; model erişimi yerel OpenCode yapılandırmasına bağlıdır. |
| Antigravity | Headless CLI. Araç ve izin davranışı native CLI’nin yeteneklerine bağlıdır. |
| GitHub Copilot | Resmî SDK ve onunla eşleşen native CLI; yerel GitHub girişi kullanılır. Dosya araçları görev kapsamıyla sınırlıdır; shell, MCP ve ağ araçları kapalıdır. |

AgentMesh bir model aboneliği sağlamaz. Gerçek ajan çalıştırmaları seçtiğiniz sağlayıcının kota, ücretlendirme ve erişim koşullarına tabidir. Sağlayıcıların tümü aynı izin ve oturum yeteneklerini sunmaz.

### Full Mode

Üst bardaki **Full Mode** seçimi proje bazında saklanır. Açıldığında desteklenen araç izinleri tek kullanımlık otomatik onaylanır; görev değişiklikleri entegrasyon dalına alınır, bağımlı görevler devam eder ve tüm işler tamamlanınca sonuç projeye otomatik uygulanır. Plan penceresinde planı kabul etme ve görevleri başlatma adımları da otomatikleşir.

**Bu mod komutların ek soru olmadan çalışmasına ve proje dosyalarının otomatik değişmesine izin verir.** Yalnızca güvendiğiniz projelerde kullanın. Dosya kapsamı, sağlayıcının sandbox sınırları, içerik özeti ve temiz Git çalışma alanı kontrolleri korunur. Desteklenmeyen sağlayıcı izinleri açılmaz. Başarısız test, bağlam/birleştirme çakışması veya hata akışı durdurur. Çalışma sürerken mod değiştirilemez; **Durdur** ile iptal edebilirsiniz.

### Yönetici modu

Ajanlar Merkezi → **Proje ayarları → Yönetici modu** bölümünden bir **yönetici ajan** seçin (ya da `agentmesh settings set managerAgentId=<ajan>`). Böylece siz yalnızca görevi verirsiniz, gerisini ajanlar kendi aralarında yürütür:

1. Çalışan ajanlar görevleri kendi worktree'lerinde yapar.
2. Biten her görevi yönetici okur: talimat, diff, yeni dosyalar ve testler. Beğenmezse ne düzeltilecekse yazıp aynı çalışana geri gönderir; beğenirse entegrasyon dalına kabul eder. Bağımlı görevler kendiliğinden başlar.
3. AgentMesh'in kendi çalıştırdığı test kırıksa ya da kapsam dışı dosya değiştiyse görev yöneticiye sorulmadan geri döner.
4. Çalışan **tur sınırında** (varsayılan 3) kabul alamazsa ya da limit/giriş sorununa takılırsa görev **yedek ajana** geçer. Yedek ajanın da kendi tur hakkı vardır. O da alamazsa yalnız o görev incelemenizde bekler.
5. Hepsi kabul edilince yönetici **final kontrolü** yapar: birleşik diff'e hedef açısından bakar; eksik varsa en çok 3 ek görev açar (en çok 2 final turu), yoksa kısa bir rapor yazar (etkinlik akışında ve `agentmesh goal`/`run` çıktısında).
6. Her şey kabul edilince sonuç entegrasyon dalındadır; projenize uygulamak (**Projeme uygula**) size kalır. Full Mode da açıksa bu adım da otomatik olur.

- Daha önce kabul edilmiş işle çakışan sonuç çalışana geri gönderilir. Çalışan çakışmayı çözünce sonuç normal şekilde incelenip kabul edilir. İki denemede çözülmezse görev size kalır; yönetici diğer görevlerle devam eder.
- Entegrasyon alanı ilk kez kurulurken projede commit edilmemiş değişiklik varsa çalıştırma ve `agentmesh goal`, hiçbir şey başlamadan açık bir hatayla durur. Değişikliklerinizi commit edin ya da `git stash` ile saklayın.

Tek komutla da başlatılabilir: `agentmesh goal "Kullanıcı ayarları sayfası ekle" --manager claude --workers codex --escalate claude` hedefi yöneticiye planlatır, görevleri ekler ve yönetici modunda çalıştırır.

Ayrıntılı rehber: [docs/manager-mode.md](docs/manager-mode.md).

Yönetici modunda araç izinleri Full Mode'daki gibi otomatik verilir. Yönetici salt okunur çalışır, dosya değiştirmez. Yöneticiyi ve yedek ajanı işe göre siz seçersiniz; daha güçlü bir modeli yönetici yapmanız önerilir.

### Nasıl çalışır?

```mermaid
flowchart LR
    A[Görevler / Tasks] --> B[Orkestratör / Orchestrator]
    B --> C[Ajan + ayrı worktree / Agent + isolated worktree]
    C --> D[Diff + test + SHA-256]
    D --> E[Onay / Approval]
    E --> F[Entegrasyon dalı / Integration branch]
    F --> G[Projeye uygula / Apply to project]
    F --> H[Bağımlı görevler / Dependent tasks]
    H --> B
```

Normal modda onay kullanıcıdan gelir; Full Mode desteklenen adımları otomatikleştirir. Orkestratör görev bağımlılıklarını ve durumlarını yönetir; kodu değiştiren bileşen seçilen ajandır.

### Geliştirme ve komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run desktop` | Masaüstü uygulamasını derler ve açar. |
| `npm test` | Otomatik testleri çalıştırır; gerçek model çağırmaz. |
| `npm run typecheck` | TypeScript tip kontrolü yapar. |
| `npm run desktop:smoke` | Gerçek Electron penceresinde arayüz smoke testi; model çağırmaz. |
| `npm run agentmesh -- <komut>` | `agentmesh` CLI'sini çalıştırır (`npm link` sonrası doğrudan `agentmesh`). |
| `npm run demo` | Eski konsol demosunu çalıştırır; `agentmesh demo` aynı akışı özetler. |
| `npm run live -- --config <dosya>` | Config tabanlı eski JSON CLI modu. |
| `npm run e2e:claude` | Gerçek Claude ile görev → inceleme → birleştirme testi. |
| `npm run e2e:codex -- codex1` | Gerçek Codex ile test; profil adı isteğe bağlıdır. |
| `npm run e2e:team -- claude codex:codex1` | İki paralel ajan ve sonuçlarına bağlı üçüncü görev. |
| `npm run desktop:package` | `dist/releases` altında taşınabilir Windows paketi oluşturur. |
| `npm run desktop:installer` | `dist/installers/AgentMesh-Setup-<sürüm>.exe` üretir. |

`e2e:*` komutları gerçek sağlayıcı çağrıları yapar ve kota/ücret tüketebilir. Kaynak yapı: `desktop/` React arayüzü, `src/desktop/` Electron ve yerel servisler, `src/core/` orkestrasyon/Git/kayıt, `src/adapters/` sağlayıcı bağlantıları, `tests/` testler, `docs/` ayrıntılı belgeler.

### Sınırlar, belgeler ve katkı

Bu sürüm üretim olgunluğunda değildir. macOS/Linux paketleri doğrulanmış dağıtım hedefleri değildir. Windows kurulum dosyası imzasızdır ve SmartScreen uyarısı gösterebilir; otomatik güncelleme henüz yoktur. İzinler sağlayıcıya göre değişir; test komutunuzu proje ayarlarında tanımlayın. Ortak proje bağlamı ve görev talimatları seçilen sağlayıcıya gönderilebilir; “yerel” ifadesi masaüstü uygulamasının ve kayıtlarının yerel olmasını anlatır.

- [Ayrıntılı başvuru ve CLI](docs/reference.md)
- [Mimari](docs/architecture.md) · [Ajan protokolü](docs/agent-protocol.md)
- [İzinler](docs/permissions.md) · [Birleştirme ve inceleme](docs/merge-review.md)
- [Sağlayıcı notları](docs/providers.md) · [Yol haritası](docs/TASKS.md)

Belgelerin bazıları önceki geliştirme aşamalarına ait notlar içerir; mevcut davranış için kaynak kodu ve testleri de inceleyin. Hata bildirirken yeniden üretim adımlarını, işletim sistemi/Node sürümünü ve sağlayıcıyı ekleyin. Loglardan anahtar ve kişisel bilgileri çıkarın. Katkı için odaklı bir pull request açın; ilgili testleri ve tip kontrolünü çalıştırın.

Depoda henüz bir lisans dosyası bulunmuyor. Herkese açık erişim, açık kaynak lisansı verildiği anlamına gelmez.

---

## English

### What is AgentMesh?

AgentMesh is a desktop application for coordinating coding agents such as Codex, Claude Code, OpenCode, Antigravity, and GitHub Copilot in the same project. Assign implementation to one agent, tests to another, and review to a third.

Each task runs in its own **Git branch and worktree**. Independent tasks run in parallel; dependent tasks wait for approved results. In normal mode, you review the diff, approve changes, and decide when to apply them to your project.

> **Status: active development / working prototype (v0.2.0).** Windows-focused. Provider support, permissions, and model access depend on the adapter and your local setup.

**New: manager mode.** Give the goal and let the agents do the rest: `agentmesh goal "goal" --manager claude --workers codex --escalate claude`. The manager plans, workers build, the manager reviews every result, sends back what is not good enough, accepts what is, and finally checks the whole job and writes a report. You look at it with `agentmesh report` when you like and apply it to your project. More: [Manager mode](#manager-mode), [docs/manager-mode.md](docs/manager-mode.md).

### Features

- **Multiple providers:** Use different coding agents in one project; choose an agent and model per task.
- **Parallel tasks and dependencies:** Run 1–8 agents concurrently and make review depend on implementation and tests.
- **Git isolation:** Tasks run in separate worktrees. Approved changes accumulate in an integration branch.
- **Review and merging:** Inspect diffs, SHA-256 content digests, test results, and merge outcomes.
- **Shared project context:** Pass task results, decisions, and messages to subsequent tasks.
- **Task handoff:** Reassign a stopped or failed task; the next agent continues from the changes in the same worktree.
- **Why it waits, what blocks it:** A blocked task follows the chain to the task that actually failed ("Blocked by", `⊘` in the sidebar, the root highlighted on the dependency map); a queued task lists the dependencies it waits on. Each one is a click away. The CLI shows the same in `task show`, `tasks` and the `status` hint.
- **IDE tools:** File explorer, Monaco editor, terminal, agent stream, activity panel, and task inspector.
- **Local persistence:** Tasks, events, and project context are stored in a SQLite journal.
- **Optional Full Mode:** Automate supported permission requests and change approvals.
- **Keyboard first:** `Ctrl K` command palette, `?` for every shortcut; notifications for permissions, reviews, failures and finished runs while the window is in the background.
- **Turkish or English:** The desktop UI (notifications and activity lines included) follows the language in Preferences; the CLI uses `--lang tr|en`, `AGENTMESH_LANG` or the system language. What the agents write themselves stays as written.

### Requirements and installation

- Windows; the current packaging target is Windows x64.
- Node.js **22.12 or later**, npm, and Git.
- At least one supported agent with its required authentication/API configuration for real tasks. The local demo does not call a model.

```powershell
git clone https://github.com/leongrphc/AgentMesh.git
cd AgentMesh
npm ci
npm run desktop
```

The app reopens your last project, or shows a welcome screen when no saved project is available. Use the demo to explore the workflow without calling a real model.

### From first task to merged changes

1. Open your project with **Klasör aç…** (Open folder). For a folder without Git, AgentMesh initializes a repository and commits existing files, excluding dependency/build outputs and `.env` files. For an existing repository, commit your changes first: agents start from the latest commit.
2. Open **Ajanlar** (Agents) to choose providers, models, and a Codex profile if needed. Complete the agent’s own CLI authentication/configuration and check the connection.
3. Choose **＋ Yeni görev** (New task), enter a title and instructions, and select an agent. Add dependencies or use the planning workflow.
4. Click **▶ Ajanları başlat** (Start agents). Tasks run on their own branches under `.agentmesh/worktrees/`; progress appears in the activity panel.
5. When a task awaits review, use **Değişiklikleri incele → Onayla ve birleştir** (Review changes → Approve and merge). Approved work accumulates in an `agentmesh/integration-…` branch.
6. Click **Projeme uygula** (Apply to my project) to bring the integration result into your current project branch. Conflicts stop automatic application; changes are never force-merged.

Project data lives in the selected folder’s `.agentmesh/` directory, excluded from Git through `.git/info/exclude`. `Ctrl+K` opens the command palette, `Ctrl+N` a new task, `Ctrl+B` toggles the sidebar, `Ctrl+J` the terminal, `Ctrl+P` file search. The labels above reflect the current Turkish UI.

### Command line: `agentmesh`

The same orchestrator runs from the terminal. The CLI shares project data with the desktop app, so a task added in the terminal shows up in the app (do not run both at once).

```powershell
npm link                      # once: installs the agentmesh command (or: npm run agentmesh -- <command>)
cd C:\my-project
agentmesh init                # turns the folder into a project, initialising Git if needed
agentmesh task add "Add multiply" -m "Add multiply to math.ts" -a claude
agentmesh run --allow-files   # live activity; allow file edits, deny commands
agentmesh review add-multiply --diff
agentmesh approve add-multiply
agentmesh apply               # bring the integration branch into your checked-out branch
```

Also: `status`, `tasks`, `task show|edit|retry|assign|rm`, `task add --file brief.md`, `plan "<goal>" [--yes]`, `changes <id> "<feedback>"`, `commit`, `log`, `watch` (live read-only status board; works while the desktop app runs), `usage` (time, tokens, cost and budget), `export`/`import` (share a plan as JSON), `ui` (open the desktop app on this project), `agents [check]`, `doctor`, `demo`. Every command accepts `--json`; an error that stops a command keeps stdout clean and goes to stderr as one `{"error": "…", "code": 1|2}` line. Exit codes: `0` success, `1` failure (a task failed, an approval or check did not pass), `2` usage error, `130` cancelled. `tasks --status failed,blocked` filters by status. `run` asks for permissions interactively by default; `--yes` allows all, `--full` turns on Full Mode. For a failed task, `task show` says what to do (login, quota, missing CLI, network, timeout); when a limit or login problem took down several tasks, `task retry --failed` queues them all again. `doctor` checks Node, Git, Codex profiles, which CLI build runs (tsx or `dist/cli.mjs`), which desktop app `ui` would open and, inside a project, every agent's CLI and login. Output is Turkish or English: `--lang tr|en`, `AGENTMESH_LANG` or the system language. Shell completion: `agentmesh completion powershell >> $PROFILE` (also `bash`, `zsh`). See [docs/cli.md](docs/cli.md) and its [troubleshooting](docs/cli.md#troubleshooting) table.

### Providers

| Provider | Connection and considerations |
| --- | --- |
| Codex | CLI / App Server; local authentication and separate `CODEX_HOME` profiles. App Server can forward tool permission requests to the UI. |
| Claude Code | Headless CLI; its own login or `ANTHROPIC_API_KEY`. The adapter enforces file scope and command rules. |
| OpenCode | CLI / HTTP Server. The server connection supports interactive permissions; model access depends on local OpenCode configuration. |
| Antigravity | Headless CLI. Tool and permission behavior depends on native CLI capabilities. |
| GitHub Copilot | Official SDK and matching native CLI, using local GitHub authentication. File tools are task-scoped; shell, MCP, and network tools are disabled. |

AgentMesh does not include a model subscription. Real agent runs use your provider’s quotas, billing, and access terms. Permission and session capabilities differ across providers.

### Full Mode

The **Full Mode** toggle is saved per project. When enabled, supported tool permissions receive automatic one-time approval; task changes merge into the integration branch, dependent tasks continue, and the final result is applied to your project after all tasks complete. The planning dialog also automates plan acceptance and task startup.

**This mode allows commands to run without additional prompts and project files to change automatically.** Use it only with projects you trust. File scope, provider sandbox boundaries, content digests, and clean Git working-tree checks remain in place. Unsupported provider permissions are not enabled. Failed tests, context/merge conflicts, and errors stop the workflow. The mode cannot be changed during a run; use **Durdur** (Stop) to cancel.

### Manager mode

In the agent center, under **Project settings → Manager mode**, choose a **manager agent** (or run `agentmesh settings set managerAgentId=<agent>`). You give the task; the agents handle the rest among themselves:

1. Worker agents do the tasks in their own worktrees.
2. The manager reads every finished task: instruction, diff, new files and tests. If it is not good enough, the manager writes what to fix and sends it back to the same worker. If it is, the manager accepts it into the integration branch. Dependent tasks start on their own.
3. When AgentMesh's own test run fails or files outside the scope changed, the task goes back without asking the manager.
4. If the worker is not accepted within the **round limit** (default 3) or hits a limit or login problem, the task moves to the **escalation agent**, which gets its own rounds. If that fails too, only that task waits for your review.
5. Once all tasks are accepted, the manager runs a **final check** on the combined diff against the goal: missing work becomes up to 3 follow-up tasks (at most 2 final rounds); otherwise it writes a short report (in the activity feed and the `agentmesh goal`/`run` output).
6. When everything is accepted, the result is on the integration branch; applying it to your project (**Apply to my project**) stays with you, or happens automatically when Full Mode is on as well.

- A result that conflicts with previously accepted work goes back to the worker. Once the worker resolves the conflict, the result is reviewed and accepted as usual. If it remains unresolved after two attempts, the task stays with you; the manager continues with the other tasks.
- When the integration area is first created, uncommitted changes in the project make both a run and `agentmesh goal` stop with a clear error before anything starts. Commit your changes or save them with `git stash`.

It also runs from one command: `agentmesh goal "Add a user settings page" --manager claude --workers codex --escalate claude` has the manager plan the goal, adds the tasks and runs them in manager mode.

Full guide: [docs/manager-mode.md](docs/manager-mode.md).

In manager mode tool permissions are allowed as in Full Mode. The manager works read-only and changes no files. You choose the manager and the escalation agent for the job; a stronger model as manager is recommended.

### How it works

The diagram in the Turkish section shows the shared workflow: tasks → orchestrator → agent in an isolated worktree → diff/tests/content digest → approval → integration branch. Approved code becomes the starting point for dependent tasks and can be applied to the project branch.

Normal mode requires user approval; Full Mode automates supported steps. The orchestrator manages task states and dependencies, while the selected agent performs the coding work.

### Development commands

| Command | Purpose |
| --- | --- |
| `npm run desktop` | Build and launch the desktop app. |
| `npm test` | Run automated tests without real model calls. |
| `npm run typecheck` | Check TypeScript types. |
| `npm run desktop:smoke` | Run a UI smoke test in a real Electron window, without model calls. |
| `npm run demo` | Run the local CLI demo. |
| `npm run agentmesh -- <command>` | Run the `agentmesh` CLI (or `agentmesh` directly after `npm link`). |
| `npm run live -- --config <file>` | Legacy config-based JSON CLI mode. |
| `npm run e2e:claude` | Real Claude task → review → merge test. |
| `npm run e2e:codex -- codex1` | Real Codex test; profile name is optional. |
| `npm run e2e:team -- claude codex:codex1` | Two parallel agents followed by a task depending on their results. |
| `npm run desktop:package` | Create a portable Windows package under `dist/releases`. |
| `npm run desktop:installer` | Build `dist/installers/AgentMesh-Setup-<version>.exe`. |

The `e2e:*` commands call real providers and can consume quota or incur charges. Source layout: `desktop/` contains the React UI, `src/desktop/` Electron and local services, `src/core/` orchestration/Git/persistence, `src/adapters/` provider integrations, `tests/` tests, and `docs/` detailed documentation.

### Limitations, documentation, and contributing

This release is a prototype. macOS/Linux packages are not validated distribution targets. The Windows installer is unsigned and may trigger SmartScreen; automatic updates are not implemented. Permission behavior varies by provider; configure your project test command in project settings. Shared context and task instructions may be sent to the selected provider: “local” describes the desktop application and its stored records.

- [Detailed reference and CLI](docs/reference.md)
- [Architecture](docs/architecture.md) · [Agent protocol](docs/agent-protocol.md)
- [Permissions](docs/permissions.md) · [Merge review](docs/merge-review.md)
- [Provider notes](docs/providers.md) · [Roadmap](docs/TASKS.md)

The detailed documentation is primarily in Turkish. Some documents retain notes from earlier development stages; consult current source and tests for implementation details. When reporting bugs, include reproduction steps, OS/Node versions, and provider details. Remove credentials and personal data from logs. For contributions, open a focused pull request and run relevant tests and type checking.

There is currently no license file in this repository. Public visibility does not grant an open-source license.
