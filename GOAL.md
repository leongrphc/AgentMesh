# GOAL — AgentMesh yeniden tasarım + harness

Bu dosya uzun süren hedefin tek doğruluk kaynağıdır. Her oturum (insan ya da zamanlanmış görev)
işe buradan başlar, bitirdiği adımı işaretler ve `Heartbeat` satırını günceller.

## Karar (kullanıcı, 2026-12-12)

- Ürün şekli: **CLI çekirdek + yeni UI.** Orkestrasyon çekirdeği profesyonel bir `agentmesh` CLI/harness
  olarak öne çıkar (alt komutlar, temiz çıktı, terminal görünümü). Electron arayüzü sıfırdan yeni
  tasarımla aynı çekirdeğin üstünde kalır.
- Görsel yön: **Linear/Raycast tarzı sade koyu.** Yoğun ama sakin, keskin tipografi, tek vurgu rengi,
  klavye öncelikli. Eski tasarım (style.css, dialogs.css, overlays.css, "Tiled CLI Workbench") **tamamen
  silinir**, yeniden kullanılmaz.
- Onay penceresi yok: açık bir aksiyon düğmesi direkt çalışır; yalnızca veri kaybında sor.
- Çalışma dalı: `rework/usable-ide`. Her anlamlı adım ayrı commit.

## Adımlar

- [x] 1. Tasarım sistemi: yeni token dosyası (renk, tip, boşluk, radius, gölge), temel bileşen stilleri.
- [x] 2. Eski CSS'i sil; uygulama kabuğunu (top bar, sol görev listesi, ana alan, alt panel, durum çubuğu) yeniden yaz.
- [x] 3. Tüm panel/dialoglar yeni sisteme taşınır (task form, review, plan, agents, preferences, palette, terminal, editor, diff, DAG, integration, storage).
- [x] 4. `npm run typecheck`, `npm test`, `npm run desktop:smoke` geçer; ekran görüntüsüyle görsel kontrol.
- [x] 5. İşleyiş bugları: testler + gerçek akış (görev → çalıştır → incele → birleştir) üzerinden bul, düzelt.
- [x] 6. CLI/harness: `agentmesh` bin, alt komutlar (`init`, `task add/list`, `run`, `status`, `review`, `approve`, `merge`, `doctor`), renkli/sade çıktı, `--json`.
- [ ] 7. README + docs güncelle, son doğrulama.

## İlerleme günlüğü

(En yeni en üstte. Her oturum kısa bir satır ekler.)

- 2026-12-12 — Dialoglar gerçek pencerede (CDP) görsel olarak kontrol edildi: welcome, görev formu, ajan merkezi, palet, şablonlar, çalışan demo, akış, açık tema. Cila düzeltmeleri yapıldı. Sıradaki: adım 5 (buglar).

- 2026-12-12 — Yeni tasarım sistemi (desktop/styles/*) ve kabuk (sidebar + toolbar + Genel/Kod/Akış sekmeli görev görünümü) yazıldı; eski CSS ve top-bar/task-rail/ide-chrome/task-board silindi. typecheck, 201 test, desktop smoke, welcome smoke geçti.

- 2026-12-12 — Hedef oluşturuldu, oto-devam görevi kuruldu.
- 2026-12-12 — Adım 5: tekrar açılışta gereksiz "Ajan ayarları kaydedildi" olayı (transport varsayılanı dahil) giderildi, demo model sorgusu kapatıldı, "Şimdi commit et" (gizli dosyalar hariç) eklendi, smoke ekran görüntüsü zaman aşımı eklendi.
- 2026-12-12 — Adım 6: `agentmesh` harness (src/harness) DesktopService üzerinde; init/status/task/plan/run/log/review/approve/changes/apply/commit/agents/doctor/demo, `--json`, eski `--config` modu korundu. Gerçek Claude ile run→review→approve→apply doğrulandı. 207/207 test.

## Heartbeat

Aktif bir oturum çalışırken bu satırı en geç 30 dakikada bir günceller. Zamanlanmış görev, satır
90 dakikadan yeniyse **hiçbir şey yapmadan çıkar** (çakışmayı önler).

Heartbeat: 2026-12-12T01:10:56+03:00

## Durum

STATUS: IN_PROGRESS
