<div align="center">

# Live Screen Agent

**Real-time, vision-first Computer-Use agent for Windows (Open-Skydive architecture)**  
Powered by **Gemini 4 Live WebSocket** · **Gemini Decision 2** (`0` output tokens) · **Dual-Live 1080p Twin** · **Direct Win32 `SendInput`**

[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-38bdf8?style=for-the-badge&logo=python&logoColor=white)](pyproject.toml)
[![Windows 10/11](https://img.shields.io/badge/Windows-10%20%2F%2011-0284c7?style=for-the-badge&logo=windows&logoColor=white)](win_control.py)
[![Gemini 4 Live + Decision 2](https://img.shields.io/badge/Gemini-4%20Live%20%2B%20Decision%202-a78bfa?style=for-the-badge)](otk_decision.py)
[![Cost: $0 Free Tier](https://img.shields.io/badge/API%20Cost-%240%20Free%20Tier-34d399?style=for-the-badge)](https://aistudio.google.com/apikey)
[![License: MIT](https://img.shields.io/badge/License-MIT-fbbf24?style=for-the-badge)](LICENSE)

</div>

---

> **TL;DR:** Accessibility-tree CLI agents (`vercel-labs/agent-desktop`) dump up to **49,169 tokens** on messy DOMs, fail with **`INTERNAL` errors at 3,500+ DOM nodes**, and see **0 / 12 elements inside HTML5 `<canvas>`** (creative studios, node graphs, maps, charts, games).  
> **Live Screen Agent** streams a constant **`O(1)` 264-token vision feed** over a persistent Gemini 4 Live WebSocket, executes batched Win32 `SendInput` bursts in-process, and verifies completion & safety via **Gemini Decision 2** (`0` output tokens).

---

## Head-to-Head Benchmark Summary

### At a Glance: `live_screen_agent` vs `vercel-labs/agent-desktop` v1.2.0

| Benchmark Suite | Metric | 🏆 **Live Screen Agent** | **`agent-desktop` v1.2.0 (UIA)** | Measured Advantage |
|---|---|---:|---:|---|
| **CU-BENCH v1.1** (`8` stages, `NKM9QL`) | Total Time / Score | **`47.32 s`** · **`95 / 100`** (`8/8`, `0` miss) | `192.83 s` · `65 / 100` (`8/8`) | **🏆 `4.07×` faster (`+30 pts`)** |
| **CU-BENCH QuickSuite** (`8` tasks, `QS2026`) | Total Time / Score | **`112.5 s`** · **`69 / 100`** (`8/8`) | `241.39 s` · `65 / 100` (`8/8`) | **🏆 `2.15×` faster (`-128.9 s`)** |
| ↳ **QuickSuite Visual/Canvas/4K-DOM (`T5–T8`)** | Subtotal Time (`4/4`) | **`24.1 s`** (`2.6s` graph · `2.6s` map · `4.3s` chart · `14.6s` 4K) | `145.30 s` (`0` UIA nodes in `<canvas>`, `AMBIGUOUS_TARGET`) | **🔥 `6.03×` faster (up to `14.0×`!)** |
| **DOM Scaling Stress (`1,500` nodes)** | Context Tokens / Step | **`264 tokens`** (constant `O(1)`) | **`49,169 tokens`** per snapshot | **🔥 `186×` fewer tokens** |
| **DOM Scaling Stress (`6,000` nodes)** | Snapshot Latency / Status | **`50.8 ms`** · `100% OK` | `3,311.6 ms` · **`100% INTERNAL` Error** | **🔥 `65.2×` faster & zero crash** |
| **HTML5 `<canvas>` Blind-Spot Audit** | Painted Controls Visible | **`12 / 12` (`100%`)** in `44.4 ms` | **`0 / 12` (`0%`)** in `398.6 ms` (`15,908 tok`) | **🔥 Full visibility vs UIA blind** |
| **Action Dispatch (5-Click Burst)** | Median Execution Time | **`156.1 ms`** (`31.2 ms/click`) | `525.2 ms` (`105.0 ms/click`) | **🏆 `3.36×` faster** |
| **Gemini Decision 2 vs Decision 1** | Brier Score (`↓`) / Accuracy | **`0.00002`** · **`100%`** (`0` output tok) | `0.00133` · `100%` (`decision-1`) | **🔥 `66.5×` sharper calibration** |

---

### 1. End-to-End Suites (`CU-BENCH v1.1` & `QuickSuite`)

![CU-BENCH Head-to-Head Comparison](assets/charts/cubench_comparison.svg)

#### CU-BENCH QuickSuite (`Seed: QS2026` — 8 Focused Everyday & Visual Tasks)
Both agents ran from **empty context** in an isolated `1920×1080` Chrome `--app` window using the **exact same OSWorld-style external task prompt** ([benchmark_quick/quicksuite_task.txt](benchmark_quick/quicksuite_task.txt)). Task 7's anomaly price (`523.20`) exists **only inside `<canvas>` tooltip pixels** (never in DOM or prompt).

| # | Task | Category | 🏆 `live_screen_agent` v8.2 Turbo | `agent-desktop` v1.2.0 (UIA + Flash) | Speedup |
|---:|---|---|---:|---:|---:|
| 1 | Rapid Batch Form (`VORTEX-15`, 5 controls) | Multi-Action Burst | `PASS` (~30.5 s) | `PASS` (37.99 s) | **1.25×** |
| 2 | Overlay Clearance + Target (`Confirm [23]`) | Z-Order & Precision | `PASS` (~7.5 s) | `PASS` (11.05 s) | **1.47×** |
| 3 | Kanban Visual Drag & Drop (2 cards) | Pointer DnD | `PASS` (~16.0 s) | `PASS` (22.59 s) | **1.41×** |
| 4 | Marquee Multi-Select + Right-Click Menu | Spatial Marquee | `PASS` (~34.4 s*) | `PASS` (22.99 s) | 0.67× |
| 5 | **HTML5 `<canvas>` Node Graph (ComfyUI)** | **Pure Canvas (0 UIA)** | **`PASS` (2.6 s)** | `PASS` (36.49 s · 0 UIA nodes) | **🔥 14.0×** |
| 6 | **HTML5 `<canvas>` Tactical Fleet Map** | **Pure Canvas (0 UIA)** | **`PASS` (2.6 s)** | `PASS` (19.27 s · 0 UIA nodes) | **🔥 7.4×** |
| 7 | **HTML5 `<canvas>` Candlestick (`523.20`)** | **Canvas OCR + DOM** | **`PASS` (4.3 s)** | `PASS` (26.45 s · 0 UIA nodes) | **🔥 6.2×** |
| 8 | **4,000-DOM Enterprise Table (`TICKET-625`)** | **DOM Torture + Twins** | **`PASS` (14.6 s)** *(2.9s to `⚡`)* | `PASS` (63.09 s · `AMBIGUOUS_TARGET`) | **🔥 4.3×** |
| — | **Subtotal Tasks 5–8 (Canvas + 4K-DOM)** | **Vision Advantage Zone** | **`24.1 s` (`4 / 4`)** | `145.30 s` (`4 / 4`) | **🏆 6.03×** |
| — | **Total (`Seed: QS2026`, All 8 Tasks)** | **End-to-End** | **`112.5 s` · `69 / 100` (`8 / 8`)** | `241.39 s` · `65 / 100` (`8 / 8`) | **🏆 2.15×** |

*\*Task 4 includes 16s from a premature `done()` caught and recovered by Gemini Decision 2 OTK (`p=0.006`), guaranteeing 8/8 completion. Full breakdown: [benchmark_quick/QUICKSUITE_RESULTS.md](benchmark_quick/QUICKSUITE_RESULTS.md).*

#### CU-BENCH v1.1 (`Seed: NKM9QL` — 8 Core GUI Stages)

| Agent / Baseline | Stages | Total Time | Accuracy | Score | Highlights |
|---|---:|---:|---:|---:|---|
| Human Baseline (2nd attempt) | 8 / 8 | 37.35 s | 100% (0 miss) | 97 / 100 | Reference human ceiling |
| 🏆 **`live_screen_agent` v4 Turbo** (`$0`) | **8 / 8** | **47.32 s** | **100%** (0 miss) | **95 / 100** | **4.07× faster than `agent-desktop`**; beat human on 4/8 stages (Stage 8 in `2.75s`!) |
| **`live_screen_agent` v8.2 Turbo** (External Prompt, `$0`) | **8 / 8** | **64.97 s** | 91% (2 miss) | **84 / 100** | **8–0 stage sweep** over `agent-desktop`, incl. Stage 2 (`2.14s` vs `5.73s` UIA) |
| `vercel-labs/agent-desktop` v1.2.0 (UIA + Flash) | 8 / 8 | 192.83 s | 100% (0 miss) | 65 / 100 | 57 CLI calls; stalled on marquee (`41.2s`), list scroll (`66.6s`), DnD (`16.8s`) |

Additional benchmark suites included in this repository:
- **[CU-BENCH v2.0 — Real-World Messy Suite](benchmark_v2/BENCHMARK_V2_RESULTS.md)**: 4 complex messy SPAs (Mail + Kanban, Marketplace with ad traps & cookie banners, HTML5 `<canvas>` Studio, 50-row CRM table, ~1,800 DOM noise nodes).
- **[CU-BENCH v3.0 — Visual & Spatial Gauntlet](benchmark_v3/BENCHMARK_V3_RESULTS.md)**: 6 creative/enterprise apps (`v8.1` passed **5 / 6 tracks, 20 / 24 subgoals** on its first cold run, clearing all 4 `<canvas>` studios: NodeFlow, GeoDispatch Map, ColorCut NLE + 2D Color Wheel, AlphaChart Candlestick).

---

### 2. System Micro-Benchmarks: `O(1)` Vision vs `O(N)` Windows UIA

![DOM Scaling & Canvas Visibility](assets/charts/dom_scaling.svg)

Measured via [benchmarks/micro_bench.py](benchmarks/micro_bench.py) (`5` runs per point on `Windows 10 1920×1080`, raw data in [benchmarks/results/micro_bench_results.json](benchmarks/results/micro_bench_results.json)):

| DOM Nodes | Vision Capture (ms) | Vision Tokens (`MED`) | UIA `-i --compact` (ms) | UIA Tokens | UIA Status | Speedup |
|---:|---:|---:|---:|---:|---|---:|
| 100 | **49.3 ms** | **264** | 368.7 ms | 5,546 | 100% OK | **7.5×** |
| 500 | **55.2 ms** | **264** | 581.2 ms | 16,806 | 100% OK | **10.5×** |
| 1,500 | **58.2 ms** | **264** | 1,053.6 ms | **49,169** | 100% OK | **18.1×** |
| 3,500 | **49.2 ms** | **264** | 2,077.4 ms | — | **100% `INTERNAL` Error** | **42.3×** |
| 6,000 | **50.8 ms** | **264** | 3,311.6 ms | — | **100% `INTERNAL` Error** | **65.2×** |

- **HTML5 `<canvas>` Audit (`12` painted controls):** `live_screen_agent` detects **`12 / 12` (`44.4 ms`, `264` tokens)** vs `agent-desktop` **`0 / 12` (`398.6 ms`, `15,908` tokens)**.
- **Action Execution (`5`-click burst):** direct Win32 `SendInput` **`156.1 ms`** vs `agent-desktop` CLI **`525.2 ms`** (**`3.36×` faster**).

---

### 3. Gemini Decision 2 vs Gemini Decision 1 (`0` Output Tokens)

![Gemini Decision 2 vs Decision 1](assets/charts/decision2_vs_decision1.svg)

Benchmarked across 10 diverse real desktop frames using a **5-question simultaneous multimodal batch** (`noul` completion + `noul` loading + `choice` UI blocker + `choice` risk level + `score` readiness rubric) via [benchmarks/decision2_bench.py](benchmarks/decision2_bench.py):

| Model | Avg Input / Output Tokens | Completion Acc | Risk Acc | Brier Score (`↓`) | Confidence Separation (`↑`) | Readiness MAE (`↓`) |
|---|---:|---:|---:|---:|---:|---:|
| 🏆 **`gemini-decision-2`** | **1,141 / 0** | **100% (10/10)** | **100% (10/10)** | **`0.00002`** (**66.5× sharper**) | **`0.9905`** | **`0.5668`** |
| `gemini-decision-1` | 1,156 / 0 | 100% (10/10) | 100% (10/10) | `0.00133` | `0.9264` | `0.6076` |

---

## Architecture (v8.2 Turbo)

![Live Screen Agent Architecture](assets/charts/architecture_flow.svg)

| Component | File | Role |
|---|---|---|
| **Fast Reflex Pilot** | [live_agent.py](live_agent.py) | Persistent `gemini-4-live` (`MEDIUM` 264 tok, `NON_BLOCKING` + `SILENT`) WebSocket pilot with multi-action batching, viewport guardrails (`--min-y`/`--max-y`), isolated `--app-window`, and Auto-Compact 0-token session respawn. |
| **Gemini Decision 2 Engine** | [otk_decision.py](otk_decision.py) | Single-pass `noul` + `choice` + `score` evaluator (`0` output tokens): 3-probe `verify_done` OTK gate, Skydive-style `--safety-guard` risk blocker, optional `--decision-triage`, and Before/After transition checks. |
| **Fresh-Eyes 1080p Twin** | [live_twin_advisor.py](live_twin_advisor.py) | Concurrent zero-history `gemini-4-live:HIGH` session on the same Free Tier API key — inspects native `1920×1080` on deep stalls (`stale_streak >= 3`) with dead-click memory and drag coordinates. |
| **Win32 Actuator & Capture** | [win_control.py](win_control.py) | DPI-aware thread-local `mss` capture, cached RGBA `0..1000` coordinate grid + last-click red crosshair, in-process Win32 `SendInput`, fast Unicode paste, and Double-`Esc` hardware Kill-Switch. |
| **Default Desktop Launcher** | [spawn_default_desktop.py](spawn_default_desktop.py) | Win64-safe `CreateProcessW` wrapper attaching cleanly to `WinSta0\Default` when invoked from background shells or orchestrators. |

---

## Quick Start

```powershell
# 1. Clone & install
git clone https://github.com/huml1/live-screen-agent.git
cd live-screen-agent
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt

# 2. Configure API key (Free Tier key from https://aistudio.google.com/apikey)
copy .env.example .env
# Edit .env -> GEMINI_API_KEY=...

# 3. Offline verification (zero API calls, zero real clicks)
python live_agent.py --test-capture
python -m unittest discover -s tests -v

# 4. Safe dry-run (prints coordinates only)
python live_agent.py --task "Inspect the current window and identify the main action button"

# 5. Live mode with safety guardrail & viewport guardrails (press Esc twice quickly to abort)
python live_agent.py --live --safety-guard --min-y 110 --max-y 958 --task "Open Calculator and compute 1337 * 42"
```

<details>
<summary><b>Reproducing All Benchmarks & Regenerating Charts</b></summary>

```powershell
# 1. CU-BENCH QuickSuite (8 focused tasks, isolated Chrome --app window)
python spawn_default_desktop.py --open-url "file:///$(pwd)/benchmark_quick/index.html?seed=QS2026" --app-window --close-app-on-exit --focus-window "CU-BENCH QuickSuite" --maximize --min-y 32 --max-y 958 --resolution medium --live --once --task-file benchmark_quick/quicksuite_task.txt

# 2. System Micro-Benchmarks (DOM 100->6000 scaling, <canvas> blind-spot audit, 5-click burst)
python spawn_default_desktop.py --script benchmarks/micro_bench.py --open-app

# 3. Gemini Decision 2 vs Decision 1 Benchmark
python benchmarks/decision2_bench.py

# 4. Regenerate Dark SVG Charts (zero external plotting libraries required)
python benchmarks/generate_charts.py
```

</details>

---

## Repository Structure

```text
live-screen-agent/
├── live_agent.py              # v8.2 Turbo Gemini 4 Live pilot + Auto-Compact + Guardrails
├── otk_decision.py            # Gemini Decision 2 multi-probe engine (noul + choice + score)
├── live_twin_advisor.py       # Concurrent gemini-4-live:HIGH 1080p fresh-eyes consultant
├── win_control.py             # DPI-aware cached-grid mss capturer + Win32 SendInput + KillSwitch
├── spawn_default_desktop.py   # Win64 WinSta0\Default launcher for background sessions
├── benchmark_quick/           # CU-BENCH QuickSuite (8 focused 5-15s showcase tasks)
├── benchmark/                 # CU-BENCH v1.1 (8 core GUI stages)
├── benchmark_v2/              # CU-BENCH v2.0 (4 real-world messy SPAs)
├── benchmark_v3/              # CU-BENCH v3.0 (6 visual & spatial gauntlet studios)
├── benchmarks/                # Reproducible micro_bench.py, decision2_bench.py, generate_charts.py
├── assets/charts/             # 4 vector SVG benchmark & architecture charts
├── tests/                     # 14 offline unit tests
└── .github/workflows/ci.yml   # Windows CI (py_compile + offline unittest suite)
```

## Safety Design

- **Dry-Run by default:** Never touches mouse or keyboard unless `--live` is explicitly passed.
- **Double-`Esc` Kill-Switch:** Press `Esc` twice within `0.8s` anywhere in Windows to abort immediately (immune to synthetic `Esc` presses).
- **Viewport Guardrails (`--min-y` / `--max-y`):** Prevents accidental clicks or drags on browser tabs, address bar, or the Windows taskbar.
- **Gemini Decision 2 Safety Gate (`--safety-guard`):** Single-pass multimodal risk check before irreversible actions (checkout, permanent deletion, credentials, OS settings).

## License

[MIT](LICENSE)
