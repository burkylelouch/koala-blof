# Deste ve Kart Listesi (77 Kart)

Deste, **4 can** kuralına göre **durum kartı manipülasyonu** ve **blöf** ağırlıklı olarak dengelenmiştir.

## Deste Dağılım Özeti
- **Hamle Kartları:** 49 kart (%64)
  - Hasar ve baskı kartları (*Hasar, Çifte Hasar, Toplu Hasar, Kışkırt*): 11 kart (%14)
  - Slot manipülasyonu ve bilgi (*Aç, Yok Et, Takas, Bak, Sorgu, Kaydır, Sustur, Kaotik Dönüşüm*): 23 kart (%30)
  - Sabotaj, tepki, kopya ve el yönetimi (*Şifa, Kart Çek, Yerine Çek, Hırsız, Kopyala*): 15 kart (%20)
- **Durum Kartları:** 28 kart (%36)
- **Toplam:** 77 kart (27 benzersiz kart)

> **Görsel Varlık Notu:** Mevcut 20 kart görseli (`assets/cards/*.jpg`) korunmuştur. Sonradan eklenen 7 kart (`kaotik_donusum`, `kopyala`, `vadeli_cekim`, `sorgu`, `kiskirt`, `ikiz`, `bumerang`) için görseller sağlanana kadar veride `art_path: null` ve istemcide `img: ""` olarak yer alır.

---

## 1. Hamle Kartları (49 Kart)

| Kart | Adet | Tür | Etki | Ters Kuraldaki Rolü |
|---|---:|---|---|---|
| **Hasar** | 4 | Saldırı | Başka bir oyuncuya 2 hasar verir. | Rakibi ölüme yaklaştırdığı için dikkatli oynanır; *Tuzak*, *Kefil* veya *Paratoner* kombolarıyla kullanılır. |
| **Çifte Hasar** | 2 | Saldırı | Başka bir oyuncuya 3 hasar verir. | Yüksek riskli, güçlü kombo kartı. |
| **Toplu Hasar** | 3 | Saldırı | Oynayan dahil **herkes** 1 hasar alır. | Kendine hasar vermenin tek doğrudan yolu. Oyunu ilerletir, son vuruşta çok güçlüdür. |
| **Şifa** | 3 | Sabotaj | Seçtiğin oyuncuya +1 can verir (en fazla 4 can). | Rakibi ölümden uzaklaştırmak için kullanılır. |
| **Kart Çek** | 5 | El Yönetimi | Desteden 2 kart çekersin. | El yenileme ve kombo arama. |
| **Yerine Çek** | 3 | **Tepki** | Herhangi bir oyuncuya (kendin veya rakip) hasar gelirken oynanır. **Hasar iptal olur, hedef oyuncu yerine 2 kart çeker.** | Rakibin ölümünü (kazanmasını) son anda engellemek veya kendi üzerindeki *Fedai* tuzağından kaçmak için kullanılır. |
| **Aç** | 3 | Manipülasyon | Seçtiğin bir gizli durum kartını açığa çıkarır (kart zayıf etkisinde kalır). | Blöfü bozar ve masadaki tehdidi görünür kılar. |
| **Yok Et** | 4 | Manipülasyon | Seçtiğin bir durum kartını çöpe atar. | Rakibin kazanma planını bozar veya kendi slotunu temizler. |
| **Takas** | 5 | Manipülasyon | Masadaki iki oyuncunun durum kartlarını yer değiştirir. | Patlamak üzere olan bombayı çalmak veya *Kalkan*'ı rakibe atmak için ana taktik kartı. |
| **Bak** | 2 | Bilgi | Bir gizli durum kartına yalnızca sen bakarsın. | Risk almadan bilgi toplama. |
| **Hırsız** | 2 | El Yönetimi | Seçtiğin rakibin elinden rastgele 1 kart çalarsın. | Rakibin *Toplu Hasar* veya *Yerine Çek* gibi kritik kartlarını bozma. |
| **Kaydır** | 2 | Manipülasyon | Masadaki tüm durum kartları (boş slotlar dahil) saat yönünde 1 kişi kayar. | 3–6 kişide masadaki tüm planları karıştırır. |
| **Sustur** | 3 | Manipülasyon | Seçtiğin bir durum kartını 1 tam tur boyunca devre dışı bırakır. | *Fedai*, *Kalkan* veya *Saatli Bomba* gibi kartları yok etmeden geçici olarak durdurur. |
| **Kaotik Dönüşüm** | 2 | Manipülasyon | Masadaki bir durum kartını çöpe atar; desteden çıkan ilk durum kartını aynı slota gizli olarak koyar. | Hem tehlikeli bir kartı temizler hem de masaya bilinmeyen yeni bir blöf/risk sokar. |
| **Kopyala** | 2 | Kopya | Çöp yığınındaki en son oynanan Hamle Kartının etkisini aynen kopyalar. | Kritik bir *Takas*, *Yok Et* veya *Toplu Hasar* hamlesini anında tekrarlayarak tempo kazandırır. |
| **Sorgu** | 2 | Bilgi | Bir gizli durum kartının türünü tahmin et. Doğruysa kart yok olur ve sahibi +1 can alır; yanlışsa sen +1 can alırsın. | Blöf okuma ödülü: doğru tahminle hem gizli tehdidi siler hem rakibi ölümden uzaklaştırırsın; yanılırsan kendi canın artar. |
| **Kışkırt** | 2 | Saldırı | Seçtiğin rakip ya sana 1 hasar verir ya da elinden 2 kart atar (elinde 2 kart yoksa hasar vermek zorundadır). | Rakibi zor bir ikileme sokar: ya sana istediğin 1 hasarı verir ya da el avantajından vazgeçer. |

---

## 2. Durum Kartları (28 Kart)

| Kart | Adet | Yerleştirme | Açık Etki (Güçlü) | Gizli Etki (Zayıf) |
|---|---:|---|---|---|
| **Fedai** | 3 | Sadece kendi önüne | Seçtiğin oyuncu ölecekse, kaç canın olursa olsun **onun yerine sen ölürsün** (sen kazanırsın). | Seçtiğin oyuncu ölecekse son hasarını sen alırsın; **yalnızca bu hasarla canın 0'a düşerse** ölürsün. |
| **Kefil** | 3 | Sadece kendi önüne | Seçtiğin oyuncunun alacağı bir sonraki hasarı **+1 ekstra hasarla** sen alırsın (tek seferlik). | Seçtiğin oyuncunun alacağı bir sonraki hasarı aynen sen alırsın (tek seferlik). |
| **Saatli Bomba** | 3 | Sadece kendi önüne | 2 tur sonra patlar, sahibine **4 hasar** (anında ölüm) verir. | 2 tur sonra patlar, sahibine **3 hasar** verir. |
| **Paratoner** | 3 | Sadece kendi önüne | Masada herhangi birine oynanan bir sonraki tekil hasar **+1 ekstra hasarla** sana yönlenir (tek seferlik). | Masada herhangi birine oynanan bir sonraki tekil hasar aynen sana yönlenir (tek seferlik). |
| **Tuzak** | 3 | Kendine / Rakibe | Sahibine atılan tekil hasar saldırgana geri döner **ve Tuzak sahibi +1 can kazanır** (tek seferlik). | Sahibine atılan tekil hasar saldırgana geri döner (tek seferlik). |
| **Kalkan Duvarı** | 3 | Kendine / Rakibe | Sahibine gelecek **2** ayrı hasar olayını engeller. | Sahibine gelecek **1** hasar olayını engeller. |
| **Sahte** | 4 | Kendine / Rakibe | *(Açık oynanmaz)* | Hiçbir etkisi yoktur; blöf yapmak ve slot işgal etmek için kullanılır. |
| **Vadeli Çekim** | 2 | Sadece kendi önüne | 1 tur sonra açılıp çöpe gider, sahibine **3 kart** çektirir. | 1 tur sonra açılıp çöpe gider, sahibine **2 kart** çektirir. |
| **İkiz** | 2 | Sadece kendi önüne | Seçtiğin hedef hasar aldığında sen de **aynı miktarda hasar** alırsın (tek seferlik). | Seçtiğin hedef hasar aldığında sen **1 hasar** alırsın (tek seferlik). |
| **Bumerang** | 2 | Sadece kendi önüne | Bir saldırı kartı oynadığında kendine **2 hasar** alırsın; *Şifa* oynarsan kendine de **+1 can** alırsın (tek seferlik). | Bir saldırı kartı oynadığında kendine **1 hasar** alırsın (tek seferlik). |

---

## 3. Etkileşim Notları
- **Saatli Bomba + Sustur:** Susturulduğu tur bomba sayacı ilerlemez.
- **Saatli Bomba + Takas / Kaydır:** Bomba başka oyuncuya geçerse sayacı kaldığı yerden devam eder.
- **Saatli Bomba + Gizli Oynama:** Gizli oynanan bombanın sayacını yalnızca sahibi görür.
- **Tuzak + Rakip Slotu:** Rakibin önüne *Tuzak* koyup **bir sonraki turunda** ona *Hasar* oynayarak hasarı kendi üzerine sektirmek geçerli bir kombodur (*Hazırlık Kuralı* nedeniyle aynı tur çalışmaz).
- **Vadeli Çekim + Sustur / Takas:** Susturulduğu tur sayaç ilerlemez; başka oyuncuya geçerse yeni sahibi açıldığında kartları çeker.
- **Kaotik Dönüşüm:** Seçilen durum kartını çöpe atar ve desteden çıkan ilk durum kartını aynı slota gizli olarak yerleştirir (yeni kart standart hazırlık kuralına tabidir).
- **Kopyala:** Çöp yığınındaki en son oynanan Hamle Kartının etkisini kopyalar; henüz oynanmış geçerli bir Hamle Kartı yoksa kopyalanamaz.
- **Sorgu:** Yalnızca gizli durum kartlarını hedef alabilir; doğru tahminde kart çöpe gider ve sahibi +1 can kazanır, yanlış tahminde kart yerinde kalır ve *Sorgu*'yu oynayan oyuncu +1 can kazanır.
- **Kışkırt:** Hedef rakibin elinde 2'den az kart varsa atma seçeneği kapanır ve oynayana 1 hasar vermek zorundadır.
- **İkiz:** Seçilen hedef gerçekten hasar aldığında tetiklenir (tek seferlik); *Takas* veya *Kaydır* ile el değiştirirse seçilmiş hedefini korur.
- **Bumerang:** Hazır durumdayken sahibi bir saldırı kartı oynadığında (açıkta 2, gizlide 1 hasar) veya açık *Bumerang* varken *Şifa* oynadığında (+1 can) tek seferlik tetiklenip çöpe gider.

---

## 4. Kahramanlar (7 Kahraman)

Kahraman modu açıkken her oyuncu elde 1 kahraman seçer:

| Kahraman | Unvan | Tür | Kullanım Limiti | Yetenek |
|---|---|---|---|---|
| **Koruyucu** | Kalkan Ustası | Aktif | Elde 1 | Seçtiğin oyuncunun önüne gelecek ilk hasarı engelleyen gizli bir kalkan bariyeri kurar (durum slotunu işgal etmez). |
| **İllüzyonist** | Blöf Sihirbazı | Aktif | Elde 2 | Hedefsiz 7 durum kartından (*Saatli Bomba, Paratoner, Vadeli Çekim, Bumerang, Kalkan Duvarı, Tuzak, Sahte*) rastgele 2 farklı olasılık görürsün; ikisinden biri gerçek olan gizli kartı durum hakkı harcamadan kendinin veya rakibin boş bir slotuna yerleştirirsin (hangisinin gerçek olduğunu sen bile kesin bilmezsin). |
| **Dilekçi** | Kader Kaşifi | Aktif | Elde 1 | Elinden 1 kartı desteye karıştırır; destenin üstündeki 3 karta bakıp 1'ini seçerek eline alırsın. |
| **İstifçi** | Kart Koleksiyoncusu | Pasif | Pasif (Elde 2) | El limitin 5 yerine 6 olur. Turunda Durum veya Hamle hakkından en az birini kullanmazsan tur sonunda +1 kart çekersin (elde en fazla 2 kez). |
| **Doktor** | Ters Şifacı | Aktif | Elde 1 | Kendine +1 Can (Şifa) basma bedeliyle bu tur fazladan 1 Hamle Kartı oynayabilirsin. |
| **Çöpçü** | Hurdacı | Aktif | Elde 1 | Çöp yığınındaki son 3 karttan 1'ini elinden kart atmadan direkt eline alırsın. |
| **Diplomat** | Arabulucu | Aktif | Elde 1 | Hamle hakkı harcamadan masadaki iki oyuncunun durum slotlarını yer değiştirirsin. |

---

## 5. Denge Değişiklikleri (v0.3 → v0.5)

### v0.5 — 4 Can Dengesi (Güncel)
| Sorun | Değişiklik | Gerekçe |
|---|---|---|
| 3 canda oyunların %50–68'i deste bitmesiyle bitiyor; 5 canda ise oyun uzuyor veya *Toplu Hasar* (%37) baskınlaşıyordu. | Başlangıç/maksimum can **4**, hasar tavanı **3** (açık *Saatli Bomba* hariç). | Hem 1. turda bitiş sıfırlandı (%0–0.3) hem de tüm kart tipleri aktifleşti. |
| Tekil hasar komboları 4 canda zayıf kalıyordu; 6 kişide *Saatli Bomba* ve *Paratoner* çok nadir görülüyordu. | *Hasar* **2 hasar (4 adet)**, *Çifte Hasar* **3 hasar (2 adet)**, *Saatli Bomba* **4/3 hasar (3 adet)**, *Paratoner* **3 adet**, *Yok Et* **4 adet**. | Kombolar anlamlı hasar vurur; kalabalık masada durum kartları nefes alır. |
| *Toplu Hasar* 2 hasarlıyken baskınlaşıyor, 2 adet 1 hasarlıyken oyun yavaşlıyordu. | *Toplu Hasar* **1 hasar (3 adet)**, *Şifa* **+1 can (en fazla 4)**, *Tuzak* açıkta **+1 can**. | *Toplu Hasar* %15–22 bandında dengelendi; 3–6 kişide 7–14 turluk ideal tempo yakalandı. |
| Slot doluyken *Yok Et / Takas* çekilemezse oyuncu kilitlenip pas geçiyordu. | **Kendi Slotunu Kaldırma:** 1 Durum Kartı hakkı, önündeki kartı çöpe atmak için kullanılabilir. | Kilitlenme çözüldü, "deste bitti" oranı 10–14 puan düştü, durum kartları canlandı. |

### v0.3 — Temel Kural Düzeltmeleri (Korunuyor)
| Sorun | Değişiklik | Gerekçe |
|---|---|---|
| Durum kartı + hasar aynı turda oynanınca karşı hamle imkânsızdı (ör. *Tuzak* + *Hasar*). | **Hazırlık Kuralı:** Durum kartı, yerleştirildiği tur tetiklenemez. | Açık/gizli seçimi gerçek bir risk/ödül kararı oldu; masaya 1 tur tepki süresi tanındı. |
| Tek turda tam candan kazanma komboları vardı. | **Hasar Tavanı:** Tek olayda en fazla 3 can kaybı (açık *Saatli Bomba* hariç). | En hızlı galibiyet en az 2 hamle sürer; kombolar güçlü kalır ama oyunu tek hamlede bitirmez. |
| *Kefil* kalıcıydı; diğer yönlendirme kartları (*Paratoner, Tuzak*) tek seferlikti. | *Kefil* artık **tek seferlik**. | Kalıcı ve +1'li yönlendirme diğer durum kartlarını gölgede bırakıyordu. |
| *Fedai* (açık) can fark etmeksizin galibiyet çalıyor ve destedeki en kalabalık durum kartıydı (4). | *Fedai* **4 → 3**, *Sahte* **3 → 4**. | Galibiyet çalma kartları azaldı; blöf ve slot işgali güçlendi. |
| *Kalkan* (gizli) "1 hasar" ifadesi belirsizdi; aynı anda ölümde sırası olan oyuncu ölmediyse kazanan tanımsızdı. | *Kalkan* hasar **olayını** sayar; aynı anda ölümde sırası olan ölmediyse saat yönünde ilk ölen kazanır. | Kural boşlukları kapatıldı (deste bitmesi dahil). |

---

## 6. Yedek / İleride Değerlendirilebilecek Kart Fikirleri
Taslak sürecinde konuşulan ama ana 77 kartlık desteye henüz alınmayan fikirler (genişleme paketi veya denge testi sonrası değerlendirilebilir):

- **Kilitle (Hamle):** Bir slotu 2 tur boyunca değiştirilemez yapar.
- **Karıştır (Hamle):** Masadaki tüm durum kartlarını toplayıp rastgele yeniden dağıtır.
- **Ters Etki (Hamle):** 1 tam tur boyunca Hasar kartları can verir, Şifa kartları hasar verir.
- **Hızlandır / Tetikle (Hamle):** Bir durum kartını beklemeden tetikler (ör. Saatli Bomba sayacını 1 tur öne alır).
- **Gizle / Ört (Hamle):** Açık bir durum kartını tekrar kapatır.
- **Güçlendir (Hamle):** Seçilen durum kartının bir sonraki etkisini güçlendirir.
