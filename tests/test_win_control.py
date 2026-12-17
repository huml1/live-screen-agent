"""Offline unit tests for win_control.py (no real clicks or API calls)."""
from __future__ import annotations

import ctypes
from PIL import Image

from win_control import INPUT, MonitorRect, ScreenCapturer, WinExecutor


def _make_dummy_capturer() -> ScreenCapturer:
    cap = ScreenCapturer.__new__(ScreenCapturer)
    cap.monitor_index = 1
    cap.monitor = MonitorRect(index=1, left=0, top=0, width=1920, height=1080)
    cap.max_width = 1280
    cap.jpeg_quality = 75
    cap.draw_grid = True
    cap._last_thumb = None
    cap._last_gray = None
    cap._last_raw_full = None
    from PIL import ImageFont
    import threading
    cap._font = ImageFont.load_default()
    cap._lock = threading.Lock()
    cap._tls = threading.local()
    cap._grid_cache = {}
    cap.last_click_norm = None
    return cap


def test_input_struct_size_win64():
    # Win64 INPUT structure must be exactly 40 bytes (or 28 on x86)
    expected = 40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28
    assert ctypes.sizeof(INPUT) == expected


def test_norm_to_screen_px_clamping():
    cap = _make_dummy_capturer()
    exe = WinExecutor(cap.monitor, cap, dry_run=True)
    assert exe.norm_to_screen_px(0, 0) == (0, 0)
    assert exe.norm_to_screen_px(1000, 1000) == (1919, 1079)
    assert exe.norm_to_screen_px(500, 500) == (960, 540)
    # Out-of-bounds clamping
    assert exe.norm_to_screen_px(-50, 1500) == (0, 1079)


def test_set_last_click_clamps():
    cap = _make_dummy_capturer()
    cap.set_last_click(-20, 1400)
    assert cap.last_click_norm == (0, 1000)
    cap.set_last_click(412, 688)
    assert cap.last_click_norm == (412, 688)


def test_cached_grid_overlay_and_diffs():
    cap = _make_dummy_capturer()
    img1 = Image.new("RGB", (1280, 720), (20, 24, 30))
    g1, l1 = cap._compute_diffs(img1, update_baseline=True)
    assert g1 == 255.0 and l1 == 255.0

    # Identical frame -> 0 diff
    g2, l2 = cap._compute_diffs(img1, update_baseline=True)
    assert g2 == 0.0 and l2 == 0.0

    # Read-only capture (update_baseline=False) must NOT wipe diff against next real frame
    img_bright = Image.new("RGB", (1280, 720), (220, 220, 220))
    g_ro, _ = cap._compute_diffs(img_bright, update_baseline=False)
    assert g_ro > 100.0
    # Baseline is still dark, so img_bright still reports large diff when committed
    g_commit, _ = cap._compute_diffs(img_bright, update_baseline=True)
    assert g_commit > 100.0

    # Grid cache hit
    over1 = cap._draw_overlay(img1)
    assert (1280, 720) in cap._grid_cache
    over2 = cap._draw_overlay(img_bright)
    assert over1.size == (1280, 720) and over2.size == (1280, 720)


def test_resolve_vk_extended_keys():
    cap = _make_dummy_capturer()
    exe = WinExecutor(cap.monitor, cap, dry_run=True)
    assert exe._resolve_vk("arrowdown") == 0x28
    assert exe._resolve_vk("arrowleft") == 0x25
    assert exe._resolve_vk("enter") == 0x0D
    assert exe._resolve_vk("a") == ord("A")
    assert exe._resolve_vk("9") == ord("9")
    res = exe.click(500, 500)
    assert res["ok"] is True and res["dry_run"] is True
