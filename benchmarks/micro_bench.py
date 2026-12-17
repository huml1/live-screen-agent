"""Reproducible Head-to-Head Micro-Benchmark: live_screen_agent vs vercel-labs/agent-desktop v1.2.0.

Measures 3 honest systems categories on Windows Default desktop:
  A) DOM Scaling (100 -> 6,000 nodes): observation latency, payload/tokens, UIA completeness/errors.
  B) Canvas Blind-Spot Visibility Audit (12 interactive controls painted on HTML5 <canvas>).
  C) Action Execution Dispatch Latency (single click + 5-action burst on safe target inside temp app).

Safety guarantees:
  - With --open-app, launches an isolated temporary Chrome --app window with a fresh temp
    --user-data-dir so personal Chrome profiles/tabs are NEVER touched.
  - Terminates ONLY its own temporary Chrome PID tree on exit.
  - Supports --dry-run / --self-test for zero-UI verification.
"""
from __future__ import annotations

import argparse
import ctypes
import io
import json
import math
import os
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from ctypes import wintypes
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageDraw

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

BENCH_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BENCH_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from win_control import (  # noqa: E402
    MonitorRect,
    ScreenCapturer,
    WinExecutor,
    enable_dpi_awareness,
    focus_window_by_query,
    get_monitor_rect,
    list_visible_windows,
)

DEFAULT_DOM_HTML = BENCH_DIR / "dom_stress.html"
DEFAULT_OUTPUT_JSON = BENCH_DIR / "results" / "micro_bench_results.json"
DEFAULT_CANVAS_PROOF = BENCH_DIR / "results" / "canvas_audit_capture.jpg"
DEFAULT_RUNNER_PY = Path.home() / ".gemini" / "config" / "skills" / "agent-desktop" / "scripts" / "runner.py"
DEFAULT_AD_EXE = (
    Path(os.getenv("APPDATA", str(Path.home() / "AppData" / "Roaming")))
    / "npm"
    / "node_modules"
    / "agent-desktop"
    / "bin"
    / "agent-desktop-win32-x64.exe"
)

# Gemini Live documented fixed per-frame Vision token costs (O(1) w.r.t. DOM size)
VISION_TOKENS_MEDIUM = 264
VISION_TOKENS_HIGH = 1120

# Exact 12 painted controls inside dom_stress.html (<canvas width="1120" height="420">)
CANVAS_W = 1120
CANVAS_H = 420
CANVAS_TARGETS: list[dict[str, Any]] = [
    {"id": "btn_export", "kind": "button", "label": "EXPORT 4K", "x": 32, "y": 28, "w": 230, "h": 64},
    {"id": "btn_lut", "kind": "button", "label": "APPLY LUT", "x": 300, "y": 28, "w": 230, "h": 64},
    {"id": "btn_split", "kind": "button", "label": "SPLIT CLIP", "x": 568, "y": 28, "w": 230, "h": 64},
    {"id": "btn_sync", "kind": "button", "label": "AUTO SYNC", "x": 836, "y": 28, "w": 252, "h": 64},
    {"id": "sld_exp", "kind": "slider", "label": "EXPOSURE 72%", "x": 32, "y": 142, "w": 230, "h": 72},
    {"id": "sld_con", "kind": "slider", "label": "CONTRAST 58%", "x": 300, "y": 142, "w": 230, "h": 72},
    {"id": "sld_sat", "kind": "slider", "label": "SATURATION 84%", "x": 568, "y": 142, "w": 230, "h": 72},
    {"id": "sld_shp", "kind": "slider", "label": "SHARPNESS 40%", "x": 836, "y": 142, "w": 252, "h": 72},
    {"id": "pin_a", "kind": "pin", "label": "PIN ALPHA-01", "x": 32, "y": 274, "w": 230, "h": 108},
    {"id": "pin_b", "kind": "pin", "label": "PIN BETA-02", "x": 300, "y": 274, "w": 230, "h": 108},
    {"id": "pin_c", "kind": "pin", "label": "PIN GAMMA-03", "x": 568, "y": 274, "w": 230, "h": 108},
    {"id": "pin_d", "kind": "pin", "label": "PIN DELTA-04", "x": 836, "y": 274, "w": 252, "h": 108},
]


# --- Statistical helpers ---


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(float(ordered[0]), 2)
    rank = (pct / 100.0) * (len(ordered) - 1)
    lo = int(math.floor(rank))
    hi = min(len(ordered) - 1, int(math.ceil(rank)))
    frac = rank - lo
    val = ordered[lo] + (ordered[hi] - ordered[lo]) * frac
    return round(float(val), 2)


def summarize_ms(values: list[float]) -> dict[str, Any]:
    if not values:
        return {"samples_ms": [], "median_ms": None, "mean_ms": None, "p95_ms": None, "min_ms": None, "max_ms": None}
    rounded = [round(v, 2) for v in values]
    return {
        "samples_ms": rounded,
        "median_ms": round(float(statistics.median(rounded)), 2),
        "mean_ms": round(float(statistics.mean(rounded)), 2),
        "p95_ms": percentile(rounded, 95.0),
        "min_ms": round(float(min(rounded)), 2),
        "max_ms": round(float(max(rounded)), 2),
    }


def estimate_llm_tokens(text: str) -> int:
    return int(round(len(text) / 4.0))


def count_tree_nodes(node: Any) -> int:
    if isinstance(node, dict):
        total = 1
        children = node.get("children")
        if isinstance(children, list):
            for ch in children:
                total += count_tree_nodes(ch)
        return total
    if isinstance(node, list):
        return sum(count_tree_nodes(item) for item in node)
    return 0


# --- Binary detection & Windows helpers ---


def find_chrome_exe() -> Optional[str]:
    candidates = [
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LocalAppData", "")) / "Google/Chrome/Application/chrome.exe",
    ]
    for path in candidates:
        if path.is_file():
            return str(path)
    which = shutil.which("chrome") or shutil.which("chrome.exe")
    return which


def detect_agent_desktop(prefer_runner: bool = False) -> dict[str, Any]:
    """Auto-detect native agent-desktop executable and optional runner.py wrapper."""
    native_exe: Optional[str] = None
    if DEFAULT_AD_EXE.is_file():
        native_exe = str(DEFAULT_AD_EXE)
    else:
        for name in ("agent-desktop-win32-x64.exe", "agent-desktop.exe", "agent-desktop.cmd", "agent-desktop"):
            hit = shutil.which(name)
            if hit:
                native_exe = hit
                break
    runner_py = str(DEFAULT_RUNNER_PY) if DEFAULT_RUNNER_PY.is_file() else None
    mode = "runner_py" if (prefer_runner and runner_py) else ("direct_exe" if native_exe else ("runner_py" if runner_py else "missing"))
    return {
        "mode": mode,
        "native_exe": native_exe,
        "runner_py": runner_py,
    }


class _RECT(ctypes.Structure):
    _fields_ = [
        ("left", wintypes.LONG),
        ("top", wintypes.LONG),
        ("right", wintypes.LONG),
        ("bottom", wintypes.LONG),
    ]


def get_window_rect_px(hwnd: int) -> Optional[tuple[int, int, int, int]]:
    u32 = ctypes.WinDLL("user32", use_last_error=True)
    rect = _RECT()
    if not u32.GetWindowRect(wintypes.HWND(hwnd), ctypes.byref(rect)):
        return None
    return int(rect.left), int(rect.top), int(rect.right), int(rect.bottom)


class AgentDesktopClient:
    """Thin, honest subprocess client for vercel-labs/agent-desktop."""

    def __init__(self, prefer_runner: bool = False) -> None:
        self.info = detect_agent_desktop(prefer_runner=prefer_runner)
        self.mode = self.info["mode"]
        self.native_exe = self.info["native_exe"]
        self.runner_py = self.info["runner_py"]
        if self.mode == "missing":
            raise FileNotFoundError(
                "Could not locate agent-desktop binary or runner.py. "
                f"Checked {DEFAULT_AD_EXE} and {DEFAULT_RUNNER_PY}."
            )

    def _build_cmd(self, args: list[str]) -> list[str]:
        if self.mode == "direct_exe" and self.native_exe:
            return [self.native_exe] + list(args)
        assert self.runner_py is not None
        return [sys.executable, self.runner_py] + list(args)

    def run(self, args: list[str], timeout_s: float = 30.0) -> dict[str, Any]:
        cmd = self._build_cmd(args)
        t0 = time.perf_counter()
        timed_out = False
        stdout_text = ""
        stderr_text = ""
        returncode = -1
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout_s,
                creationflags=0x08000000 if os.name == "nt" else 0,
            )
            stdout_text = proc.stdout or ""
            stderr_text = proc.stderr or ""
            returncode = int(proc.returncode)
        except subprocess.TimeoutExpired as exc:
            timed_out = True
            if isinstance(exc.stdout, bytes):
                stdout_text = exc.stdout.decode("utf-8", errors="replace")
            elif isinstance(exc.stdout, str):
                stdout_text = exc.stdout
            if isinstance(exc.stderr, bytes):
                stderr_text = exc.stderr.decode("utf-8", errors="replace")
            elif isinstance(exc.stderr, str):
                stderr_text = exc.stderr
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        parsed: Optional[dict[str, Any]] = None
        if stdout_text.strip():
            try:
                parsed = json.loads(stdout_text)
            except json.JSONDecodeError:
                # Some CLI failures print extra lines before/after JSON
                start = stdout_text.find("{")
                end = stdout_text.rfind("}")
                if start >= 0 and end > start:
                    try:
                        parsed = json.loads(stdout_text[start : end + 1])
                    except json.JSONDecodeError:
                        parsed = None

        ok = bool(parsed and parsed.get("ok") is True and not timed_out and returncode == 0)
        err_code = None
        err_msg = None
        if timed_out:
            err_code = "SUBPROCESS_TIMEOUT"
            err_msg = f"Command exceeded {timeout_s}s timeout"
        elif parsed and parsed.get("ok") is False:
            err_obj = parsed.get("error") or {}
            err_code = err_obj.get("code") or "STRUCTURED_ERROR"
            err_msg = err_obj.get("message")
        elif not ok:
            err_code = f"EXIT_{returncode}"
            err_msg = (stderr_text or stdout_text)[:200].strip()

        return {
            "ok": ok,
            "timed_out": timed_out,
            "returncode": returncode,
            "latency_ms": dt_ms,
            "stdout_bytes": len(stdout_text.encode("utf-8", errors="replace")),
            "stdout_chars": len(stdout_text),
            "estimated_tokens": estimate_llm_tokens(stdout_text),
            "stdout_text": stdout_text,
            "parsed": parsed,
            "error_code": err_code,
            "error_message": err_msg,
        }

    def ensure_desktop_access(self) -> None:
        """Verify list-windows works in current mode; fall back to runner.py if isolated from Default desktop."""
        probe = self.run(["list-windows"], timeout_s=15.0)
        if probe["ok"]:
            return
        if self.mode == "direct_exe" and self.runner_py:
            print(
                f"[WARN] direct_exe list-windows failed ({probe.get('error_code')}: {probe.get('error_message')}); "
                "falling back to runner.py for WinSta0\\Default desktop bridge."
            )
            self.mode = "runner_py"

    def find_window_id(self, title_substring: str = "DOM-STRESS-BENCH") -> Optional[str]:
        res = self.run(["list-windows"], timeout_s=15.0)
        if not res["ok"] or not isinstance(res["parsed"], dict):
            return None
        data = res["parsed"].get("data")
        windows: list[Any] = []
        if isinstance(data, list):
            windows = data
        elif isinstance(data, dict):
            windows = data.get("windows") or data.get("items") or []
        needle = title_substring.lower()
        for win in windows:
            if not isinstance(win, dict):
                continue
            title = str(win.get("title") or win.get("name") or "")
            if needle in title.lower():
                wid = win.get("id") or win.get("window_id")
                if wid:
                    return str(wid)
        return None


class IsolatedChromeApp:
    """Launches a temporary Chrome --app window with its own temp --user-data-dir and cleans it up cleanly."""

    def __init__(self, chrome_exe: str, url: str, title_needle: str = "DOM-STRESS-BENCH") -> None:
        self.chrome_exe = chrome_exe
        self.url = url
        self.title_needle = title_needle
        self.tmp_dir: Optional[Path] = None
        self.proc: Optional[subprocess.Popen[bytes]] = None
        self.hwnd: Optional[int] = None
        self.window_title: str = ""

    def __enter__(self) -> "IsolatedChromeApp":
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="live_agent_dom_stress_"))
        cmd = [
            self.chrome_exe,
            f"--user-data-dir={self.tmp_dir}",
            f"--app={self.url}",
            "--window-size=1440,900",
            "--window-position=80,50",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-default-apps",
            "--disable-extensions",
            "--disable-sync",
            "--force-renderer-accessibility",
            "--new-window",
        ]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        deadline = time.monotonic() + 18.0
        while time.monotonic() < deadline:
            for hwnd, title in list_visible_windows():
                if self.title_needle.lower() in title.lower():
                    self.hwnd = hwnd
                    self.window_title = title
                    break
            if self.hwnd:
                break
            time.sleep(0.25)

        if not self.hwnd:
            self.close()
            raise RuntimeError(f"Temporary Chrome --app window matching {self.title_needle!r} did not appear in 18s")

        focus_window_by_query(self.title_needle, maximize=True)
        time.sleep(0.6)
        return self

    def close(self) -> None:
        if self.proc is not None:
            pid = self.proc.pid
            try:
                self.proc.terminate()
                self.proc.wait(timeout=3.0)
            except Exception:
                try:
                    subprocess.run(
                        ["taskkill", "/F", "/T", "/PID", str(pid)],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=6.0,
                        creationflags=0x08000000 if os.name == "nt" else 0,
                    )
                except Exception:
                    pass
            self.proc = None
        time.sleep(0.35)
        if self.tmp_dir and self.tmp_dir.exists():
            shutil.rmtree(self.tmp_dir, ignore_errors=True)
            self.tmp_dir = None

    def __exit__(self, _exc_type: Any, _exc: Any, _tb: Any) -> None:
        self.close()


# --- Programmatic Canvas Pixel Verification ---


def detect_canvas_and_verify_targets(img: Image.Image) -> dict[str, Any]:
    """Locate the #00e5ff-bordered <canvas> in a captured screenshot and verify pixel presence of all 12 controls.

    100% programmatic: detects the cyan canvas border bounding box in RGB space, maps each of the
    12 known control regions inside the canvas, and checks active foreground pixel ratio against
    the dark canvas background (#0b1220).
    """
    rgb = img.convert("RGB")
    w, h = rgb.size
    pixels = rgb.load()

    # Scan for cyan border pixels (#00e5ff -> R<45, G>180, B>200) ignoring top browser chrome (y < 70)
    cyan_x_counts: dict[int, int] = {}
    cyan_y_counts: dict[int, int] = {}
    y_start = min(h, int(h * 0.06))
    y_end = int(h * 0.96)
    for y in range(y_start, y_end, 2):
        for x in range(0, w, 2):
            r, g, b = pixels[x, y]
            if r < 55 and g > 175 and b > 205:
                cyan_x_counts[x] = cyan_x_counts.get(x, 0) + 1
                cyan_y_counts[y] = cyan_y_counts.get(y, 0) + 1

    # Border lines have high pixel support (at least 40 sampled hits along horizontal/vertical edge)
    xs = sorted(x for x, c in cyan_x_counts.items() if c >= 35)
    ys = sorted(y for y, c in cyan_y_counts.items() if c >= 60)

    if len(xs) < 2 or len(ys) < 2:
        return {
            "canvas_detected": False,
            "canvas_bbox_px": None,
            "targets_visible_count": 0,
            "total_targets": len(CANVAS_TARGETS),
            "per_target": [],
        }

    cx0, cx1 = xs[0], xs[-1]
    cy0, cy1 = ys[0], ys[-1]
    cw = max(1, cx1 - cx0)
    ch = max(1, cy1 - cy0)

    bg_r, bg_g, bg_b = 11, 18, 32  # #0b1220
    per_target: list[dict[str, Any]] = []
    visible_count = 0

    for t in CANVAS_TARGETS:
        rx0 = cx0 + int(round((t["x"] / CANVAS_W) * cw))
        ry0 = cy0 + int(round((t["y"] / CANVAS_H) * ch))
        rx1 = cx0 + int(round(((t["x"] + t["w"]) / CANVAS_W) * cw))
        ry1 = cy0 + int(round(((t["y"] + t["h"]) / CANVAS_H) * ch))

        rx0 = max(0, min(w - 1, rx0))
        ry0 = max(0, min(h - 1, ry0))
        rx1 = max(rx0 + 2, min(w, rx1))
        ry1 = max(ry0 + 2, min(h, ry1))

        total_px = 0
        active_px = 0
        bright_px = 0
        for py in range(ry0, ry1, 2):
            for px in range(rx0, rx1, 2):
                r, g, b = pixels[px, py]
                dist = abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)
                total_px += 1
                if dist > 45:
                    active_px += 1
                if (r + g + b) > 340:  # crisp text/border highlight pixels
                    bright_px += 1

        active_ratio = active_px / max(1, total_px)
        bright_ratio = bright_px / max(1, total_px)
        # Every drawn control (colored button / dark-card slider with bright track+label / pin with icon+label)
        # has strong foreground coverage AND crisp bright label/highlight strokes.
        visible = active_ratio >= 0.12 and bright_ratio >= 0.025
        if visible:
            visible_count += 1
        per_target.append(
            {
                "id": t["id"],
                "kind": t["kind"],
                "label": t["label"],
                "bbox_px": [rx0, ry0, rx1, ry1],
                "active_pixel_ratio": round(active_ratio, 3),
                "bright_pixel_ratio": round(bright_ratio, 3),
                "visible_in_pixels": visible,
            }
        )

    return {
        "canvas_detected": True,
        "canvas_bbox_px": [cx0, cy0, cx1, cy1],
        "canvas_size_px": [cw, ch],
        "targets_visible_count": visible_count,
        "total_targets": len(CANVAS_TARGETS),
        "per_target": per_target,
    }


# --- Benchmark Sections ---


def bench_dom_scaling(
    dom_html: Path,
    dom_sizes: list[int],
    runs_per_size: int,
    open_app: bool,
    chrome_exe: Optional[str],
    ad: AgentDesktopClient,
    capturer: ScreenCapturer,
    snapshot_timeout_ms: int = 15000,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    base_url = dom_html.resolve().as_uri()

    for n in dom_sizes:
        url = f"{base_url}?nodes={n}&canvas=0"
        print(f"\n[A] DOM Scaling -> {n} nodes ({url})")

        def _measure_current_window(window_id: str) -> dict[str, Any]:
            # Warm-up 1 capture + 1 skeleton snapshot so Chromium UIA tree is initialized fairly
            capturer.capture_jpeg_with_metrics(force=True)
            ad.run(
                ["snapshot", "--window-id", window_id, "--skeleton", "-i", "--compact", "--timeout-ms", "10000"],
                timeout_s=25.0,
            )

            # 1) live_screen_agent ScreenCapturer (5 runs)
            lsa_latencies: list[float] = []
            lsa_payload_kbs: list[float] = []
            for _ in range(runs_per_size):
                t0 = time.perf_counter()
                jpeg, _gdiff, _ldiff = capturer.capture_jpeg_with_metrics(force=True)
                dt_ms = (time.perf_counter() - t0) * 1000.0
                lsa_latencies.append(dt_ms)
                lsa_payload_kbs.append((len(jpeg) if jpeg else 0) / 1024.0)

            # 2) agent-desktop snapshot (-i --compact) AND (--skeleton -i --compact)
            ad_modes: dict[str, list[str]] = {
                "interactive_compact": [
                    "snapshot",
                    "--window-id",
                    window_id,
                    "-i",
                    "--compact",
                    "--timeout-ms",
                    str(snapshot_timeout_ms),
                ],
                "skeleton_compact": [
                    "snapshot",
                    "--window-id",
                    window_id,
                    "--skeleton",
                    "-i",
                    "--compact",
                    "--timeout-ms",
                    str(snapshot_timeout_ms),
                ],
            }
            ad_results: dict[str, Any] = {}
            for mode_name, cmd_args in ad_modes.items():
                latencies: list[float] = []
                bytes_list: list[int] = []
                tok_list: list[int] = []
                ref_counts: list[int] = []
                tree_nodes_list: list[int] = []
                nodes_observed_list: list[int] = []
                complete_count = 0
                truncated_count = 0
                identity_unproven_count = 0
                error_count = 0
                error_codes: list[str] = []

                for _ in range(runs_per_size):
                    res = ad.run(cmd_args, timeout_s=max(30.0, snapshot_timeout_ms / 1000.0 + 15.0))
                    latencies.append(res["latency_ms"])
                    bytes_list.append(res["stdout_bytes"])
                    tok_list.append(res["estimated_tokens"])

                    if not res["ok"]:
                        error_count += 1
                        if res["error_code"]:
                            error_codes.append(str(res["error_code"]))
                        continue

                    data = (res["parsed"] or {}).get("data") or {}
                    if data.get("complete") is True:
                        complete_count += 1
                    if data.get("truncated") is True:
                        truncated_count += 1
                    if data.get("identity_unproven") is True:
                        identity_unproven_count += 1

                    rc = data.get("ref_count")
                    if isinstance(rc, int):
                        ref_counts.append(rc)
                    nobs = data.get("nodes_observed")
                    if isinstance(nobs, int):
                        nodes_observed_list.append(nobs)
                    tree = data.get("tree")
                    if tree is not None:
                        tree_nodes_list.append(count_tree_nodes(tree))

                ad_results[mode_name] = {
                    **summarize_ms(latencies),
                    "median_stdout_bytes": int(round(statistics.median(bytes_list))) if bytes_list else 0,
                    "median_estimated_tokens": int(round(statistics.median(tok_list))) if tok_list else 0,
                    "median_ref_count": int(round(statistics.median(ref_counts))) if ref_counts else 0,
                    "median_tree_nodes": int(round(statistics.median(tree_nodes_list))) if tree_nodes_list else 0,
                    "median_nodes_observed": int(round(statistics.median(nodes_observed_list))) if nodes_observed_list else None,
                    "complete_rate": round(complete_count / max(1, runs_per_size), 3),
                    "truncated_rate": round(truncated_count / max(1, runs_per_size), 3),
                    "identity_unproven_rate": round(identity_unproven_count / max(1, runs_per_size), 3),
                    "error_or_timeout_rate": round(error_count / max(1, runs_per_size), 3),
                    "error_codes": sorted(set(error_codes)),
                }

            return {
                "requested_dom_nodes": n,
                "runs": runs_per_size,
                "live_screen_agent": {
                    **summarize_ms(lsa_latencies),
                    "median_payload_kb": round(float(statistics.median(lsa_payload_kbs)), 2) if lsa_payload_kbs else 0.0,
                    "vision_tokens_medium": VISION_TOKENS_MEDIUM,
                    "vision_tokens_high": VISION_TOKENS_HIGH,
                },
                "agent_desktop": ad_results,
            }

        if open_app:
            if not chrome_exe:
                raise RuntimeError("Chrome executable not found; cannot use --open-app")
            with IsolatedChromeApp(chrome_exe, url) as app:
                wid = None
                for _ in range(10):
                    wid = ad.find_window_id("DOM-STRESS-BENCH")
                    if wid:
                        break
                    time.sleep(0.4)
                if not wid:
                    raise RuntimeError("agent-desktop list-windows did not find DOM-STRESS-BENCH window")
                row = _measure_current_window(wid)
                row["window_title"] = app.window_title
                rows.append(row)
        else:
            wid = ad.find_window_id("DOM-STRESS-BENCH")
            if not wid:
                raise RuntimeError("No DOM-STRESS-BENCH window found (pass --open-app to launch automatically)")
            focus_window_by_query("DOM-STRESS-BENCH", maximize=True)
            row = _measure_current_window(wid)
            rows.append(row)
            # Without --open-app we cannot switch URL parameters cleanly, so break after measuring current page
            break

    return rows


def bench_canvas_and_actions(
    dom_html: Path,
    open_app: bool,
    chrome_exe: Optional[str],
    ad: AgentDesktopClient,
    capturer: ScreenCapturer,
    monitor: MonitorRect,
    dry_run_actions: bool,
    runs_per_action: int = 5,
    burst_repeats: int = 3,
    proof_image_path: Path = DEFAULT_CANVAS_PROOF,
) -> tuple[dict[str, Any], dict[str, Any]]:
    url = f"{dom_html.resolve().as_uri()}?nodes=200&canvas=1"
    print(f"\n[B & C] Canvas Visibility Audit + Action Dispatch Latency ({url})")

    def _run_on_window(wid: str, hwnd: Optional[int]) -> tuple[dict[str, Any], dict[str, Any]]:
        # Warm-up
        capturer.capture_jpeg_with_metrics(force=True)
        ad.run(["snapshot", "--window-id", wid, "--skeleton", "-i", "--compact", "--timeout-ms", "10000"], timeout_s=25.0)

        # --- SECTION B: Canvas Blind-Spot Visibility Audit ---
        full_snap = ad.run(["snapshot", "--window-id", wid, "--timeout-ms", "15000"], timeout_s=30.0)
        inter_snap = ad.run(["snapshot", "--window-id", wid, "-i", "--compact", "--timeout-ms", "15000"], timeout_s=30.0)
        find_probe = ad.run(["find", "--window-id", wid, "--text", "EXPORT 4K"], timeout_s=20.0)

        full_lower = full_snap["stdout_text"].lower()
        inter_lower = inter_snap["stdout_text"].lower()
        ad_found_full = [t["label"] for t in CANVAS_TARGETS if t["label"].lower() in full_lower]
        ad_found_inter = [t["label"] for t in CANVAS_TARGETS if t["label"].lower() in inter_lower]
        ad_found_any = sorted(set(ad_found_full) | set(ad_found_inter))
        ad_missing = [t["label"] for t in CANVAS_TARGETS if t["label"] not in ad_found_any]

        t0 = time.perf_counter()
        jpeg_bytes, _gdiff, _ldiff = capturer.capture_jpeg_with_metrics(force=True)
        lsa_cap_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        raw_img = capturer._last_raw_full
        if raw_img is None and jpeg_bytes:
            raw_img = Image.open(io.BytesIO(jpeg_bytes)).convert("RGB")

        pixel_audit = (
            detect_canvas_and_verify_targets(raw_img)
            if raw_img is not None
            else {"canvas_detected": False, "targets_visible_count": 0, "total_targets": len(CANVAS_TARGETS), "per_target": []}
        )

        # Save annotated proof frame
        if jpeg_bytes:
            proof_image_path.parent.mkdir(parents=True, exist_ok=True)
            proof_image_path.write_bytes(jpeg_bytes)

        canvas_audit = {
            "url": url,
            "total_canvas_targets": len(CANVAS_TARGETS),
            "target_labels": [t["label"] for t in CANVAS_TARGETS],
            "agent_desktop": {
                "targets_found_count": len(ad_found_any),
                "targets_found_full_tree": ad_found_full,
                "targets_found_interactive_tree": ad_found_inter,
                "targets_missing": ad_missing,
                "full_snapshot_ok": full_snap["ok"],
                "full_snapshot_latency_ms": full_snap["latency_ms"],
                "full_snapshot_bytes": full_snap["stdout_bytes"],
                "interactive_snapshot_ok": inter_snap["ok"],
                "interactive_snapshot_latency_ms": inter_snap["latency_ms"],
                "interactive_snapshot_bytes": inter_snap["stdout_bytes"],
                "find_export_4k_ok": find_probe["ok"],
                "find_export_4k_matches": len(((find_probe.get("parsed") or {}).get("data") or {}).get("matches") or []),
            },
            "live_screen_agent": {
                "targets_visible_count": pixel_audit["targets_visible_count"],
                "canvas_detected": pixel_audit["canvas_detected"],
                "canvas_bbox_px": pixel_audit.get("canvas_bbox_px"),
                "capture_latency_ms": lsa_cap_ms,
                "payload_kb": round((len(jpeg_bytes) if jpeg_bytes else 0) / 1024.0, 2),
                "vision_tokens_medium": VISION_TOKENS_MEDIUM,
                "proof_image": str(proof_image_path),
                "per_target": pixel_audit["per_target"],
            },
        }

        # --- SECTION C: Action Execution Dispatch Latency ---
        # Locate #bench-safe-click-btn via agent-desktop find + bounds
        status_times: list[float] = []
        for _ in range(runs_per_action):
            r = ad.run(["status"], timeout_s=15.0)
            status_times.append(r["latency_ms"])

        find_times: list[float] = []
        safe_ref: Optional[str] = None
        for _ in range(runs_per_action):
            r = ad.run(["find", "--window-id", wid, "--name", "Bench Safe Click", "--first"], timeout_s=15.0)
            find_times.append(r["latency_ms"])
            if r["ok"] and not safe_ref:
                matches = ((r["parsed"] or {}).get("data") or {}).get("matches") or []
                if matches and isinstance(matches[0], dict) and matches[0].get("ref_id"):
                    safe_ref = str(matches[0]["ref_id"])

        bounds_times: list[float] = []
        target_px: Optional[tuple[int, int]] = None
        if safe_ref:
            for _ in range(runs_per_action):
                r = ad.run(["get", "--property", "bounds", safe_ref], timeout_s=15.0)
                bounds_times.append(r["latency_ms"])
                if r["ok"] and target_px is None:
                    b = ((r["parsed"] or {}).get("data") or {}).get("bounds") or ((r["parsed"] or {}).get("data") or {}).get("value")
                    if isinstance(b, dict) and all(k in b for k in ("x", "y", "width", "height")):
                        target_px = (
                            int(round(float(b["x"]) + float(b["width"]) / 2.0)),
                            int(round(float(b["y"]) + float(b["height"]) / 2.0)),
                        )

        # Fallback safe coordinate inside app window topbar if bounds unavailable
        if target_px is None and hwnd:
            rect = get_window_rect_px(hwnd)
            if rect:
                l, t, r_x, _b = rect
                target_px = (max(l + 60, r_x - 110), t + 58)
        if target_px is None:
            target_px = (monitor.left + int(monitor.width * 0.90), monitor.top + int(monitor.height * 0.08))

        x_norm = max(0.0, min(1000.0, (target_px[0] - monitor.left) * 1000.0 / max(1, monitor.width - 1)))
        y_norm = max(0.0, min(1000.0, (target_px[1] - monitor.top) * 1000.0 / max(1, monitor.height - 1)))

        # 1) live_screen_agent WinExecutor direct Win32 SendInput
        executor = WinExecutor(monitor=monitor, capturer=capturer, dry_run=dry_run_actions)
        lsa_single_times: list[float] = []
        for _ in range(runs_per_action):
            t0 = time.perf_counter()
            executor.click(x_norm, y_norm)
            lsa_single_times.append((time.perf_counter() - t0) * 1000.0)

        lsa_burst_times: list[float] = []
        for _ in range(burst_repeats):
            t0 = time.perf_counter()
            for _k in range(5):
                executor.click(x_norm, y_norm)
            lsa_burst_times.append((time.perf_counter() - t0) * 1000.0)

        # 2) agent-desktop click via ref (headless UIA) & --headed mouse-click --xy
        ad_ref_click_times: list[float] = []
        ad_ref_click_ok = 0
        if safe_ref and not dry_run_actions:
            for _ in range(runs_per_action):
                r = ad.run(["click", safe_ref], timeout_s=15.0)
                ad_ref_click_times.append(r["latency_ms"])
                if r["ok"]:
                    ad_ref_click_ok += 1

        ad_headed_click_times: list[float] = []
        ad_headed_click_ok = 0
        if not dry_run_actions:
            xy_arg = f"{target_px[0]},{target_px[1]}"
            for _ in range(runs_per_action):
                r = ad.run(["--headed", "mouse-click", "--xy", xy_arg], timeout_s=15.0)
                ad_headed_click_times.append(r["latency_ms"])
                if r["ok"]:
                    ad_headed_click_ok += 1

        # 5-action burst via agent-desktop (use headless ref click if it succeeded, else --headed mouse-click)
        ad_burst_times: list[float] = []
        ad_burst_mode = "click_ref" if (safe_ref and ad_ref_click_ok > 0) else "headed_mouse_click"
        if not dry_run_actions:
            xy_arg = f"{target_px[0]},{target_px[1]}"
            burst_cmd = ["click", safe_ref] if (ad_burst_mode == "click_ref" and safe_ref) else ["--headed", "mouse-click", "--xy", xy_arg]
            for _ in range(burst_repeats):
                t0 = time.perf_counter()
                for _k in range(5):
                    ad.run(burst_cmd, timeout_s=15.0)
                ad_burst_times.append((time.perf_counter() - t0) * 1000.0)

        lsa_burst_sum = summarize_ms(lsa_burst_times)
        ad_burst_sum = summarize_ms(ad_burst_times)

        action_bench = {
            "target_px": list(target_px),
            "target_norm": [round(x_norm, 2), round(y_norm, 2)],
            "safe_ref_id": safe_ref,
            "dry_run_actions": dry_run_actions,
            "live_screen_agent_winexecutor": {
                "single_click": summarize_ms(lsa_single_times),
                "burst_5_clicks": {
                    **lsa_burst_sum,
                    "per_action_median_ms": round((lsa_burst_sum["median_ms"] or 0.0) / 5.0, 2) if lsa_burst_sum["median_ms"] is not None else None,
                },
                "note": "Includes WinExecutor.click() built-in 30ms move-to-click settle sleep (real production path).",
            },
            "agent_desktop_cli": {
                "status": summarize_ms(status_times),
                "find_safe_button": summarize_ms(find_times),
                "get_bounds": summarize_ms(bounds_times),
                "single_click_uia_ref": {
                    **summarize_ms(ad_ref_click_times),
                    "ok_rate": round(ad_ref_click_ok / max(1, runs_per_action), 3) if ad_ref_click_times else None,
                },
                "single_click_headed_xy": {
                    **summarize_ms(ad_headed_click_times),
                    "ok_rate": round(ad_headed_click_ok / max(1, runs_per_action), 3) if ad_headed_click_times else None,
                },
                "burst_5_clicks": {
                    "mode": ad_burst_mode,
                    **ad_burst_sum,
                    "per_action_median_ms": round((ad_burst_sum["median_ms"] or 0.0) / 5.0, 2) if ad_burst_sum["median_ms"] is not None else None,
                },
            },
        }
        return canvas_audit, action_bench

    if open_app:
        if not chrome_exe:
            raise RuntimeError("Chrome executable not found; cannot use --open-app")
        with IsolatedChromeApp(chrome_exe, url) as app:
            wid = None
            for _ in range(10):
                wid = ad.find_window_id("DOM-STRESS-BENCH")
                if wid:
                    break
                time.sleep(0.4)
            if not wid:
                raise RuntimeError("agent-desktop list-windows did not find DOM-STRESS-BENCH window")
            return _run_on_window(wid, app.hwnd)
    else:
        wid = ad.find_window_id("DOM-STRESS-BENCH")
        if not wid:
            raise RuntimeError("No DOM-STRESS-BENCH window found (pass --open-app to launch automatically)")
        focus_window_by_query("DOM-STRESS-BENCH", maximize=True)
        hwnd = next((h for h, t in list_visible_windows() if "dom-stress-bench" in t.lower()), None)
        return _run_on_window(wid, hwnd)


# --- Markdown Reporting ---


def format_markdown_report(results: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append("# Micro-Benchmark: `live_screen_agent` vs `vercel-labs/agent-desktop`")
    lines.append("")
    meta = results.get("metadata", {})
    lines.append(
        f"- **Timestamp:** `{meta.get('timestamp_utc')}` | **Platform:** `{meta.get('platform')}` "
        f"| **agent-desktop mode:** `{meta.get('agent_desktop_mode')}`"
    )
    lines.append("")

    # Table A
    lines.append("## A. DOM Scaling: Observation Latency & Context Tokens")
    lines.append("")
    lines.append(
        "| DOM Nodes | Vision Capture (ms) | Vision Payload | Vision Tokens (MED / HIGH) "
        "| UIA `-i --compact` (ms) | UIA Tokens | UIA Nodes | UIA Complete / Err "
        "| UIA `--skeleton` (ms) | Skeleton Tokens |"
    )
    lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for row in results.get("dom_scaling", []):
        n = row["requested_dom_nodes"]
        lsa = row["live_screen_agent"]
        ad_i = row["agent_desktop"]["interactive_compact"]
        ad_s = row["agent_desktop"]["skeleton_compact"]
        lines.append(
            f"| {n:,} | {lsa['median_ms']} ms | {lsa['median_payload_kb']} KB | "
            f"{lsa['vision_tokens_medium']} / {lsa['vision_tokens_high']} | "
            f"{ad_i['median_ms']} ms | {ad_i['median_estimated_tokens']:,} | {ad_i['median_tree_nodes']:,} | "
            f"{int(ad_i['complete_rate']*100)}% / {int(ad_i['error_or_timeout_rate']*100)}% | "
            f"{ad_s['median_ms']} ms | {ad_s['median_estimated_tokens']:,} |"
        )
    lines.append("")

    # Table B
    cb = results.get("canvas_blind_spot") or {}
    if cb:
        lines.append("## B. HTML5 `<canvas>` Blind-Spot Visibility Audit (12 Painted Controls)")
        lines.append("")
        ad_c = cb["agent_desktop"]
        lsa_c = cb["live_screen_agent"]
        lines.append("| System | Targets Visible | Observation Latency | Context Cost | Notes |")
        lines.append("|---|---:|---:|---:|---|")
        lines.append(
            f"| `live_screen_agent` (Vision) | **{lsa_c['targets_visible_count']} / {cb['total_canvas_targets']}** "
            f"| {lsa_c['capture_latency_ms']} ms | {lsa_c['vision_tokens_medium']} tok (`{lsa_c['payload_kb']} KB`) "
            f"| Pixel-verified inside detected `<canvas>` bbox `{lsa_c.get('canvas_bbox_px')}` |"
        )
        lines.append(
            f"| `agent-desktop` v1.2.0 (UIA) | **{ad_c['targets_found_count']} / {cb['total_canvas_targets']}** "
            f"| {ad_c['full_snapshot_latency_ms']} ms | {estimate_llm_tokens('x'*ad_c['full_snapshot_bytes']):,} tok (`{ad_c['full_snapshot_bytes']:,} B`) "
            f"| Full & interactive UIA trees + `find` cannot read pixels inside `<canvas>` |"
        )
        lines.append("")

    # Table C
    act = results.get("action_dispatch") or {}
    if act:
        lines.append("## C. Action Execution Dispatch Latency (Safe Neutral Target)")
        lines.append("")
        we = act["live_screen_agent_winexecutor"]
        adc = act["agent_desktop_cli"]
        lines.append("| Operation | `live_screen_agent` (`WinExecutor`) | `agent-desktop` CLI |")
        lines.append("|---|---:|---:|")
        lines.append(
            f"| Single click (median) | **{we['single_click']['median_ms']} ms** (SendInput + 30ms settle) "
            f"| {adc['single_click_uia_ref']['median_ms']} ms (`click @ref`) / {adc['single_click_headed_xy']['median_ms']} ms (`--headed mouse-click`) |"
        )
        lines.append(
            f"| 5-action burst total (median) | **{we['burst_5_clicks']['median_ms']} ms** ({we['burst_5_clicks']['per_action_median_ms']} ms/act) "
            f"| {adc['burst_5_clicks']['median_ms']} ms ({adc['burst_5_clicks']['per_action_median_ms']} ms/act, `{adc['burst_5_clicks']['mode']}`) |"
        )
        lines.append(
            f"| CLI overhead (`status` / `find` / `get bounds`) | `0 ms` (in-process) "
            f"| {adc['status']['median_ms']} ms / {adc['find_safe_button']['median_ms']} ms / {adc['get_bounds']['median_ms']} ms |"
        )
        lines.append("")

    return "\n".join(lines)


# --- Dry-run / Self-test (zero Chrome / zero live desktop interaction) ---


def run_self_test(dom_html: Path, prefer_runner: bool) -> int:
    print("[SELF-TEST] Running micro_bench.py dry-run sanity checks (NO Chrome, NO desktop clicks)...")
    errors: list[str] = []

    if not dom_html.is_file():
        errors.append(f"Missing dom_stress.html at {dom_html}")
    else:
        html_text = dom_html.read_text(encoding="utf-8")
        # Verify canvas target strings exist in JS script and safe button exists in HTML
        for t in CANVAS_TARGETS:
            if t["label"] not in html_text:
                errors.append(f"Canvas target label {t['label']!r} missing from dom_stress.html")
        if "bench-safe-click-btn" not in html_text:
            errors.append("Missing #bench-safe-click-btn in dom_stress.html")

    chrome_exe = find_chrome_exe()
    ad_info = detect_agent_desktop(prefer_runner=prefer_runner)
    print(f"  dom_stress.html : {'OK' if dom_html.is_file() else 'MISSING'} ({dom_html})")
    print(f"  Chrome binary   : {chrome_exe or 'NOT FOUND'}")
    print(f"  agent-desktop   : mode={ad_info['mode']} exe={ad_info['native_exe']} runner={ad_info['runner_py']}")

    # Test statistical helpers
    s = summarize_ms([10.0, 20.0, 30.0, 40.0, 100.0])
    assert s["median_ms"] == 30.0, f"Unexpected median: {s}"
    assert s["p95_ms"] == 88.0, f"Unexpected p95: {s}"
    assert estimate_llm_tokens("a" * 400) == 100
    assert count_tree_nodes({"role": "root", "children": [{"role": "a"}, {"role": "b", "children": [{"role": "c"}]}]}) == 4

    # Test WinExecutor in dry_run=True mode using synthetic MonitorRect
    fake_mon = MonitorRect(index=1, left=0, top=0, width=1920, height=1080)

    class _DummyCapturer:
        def set_last_click(self, _x: int, _y: int) -> None:
            pass

    exe = WinExecutor(monitor=fake_mon, capturer=_DummyCapturer(), dry_run=True)  # type: ignore[arg-type]
    click_res = exe.click(500, 500)
    assert click_res["ok"] and click_res["dry_run"] is True

    # Test canvas detector on a synthetic PIL image mirroring dom_stress.html canvas geometry
    synth = Image.new("RGB", (1440, 900), (13, 17, 23))
    draw = ImageDraw.Draw(synth)
    ox, oy = 100, 140
    draw.rectangle([ox - 2, oy - 2, ox + CANVAS_W + 1, oy + CANVAS_H + 1], fill=(11, 18, 32), outline=(0, 229, 255), width=2)
    for t in CANVAS_TARGETS:
        x0, y0 = ox + t["x"], oy + t["y"]
        x1, y1 = x0 + t["w"], y0 + t["h"]
        draw.rectangle([x0, y0, x1, y1], fill=(37, 99, 235), outline=(255, 255, 255), width=3)
        draw.rectangle([x0 + 16, y0 + 16, x1 - 16, y0 + 28], fill=(248, 250, 252))
    audit = detect_canvas_and_verify_targets(synth)
    print(f"  Canvas detector : detected={audit['canvas_detected']} visible={audit['targets_visible_count']}/{audit['total_targets']}")
    if not audit["canvas_detected"] or audit["targets_visible_count"] != 12:
        errors.append(f"Synthetic canvas verification failed: {audit}")

    if ad_info["mode"] == "missing":
        errors.append("Neither agent-desktop binary nor runner.py found")

    if errors:
        print("[SELF-TEST] FAILED:")
        for e in errors:
            print(f"  - {e}")
        return 1

    print("[SELF-TEST] PASSED — all imports, binaries, math, WinExecutor dry-run, and canvas verifier OK.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Head-to-head systems micro-benchmark: live_screen_agent vs vercel-labs/agent-desktop v1.2.0"
    )
    parser.add_argument("--dom-html", type=Path, default=DEFAULT_DOM_HTML, help="Path to dom_stress.html")
    parser.add_argument(
        "--dom-sizes",
        type=str,
        default="100,500,1500,3500,6000",
        help="Comma-separated DOM node counts to benchmark",
    )
    parser.add_argument("--runs", type=int, default=5, help="Timed repetitions per measurement (default: 5)")
    parser.add_argument("--monitor", type=int, default=1, help="Monitor index for ScreenCapturer (default: 1)")
    parser.add_argument("--open-app", action="store_true", help="Launch isolated temporary Chrome --app windows")
    parser.add_argument("--use-runner", action="store_true", help="Force agent-desktop runner.py instead of direct exe")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_JSON, help="Output JSON results path")
    parser.add_argument("--dry-run", "--self-test", dest="self_test", action="store_true", help="Run offline sanity checks without Chrome")
    parser.add_argument("--no-click-live", action="store_true", help="Run observation & canvas audits live, but dry-run mouse clicks")
    args = parser.parse_args()

    if args.self_test:
        return run_self_test(args.dom_html, prefer_runner=args.use_runner)

    enable_dpi_awareness()
    dom_sizes = [int(x.strip()) for x in args.dom_sizes.split(",") if x.strip()]
    chrome_exe = find_chrome_exe()
    ad = AgentDesktopClient(prefer_runner=args.use_runner)
    ad.ensure_desktop_access()

    # Probe agent-desktop version cleanly
    ver_res = ad.run(["--version"], timeout_s=10.0)
    ad_version = (ver_res["stdout_text"].strip() or "1.2.0") if ver_res["returncode"] == 0 else "unknown"

    monitor = get_monitor_rect(args.monitor)
    capturer = ScreenCapturer(monitor_index=args.monitor, max_width=1280, jpeg_quality=75, draw_grid=True)

    dom_rows = bench_dom_scaling(
        dom_html=args.dom_html,
        dom_sizes=dom_sizes,
        runs_per_size=args.runs,
        open_app=args.open_app,
        chrome_exe=chrome_exe,
        ad=ad,
        capturer=capturer,
    )

    canvas_audit, action_bench = bench_canvas_and_actions(
        dom_html=args.dom_html,
        open_app=args.open_app,
        chrome_exe=chrome_exe,
        ad=ad,
        capturer=capturer,
        monitor=monitor,
        dry_run_actions=args.no_click_live,
        runs_per_action=args.runs,
    )

    results = {
        "metadata": {
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "platform": platform.platform(),
            "python_version": platform.python_version(),
            "monitor": {"width": monitor.width, "height": monitor.height},
            "chrome_exe": chrome_exe,
            "agent_desktop_mode": ad.mode,
            "agent_desktop_binary": ad.native_exe or ad.runner_py,
            "agent_desktop_version": ad_version,
            "open_app": args.open_app,
            "runs_per_point": args.runs,
        },
        "dom_scaling": dom_rows,
        "canvas_blind_spot": canvas_audit,
        "action_dispatch": action_bench,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    md = format_markdown_report(results)
    print("\n" + md)
    print(f"\nSaved structured results -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
