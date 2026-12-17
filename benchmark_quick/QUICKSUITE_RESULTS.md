# CU-BENCH QuickSuite (`Seed: QS2026`) — Head-to-Head Results

> **Suite:** [index.html](index.html) — 8 focused real-world desktop tasks designed around everyday speed & spatial interaction (Batch Form, Overlay Clearance, Kanban DnD, Marquee + Right-Click, `<canvas>` Node Graph, `<canvas>` Map Routing, `<canvas>` Chart Spike, 4,000-DOM Enterprise Table).
> **Fair Comparison Protocol:** Both agents started from empty context on the exact same `Seed: QS2026` in an isolated `1920×1080` Chrome `--app` window using the identical OSWorld-style external task prompt ([quicksuite_task.txt](quicksuite_task.txt)). Task 7's canvas tooltip price (`523.20`) is never in the DOM or prompt.

## Overall Summary (`Seed: QS2026`)

| Agent | Tasks Passed | Total Time | Canvas + 4K-DOM (T5–T8) | Final Score | API / CLI Calls | Notes |
|---|---:|---:|---:|---:|---:|---|
| 🏆 **`live_screen_agent` v8.2 Turbo** (`gemini-4-live` MEDIUM + `gemini-decision-2` OTK + `LIVE:HIGH` Twin, `$0` Free Tier) | **8 / 8** (`100%`) | **112.5 s** (`01:52.5`) | **24.1 s** | **69 / 100** | 41 frames + 4 `decision-2` + 2 Twin | **2.15× faster overall**, **6.03× faster on Tasks 5–8**, up to **14.0× faster on `<canvas>` Node Graph (`2.6 s` vs `36.49 s`)**! Decision-2 OTK caught 2 premature `done()` calls (`p=0.006`, `p=0.011`) to guarantee 8/8. |
| `vercel-labs/agent-desktop` v1.2.0 (Windows UIA CLI + Flash subagent) | **8 / 8** (`100%`) | **241.39 s** (`04:01.4`) | **145.30 s** | **65 / 100** | 54 CLI calls (`runner.py`) | 0 mistakes, but UIA returned `0` nodes inside `<canvas>` on Tasks 5/6/7 (forced screenshot fallback) and hit `AMBIGUOUS_TARGET` across 25 twin `⚡` icons on Task 8 (`63.09 s`). |

## Per-Task Breakdown (`Seed: QS2026`)

| # | Task | Category | `live_screen_agent` v8.2 Turbo | `agent-desktop` v1.2.0 (UIA) | Speedup |
|---:|---|---|---:|---:|---:|
| 1 | Rapid Batch Form (`VORTEX-15`, 5 controls) | Multi-Action Burst | `PASS` (~30.5 s) | `PASS` (37.99 s) | **1.25×** |
| 2 | Overlay Clearance + Target (`Confirm [23]`) | Z-Order & Precision | `PASS` (~7.5 s) | `PASS` (11.05 s) | **1.47×** |
| 3 | Kanban Drag & Drop (2 cards) | Pointer DnD | `PASS` (~16.0 s) | `PASS` (22.59 s) | **1.41×** |
| 4 | Marquee Multi-Select + Right-Click Menu | Spatial Marquee | `PASS` (~34.4 s*) | `PASS` (22.99 s) | 0.67× |
| 5 | **HTML5 `<canvas>` Node Graph Wiring** | **Pure Canvas (0 UIA)** | **`PASS` (2.6 s)** | `PASS` (36.49 s) | **🔥 14.0×** |
| 6 | **HTML5 `<canvas>` Tactical Map Routing** | **Pure Canvas (0 UIA)** | **`PASS` (2.6 s)** | `PASS` (19.27 s) | **🔥 7.4×** |
| 7 | **HTML5 `<canvas>` Candlestick Spike (`523.20`)** | **Canvas OCR + DOM** | **`PASS` (4.3 s)** | `PASS` (26.45 s) | **🔥 6.2×** |
| 8 | **4,000-DOM Enterprise Table (`TICKET-625`)** | **DOM Torture + Twins** | **`PASS` (14.6 s)** *(2.9 s to `⚡`)* | `PASS` (63.09 s) | **🔥 4.3×** |
| — | **Tasks 5–8 Subtotal (Canvas + 4K-DOM)** | **Vision Advantage Zone** | **24.1 s (4/4)** | **145.30 s (4/4)** | **🏆 6.03×** |
| — | **Total (All 8 Tasks)** | **End-to-End** | **112.5 s (`69/100`)** | **241.39 s (`65/100`)** | **🏆 2.15×** |

*\*Task 4 includes 16s from a premature `done()` caught and recovered by Gemini Decision 2 OTK (`p=0.006`).*
