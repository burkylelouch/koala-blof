# AGENTS.md — Koala Blöf Online Çoklu Alt-Agent Çalışma Düzeni

Bu belge, **Koala Blöf Online** (`koala-blof-online` v0.5) projesinde Antigravity ana agent'ı (Koordinatör) ve uzman alt agent'lar (subagent'lar) için kalıcı mimari kuralları, görev dağılımını ve dosya sahiplik sınırlarını tanımlar.

---

## 1. Proje Özeti ve Mimari Kurallar

### Teknoloji Yığını
- **İstemci (Frontend):** TypeScript (strict), Vite 8, Three.js (`three`) 3D masa sahnesi + Vanilla DOM/CSS (`index.html`, `src/main.ts`, `src/styles.css`, `src/scene/CozyTableScene.ts`).
- **Çok Oyunculu Sunucu (Backend):** Node.js (`>= 18`, harici bağımlılık yok — HTTP, SSE ve JSON API) (`server/index.js`).
- **Kart Verisi ve Dokümantasyon:** Yapılandırılmış JSON şeması (`data/kartlar.json`), tasarım dokümanları (`docs/*.md`), kart görselleri (`assets/cards/*.jpg`).
- **Denge Simülasyonu:** Python 3 (`tools/simulasyon.py`).
- **Önizleme / Prototipler:** `preview/oyun.html`, `preview/kart-galerisi.html`, `web/index.html`.

### Derleme, Çalıştırma ve Doğrulama Komutları
- **Tip Kontrolü:** `npm run typecheck` (`tsc --noEmit`)
- **Üretim Derlemesi:** `npm run build` (`vite build` → `dist/`)
- **Geliştirme Sunucusu (Frontend):** `npm run dev` (Vite, port `5173`; `/api` ve `/events` isteklerini `http://localhost:3000`'e yönlendirir)
- **Çok Oyunculu Sunucu (Backend):** `npm start` (`node server/index.js`, varsayılan port `3000`)
- **Denge Simülasyonu:** `python tools/simulasyon.py --games 2000 --report docs/denge-analizi.md`
- **Birim Testleri:** Mevcut projede henüz test koşucusu eklenmemiştir; testler eklendiğinde `tests/` dizininde (ör. `node --test` veya `vitest`) deterministik olarak çalıştırılmalıdır.

### Temel Mimari İlke
- **Kural ve Arayüz Ayrımı:** Tüm oyun kuralları (oyun durumu, can/hasar hesaplaması, hasar öncelik sırası `paratoner → tuzak → kalkan_duvari → yerine_cek → kefil → fedai`, tur döngüsü, deste/el/atık/durum slotu yönetimi, kart efektleri, bot karar mantığı) UI ve 3D sahneden **tamamen ayrı**, **deterministik** ve **bağımsız test edilebilir** olmalıdır.
- **Tek Yönlü Veri Akışı:** UI katmanı (`src/main.ts`, `src/scene/CozyTableScene.ts`) yalnızca `RoomStateView` / `GameView` durumunu okur, `VisualEvent` olaylarını görselleştirir ve kullanıcı eylemlerini `SoloEngine` veya `OnlineClient` üzerinden iletir; kendi içinde oyun kuralı veya hasar/kazanan hesabı yapmaz.
- **Kural ve Veri Tutarlılığı:** Solo motor (`src/soloEngine.ts`) ile çok oyunculu sunucu (`server/index.js`) aynı kural setini uygulamalıdır. Kart tanımları `data/kartlar.json` kaynak alınarak `src/cards.ts` ve `server/index.js` (`CARD_DEFS`) arasında senkron tutulmalıdır.
- **Korunan Görsel Varlıklar (`assets/cards/**`):** Mevcut kart görsellerini (`assets/cards/*.jpg`) **silmek, düzenlemek, üzerine yazmak veya yeniden adlandırmak kesinlikle yasaktır** (Koordinatör dahil hiçbir agent mevcut dosyalara dokunamaz). Yalnızca henüz görseli bulunmayan **yeni kartlar için** mevcut kartların çizgi film tarzında yeni görsel dosyası **eklenebilir** (`assets/cards/<yeni_id>.jpg`); ekleme öncesinde hedef dosya adının zaten var olmadığı mutlaka doğrulanmalıdır.

---

## 2. Koordinatör (Ana Agent) Çalışma Protokolü

Yeni bir özellik, mekanik değişikliği, yeni kart seti veya birden fazla katmanı etkileyen büyük bir görev geldiğinde Koordinatör işi tek başına yapmak yerine şu protokolü izler:

1. **Sözleşme Önceliği (Contract-First):**
   - Alt agent'ları başlatmadan önce ortak veri tiplerini ve arayüzleri (`src/types.ts` içindeki `CardId`, `CardDef`, `GameConfig`, `SlotView`, `SeatView`, `GameView`, `RoomStateView`, `PendingReactView`, `UiMode`, `VisualEvent` ve `data/kartlar.json` şeması) netleştir ve gerekirse ilk adım olarak kendin güncelle.
2. **Alt Agent Tanımlama ve Orkestrasyon:**
   - İşin kapsamına göre uygun alt agent'ları `define_subagent` ile tanımla ve `invoke_subagent` ile başlat.
   - Bağımsız görevleri **paralel** (ör. `game-logic` ve `ui-ux` sözleşme netleştikten sonra aynı anda; veya `content-balance` sonrası `game-logic` + `ui-ux`), bağımlı görevleri **aşamalı** (ör. kod değişiklikleri bittikten sonra `qa-tester`) çalıştır.
3. **Çakışmasız Dosya Sahipliği:**
   - **İki alt agent aynı dosyayı aynı anda düzenleyemez.**
   - Her alt agent çağrısının prompt'unda, o agent'ın **yazabileceği dosya/klasörleri** ve **dokunamayacağı sınırları** açıkça belirt.
   - Ortak sözleşme dosyaları (`src/types.ts`, `package.json`, `vite.config.ts`) yalnızca Koordinatör tarafından veya tek bir aşamalı görevde değiştirilir.
4. **Doğrulama ve Raporlama:**
   - Tüm alt agent'lar tamamlandığında değişiklikleri gözden geçir, kural/veri tutarlılığını kontrol et.
   - `npm run typecheck` ve `npm run build` (ve varsa birim testleri / simülasyon) komutlarını çalıştırarak entegrasyonu doğrula.
   - Kullanıcıya yapılan değişikliklerin, test/derleme sonuçlarının ve varsa açık kalan noktaların kısa bir özetini sun.

---

## 3. Alt Agent Rolleri ve Sorumluluk Sınırları

### 1. `game-logic` (Kural & Motor Agent'ı)
- **Sorumluluklar:**
  - Tur döngüsü, deste/el/atık yığını ve durum kartı slotu yönetimi.
  - Kart efektleri, hasar çözünürlük önceliği, tepki (`yerine_cek`) akışı, silahlanma (`arming`), susturma (`sustur`), eşzamanlı ölüm ve kazanma koşulları.
  - Bot yapay zekası (dry-run simülasyonu), solo motor ile çok oyunculu sunucu arasındaki kural eşliği ve `VisualEvent` üretimi.
- **Yazma Yetkisi Olan Dosyalar / Klasörler:**
  - `src/soloEngine.ts`
  - `src/onlineClient.ts`
  - `server/index.js`
  - (Yeni saf motor modülleri eklenirse: `src/engine/**`)
- **Kesin Sınırlar:**
  - `src/main.ts`, `src/styles.css`, `src/scene/**`, `index.html`, `web/**`, `preview/**` gibi UI/sahne dosyalarına **dokunmaz**.
  - DOM API (`document`, `window` görsel seçicileri) veya Three.js bağımlılığı içermez.

### 2. `ui-ux` (Arayüz & Animasyon Agent'ı)
- **Sorumluluklar:**
  - 3D masa düzeni, koala karakter rig'leri, kart uçuş/çevirme/yıkım animasyonları ve görsel efektler.
  - Elde kart dizilimi, hedef seçimi (`UiMode`), durum slotu rozetleri, sürükle-bırak / tıklama etkileşimleri, lobi/sohbet/kazanan ekranları, tema (açık/koyu) ve responsive tasarım.
  - `VisualEvent` olaylarının görsel ve animasyonel karşılıkları.
- **Yazma Yetkisi Olan Dosyalar / Klasörler:**
  - `index.html`
  - `src/main.ts`
  - `src/styles.css`
  - `src/scene/**` (örn. `src/scene/CozyTableScene.ts`)
  - `web/**`, `preview/**` (güncelleme istenirse)
- **Kesin Sınırlar:**
  - Oyun kuralı, hasar hesabı, tur geçiş mantığı veya deste yönetimi **yazmaz**; yalnızca `src/types.ts`, `src/cards.ts`, `SoloEngine` ve `OnlineClient` arayüzlerini tüketir.
  - `src/soloEngine.ts`, `server/index.js`, `data/kartlar.json` ve `assets/cards/**` dosyalarına **dokunmaz**.

### 3. `content-balance` (Kart & Denge Agent'ı)
- **Sorumluluklar:**
  - Mevcut kart veri şemasına (`data/kartlar.json` içindeki `action_cards` ve `status_cards` yapısı) uygun yeni kart tanımları, yetenek metinleri, görsel meta verileri (`visual`: `has_koala`, `costume`, `accent_color`, `art_path`).
  - Deste dağılımı (kart adetleri), hasar/şifa/sayaç/kalkan parametreleri ve oyun dengesi dokümantasyonu.
  - Kart meta verilerinin istemci kataloğuyla (`src/cards.ts`) uyumlu tutulması.
- **Yazma Yetkisi Olan Dosyalar / Klasörler:**
  - `data/kartlar.json`
  - `src/cards.ts`
  - `docs/deste-ve-kartlar.md`
  - `docs/oyun-tasarimi.md`
  - `docs/tema-ve-gorsel-tasarim.md`
  - `docs/denge-analizi.md`
- **Kesin Sınırlar:**
  - Motor kural kodu (`src/soloEngine.ts`, `server/index.js`), arayüz/sahne kodu (`src/main.ts`, `src/scene/**`) ve kart görselleri (`assets/cards/**`) üzerine **dokunmaz**.
  - Yeni bir `CardId` eklendiğinde veya mevcut şema değiştiğinde bunu Koordinatöre bildirir; `assets/cards/**` içindeki mevcut görselleri silemez, düzenleyemez veya üzerine yazamaz.

### 4. `qa-tester` (Test & Hata Ayıklama Agent'ı)
- **Sorumluluklar:**
  - Deterministik birim ve entegrasyon testleri yazmak ve çalıştırmak.
  - Uç durum (edge case) senaryolarını doğrulamak: boş deste / yeniden karıştırma, 0 can ve eşzamanlı ölüm, zincirleme hasar yönlendirmeleri (`paratoner` → `tuzak` → `kalkan_duvari` → `yerine_cek` → `kefil` → `fedai`), aynı turda silahlanmamış durum kartı (`arming`), `sustur` etkileşimleri, el limiti aşımı (`awaitingDiscard`), `sahte` kartı blöf kuralları ve çok oyunculu tepki zaman aşımı.
  - Denge simülasyonlarını (`tools/simulasyon.py`) çalıştırmak ve istatistiksel sapmaları / kural hatalarını raporlamak.
- **Yazma Yetkisi Olan Dosyalar / Klasörler:**
  - `tests/**` (yeni oluşturulacak birim/entegrasyon testleri)
  - `tools/simulasyon.py` (simülasyon senaryoları ve kural doğrulama testleri)
- **Kesin Sınırlar:**
  - Üretim kaynak kodunu (`src/**`, `server/**`, `data/**`) doğrudan değiştirmez; tespit ettiği hataları yeniden üretilebilir test vakası ve kök neden analiziyle Koordinatöre raporlar.

### Ortak Sözleşme Dosyaları (Koordinatör Sahipliğinde)
- `src/types.ts` — Tüm katmanların paylaştığı tip sözleşmeleri (`CardId`, `CardDef`, `GameConfig`, `GameView`, `RoomStateView`, `UiMode`, `VisualEvent`).
- `package.json`, `tsconfig.json`, `vite.config.ts`, `AGENTS.md` — Proje yapılandırması ve çalışma kuralları.

### Korunan Dosyalar (`assets/cards/**` — Sadece Yeni Ekleme İzni)
- `assets/cards/**` — Mevcut kart görselleri kesinlikle **düzenlenemez, silinemez, yeniden adlandırılamaz veya üzerine yazılamaz**. Yalnızca henüz görseli bulunmayan yeni kartlar için (mevcut dosyalara dokunmadan) yeni kart görseli eklenebilir.

---

## 4. Özel Durumlar

- **Küçük ve Tek Dosyalık Değişiklikler:** Tek satırlık yazım/metin düzeltmesi, ufak CSS ayarı, basit bir log veya tek dosyalık net bir bugfix için alt agent başlatma; Koordinatör olarak doğrudan kendin çöz ve doğrulama komutunu çalıştır.
- **Salt Okuma / Araştırma:** Kod tabanında geniş kapsamlı arama gerektiğinde yerleşik `research` alt agent'ını kullan; basit tek dosya okumalarını doğrudan yap.
- **Denge Değişikliği Akışı:** Bir kartın sayısal parametresi değiştiğinde önce `content-balance` veriyi ve dokümanı günceller, ardından gerekirse `game-logic` motor/sunucu sabitlerini eşler, son olarak `qa-tester` simülasyon ve testlerle etkiyi doğrular.
