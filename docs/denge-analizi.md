# Denge Simülasyon Raporu (v0.7 — 77 Kart & 7 Kahraman)

Her oyuncu sayısı ve kural seti için **2000** oyun, botlar tek hamlelik ileri bakışla oynar (bkz. `tools/simulasyon.py`). Bu rapor betik tarafından üretilmiştir.

## Özet

| Oyuncu | Kural | Adillik* | Maks. koltuk sapması | Ort. hamle | Ort. tur | Medyan | P10–P90 | 1. turda biten % | Karıştırma % (ort.) | Zaman aşımı |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | 77 kart (Kahramansız) | %94.1 | ±5.9 puan (±2.1) | 30.8 | 10.6 | 10 | 4–17 | %0.0 | %13.1 (0.13) | 0 |
| 3 | 77 kart (Kahramanlı) | %92.9 | ±7.1 puan (±2.1) | 31.2 | 10.7 | 10 | 4–17 | %0.0 | %14.9 (0.15) | 0 |
| 4 | 77 kart (Kahramansız) | %91.7 | ±8.3 puan (±1.9) | 34.0 | 8.8 | 9 | 4–13 | %0.1 | %28.4 (0.28) | 0 |
| 4 | 77 kart (Kahramanlı) | %92.8 | ±6.9 puan (±1.9) | 34.1 | 8.9 | 9 | 4–13 | %0.3 | %30.1 (0.30) | 0 |
| 5 | 77 kart (Kahramansız) | %93.3 | ±6.7 puan (±1.8) | 37.0 | 7.8 | 8 | 4–10 | %0.1 | %49.0 (0.49) | 0 |
| 5 | 77 kart (Kahramanlı) | %93.8 | ±5.9 puan (±1.8) | 37.2 | 7.8 | 8 | 4–10 | %0.1 | %51.6 (0.52) | 0 |
| 6 | 77 kart (Kahramansız) | %92.8 | ±7.2 puan (±1.6) | 38.3 | 6.8 | 7 | 4–9 | %0.1 | %65.3 (0.67) | 0 |
| 6 | 77 kart (Kahramanlı) | %93.7 | ±6.3 puan (±1.6) | 38.6 | 6.8 | 7 | 4–9 | %0.3 | %68.2 (0.70) | 0 |

\* Adillik = 100 × (1 − toplam sapma/2). %100 = her koltuk tam eşit kazanır. Koltuk 1 oyuna ilk başlayandır.

## Kahraman Bazlı Kazanma Oranları

| Oyuncu | Adil oran | Koruyucu | İllüzyonist | Dilekçi | İstifçi | Doktor | Çöpçü | Diplomat |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | %33.3 | %33.7 (+0.3p, 1.01x) | %34.6 (+1.3p, 1.04x) | %34.9 (+1.6p, 1.05x) | %35.0 (+1.6p, 1.05x) | %33.0 (-0.4p, 0.99x) | %30.1 (-3.2p, 0.90x) | %32.2 (-1.1p, 0.97x) |
| 4 | %25.0 | %25.9 (+0.9p, 1.04x) | %23.3 (-1.7p, 0.93x) | %23.7 (-1.3p, 0.95x) | %27.8 (+2.8p, 1.11x) | %27.7 (+2.7p, 1.11x) | %22.6 (-2.4p, 0.90x) | %23.9 (-1.1p, 0.95x) |
| 5 | %20.0 | %19.4 (-0.6p, 0.97x) | %21.7 (+1.7p, 1.09x) | %19.6 (-0.4p, 0.98x) | %22.0 (+2.0p, 1.10x) | %18.3 (-1.7p, 0.92x) | %19.7 (-0.3p, 0.98x) | %19.2 (-0.8p, 0.96x) |
| 6 | %16.7 | %16.4 (-0.3p, 0.98x) | %16.4 (-0.2p, 0.99x) | %17.9 (+1.3p, 1.08x) | %16.8 (+0.1p, 1.01x) | %16.3 (-0.4p, 0.98x) | %17.4 (+0.7p, 1.04x) | %15.3 (-1.4p, 0.92x) |

### Kahraman Genel Özeti (3–6 Oyuncu Ortalaması)

| Kahraman | Toplam seçim | Toplam galibiyet | Ort. Göreli Güç (1.00x = adil) | Ort. Sapma (puan) |
|---|---:|---:|---:|---:|
| Koruyucu | 5070 | 1122 | **1.00x** | +0.08 puan |
| İllüzyonist | 5157 | 1164 | **1.01x** | +0.28 puan |
| Dilekçi | 4992 | 1122 | **1.01x** | +0.28 puan |
| İstifçi | 5143 | 1220 | **1.07x** | +1.67 puan |
| Doktor | 5218 | 1158 | **1.00x** | +0.06 puan |
| Çöpçü | 5257 | 1119 | **0.96x** | -1.30 puan |
| Diplomat | 5163 | 1095 | **0.95x** | -1.10 puan |

## Koltuk bazında kazanma oranı

| Oyuncu | Kural | K1 | K2 | K3 | K4 | K5 | K6 |
|---:|---|---:|---:|---:|---:|---:|---:|
| 3 | 77 kart (Kahramansız) | %27.4 | %33.6 | %39.0 | – | – | – |
| 3 | 77 kart (Kahramanlı) | %27.1 | %32.5 | %40.4 | – | – | – |
| 4 | 77 kart (Kahramansız) | %16.7 | %25.4 | %29.0 | %28.8 | – | – |
| 4 | 77 kart (Kahramanlı) | %18.1 | %24.6 | %30.0 | %27.3 | – | – |
| 5 | 77 kart (Kahramansız) | %13.4 | %20.2 | %22.5 | %21.9 | %22.0 | – |
| 5 | 77 kart (Kahramanlı) | %14.1 | %19.7 | %23.0 | %22.2 | %20.9 | – |
| 6 | 77 kart (Kahramansız) | %9.4 | %17.0 | %18.3 | %17.3 | %19.7 | %18.3 |
| 6 | 77 kart (Kahramanlı) | %10.4 | %16.7 | %18.1 | %18.4 | %18.4 | %17.9 |

## Çoklu el lobisi (10'ar oyunluk seriler, önceki kazanan K1 başlar)

| Oyuncu | Kural | Lobi adilliği | Üst üste kazanma (adil) | O1 | O2 | O3 | O4 | O5 | O6 |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | 77 kart (Kahramansız) | %98.2 | %27.3 (%33.3) | %35.1 | %31.9 | %33.0 | – | – | – |
| 3 | 77 kart (Kahramanlı) | %99.0 | %27.1 (%33.3) | %32.3 | %33.6 | %34.2 | – | – | – |
| 4 | 77 kart (Kahramansız) | %98.3 | %16.1 (%25.0) | %23.3 | %25.1 | %26.4 | %25.2 | – | – |
| 4 | 77 kart (Kahramanlı) | %99.0 | %17.8 (%25.0) | %25.1 | %23.9 | %25.7 | %25.2 | – | – |
| 5 | 77 kart (Kahramansız) | %98.8 | %13.3 (%20.0) | %19.3 | %20.9 | %19.7 | %19.8 | %20.3 | – |
| 5 | 77 kart (Kahramanlı) | %97.7 | %14.7 (%20.0) | %18.9 | %20.3 | %21.4 | %18.9 | %20.5 | – |
| 6 | 77 kart (Kahramansız) | %97.6 | %9.8 (%16.7) | %16.2 | %17.2 | %18.3 | %16.9 | %14.9 | %16.4 |
| 6 | 77 kart (Kahramanlı) | %98.3 | %10.4 (%16.7) | %16.4 | %17.2 | %16.2 | %17.8 | %15.9 | %16.4 |

## Oyunu bitiren neden (%)

| Oyuncu | Kural | Saatli Bomba | Toplu Hasar | Fedai | Kefil | İkiz | Bumerang | Paratoner | Tuzak (yansıma) | Hasar (doğrudan) | Çifte Hasar | Kışkırt | Deste bitti | Zaman aşımı |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | 77 kart (Kahramansız) | 13.8 | 21.9 | 18.5 | 11.6 | 3.6 | 8.7 | 9.2 | 2.6 | 0.5 | 0.8 | 0.3 | 8.6 | 0.0 |
| 3 | 77 kart (Kahramanlı) | 12.8 | 22.6 | 18.3 | 11.2 | 3.1 | 8.9 | 9.6 | 3.2 | 0.6 | 0.4 | 0.0 | 9.3 | 0.0 |
| 4 | 77 kart (Kahramansız) | 6.8 | 24.2 | 12.0 | 8.2 | 3.5 | 9.8 | 9.8 | 4.8 | 0.2 | 0.3 | 0.8 | 19.5 | 0.0 |
| 4 | 77 kart (Kahramanlı) | 6.2 | 22.0 | 13.4 | 9.6 | 3.1 | 9.9 | 9.1 | 5.4 | 0.3 | 0.2 | 0.6 | 20.2 | 0.0 |
| 5 | 77 kart (Kahramansız) | 2.8 | 21.4 | 10.2 | 8.1 | 3.8 | 8.8 | 7.1 | 5.8 | 0.2 | 0.3 | 0.6 | 31.0 | 0.0 |
| 5 | 77 kart (Kahramanlı) | 3.5 | 21.4 | 9.7 | 7.0 | 3.1 | 9.3 | 6.5 | 4.7 | 0.2 | 0.3 | 0.6 | 33.6 | 0.0 |
| 6 | 77 kart (Kahramansız) | 1.0 | 21.6 | 6.5 | 7.0 | 2.3 | 7.8 | 4.6 | 4.7 | 0.1 | 0.2 | 0.9 | 43.3 | 0.0 |
| 6 | 77 kart (Kahramanlı) | 1.4 | 18.7 | 7.8 | 5.9 | 3.0 | 9.9 | 5.5 | 4.8 | 0.1 | 0.2 | 0.7 | 42.0 | 0.0 |
