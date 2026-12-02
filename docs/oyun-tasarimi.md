# Oyun Tasarım Dokümanı (GDD Taslağı)

## 1. Temel Konsept
Bu oyun, klasik kart oyunlarının mantığını tersine çeviren **sosyal blöf ve durum kartı manipülasyonu** odaklı bir çok oyunculu kart oyunudur.

- **Platform:** Steam (çevrimiçi çok oyunculu)
- **Oyuncu Sayısı:** 3–6 kişi
- **Başlangıç Durumu:** Her oyuncu **4 can** ve **4 kart** ile başlar.
- **Kazanma Koşulu:** 4 canını **ilk kaybeden (ölen)** oyuncu oyunu kazanır.
- **Ana Gerilim:** Herkes ölmek ister ama tekil hasar kartlarını **kendine oynayamaz**. Hasar alabilmek için rakiplerin hamlelerinden, yerdeki durum kartlarından, blöflerden ve kart manipülasyonundan yararlanmak gerekir.

---

## 2. Oyun Sırası ve Tur Akışı
Oyun **saat yönünde** ilerler. Sırası gelen oyuncu şu adımları sırasıyla uygular:

1. **Sayaç Kontrolü:** Oyuncunun önünde *Saatli Bomba* veya *Vadeli Çekim* varsa sayacı 1 ilerler (*Sustur* altındaysa ilerlemez). Süresi dolan kart tetiklenir.
2. **Kart Çekme:** Desteden 1 kart çekilir.
3. **Oynama Aşaması (İsteğe bağlı, oynama sırası serbest):**
   - En fazla **1 Durum Kartı** (boş bir slota açık/gizli yerleştirme **veya** kendi önündeki mevcut durum kartını çöpe atarak kaldırma)
   - En fazla **1 Hamle Kartı**
4. **Tur Sonu:** Eldeki kart sayısı **5** ile sınırlandırılır (*İstifçi* kahramanında **6**; fazlası çöpe atılır). *İstifçi* pasifi bu turda Durum veya Hamle hakkından en az biri kullanılmadıysa +1 kart çektirir (elde en fazla 2 kez). Sıra saat yönündeki oyuncuya geçer.

> **Tepki Kartı İstisnası:** *Yerine Çek* kartı, sıran olmasa bile masada herhangi bir oyuncuya hasar geldiği anda oynanabilir ve tur başına 1 hamle limitinden sayılmaz.
>
> **Çoklu El (Lobi) Başlangıç Kuralı:** Birden fazla el oynanan lobilerde, **önceki elin kazananı** bir sonraki elde ilk başlayan (**Koltuk 1**) olur. İlk başlayan koltuk hafif dezavantajlı olduğu için bu kural seri maçlarda doğal bir dengeleme sağlar.

---

## 3. Durum Kartı (Yer Kartı) Kuralları

### Slot Kuralı
- Her oyuncunun önünde **1 adet durum kartı slotu** bulunur.
- Dolu bir slota yeni durum kartı konamaz; önce *Yok Et*, *Takas*, *Kaydır* veya kendi durum hakkıyla boşaltılması gerekir.
- **Kendi Slotunu Kaldırma:** Bir oyuncu, turundaki **1 Durum Kartı hakkını** yeni kart koymak yerine kendi önündeki durum kartını (rakip koymuş veya gizli olsa bile) çöpe atmak için kullanabilir. Kaldırılan gizli kart açığa çıkarak çöpe gider; oyuncu yeni durum kartını bir sonraki turunda koyabilir.
- Rakibin önüne gizli kart koyulursa, kartın sahibi *Bak* veya *Aç* kullanmadan içeriğini göremez.

### Açık (Güçlü) vs. Gizli (Zayıf) Kuralı
- **Açık Oynama:** Herkes kartı görür ve önlem alabilir, ancak kart **güçlendirilmiş etkisiyle** çalışır.
- **Gizli Oynama:** Rakipler kartı bilemez (blöf avantajı sağlar), ancak kart **standart/zayıf etkisiyle** çalışır.
- **Sonradan Açılan Kartlar:** *Aç* kartıyla sonradan açığa çıkarılan gizli kartlar görünür olur ama **zayıf etkisinde kalır**. Güçlü etki yalnızca en baştan açık oynanan kartlarda geçerlidir.
- **Otomatik Açılma:** Bir gizli durum kartının etkisi tetiklendiğinde kart otomatik olarak açılır.

### Hazırlık Kuralı (Denge)
- Yeni yerleştirilen bir durum kartı, **yerleştirildiği turun sonuna kadar tetiklenemez** (kart "hazırlanıyor" sayılır).
- Böylece *Tuzak / Kefil / Paratoner / Fedai / İkiz / Bumerang* koyup aynı tur *Hasar* oynayarak karşı hamleye fırsat vermeden kazanmak engellenir; masadaki herkes en az **1 tur** tepki verme şansı bulur.
- Bu kural, açık oynamanın gerçek bir risk taşımasını sağlar: güçlü etki karşılığında rakiplere *Yok Et / Sustur / Takas / Aç / Sorgu* için zaman tanınır.

### Kartların Yer Değiştirmesi (Takas ve Kaydır)
- *Takas* veya *Kaydır* ile yer değiştiren durum kartları:
  - **Açık/gizli** durumunu korur (gizli kart takas edilirse yeni sahibi içeriği bilmez).
  - *Saatli Bomba* ve *Vadeli Çekim* **sayacını** kaldığı yerden korur.
  - *Fedai*, *Kefil* ve *İkiz* kartları **seçilmiş hedefini** korur, yalnızca kartın sahibi değişir.
- *Kaydır* oynandığında **boş slotlar** da saat yönünde kaymaya dahil olur.

---

## 4. Öncelik Sırası ve Özel Durumlar

### Hasar Çözümleme Sırası
Bir hasar olayı tetiklendiğinde kartlar şu sırayla kontrol edilir:

1. **Paratoner** (tekil hasarı üzerine çeker)
2. **Tuzak** (tekil hasarı saldırgana geri yansıtır)
3. **Kalkan Duvarı** (hasarı engeller)
4. **Yerine Çek** (tepki: hasarı iptal eder, hedef 2 kart çeker)
5. **Kefil** (hedefin alacağı hasarı kendi üstlenir)
6. **Fedai** (hedef ölecekse ölüm anında devreye girer)

**Zincir kuralları:**
- Hasar yönlendirildiğinde (*Paratoner, Tuzak, Kefil*) kalan kartlar **yeni hedef için** aynı sırayla kontrol edilir.
- Her durum kartı, tek bir hasar olayında **en fazla 1 kez** tetiklenir (sonsuz döngü olmaz).
- **Hasar Tavanı:** Bir oyuncu tek bir hasar olayında **en fazla 3 can** kaybedebilir (+1 bonuslar dahil). Tek istisna, açık oynanmış *Saatli Bomba*'dır (2 tur önceden görünür olduğu için).
- *Kalkan Duvarı* hasar **olaylarını** sayar: bir olayı (kaç puan olursa olsun) tamamen engeller.
- Aynı oyuncuyu hedefleyen birden fazla *Fedai* varsa, ölen oyuncudan başlayarak **saat yönünde ilk** *Fedai* sahibi devreye girer.

### Ters Kuralın Özel Durumları ve Çözümleri
| Durum | Kural |
|---|---|
| **Kendine hasar yasağı** | *Hasar* ve *Çifte Hasar* yalnızca başka bir oyuncuya oynanabilir. Kendi canına doğrudan dokunan tek hamle kartı *Toplu Hasar*'dır; ayrıca *Kışkırt* rakibi sana 1 hasar vermeye (veya 2 kart atmaya) zorlayabilir, *Bumerang* ise saldırı kartı oynadığında kendine hasar yansıtır. |
| **Aynı anda ölüm** | Aynı hamlede birden fazla oyuncu 0 cana düşerse, **sırası olan oyuncu** kazanır. Sırası olan oyuncu ölenler arasında değilse, ondan başlayarak **saat yönünde ilk ölen** oyuncu kazanır (deste bitmesi ve *Fedai* durumları dahil). |
| **Şifa ile sonsuz uzatma** | *Şifa* bir oyuncunun canını **en fazla 4'e** çıkarabilir. |
| **Deste bitmesi** | Çöp yığını karıştırılıp yeni deste yapılır ve **herkes 1 can kaybeder** (oyunun kilitlenmesini önler). |
| **Sustur süresi** | *Sustur* kartı, oynandığı andan itibaren sıra tekrar *Sustur*'u oynayan oyuncuya gelene kadar (**1 tam tur**) geçerlidir. Gizli kartı açmaz. |
| **Toplu Hasar + Tuzak** | *Toplu Hasar* tek bir hedefe yönelik olmadığı için *Tuzak* kartını tetiklemez. |

### Kahraman Modu (7 Kahraman)
- İsteğe bağlı Kahraman Modu açıkken oyuncular her el başında **7 kahraman** arasından seçim yapar: *Koruyucu, İllüzyonist, Dilekçi, İstifçi, Doktor, Çöpçü, Diplomat*.
- *İstifçi* pasif olarak el limitini 6'ya çıkarır ve Durum/Hamle haklarından en az birini kullanmadığı turların sonunda +1 kart çeker (**elde en fazla 2 kez**).
- *İllüzyonist*, hedefsiz **7** durum kartından (*Saatli Bomba, Paratoner, Vadeli Çekim, Bumerang, Kalkan Duvarı, Tuzak, Sahte*) rastgele 2 olasılık görür.
- *Çöpçü* çöp yığınındaki son 3 karttan 1'ini direkt eline alabilir (elde 1); *Diplomat* hamle hakkı harcamadan iki oyuncunun durum slotlarını takas edebilir (elde 1).
- 77 kartlık güncel deste ve 7 kahramanın tam tablosu [`docs/deste-ve-kartlar.md`](deste-ve-kartlar.md) dosyasındadır.

---

## 5. Steam ve Teknik Plan Notları
- **Oyun Motoru Adayları:** Unity veya Godot (ikisi de Steamworks entegrasyonunu destekler).
- **Ağ Altyapısı:** Steamworks Lobby + Steam Networking (P2P).
- **Eşleşme Önceliği:** Önce arkadaşlarla özel lobi, ardından halka açık eşleşme.
- **Sosyal Katman:** Oyun içi sesli/yazılı sohbet ve hızlı ifadeler (ters diplomasi ve blöf için kritik).
- **Tur Süresi:** 30–45 saniye (oyunun akıcılığını korumak için).
- **Geliştirme Yaklaşımı (MVP):** Önce aynı ekranda / yerel kuralları doğrulayan basit prototip, ardından çevrimiçi Steam lobi entegrasyonu.

---

## 6. Tema ve Görsel Kimlik (Kararlaştırıldı)
- **Tema ve görsel tarz:** **Exploding Kittens 2** tarzında 2D **kalın siyah konturlu, canlı cel-shaded karikatür / çizgi film** stilinde tatlı ve komik koalalar. Her kartta kartın rolüne uygun kıyafet ve aksesuar giyen, abartılı ifadeli bir koala yer alır.
- **Atmosfer ve ton:** Hafif, absürt ve şakacı çizgi film komedisi (ters kuralın gerilimi, tatlı/şapşal koala tepkileriyle dengelenir).
- **Blöf Kartı (`Sahte`) Özel Kuralı:** `Sahte` kartında kesinlikle koala bulunmaz; yalnızca aynı çizgi film tarzında boş bir alan (boş okaliptüs dalı / boş zemin) gösterilir.
- **Detaylı Rehber:** 27 benzersiz kartın (korunan 20 kart görseli + görsel bekleyen 7 yeni kart brief'i) kostüm ve renk kodlaması [`docs/tema-ve-gorsel-tasarim.md`](tema-ve-gorsel-tasarim.md) dosyasında yer alır.

## 7. Henüz Kararlaştırılmamış Konular (Sonraki Adımlar)
- **Bot desteği:** Eksik oyuncu slotlarını yapay zeka doldursun mu?
- **Oyun adı:** Koala temasına uygun nihai oyun adı henüz belirlenmedi.
- **Oyun motoru seçimi:** Unity veya Godot kararı.
