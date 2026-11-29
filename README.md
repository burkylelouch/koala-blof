# Kart Oyunu Tasarım Projesi (Taslak)

**İlk ölenin kazandığı**, durum kartı manipülasyonu ve blöf odaklı, 3–6 oyunculu çevrimiçi (Steam) kart oyunu tasarım dokümantasyonu.

## Proje Yapısı

- [`docs/oyun-tasarimi.md`](docs/oyun-tasarimi.md) — Temel kurallar, tur akışı, açık/gizli mekaniği, öncelik sırası, Steam notları ve açık kararlar.
- [`docs/deste-ve-kartlar.md`](docs/deste-ve-kartlar.md) — 65 kartlık güncel deste (v0.5), açık/gizli kart dengeleri, kart etkileşimleri ve yedek kart fikirleri.
- [`docs/tema-ve-gorsel-tasarim.md`](docs/tema-ve-gorsel-tasarim.md) — Tatlı pastel koala konsepti, renk kodlaması ve 20 kartlık kostüm/sahne rehberi.
- [`docs/denge-analizi.md`](docs/denge-analizi.md) — 3–6 oyuncu için bot simülasyonu ile üretilen denge raporu.
- [`data/kartlar.json`](data/kartlar.json) — Destedeki tüm kartların yapılandırılmış (JSON) veri seti ve görsel meta verileri.
- [`tools/simulasyon.py`](tools/simulasyon.py) — 3–6 oyunculu denge ve lobi simülasyon betiği.
- [`assets/cards/`](assets/cards/) — Pastel masalsı koala kart illüstrasyonları.
- [`server/index.js`](server/index.js) & [`web/index.html`](web/index.html) — Sıfır bağımlılıklı **çevrimiçi çok oyunculu** (3–6 kişi, oda kodu + davet linki + bot desteği + sohbet) sunucu ve istemci.
- [`preview/oyun.html`](preview/oyun.html) — Botlara karşı oynanabilir, canlı feature/denge ayarlı tek oyunculu tarayıcı prototipi (v0.5).
- [`preview/kart-galerisi.html`](preview/kart-galerisi.html) — Kart tasarımlarını tarayıcıda incelemek için etkileşimli galeri.

## Kısa Özet (v0.5)

- **Oyuncu Sayısı:** 3–6
- **Başlangıç:** 4 can, 4 kart (el limiti 5)
- **Amaç:** 4 canını **ilk kaybeden** oyuncu kazanır
- **Tur Limiti:** Tur başına en fazla **1 Durum Kartı** + **1 Hamle Kartı** (saat yönünde; çoklu el lobilerinde önceki kazanan ilk başlar)
- **Deste Boyutu:** 65 kart (43 Hamle + 22 Durum)
