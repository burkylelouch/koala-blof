# Tema, Sanat Yönetimi ve Kart Kostüm Rehberi

Bu doküman, oyunun **tatlı, pastel ve masalsı koala** görsel kimliğini ve 27 benzersiz kartın (mevcut 20 kart görseli + görsel bekleyen 7 yeni kart) illüstrasyon brief'lerini tanımlar.

---

## 1. Genel Konsept ve Ton

- **Ana Tema:** Sevimli ama şapşal ve abartılı tepkiler veren koalaların birbirine komik blöfler yaptığı **karikatür / çizgi film komedisi** dünyası.
- **Referans Sanat Dili:** **Exploding Kittens 2** tarzı modern dijital kart oyunu illüstrasyonu.
- **Görsel Stil Kuralları:**
  - **Kalın, temiz siyah kontur çizgileri** (bold hand-drawn comic ink outlines — suluboya/yumuşak boyama yok).
  - **Canlı, düz cel-shaded renkler** ve yüksek kontrastlı arka planlar (çizgi roman ışınları, sade renkli zeminler, net okunabilirlik).
  - **Tatlı ama komik/abartılı ("derpy") oranlar:** Tombul yuvarlak koala gövdesi, minik patiler, kocaman ifadeli gözler (panik, sinsi, aşırı ciddi, şapşal ifadeler).
  - Küçük kart boyutunda bile tek bakışta okunan güçlü silüetler.
- **Özel Blöf Kuralı (`Sahte` Kartı):**
  - **`Sahte` kartında kesinlikle koala veya başka bir karakter bulunmaz.**
  - Aynı kalın çizgili çizgi film tarzında tamamen boş, komik derecede sakin bir alan (boş bir okaliptüs dalı / boş yastık, rüzgârda tek bir yaprak) yer alır.

---

## 2. Kart Çerçeve ve Renk Kodlaması

| Kart Kategorisi | Çerçeve Rengi (Canlı Pop) | Örnek Ton |
|---|---|---|
| **Saldırı (Hamle)** | Canlı Mercan / Kırmızı-Turuncu | `#FF6B5B` |
| **Sabotaj & Tepki (Hamle)** | Parlak Nane / Turkuaz | `#4FD1A5` |
| **El Yönetimi & Bilgi (Hamle)** | Canlı Güneş Sarısı | `#FFD15C` |
| **Manipülasyon (Hamle)** | Canlı Mor / Lavanta | `#A87FFB` |
| **Durum Kartları (Yer)** | Parlak Gökyüzü / Okaliptüs Mavisi | `#56B4E9` |
| **Sahte (Blöf Durum Kartı)** | Krem / Boş Kart Grisi | `#D9D4C7` |

---

## 3. Kart Bazlı Koala Kostüm ve Sahne Rehberi (27 Benzersiz Kart)

> **Görsel Varlık Durumu:** Mevcut 20 kart görseline (`assets/cards/*.jpg`) kesinlikle dokunulmaz. Yeni eklenen 7 kart (`kaotik_donusum`, `kopyala`, `sorgu`, `kiskirt`, `vadeli_cekim`, `ikiz`, `bumerang`) için görseller kullanıcı tarafından sağlanana kadar `data/kartlar.json` içinde `art_path: null` ve `src/cards.ts` içinde `img: ""` olarak yer alır.

### A. Hamle Kartları (17 Kart)

| ID | Kart Adı | Koala Kostümü ve Aksesuarları | Sahne / Poz |
|---|---|---|---|
| `hasar` | **Hasar** | Kırmızı saç bandı ve dev yumuşak boks eldivenleri giymiş minik dövüşçü koala | Şirin ama kararlı bir bakışla ileri doğru yumruk savuruyor, etrafta minik yıldızlar. |
| `cifte_hasar` | **Çifte Hasar** | İki elinde sünger çekiç/boks eldiveni, kafasında ikili şimşekli bandana takan hiperaktif koala | Havaya sıçrayıp çift vuruş yapmaya hazırlanıyor, parlak pastel şimşek kıvılcımları. |
| `toplu_hasar` | **Toplu Hasar** | Sarı yağmurluk, pilot gözlüğü ve minik bulut şapkası giymiş şaşkın koala | Elindeki dev fırtına körüğünü / şemsiyeyi açmış, etrafa minik konfeti/yağmur dalgası yayıyor. |
| `sifa` | **Şifa** | Pastel beyaz-nane hemşire/şifacı önlüğü, minik hemşire kepi ve stetoskop takmış sevecen koala | Gülümseyerek pembe kalpli şifa iksiri ve sevimli yara bantları uzatıyor. |
| `kart_cek` | **Kart Çek** | Küçük bir kütüphaneci yeleği ve yuvarlak gözlük takmış meraklı koala | Kucağında pastel renkli parlayan kartlarla neşeyle yeni kart çekiyor. |
| `yerine_cek` | **Yerine Çek** | Sihirbaz şapkası, yıldızlı pelerin ve papyon giymiş hızlı koala | Bir elini "dur!" diye uzatıp diğer eliyle şapkadan parlayan iki kart çıkarıyor. |
| `ac` | **Aç** | Ekose dedektif paltosu, şapka ve el feneri/spot lambası tutan koala | Gizemli bir perdenin ucunu çekip parlak ışık tutarak sırrı ortaya çıkarıyor. |
| `yok_et` | **Yok Et** | Turuncu şantiye bareti, iş tulumu ve dev peluş yıkım tokmağı taşıyan koala | Gülümseyerek eski bir kartı neşeyle kırıp konfetiye dönüştürüyor. |
| `takas` | **Takas** | Çift renkli soytarı/jonglör yeleği ve şapkası giymiş muzip koala | İki parlayan kartı havada çevirerek yer değiştiriyor. |
| `bak` | **Bak** | Safari şapkası, minik dürbün ve büyüteç taşıyan gizli gözcü koala | Okaliptüs yapraklarının arasından tek gözüyle merakla ve sessizce gözetliyor. |
| `hirsiz` | **Hırsız** | Siyah-beyaz çizgili kazak, minik göz maskesi ve bere takmış yaramaz koala | Parmak ucunda yürüyerek arkasında sakladığı parlayan bir kartla sıvışıyor. |
| `kaydir` | **Kaydır** | Kondüktör şapkası, düdük ve yön tabelası taşıyan düzenli koala | Etrafta saat yönünde dönen pastel oklar arasında herkesi bir adım yana kaydırıyor. |
| `sustur` | **Sustur** | Kütüphane görevlisi hırkası, gözlük ve kulak tıkacı/puf yastık taşıyan sakin koala | Parmağını dudağına götürüp "şşşt!" işareti yapıyor, etrafta sönen ses baloncukları. |
| `kaotik_donusum` *(görsel bekleniyor)* | **Kaotik Dönüşüm** | Sarmal gözlüklü, laboratuvar önlüklü ve mor girdap portalı açan çılgın mucit koala | Etrafta uçuşan soru işaretleri arasında eski kartı mor portala atıp gizemli yeni bir kart çekiyor. |
| `kopyala` *(görsel bekleniyor)* | **Kopyala** | Altın çerçeveli sihirli el aynası tutan ve yansımasına göz kırpan oyuncu koala | Sihirli aynanın içinden aynı pozdaki ikinci bir koala patisi uzanıp hamleyi birebir taklit ediyor. |
| `sorgu` *(görsel bekleniyor)* | **Sorgu** | Trençkot, fötr şapka ve masa lambasıyla sorgu masasında oturan dedektif koala | Masanın üstündeki kapalı karta keskin lamba ışığı tutup tek kaşını kaldırarak sorgulayıcı bakıyor. |
| `kiskirt` *(görsel bekleniyor)* | **Kışkırt** | Kırmızı pelerin, megafon ve alaycı gülümsemeyle rakibini kışkırtan muzip koala | Bir elinde kırmızı pelerini sallayıp diğer eliyle megafondan "hadi vur bakalım!" der gibi meydan okuyor. |

### B. Durum Kartları (10 Kart)

| ID | Kart Adı | Koala Kostümü ve Aksesuarları | Sahne / Poz |
|---|---|---|---|
| `fedai` | **Fedai** | Şık siyah takım elbise, kırmızı kravat, koyu güneş gözlüğü ve kulaklık takmış korumacı koala | Kollarını açmış veya göğsünü siper etmiş, kahramanca öne atılmaya hazır. |
| `kefil` | **Kefil** | Şık yelek, papyon, monokl ve kolunda mühürlü sözleşme parşömeni taşıyan centilmen koala | "Bana yazın!" der gibi patisini uzatıp resmi bir imza atıyor. |
| `saatli_bomba` | **Saatli Bomba** | Tamirci gözlüğü, çizgili önlük ve eldiven giymiş telaşlı mucit koala | Kıvılcım saçan sevimli çalar saatli yuvarlak bir bombayı terleyerek kucağında tutuyor. |
| `paratoner` | **Paratoner** | Metalik pastel kask (üstünde minik yıldırım çubuğu), yalıtkan çizme ve pelerin giymiş koala | Gökyüzünden inen minik pastel yıldırımları gururla kendi kaskına çekiyor. |
| `tuzak` | **Tuzak** | Orman izcisi şapkası, fular ve elinde yaylı yay/trambolin mekanizması olan kurnaz koala | Yaprakların altına gizlediği sevimli bir zıplatma/geri sektirme tuzağının yanında sinsice gülümsüyor. |
| `kalkan_duvari` | **Kalkan Duvarı** | Pastel gümüş şövalye miğferi, pelerin ve üstünde okaliptüs armalı dev yuvarlak kalkan taşıyan koala | Kalkanının arkasından sadece kocaman sevimli gözleri ve kulakları görünüyor. |
| `sahte` | **Sahte (Blöf)** | **KOALA YOK!** | Tamamen boş, güneşli, huzurlu bir pastel okaliptüs dalı / boş piknik minderi; havada süzülen birkaç yaprak ve boşluk hissi. |
| `vadeli_cekim` *(görsel bekleniyor)* | **Vadeli Çekim** | Cep saati ve minik kum saati tutarak sabırla bekleyen pastel yelekli koala | Şirin bir bekleme bankında kum saatinin dolmasını izlerken arkasında parlayan kart destesi beliriyor. |
| `ikiz` *(görsel bekleniyor)* | **İkiz** | Birbirine parlak kurdele ve minik zincirle bağlı aynı kazağı giyen ikiz koala | Birbirinin hareketini birebir aynalayan iki şapşal koala aynı anda irkilerek birbirine bakıyor. |
| `bumerang` *(görsel bekleniyor)* | **Bumerang** | Avustralya safari şapkası ve sırt çantasıyla dönüp geri gelen ahşap bumerang fırlatan koala | Fırlattığı bumerang tam bir daire çizip kendi kafasının üstüne doğru dönerken panikle eğiliyor. |

---

## 4. Ortak Görsel Üretim (Prompt) Şablonu

Tüm kartlarda tutarlılık sağlamak için ortak stil kuralları:
- **Oran:** 3:4 dikey kart illüstrasyonu.
- **Teknik:** Pastel suluboya ve yumuşak kuru boya dokusu, çocuk kitabı / masalsı indie oyun illüstrasyonu (Cozy Storybook Illustration).
- **Yazısız:** Görsellerde metin, harf, sayı veya kart çerçevesi bulunmaz; çerçeve ve Türkçe metinler oyun motoru / UI katmanında bindirilir.
