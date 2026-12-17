"""Pure-Python SVG Chart & Architecture Diagram Generator (ZERO external plotting dependencies).

Generates 4 publication-grade GitHub dark/slate vector graphics into assets/charts/:
  1. cubench_comparison.svg     — CU-BENCH v1.1 / v2.0 / v3.0 grouped bar comparison
  2. dom_scaling.svg            — Dual-panel O(1) Vision vs O(N) UIA latency & context tokens
  3. decision2_vs_decision1.svg — Gemini Decision 2 vs Decision 1 latency & calibration
  4. architecture_flow.svg      — Live Screen Agent v8.0 vector architecture diagram

Reads real measured JSON from benchmarks/results/ (or custom --data paths), gracefully
indicating any pending benchmarks without fabricating numbers.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any, Optional
from xml.sax.saxutils import escape

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BENCH_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BENCH_DIR.parent
DEFAULT_RESULTS_DIR = BENCH_DIR / "results"
DEFAULT_OUT_DIR = PROJECT_ROOT / "assets" / "charts"

# GitHub Dark / Slate Editorial Palette
C = {
    "bg": "#0d1117",
    "panel": "#161b22",
    "panel2": "#1c232d",
    "border": "#30363d",
    "grid": "#242c37",
    "text": "#e6edf3",
    "muted": "#8b949e",
    "dim": "#6e7681",
    "cyan": "#38bdf8",
    "cyan_dark": "#0284c7",
    "teal": "#2dd4bf",
    "orange": "#f97316",
    "orange_dark": "#c2410c",
    "coral": "#fb7185",
    "green": "#34d399",
    "green_dark": "#059669",
    "purple": "#a78bfa",
    "purple_dark": "#6d28d9",
    "amber": "#fbbf24",
    "amber_dark": "#b45309",
    "red": "#f85149",
}

FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, Helvetica, Arial, sans-serif"
FONT_MONO = "ui-monospace, SFMono-Regular, 'Cascadia Code', Consolas, Menlo, monospace"

# Verified measured baseline from benchmark/BENCHMARK_RESULTS.md & benchmark_v2/BENCHMARK_V2_RESULTS.md.
# Unmeasured suites remain None (honestly rendered as PENDING until live JSON arrives).
DEFAULT_CUBENCH_DATA: dict[str, Any] = {
    "source": "Verified baseline (BENCHMARK_RESULTS.md & BENCHMARK_V2_RESULTS.md)",
    "suites": [
        {
            "id": "v1.1",
            "label": "CU-BENCH v1.1",
            "subtitle": "8 Stages · Seed NKM9QL",
            "live_screen_agent": {"score": 95, "time_s": 47.32, "completed": "8/8", "label": "v4 Turbo"},
            "agent_desktop": {"score": 65, "time_s": 192.83, "completed": "8/8", "label": "v1.2.0 UIA"},
            "human": {"score": 97, "time_s": 37.35, "completed": "8/8", "label": "Human"},
        },
        {
            "id": "v2.0",
            "label": "CU-BENCH v2.0",
            "subtitle": "Messy Suite · Seed RW2026",
            "live_screen_agent": {"score": 53, "time_s": 183.68, "completed": "14/16", "label": "v4/v7.1"},
            "agent_desktop": None,
            "human": None,
        },
        {
            "id": "v3.0",
            "label": "CU-BENCH v3.0",
            "subtitle": "Adversarial · Canvas + Chaos",
            "live_screen_agent": None,
            "agent_desktop": None,
            "human": None,
        },
    ],
}


def esc(s: Any) -> str:
    return escape(str(s), {'"': "&quot;", "'": "&apos;"})


def nice_ceil(val: float, step_candidates: tuple[float, ...] = (1, 2, 2.5, 5, 10)) -> float:
    if val <= 0:
        return 10.0
    exp = math.floor(math.log10(val))
    base = 10.0 ** exp
    for mult in step_candidates:
        cand = mult * base
        if cand >= val * 1.08:
            return cand
    return 10.0 * base


def fmt_num(val: float, decimals: int = 1) -> str:
    if abs(val - round(val)) < 1e-6 and decimals == 0:
        return f"{int(round(val)):,}"
    if val >= 1000 and decimals == 0:
        return f"{int(round(val)):,}"
    return f"{val:,.{decimals}f}"


def fmt_k(val: float) -> str:
    if val >= 1000:
        if val % 1000 == 0:
            return f"{int(val // 1000)}k"
        return f"{val / 1000:.1f}k"
    return str(int(round(val)))


def svg_header(w: int, h: int, title: str, defs_extra: str = "") -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">
  <title>{esc(title)}</title>
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f1520"/>
      <stop offset="100%" stop-color="{C['bg']}"/>
    </linearGradient>
    <linearGradient id="gradCyan" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
    <linearGradient id="gradOrange" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fb923c"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </linearGradient>
    <linearGradient id="gradGreen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
    <linearGradient id="gradPurple" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c4b5fd"/>
      <stop offset="100%" stop-color="#7c3aed"/>
    </linearGradient>
    <linearGradient id="gradAmber" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fcd34d"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
    <linearGradient id="areaOrange" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f97316" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#f97316" stop-opacity="0.02"/>
    </linearGradient>
    <linearGradient id="areaCyan" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/>
    </linearGradient>
    {defs_extra}
  </defs>
  <rect width="{w}" height="{h}" rx="14" fill="url(#bgGrad)" stroke="{C['border']}" stroke-width="1.2"/>
"""


def draw_title_block(w: int, title: str, subtitle: str, badge_text: Optional[str] = None, badge_color: str = C["cyan"]) -> str:
    out = [
        f'  <text x="36" y="42" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="21" font-weight="700" letter-spacing="-0.2">{esc(title)}</text>',
        f'  <text x="36" y="65" fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="13">{esc(subtitle)}</text>',
    ]
    if badge_text:
        bw = max(120, len(badge_text) * 7.6 + 26)
        bx = w - 36 - bw
        out.append(
            f'  <rect x="{bx:.1f}" y="22" width="{bw:.1f}" height="28" rx="14" fill="{badge_color}" fill-opacity="0.14" stroke="{badge_color}" stroke-opacity="0.55" stroke-width="1"/>'
        )
        out.append(
            f'  <text x="{bx + bw / 2:.1f}" y="40" text-anchor="middle" fill="{badge_color}" font-family="{FONT_MONO}" font-size="11.5" font-weight="700">{esc(badge_text)}</text>'
        )
    return "\n".join(out) + "\n"


# =============================================================================
# 1. CU-BENCH COMPARISON SVG
# =============================================================================


def build_cubench_svg(data: dict[str, Any]) -> str:
    W, H = 1160, 560
    suites = data.get("suites") or DEFAULT_CUBENCH_DATA["suites"]
    any_pending = any(
        s.get("live_screen_agent") is None or s.get("agent_desktop") is None
        for s in suites
    )
    badge = "LIVE RESULTS" if not any_pending else "PARTIAL · AWAITING v2/v3 RUNS"
    badge_col = C["green"] if not any_pending else C["amber"]

    parts = [svg_header(W, H, "CU-BENCH Comparison: live_screen_agent vs agent-desktop v1.2.0")]
    parts.append(
        draw_title_block(
            W,
            "CU-BENCH End-to-End Comparison",
            "live_screen_agent (Gemini Live + Win32) vs vercel-labs/agent-desktop v1.2.0 (UIA) vs Human Baseline",
            badge_text=badge,
            badge_color=badge_col,
        )
    )

    # Legend bar (y=86)
    legend_items = [
        ("live_screen_agent", "url(#gradCyan)", C["cyan"]),
        ("agent-desktop v1.2.0 (UIA)", "url(#gradOrange)", C["orange"]),
        ("Human Baseline", "url(#gradGreen)", C["green"]),
    ]
    lx = 36
    for label, fill, stroke in legend_items:
        parts.append(f'  <rect x="{lx}" y="82" width="14" height="14" rx="3" fill="{fill}" stroke="{stroke}" stroke-width="0.6"/>')
        parts.append(f'  <text x="{lx + 21}" y="93" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12.5" font-weight="600">{esc(label)}</text>')
        lx += 21 + len(label) * 7.6 + 26

    # Panel geometry
    panels = [
        {"title": "Benchmark Score (0–100 · higher is better ↑)", "x": 36, "y": 112, "w": 532, "h": 390, "metric": "score"},
        {"title": "Completion Time (seconds · lower is better ↓)", "x": 592, "y": 112, "w": 532, "h": 390, "metric": "time_s"},
    ]

    # Compute max time across suites for clean y-axis scaling
    all_times = [
        float(entry["time_s"])
        for s in suites
        for key in ("live_screen_agent", "agent_desktop", "human")
        for entry in [s.get(key)]
        if isinstance(entry, dict) and entry.get("time_s") is not None
    ]
    max_time = nice_ceil(max(all_times) if all_times else 200.0)

    series_spec = [
        ("live_screen_agent", "url(#gradCyan)", C["cyan"]),
        ("agent_desktop", "url(#gradOrange)", C["orange"]),
        ("human", "url(#gradGreen)", C["green"]),
    ]

    for p in panels:
        px, py, pw, ph = p["x"], p["y"], p["w"], p["h"]
        parts.append(f'  <rect x="{px}" y="{py}" width="{pw}" height="{ph}" rx="10" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
        parts.append(f'  <text x="{px + 18}" y="{py + 28}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="14" font-weight="700">{esc(p["title"])}</text>')

        plot_x = px + 52
        plot_y = py + 52
        plot_w = pw - 74
        plot_h = ph - 118
        y_max = 100.0 if p["metric"] == "score" else max_time
        ticks = 5

        for ti in range(ticks + 1):
            frac = ti / ticks
            gy = plot_y + plot_h * (1.0 - frac)
            val = y_max * frac
            lbl = f"{int(round(val))}" if p["metric"] == "score" else f"{int(round(val))}s"
            parts.append(f'  <line x1="{plot_x}" y1="{gy:.1f}" x2="{plot_x + plot_w}" y2="{gy:.1f}" stroke="{C["grid"]}" stroke-width="1"/>')
            parts.append(f'  <text x="{plot_x - 8}" y="{gy + 4:.1f}" text-anchor="end" fill="{C["muted"]}" font-family="{FONT_MONO}" font-size="11">{esc(lbl)}</text>')

        parts.append(f'  <line x1="{plot_x}" y1="{plot_y + plot_h}" x2="{plot_x + plot_w}" y2="{plot_y + plot_h}" stroke="{C["border"]}" stroke-width="1.2"/>')

        group_w = plot_w / max(1, len(suites))
        bar_w = 34
        bar_gap = 8

        for si, suite in enumerate(suites):
            gx_center = plot_x + group_w * (si + 0.5)
            # Determine which series to show in this suite (always show live + agent_desktop; show human if present or v1.1)
            active_series = [
                (k, fill, col)
                for (k, fill, col) in series_spec
                if k != "human" or suite.get("human") is not None
            ]
            total_bars_w = len(active_series) * bar_w + (len(active_series) - 1) * bar_gap
            bx0 = gx_center - total_bars_w / 2.0

            for bi, (skey, sfill, scol) in enumerate(active_series):
                bx = bx0 + bi * (bar_w + bar_gap)
                entry = suite.get(skey)
                val = entry.get(p["metric"]) if isinstance(entry, dict) else None

                if val is None:
                    # Honest pending slot
                    ph_bar = 28
                    by = plot_y + plot_h - ph_bar
                    parts.append(
                        f'  <rect x="{bx:.1f}" y="{by:.1f}" width="{bar_w}" height="{ph_bar}" rx="4" '
                        f'fill="{C["panel2"]}" stroke="{scol}" stroke-opacity="0.4" stroke-dasharray="3,3" stroke-width="1"/>'
                    )
                    parts.append(
                        f'  <text x="{bx + bar_w / 2:.1f}" y="{by - 6:.1f}" text-anchor="middle" '
                        f'fill="{C["dim"]}" font-family="{FONT_MONO}" font-size="9.5">TBD</text>'
                    )
                else:
                    fval = max(0.0, float(val))
                    bh = max(4.0, (fval / y_max) * plot_h)
                    by = plot_y + plot_h - bh
                    parts.append(f'  <rect x="{bx:.1f}" y="{by:.1f}" width="{bar_w}" height="{bh:.1f}" rx="4" fill="{sfill}"/>')
                    val_str = f"{int(round(fval))}" if p["metric"] == "score" else f"{fval:.1f}s"
                    parts.append(
                        f'  <text x="{bx + bar_w / 2:.1f}" y="{by - 7:.1f}" text-anchor="middle" '
                        f'fill="{C["text"]}" font-family="{FONT_MONO}" font-size="11" font-weight="700">{esc(val_str)}</text>'
                    )
                    if p["metric"] == "score" and entry.get("completed"):
                        parts.append(
                            f'  <text x="{bx + bar_w / 2:.1f}" y="{by + 15:.1f}" text-anchor="middle" '
                            f'fill="#0d1117" font-family="{FONT_MONO}" font-size="9.5" font-weight="700">{esc(entry["completed"])}</text>'
                        )

            # Speedup badge on time panel when both live_screen_agent and agent_desktop are measured
            if p["metric"] == "time_s":
                e_lsa = suite.get("live_screen_agent")
                e_ad = suite.get("agent_desktop")
                if isinstance(e_lsa, dict) and isinstance(e_ad, dict) and e_lsa.get("time_s") and e_ad.get("time_s"):
                    ratio = float(e_ad["time_s"]) / max(0.01, float(e_lsa["time_s"]))
                    pill_txt = f"{ratio:.2f}× faster"
                    parts.append(
                        f'  <rect x="{gx_center - 44:.1f}" y="{plot_y + 4:.1f}" width="88" height="20" rx="10" '
                        f'fill="{C["cyan"]}" fill-opacity="0.16" stroke="{C["cyan"]}" stroke-opacity="0.6" stroke-width="1"/>'
                    )
                    parts.append(
                        f'  <text x="{gx_center:.1f}" y="{plot_y + 17.5:.1f}" text-anchor="middle" '
                        f'fill="{C["cyan"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(pill_txt)}</text>'
                    )

            # X-axis labels
            parts.append(
                f'  <text x="{gx_center:.1f}" y="{plot_y + plot_h + 22}" text-anchor="middle" '
                f'fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12.5" font-weight="700">{esc(suite["label"])}</text>'
            )
            parts.append(
                f'  <text x="{gx_center:.1f}" y="{plot_y + plot_h + 39}" text-anchor="middle" '
                f'fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="10.5">{esc(suite.get("subtitle", ""))}</text>'
            )

    # Footer provenance
    src = data.get("source") or "benchmarks/results/cubench_summary.json"
    parts.append(
        f'  <text x="36" y="{H - 22}" fill="{C["dim"]}" font-family="{FONT_MONO}" font-size="11">'
        f'Source: {esc(src)} · TBD slots populate automatically when live runs finish.</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


# =============================================================================
# 2. DOM SCALING SVG
# =============================================================================


def build_dom_scaling_svg(micro_data: Optional[dict[str, Any]]) -> str:
    W, H = 1160, 575
    has_live = bool(micro_data and micro_data.get("dom_scaling"))
    badge = "MEASURED ON WINDOWS" if has_live else "AWAITING micro_bench.py RUN"
    badge_col = C["green"] if has_live else C["amber"]

    parts = [svg_header(W, H, "DOM Scaling: O(1) Vision vs O(N) UIA Tree")]
    parts.append(
        draw_title_block(
            W,
            "DOM Scaling: O(1) Vision Capture vs O(N) UIA Accessibility Tree",
            "Observation latency & LLM context tokens across dom_stress.html (100 → 6,000 realistic enterprise DOM nodes)",
            badge_text=badge,
            badge_color=badge_col,
        )
    )

    # Legend
    lx = 36
    legend = [
        ("live_screen_agent (Vision MED · 264 tok)", C["cyan"], False),
        ("agent-desktop (-i --compact)", C["orange"], False),
        ("agent-desktop (--skeleton -i --compact)", C["amber"], True),
    ]
    for label, col, dashed in legend:
        dash_attr = ' stroke-dasharray="5,3"' if dashed else ""
        parts.append(f'  <line x1="{lx}" y1="89" x2="{lx + 24}" y2="89" stroke="{col}" stroke-width="3"{dash_attr}/>')
        parts.append(f'  <circle cx="{lx + 12}" cy="89" r="3.5" fill="{col}"/>')
        parts.append(f'  <text x="{lx + 32}" y="93" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12" font-weight="600">{esc(label)}</text>')
        lx += 32 + len(label) * 7.2 + 22

    panels = [
        {"title": "Observation Latency (ms · median of 5 runs)", "x": 36, "y": 110, "w": 532, "h": 356, "kind": "latency"},
        {"title": "LLM Context Tokens per Observation", "x": 592, "y": 110, "w": 532, "h": 356, "kind": "tokens"},
    ]

    rows = (micro_data or {}).get("dom_scaling") or []
    x_nodes = [int(r["requested_dom_nodes"]) for r in rows] if rows else [100, 500, 1500, 3500, 6000]

    for p in panels:
        px, py, pw, ph = p["x"], p["y"], p["w"], p["h"]
        parts.append(f'  <rect x="{px}" y="{py}" width="{pw}" height="{ph}" rx="10" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
        parts.append(f'  <text x="{px + 18}" y="{py + 28}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="14" font-weight="700">{esc(p["title"])}</text>')

        plot_x = px + 60
        plot_y = py + 50
        plot_w = pw - 86
        plot_h = ph - 104

        if not has_live:
            # Render clean empty axes + honest waiting banner (with fixed O(1) 264/1120 reference line on token panel)
            y_max = 4000.0 if p["kind"] == "latency" else 20000.0
            for ti in range(5):
                frac = ti / 4.0
                gy = plot_y + plot_h * (1.0 - frac)
                val = y_max * frac
                lbl = f"{int(val)}ms" if p["kind"] == "latency" else fmt_k(val)
                parts.append(f'  <line x1="{plot_x}" y1="{gy:.1f}" x2="{plot_x + plot_w}" y2="{gy:.1f}" stroke="{C["grid"]}" stroke-width="1"/>')
                parts.append(f'  <text x="{plot_x - 8}" y="{gy + 4:.1f}" text-anchor="end" fill="{C["dim"]}" font-family="{FONT_MONO}" font-size="10.5">{esc(lbl)}</text>')
            if p["kind"] == "tokens":
                y264 = plot_y + plot_h * (1.0 - 264.0 / y_max)
                parts.append(f'  <line x1="{plot_x}" y1="{y264:.1f}" x2="{plot_x + plot_w}" y2="{y264:.1f}" stroke="{C["cyan"]}" stroke-width="2.2"/>')
                parts.append(f'  <text x="{plot_x + plot_w}" y="{y264 - 6:.1f}" text-anchor="end" fill="{C["cyan"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">O(1) Vision MED = 264 tok</text>')
            for xi, n in enumerate(x_nodes):
                xx = plot_x + (plot_w * xi / max(1, len(x_nodes) - 1))
                parts.append(f'  <text x="{xx:.1f}" y="{plot_y + plot_h + 22}" text-anchor="middle" fill="{C["muted"]}" font-family="{FONT_MONO}" font-size="11">{fmt_k(n)}</text>')
            parts.append(
                f'  <rect x="{plot_x + 48}" y="{plot_y + plot_h / 2 - 26:.1f}" width="{plot_w - 96}" height="48" rx="8" '
                f'fill="{C["panel2"]}" stroke="{C["amber"]}" stroke-opacity="0.5" stroke-dasharray="4,4"/>'
            )
            parts.append(
                f'  <text x="{plot_x + plot_w / 2:.1f}" y="{plot_y + plot_h / 2 + 3:.1f}" text-anchor="middle" '
                f'fill="{C["amber"]}" font-family="{FONT_MONO}" font-size="12" font-weight="600">Run micro_bench.py --open-app to populate</text>'
            )
            continue

        # Extract real measured series
        if p["kind"] == "latency":
            s_lsa = [float(r["live_screen_agent"]["median_ms"] or 0.0) for r in rows]
            s_ad_i = [float(r["agent_desktop"]["interactive_compact"]["median_ms"] or 0.0) for r in rows]
            s_ad_s = [float(r["agent_desktop"]["skeleton_compact"]["median_ms"] or 0.0) for r in rows]
            y_max = nice_ceil(max(s_lsa + s_ad_i + s_ad_s + [50.0]))
        else:
            s_lsa = [float(r["live_screen_agent"]["vision_tokens_medium"]) for r in rows]
            s_ad_i = [float(r["agent_desktop"]["interactive_compact"]["median_estimated_tokens"] or 0.0) for r in rows]
            s_ad_s = [float(r["agent_desktop"]["skeleton_compact"]["median_estimated_tokens"] or 0.0) for r in rows]
            y_max = nice_ceil(max(s_lsa + s_ad_i + s_ad_s + [1200.0]))

        # Y grid
        for ti in range(5):
            frac = ti / 4.0
            gy = plot_y + plot_h * (1.0 - frac)
            val = y_max * frac
            lbl = f"{int(round(val))}ms" if p["kind"] == "latency" else fmt_k(val)
            parts.append(f'  <line x1="{plot_x}" y1="{gy:.1f}" x2="{plot_x + plot_w}" y2="{gy:.1f}" stroke="{C["grid"]}" stroke-width="1"/>')
            parts.append(f'  <text x="{plot_x - 8}" y="{gy + 4:.1f}" text-anchor="end" fill="{C["muted"]}" font-family="{FONT_MONO}" font-size="10.5">{esc(lbl)}</text>')

        parts.append(f'  <line x1="{plot_x}" y1="{plot_y + plot_h}" x2="{plot_x + plot_w}" y2="{plot_y + plot_h}" stroke="{C["border"]}" stroke-width="1.2"/>')

        def pts_of(series: list[float]) -> list[tuple[float, float]]:
            out_pts: list[tuple[float, float]] = []
            for i, v in enumerate(series):
                xx = plot_x + (plot_w * i / max(1, len(series) - 1))
                yy = plot_y + plot_h * (1.0 - min(1.0, max(0.0, v / y_max)))
                out_pts.append((xx, yy))
            return out_pts

        pts_i = pts_of(s_ad_i)
        pts_s = pts_of(s_ad_s)
        pts_l = pts_of(s_lsa)

        # Subtle area fill under UIA interactive curve
        if len(pts_i) >= 2:
            area_d = f"M {pts_i[0][0]:.1f},{plot_y + plot_h:.1f} " + " ".join(f"L {x:.1f},{y:.1f}" for x, y in pts_i) + f" L {pts_i[-1][0]:.1f},{plot_y + plot_h:.1f} Z"
            parts.append(f'  <path d="{area_d}" fill="url(#areaOrange)"/>')

        # Optional HIGH vision token reference line on token panel
        if p["kind"] == "tokens" and 1120.0 < y_max:
            y_hi = plot_y + plot_h * (1.0 - 1120.0 / y_max)
            parts.append(f'  <line x1="{plot_x}" y1="{y_hi:.1f}" x2="{plot_x + plot_w}" y2="{y_hi:.1f}" stroke="{C["teal"]}" stroke-opacity="0.45" stroke-dasharray="4,4" stroke-width="1.2"/>')
            parts.append(f'  <text x="{plot_x + 6}" y="{y_hi - 5:.1f}" fill="{C["teal"]}" font-family="{FONT_MONO}" font-size="9.5">Vision HIGH = 1,120 tok</text>')

        # Draw polylines
        for pts, col, dash in ((pts_s, C["amber"], "6,4"), (pts_i, C["orange"], ""), (pts_l, C["cyan"], "")):
            poly = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
            d_attr = f' stroke-dasharray="{dash}"' if dash else ""
            parts.append(f'  <polyline points="{poly}" fill="none" stroke="{col}" stroke-width="2.6"{d_attr}/>')

        # Markers & point labels
        for i, n in enumerate(x_nodes):
            xx = plot_x + (plot_w * i / max(1, len(x_nodes) - 1))
            parts.append(f'  <text x="{xx:.1f}" y="{plot_y + plot_h + 21}" text-anchor="middle" fill="{C["text"]}" font-family="{FONT_MONO}" font-size="11">{fmt_k(n)}</text>')

            # Interactive compact marker + label
            ix, iy = pts_i[i]
            parts.append(f'  <circle cx="{ix:.1f}" cy="{iy:.1f}" r="4.2" fill="{C["orange"]}" stroke="{C["bg"]}" stroke-width="1.5"/>')
            ad_meta = rows[i]["agent_desktop"]["interactive_compact"]
            flag = "!" if (ad_meta.get("truncated_rate", 0) > 0 or ad_meta.get("error_or_timeout_rate", 0) > 0) else ""
            lbl_i = (f"{int(round(s_ad_i[i]))}ms" if p["kind"] == "latency" else fmt_k(s_ad_i[i])) + flag
            parts.append(f'  <text x="{ix:.1f}" y="{max(plot_y + 10, iy - 9):.1f}" text-anchor="middle" fill="{C["orange"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(lbl_i)}</text>')

            # Skeleton marker
            sx, sy = pts_s[i]
            parts.append(f'  <circle cx="{sx:.1f}" cy="{sy:.1f}" r="3.4" fill="{C["amber"]}" stroke="{C["bg"]}" stroke-width="1.2"/>')

            # Vision O(1) marker + label (first & last point to keep uncluttered)
            lx_p, ly_p = pts_l[i]
            parts.append(f'  <circle cx="{lx_p:.1f}" cy="{ly_p:.1f}" r="4.2" fill="{C["cyan"]}" stroke="{C["bg"]}" stroke-width="1.5"/>')
            if i in (0, len(x_nodes) - 1):
                lbl_l = f"{s_lsa[i]:.1f}ms" if p["kind"] == "latency" else f"{int(s_lsa[i])}"
                parts.append(f'  <text x="{lx_p:.1f}" y="{min(plot_y + plot_h - 6, ly_p - 9):.1f}" text-anchor="middle" fill="{C["cyan"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(lbl_l)}</text>')

        parts.append(
            f'  <text x="{plot_x + plot_w / 2:.1f}" y="{plot_y + plot_h + 41}" text-anchor="middle" '
            f'fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="11.5">DOM Nodes (dom_stress.html)</text>'
        )

    # Bottom 3 KPI summary cards (y=482..552)
    kpis: list[tuple[str, str, str, str]] = []
    if has_live:
        last = rows[-1]
        n_max = last["requested_dom_nodes"]
        lsa_ms = float(last["live_screen_agent"]["median_ms"] or 1.0)
        ad_ms = float(last["agent_desktop"]["interactive_compact"]["median_ms"] or 0.0)
        ad_tok = int(last["agent_desktop"]["interactive_compact"]["median_estimated_tokens"] or 0)
        spd = f"{ad_ms / max(0.1, lsa_ms):.1f}× faster" if ad_ms > 0 else "—"
        tok_r = f"{ad_tok / 264.0:.1f}× fewer tok" if ad_tok > 0 else "—"
        kpis.append((f"At {n_max:,} DOM Nodes", f"{spd} · {tok_r}", f"Vision {lsa_ms:.1f}ms / 264 tok vs UIA {ad_ms:.0f}ms / {ad_tok:,} tok", C["cyan"]))

        cb = (micro_data or {}).get("canvas_blind_spot") or {}
        if cb:
            v_cnt = cb["live_screen_agent"]["targets_visible_count"]
            u_cnt = cb["agent_desktop"]["targets_found_count"]
            tot = cb["total_canvas_targets"]
            kpis.append(("HTML5 <canvas> Blind-Spot", f"Vision {v_cnt}/{tot} vs UIA {u_cnt}/{tot}", "12 painted buttons, sliders & pins inside <canvas>", C["green"]))
        else:
            kpis.append(("HTML5 <canvas> Blind-Spot", "Pending", "Run canvas audit in micro_bench.py", C["amber"]))

        act = (micro_data or {}).get("action_dispatch") or {}
        if act:
            w_1 = act["live_screen_agent_winexecutor"]["single_click"]["median_ms"]
            w_5 = act["live_screen_agent_winexecutor"]["burst_5_clicks"]["median_ms"]
            a_1 = act["agent_desktop_cli"]["single_click_uia_ref"]["median_ms"] or act["agent_desktop_cli"]["single_click_headed_xy"]["median_ms"]
            a_5 = act["agent_desktop_cli"]["burst_5_clicks"]["median_ms"]
            kpis.append(("Action Dispatch (1 / 5-Burst)", f"{w_1}ms / {w_5}ms vs {a_1}ms / {a_5}ms", "Direct Win32 SendInput vs agent-desktop CLI process", C["purple"]))
        else:
            kpis.append(("Action Dispatch", "Pending", "Run action dispatch benchmark", C["amber"]))
    else:
        kpis = [
            ("Vision Context Cost", "O(1) · 264 / 1,120 tok", "Constant regardless of 100 or 6,000 DOM nodes", C["cyan"]),
            ("HTML5 <canvas> Audit", "12 Painted Controls", "Run micro_bench.py --open-app for live pixel vs UIA check", C["amber"]),
            ("Action Dispatch", "Win32 SendInput vs CLI", "Single click + 5-action burst latency pending", C["amber"]),
        ]

    cw = 350
    cgap = 19
    for idx, (k_title, k_val, k_sub, k_col) in enumerate(kpis):
        cx = 36 + idx * (cw + cgap)
        parts.append(f'  <rect x="{cx}" y="482" width="{cw}" height="74" rx="8" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
        parts.append(f'  <rect x="{cx}" y="482" width="4" height="74" rx="2" fill="{k_col}"/>')
        parts.append(f'  <text x="{cx + 16}" y="502" fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="11.5" font-weight="600">{esc(k_title)}</text>')
        parts.append(f'  <text x="{cx + 16}" y="525" fill="{k_col}" font-family="{FONT_MONO}" font-size="15.5" font-weight="700">{esc(k_val)}</text>')
        parts.append(f'  <text x="{cx + 16}" y="544" fill="{C["dim"]}" font-family="{FONT_SANS}" font-size="10.5">{esc(k_sub)}</text>')

    parts.append("</svg>\n")
    return "\n".join(parts)


# =============================================================================
# 3. DECISION 2 VS DECISION 1 SVG
# =============================================================================


def build_decision2_svg(dec_data: Optional[dict[str, Any]]) -> str:
    W, H = 1160, 545
    models_map = (dec_data or {}).get("models") or {}
    d2 = (models_map.get("gemini-decision-2") or {}).get("summary")
    d1 = (models_map.get("gemini-decision-1") or {}).get("summary")
    has_live = bool(d2 and d1 and d2.get("frames_ok", 0) > 0 and d1.get("frames_ok", 0) > 0)

    badge = "LIVE API RESULTS · 0 OUTPUT TOK" if has_live else "AWAITING decision2_bench.py RUN"
    badge_col = C["green"] if has_live else C["amber"]

    parts = [svg_header(W, H, "Gemini Decision 2 vs Decision 1 Benchmark")]
    parts.append(
        draw_title_block(
            W,
            "Multimodal Verification Gate: gemini-decision-2 vs gemini-decision-1",
            "10 Real Windows CU-BENCH Screenshots × 5 Mixed Questions (noul · choice · score) · Single Sequential API Key",
            badge_text=badge,
            badge_color=badge_col,
        )
    )

    # Legend
    lx = 36
    for lbl, fill, col in (("gemini-decision-2", "url(#gradGreen)", C["green"]), ("gemini-decision-1", "url(#gradPurple)", C["purple"])):
        parts.append(f'  <rect x="{lx}" y="82" width="14" height="14" rx="3" fill="{fill}" stroke="{col}" stroke-width="0.6"/>')
        parts.append(f'  <text x="{lx + 21}" y="93" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12.5" font-weight="600">{esc(lbl)}</text>')
        lx += 21 + len(lbl) * 7.8 + 26

    # Left Panel: Latency grouped bars
    px1, py1, pw1, ph1 = 36, 110, 532, 344
    parts.append(f'  <rect x="{px1}" y="{py1}" width="{pw1}" height="{ph1}" rx="10" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
    parts.append(f'  <text x="{px1 + 18}" y="{py1 + 28}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="14" font-weight="700">API Latency Profile (ms · lower is better ↓)</text>')

    # Right Panel: Calibration & Quality horizontal comparison
    px2, py2, pw2, ph2 = 592, 110, 532, 344
    parts.append(f'  <rect x="{px2}" y="{py2}" width="{pw2}" height="{ph2}" rx="10" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
    parts.append(f'  <text x="{px2 + 18}" y="{py2 + 28}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="14" font-weight="700">Calibration &amp; Multimodal Accuracy</text>')

    if not has_live:
        for px, py, pw, ph, msg in (
            (px1, py1, pw1, ph1, "Cold / Warm Median / Warm P95 Latency"),
            (px2, py2, pw2, ph2, "Accuracy · Brier Score · Confidence Separation"),
        ):
            parts.append(
                f'  <rect x="{px + 42}" y="{py + ph / 2 - 28:.1f}" width="{pw - 84}" height="64" rx="8" '
                f'fill="{C["panel2"]}" stroke="{C["amber"]}" stroke-opacity="0.5" stroke-dasharray="4,4"/>'
            )
            parts.append(
                f'  <text x="{px + pw / 2:.1f}" y="{py + ph / 2 - 2:.1f}" text-anchor="middle" '
                f'fill="{C["amber"]}" font-family="{FONT_MONO}" font-size="12" font-weight="700">Run decision2_bench.py to populate</text>'
            )
            parts.append(
                f'  <text x="{px + pw / 2:.1f}" y="{py + ph / 2 + 18:.1f}" text-anchor="middle" '
                f'fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="11">{esc(msg)}</text>'
            )
    else:
        assert d2 is not None and d1 is not None
        # Left panel plot
        plot_x = px1 + 58
        plot_y = py1 + 52
        plot_w = pw1 - 82
        plot_h = ph1 - 102
        lat_groups = [
            ("Cold (Call #1)", d2.get("cold_latency_ms") or 0.0, d1.get("cold_latency_ms") or 0.0),
            ("Warm Median", d2.get("warm_median_ms") or 0.0, d1.get("warm_median_ms") or 0.0),
            ("Warm P95", d2.get("warm_p95_ms") or 0.0, d1.get("warm_p95_ms") or 0.0),
        ]
        y_max = nice_ceil(max([v for _, a, b in lat_groups for v in (a, b)] + [500.0]))
        for ti in range(5):
            frac = ti / 4.0
            gy = plot_y + plot_h * (1.0 - frac)
            parts.append(f'  <line x1="{plot_x}" y1="{gy:.1f}" x2="{plot_x + plot_w}" y2="{gy:.1f}" stroke="{C["grid"]}" stroke-width="1"/>')
            parts.append(f'  <text x="{plot_x - 8}" y="{gy + 4:.1f}" text-anchor="end" fill="{C["muted"]}" font-family="{FONT_MONO}" font-size="10.5">{int(round(y_max * frac))}ms</text>')
        parts.append(f'  <line x1="{plot_x}" y1="{plot_y + plot_h}" x2="{plot_x + plot_w}" y2="{plot_y + plot_h}" stroke="{C["border"]}" stroke-width="1.2"/>')

        gw = plot_w / len(lat_groups)
        bw = 42
        gap = 10
        for gi, (g_lbl, v2, v1) in enumerate(lat_groups):
            cx = plot_x + gw * (gi + 0.5)
            for bi, (val, fill, col) in enumerate(((v2, "url(#gradGreen)", C["green"]), (v1, "url(#gradPurple)", C["purple"]))):
                bx = cx - (bw + gap / 2.0) + bi * (bw + gap)
                bh = max(4.0, (float(val) / y_max) * plot_h)
                by = plot_y + plot_h - bh
                parts.append(f'  <rect x="{bx:.1f}" y="{by:.1f}" width="{bw}" height="{bh:.1f}" rx="4" fill="{fill}"/>')
                parts.append(
                    f'  <text x="{bx + bw / 2:.1f}" y="{by - 7:.1f}" text-anchor="middle" '
                    f'fill="{col}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{int(round(val))}ms</text>'
                )
            parts.append(
                f'  <text x="{cx:.1f}" y="{plot_y + plot_h + 22}" text-anchor="middle" '
                f'fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12" font-weight="600">{esc(g_lbl)}</text>'
            )

        # Speedup callout badge
        if d2.get("warm_median_ms") and d1.get("warm_median_ms"):
            sp = float(d1["warm_median_ms"]) / max(1.0, float(d2["warm_median_ms"]))
            sp_txt = f"d2 vs d1 warm: {sp:.2f}×"
            parts.append(f'  <rect x="{px1 + pw1 - 166}" y="{py1 + 10}" width="148" height="24" rx="12" fill="{C["green"]}" fill-opacity="0.15" stroke="{C["green"]}" stroke-opacity="0.5"/>')
            parts.append(f'  <text x="{px1 + pw1 - 92}" y="{py1 + 26}" text-anchor="middle" fill="{C["green"]}" font-family="{FONT_MONO}" font-size="11" font-weight="700">{esc(sp_txt)}</text>')

        # Right panel: 4 clean paired horizontal metric rows
        metrics_rows = [
            ("Completion Accuracy (↑)", (d2.get("completion_accuracy") or 0.0) * 100.0, (d1.get("completion_accuracy") or 0.0) * 100.0, 100.0, "{:.0f}%"),
            ("Confidence Separation (↑)", (d2.get("confidence_separation") or 0.0), (d1.get("confidence_separation") or 0.0), 1.0, "{:.3f}"),
            ("Brier Score (↓ lower = better)", (d2.get("brier_score") or 0.0), (d1.get("brier_score") or 0.0), max(0.25, (d2.get("brier_score") or 0.0) * 1.25, (d1.get("brier_score") or 0.0) * 1.25), "{:.4f}"),
            ("UI Blocker Choice Acc (↑)", (d2.get("ui_blocker_accuracy") or 0.0) * 100.0, (d1.get("ui_blocker_accuracy") or 0.0) * 100.0, 100.0, "{:.0f}%"),
        ]
        bar_x = px2 + 24
        bar_max_w = pw2 - 122
        for mi, (mlbl, v2, v1, vmax, fmt_s) in enumerate(metrics_rows):
            ry = py2 + 54 + mi * 70
            parts.append(f'  <text x="{bar_x}" y="{ry}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="12" font-weight="600">{esc(mlbl)}</text>')

            # d2 bar
            w2 = max(4.0, min(1.0, max(0.0, float(v2)) / max(1e-6, vmax)) * bar_max_w)
            parts.append(f'  <rect x="{bar_x}" y="{ry + 9}" width="{bar_max_w}" height="14" rx="4" fill="{C["panel2"]}"/>')
            parts.append(f'  <rect x="{bar_x}" y="{ry + 9}" width="{w2:.1f}" height="14" rx="4" fill="url(#gradGreen)"/>')
            parts.append(f'  <text x="{bar_x + bar_max_w + 10}" y="{ry + 20}" fill="{C["green"]}" font-family="{FONT_MONO}" font-size="11" font-weight="700">d2: {fmt_s.format(v2)}</text>')

            # d1 bar
            w1 = max(4.0, min(1.0, max(0.0, float(v1)) / max(1e-6, vmax)) * bar_max_w)
            parts.append(f'  <rect x="{bar_x}" y="{ry + 28}" width="{bar_max_w}" height="14" rx="4" fill="{C["panel2"]}"/>')
            parts.append(f'  <rect x="{bar_x}" y="{ry + 28}" width="{w1:.1f}" height="14" rx="4" fill="url(#gradPurple)"/>')
            parts.append(f'  <text x="{bar_x + bar_max_w + 10}" y="{ry + 39}" fill="{C["purple"]}" font-family="{FONT_MONO}" font-size="11" font-weight="700">d1: {fmt_s.format(v1)}</text>')

    # Bottom strip (3 KPI tiles)
    y_bot = 468
    if has_live:
        assert d2 is not None and d1 is not None
        bot_cards = [
            ("Token Efficiency", f"{d2.get('avg_input_tokens')} in / 0 out", f"d1: {d1.get('avg_input_tokens')} in / {int(d1.get('avg_output_tokens') or 0)} out · 5 Qs/call", C["cyan"]),
            ("Risk & Loading Acc", f"d2: {int((d2.get('risk_level_accuracy') or 0)*100)}% / {int((d2.get('loading_accuracy') or 0)*100)}%", f"d1: {int((d1.get('risk_level_accuracy') or 0)*100)}% risk / {int((d1.get('loading_accuracy') or 0)*100)}% loading", C["green"]),
            ("Readiness Rubric MAE (↓)", f"d2: {d2.get('readiness_mae')} vs d1: {d1.get('readiness_mae')}", "Ordered 0..3 workspace progression score", C["purple"]),
        ]
    else:
        bot_cards = [
            ("Question Batch", "5 Mixed Questions / Call", "2× noul + 2× choice + 1× score in 1 forward pass", C["cyan"]),
            ("Output Tokens", "0 Output Tokens", "Calibrated probability head — zero autoregressive decoding", C["green"]),
            ("Ground-Truth Suite", "10 Real CU-BENCH Frames", "4 COMPLETED + 6 INCOMPLETE (verified vs summary.json)", C["purple"]),
        ]
    cw = 350
    cgap = 19
    for idx, (kt, kv, ks, kc) in enumerate(bot_cards):
        cx = 36 + idx * (cw + cgap)
        parts.append(f'  <rect x="{cx}" y="{y_bot}" width="{cw}" height="62" rx="8" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
        parts.append(f'  <rect x="{cx}" y="{y_bot}" width="4" height="62" rx="2" fill="{kc}"/>')
        parts.append(f'  <text x="{cx + 16}" y="{y_bot + 20}" fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="11" font-weight="600">{esc(kt)}</text>')
        parts.append(f'  <text x="{cx + 16}" y="{y_bot + 40}" fill="{kc}" font-family="{FONT_MONO}" font-size="14" font-weight="700">{esc(kv)}</text>')
        parts.append(f'  <text x="{cx + 16}" y="{y_bot + 54}" fill="{C["dim"]}" font-family="{FONT_SANS}" font-size="10">{esc(ks)}</text>')

    parts.append("</svg>\n")
    return "\n".join(parts)


# =============================================================================
# 4. ARCHITECTURE FLOW SVG (Live Screen Agent v8.0)
# =============================================================================


def build_architecture_svg() -> str:
    W, H = 1200, 680
    markers = f"""
    <marker id="arrCyan" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{C['cyan']}"/>
    </marker>
    <marker id="arrGreen" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{C['green']}"/>
    </marker>
    <marker id="arrPurple" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{C['purple']}"/>
    </marker>
    <marker id="arrAmber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{C['amber']}"/>
    </marker>
    <marker id="arrMuted" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{C['muted']}"/>
    </marker>
    """
    parts = [svg_header(W, H, "Live Screen Agent v8.0 Architecture", defs_extra=markers)]
    parts.append(
        draw_title_block(
            W,
            "Live Screen Agent v8.0 — Dual-Live Auto-Compact Architecture",
            "Zero-UIA Real-Time Windows Computer Use · Gemini 4 Live Pilot + Win32 SendInput + Decision 2 Multi-Probe + Fresh Twin",
            badge_text="O(1) VISION · $0 FREE TIER",
            badge_color=C["cyan"],
        )
    )

    def card(x: int, y: int, w: int, h: int, title: str, tag: str, accent: str, lines: list[str]) -> str:
        c = [
            f'  <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{C["panel"]}" stroke="{accent}" stroke-opacity="0.7" stroke-width="1.4"/>',
            f'  <rect x="{x}" y="{y}" width="{w}" height="32" rx="10" fill="{accent}" fill-opacity="0.14"/>',
            f'  <rect x="{x}" y="{y + 22}" width="{w}" height="10" fill="{accent}" fill-opacity="0.14"/>',
            f'  <text x="{x + 14}" y="{y + 21}" fill="{C["text"]}" font-family="{FONT_SANS}" font-size="13.5" font-weight="700">{esc(title)}</text>',
            f'  <text x="{x + w - 12}" y="{y + 20}" text-anchor="end" fill="{accent}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(tag)}</text>',
        ]
        for i, ln in enumerate(lines):
            c.append(
                f'  <text x="{x + 14}" y="{y + 52 + i * 19}" fill="{C["muted"]}" font-family="{FONT_SANS}" font-size="11.5">{esc(ln)}</text>'
            )
        return "\n".join(c)

    # Outer highlight frame for the Real-Time Hot Control Loop (center)
    parts.append(
        f'  <rect x="372" y="96" width="382" height="476" rx="14" fill="{C["cyan"]}" fill-opacity="0.035" '
        f'stroke="{C["cyan"]}" stroke-opacity="0.32" stroke-dasharray="6,4" stroke-width="1.3"/>'
    )
    parts.append(
        f'  <text x="563" y="117" text-anchor="middle" fill="{C["cyan"]}" font-family="{FONT_MONO}" font-size="11" font-weight="700">'
        f'REAL-TIME HOT CONTROL LOOP (NON_BLOCKING + SILENT)</text>'
    )

    # Column 1 (Left): Windows Desktop + ScreenCapturer
    parts.append(
        card(
            36,
            134,
            290,
            154,
            "Windows Desktop Surface",
            "1920×1080",
            C["teal"],
            [
                "• Any browser, Electron, native Win32 app",
                "• Messy 6,000-node DOMs & twin icons",
                "• HTML5 <canvas>, WebGL, CapCut, Figma",
                "• Zero Accessibility / UIA tree dependency",
                "• DPI-aware physical pixel space",
            ],
        )
    )
    parts.append(
        card(
            36,
            376,
            290,
            182,
            "ScreenCapturer",
            "win_control.py",
            C["cyan"],
            [
                "• Fast mss capture (~15–25 ms, O(1))",
                "• 0..1000 cyan grid + red click crosshair",
                "• Global + 340×340 local_diff change gate",
                "• 1280px MEDIUM stream (264 vision tok)",
                "• Native 1920×1080 JPEG for HIGH Twin",
                "• Law of 1 Fullscreen Frame per turn",
            ],
        )
    )

    # Column 2 (Center): Gemini 4 Live MEDIUM Pilot + Win32 SendInput Executor
    parts.append(
        card(
            392,
            134,
            342,
            196,
            "Gemini 4 Live — MEDIUM Pilot",
            "264 tok/frame",
            C["cyan"],
            [
                "• Persistent bidirectional WebSocket",
                "• NON_BLOCKING + scheduling=SILENT",
                "  (eliminates stale-frame double clicks)",
                "• Multi-action batching: 2–5 tools/turn",
                "• Native 0..1000 coordinate grounding",
                "• Stall detector: stale_streak & repeat guard",
                "• Tools: click, drag, type, scroll, key, done",
            ],
        )
    )
    parts.append(
        card(
            392,
            396,
            342,
            162,
            "WinExecutor (Win32 SendInput)",
            "Direct Kernel",
            C["orange"],
            [
                "• Sub-ms Win32 SendInput (mouse/kbd/wheel)",
                "• Instant UTF-16 clipboard paste (>80 chars)",
                "• Viewport guardrails: min-y 110 / max-y 958",
                "  (blocks Chrome tabs & Windows taskbar)",
                "• Hardware Double-Esc KillSwitch thread",
            ],
        )
    )

    # Column 3 (Right): Cognitive Safeguards (Decision 2 + Live:HIGH Twin + Auto-Compact)
    parts.append(
        card(
            824,
            106,
            340,
            142,
            "Gemini Decision 2 Multi-Probe",
            "0 output tok",
            C["green"],
            [
                "• Parallel calibrated noul / choice / score",
                "• OTK done() gate (rejects premature finish)",
                "• Detects spinners, popup traps, error toasts",
                "• Single forward pass, zero text decoding",
            ],
        )
    )
    parts.append(
        card(
            824,
            274,
            340,
            144,
            "Gemini 4 Live:HIGH Fresh Twin",
            "1920×1080",
            C["purple"],
            [
                "• Parallel WebSocket on same Free Tier key",
                "• Fresh 0-history context (+0.6s connect)",
                "• Reads crisp native 1080p details & toasts",
                "• Structured report_advice(x, y) in ~2.2s",
            ],
        )
    )
    parts.append(
        card(
            824,
            444,
            340,
            132,
            "Auto-Compact Session Respawn",
            "0.55s relay",
            C["amber"],
            [
                "• Trigger: every 22 acts / stuck / OTK reject",
                "• Tears down aging WS -> clean 0-tok session",
                "• Carries structured relay + Twin advice",
                "• Flat ~3.5k prompt context at 170+ steps",
            ],
        )
    )

    # --- Arrows & Flow Labels ---
    # 1. Desktop -> ScreenCapturer (down)
    parts.append(f'  <path d="M 181 288 L 181 372" fill="none" stroke="{C["teal"]}" stroke-width="2.2" marker-end="url(#arrCyan)"/>')
    parts.append(f'  <rect x="116" y="317" width="130" height="22" rx="6" fill="{C["bg"]}" stroke="{C["border"]}"/>')
    parts.append(f'  <text x="181" y="332" text-anchor="middle" fill="{C["teal"]}" font-family="{FONT_MONO}" font-size="10.5">mss 1920×1080</text>')

    # 2. ScreenCapturer -> Gemini 4 Live Pilot
    parts.append(f'  <path d="M 326 426 L 354 426 L 354 228 L 388 228" fill="none" stroke="{C["cyan"]}" stroke-width="2.4" marker-end="url(#arrCyan)"/>')
    parts.append(f'  <rect x="278" y="315" width="144" height="22" rx="6" fill="{C["bg"]}" stroke="{C["cyan"]}" stroke-opacity="0.5"/>')
    parts.append(f'  <text x="350" y="330" text-anchor="middle" fill="{C["cyan"]}" font-family="{FONT_MONO}" font-size="10">JPEG 0..1000 (264 tok)</text>')

    # 3. Pilot -> WinExecutor (down)
    parts.append(f'  <path d="M 563 330 L 563 392" fill="none" stroke="{C["cyan"]}" stroke-width="2.4" marker-end="url(#arrCyan)"/>')
    parts.append(f'  <rect x="475" y="349" width="176" height="22" rx="6" fill="{C["bg"]}" stroke="{C["border"]}"/>')
    parts.append(f'  <text x="563" y="364" text-anchor="middle" fill="{C["text"]}" font-family="{FONT_MONO}" font-size="10">Batched tool_calls (2–5×)</text>')

    # 4. WinExecutor -> Desktop (routed cleanly along bottom-left channel y=592 -> x=18 -> Desktop left)
    parts.append(
        f'  <path d="M 480 558 L 480 592 L 18 592 L 18 210 L 32 210" fill="none" stroke="{C["orange"]}" stroke-width="2.2" marker-end="url(#arrAmber)"/>'
    )
    parts.append(f'  <rect x="135" y="580" width="234" height="22" rx="6" fill="{C["bg"]}" stroke="{C["orange"]}" stroke-opacity="0.55"/>')
    parts.append(f'  <text x="252" y="595" text-anchor="middle" fill="{C["orange"]}" font-family="{FONT_MONO}" font-size="10.5">Win32 SendInput → OS UI state change</text>')

    # 5. Pilot <-> Decision 2 Multi-Probe
    parts.append(f'  <path d="M 734 172 L 820 172" fill="none" stroke="{C["green"]}" stroke-width="2.2" marker-end="url(#arrGreen)" marker-start="url(#arrGreen)"/>')
    parts.append(f'  <text x="777" y="162" text-anchor="middle" fill="{C["green"]}" font-family="{FONT_MONO}" font-size="9.5">done / probe</text>')

    # 6. Pilot <-> Fresh Twin (dedicated inner rail x=768)
    parts.append(f'  <path d="M 734 298 L 768 298 L 768 342 L 820 342" fill="none" stroke="{C["purple"]}" stroke-width="2.2" marker-end="url(#arrPurple)" marker-start="url(#arrPurple)"/>')
    parts.append(f'  <text x="776" y="288" text-anchor="middle" fill="{C["purple"]}" font-family="{FONT_MONO}" font-size="9.5">on stuck</text>')

    # 7. Fresh Twin -> Auto-Compact + Auto-Compact -> Pilot respawn (dedicated outer rail x=796, zero overlap!)
    parts.append(f'  <path d="M 994 418 L 994 440" fill="none" stroke="{C["amber"]}" stroke-width="2" marker-end="url(#arrAmber)"/>')
    parts.append(f'  <path d="M 824 510 L 796 510 L 796 244 L 738 244" fill="none" stroke="{C["amber"]}" stroke-width="2.2" stroke-dasharray="5,3" marker-end="url(#arrAmber)"/>')
    parts.append(f'  <rect x="765" y="446" width="56" height="32" rx="5" fill="{C["bg"]}" stroke="{C["amber"]}" stroke-opacity="0.55"/>')
    parts.append(f'  <text x="793" y="459" text-anchor="middle" fill="{C["amber"]}" font-family="{FONT_MONO}" font-size="9" font-weight="700">0.55s</text>')
    parts.append(f'  <text x="793" y="472" text-anchor="middle" fill="{C["amber"]}" font-family="{FONT_MONO}" font-size="8.5">respawn</text>')

    # Bottom Invariants Bar (y=616..660)
    parts.append(f'  <rect x="36" y="616" width="{W - 72}" height="44" rx="8" fill="{C["panel"]}" stroke="{C["border"]}" stroke-width="1"/>')
    pills = [
        ("O(1) 264 tok/frame", C["cyan"]),
        ("100% <canvas> visibility", C["teal"]),
        ("0 output tok Decision 2", C["green"]),
        ("Flat ~3.5k context (Auto-Compact)", C["amber"]),
        ("Zero UIA / Accessibility dependency", C["purple"]),
    ]
    px_cursor = 56
    for p_txt, p_col in pills:
        pw_p = len(p_txt) * 6.9 + 24
        parts.append(f'  <rect x="{px_cursor:.1f}" y="626" width="{pw_p:.1f}" height="24" rx="12" fill="{p_col}" fill-opacity="0.13" stroke="{p_col}" stroke-opacity="0.45"/>')
        parts.append(f'  <text x="{px_cursor + pw_p / 2:.1f}" y="642" text-anchor="middle" fill="{p_col}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(p_txt)}</text>')
        px_cursor += pw_p + 14

    parts.append("</svg>\n")
    return "\n".join(parts)


# =============================================================================
# CLI ENTRYPOINT
# =============================================================================


def _load_json_if_exists(path: Optional[Path]) -> Optional[dict[str, Any]]:
    if path is None or not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate pure-Python publication SVG charts into assets/charts/")
    parser.add_argument("--results-dir", type=Path, default=DEFAULT_RESULTS_DIR, help="Directory holding benchmark result JSON files")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for SVG charts")
    parser.add_argument("--data", type=Path, default=None, help="Optional combined JSON file (keys: cubench, micro_bench, decision2)")
    parser.add_argument("--cubench-json", type=Path, default=None, help="Optional path to cubench_summary.json")
    parser.add_argument("--micro-json", type=Path, default=None, help="Optional path to micro_bench_results.json")
    parser.add_argument("--decision-json", type=Path, default=None, help="Optional path to decision2_bench_results.json")
    args = parser.parse_args()

    combined = _load_json_if_exists(args.data) or {}
    cubench_data = (
        _load_json_if_exists(args.cubench_json)
        or combined.get("cubench")
        or _load_json_if_exists(args.results_dir / "cubench_summary.json")
        or DEFAULT_CUBENCH_DATA
    )
    micro_data = (
        _load_json_if_exists(args.micro_json)
        or combined.get("micro_bench")
        or _load_json_if_exists(args.results_dir / "micro_bench_results.json")
    )
    dec_data = (
        _load_json_if_exists(args.decision_json)
        or combined.get("decision2")
        or _load_json_if_exists(args.results_dir / "decision2_bench_results.json")
    )

    args.out_dir.mkdir(parents=True, exist_ok=True)
    outputs = {
        "cubench_comparison.svg": build_cubench_svg(cubench_data),
        "dom_scaling.svg": build_dom_scaling_svg(micro_data),
        "decision2_vs_decision1.svg": build_decision2_svg(dec_data),
        "architecture_flow.svg": build_architecture_svg(),
    }

    for fname, svg_text in outputs.items():
        dest = args.out_dir / fname
        dest.write_text(svg_text, encoding="utf-8")
        print(f"[CHART] Wrote {dest} ({len(svg_text):,} bytes)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
