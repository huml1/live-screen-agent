"""Windows DPI-aware screen capture (with 0..1000 coordinate grid) and Win32 SendInput control."""
from __future__ import annotations

import ctypes
import io
import threading
import time
from ctypes import wintypes
from dataclasses import dataclass
from typing import Optional

import mss
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageGrab

# --- DPI awareness & Win32 constants ---

ULONG_PTR = ctypes.c_uint64 if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_uint32

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1
INPUT_HARDWARE = 2

MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_VIRTUALDESK = 0x4000
MOUSEEVENTF_ABSOLUTE = 0x8000

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004

SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79

VK_ESCAPE = 0x1B

VK_MAP: dict[str, int] = {
    "backspace": 0x08,
    "tab": 0x09,
    "enter": 0x0D,
    "return": 0x0D,
    "shift": 0x10,
    "ctrl": 0x11,
    "control": 0x11,
    "alt": 0x12,
    "pause": 0x13,
    "capslock": 0x14,
    "esc": 0x1B,
    "escape": 0x1B,
    "space": 0x20,
    "pageup": 0x21,
    "pgup": 0x21,
    "pagedown": 0x22,
    "pgdn": 0x22,
    "end": 0x23,
    "home": 0x24,
    "left": 0x25,
    "arrowleft": 0x25,
    "up": 0x26,
    "arrowup": 0x26,
    "right": 0x27,
    "arrowright": 0x27,
    "down": 0x28,
    "arrowdown": 0x28,
    "insert": 0x2D,
    "delete": 0x2E,
    "del": 0x2E,
    "minus": 0xBD,
    "equal": 0xBB,
    "plus": 0xBB,
    "win": 0x5B,
    "meta": 0x5B,
    "cmd": 0x5B,
    "f1": 0x70,
    "f2": 0x71,
    "f3": 0x72,
    "f4": 0x73,
    "f5": 0x74,
    "f6": 0x75,
    "f7": 0x76,
    "f8": 0x77,
    "f9": 0x78,
    "f10": 0x79,
    "f11": 0x7A,
    "f12": 0x7B,
}

EXTENDED_VKS = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B}


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("mi", MOUSEINPUT),
        ("ki", KEYBDINPUT),
        ("hi", HARDWAREINPUT),
    ]


class INPUT(ctypes.Structure):
    _fields_ = [
        ("type", wintypes.DWORD),
        ("union", _INPUT_UNION),
    ]


_user32 = ctypes.WinDLL("user32", use_last_error=True)
_kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
_user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
_user32.SendInput.restype = wintypes.UINT
_user32.GetSystemMetrics.argtypes = [ctypes.c_int]
_user32.GetSystemMetrics.restype = ctypes.c_int
_user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
_user32.GetAsyncKeyState.restype = wintypes.SHORT
_user32.OpenClipboard.argtypes = [wintypes.HWND]
_user32.OpenClipboard.restype = wintypes.BOOL
_user32.EmptyClipboard.argtypes = []
_user32.EmptyClipboard.restype = wintypes.BOOL
_user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
_user32.SetClipboardData.restype = wintypes.HANDLE
_user32.CloseClipboard.argtypes = []
_user32.CloseClipboard.restype = wintypes.BOOL
_user32.IsWindowVisible.argtypes = [wintypes.HWND]
_user32.IsWindowVisible.restype = wintypes.BOOL
_user32.IsIconic.argtypes = [wintypes.HWND]
_user32.IsIconic.restype = wintypes.BOOL
_user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
_user32.GetWindowTextLengthW.restype = ctypes.c_int
_user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
_user32.GetWindowTextW.restype = ctypes.c_int
_user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
_user32.ShowWindow.restype = wintypes.BOOL
_user32.SetForegroundWindow.argtypes = [wintypes.HWND]
_user32.SetForegroundWindow.restype = wintypes.BOOL
_user32.BringWindowToTop.argtypes = [wintypes.HWND]
_user32.BringWindowToTop.restype = wintypes.BOOL
_user32.GetForegroundWindow.argtypes = []
_user32.GetForegroundWindow.restype = wintypes.HWND
_user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
_user32.GetWindowThreadProcessId.restype = wintypes.DWORD
_user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
_user32.AttachThreadInput.restype = wintypes.BOOL
_kernel32.GetCurrentThreadId.argtypes = []
_kernel32.GetCurrentThreadId.restype = wintypes.DWORD

SW_RESTORE = 9
SW_SHOW = 5
SW_MAXIMIZE = 3
_WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)


def list_visible_windows() -> list[tuple[int, str]]:
    """Return list of (hwnd, title) for all visible top-level windows with titles."""
    found: list[tuple[int, str]] = []

    def _cb(hwnd: int, _lparam: int) -> bool:
        if _user32.IsWindowVisible(hwnd):
            n = _user32.GetWindowTextLengthW(hwnd)
            if n > 0:
                buf = ctypes.create_unicode_buffer(n + 1)
                _user32.GetWindowTextW(hwnd, buf, n + 1)
                title = buf.value.strip()
                if title:
                    found.append((int(hwnd), title))
        return True

    _user32.EnumWindows(_WNDENUMPROC(_cb), 0)
    return found


def get_foreground_window_title() -> str:
    """Return title of the currently focused foreground Windows window."""
    hwnd = _user32.GetForegroundWindow()
    if not hwnd:
        return ""
    n = _user32.GetWindowTextLengthW(hwnd)
    if n <= 0:
        return ""
    buf = ctypes.create_unicode_buffer(n + 1)
    _user32.GetWindowTextW(hwnd, buf, n + 1)
    return buf.value.strip()


def focus_window_by_query(query: str, maximize: bool = False) -> dict:
    """Bring the first visible window matching any '|'-separated substring to the foreground."""
    patterns = [p.strip().lower() for p in query.split("|") if p.strip()]
    windows = list_visible_windows()
    target: tuple[int, str] | None = None
    for pat in patterns:
        for hwnd, title in windows:
            if pat in title.lower():
                target = (hwnd, title)
                break
        if target:
            break

    if not target:
        return {"ok": False, "error": f"Window matching {query!r} not found", "visible": [t for _, t in windows[:15]]}

    hwnd, title = target
    fg = _user32.GetForegroundWindow()
    fg_tid = _user32.GetWindowThreadProcessId(fg, None) if fg else 0
    cur_tid = _kernel32.GetCurrentThreadId()
    target_tid = _user32.GetWindowThreadProcessId(hwnd, None)

    attached_fg = False
    attached_tgt = False
    try:
        if fg_tid and fg_tid != cur_tid:
            attached_fg = bool(_user32.AttachThreadInput(cur_tid, fg_tid, True))
        if target_tid and target_tid != cur_tid:
            attached_tgt = bool(_user32.AttachThreadInput(cur_tid, target_tid, True))
        if maximize:
            _user32.ShowWindow(hwnd, SW_MAXIMIZE)
        elif _user32.IsIconic(hwnd):
            _user32.ShowWindow(hwnd, SW_RESTORE)
        else:
            _user32.ShowWindow(hwnd, SW_SHOW)
        _user32.BringWindowToTop(hwnd)
        _user32.SetForegroundWindow(hwnd)
    finally:
        if attached_tgt:
            _user32.AttachThreadInput(cur_tid, target_tid, False)
        if attached_fg:
            _user32.AttachThreadInput(cur_tid, fg_tid, False)

    time.sleep(0.25)
    actual_fg = _user32.GetForegroundWindow()
    focused_ok = bool(actual_fg == hwnd)
    return {
        "ok": True,
        "focused": focused_ok,
        "title": title,
        "hwnd": hwnd,
        "maximized": maximize,
    }
_kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
_kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
_kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
_kernel32.GlobalFree.restype = wintypes.HGLOBAL
_kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
_kernel32.GlobalLock.restype = wintypes.LPVOID
_kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
_kernel32.GlobalUnlock.restype = wintypes.BOOL

CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002


def set_clipboard_text(text: str) -> None:
    """Put UTF-16 text into the Windows clipboard via Win32 API."""
    data = (text.replace("\r\n", "\n").replace("\n", "\r\n") + "\0").encode("utf-16-le")
    for _ in range(5):
        if _user32.OpenClipboard(None):
            break
        time.sleep(0.03)
    else:
        raise OSError("Failed to open Windows clipboard")
    try:
        _user32.EmptyClipboard()
        hmem = _kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
        if not hmem:
            raise MemoryError("GlobalAlloc failed")
        ptr = _kernel32.GlobalLock(hmem)
        if not ptr:
            _kernel32.GlobalFree(hmem)
            raise MemoryError("GlobalLock failed")
        try:
            ctypes.memmove(ptr, data, len(data))
        finally:
            _kernel32.GlobalUnlock(hmem)
        if not _user32.SetClipboardData(CF_UNICODETEXT, hmem):
            _kernel32.GlobalFree(hmem)
            raise OSError("SetClipboardData failed")
    finally:
        _user32.CloseClipboard()


class POINT(ctypes.Structure):
    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]


_user32.GetCursorPos.argtypes = [ctypes.POINTER(POINT)]
_user32.GetCursorPos.restype = wintypes.BOOL


def get_cursor_pos() -> tuple[int, int]:
    pt = POINT()
    if not _user32.GetCursorPos(ctypes.byref(pt)):
        return (0, 0)
    return int(pt.x), int(pt.y)


def screen_px_to_abs(px: int, py: int) -> tuple[int, int]:
    vx = _user32.GetSystemMetrics(SM_XVIRTUALSCREEN)
    vy = _user32.GetSystemMetrics(SM_YVIRTUALSCREEN)
    vw = max(1, _user32.GetSystemMetrics(SM_CXVIRTUALSCREEN))
    vh = max(1, _user32.GetSystemMetrics(SM_CYVIRTUALSCREEN))
    ax = int(round((px - vx) * 65535 / max(1, vw - 1)))
    ay = int(round((py - vy) * 65535 / max(1, vh - 1)))
    return max(0, min(65535, ax)), max(0, min(65535, ay))


class StatefulWinMouse:
    """Continuous mouse actuator for VLA trajectory models (Dexter-1)."""

    def __init__(self, dry_run: bool = False) -> None:
        self.dry_run = dry_run
        self.left_down = False
        self.right_down = False

    def apply(self, px: int, py: int, left_down: bool, right_down: bool, scroll_ticks: int = 0) -> None:
        if self.dry_run:
            self.left_down = left_down
            self.right_down = right_down
            return
        ax, ay = screen_px_to_abs(px, py)
        move_flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK
        events: list[INPUT] = [_mouse_event(ax, ay, 0, move_flags)]
        if left_down and not self.left_down:
            events.append(_mouse_event(ax, ay, 0, MOUSEEVENTF_LEFTDOWN))
        elif not left_down and self.left_down:
            events.append(_mouse_event(ax, ay, 0, MOUSEEVENTF_LEFTUP))
        if right_down and not self.right_down:
            events.append(_mouse_event(ax, ay, 0, MOUSEEVENTF_RIGHTDOWN))
        elif not right_down and self.right_down:
            events.append(_mouse_event(ax, ay, 0, MOUSEEVENTF_RIGHTUP))
        if scroll_ticks:
            wheel_delta = ctypes.c_uint32(int(scroll_ticks) * 120).value
            events.append(_mouse_event(0, 0, wheel_delta, MOUSEEVENTF_WHEEL))
        _send_inputs(events)
        self.left_down = left_down
        self.right_down = right_down

    def release_all(self) -> None:
        if self.dry_run:
            self.left_down = False
            self.right_down = False
            return
        events: list[INPUT] = []
        if self.left_down:
            events.append(_mouse_event(0, 0, 0, MOUSEEVENTF_LEFTUP))
            self.left_down = False
        if self.right_down:
            events.append(_mouse_event(0, 0, 0, MOUSEEVENTF_RIGHTUP))
            self.right_down = False
        if events:
            _send_inputs(events)


def enable_dpi_awareness() -> None:
    """Make coordinates match physical screen pixels on Windows 10/11."""
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        _user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.WinDLL("shcore").SetProcessDpiAwareness(2)
        except Exception:
            try:
                _user32.SetProcessDPIAware()
            except Exception:
                pass


def _send_inputs(items: list[INPUT]) -> None:
    if not items:
        return
    arr = (INPUT * len(items))(*items)
    sent = _user32.SendInput(len(items), arr, ctypes.sizeof(INPUT))
    if sent != len(items):
        err = ctypes.get_last_error()
        raise OSError(f"SendInput sent {sent}/{len(items)} events (WinError {err})")


def _key_event(vk: int = 0, scan: int = 0, flags: int = 0) -> INPUT:
    return INPUT(
        type=INPUT_KEYBOARD,
        union=_INPUT_UNION(
            ki=KEYBDINPUT(wVk=vk, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)
        ),
    )


def _mouse_event(dx: int = 0, dy: int = 0, data: int = 0, flags: int = 0) -> INPUT:
    return INPUT(
        type=INPUT_MOUSE,
        union=_INPUT_UNION(
            mi=MOUSEINPUT(
                dx=dx, dy=dy, mouseData=data, dwFlags=flags, time=0, dwExtraInfo=0
            )
        ),
    )


@dataclass(frozen=True)
class MonitorRect:
    index: int
    left: int
    top: int
    width: int
    height: int


def get_monitor_rect(monitor_index: int = 1) -> MonitorRect:
    with mss.mss() as sct:
        monitors = sct.monitors
        if monitor_index < 1 or monitor_index >= len(monitors):
            raise ValueError(
                f"Monitor {monitor_index} not found. Available: 1..{len(monitors) - 1}"
            )
        m = monitors[monitor_index]
        return MonitorRect(
            index=monitor_index,
            left=int(m["left"]),
            top=int(m["top"]),
            width=int(m["width"]),
            height=int(m["height"]),
        )


class ScreenCapturer:
    """Fast change-gated screen capturer with cached 0..1000 coordinate grid overlay."""

    def __init__(
        self,
        monitor_index: int = 1,
        max_width: int = 1280,
        jpeg_quality: int = 75,
        draw_grid: bool = True,
    ) -> None:
        self.monitor_index = monitor_index
        self.monitor = get_monitor_rect(monitor_index)
        self.max_width = max_width
        self.jpeg_quality = jpeg_quality
        self.draw_grid = draw_grid
        self._last_thumb: Optional[Image.Image] = None
        self._last_gray: Optional[Image.Image] = None
        self._last_raw_full: Optional[Image.Image] = None
        self._font = ImageFont.load_default()
        self._lock = threading.Lock()
        self._tls = threading.local()
        self._grid_cache: dict[tuple[int, int], Image.Image] = {}
        self.last_click_norm: Optional[tuple[int, int]] = None

    def set_last_click(self, x_norm: int, y_norm: int) -> None:
        xn = max(0, min(1000, int(round(x_norm))))
        yn = max(0, min(1000, int(round(y_norm))))
        with self._lock:
            self.last_click_norm = (xn, yn)

    def _get_mss(self) -> mss.mss:
        sct = getattr(self._tls, "sct", None)
        if sct is None:
            sct = mss.mss()
            self._tls.sct = sct
        return sct

    def _capture_raw_pil(self) -> Image.Image:
        try:
            sct = self._get_mss()
            mon = sct.monitors[self.monitor_index]
            raw = sct.grab(mon)
            img = Image.frombytes("RGB", raw.size, raw.rgb)
        except Exception:
            self._tls.sct = None
            bbox = (
                self.monitor.left,
                self.monitor.top,
                self.monitor.left + self.monitor.width,
                self.monitor.top + self.monitor.height,
            )
            img = ImageGrab.grab(bbox=bbox, all_screens=True).convert("RGB")
        return img

    def _capture_pil(self) -> Image.Image:
        full = self._capture_raw_pil()
        with self._lock:
            self._last_raw_full = full
        if full.width > self.max_width:
            ratio = self.max_width / full.width
            new_h = max(1, int(round(full.height * ratio)))
            return full.resize((self.max_width, new_h), Image.Resampling.BILINEAR)
        return full

    def _compute_diffs(self, img: Image.Image, update_baseline: bool = True) -> tuple[float, float]:
        gray = img.convert("L")
        thumb = gray.resize((64, 36), Image.Resampling.BILINEAR)
        with self._lock:
            last_thumb = self._last_thumb
            last_gray = self._last_gray
            lc = self.last_click_norm
            if last_thumb is None or last_gray is None or last_gray.size != gray.size:
                if update_baseline:
                    self._last_thumb = thumb
                    self._last_gray = gray
                return 255.0, 255.0

        diff_global = ImageChops.difference(thumb, last_thumb)
        hist = diff_global.histogram()
        global_mean = sum(i * count for i, count in enumerate(hist)) / (64 * 36)

        if lc is not None:
            w, h = gray.size
            cx = int(round(lc[0] * w / 1000.0))
            cy = int(round(lc[1] * h / 1000.0))
            half = 170
            box = (max(0, cx - half), max(0, cy - half), min(w, cx + half), min(h, cy + half))
            if box[2] > box[0] + 10 and box[3] > box[1] + 10:
                c_now = gray.crop(box)
                c_prev = last_gray.crop(box)
                ldiff = ImageChops.difference(c_now, c_prev)
                lhist = ldiff.histogram()
                lpx = max(1, (box[2] - box[0]) * (box[3] - box[1]))
                local_mean = sum(i * count for i, count in enumerate(lhist)) / lpx
            else:
                local_mean = global_mean
        else:
            local_mean = global_mean

        if update_baseline:
            with self._lock:
                self._last_thumb = thumb
                self._last_gray = gray
        return global_mean, local_mean

    def _get_grid_layer(self, w: int, h: int) -> Image.Image:
        key = (w, h)
        cached = self._grid_cache.get(key)
        if cached is not None:
            return cached

        overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        minor_color = (0, 220, 255, 32)
        line_color = (0, 220, 255, 82)
        pill_bg = (0, 0, 0, 185)
        text_color = (120, 245, 255, 250)

        for v in range(50, 1000, 100):
            px = int(round(v * w / 1000.0))
            py = int(round(v * h / 1000.0))
            draw.line([(px, 0), (px, h)], fill=minor_color, width=1)
            draw.line([(0, py), (w, py)], fill=minor_color, width=1)

        for v in range(100, 1000, 100):
            px = int(round(v * w / 1000.0))
            py = int(round(v * h / 1000.0))
            draw.line([(px, 0), (px, h)], fill=line_color, width=1)
            draw.line([(0, py), (w, py)], fill=line_color, width=1)

            label = str(v)
            draw.rectangle([px - 14, 2, px + 14, 15], fill=pill_bg)
            draw.text((px - 10, 3), label, fill=text_color, font=self._font)
            draw.rectangle([px - 14, h - 16, px + 14, h - 3], fill=pill_bg)
            draw.text((px - 10, h - 15), label, fill=text_color, font=self._font)

            # Left edge: subtle borderless tick text so left sidebars are NEVER obscured
            draw.text((3, py - 5), label, fill=(100, 235, 255, 165), font=self._font)
            draw.rectangle([w - 29, py - 7, w - 2, py + 7], fill=(0, 0, 0, 150))
            draw.text((w - 26, py - 6), label, fill=text_color, font=self._font)

        self._grid_cache[key] = overlay
        return overlay

    def _draw_overlay(self, img: Image.Image) -> Image.Image:
        w, h = img.size
        with self._lock:
            lc = self.last_click_norm
        if not self.draw_grid and lc is None:
            return img

        base = img.convert("RGBA")
        if self.draw_grid:
            base = Image.alpha_composite(base, self._get_grid_layer(w, h))

        if lc is not None:
            cx = int(round(lc[0] * w / 1000.0))
            cy = int(round(lc[1] * h / 1000.0))
            r = 12
            draw = ImageDraw.Draw(base)
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(255, 50, 80, 240), width=3)
            draw.line([(cx - 18, cy), (cx + 18, cy)], fill=(255, 50, 80, 240), width=2)
            draw.line([(cx, cy - 18), (cx, cy + 18)], fill=(255, 50, 80, 240), width=2)

        return base.convert("RGB")

    def capture_jpeg_with_metrics(
        self, force: bool = False, diff_threshold: float = 1.8, update_baseline: bool = True
    ) -> tuple[Optional[bytes], float, float]:
        """Returns (jpeg_bytes_or_None, global_diff, local_diff_around_last_action)."""
        img = self._capture_pil()
        g_diff, l_diff = self._compute_diffs(img, update_baseline=update_baseline)
        if not force and g_diff < diff_threshold and l_diff < diff_threshold:
            return None, g_diff, l_diff
        annotated = self._draw_overlay(img)
        buf = io.BytesIO()
        annotated.save(buf, format="JPEG", quality=self.jpeg_quality, optimize=True)
        return buf.getvalue(), g_diff, l_diff

    def capture_jpeg(
        self, force: bool = False, diff_threshold: float = 1.8, update_baseline: bool = True
    ) -> tuple[Optional[bytes], float]:
        """Returns (jpeg_bytes_or_None, diff_score). Returns None if unchanged and not forced."""
        jpeg, g_diff, _ = self.capture_jpeg_with_metrics(
            force=force, diff_threshold=diff_threshold, update_baseline=update_baseline
        )
        return jpeg, g_diff

    def capture_highres_jpeg(self) -> Optional[bytes]:
        """Render the 0..1000 grid directly onto the native 1920x1080 capture for crisp HIGH-res analysis."""
        with self._lock:
            full = self._last_raw_full
        if full is None:
            full = self._capture_raw_pil()
        annotated = self._draw_overlay(full)
        buf = io.BytesIO()
        annotated.save(buf, format="JPEG", quality=88, optimize=True)
        return buf.getvalue()

    def make_zoom_crop_jpeg(
        self,
        center_norm: Optional[tuple[int, int]] = None,
        half_span_norm: int = 200,
    ) -> Optional[tuple[bytes, tuple[int, int, int, int]]]:
        """Create a crisp zoomed crop from native 1920x1080 with LOCAL 0..1000 grid + global bbox for Python auto-mapping."""
        with self._lock:
            full = self._last_raw_full
            lc = center_norm or self.last_click_norm
        if full is None or lc is None:
            return None

        fw, fh = full.size
        cx_n = max(0, min(1000, int(lc[0])))
        cy_n = max(0, min(1000, int(lc[1])))
        span = max(80, min(300, int(half_span_norm)))

        x0_n = max(0, min(1000 - 2 * span, cx_n - span))
        y0_n = max(0, min(1000 - 2 * span, cy_n - span))
        x1_n = min(1000, x0_n + 2 * span)
        y1_n = min(1000, y0_n + 2 * span)

        px0 = int(round(x0_n * fw / 1000.0))
        py0 = int(round(y0_n * fh / 1000.0))
        px1 = max(px0 + 16, int(round(x1_n * fw / 1000.0)))
        py1 = max(py0 + 16, int(round(y1_n * fh / 1000.0)))

        crop = full.crop((px0, py0, px1, py1))
        out_w = 800
        out_h = max(240, int(round(crop.height * (out_w / max(1, crop.width)))))
        zoomed = crop.resize((out_w, out_h), Image.Resampling.LANCZOS)

        overlay = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        minor_color = (0, 220, 255, 38)
        major_color = (0, 220, 255, 95)
        pill_bg = (0, 0, 0, 195)
        text_color = (140, 250, 255, 255)

        # Draw CLEAN LOCAL 0..1000 grid matching Gemini's native grounding space
        for v in range(50, 1000, 100):
            px = int(round(v * out_w / 1000.0))
            py = int(round(v * out_h / 1000.0))
            draw.line([(px, 0), (px, out_h)], fill=minor_color, width=1)
            draw.line([(0, py), (out_w, py)], fill=minor_color, width=1)

        for v in range(100, 1000, 100):
            px = int(round(v * out_w / 1000.0))
            py = int(round(v * out_h / 1000.0))
            draw.line([(px, 0), (px, out_h)], fill=major_color, width=1)
            draw.line([(0, py), (out_w, py)], fill=major_color, width=1)
            lbl = str(v)
            draw.rectangle([px - 14, 2, px + 14, 15], fill=pill_bg)
            draw.text((px - 10, 3), lbl, fill=text_color, font=self._font)
            draw.rectangle([px - 14, out_h - 16, px + 14, out_h - 3], fill=pill_bg)
            draw.text((px - 10, out_h - 15), lbl, fill=text_color, font=self._font)
            draw.rectangle([2, py - 7, 30, py + 7], fill=pill_bg)
            draw.text((5, py - 6), lbl, fill=text_color, font=self._font)
            draw.rectangle([out_w - 31, py - 7, out_w - 3, py + 7], fill=pill_bg)
            draw.text((out_w - 28, py - 6), lbl, fill=text_color, font=self._font)

        # Red crosshair at the missed point (in crop pixel coordinates)
        rx = int(round((cx_n - x0_n) * out_w / max(1e-6, (x1_n - x0_n))))
        ry = int(round((cy_n - y0_n) * out_h / max(1e-6, (y1_n - y0_n))))
        r = 14
        draw.ellipse([rx - r, ry - r, rx + r, ry + r], outline=(255, 50, 80, 250), width=3)
        draw.line([(rx - 20, ry), (rx + 20, ry)], fill=(255, 50, 80, 250), width=2)
        draw.line([(rx, ry - 20), (rx, ry + 20)], fill=(255, 50, 80, 250), width=2)

        merged = Image.alpha_composite(zoomed.convert("RGBA"), overlay).convert("RGB")
        buf = io.BytesIO()
        merged.save(buf, format="JPEG", quality=86, optimize=True)
        return buf.getvalue(), (x0_n, y0_n, x1_n, y1_n)

    def make_region_crop_jpeg(
        self,
        x0_n: int,
        y0_n: int,
        x1_n: int,
        y1_n: int,
        draw_grid: bool = True,
        out_w: int = 840,
    ) -> Optional[tuple[bytes, tuple[int, int, int, int]]]:
        """Crop an arbitrary normalized rectangle (0..1000) with LOCAL 0..1000 grid + global bbox."""
        with self._lock:
            full = self._last_raw_full
        if full is None:
            return None

        fw, fh = full.size
        x0 = max(0, min(980, int(x0_n)))
        y0 = max(0, min(980, int(y0_n)))
        x1 = max(x0 + 20, min(1000, int(x1_n)))
        y1 = max(y0 + 20, min(1000, int(y1_n)))

        px0 = int(round(x0 * fw / 1000.0))
        py0 = int(round(y0 * fh / 1000.0))
        px1 = max(px0 + 16, int(round(x1 * fw / 1000.0)))
        py1 = max(py0 + 16, int(round(y1 * fh / 1000.0)))

        crop = full.crop((px0, py0, px1, py1))
        out_h = max(160, int(round(crop.height * (out_w / max(1, crop.width)))))
        zoomed = crop.resize((out_w, out_h), Image.Resampling.LANCZOS)

        if draw_grid:
            overlay = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
            draw = ImageDraw.Draw(overlay)
            minor_color = (0, 220, 255, 38)
            major_color = (0, 220, 255, 95)
            pill_bg = (0, 0, 0, 195)
            text_color = (140, 250, 255, 255)

            for v in range(50, 1000, 100):
                px = int(round(v * out_w / 1000.0))
                py = int(round(v * out_h / 1000.0))
                draw.line([(px, 0), (px, out_h)], fill=minor_color, width=1)
                draw.line([(0, py), (out_w, py)], fill=minor_color, width=1)

            for v in range(100, 1000, 100):
                px = int(round(v * out_w / 1000.0))
                py = int(round(v * out_h / 1000.0))
                draw.line([(px, 0), (px, out_h)], fill=major_color, width=1)
                draw.line([(0, py), (out_w, py)], fill=major_color, width=1)
                lbl = str(v)
                draw.rectangle([px - 14, 2, px + 14, 15], fill=pill_bg)
                draw.text((px - 10, 3), lbl, fill=text_color, font=self._font)
                draw.rectangle([px - 14, out_h - 16, px + 14, out_h - 3], fill=pill_bg)
                draw.text((px - 10, out_h - 15), lbl, fill=text_color, font=self._font)
                draw.rectangle([2, py - 7, 30, py + 7], fill=pill_bg)
                draw.text((5, py - 6), lbl, fill=text_color, font=self._font)
                draw.rectangle([out_w - 31, py - 7, out_w - 3, py + 7], fill=pill_bg)
                draw.text((out_w - 28, py - 6), lbl, fill=text_color, font=self._font)

            zoomed = Image.alpha_composite(zoomed.convert("RGBA"), overlay).convert("RGB")

        buf = io.BytesIO()
        zoomed.save(buf, format="JPEG", quality=88, optimize=True)
        return buf.getvalue(), (x0, y0, x1, y1)


class WinExecutor:
    """Executes normalized 0..1000 mouse/keyboard actions via Win32 SendInput."""

    def __init__(self, monitor: MonitorRect, capturer: ScreenCapturer, dry_run: bool = True) -> None:
        self.monitor = monitor
        self.capturer = capturer
        self.dry_run = dry_run

    def norm_to_screen_px(self, x_norm: float, y_norm: float) -> tuple[int, int]:
        xn = max(0.0, min(1000.0, float(x_norm)))
        yn = max(0.0, min(1000.0, float(y_norm)))
        px = self.monitor.left + int(round(xn * (self.monitor.width - 1) / 1000.0))
        py = self.monitor.top + int(round(yn * (self.monitor.height - 1) / 1000.0))
        return px, py

    def _px_to_abs(self, px: int, py: int) -> tuple[int, int]:
        vx = _user32.GetSystemMetrics(SM_XVIRTUALSCREEN)
        vy = _user32.GetSystemMetrics(SM_YVIRTUALSCREEN)
        vw = max(1, _user32.GetSystemMetrics(SM_CXVIRTUALSCREEN))
        vh = max(1, _user32.GetSystemMetrics(SM_CYVIRTUALSCREEN))
        ax = int(round((px - vx) * 65535 / max(1, vw - 1)))
        ay = int(round((py - vy) * 65535 / max(1, vh - 1)))
        return max(0, min(65535, ax)), max(0, min(65535, ay))

    def move(self, x: float, y: float) -> dict:
        px, py = self.norm_to_screen_px(x, y)
        self.capturer.set_last_click(int(round(x)), int(round(y)))
        if not self.dry_run:
            ax, ay = self._px_to_abs(px, py)
            _send_inputs([_mouse_event(ax, ay, 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)])
        return {"ok": True, "dry_run": self.dry_run, "px": [px, py]}

    def click(self, x: float, y: float, button: str = "left", clicks: int = 1) -> dict:
        px, py = self.norm_to_screen_px(x, y)
        self.capturer.set_last_click(int(round(x)), int(round(y)))
        btn = (button or "left").lower()
        clicks = max(1, min(3, int(clicks or 1)))
        if btn == "right":
            down, up = MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP
        elif btn == "middle":
            down, up = MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP
        else:
            down, up = MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP

        if not self.dry_run:
            ax, ay = self._px_to_abs(px, py)
            move_flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK
            _send_inputs([_mouse_event(ax, ay, 0, move_flags)])
            time.sleep(0.03)
            for _ in range(clicks):
                _send_inputs([_mouse_event(ax, ay, 0, down), _mouse_event(ax, ay, 0, up)])
                if clicks > 1:
                    time.sleep(0.05)
        return {"ok": True, "dry_run": self.dry_run, "button": btn, "clicks": clicks, "px": [px, py]}

    def drag(self, x1: float, y1: float, x2: float, y2: float) -> dict:
        p1 = self.norm_to_screen_px(x1, y1)
        p2 = self.norm_to_screen_px(x2, y2)
        self.capturer.set_last_click(int(round(x2)), int(round(y2)))
        if not self.dry_run:
            move_flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK
            ax1, ay1 = self._px_to_abs(*p1)
            ax2, ay2 = self._px_to_abs(*p2)
            _send_inputs([_mouse_event(ax1, ay1, 0, move_flags)])
            time.sleep(0.02)
            _send_inputs([_mouse_event(ax1, ay1, 0, MOUSEEVENTF_LEFTDOWN)])
            try:
                time.sleep(0.025)
                steps = 12
                for i in range(1, steps + 1):
                    ix = int(round(ax1 + (ax2 - ax1) * i / steps))
                    iy = int(round(ay1 + (ay2 - ay1) * i / steps))
                    _send_inputs([_mouse_event(ix, iy, 0, move_flags)])
                    time.sleep(0.008)
                time.sleep(0.025)
            finally:
                _send_inputs([_mouse_event(ax2, ay2, 0, MOUSEEVENTF_LEFTUP)])
        return {"ok": True, "dry_run": self.dry_run, "from_px": list(p1), "to_px": list(p2)}

    def scroll(self, x: float, y: float, dy: int) -> dict:
        px, py = self.norm_to_screen_px(x, y)
        self.capturer.set_last_click(int(round(x)), int(round(y)))
        notches = max(-20, min(20, int(dy)))
        if not self.dry_run:
            ax, ay = self._px_to_abs(px, py)
            move_flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK
            _send_inputs([_mouse_event(ax, ay, 0, move_flags)])
            time.sleep(0.02)
            wheel_delta = ctypes.c_uint32(notches * 120).value
            _send_inputs([_mouse_event(0, 0, wheel_delta, MOUSEEVENTF_WHEEL)])
        return {"ok": True, "dry_run": self.dry_run, "px": [px, py], "dy": notches}

    def type_text(self, text: str, press_enter: bool = False) -> dict:
        # Fast Unicode paste for strings > 6 chars avoids per-keystroke SPA innerHTML focus loss
        used_paste = ("\n" in text) or (len(text) > 6)
        if not self.dry_run:
            if used_paste:
                set_clipboard_text(text)
                time.sleep(0.04)
                self.press_key("ctrl+v")
                time.sleep(0.08)
            else:
                for ch in text:
                    if ch == "\t":
                        self.press_key("tab")
                        continue
                    utf16 = ch.encode("utf-16-le")
                    events: list[INPUT] = []
                    for i in range(0, len(utf16), 2):
                        code_unit = int.from_bytes(utf16[i : i + 2], "little")
                        events.append(_key_event(vk=0, scan=code_unit, flags=KEYEVENTF_UNICODE))
                        events.append(
                            _key_event(vk=0, scan=code_unit, flags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)
                        )
                    _send_inputs(events)
                    time.sleep(0.004)
            if press_enter:
                time.sleep(0.05)
                self.press_key("enter")
        return {
            "ok": True,
            "dry_run": self.dry_run,
            "chars": len(text),
            "method": "paste" if used_paste else "unicode_keys",
            "press_enter": press_enter,
        }

    def _resolve_vk(self, token: str) -> int:
        t = token.strip().lower()
        if t in VK_MAP:
            return VK_MAP[t]
        if len(t) == 1:
            ch = t.upper()
            if "A" <= ch <= "Z" or "0" <= ch <= "9":
                return ord(ch)
        raise ValueError(f"Unsupported key token: {token!r}")

    def press_key(self, combo: str) -> dict:
        parts = [p.strip() for p in combo.split("+") if p.strip()]
        if not parts:
            raise ValueError("Empty key combo")
        vks = [self._resolve_vk(p) for p in parts]
        if not self.dry_run:
            downs = [
                _key_event(vk=vk, flags=KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0)
                for vk in vks
            ]
            ups = [
                _key_event(
                    vk=vk,
                    flags=(KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0) | KEYEVENTF_KEYUP,
                )
                for vk in reversed(vks)
            ]
            _send_inputs(downs)
            time.sleep(0.025)
            _send_inputs(ups)
        return {"ok": True, "dry_run": self.dry_run, "combo": combo}

    def wait(self, ms: int) -> dict:
        clamped = max(50, min(15000, int(ms)))
        time.sleep(clamped / 1000.0)
        return {"ok": True, "waited_ms": clamped}


class KillSwitch:
    """Press Esc twice within 0.8s anywhere in Windows to immediately abort the agent."""

    def __init__(self, on_trigger=None) -> None:
        self.triggered = threading.Event()
        self._stop = threading.Event()
        self._on_trigger = on_trigger
        self._suppress_until = 0.0
        self._thread = threading.Thread(target=self._run, daemon=True)

    def suppress_for(self, seconds: float = 0.25) -> None:
        """Ignore synthetic Escape keystrokes generated by the agent itself."""
        self._suppress_until = max(self._suppress_until, time.monotonic() + max(0.0, seconds))

    def start(self) -> None:
        self._thread.start()

    def close(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        was_down = False
        last_press = 0.0
        while not self._stop.is_set() and not self.triggered.is_set():
            now = time.monotonic()
            is_down = bool(_user32.GetAsyncKeyState(VK_ESCAPE) & 0x8000)
            if now < self._suppress_until:
                was_down = is_down
                time.sleep(0.025)
                continue
            if is_down and not was_down:
                if now - last_press <= 0.8:
                    self.triggered.set()
                    if self._on_trigger:
                        self._on_trigger()
                    return
                last_press = now
            was_down = is_down
            time.sleep(0.025)
