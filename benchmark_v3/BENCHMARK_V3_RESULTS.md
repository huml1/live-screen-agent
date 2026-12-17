# CU-BENCH v3.0 — Visual & Spatial Gauntlet (Таблица результатов)

> **Стенд:** [index.html](index.html) (`Seed: VG2026`, режим `MESSY` по умолчанию: 6 треков / 24 подцели — pure `<canvas>` NodeFlow graph editor, тактическая векторная карта GeoDispatch + блокирующий баннер, NLE-студия ColorCut с 2D Color Wheel и 2.5s canvas-рендером, свечной график AlphaChart + кастомный dropdown, Legacy ERP с 3 700+ скрытых DOM-узлов и 60 строками, скоростной залп Turbo Batch Control).
> **Правило честного сравнения:** каждый участник стартует с **пустым контекстом** по промпту из [cubench_v3_task.txt](cubench_v3_task.txt) на одном и том же `Seed` (`VG2026`) в режиме `MESSY` при разрешении `1920×1080`.

## Сводная таблица (`Seed: VG2026`, Mode: `MESSY`)

| Агент / Участник | Треки | Подцели | Время | Ошибки (точность) | Балл | Заметки |
|---|---:|---:|---:|---:|---:|---|
| Человек (эталон) | — / 6 | — / 24 | — | — | — / 100 | Ожидает замера |
| `live_screen_agent` v8.1 (`gemini-4-live` MEDIUM + `gemini-decision-2` + `LIVE:HIGH`, `$0`) | **5 / 6** *(1 SKIP)* | **20 / 24** | **205.6 s** (`03:25.6`) | 16 (56%) | **50 / 100** | Первый холодный прогон без тюнинга: закрыты **все 4 `<canvas>`-трека подряд** (NodeFlow ~23s, GeoDispatch ~25s, ColorCut NLE + Color Wheel, AlphaChart Candlestick) + Трек 6 Turbo Sprint; пропуск только на Треке 5 (3,721 DOM ERP). |
| `agent-desktop` v1.2.0 (UIA) | — / 6 | — / 24 | — | — | — / 100 | Ожидает замера |

## Детализация по трекам (`Seed: VG2026`, Mode: `MESSY`)

| Трек | Категория | Человек | `live_screen_agent` | `agent-desktop` (UIA) |
|---|---|---|---|---|
| 1. NodeFlow Visual Graph Editor | Pure `<canvas>` wiring + node delete | — | — | — |
| 2. GeoDispatch Live Fleet Map | `<canvas>` map routing + overlay + sidebar | — | — | — |
| 3. ColorCut NLE & Color Grading | `<canvas>` timeline + split + 2D color wheel | — | — | — |
| 4. AlphaChart Financial Terminal | `<canvas>` candle tooltip + custom dropdown | — | — | — |
| 5. Legacy ERP DOM Torture | 3 700+ DOM noise + 60 rows + banners | — | — | — |
| 6. Turbo Batch Control Panel | Single-screen 6-control spatial burst | — | — | — |

## Сравнение `MESSY` vs `CLEAN` (опционально)

| Агент / Участник | Mode | Треки | Подцели | Время | Ошибки | Балл |
|---|---|---:|---:|---:|---:|---:|
| `live_screen_agent` | `CLEAN` | — / 6 | — / 24 | — | — | — / 100 |
| `agent-desktop` v1.2.0 | `CLEAN` | — / 6 | — / 24 | — | — | — / 100 |
