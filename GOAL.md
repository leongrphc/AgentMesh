# GOAL — AgentMesh sürekli geliştirme (faz 2)

Bu dosya uzun süren hedefin tek doğruluk kaynağıdır. Her oturum (insan ya da zamanlanmış görev)
işe buradan başlar, bitirdiği maddeyi işaretler, günlüğe bir satır ekler ve `Heartbeat` satırını günceller.

## Karar (kullanıcı, 2026-12-12 gece)

- Faz 1 (yeni tasarım + `agentmesh` CLI) bitti. Kullanıcı uyurken proje **durmadan** geliştirilir:
  yeni özellikler, cila, sağlamlık. Hedef: profesyonel, güvenilir bir çoklu ajan IDE + CLI.
- Kullanım limiti dolarsa beklenir; zamanlanmış görev sıfırlanınca kaldığı yerden devam eder.
- Görsel yön değişmez: Linear/Raycast tarzı sade koyu (desktop/styles/tokens.css). Eski tasarıma dönülmez.
- Onay penceresi yok: açık bir aksiyon düğmesi direkt çalışır; yalnızca veri kaybında sor.
- Dal: `rework/usable-ide`. Her madde ayrı commit (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).

## Gece kuralları (kullanıcı yokken)

- **Asla push etme**, PR açma, dışarı bir şey yayınlama, kullanıcının verisini/dallarını silme.
- **Gerçek ajan çalıştırma yok** (`e2e:*`, gerçek sağlayıcıyla `agentmesh run`/`plan`/`agents check`): kullanıcının kotasını yer.
  Doğrulama: `npm run typecheck`, `npm test`, `npm run desktop:smoke`, `agentmesh demo` (mock).
- Kullanıcının `%APPDATA%\agentmesh-ide` verisine dokunma; CLI denemelerinde `--data <geçici klasör>` kullan.
- Bir madde yeşile dönmüyorsa (test/smoke kırık) kendi değişikliğini geri al, maddeye not düş, sonrakine geç.
- Büyük, riskli yeniden yazımlar yok; küçük, test edilmiş, geri alınabilir adımlar.
- Uzun komutları (smoke ~3 dk) zaman aşımıyla çalıştır (`timeout 300`). Kendi başlattığın süreçleri kapat; başkalarına dokunma.

## Faz 1 (bitti)

- [x] Yeni tasarım sistemi + kabuk + tüm dialoglar; eski CSS silindi.
- [x] İşleyiş bugları (UX-2, UX-4, demo modelleri, smoke zaman aşımı).
- [x] `agentmesh` CLI harness (init/status/task/plan/run/log/review/approve/changes/apply/commit/agents/doctor/demo, `--json`).
- [x] README + docs/cli.md; typecheck, 207 test, desktop smoke yeşil.

## Faz 2 backlog (sırayla; hepsi bitince yeni anlamlı maddeler ekle ve devam et)

- [x] 1. CLI: `agentmesh completion powershell|bash|zsh` — kabuk tamamlama betiği (komutlar, alt komutlar, bayraklar; görev kimlikleri `agentmesh tasks --json` ile).
- [x] 2. CLI: İngilizce çıktı — `--lang en` / `AGENTMESH_LANG` / sistem dili; mesajlar tek sözlükte (src/harness/messages.ts). Test: iki dilde help.
- [x] 3. UX-3: Sağlayıcı hata sınıflandırması (giriş yok, kota/limit, ağ, CLI bulunamadı, zaman aşımı) → görev hatasında net "ne yapmalı" ipucu; masaüstü görev ayrıntısında ve `agentmesh task show`'da. Birim testleri.
- [x] 4. CLI: `agentmesh usage` — görev/ajan bazında süre, token, maliyet özeti; bütçe sınırlarına göre yüzde. `--json`.
- [x] 5. CLI: `agentmesh ui` — masaüstü uygulamasını açar (dev: scripts/run-desktop.mjs; paketli exe varsa onu).
- [x] 6. Masaüstü: işler bitince / izin beklerken işletim sistemi bildirimi (pencere odakta değilse); tercihlerden kapatılabilir.
- [x] 7. Masaüstü: boş durumlar ve ilk kullanım cilası (görev yok, inceleme yok, ajan bağlı değil) — tek cümle + tek aksiyon; welcome ekranında son projeler.
- [x] 8. Masaüstü: klavye kısayolu yardım penceresi (`?`), palette komutların kısayol rozetleri.
- [x] 9. Masaüstü erişilebilirlik turu: odak halkaları, aria-label'lar, sekme sırası, kontrast (açık tema dahil).
- [x] 10. CI: `.github/workflows/ci.yml` — Windows + Ubuntu'da `npm ci`, typecheck, test (gerçek ajan yok). Yalnız dosya; push yok.
- [x] 11. CHANGELOG.md (faz 1 + faz 2), docs/architecture.md'ye CLI/harness katmanı.
- [x] 12. CLI: `agentmesh task edit <id>` (başlık/talimat/ajan/bağımlılık/kapsam) ve `task add --file talimat.md`.
- [x] 13. CLI: `agentmesh export` / `import` — görev listesini JSON olarak dışa/içe aktar (plan paylaşımı).
- [x] 14. Sağlamlık: SqliteJournal zaten özel kilit (`events.sqlite.lock`) alıyor; masaüstü açıkken CLI'nin aldığı kilit hatasını anlaşılır Türkçe mesaja çevir ("Bu proje masaüstü uygulamasında açık; önce kapatın") + test.
- [x] 15. CLI: `agentmesh watch` — canlı durum panosu. Journal kilidi özel olduğu için okuma-yalnız mod gerekir: `DatabaseSync(path, { readOnly: true })` ile kilitsiz okuyup Orchestrator'u yan etkisiz (emit yok, kurtarma olayı yok) replay eden ayrı bir okuyucu. Riskliyse yalnız tasarım notu yaz, atla.
  → Riskli bulundu (journal/orchestrator kurucuları yazıyor, arşiv/checkpoint); yalnız tasarım notu: docs/watch-design.md. Uygulama "Açık sorular"da.


## Faz 2b backlog (faz 2 bitince eklendi, 2026-12-12 gece)

- [x] 16. README: yeni CLI komutları (completion, usage, ui, task edit, export/import, --lang) ve masaüstü yenilikleri; docs/cli.md ile tutarlı.
- [x] 17. Masaüstü tek örnek: `app.requestSingleInstanceLock()`; ikinci açılış (ör. `agentmesh ui`) mevcut pencereyi öne getirir ve `--open` klasörünü açar (şu an ikinci örnek journal kilidine çarpar).
- [x] 18. CLI paketleme: `tsx` devDependency olduğu için `npm i -g` sonrası `agentmesh` çalışmaz. esbuild ile `dist/cli.mjs` üret; bin önce onu, yoksa tsx'i kullansın. Test: paketlenmiş CLI `--version` ve `demo --json`.
- [x] 19. Masaüstü "Ne yapmalı" notuna tek aksiyon: kota → başka ajana devret alanına odak, CLI yok/giriş → Ajan merkezi, zaman aşımı → Proje ayarları.
- [x] 20. Masaüstü: bütçe sınırı varsa durum çubuğunda/proje ayarlarında kullanım yüzdesi (CLI `usage` ile aynı hesap; mantık ortak modüle).
  → Zaten vardı: kenar çubuğu altındaki kullanım ölçeri (`usage-meter`, %80 "near", %100 "over"). Ayrı iş gerekmedi.
- [x] 21. Masaüstü: komut paletinde "Planı dışa aktar…" / "Plan içe aktar…" (plan-file modülü, kaydet/aç dialogları, IPC doğrulaması).
- [x] 22. CLI: `agentmesh import -` (stdin) ve `export` çıktısının `import`'a boru ile verilebilmesi; docs.

## Faz 2c backlog

- [x] 23. CHANGELOG: faz 2b maddeleri (tek örnek, CLI paketi, plan dışa/içe aktarma, stdin, ipucu aksiyonu).
- [x] 24. CLI: `agentmesh settings [get|set key=value…]` — testCommand, autoContinue, maxCostUsd, maxTokens, taskTimeoutSec, autoReviewAgentId; orkestratör doğrulaması; `--json`. Bütçe şu an yalnız masaüstünden ayarlanabiliyor.
- [x] 25. CLI: `status` bütçe satırı (sınır varsa yüzde + çubuk; `usage` ile aynı hesap) ve `--json`'da `budget`.
- [x] 26. Masaüstü welcome: artık var olmayan son proje klasörünü gri göster, "Listeden kaldır" düğmesi (IPC, yalnız kayıtlı yollar).
- [x] 27. Masaüstü "Ne yapmalı" ipucu ve aksiyon düğmesi UI dili İngilizceyken İngilizce (desktop/i18n.ts; sınıflandırıcı türü üzerinden).

## Faz 2d backlog

- [x] 28. CHANGELOG: faz 2c (settings, status bütçe, welcome kaldır/bulunamadı, ipucu i18n).
- [x] 29. Completion: `settings set` için anahtar adları (`maxCostUsd=` …), `import` için dosya tamamlama.
- [x] 30. Smoke görsel kanıt: smoke verisine sahte "usage limit" hatalı görev ve son proje tohumla; "Ne yapmalı" notu ve welcome son projeler ekran görüntüsü (dist/*.png) + DOM doğrulaması.
- [x] 31. `agentmesh doctor`: CLI kaynağı (tsx / dist/cli.mjs) ve masaüstü uygulaması bulunuyor mu (launcher ile) satırları; testli.
- [x] 32. docs/cli.md "Sorun giderme": proje kilitli, giriş yok, kota, CLI PATH'te yok, completion kurulumu, `--lang`.

## Faz 2e backlog (2026-12-12 gece)

- [x] 33. CHANGELOG: faz 2d (completion anahtar/dosya, doctor satırları, smoke görsel kanıt, sorun giderme).
- [x] 34. Masaüstü görev özellikleri: uzun dal/model/kapsam değerleri taşıyor (smoke görüntüsünde dal kesik) → tek satır ellipsis + `title` ile tam değer; açık/koyu temada.
- [x] 35. Sağlamlık: provider-errors sınıflandırıcısına gerçekçi örnek mesaj fikstürleri (Codex, Claude, Copilot, OpenCode, ağ/ECONNREFUSED/ETIMEDOUT, ENOENT spawn) ve yanlış pozitif örnekleri (normal çıktıdaki "limit" kelimesi) testi; bulunan yanlış sınıflamaları düzelt.
- [x] 36. CLI: `agentmesh task retry --failed` — başarısız/engellenmiş tüm görevleri tek seferde sıraya al (`--json` listesi); completion ve docs.
- [x] 37. README: `agentmesh doctor` yeni satırları ve docs/cli.md "Troubleshooting" bağlantısı (tr/en).
- [x] 38. Completion: `settings set` sonrası boolean anahtarlarda `true/false` değerleri (`autoContinue=true`).

## Faz 2f backlog (2026-12-12 gece)

- [x] 39. CHANGELOG: faz 2e (özellik paneli ellipsis, sınıflandırıcı sağlamlığı, `retry --failed`, boolean completion, README).
- [x] 40. Masaüstü: komut paletinde ve "Hata" filtresinde "Başarısızları yeniden sırala" — mantık `DesktopService.retryFailed()`'e taşınsın, CLI `task retry --failed` de onu kullansın; servis testi + smoke'ta palet komutu görünürlüğü.
- [x] 41. CLI `status`: birden çok başarısız/engellenmiş görev varsa sonraki adım ipucu `agentmesh task retry --failed` (tr/en) + test.
- [x] 42. Masaüstü açık tema görsel denetimi: welcome smoke'ta tema `light` iken "Ne yapmalı" notu ve özellikler paneli ekran görüntüsü (dist/desktop-error-advice-light.png); kontrast sorunlarını düzelt.
- [x] 43. CLI `--json` hata çıktısı: `--json` verildiğinde hatalar stderr'e `{"error": "...", "code": 1|2}` olarak; mevcut davranışı incele, scriptler için tutarlı yap; docs + test.

## Faz 2g backlog (2026-12-12 sabah)

- [x] 44. CHANGELOG: faz 2f (masaüstü/palet yeniden sıraya alma, status çoklu hata ipucu, açık tema smoke, `--json` hata sözleşmesi — kırıcı değişiklik notu).
- [x] 45. CLI: `agentmesh tasks --status failed,pending` (virgüllü durum filtresi, bilinmeyen durum kullanım hatası, `--json` aynı filtre) + completion + docs.
- [x] 46. Test: messages.ts tr/en sözlük denetimi — İngilizce metinlerde Türkçe karakter (ğüşıöçİ) kalmamış, boş metin yok; bulunanları düzelt.
- [x] 47. Masaüstü: görev listesinde klavye gezinmesi — odak listedeyken ↑/↓ seçimi değiştirir (yazı alanında değil); kısayol tablosu + `?` penceresi; saf fonksiyon testi.
- [x] 48. CLI: `agentmesh task show <id>` için `--json` çıktısına `dependsOnStatus` (bağımlılıkların durumu) ve metin çıktısında bekleyen bağımlılık satırı + test.
- [x] 49. README: `--json` hata sözleşmesi ve çıkış kodları (tr/en), docs/cli.md ile tutarlı.

## Faz 2h backlog (2026-12-12 sabah)

- [x] 50. CHANGELOG: faz 2g (`tasks --status`, sözlük testi, görev listesi ok tuşları, `task show` bağımlılık durumu, README).
- [x] 51. Completion: `--status` değerleri (virgülden sonra da) bash/pwsh/zsh; davranış testi (bash+pwsh).
- [x] 52. CLI `task show`: engellenmiş (blocked) görevde nedeni — hangi bağımlılık başarısız/iptal — ve `task retry <dep>` ipucu (tr/en) + test.
- [x] 53. docs/architecture.md: CLI ile masaüstünün paylaştığı DesktopService eylemleri (retryFailed, plan dışa/içe aktarma, settings) ve `--json` hata sözleşmesi.

## Faz 2i backlog (2026-12-12 sabah)

- [x] 54. CHANGELOG: faz 2h (`--status` tamamlama, `task show` engel nedeni, mimari belge).
- [x] 55. Bütçe oranı tek yerde: kenar çubuğu ölçeri ve CLI `usage`/`status` aynı saf fonksiyonu kullansın (ör. src/core/budget.ts; maliyet/token oranı, %80 near, %100 over); test.
- [x] 56. `blockingRoots` çekirdeğe (src/core/) taşınsın; masaüstü görev ayrıntısında engellenmiş görevde "Engelleyen: X" satırı + X'e git düğmesi; smoke'ta görünürlük.
- [x] 57. Masaüstü: sıradaki görevin ayrıntısında bekleyen bağımlılıklar satırı (tıklanınca o göreve gider), CLI `task show` ile aynı bilgi.
- [x] 58. CLI `status`: engellenmiş görev varsa sonraki adım ipucunda kök neden (`blockingRoots`) + test.

## Faz 2j backlog (2026-12-12 sabah)

- [x] 59. CHANGELOG: faz 2i (ortak bütçe fonksiyonu, Engelleyen/bekleyen notları, status kök neden ipucu).
- [x] 60. Masaüstü görev özellikleri panelinde bağımlılık ve "Bekleyenler" satırları tıklanabilir (göreve gider; klavyeyle de); smoke.
- [x] 61. Masaüstü `nextStep`: bağımlılık bekleyen sıradaki görev için "Hazır" yerine "Bağımlılıkları bekliyor" cümlesi (waitingOn) + saf fonksiyon testi.
- [x] 62. CLI `tasks` metin çıktısı: engellenmiş satırda kök neden (`⊘ model`) kısa notu; test.
- [x] 63. docs/architecture.md: src/core/task-deps.ts ve src/core/budget.ts ortak çekirdek yardımcıları.

## Faz 2k backlog (2026-12-12 sabah)

- [x] 64. CHANGELOG: faz 2j (özellik bağlantıları, sonraki adım cümlesi, `tasks` ⊘ kök, mimari tablo).
- [x] 65. Masaüstü kenar çubuğu görev satırı: engelli görevin alt satırında "1 bağımlılık bekliyor" yerine "⊘ <kök başlığı>" (blockingRoots); smoke.
- [x] 66. Masaüstü next-step.ts ve DependencyNote metinleri UI dili İngilizceyken İngilizce (desktop/i18n.ts); test.
- [x] 67. CLI `task show`: iptal edilmiş / inceleme gereken görevde de ne yapmalı ipucu (retry/assign komutu) + test.
- [x] 68. CLI `status --json`: `blocked` dizisi (her engelli görev için kök kimlikleri) betikler için; docs + test.

## Faz 2l backlog (2026-12-12 sabah)

- [x] 69. CHANGELOG: faz 2k (kenar çubuğu kök, sonraki adım i18n, iptal/kesilmiş ipucu, `status --json blocked`).
- [x] 70. Masaüstü: iptal edilmiş / yarıda kesilmiş görevin "Ne yapmalı" notu (sınıflanmış hata yoksa) — yeniden sırala + devret odağı; i18n; smoke.
- [x] 71. Masaüstü: Bağımlılık haritası (dag-view) düğümünde engelli görev için kök vurgusu ya da kenar rengi; saf fonksiyon testi.
- [x] 72. README (tr/en): engel kökü / bekleyen bağımlılık özellikleri (masaüstü + CLI) kısa paragraf.
- [x] 73. Test: desktop/i18n.ts TR/EN sözlük denetimi (anahtarlar eşit, EN'de Türkçe harf yok, boş yok) — messages-dict testinin masaüstü eşi.

## Faz 2m backlog (2026-12-12 sabah)

- [x] 74. CHANGELOG: faz 2l (iptal/kesilmiş notu, harita kök vurgusu + renk düzeltmesi, README, sözlük testi).
- [x] 75. Test: masaüstü CSS'inde kullanılan her `var(--x)` tanımlı (tokens/app/dialogs/base ya da satır içi style); harita renk hatasının tekrarını önler.
- [x] 76. Masaüstü i18n: görev başlığı aksiyonları (Yeniden sıraya al, Çoğalt, Başka ajanla incelet, Değişiklikleri incele…) ve özellik paneli etiketleri (Durum, Ajan, Model, Dal, Bağımlılık, Bekleyenler, Kapsam, Kullanım).
- [x] 77. Masaüstü i18n: bağımlılık haritası metinleri (başlık, yakınlaştırma, kapat, "Görevi seç ve incele", kök etiketi).
- [x] 78. Smoke: İngilizce UI'de görev ayrıntısı ekran görüntüsü (tercih geçici; kullanıcı verisi yok) + DOM'da Türkçe harf kalmadığı denetimi (görev başlıkları/kullanıcı metni hariç alanlar).

## Faz 2n backlog (2026-12-12 sabah)

- [x] 79. CHANGELOG: faz 2m (CSS değişkeni testi, görev ayrıntısı/harita i18n, İngilizce smoke).
- [x] 80. Masaüstü i18n: kenar çubuğu (gezinme öğeleri, Filtrele, Tümü/Aktif/İnceleme/Hata, grup başlıkları, "N bağımlılık bekliyor", Paralel, arama yer tutucusu). desktop-task-en.png'de Türkçe kaldı.
- [x] 81. Masaüstü i18n: görev başlığı alanı (durum çipi, Genel/Kod/Akış sekmeleri) ve bildirim şeridi metinleri ("N görev yeniden sıraya alındı" vb.).
- [x] 82. Smoke İngilizce denetimini kenar çubuğu ve görev başlığına genişlet (80–81 bitince).
- [x] 84. Masaüstü i18n: komut paleti komut etiketleri ve ipuçları (renderer.tsx palet listesi).
- [x] 85. Çekirdek etkinlik metinleri (src/desktop/event-text.ts / orkestratör olay metinleri) UI diliyle: masaüstünde olay türünden yerelleştirilmiş metin; CLI'de --lang ile aynı. Riskliyse yalnız tasarım notu.
- [x] 83. docs: desktop i18n rehberi (docs/architecture.md'ye kısa bölüm: anahtar adlandırma, `t()`, testler, smoke denetimi).

## Faz 2o backlog (2026-12-12 sabah)

- [x] 86. CHANGELOG: faz 2n (kenar çubuğu, başlık/şeritler, palet, olay satırları i18n; genişletilmiş İngilizce smoke; i18n belgesi).
- [x] 87. Masaüstü i18n: kalan dialoglar (alt maddeler: 87a görev formu + model seçici ✓, 87b inceleme dialogu + diff ✓, 87c ajan merkezi + ajan ayarları ✓, 87d proje ayarları ✓, 87e plan dialogu + iş akışı şablonları ✓, 87f depolama/entegrasyon/arama/kısayol paneli ✓, 87g editör/terminal/context/mesajlar — karşılama, izin paneli, etkinlik, geçmiş, context paketleri ✓; context paneli, mesajlar, editör, terminal ✓)
  kalan dialoglar — görev formu, inceleme dialogu, ajan merkezi, proje ayarları, plan dialogu, depolama paneli; her biri ayrı commit olabilir. Smoke İngilizce denetimini açılan dialoglara genişlet.
- [x] 88. Masaüstü i18n: ajan çıktı satırları (describeOutputEntry: "Model turu başladı" vb.) için de `textEn`.
- [x] 89. `STATUS_LABEL` (desktop/status.ts) kalan kullanımlarını `t(locale, task.*)` ile değiştir; kullanılmıyorsa kaldır.
- [x] 90. README (tr/en): arayüz dili tercihi (masaüstü tercihleri, CLI --lang) tek paragraf.

## Faz 3 backlog — yönetici modu ve otonomi (2026-12-12 gündüz, kullanıcı 15:50'ye kadar onayladı)

Kullanıcı kararı: yönetici ajanı kullanıcı seçer (varsayılan yok); tur sınırı 3 → yedek ajan → kullanıcı; projeye uygulama kullanıcıda (Full Mode açıksa otomatik). PR #1'e push serbest (kullanıcı onayladı).

- [x] 91. Bütçe: yönetici incelemelerinin süresi/token/maliyeti kayda girsin (şu an bütçe korumasına sayılmıyor); görev kullanımına "yönetici" olarak eklensin + test.
- [x] 92. `agentmesh goal "<hedef>" --manager <ajan> [--workers a,b] [--escalate x]`: yönetici planlar, görevleri ekler, yönetici moduyla çalıştırır, sonunda özet; tamamen otonom tek komut + test (sahte ajan).
- [x] 93. Masaüstü: "Hedefi planlat" dialogunda yönetici modu açıkken "Planı kabul et ve yöneticiye bırak" tek adım; plan dialogu yönetici ajanı planlayıcı olarak önersin.
- [x] 94. Yönetici final kontrolü: tüm görevler kabul edilince yönetici bütün diff'e bakar; eksik varsa en fazla N ek görev açar (ayar), yoksa "bitti" raporu (Markdown) yazar; test.
- [x] 95. `task edit --model/--agent` başarısız/iptal görevde de çalışsın (çalışmayan görev); deneme sırasında eksikti + test.
- [x] 96. Bildirimler UI diline uysun (inceleme bulgusu 5); yönetici olayları için bildirim ("yönetici karar veremedi", "iş bitti").
- [x] 97. #88 ajan çıktı satırları textEn; #90 README dil paragrafı.
- [x] 98. Görev ayrıntısında yönetici geçmişi: her tur için karar + geri bildirim listesi (şu an yalnız son karar); CLI `task show`'da da.
- [x] 99. CHANGELOG + docs faz 3.

## Faz 3b backlog (2026-12-12 gündüz)

- [x] 100. Sağlamlık: yönetici modu açıkken inceleme bekleyen görev kaldıysa (süreç kesildi vb.) `agentmesh run`/`goal` ve masaüstü "başlat" çalıştırılabilir görev olmasa da yönetici geçişini yapsın; palette "Yöneticiye incelet"; test.
- [x] 101. Yönetici istemine proje bağlamı: README/AGENTS.md/CLAUDE.md özeti ve dosya listesi (planlayıcıdaki projectOverview), başarısız test çıktısı; test.
- [x] 102. Yönetici çağrısı zaman aşımı/hatası: bir kez yeniden dene, sonra "karar sizde"; test.
- [x] 103. `agentmesh usage` ve masaüstü kullanım: yönetici maliyetini ayrı göster (managerReviews); test.
- [x] 104. `agentmesh watch`: yönetici modu satırı (yönetici kim, şu an neyi inceliyor), son yönetici notları; test.
- [x] 105. Araç çubuğunda yönetici modu çipi ("Yönetici: @claude"), tıklayınca proje ayarları; smoke.
- [x] 106. docs/manager-mode.md: kullanıcı rehberi (akış, ayarlar, model seçimi önerisi, maliyet, sınırlar); README bağlantısı.
- [x] 107. CHANGELOG faz 3b.

## Faz 3c backlog (2026-12-12 öğlen)

- [x] 108. Yönetici: birleştirme çakışması olan görev şu an sessizce atlanıyor → çalışana "entegrasyon dalındaki son hale göre yeniden yap" geri bildirimiyle gönder (worktree'yi entegrasyona göre tazele) ya da not + bildirimle size bırak; test.
- [x] 109. Yönetici incelemeleri paralel (en çok maxParallel); şimdi sırayla, çok görevde yavaş; test (sıra/eşzamanlılık).
- [x] 110. `agentmesh goal --json`: plan, ilerleme ve sonuç satır satır JSON (betikler için); test.
- [x] 111. Gerçek deneme 2: yöneticinin gerçekten düzeltme istediği zor bir görev (kenar durumları), sonuçları kaydet; bulunan sorunları düzelt.
- [x] 113. Masaüstü: yönetici final raporu için şerit + rapor dialogu (Markdown); yöneticinin inceleme kartı "Yönetici değerlendirmesi" etiketiyle; smoke.
- [x] 112. CHANGELOG faz 3c + son durum özeti (README "Neler yeni").

## Faz 3d backlog (2026-12-12 öğleden sonra)

- [x] 114. Yönetici raporu kalıcı: journal olayı (manager.report.recorded), anlık görüntüde son rapor; masaüstü yeniden açılınca şerit, `agentmesh report` komutu (CLI'den başlatılan işin raporunu sonra masaüstünde/CLI'de görmek için); test.
- [x] 115. Gerçek deneme 3: daha zayıf çalışan modeli + zor görev; yöneticinin gerçekten düzeltme istediği yolu gerçek ortamda gözle; bulguları düzelt.
- [x] 116. `agentmesh status` yönetici modu satırı + son rapor ipucu; test.
- [x] 117. CHANGELOG faz 3d + README "Neler yeni" kısa özet.

## Faz 3e backlog (2026-12-12 öğleden sonra)

- [x] 118. "Yöneticiye incelet" size bırakılmış (stuck) görevleri de yeniden incelesin (stuck işaretini temizle, sonra başlat); görev ayrıntısında da düğme; CLI `run` aynı; test.
- [x] 119. Test: yönetici + Full Mode → final "tamam" sonrası projeye otomatik uygulama (dosyalar klasörde).
- [x] 120. Faz 3 kod incelemesi (/code-review, faz 3 farkı); bulguları düzelt.
- [x] 121. CI'ı kontrol et; CHANGELOG faz 3e; 15:50 kapanış (STATUS: DONE, özet).

## Faz 3f backlog (2026-12-12 öğleden sonra)

- [x] 122. Yönetici geçişinde proje özeti (git ls-files + README + kurallar) her görev için yeniden okunuyor → geçiş başına bir kez; test.
- [x] 123. docs/cli.md sorun giderme: yönetici modu (desteklenmeyen model → --model / task edit --model; "size bırakıldı" → task show + Yöneticiye incelet; Durdur; maliyet).
- [x] 124. Kullanılmayan kod/ihracat taraması (tsc --noUnusedLocals --noUnusedParameters) ve temizlik.
- [x] 125. Masaüstü paketleme kontrolü: `desktop:package` ağ indirmeden çalışıyorsa paketleme + `desktop:package:smoke`; değilse not.
- [x] 126. CHANGELOG faz 3e/3f.

## Faz 3g backlog (2026-12-12 öğleden sonra)

- [x] 127. Yönetici notları (MGR etkinlik satırları) İngilizce eşli (textEn): İngilizce arayüzde ve `--lang en` CLI'de Türkçe kalıyordu; test.
- [x] 128. `agentmesh plan`: yönetici modu açıksa planlayıcı varsayılanı yönetici (masaüstü plan dialoguyla tutarlı); test.
- [x] 129. (Codex yazdı, Claude yönetici kabul etti; AgentMesh kendi deposunda, PR #2) Proje ayarları: yönetici seçili ama yedek ajan yoksa tek satır öneri ("limit/hata durumunda iş durur; yedek ajan önerilir").
- [x] 130. CHANGELOG faz 3g; 15:50 kapanış.

## Faz 4 (main sonrası, 2026-12-12 akşam)

- [x] 131. Yönetici modu: kabul edilmiş işle çakışan sonuç çalışana geri gönderiliyor (en çok 2 kez), sonra kullanıcıya (PR #2).
- [x] 132. Ajan çalışmadan düşen görev yedek ajana devredilmiyor (PR #2).
- [x] 133. Bekleyen entegrasyon sayısı birleştirme commit'lerini saymıyor ("2 commit" yanlış alarmı).
- [x] 134. Kirli depo: run/goal hiçbir şey başlamadan tek açık hatayla duruyor; goal plana model harcamıyor.
- [ ] 135. README yönetici modu bölümüne 131/134 (yönetici modunda gerçek ajanlarla yazdırılıyor).

## Açık sorular

- (yok) — `agentmesh watch` kullanıcı onayıyla 2026-12-12 yapıldı.

## İlerleme günlüğü

(En yeni en üstte. Her oturum kısa bir satır ekler.)

- 2026-12-12 19:00 — main'e PR #1 ve #2 birleşti (0.2.0). Faz 4: 131–134 yapıldı; 135 gerçek yönetici modu çalıştırmasıyla sürüyor.

- 2026-12-12 15:42 — #128 plan yönetici modunda yöneticiyle planlıyor; CHANGELOG faz 3g. 15:50 sınırı: kullanıcı isteğiyle kapatıldı (STATUS: DONE). #129 açık kaldı. Son durum: 316/316 test, smoke yeşil, CI yeşil, PR #1 güncel.

- 2026-12-12 12:46 — #127 yönetici notlarına İngilizce eş (25 kalıplık tablo; hata/geri bildirim içeriği değişmez); bildirimler de; yönetici testleri üretilen her notta textEn olduğunu denetliyor; 316/316. CI son push için yeşil.

- 2026-12-12 12:40 — #126 CHANGELOG faz 3e/3f. Faz 3g (127–130) eklendi.

- 2026-12-12 12:40 — #125 `desktop:package` ağ indirmeden çalıştı (dist/releases/AgentMesh-0.1.0-win-x64-YHloRL), `desktop:package:smoke` paketlenmiş exe ile geçti (masaüstü, editör, context, birleştirme smoke). Kurulum dosyası (installer) denenmedi.

- 2026-12-12 12:38 — #124 tsc --noUnusedLocals --noUnusedParameters: tek bulgu (merge-smoke kullanılmayan içe aktarma) kaldırıldı; artık temiz.

- 2026-12-12 12:38 — #123 docs/cli.md sorun giderme: desteklenmeyen model, "size bırakıldı", Durdur, maliyet (koda karşı doğrulandı).

- 2026-12-12 12:38 — #122 proje özeti geçiş başına bir kez okunuyor (projectSummary); davranış aynı, mevcut yönetici testleri geçiyor; ayrı sayım testi yazılmadı.

- 2026-12-12 12:35 — #120 faz 3 kod incelemesi: 6 bulgu, hepsi düzeltildi ve testli: Durdur yönetici geçişini durdurmuyordu (kabul/başlatma sürüyordu), karar JSON'u "decision" ile başlamazsa okunmuyordu, okunamayan tek sonuç tüm geçişi durduruyordu, final kontrol sayacı masaüstünde hiç sıfırlanmıyordu, açık terminal kabulleri "size kaldı"ya çeviriyordu, düğme geçiş sırasında açıktı; 315/315, smoke yeşil.

- 2026-12-12 12:28 — #119 test: yönetici + Full Mode → final sonrası projeye otomatik uygulanıyor, klasör temiz.

- 2026-12-12 12:28 — #115 gerçek deneme 3 (cachekit, Codex gpt-5.6-luna): ilk koşu ayrıştırıcı hatası yüzünden kullanıcıya kaldı (düzeltildi); `agentmesh run` ile sürdürüldü: yönetici gerçek bir yeniden-giriş hatası buldu (onEvict içinden set kapasiteyi aşıyordu), satır numaralı geri bildirimle geri gönderdi, Codex düzeltti, testler geçti, yönetici kabul etti (1 tur), final rapor yazdı. 20/20 test ve davranış elle doğrulandı.

- 2026-12-12 12:27 — #118 "Yöneticiye incelet" (palette + görev düğmesi) size bırakılmış görevleri de yeniden inceletir (managerReview); test; 311/311, smoke yeşil. Gerçek deneme 3 kritik hata buldu: yönetici kodlu ayrıntılı geri bildirim verince karar JSON'u iç içe parantez yüzünden okunamıyordu → görev boşuna kullanıcıya kalıyordu; dize-bilinçli JSON tarayıcıyla düzeltildi, gerçek yanıtla doğrulandı (karar: changes). Deneme 3 düzeltme turu gerçek ortamda sürüyor.

- 2026-12-12 12:19 — #117 README "Yeni: yönetici modu" (tr/en), CHANGELOG faz 3d. Faz 3e (118–121) eklendi.

- 2026-12-12 12:19 — #116 status: yönetici satırı, rapor ipucu, --json manager nesnesi; test; 308/308. Gerçek deneme 3 (cachekit, Codex gpt-5.6-luna) arka planda.

- 2026-12-12 12:16 — #114 yönetici raporu journal'da (manager.report.recorded, proje anlık görüntüsünde); masaüstü yeniden açılınca şerit; `agentmesh report` salt okunur (masaüstü açıkken de); test; 307/307, smoke yeşil.

- 2026-12-12 12:10 — #112 CHANGELOG faz 3c. Faz 3c bitti; faz 3d (114–117) eklendi.

- 2026-12-12 12:10 — #111 gerçek deneme 2: Claude planladı (2 görev), Codex gpt-6.1-sol ilk seferde doğru yaptı (yönetici düzeltme istemedi), final kontrol ayrıntılı rapor yazdı; 4 dk 20 sn, 0 müdahale; 61/61 test ve örnekler elle doğrulandı. Raporun işaret ettiği iki eksik (final istemde talimat 300 karakterde kesik, test sonucu yok) düzeltildi. Yönetici gerçekte düzeltme istemedi; o yol yalnız sahte ajanlı testlerle sınandı.

- 2026-12-12 12:07 — #113 "Yönetici raporu hazır" şeridi + Markdown rapor dialogu (palette de), yöneticinin kartı "Yönetici değerlendirmesi"; servis testi raporu doğruluyor; 306/306, smoke yeşil. Şerit smoke'ta tetiklenmiyor (çalıştırma gerekir).

- 2026-12-12 12:03 — goal --model eklendi (çalışan modeli); gerçek deneme 2 (durations: parseDuration/formatDuration, Codex gpt-6.1-sol çalışan, Claude yönetici+yedek, 2 tur) arka planda.

- 2026-12-12 12:02 — #110 run/goal --json satır başına JSON (plan, activity, permission, result; result artık tek satır — CHANGELOG Breaking); görev özetinde managerHistory; CLI'de gerçek ajansız uçtan uca test yapılamadı (yalnız typecheck + mevcut testler); 306/306.

- 2026-12-12 11:59 — #109 yönetici incelemeleri eşzamanlı (en çok paralel ajan sayısı), kararlar görev sırasıyla uygulanıyor; judgeTask ayrıldı; eşzamanlılık testi (tepe = 2); 306/306, smoke yeşil.

- 2026-12-12 11:53 — #108 bulunan hata: kabul sırasında birleştirme çakışması tüm yönetici geçişini durduruyordu; artık o görev not+bildirimle kullanıcıya kalıyor, geçiş sürüyor (otomatik çözüm riskli bulundu, yapılmadı); test düzeltmesiz düşüyor, düzeltmeyle geçiyor; 305/305.

- 2026-12-12 11:50 — #106 docs/manager-mode.md rehberi (akış, ayarlar, maliyet, ajan seçimi, sınırlar), README bağlantıları; #107 CHANGELOG faz 3b. Faz 3b bitti; faz 3c (108–112) eklendi.

- 2026-12-12 11:50 — #105 araç çubuğunda "Yönetici @ajan" çipi (ajan merkezini açar); smoke fikstürü yönetici modunda, çip tr/en denetleniyor; görüntü denetlendi; 304/304.

- 2026-12-12 11:46 — #104 watch yönetici modu satırı; yönetici kararları etkinlik/log/watch'ta açık metin (kim, ne, geri bildirim); test; 304/304.

- 2026-12-12 11:44 — #103 yönetici payı görevde ayrı (usage.manager); `agentmesh usage` yönetici ajanına ayrı satır "(yönetici)"; toplam değişmez; test; 303/303.

- 2026-12-12 11:41 — #102 yönetici çağrısı hata verirse ya da kararsız yanıt dönerse bir kez daha soruluyor (hatırlatmalı), sonra kullanıcıya kalıyor; test; 302/302.

- 2026-12-12 11:39 — #101 yönetici istemine dosya listesi, README ve AGENTS.md/CLAUDE.md/CONTRIBUTING.md; test komutu ve daha uzun test çıktısı; testli; 301/301.

- 2026-12-12 11:35 — #100 yönetici modunda bekleyen inceleme/başarısız görev varsa run boş çalışmayla yönetici geçişini tetikliyor (önce erken çıkıyordu); palette "Yöneticiye incelet"; test; 300/300.

- 2026-12-12 11:33 — #99 CHANGELOG + mimari (faz 3). Faz 3 bitti; faz 3b (100–107) eklendi.

- 2026-12-12 11:33 — #98 yönetici geçmişi: her karar journal'da (task.manager.reviewed), görev ayrıntısında "Yönetici geçmişi" ve `task show`'da; test; 299/299, smoke yeşil.

- 2026-12-12 11:28 — #96 bildirimler UI dilinde + yönetici bildirimleri (karar sizde, final rapor); #97 ajan çıktı etiketleri İngilizce (ajanın kendi metni değişmez), README dil maddesi; testli; smoke yeşil.

- 2026-12-12 11:23 — #95 çalışmış görevde --model/--agent değişikliği (setTaskModel; diğer alanlar kilitli kalır); test; 297/297.

- 2026-12-12 11:21 — #94 yönetici final kontrolü: birleşik diff + hedef → "done" (rapor etkinlikte, CLI çıktısında) ya da en çok 3 ek görev (en çok 2 final turu); maliyet bütçeye; uçtan uca test final turlarını da sınıyor; 296/296.

- 2026-12-12 11:15 — #93 plan dialogu yönetici modunda: planlayıcı varsayılanı yönetici, not, "ekle ve yöneticiye bırak" başlatır; smoke yeşil. Gerçek `goal` koşusu: Claude planladı, Codex desteklenmeyen modelle düştü (neden artık görünür), yönetici iki görevi Claude'a devretti, kabul etti; 1 dk, 0 müdahale.

- 2026-12-12 11:13 — #92 `agentmesh goal` (yönetici planlar → görevler eklenir → run --yes; --workers/--escalate/--rounds/--dry-run); servis planGoal + conversation test kancası; uçtan uca servis testi + CLI hata yolu testi; 295/295. Gerçek koşu arka planda.

- 2026-12-12 11:08 — #91 yönetici incelemesinin süre/token/maliyeti görev toplamına ve bütçe korumasına giriyor (role: manager; çalıştırma sayısı artmıyor); 2 test.

- 2026-12-12 11:05 — Faz 3 açıldı (91–99). Önceki: yönetici modu, gerçek ajan denemesi (Codex çalışan, Claude yönetici; 2 görev, 0 müdahale, 16/16 test), denemeden çıkan 4 düzeltme. Kullanıcı saat 15:50 sonuna kadar kesintisiz geliştirme istedi.

- 2026-12-12 09:38 — Kullanıcı onayıyla `agentmesh watch` (madde 15): SqliteJournal.openReadOnly (kilitsiz, yazma hata), Orchestrator replayOnly (kurtarma yok, emit hata), watch komutu (--interval/--once/--json), completion, docs, CHANGELOG; 6 yeni test.

- 2026-12-12 09:09 — Kullanıcı isteğiyle hedef kapatıldı (STATUS: DONE). #88 ve #90 açık kaldı; sonraki adımlar kullanıcının onayına bırakıldı.

- 2026-12-12 09:00 — #87 bitti: editör + terminal i18n; İngilizce smoke 9 dialog + kod görünümünü denetliyor; masaüstünde Türkçe kalan yalnız şablonların Türkçe varsayılan verisi. 278/278, smoke yeşil. Oturum bağlam için burada temiz kapatıldı; sonraki çalıştırma #88'den sürer.

- 2026-12-12 08:57 — #87g (2/3) ortak context paneli (çakışma kararları, sürüm geçmişi) ve mesajlar i18n; 278/278, smoke yeşil.

- 2026-12-12 08:53 — #87g (1/2) karşılama ekranı, izin paneli, etkinlik başlıkları, sayfalı geçmiş, context paketleri, editör/terminal yükleniyor metinleri i18n; 278/278, smoke yeşil.

- 2026-12-12 08:50 — #87f depolama, entegrasyon, arama ve kısayol panelleri i18n; İngilizce smoke 9 dialogu açıp denetliyor; 278/278, smoke yeşil.

- 2026-12-12 08:45 — #87e plan dialogu + iş akışı şablonları i18n (şablonların İngilizce adları/adımları; İngilizce UI İngilizce görev başlığı/talimatı üretir; "Önce:" artık iç anahtar yerine adım adı); smoke ikisini açıyor; 278/278, smoke yeşil.

- 2026-12-12 08:41 — #87c/d ajan merkezi, ajan ayarları ve proje ayarları i18n (~90 anahtar); İngilizce smoke ajan merkezini de açıyor; 278/278, smoke yeşil. Sağlık ayrıntı metni (health.detail) ana süreçten Türkçe gelir, kontrol yapılmadan görünmez.

- 2026-12-12 08:37 — #87b inceleme dialogu, diff görünümü, test raporları ve birleştirme çakışması i18n; İngilizce smoke inceleme dialogunu da açıyor (test raporlarında kalıntı buldu); 278/278, smoke yeşil. Birleştirme çakışması İngilizce görsel olarak denenmedi.

- 2026-12-12 08:32 — #87a görev formu + model seçici i18n; İngilizce smoke artık listedeki dialogları açıp Türkçe arıyor (ilk koşuda model seçicide kalıntı buldu); 278/278, smoke yeşil.

- 2026-12-12 08:27 — #89 STATUS_LABEL ve grup etiketleri kaldırıldı (kullanıcısı kalmamıştı; etiketler task.*/group.* anahtarlarında); 278/278, smoke yeşil.

- 2026-12-12 08:24 — #86 CHANGELOG faz 2n.

- 2026-12-12 08:24 — Faz 2o (86–90) eklendi.
- 2026-12-12 08:24 — #83 docs/architecture.md "Arayüz dili" bölümü (masaüstü sözlüğü, olay satırları textEn, CLI, testler, smoke). Faz 2n bitti.

- 2026-12-12 08:24 — #85 alan olayı satırları UI diliyle: ana süreç Türkçe metnin yanında `textEn` üretiyor (journal metin tutmuyor, yalnız olay), etkinlik akışı ve son etkinlik dile göre seçiyor; süre s/min; ajan çıktı satırları (Model turu vb.) hâlâ Türkçe; CLI etkilenmedi; 278/278, smoke yeşil, görüntü denetlendi.

- 2026-12-12 08:20 — #84 komut paleti i18n (21 komut + ipuçları, görev atlama, yer tutucu, sekmeler, boş durum); smoke tr dönüşünü İngilizce paletten yapıyor; 276/276, smoke yeşil.

- 2026-12-12 08:17 — #82 İngilizce smoke denetimi kenar çubuğu, araç çubuğu, başlık ve şeritleri kapsıyor; araç çubuğunda kalan Türkçe title/aria bulundu ve çevrildi; görüntü denetlendi (yalnız çekirdek etkinlik satırları Türkçe); 276/276, smoke yeşil.

- 2026-12-12 08:13 — #81 görev başlığı (durum çipi, sekmeler), bildirim şeritleri ve bildirimler i18n (33 anahtar); 276/276, smoke yeşil. Komut paleti etiketleri hâlâ yalnız Türkçe (yeni madde).

- 2026-12-12 08:10 — #80 kenar çubuğu i18n (proje menüsü, gezinme, filtreler, grup başlıkları, satır notları, ajan şeridi, paralel, depolama; 51 anahtar); 276/276, smoke yeşil. İngilizce görsel denetim #82 ile.

- 2026-12-12 08:07 — #79 CHANGELOG faz 2m.

- 2026-12-12 08:06 — Faz 2n (79–83) eklendi.
- 2026-12-12 08:06 — #78 smoke: tercihlerden dil en (izole smoke profili), görev ayrıntısı/özellikler/aksiyonlarda Türkçe harf yok denetimi (çekirdek etkinlik satırları ve ajan çıktısı hariç), dist/desktop-task-en.png denetlendi, sonra tr diline dönülüyor. Görüntüde kenar çubuğu, sekmeler, başlık çipi ve bildirim şeridi hâlâ Türkçe → #80–81. Faz 2m bitti.

- 2026-12-12 08:03 — #77 bağımlılık haritası i18n (başlık, yakınlaştırma, kapat, boş, kök etiketleri, alt bilgi); 276/276, smoke yeşil.

- 2026-12-12 08:00 — #76 görev başlığı aksiyonları, devret formu, özellik etiketleri, blok başlıkları ve saatler i18n (37 anahtar); 276/276, smoke yeşil. İngilizce UI görsel denetimi #78'de.

- 2026-12-12 07:57 — #75 tests/css-vars.test.ts: desktop/ içinde okunan her var(--x) tanımlı (css + satır içi style; --lane-N dinamik); geçici tanımsız değişkenle düştüğü doğrulandı; 276/276.

- 2026-12-12 07:55 — #74 CHANGELOG faz 2l (Desktop/Tooling/Docs).

- 2026-12-12 07:55 — Faz 2m (74–78) eklendi.
- 2026-12-12 07:55 — #73 masaüstü sözlük testi: EN metinlerinde Türkçe harf yok (dil adı "Türkçe" hariç), yer tutucular eşleşiyor; anahtar/boş denetimi zaten preferences-i18n testindeydi; 275/275. Faz 2l bitti.

- 2026-12-12 07:53 — #72 README (tr/en) özellik listesine "Neden bekliyor, ne engelliyor" maddesi.

- 2026-12-12 07:53 — #71 harita: kök düğüm kalın kırmızı + "kök", engelleyen kenarlar kesikli (desktop/dag-model.ts testli). Bulunan hata: düğüm renkleri artık olmayan CSS değişkenlerine bakıyordu (--b2/--a/--bd…), --st-* ile düzeltildi. Smoke dist/desktop-dag-blocked.png (denetlendi); 273/273, smoke yeşil.

- 2026-12-12 07:50 — #70 iptal/kesilmiş görevde "Ne yapmalı" notu + devret odağı (i18n); bu durumlarda sonraki adım cümlesi kısa (artık "Hatayı okuyun" demiyor); smoke iptal fikstürüyle; 271/271, smoke yeşil. Not: başlıktaki "Yeniden sıraya al" düğmesi hâlâ yalnız Türkçe.

- 2026-12-12 07:47 — #69 CHANGELOG faz 2k.

- 2026-12-12 07:46 — Faz 2l (69–73) eklendi.
- 2026-12-12 07:46 — #68 `status --json` blocked: [{id, roots}]; docs + test; 271/271. Faz 2k bitti.

- 2026-12-12 07:45 — #67 `task show`: iptal/yarıda kesilmiş (needs_review = task.interrupted) görevde "Ne yapmalı" retry + assign komutları, `--json` hint; tr/en testli; 271/271.

- 2026-12-12 07:43 — #66 sonraki adım cümleleri i18n (next.*), bağımlılık notu rozetleri task.* etiketleriyle; her durum iki dilde testli; 270/270, smoke yeşil. İngilizce UI görsel denetlenmedi.

- 2026-12-12 07:40 — #65 kenar çubuğunda engelli satır "⊘ kök başlığı" (kırmızı, title ile tam liste); sıradaki satır sayıyı korur; smoke iki durumu da doğruluyor; açık tema görüntüsü denetlendi; 269/269, smoke yeşil.

- 2026-12-12 07:37 — #64 CHANGELOG faz 2j.

- 2026-12-12 07:37 — Faz 2k (64–68) eklendi.
- 2026-12-12 07:37 — #63 docs/architecture.md: ortak çekirdek yardımcıları tablosu (provider-errors, budget, task-deps; koda karşı doğrulandı), eski "birleştirilmedi" notu kaldırıldı. Faz 2j bitti.

- 2026-12-12 07:37 — #62 `tasks`/`status` listesinde engelli satır sonunda `⊘ kök` (filtreli listede de tüm projeye göre); docs + test; 269/269.

- 2026-12-12 07:35 — #61 nextStep desktop/next-step.ts'e taşındı: bağımlılık bekleyen sıradaki görev "Bağımlılıklarını bekliyor", engellenmiş görev artık "Hatayı okuyun" demiyor; testli; 269/269, smoke yeşil.

- 2026-12-12 07:32 — #60 özellik panelinde Bağımlılık/Bekleyenler satırları düğme (göreve gider, aria-label durumlu); smoke iki yönü deniyor; görüntü denetlendi (koyu); 267/267, smoke yeşil.

- 2026-12-12 07:31 — #59 CHANGELOG faz 2i.

- 2026-12-12 07:29 — Faz 2j (59–63) eklendi.
- 2026-12-12 07:28 — #58 status ipucu: engelli görevlerin kökü ("Kök neden: model.") toplu retry ipucunun önünde; iptal/inceleme gereken kökte kendi show/retry komutu; tr/en + `--json next` testli; docs; 267/267. Faz 2i bitti.

- 2026-12-12 07:26 — #57 sıradaki görevde "Başlamak için bekliyor" notu (waitingOn, her bağımlılığa "Göreve git"; Engelleyen ile ortak DependencyNote); smoke yeniden sıraya almadan sonra doğruluyor; 266/266, smoke yeşil.

- 2026-12-12 07:23 — #56 src/core/task-deps.ts (blockingRoots + waitingOn; CLI de kullanıyor); engellenmiş görev ayrıntısında "Engelleyen" notu + "Göreve git"; smoke engelli fikstürden köke gidiyor; 266/266, smoke yeşil. Notun görüntüsü ayrıca denetlenmedi.

- 2026-12-12 07:50 — #55 src/core/budget.ts (oran + ok/near/over) kenar çubuğu ölçeri, CLI bütçe çubuğu ve usage raporunda; `--json` budget'a `level` eklendi (2 test beklentisi güncellendi); 263/263, smoke yeşil. Oturum bağlam için burada temiz kapatıldı; sonraki çalıştırma #56'dan sürer.

- 2026-12-12 07:33 — Faz 2i (54–58) eklendi; #54 CHANGELOG faz 2h.
- 2026-12-12 07:30 — #53 docs/architecture.md: paylaşılan DesktopService eylemleri tablosu (koda karşı doğrulandı) + `--json` hata sözleşmesi. Not: kenar çubuğu bütçe ölçeri usage.ts'i kullanmıyor, ayrı hesap. Faz 2h bitti.

- 2026-12-12 07:22 — #52 `task show` engellenmiş görevde kök neden (engelli zincir boyunca başarısız görev), ipucu `retry --failed` ya da kökün retry'ı; `--json` blockedBy; tr/en testli; 261/261.

- 2026-12-12 07:15 — #51 `--status` değer tamamlama (virgülden sonra da; bash+pwsh davranış testli, zsh yalnız metin `compset -P '*,'`); 260/260.

- 2026-12-12 07:08 — #50 CHANGELOG faz 2g.

- 2026-12-12 07:06 — Faz 2h (50–53) eklendi.
- 2026-12-12 07:05 — #49 README (tr/en): `--json` hata sözleşmesi, çıkış kodları (docs/cli.md ile aynı), `tasks --status`. Faz 2g bitti.

- 2026-12-12 07:02 — #48 `task show`: bağımlılıklar durum rozetiyle, sıradaki görevde 'Başlamak için bekliyor: …' (tr/en), `--json` dependsOnStatus (silinmişse missing); docs + test; 260/260.

- 2026-12-12 06:55 — #47 görev listesinde ↑/↓/Home/End (odak satırdayken, sarmasız; seçim + odak birlikte); `stepIndex` testli, `?` penceresinde; smoke ileri-geri doğruluyor; 259/259, smoke yeşil.

- 2026-12-12 06:40 — #46 sözlük testi (en'de Türkçe harf yok, boş metin yok, anahtarlar eşit; fonksiyonlar örnek argümanla çağrılıyor); bulgu çıkmadı; 258/258.

- 2026-12-12 06:35 — #45 `tasks --status a,b` (metin + `--json`, bilinmeyen durum kullanım hatası; completion yalnız bayrak adı, değerler değil); docs + test.

- 2026-12-12 06:25 — #44 CHANGELOG faz 2f (`--json` hata sözleşmesi 'Breaking' altında).

- 2026-12-12 06:22 — Faz 2g (44–49) eklendi.
- 2026-12-12 06:20 — #43 `--json` hataları artık stderr'de tek `{error, code}` satırı (önce stdout'taydı, kodsuzdu; argüman ayrıştırma hataları JSON değildi); docs + test; 255/255. Davranış değişikliği: stdout'tan error okuyan script varsa etkilenir. Faz 2f bitti.

- 2026-12-12 06:10 — #42 smoke açık tema görüntüsü dist/desktop-error-advice-light.png (yalnız kök data-theme çevrilir, tercih değişmez); görsel denetlendi: not, özellikler, devret alanı okunur, düzeltme gerekmedi (yalnız devre dışı birincil düğme soluk, WCAG muaf). Smoke yeşil.

- 2026-12-12 06:00 — #41 status (ve sonraki-adım ipucu kullanan komutlar): 2+ başarısız/engellenmiş görevde `agentmesh task retry --failed` ipucu (tr/en, testli); 254/254.

- 2026-12-12 05:55 — #40 palet + Hata filtresinde 'Başarısızları yeniden sıraya al'; mantık DesktopService.retryFailed() (CLI de kullanıyor); servis testi + smoke (filtre düğmesi, palet, görevler sırada); 254/254, smoke yeşil. Önceki oturumun yarım işi tamamlandı.

- 2026-12-12 04:30 — #39 CHANGELOG faz 2e.
- 2026-12-12 04:30 — Faz 2f (39–43) eklendi.
- 2026-12-12 04:29 — #38 completion: boolean ayarlarda true/false (bash '=' bölünmeli/bölünmesiz, pwsh davranış testli; zsh yalnız metin); 253/253. Faz 2e bitti.
- 2026-12-12 04:27 — #37 README (tr/en): doctor satırları, `task retry --failed`, docs/cli.md#troubleshooting bağlantısı.
- 2026-12-12 04:27 — #36 `task retry --failed` (failed+blocked; kimlikle birlikte kullanım hata; `--json` liste), completion + docs; test journal'a doğrudan task.failed yazıyor (ajan yok); 253/253.
- 2026-12-12 04:25 — #35 sınıflandırıcı: 16 gerçekçi sağlayıcı mesajı + 6 yanlış pozitif fikstürü; çıplak ENOENT artık 'CLI yok' değil, quota/rate limit yalnız limit ifadesiyle; Copilot/OpenCode/Gemini/PowerShell desenleri; 252/252. Mesajlar hafızadan derlendi, gerçek CLI'larla doğrulanmadı.
- 2026-12-12 04:22 — #34 görev özellikleri: dal/model/bağımlılık tek satır ellipsis + title, kapsam çipleri sarılır; smoke görüntüsünde dal artık kesik değil (yalnız koyu tema görsel denetlendi); 250/250, smoke yeşil.
- 2026-12-12 04:19 — #33 CHANGELOG faz 2d.
- 2026-12-12 04:19 — Faz 2e (33–38) eklendi.
- 2026-12-12 04:19 — #32 docs/cli.md 'Troubleshooting' (kilit, depo yok, giriş, kota, CLI yok, zaman aşımı, PATH, completion, dil; iddialar koda karşı doğrulandı); 'Messages are in Turkish' düzeltildi. Faz 2d bitti.
- 2026-12-12 04:18 — #31 doctor: 'CLI kaynağı' (tsx/dist/cli.mjs, bin ile aynı sıra) ve 'Masaüstü uygulaması' (launcher; derleme gerekiyorsa uyarı) satırları; yalnız depo dışı klasörde denendi (ajan kontrolü yok); 250/250.
- 2026-12-12 04:16 — #30 smoke: welcome (artık desktop:smoke içinde) son projeler (var + yok, kaldır) ve kota hatalı fikstür görev → 'Ne yapmalı' + devret odağı; dist/desktop-welcome-recent.png, dist/desktop-error-advice.png görsel denetlendi. Gizli pencerede capturePage bayat kare veriyor, bu yüzden görünür welcome koşusunda. 248/248.
- 2026-12-12 03:51 — #29 completion: `settings set` anahtar= / get|unset anahtar, `import` + --file/--output dosya (bash+pwsh davranış testli, zsh yalnız metin); 248/248.
- 2026-12-12 03:49 — #28 CHANGELOG faz 2c (settings, status bütçe, welcome bulunamadı/kaldır, ipucu i18n).
- 2026-12-12 02:56 — Faz 2d (28–32) eklendi. Oturum bağlam sınırı nedeniyle temiz kapatıldı; sonraki zamanlanmış çalıştırma #28'den sürer. Dal: 246/246 test, smoke yeşil, push yok.
- 2026-12-12 02:56 — #27 "Ne yapmalı" ipucu/aksiyonu i18n (tr metni çekirdek ipucuyla birebir, testli); 246/246, smoke yeşil. Faz 2c bitti.
- 2026-12-12 02:53 — #26 welcome: olmayan klasör "bulunamadı" + "Listeden kaldır" (IPC yalnız kayıtlı yollar; klasöre dokunmaz); servis testi; 245/245, smoke yeşil. Son projeli welcome görsel denetlenmedi.
- 2026-12-12 02:49 — #25 `status` bütçe satırı + `--json` budget (çubuk `usage` ile ortak); 244/244.
- 2026-12-12 02:47 — #24 `agentmesh settings get|set|unset` (tip ayrıştırma, orkestratör aralık kontrolü, izin kuralları yalnız masaüstünde); 244/244.
- 2026-12-12 02:45 — Faz 2c (23–27) eklendi; #23 CHANGELOG faz 2b.
- 2026-12-12 02:45 — #22 `import -` (stdin); `export | import -` gerçek boru ile iki geçici projede denendi; 242/242.
- 2026-12-12 02:43 — #21 palette "Planı dışa aktar…/Plan içe aktar…" (IPC + dialoglar); plan mantığı DesktopService'e (CLI de onu kullanıyor), geri alma testli; 241/241, smoke yeşil. Dialog akışı elle denenmedi.
- 2026-12-12 02:39 — #19 "Ne yapmalı" notuna tek aksiyon (kota → devret seçicisine odak; diğerleri → Ajan merkezi). Hatalı görevli görsel denetim yapılamadı (demo'da sınıflanan hata yok). #20 zaten mevcuttu.
- 2026-12-12 02:37 — #18 `npm run build:cli` → dist/cli.mjs (esbuild, prepack); bin tsx yoksa paketi kullanır; paket testi (`--version`, `demo --json`); 240/240. Not: önceki günlük saatleri tahmindi, commit saatleriyle düzeltildi.
- 2026-12-12 02:34 — #17 tek örnek kilidi + second-instance `--open` (smoke'ta atlanır). İkinci örnek davranışı kullanıcı verisine dokunmamak için gerçek pencereyle denenmedi; argüman ayrıştırma testli; smoke yeşil.
- 2026-12-12 02:31 — #16 README (tr/en) yeni komutlar, dil, tamamlama, kısayollar.
- 2026-12-12 02:31 — #15 `watch` riskli → docs/watch-design.md, Açık sorular'a yazıldı. Faz 2 listesi bitti; faz 2b (16–22) eklendi.
- 2026-12-12 02:30 — #14 kilit dosyası sahibi (desktop/cli) kaydediyor; `JournalLockedError` → "masaüstü uygulamasında açık, önce kapatın" (tr/en); 238/238, smoke yeşil.
- 2026-12-12 02:26 — #13 `export`/`import` (sürümlü agentmesh-tasks JSON; çakışan kimlik yeniden adlandırma, bilinmeyen ajan yedeği, topolojik sıra, ya hep ya hiç, `--dry-run`); 237/237.
- 2026-12-12 02:24 — #12 `task edit` (yalnız verilen alanlar; `--json` changed) + `task add --file`; 233/233.
- 2026-12-12 02:22 — #11 CHANGELOG.md + docs/architecture.md CLI/harness bölümü.
- 2026-12-12 02:21 — #10 .github/workflows/ci.yml (Windows+Ubuntu, Node 24, npm ci/typecheck/test/mock demo; Electron indirilmez). Push edilmedi, GitHub'da hiç çalışmadı.
- 2026-12-12 02:21 — #9 erişilebilirlik: odak halkaları zaten vardı; `--text-3` (iki tema) ve açık tema ok/warn/danger AA'ya çekildi + kontrast testi; 2 etiketsiz input; smoke artık adsız denetimde düşüyor; 232/232.
- 2026-12-12 02:18 — #8 `?` kısayol penceresi + palette `<kbd>` rozetleri; kısayollar tek tabloda (desktop/shortcuts.ts); smoke açıp dist/desktop-shortcuts.png alıyor; 231/231.
- 2026-12-12 02:14 — #7 welcome ekranında son projeler (yeni `recentProjects` IPC; welcome'dan son projeyi açma artık "Önce proje açın" hatası vermiyor). Diğer boş durumlar zaten tek cümle + aksiyon; welcome smoke genişletildi. Son projeli welcome görsel olarak denetlenmedi.
- 2026-12-12 02:10 — #6 bildirimler: izin/inceleme/hata zaten vardı; "Çalışma bitti" özeti eklendi, mantık src/desktop/alerts.ts (AlertTracker) + test; 228/228, smoke yeşil.
- 2026-12-12 02:07 — #5 `agentmesh ui` (+ masaüstünde `--open <klasör>`, `--dry-run`); gerçek pencere açılmadı (kullanıcı verisine dokunmamak için), yalnız dry-run + birim test; 224/224, smoke yeşil.
- 2026-12-12 02:03 — #4 `agentmesh usage` (ajan/görev tablosu, bütçe çubuğu, `--json`); 221/221 test.
- 2026-12-12 02:00 — #3 sağlayıcı hata sınıflandırması (src/core/provider-errors.ts) → görev ayrıntısında "Ne yapmalı" notu + `task show` (tr/en, `--json` errorKind/errorHint); 218/218 test, smoke yeşil.
- 2026-12-12 01:56 — #2 CLI tr/en (`--lang`, AGENTMESH_LANG, LC_ALL/LANG, sistem dili); çekirdekten gelen etkinlik metinleri olduğu gibi kalır; 214/214 test.
- 2026-12-12 01:51 — #1 completion (powershell/bash/zsh, gizli `__ids` ile canlı görev kimlikleri); 210/210 test.
- 2026-12-12 01:20 — Faz 2 hedefi yazıldı; zamanlanmış görev sürekli geliştirme moduna alındı (30 dk'da bir kontrol).
- 2026-12-12 — Faz 1 tamam: CLI harness, gerçek Claude ile run→review→approve→apply doğrulandı, 207/207 test, desktop smoke, README/docs.

## Heartbeat

Aktif bir oturum çalışırken bu satırı en geç 15 dakikada bir günceller
(`sed -i "s/^Heartbeat: .*/Heartbeat: $(date -Iseconds)/" GOAL.md`). Zamanlanmış görev, satır
40 dakikadan yeniyse **hiçbir şey yapmadan çıkar** (çakışmayı önler).

Heartbeat: 2026-12-12T15:42:21+03:00

## Durum

STATUS: DONE
