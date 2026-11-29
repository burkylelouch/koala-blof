# Denge Simülasyon Raporu

Her oyuncu sayısı ve kural seti için **1000** oyun, botlar tek hamlelik ileri bakışla oynar (bkz. `tools/simulasyon.py`). Bu rapor betik tarafından üretilmiştir.

## Özet

| Oyuncu | Kural | Adillik* | Maks. koltuk sapması | Ort. tur (tur=herkes 1 hamle) | Medyan | P10–P90 | 1. turda biten % | Zaman aşımı |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 3 | v0.5 (kaldırma yok) | %92.7 | ±7.3 puan (hata payı ±2.9) | 14.1 | 14 | 4–27 | %0.0 | 0 |
| 3 | v0.5 (kaldırma var) | %89.4 | ±10.6 puan (hata payı ±2.9) | 9.9 | 10 | 4–15 | %0.0 | 0 |
| 4 | v0.5 (kaldırma yok) | %92.6 | ±7.4 puan (hata payı ±2.7) | 11.5 | 11 | 5–20 | %0.1 | 0 |
| 4 | v0.5 (kaldırma var) | %89.4 | ±10.6 puan (hata payı ±2.7) | 8.8 | 9 | 4–12 | %0.1 | 0 |
| 5 | v0.5 (kaldırma yok) | %93.0 | ±5.9 puan (hata payı ±2.5) | 8.9 | 8 | 4–15 | %0.3 | 0 |
| 5 | v0.5 (kaldırma var) | %91.4 | ±8.3 puan (hata payı ±2.5) | 7.5 | 8 | 4–10 | %0.2 | 0 |
| 6 | v0.5 (kaldırma yok) | %93.6 | ±5.7 puan (hata payı ±2.3) | 7.4 | 6 | 5–11 | %0.3 | 0 |
| 6 | v0.5 (kaldırma var) | %91.7 | ±7.7 puan (hata payı ±2.3) | 6.6 | 6 | 4–10 | %0.0 | 0 |

\* Adillik = 100 × (1 − toplam sapma/2). %100 = her koltuk tam eşit kazanır. Koltuk 1 oyuna ilk başlayandır.

## Koltuk bazında kazanma oranı

| Oyuncu | Kural | K1 | K2 | K3 | K4 | K5 | K6 |
|---:|---|---:|---:|---:|---:|---:|---:|
| 3 | v0.5 (kaldırma yok) | %29.4 | %30.0 | %40.6 | – | – | – |
| 3 | v0.5 (kaldırma var) | %22.7 | %35.1 | %42.2 | – | – | – |
| 4 | v0.5 (kaldırma yok) | %17.6 | %27.4 | %26.7 | %28.3 | – | – |
| 4 | v0.5 (kaldırma var) | %14.4 | %26.2 | %30.9 | %28.5 | – | – |
| 5 | v0.5 (kaldırma yok) | %14.1 | %21.2 | %22.4 | %23.4 | %18.9 | – |
| 5 | v0.5 (kaldırma var) | %11.7 | %19.7 | %24.2 | %21.7 | %22.7 | – |
| 6 | v0.5 (kaldırma yok) | %11.0 | %16.5 | %17.4 | %18.8 | %16.1 | %20.2 |
| 6 | v0.5 (kaldırma var) | %9.0 | %16.0 | %18.5 | %19.0 | %17.0 | %20.5 |

## Çoklu el lobisi (10'ar oyunluk seriler, önceki kazanan K1 başlar)

| Oyuncu | Kural | Lobi adilliği | Üst üste kazanma (adil) | O1 | O2 | O3 | O4 | O5 | O6 |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | v0.5 (kaldırma yok) | %97.9 | %29.4 (%33.3) | %33.9 | %31.2 | %34.9 | – | – | – |
| 3 | v0.5 (kaldırma var) | %97.9 | %22.3 (%33.3) | %33.7 | %31.2 | %35.1 | – | – | – |
| 4 | v0.5 (kaldırma yok) | %98.2 | %16.9 (%25.0) | %25.2 | %23.8 | %26.6 | %24.4 | – | – |
| 4 | v0.5 (kaldırma var) | %97.5 | %14.6 (%25.0) | %22.5 | %25.4 | %25.3 | %26.8 | – | – |
| 5 | v0.5 (kaldırma yok) | %97.5 | %14.3 (%20.0) | %17.5 | %21.1 | %20.3 | %21.0 | %20.1 | – |
| 5 | v0.5 (kaldırma var) | %97.1 | %12.1 (%20.0) | %18.5 | %21.2 | %21.0 | %20.7 | %18.6 | – |
| 6 | v0.5 (kaldırma yok) | %98.3 | %11.3 (%16.7) | %15.6 | %17.2 | %17.0 | %16.8 | %16.0 | %17.4 |
| 6 | v0.5 (kaldırma var) | %97.3 | %9.2 (%16.7) | %15.1 | %16.8 | %18.0 | %16.4 | %15.8 | %17.9 |

## Oyunu bitiren neden (%)

| Oyuncu | Kural | Saatli Bomba | Toplu Hasar | Fedai | Kefil | Paratoner | Tuzak (yansıma) | Hasar (doğrudan) | Çifte Hasar | Deste bitti | Zaman aşımı |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | v0.5 (kaldırma yok) | 18.0 | 14.3 | 15.2 | 5.2 | 8.0 | 11.7 | 0.0 | 0.0 | 27.6 | 0.0 |
| 3 | v0.5 (kaldırma var) | 18.3 | 17.0 | 22.0 | 11.2 | 14.7 | 3.2 | 0.0 | 0.0 | 13.6 | 0.0 |
| 4 | v0.5 (kaldırma yok) | 6.4 | 21.4 | 7.2 | 4.3 | 5.9 | 12.4 | 0.0 | 0.0 | 42.4 | 0.0 |
| 4 | v0.5 (kaldırma var) | 9.1 | 16.8 | 14.3 | 11.8 | 11.6 | 4.8 | 0.0 | 0.0 | 31.6 | 0.0 |
| 5 | v0.5 (kaldırma yok) | 2.1 | 19.2 | 5.2 | 4.8 | 5.4 | 8.6 | 0.0 | 0.0 | 54.7 | 0.0 |
| 5 | v0.5 (kaldırma var) | 2.7 | 18.2 | 11.3 | 8.2 | 9.6 | 5.0 | 0.0 | 0.0 | 45.0 | 0.0 |
| 6 | v0.5 (kaldırma yok) | 1.1 | 21.0 | 1.8 | 2.2 | 3.7 | 10.3 | 0.0 | 0.0 | 59.9 | 0.0 |
| 6 | v0.5 (kaldırma var) | 1.5 | 20.7 | 7.4 | 8.1 | 5.9 | 6.3 | 0.0 | 0.0 | 50.1 | 0.0 |
