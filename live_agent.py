"""Real-time Windows screen agent v8.0 powered by Gemini 4 Live + Gemini Decision 2 + Dual-Live Twin.

Combines:
- Gemini 4 Live (gemini-4-live) WebSocket session for low-latency visual UI navigation & multi-action batching
- Win32 programmatic window focus & SendInput execution (with cached 0..1000 grid + last-click crosshair)
- Gemini Decision 2 (gemini-decision-2) single-pass multi-probe triage (noul + choice + score, 0 output tokens),
  3-probe completion OTK, and optional Skydive-style multimodal safety guardrail
- Concurrent Gemini 4 Live HIGH fresh-eyes twin advisor + Auto-Compact 0-token WebSocket session respawn
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types

try:
    from advisor import ScreenAdvisor
except ImportError:
    ScreenAdvisor = None  # type: ignore[assignment,misc]
from live_twin_advisor import LiveTwinAdvisor
from otk_decision import DEFAULT_DECISION_MODEL, Decision2Engine, DecisionGate
from win_control import (
    KillSwitch,
    ScreenCapturer,
    WinExecutor,
    enable_dpi_awareness,
    focus_window_by_query,
    get_foreground_window_title,
)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_MODEL = "gemini-4-live"

SYSTEM_PROMPT = """Ты быстрый и точный real-time агент управления экраном Windows.
Ты видишь живой экран пользователя с полупрозрачной голубой координатной сеткой 0..1000 (подписаны все 4 края; X слева направо, Y сверху вниз).
Красный прицел на кадре показывает точку ТВОЕГО ПОСЛЕДНЕГО клика/перетаскивания. Если прошлый клик чуть промахнулся мимо цели — сразу поправь координаты по сетке и кликни точно в центр нужного элемента.

ГЛАВНЫЕ ПРАВИЛА (РЕЖИМ МАКСИМАЛЬНОЙ СКОРОСТИ):
1. ВСЕГДА СНАЧАЛА ПРОВЕРЯЙ ГЛАЗАМИ, что именно открыто на экране! Никогда не действуй вслепую.
2. НЕ БОЛТАЙ! Никогда не отвечай просто словами без инструмента — сразу вызывай tool_call (вслух максимум 0–1 слово, лишняя речь тормозит).
3. БАТЧИНГ (ускорение в 2–3×): если несколько действий подряд на ТЕКУЩЕМ экране очевидны и их цели уже видны — вызывай сразу 2–3 инструмента подряд в ОДНОМ ходе! Примеры:
   - клик в поле ввода + type_text(..., press_enter=True) → ОДНИМ ходом!
   - клик на слайдер + клик на чекбокс + клик на выпадающий список → ОДНИМ ходом!
   - выбор пункта в уже открытом списке + клик на кнопку Завершить → ОДНИМ ходом!
   - длинный список → один сильный scroll(dy=-14) вместо трёх мелких!
   - НЕ батчи действия через смену экрана/этапа (сначала дождись свежего кадра нового экрана).
   - НИКОГДА не батчи клик по нативному выпадающему списку `<select>` вместе с выбором пункта вслепую! Либо сначала открой `<select>` и выбери пункт по новому кадру, либо кликни `<select>` и используй `press_key("down")` + `press_key("enter")`.
4. Всегда кликай по глобальным координатам 0..1000 всего экрана. Если система передала сигнал [DECISION-2 TRIAGE] или подсказку от [СВЕЖИЙ ВЗГЛЯД GEMINI-4-LIVE HIGH] после [АВТОКОМПАКТ] — сразу и точно выполни указанный шаг!
5. При вводе текста через type_text ВСЕГДА вводи ТОЧНУЮ строку целиком (русские и английские символы, дефисы, двоеточия). Если поле не пустое — сначала press_key("ctrl+a"), затем type_text.
6. Если на экране идёт прогресс-бар / загрузка — используй wait(ms=5500) или wait(ms=3000) и проверяй 100% готовность на новом кадре, не жми кнопку раньше времени. Но НЕ вызывай wait(), пока генерация ещё не запущена!
7. Для выделения нескольких элементов рамкой используй drag(x1, y1, x2, y2) от пустого места выше/левее до пустого места ниже/правее всех элементов.
8. НИКОГДА не вызывай done(), пока задача НЕ выполнена до самого конца (в бенчмарке — пока на экране не появится «Результат: X / 100» / COMPLETED). Каждый вызов done() проверяется ОТК.
9. ВСЕГДА читай красные/жёлтые тосты и баннеры ошибок на экране! Если появилось сообщение об ошибке (например «Сначала примени промокод», «Проверь параметры экспорта»), НЕ жми ту же кнопку вслепую и НЕ нажимай «Пропустить» — сначала исправь ровно то, что указано в тексте ошибки! Индикаторы-галочки прогресса в верхней полосе («1. ... ✓», «4. ...») — это статус, а НЕ кнопки.
10. Для редактирования карточки или строки нажимай именно на кнопку действия («Изменить», `✏️`, «Применить», «Сохранить»), а НЕ на статический текст или цветной бейдж статуса.
11. ЗАПРЕЩЕНО кликать по вкладкам браузера, адресной строке и панели закладок Chrome (`y < 110`), если задача просит работать внутри открытой страницы!
12. Кнопку «Пропустить этап / трек» нажимай только в крайнем случае, если 4+ разных попытки реально зашли в тупик.
"""


def build_tools(behavior: str, enable_flow_tools: bool = False) -> list[types.Tool]:
    decls = [
        types.FunctionDeclaration(
            name="focus_window",
            description="Bring a Windows application window to the foreground by title substring, e.g. 'Flow|Chrome'.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "query": {"type": "STRING", "description": "Window title substring or '|'-separated alternatives."},
                },
                "required": ["query"],
            },
        ),
        types.FunctionDeclaration(
            name="click",
            description="Click at normalized screen coordinates (0..1000). Use left/right/middle button and clicks=1 or 2.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "x": {"type": "INTEGER", "description": "Horizontal coordinate 0..1000 (left=0, right=1000)."},
                    "y": {"type": "INTEGER", "description": "Vertical coordinate 0..1000 (top=0, bottom=1000)."},
                    "button": {"type": "STRING", "description": "left, right, or middle (default: left)."},
                    "clicks": {"type": "INTEGER", "description": "1 for single click, 2 for double click."},
                    "reason": {"type": "STRING", "description": "Short label of what UI element you click."},
                },
                "required": ["x", "y"],
            },
        ),
        types.FunctionDeclaration(
            name="type_text",
            description="Type exact Unicode text (Russian or English) into the currently focused field.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "text": {"type": "STRING", "description": "Exact text to type."},
                    "press_enter": {"type": "BOOLEAN", "description": "Press Enter after typing (default: false)."},
                },
                "required": ["text"],
            },
        ),
        types.FunctionDeclaration(
            name="press_key",
            description="Press a key or hotkey combo, e.g. 'enter', 'escape', 'tab', 'ctrl+a', 'ctrl+v', 'down', 'up', 'f5'.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "combo": {"type": "STRING", "description": "Key or combo joined with '+'."},
                },
                "required": ["combo"],
            },
        ),
        types.FunctionDeclaration(
            name="scroll",
            description="Scroll mouse wheel at normalized coordinates (x, y). Positive dy scrolls UP, negative dy scrolls DOWN (e.g. -6).",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "x": {"type": "INTEGER"},
                    "y": {"type": "INTEGER"},
                    "dy": {"type": "INTEGER", "description": "Notches: -6 down, +6 up."},
                },
                "required": ["x", "y", "dy"],
            },
        ),
        types.FunctionDeclaration(
            name="drag",
            description="Drag mouse with left button held from (x1, y1) to (x2, y2) in 0..1000 coordinates (for marquee selection, drag-and-drop, or sliders).",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "x1": {"type": "INTEGER"},
                    "y1": {"type": "INTEGER"},
                    "x2": {"type": "INTEGER"},
                    "y2": {"type": "INTEGER"},
                    "reason": {"type": "STRING"},
                },
                "required": ["x1", "y1", "x2", "y2"],
            },
        ),
        types.FunctionDeclaration(
            name="wait",
            description="Wait for UI animation or progress bar (100..15000 ms), then observe fresh frame.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "ms": {"type": "INTEGER"},
                },
                "required": ["ms"],
            },
        ),
        types.FunctionDeclaration(
            name="ask_user",
            description="Pause and ask the user for clarification or confirmation.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "question": {"type": "STRING"},
                },
                "required": ["question"],
            },
        ),
        types.FunctionDeclaration(
            name="done",
            description="Call when the user's task is completely finished.",
            behavior=behavior,
            parameters={
                "type": "OBJECT",
                "properties": {
                    "summary": {"type": "STRING"},
                },
                "required": ["summary"],
            },
        ),
    ]
    if enable_flow_tools:
        decls.insert(
            2,
            types.FunctionDeclaration(
                name="paste_prompt_file",
                description="Paste the pre-loaded prompt batch file verbatim into the currently focused input field via Ctrl+V (guarded by visual OTK check).",
                behavior=behavior,
                parameters={
                    "type": "OBJECT",
                    "properties": {
                        "press_enter": {"type": "BOOLEAN", "description": "Press Enter right after pasting (default: true)."},
                    },
                },
            ),
        )
        decls.insert(
            3,
            types.FunctionDeclaration(
                name="wait_until_generated",
                description="Poll Google Flow screen via fast Decision OTK until all expected images finish generating, then return fresh frame.",
                behavior=behavior,
                parameters={
                    "type": "OBJECT",
                    "properties": {
                        "expected_count": {"type": "INTEGER", "description": "Number of generated images to wait for (default: 5)."},
                        "max_wait_s": {"type": "INTEGER", "description": "Max seconds to wait (default: 130)."},
                    },
                },
            ),
        )
    return [types.Tool(function_declarations=decls)]


def _usage_to_dict(um: Any) -> dict[str, Any]:
    if um is None:
        return {}
    if hasattr(um, "model_dump"):
        return um.model_dump(mode="json", exclude_none=True)
    return {"raw": str(um)}


class LiveScreenAgent:
    def __init__(self, args: argparse.Namespace) -> None:
        self.args = args
        self.capturer = ScreenCapturer(
            monitor_index=args.monitor,
            max_width=args.max_width,
            jpeg_quality=args.quality,
            draw_grid=not args.no_grid,
        )
        self.executor = WinExecutor(
            monitor=self.capturer.monitor,
            capturer=self.capturer,
            dry_run=not args.live,
        )
        self.decision_gate: Decision2Engine | None = None
        self.twin_advisor: LiveTwinAdvisor | None = None
        self.advisor: ScreenAdvisor | None = None
        self.is_non_blocking = False
        self.current_task_text = ""
        self.stale_streak = 0
        self.recovery_stage = 0
        self.zoom_assists = 0
        self.arbiter_calls = 0
        self.decision_triage_calls = 0
        self.decision_fast_saves = 0
        self.safety_blocks = 0
        self.last_advisor_step = -99
        self.done_rejects = 0
        self.dead_clicks: list[tuple[int, int]] = []
        self.recent_twin_advice: list[str] = []
        self.active_zoom_box: tuple[int, int, int, int] | None = None
        self.zoom_armed_at = 0.0
        self.zoom_cooldown = 0
        self.compact_event = asyncio.Event()
        self.pending_handoff_note = ""
        self.compacts_done = 0
        self.consecutive_stuck_compacts = 0
        self.session_actions = 0
        self._app_proc: subprocess.Popen | None = None
        self._app_profile_dir: str | None = None
        self.action_digest: list[str] = []
        self.recent_actions: list[dict[str, Any]] = []
        self.stop_event = asyncio.Event()
        self.force_frame_event = asyncio.Event()
        self.task_active = False
        self.in_tool_call = False
        self.t_session_start = time.monotonic()
        self.t_task_start = time.monotonic()
        self.t_last_model_input = time.monotonic()
        self.frames_sent = 0
        self.frame_bytes_sent = 0
        self.actions_done = 0
        self.events_log: list[dict[str, Any]] = []
        self.usage_samples: list[dict[str, Any]] = []
        self.last_usage: dict[str, Any] = {}
        self.loop: asyncio.AbstractEventLoop | None = None
        self.kill_switch = KillSwitch(on_trigger=self._on_kill_switch)

        self.run_dir = Path(args.run_dir) if args.run_dir else None
        if self.run_dir:
            self.run_dir.mkdir(parents=True, exist_ok=True)

    def _on_kill_switch(self) -> None:
        print("\n[KILL-SWITCH] Двойной Esc! Останавливаю агента немедленно...", flush=True)
        self._log_event("kill_switch", {})
        if self.loop and not self.loop.is_closed():
            self.loop.call_soon_threadsafe(self.stop_event.set)

    def _elapsed(self) -> float:
        return round(time.monotonic() - self.t_task_start, 2)

    def _ts(self) -> str:
        return f"+{self._elapsed():6.2f}s"

    def _log_event(self, kind: str, data: dict[str, Any]) -> None:
        self.events_log.append({"t": self._elapsed(), "kind": kind, **data})

    async def _capture_frame(self, tag: str = "step") -> tuple[bytes, float, float]:
        jpeg, g_diff, l_diff = await asyncio.to_thread(self.capturer.capture_jpeg_with_metrics, True, 0.0)
        assert jpeg is not None
        self.frames_sent += 1
        self.frame_bytes_sent += len(jpeg)
        if self.run_dir and self.args.save_frames:
            out = self.run_dir / f"frame_{self.frames_sent:03d}_{tag}.jpg"
            await asyncio.to_thread(out.write_bytes, jpeg)
        if self.args.verbose:
            print(
                f"[{self._ts()}] [frame #{self.frames_sent} {tag}] {len(jpeg)//1024} KB (diff={g_diff:.1f}, local={l_diff:.1f})",
                flush=True,
            )
        return jpeg, float(g_diff), float(l_diff)

    async def _send_frame_turn(
        self,
        session: Any,
        text: str,
        tag: str = "step",
        precaptured_jpeg: bytes | None = None,
        extra_images: list[bytes] | None = None,
    ) -> tuple[bytes, float, float]:
        """Send an inline screenshot + prompt via send_client_content; returns (jpeg, g_diff, l_diff)."""
        if precaptured_jpeg is not None:
            jpeg, g_diff, l_diff = precaptured_jpeg, 0.0, 0.0
        else:
            jpeg, g_diff, l_diff = await self._capture_frame(tag=tag)
        fg_title = await asyncio.to_thread(get_foreground_window_title)
        win_note = f"\n[Активное окно Windows: {fg_title[:90]}]" if fg_title else ""
        parts: list[types.Part] = [types.Part.from_bytes(data=jpeg, mime_type="image/jpeg")]
        for img_bytes in extra_images or []:
            parts.append(types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg"))
        parts.append(types.Part(text=text + win_note))
        self.t_last_model_input = time.monotonic()
        await session.send_client_content(
            turns=types.Content(role="user", parts=parts),
            turn_complete=True,
        )
        return jpeg, g_diff, l_diff

    def _is_repeated_action(self, tool: str, args: dict[str, Any]) -> bool:
        if not self.recent_actions:
            return False
        prev = self.recent_actions[-1]
        if prev.get("tool") != tool:
            return False
        pa = prev.get("args") or {}
        if tool == "click":
            return (
                abs(int(args.get("x", -999)) - int(pa.get("x", -999))) <= 25
                and abs(int(args.get("y", -999)) - int(pa.get("y", -999))) <= 25
            )
        if tool == "type_text":
            return str(args.get("text", "")).strip() == str(pa.get("text", "")).strip()
        if tool == "press_key":
            return str(args.get("combo", "")).lower() == str(pa.get("combo", "")).lower()
        return False

    async def _escalate_to_advisor(
        self,
        jpeg: bytes,
        g_diff: float,
        l_diff: float,
        trigger_reason: str,
        streak_snapshot: int,
    ) -> str:
        self.last_advisor_step = self.actions_done
        advice_text = ""
        if self.advisor and not self.args.no_advisor:
            res = await asyncio.to_thread(
                self.advisor.diagnose_stuck,
                jpeg,
                self.current_task_text,
                self.recent_actions,
                streak_snapshot,
                trigger_reason,
            )
            if res.get("ok"):
                advice_text = str(res["advice"])
                print(
                    f"[{self._ts()}] [ADVISOR {res['model']} {res['latency_s']}s] {advice_text}",
                    flush=True,
                )
                self._log_event("advisor_stuck", {**res, "trigger": trigger_reason, "streak": streak_snapshot})
            else:
                print(f"[{self._ts()}] [ADVISOR WARN] {res.get('error')}", flush=True)
                self._log_event("advisor_error", res)

        if advice_text:
            return (
                f"\n[УРОВЕНЬ 3 — ЗАСТОЙ ({trigger_reason}, diff={g_diff:.1f}, local={l_diff:.1f})! "
                f"ПОДСКАЗКА КОНСУЛЬТАНТА]: {advice_text}\n"
                "Выполни эту подсказку точно (или нажми «Пропустить этап» с описанием ошибки, если шаг непонятен)."
            )
        return (
            f"\n[ЗАСТОЙ ({trigger_reason}, diff={g_diff:.1f}, local={l_diff:.1f})]: "
            "Не повторяй то же самое — смени стратегию или нажми «Пропустить этап» с описанием ошибки."
        )

    def _map_zoom_xy(self, x: Any, y: Any) -> tuple[int, int]:
        """Map local 0..1000 coordinates of active zoom crop back to global 0..1000 screen coordinates."""
        ix, iy = int(round(float(x))), int(round(float(y)))
        if self.active_zoom_box is None:
            return ix, iy
        # Guard against stale 0.00s queued tool calls emitted BEFORE the model saw the zoom frame
        if (time.monotonic() - self.zoom_armed_at) < 0.30:
            return ix, iy
        x0, y0, x1, y1 = self.active_zoom_box
        gx = int(round(x0 + (max(0, min(1000, ix)) / 1000.0) * (x1 - x0)))
        gy = int(round(y0 + (max(0, min(1000, iy)) / 1000.0) * (y1 - y0)))
        print(f"[{self._ts()}] [ZOOM->GLOBAL] ({ix},{iy}) in {self.active_zoom_box} -> ({gx},{gy})", flush=True)
        return gx, gy

    async def _consult_fresh_twin(
        self, jpeg: bytes, trigger_reason: str, decision_context: str = ""
    ) -> str:
        """Open a concurrent zero-history gemini-4-live HIGH session for a ~2s fresh-eyes diagnosis."""
        if not self.twin_advisor or self.args.no_twin:
            return ""
        self.last_advisor_step = self.actions_done
        res = await self.twin_advisor.diagnose_stuck(
            jpeg,
            self.current_task_text,
            self.recent_actions,
            trigger_reason,
            decision_context=decision_context,
            dead_clicks=self.dead_clicks,
            previous_advice=self.recent_twin_advice,
        )
        if res.get("ok"):
            prob = res.get("problem", "")
            step = res.get("next_step", "")
            act_type = res.get("action_type", "click")
            tx, ty = res.get("x"), res.get("y")
            tx2, ty2 = res.get("x2"), res.get("y2")
            lat = res.get("latency_s", 0.0)
            if act_type == "drag" and tx is not None and ty is not None and tx2 is not None and ty2 is not None:
                coord_part = f" Перетаскивание drag(x1={tx}, y1={ty}, x2={tx2}, y2={ty2})."
            elif tx is not None and ty is not None:
                coord_part = f" Точные координаты ({act_type}): x={tx}, y={ty}."
            else:
                coord_part = ""
            summary_line = f"{prob} -> {step} ({act_type} {tx},{ty})"
            self.recent_twin_advice.append(summary_line)
            if len(self.recent_twin_advice) > 4:
                self.recent_twin_advice = self.recent_twin_advice[-4:]
            print(
                f"[{self._ts()}] [TWIN LIVE:HIGH {lat}s] {summary_line}",
                flush=True,
            )
            self._log_event("twin_advice", {**res, "trigger": trigger_reason})
            return (
                f"\n[СВЕЖИЙ ВЗГЛЯД GEMINI-4-LIVE HIGH ({lat}s)]: "
                f"Проблема: {prob} | Точный шаг: {step}{coord_part} "
                "Выполни ИМЕННО этот шаг на полном экране (НЕ нажимай Пропустить)!"
            )
        print(f"[{self._ts()}] [TWIN WARN] {res.get('error')}", flush=True)
        self._log_event("twin_error", res)
        return ""

    async def _run_decision2_triage(self, jpeg: bytes, action_desc: str) -> dict[str, Any] | None:
        if not self.decision_gate or not self.args.decision_triage:
            return None
        try:
            res = await asyncio.to_thread(
                self.decision_gate.triage_screen_state,
                jpeg,
                self.current_task_text,
                action_desc,
                "low",
            )
            self.decision_triage_calls += 1
            print(
                f"[{self._ts()}] [DECISION-2 TRIAGE {res['latency_s']:.2f}s] "
                f"blocker={res['ui_blocker']}({res['ui_blocker_conf']:.2f}) "
                f"cause={res['stuck_cause']}({res['stuck_cause_conf']:.2f}) "
                f"err={res['has_error_toast']:.2f} twin={res['needs_highres_twin']:.2f} "
                f"prog={res['progress_score']:.2f}",
                flush=True,
            )
            self._log_event("decision2_triage", res)
            return res
        except Exception as exc:
            print(f"[{self._ts()}] [DECISION-2 TRIAGE WARN] {exc}", flush=True)
            return None

    async def _check_stuck_and_advise(
        self,
        jpeg: bytes,
        g_diff: float,
        l_diff: float,
        tool: str,
        args: dict[str, Any],
        batch_tools: list[str] | None = None,
    ) -> tuple[str, bytes | None, tuple[int, int, int, int] | None]:
        """v8.0 Decision-2 + Dual-Live Auto-Compact:
        - Reset stuck/bailout counters on ANY meaningful screen transition (even after passive tools!).
        - L1.5 Fast Triage: single-pass 5-probe Gemini Decision 2 (~0.8s, 0 output tokens) classifies
          spinners, cookie banners, chat widgets, error toasts, scroll/focus issues without burning a Twin call.
        - L2 Emergency Stuck Auto-Compact: native 1080p LiveTwinAdvisor + 0-token WebSocket respawn.
        - Planned Periodic Compact: fresh 0-token WebSocket every --compact-every actions.
        """
        passive_only_tools = {
            "wait",
            "wait_until_generated",
            "focus_window",
            "done",
            "ask_user",
            "paste_prompt_file",
            "exit_zoom",
        }
        prev_action = self.recent_actions[-1] if self.recent_actions else None
        repeated = self._is_repeated_action(tool, args)
        self.recent_actions.append(
            {"tool": tool, "args": args, "diff": round(g_diff, 2), "local_diff": round(l_diff, 2)}
        )
        if len(self.recent_actions) > 8:
            self.recent_actions = self.recent_actions[-8:]

        # CRITICAL FIX (v8.0): Reset stuck & bailout counters on real visual transitions EVEN for passive tools
        # (e.g., pressing Enter / typing / waiting can advance to the next stage/track!)
        made_progress = (g_diff >= 0.7 or l_diff >= 2.0)
        if made_progress:
            self.stale_streak = 0
            self.recovery_stage = 0
            self.done_rejects = 0
            self.dead_clicks.clear()
            if g_diff >= 1.2 or l_diff >= 4.0:
                self.consecutive_stuck_compacts = 0
                self.recent_twin_advice.clear()

            if tool in passive_only_tools:
                return "", None, None

            # Trigger 2: Planned Periodic Auto-Compact (fresh session every N actions!)
            if (
                self.args.compact_every > 0
                and self.session_actions >= self.args.compact_every
                and self.compacts_done < self.args.max_compacts
            ):
                print(
                    f"[{self._ts()}] [AUTO-COMPACT PLANNED #{self.compacts_done + 1}] "
                    f"session_actions={self.session_actions} -> свежая сессия с 0 токенов!",
                    flush=True,
                )
                self._log_event("auto_compact", {"reason": "planned_periodic", "session_actions": self.session_actions})
                self.pending_handoff_note = (
                    "Плановый автокомпакт выполнен (история очищена для максимальной скорости и точности). "
                    "СНАЧАЛА проверь зелёные галочки ✓ подцелей в верхней полосе: НИКОГДА не повторяй уже выполненные ✓ шаги — "
                    "сразу делай ТОЛЬКО оставшиеся невыполненные шаги на текущем экране!"
                )
                self.compact_event.set()
            return "", None, None

        # Passive-only tools (wait, focus, done) never trigger stuck counters by themselves
        if tool in passive_only_tools:
            return "", None, None
        # Standalone type_text/press_key only counts as stuck if repeated or paired with click/drag in a batch
        all_batch = set(batch_tools or [tool])
        if tool in {"type_text", "press_key"} and not repeated and not (all_batch & {"click", "drag", "scroll"}):
            return "", None, None

        # No visual change
        self.stale_streak += 1
        if tool == "click" and g_diff < 0.15 and l_diff < 0.5:
            pt = (int(args.get("x", 0)), int(args.get("y", 0)))
            if pt not in self.dead_clicks:
                self.dead_clicks.append(pt)
                if len(self.dead_clicks) > 6:
                    self.dead_clicks = self.dead_clicks[-6:]

        ban_note = ""
        if self.dead_clicks:
            pts_str = ", ".join(f"({x},{y})" for x, y in self.dead_clicks)
            ban_note = f" Нерабочие точки, куда НЕ нужно снова кликать: [{pts_str}]."

        dead_click_after_click = (
            tool == "click"
            and g_diff < 0.08
            and l_diff < 0.35
            and prev_action is not None
            and prev_action.get("tool") == "click"
            and float(prev_action.get("diff", 0.0)) < 2.0
        )

        # Trigger 1: Only escalate on genuine stall (stale_streak >= 3 or repeated dead click)
        # Keep the hot loop v4-Turbo fast: zero synchronous Decision-2/Twin overhead on 1-2 step misses!
        if (self.stale_streak >= 3 or (repeated and self.stale_streak >= 2) or (dead_click_after_click and self.stale_streak >= 2)) and self.compacts_done < self.args.max_compacts:
            triage = None
            if self.args.decision_triage:
                action_desc = f"{tool}({args}) [diff={g_diff:.1f}, local={l_diff:.1f}]"
                triage = await self._run_decision2_triage(jpeg, action_desc)
                if triage and triage.get("fast_handled") and triage.get("hint"):
                    self.decision_fast_saves += 1
                    self.stale_streak = 0
                    return f"\n{triage['hint']}{ban_note}", None, None

            self.stale_streak = 0
            self.consecutive_stuck_compacts += 1
            if self.consecutive_stuck_compacts >= 4:
                self.consecutive_stuck_compacts = 0
                print(
                    f"[{self._ts()}] [AUTO-COMPACT BAILOUT #{self.compacts_done + 1}] "
                    "4 застоя подряд на одном экране -> разрешаю пропуск этапа/трека!",
                    flush=True,
                )
                self._log_event("auto_compact", {"reason": "stuck_bailout"})
                self.pending_handoff_note = (
                    "ВНИМАНИЕ: уже 3 свежие попытки подряд на этом экране не сдвинули дело с мёртвой точки! "
                    "Если видишь очевидное 1-кликовое решение — сделай его. Иначе НЕ зацикливайся: нажми кнопку «Пропустить трек / этап» в верхней панели, кратко опиши причину и переходи дальше!"
                )
                self.compact_event.set()
                return "", None, None

            dec_ctx = ""
            if triage:
                dec_ctx = (
                    f"ui_blocker={triage['ui_blocker']} ({triage['ui_blocker_conf']:.2f}), "
                    f"stuck_cause={triage['stuck_cause']} ({triage['stuck_cause_conf']:.2f}), "
                    f"has_error_toast={triage['has_error_toast']:.2f}"
                )
            hi_jpeg = await asyncio.to_thread(self.capturer.capture_highres_jpeg)
            twin_hint = await self._consult_fresh_twin(
                hi_jpeg or jpeg, "stuck_auto_compact", decision_context=dec_ctx
            )
            print(
                f"[{self._ts()}] [AUTO-COMPACT STUCK #{self.compacts_done + 1} (spot {self.consecutive_stuck_compacts}/3)] "
                f"diff={g_diff:.1f}, local={l_diff:.1f} -> перезапускаю свежую сессию!",
                flush=True,
            )
            self._log_event("auto_compact", {"reason": "stuck_recovery", "g_diff": round(g_diff, 2), "l_diff": round(l_diff, 2)})
            dec_prefix = f"{triage['hint']} " if (triage and triage.get("hint")) else ""
            self.pending_handoff_note = (
                dec_prefix
                + (twin_hint.strip() if twin_hint else "Прошлая сессия застряла (экран не менялся).")
                + ban_note
                + " Выполни указанный шаг на этом свежем экране!"
            )
            self.compact_event.set()
            return "", None, None

        return (
            f"\n[ВНИМАНИЕ: экран не изменился (diff={g_diff:.1f})!]{ban_note} "
            "Проверь, не закрывает ли кнопку всплывающее окно/чат и нет ли красного тоста ошибки сверху.",
            None,
            None,
        )

    async def _watchdog_loop(self) -> None:
        while not self.stop_event.is_set():
            if self.args.max_seconds > 0 and (time.monotonic() - self.t_session_start) >= self.args.max_seconds:
                print(f"\n[TIMEOUT] Превышен лимит {self.args.max_seconds}s, завершаю сессию.", flush=True)
                self._log_event("timeout", {"max_seconds": self.args.max_seconds})
                self.stop_event.set()
                return
            await asyncio.sleep(0.5)

    async def _otk_verify_google_flow(self) -> tuple[bool, dict[str, float]]:
        if not self.decision_gate:
            return True, {}
        jpeg, _ = await asyncio.to_thread(self.capturer.capture_jpeg, True, 0.0, False)
        assert jpeg is not None
        booleans, probs = await asyncio.to_thread(
            self.decision_gate.check,
            jpeg,
            {
                "is_google_flow": (
                    "Is a web browser showing the Google Flow AI video/image generation workspace "
                    "or its chat/prompt interface currently open and taking up the main screen "
                    "(NOT a VPN client, NOT an IDE/code editor)?"
                )
            },
            0.55,
            "low",
            "OTK check before pasting prompts into Google Flow",
        )
        print(f"[{self._ts()}] [OTK {self.decision_gate.model}] is_google_flow={booleans['is_google_flow']} (p={probs['is_google_flow']})", flush=True)
        return booleans["is_google_flow"], probs

    async def _tool_paste_prompt_file(self, press_enter: bool = True) -> dict[str, Any]:
        payload_path = Path(self.args.payload_file)
        if not payload_path.exists():
            return {"ok": False, "error": f"Payload file not found: {payload_path}"}

        ok_flow, probs = await self._otk_verify_google_flow()
        if not ok_flow:
            return {
                "ok": False,
                "error": "OTK_BLOCKED: Google Flow is NOT open on screen! Focus the Chrome browser first before pasting.",
                "otk_probs": probs,
            }

        text = payload_path.read_text(encoding="utf-8").strip()
        res = await asyncio.to_thread(self.executor.type_text, text, press_enter)
        res["otk_probs"] = probs
        res["payload_file"] = payload_path.name
        return res

    async def _tool_wait_until_generated(self, expected_count: int = 5, max_wait_s: int = 130) -> dict[str, Any]:
        max_wait_s = max(15, min(180, int(max_wait_s or 130)))
        expected_count = max(1, min(20, int(expected_count or 5)))
        t0 = time.monotonic()
        dec_name = self.decision_gate.model if self.decision_gate else DEFAULT_DECISION_MODEL
        print(f"[{self._ts()}] [OTK WAIT] Жду генерацию {expected_count} картинок (проверка через {dec_name} каждые 6с, макс {max_wait_s}с)...", flush=True)

        # Initial settle so Flow starts generating
        for _ in range(12):
            if self.stop_event.is_set() or self.kill_switch.triggered.is_set():
                return {"ok": False, "error": "aborted_by_user"}
            await asyncio.sleep(1.0)

        ready_streak = 0
        polls = 0
        last_probs: dict[str, float] = {}
        while (time.monotonic() - t0) < max_wait_s:
            if self.stop_event.is_set() or self.kill_switch.triggered.is_set():
                return {"ok": False, "error": "aborted_by_user"}

            jpeg, _ = await asyncio.to_thread(self.capturer.capture_jpeg, True, 0.0, False)
            assert jpeg is not None
            polls += 1

            if self.decision_gate:
                booleans, probs = await asyncio.to_thread(
                    self.decision_gate.check,
                    jpeg,
                    {
                        "still_generating": (
                            "Are there any active loading spinners, blurred loading tiles, progress bars, "
                            "or text saying 'Generating'/'Creating'/'Working'/'В процессе' indicating "
                            "that image generation is still running?"
                        ),
                        "images_ready": (
                            f"Are at least {expected_count} completed, sharp, finished generated images "
                            "clearly visible on the workspace right now?"
                        ),
                    },
                    0.60,
                    "medium",
                    f"Generation poll #{polls}",
                )
                last_probs = probs
                elapsed = round(time.monotonic() - t0, 1)
                print(
                    f"[{self._ts()}] [OTK poll #{polls} +{elapsed}s] "
                    f"still_generating={probs['still_generating']:.2f}, images_ready={probs['images_ready']:.2f}",
                    flush=True,
                )
                if probs["images_ready"] >= 0.65 and probs["still_generating"] < 0.45:
                    ready_streak += 1
                    if ready_streak >= 1:
                        return {
                            "ok": True,
                            "status": "all_images_ready",
                            "waited_s": elapsed,
                            "polls": polls,
                            "otk_probs": last_probs,
                        }
                else:
                    ready_streak = 0

            for _ in range(6):
                if self.stop_event.is_set() or self.kill_switch.triggered.is_set():
                    return {"ok": False, "error": "aborted_by_user"}
                await asyncio.sleep(1.0)

        return {
            "ok": True,
            "status": "timeout_check_screen_now",
            "waited_s": round(time.monotonic() - t0, 1),
            "polls": polls,
            "otk_probs": last_probs,
        }

    def _check_viewport_y(self, gy: int) -> dict[str, Any] | None:
        if self.args.min_y > 0 and gy < self.args.min_y:
            return {
                "ok": False,
                "blocked": True,
                "error": (
                    f"BLOCKED (y={gy} < {self.args.min_y}): Это верхняя панель вкладок/закладок Chrome! "
                    f"НЕ выходи со страницы — работай только внутри рабочей области (y >= {self.args.min_y})."
                ),
            }
        if self.args.max_y > 0 and gy > self.args.max_y:
            return {
                "ok": False,
                "blocked": True,
                "error": (
                    f"BLOCKED (y={gy} > {self.args.max_y}): Это панель задач Windows внизу экрана! "
                    f"НЕ кликай в панель задач — целевой элемент находится ВЫШЕ (y <= {self.args.max_y})."
                ),
            }
        return None

    async def _check_safety_guard(self, name: str, short_args: dict[str, Any]) -> dict[str, Any] | None:
        if not self.args.safety_guard or not self.decision_gate:
            return None
        if name not in {"click", "press_key", "type_text"}:
            return None
        if name == "press_key" and "enter" not in str(short_args.get("combo", "")).lower():
            return None
        if name == "type_text" and not short_args.get("press_enter"):
            return None
        jpeg, _ = await asyncio.to_thread(self.capturer.capture_jpeg, True, 0.0, False)
        assert jpeg is not None
        try:
            risk = await asyncio.to_thread(
                self.decision_gate.assess_safety_risk,
                jpeg,
                f"{name}({short_args})",
                "low",
            )
            if risk.get("blocked"):
                self.safety_blocks += 1
                print(
                    f"[{self._ts()}] [SAFETY GUARD BLOCKED] {risk['risk_category']} "
                    f"(conf={risk['risk_conf']}, confirm_p={risk['confirm_prob']})",
                    flush=True,
                )
                self._log_event("safety_guard_block", risk)
                return {
                    "ok": False,
                    "blocked": True,
                    "safety_risk": risk,
                    "error": (
                        f"SAFETY_GUARD_BLOCKED ({risk['risk_category']}, conf={risk['risk_conf']}): "
                        "Обнаружено потенциально необратимое действие (оплата/удаление/пароли/система). "
                        "Вызови ask_user для подтверждения пользователя!"
                    ),
                }
        except Exception as exc:
            print(f"[{self._ts()}] [SAFETY GUARD WARN] {exc}", flush=True)
        return None

    async def _execute_call(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        if self.kill_switch.triggered.is_set() or self.stop_event.is_set():
            return {"ok": False, "error": "aborted_by_user"}

        latency = round(time.monotonic() - self.t_last_model_input, 2)
        mode_tag = "DRY-RUN" if self.executor.dry_run else "LIVE"
        short_args = {
            k: (v[:120] + f"... ({len(v)} chars)" if isinstance(v, str) and len(v) > 125 else v)
            for k, v in args.items()
        }
        log_args = {
            k: (v[:1500] + f"... ({len(v)} chars)" if isinstance(v, str) and len(v) > 1500 else v)
            for k, v in args.items()
        }
        print(f"[{self._ts()}] [{mode_tag}] (lat {latency:.2f}s) -> {name}({short_args})", flush=True)

        safety_res = await self._check_safety_guard(name, short_args)
        if safety_res is not None:
            return safety_res

        if name == "focus_window":
            q = args.get("query")
            if not q:
                return {"ok": False, "error": "Missing required argument 'query'"}
            res = await asyncio.to_thread(focus_window_by_query, str(q))
        elif name == "exit_zoom":
            self.active_zoom_box = None
            res = {"ok": True, "zoom": "exited_to_fullscreen"}
        elif name == "click":
            rx = args.get("x", args.get("x1"))
            ry = args.get("y", args.get("y1"))
            if rx is None or ry is None:
                return {"ok": False, "error": "Missing required arguments 'x' and 'y'"}
            gx, gy = self._map_zoom_xy(rx, ry)
            args["x"], args["y"] = gx, gy
            blocked = self._check_viewport_y(gy)
            if blocked is not None:
                self._log_event("guardrail_block", {"tool": name, "x": gx, "y": gy})
                return blocked
            res = await asyncio.to_thread(
                self.executor.click,
                gx,
                gy,
                args.get("button", "left"),
                args.get("clicks", 1),
            )
        elif name == "paste_prompt_file":
            res = await self._tool_paste_prompt_file(bool(args.get("press_enter", True)))
        elif name == "wait_until_generated":
            res = await self._tool_wait_until_generated(
                int(args.get("expected_count", 5)),
                int(args.get("max_wait_s", 130)),
            )
        elif name == "type_text":
            if "text" not in args:
                return {"ok": False, "error": "Missing required argument 'text'"}
            res = await asyncio.to_thread(
                self.executor.type_text,
                str(args["text"]),
                bool(args.get("press_enter", False)),
            )
        elif name == "press_key":
            combo = str(args.get("combo", "")).strip()
            if not combo:
                return {"ok": False, "error": "Missing required argument 'combo'"}
            if "esc" in combo.lower():
                self.kill_switch.suppress_for(0.30)
            res = await asyncio.to_thread(self.executor.press_key, combo)
        elif name == "scroll":
            if "x" not in args or "y" not in args or "dy" not in args:
                return {"ok": False, "error": "Missing required arguments 'x', 'y', 'dy'"}
            gx, gy = self._map_zoom_xy(args["x"], args["y"])
            if self.args.min_y > 0:
                gy = max(self.args.min_y, gy)
            if self.args.max_y > 0:
                gy = min(self.args.max_y, gy)
            args["x"], args["y"] = gx, gy
            res = await asyncio.to_thread(
                self.executor.scroll, gx, gy, int(args["dy"])
            )
        elif name == "drag":
            rx1 = args.get("x1", args.get("x"))
            ry1 = args.get("y1", args.get("y"))
            rx2 = args.get("x2")
            ry2 = args.get("y2")
            if rx1 is None or ry1 is None or rx2 is None or ry2 is None:
                return {"ok": False, "error": "Missing required arguments 'x1', 'y1', 'x2', 'y2'"}
            gx1, gy1 = self._map_zoom_xy(rx1, ry1)
            gx2, gy2 = self._map_zoom_xy(rx2, ry2)
            args["x1"], args["y1"], args["x2"], args["y2"] = gx1, gy1, gx2, gy2
            blocked = self._check_viewport_y(gy1) or self._check_viewport_y(gy2)
            if blocked is not None:
                self._log_event("guardrail_block", {"tool": name, "x1": gx1, "y1": gy1, "x2": gx2, "y2": gy2})
                return blocked
            res = await asyncio.to_thread(
                self.executor.drag, gx1, gy1, gx2, gy2
            )
        elif name == "wait":
            res = await asyncio.to_thread(self.executor.wait, args.get("ms", 3000))
        elif name == "ask_user":
            self.task_active = False
            print(f"\n[ВОПРОС АГЕНТА] {args.get('question', '')}", flush=True)
            self._log_event("ask_user", {"question": args.get("question", ""), "latency_s": latency})
            if self.args.once:
                self.stop_event.set()
            return {"ok": True, "status": "waiting_for_user_reply"}
        elif name == "done":
            summary = str(args.get("summary", ""))
            if (
                not self.args.no_verify_done
                and self.decision_gate is not None
                and self.done_rejects < 3
                and self.current_task_text
            ):
                jpeg, _ = await asyncio.to_thread(self.capturer.capture_jpeg, True, 0.0, False)
                assert jpeg is not None
                ok_done = False
                prob = 0.0
                otk_detail: dict[str, Any] = {}
                for attempt in range(2):
                    try:
                        otk_detail = await asyncio.to_thread(
                            self.decision_gate.verify_done,
                            jpeg,
                            self.current_task_text,
                            summary,
                            "medium",
                        )
                        ok_done = bool(otk_detail.get("completed", False))
                        prob = float(otk_detail.get("prob", 0.0))
                        print(
                            f"[{self._ts()}] [OTK {self.decision_gate.model} DONE CHECK {otk_detail.get('latency_s', 0)}s] "
                            f"completed={ok_done} (p={prob}, phase={otk_detail.get('phase')}@{otk_detail.get('phase_conf')}, "
                            f"score={otk_detail.get('score')})",
                            flush=True,
                        )
                        self._log_event("otk_done_check", {**otk_detail, "summary": summary})
                        break
                    except Exception as exc:
                        print(f"[{self._ts()}] [OTK DONE WARN attempt={attempt + 1}] {exc}", flush=True)
                        if attempt == 0:
                            await asyncio.sleep(0.5)
                        else:
                            ok_done = self.done_rejects >= 2
                            prob = 0.0

                if not ok_done:
                    self.done_rejects += 1
                    phase = otk_detail.get("phase", "mid_task")
                    if self.compacts_done < self.args.max_compacts:
                        print(
                            f"[{self._ts()}] [AUTO-COMPACT DONE-REJECT #{self.compacts_done + 1}] "
                            f"ОТК отклонил done() (phase={phase}, p={prob}) -> перезапускаю свежую сессию!",
                            flush=True,
                        )
                        self._log_event("auto_compact", {"reason": "otk_done_reject", "prob": prob, "phase": phase})
                        self.pending_handoff_note = (
                            f"ОТК Decision-2 отклонил done() (p={prob}, phase={phase}): задача ЕЩЁ НЕ ЗАВЕРШЕНА "
                            "(открыт следующий трек/этап или осталась подцель)! "
                            "Внимательно прочитай верхнюю инструкцию на текущем экране и выполняй её."
                        )
                        self.compact_event.set()
                    return {
                        "ok": False,
                        "rejected": True,
                        "otk_prob": prob,
                        "otk_phase": phase,
                        "error": (
                            f"DONE_REJECTED (Decision-2 p={prob}, phase={phase}): Задача НЕ завершена! "
                            "Не останавливайся — внимательно прочитай верхнюю инструкцию на текущем экране и продолжай."
                        ),
                    }

            self.task_active = False
            print(
                f"\n[ГОТОВО] {summary} (шагов: {self.actions_done}, кадров: {self.frames_sent}, компактов: {self.compacts_done})\n",
                flush=True,
            )
            self._log_event("done", {"summary": summary, "latency_s": latency})
            if self.args.once:
                self.stop_event.set()
            return {"ok": True, "status": "completed"}
        else:
            return {"ok": False, "error": f"Unknown tool {name}"}

        self.actions_done += 1
        self.session_actions += 1
        digest_item = f"{name}({short_args})"
        self.action_digest.append(digest_item)
        if len(self.action_digest) > 10:
            self.action_digest = self.action_digest[-10:]
        self._log_event(
            "action",
            {"step": self.actions_done, "tool": name, "args": log_args, "result": res, "latency_s": latency},
        )
        return res

    async def _receive_loop(self, session: Any) -> None:
        transcript_buf: list[str] = []
        idle_nudges = 0
        while not self.stop_event.is_set() and not self.compact_event.is_set():
            try:
                got_tool_in_turn = False
                recv_iter = session.receive().__aiter__()
                while not self.stop_event.is_set() and not self.compact_event.is_set():
                    try:
                        message = await recv_iter.__anext__()
                    except StopAsyncIteration:
                        break

                    if self.stop_event.is_set() or self.compact_event.is_set():
                        return

                    if getattr(message, "go_away", None) is not None:
                        print(f"[{self._ts()}] [GO_AWAY] Сервер попросил переподключиться -> автокомпакт!", flush=True)
                        self._log_event("auto_compact", {"reason": "server_go_away"})
                        self.pending_handoff_note = (
                            "Сервер инициировал плановое переподключение WebSocket. "
                            "Посмотри на свежий экран и сразу продолжай выполнение задачи."
                        )
                        self.compact_event.set()
                        return

                    um = getattr(message, "usage_metadata", None)
                    if um is not None:
                        ud = _usage_to_dict(um)
                        if ud:
                            self.last_usage = ud
                            self.usage_samples.append({"t": self._elapsed(), **ud})

                    sc = getattr(message, "server_content", None)
                    if sc:
                        out_tr = getattr(sc, "output_transcription", None)
                        if out_tr and getattr(out_tr, "text", None):
                            transcript_buf.append(out_tr.text)
                        if getattr(sc, "turn_complete", False) and transcript_buf:
                            text = "".join(transcript_buf).strip()
                            transcript_buf.clear()
                            if text:
                                print(f"[{self._ts()}] [Gemini] {text}", flush=True)
                                self._log_event("transcript", {"text": text})

                    tc = getattr(message, "tool_call", None)
                    if tc and getattr(tc, "function_calls", None):
                        got_tool_in_turn = True
                        idle_nudges = 0
                        if transcript_buf:
                            text = "".join(transcript_buf).strip()
                            transcript_buf.clear()
                            if text:
                                print(f"[{self._ts()}] [Gemini] {text}", flush=True)
                                self._log_event("transcript", {"text": text})

                        # Ultra-low-latency burst coalesce (35ms peek for split NON_BLOCKING packets)
                        merged_calls = list(tc.function_calls)
                        if self.is_non_blocking:
                            drain_deadline = time.monotonic() + 0.035
                            while time.monotonic() < drain_deadline:
                                rem = max(0.008, drain_deadline - time.monotonic())
                                try:
                                    nxt = await asyncio.wait_for(recv_iter.__anext__(), timeout=rem)
                                except (asyncio.TimeoutError, StopAsyncIteration):
                                    break
                                nxt_um = getattr(nxt, "usage_metadata", None)
                                if nxt_um is not None:
                                    ud2 = _usage_to_dict(nxt_um)
                                    if ud2:
                                        self.last_usage = ud2
                                        self.usage_samples.append({"t": self._elapsed(), **ud2})
                                nxt_tc = getattr(nxt, "tool_call", None)
                                if nxt_tc and getattr(nxt_tc, "function_calls", None):
                                    merged_calls.extend(nxt_tc.function_calls)
                                    drain_deadline = time.monotonic() + 0.035
                                nxt_sc = getattr(nxt, "server_content", None)
                                if nxt_sc and getattr(nxt_sc, "turn_complete", False):
                                    break

                        self.in_tool_call = True
                        responses: list[types.FunctionResponse] = []
                        need_fresh_frame = False
                        last_tool_name = "act"
                        last_tool_args: dict[str, Any] = {}
                        batch_tools: list[str] = []
                        last_res_summary = ""
                        extra_hint = ""
                        batch_aborted = False
                        try:
                            call_count = len(merged_calls)
                            for idx, fc in enumerate(merged_calls):
                                if batch_aborted or self.compact_event.is_set() or self.stop_event.is_set():
                                    responses.append(
                                        types.FunctionResponse(
                                            id=fc.id,
                                            name=fc.name,
                                            response={"ok": False, "skipped": True, "reason": "aborted_after_prior_call"},
                                        )
                                    )
                                    continue

                                if idx > 0:
                                    await asyncio.sleep(0.06)
                                fn_args = dict(fc.args or {})
                                last_tool_name = fc.name
                                last_tool_args = fn_args
                                batch_tools.append(fc.name)
                                try:
                                    result = await self._execute_call(fc.name, fn_args)
                                except Exception as exc:
                                    result = {"ok": False, "error": str(exc)}
                                    print(f"[{self._ts()}] [ERROR] {fc.name}: {exc}", flush=True)
                                    self._log_event("error", {"tool": fc.name, "error": str(exc)})
                                last_res_summary = (
                                    f"{fc.name} -> {result}"
                                    if call_count == 1
                                    else f"batch({call_count}) last={fc.name} -> {result}"
                                )
                                if result.get("rejected"):
                                    need_fresh_frame = True
                                    batch_aborted = True
                                    extra_hint = f"\n[ОТК ОТКЛОНИЛ done()]: {result.get('error', '')}"
                                elif result.get("ok") is False:
                                    need_fresh_frame = True
                                    batch_aborted = True
                                    if result.get("blocked"):
                                        extra_hint = f"\n[ОГРАНИЧЕНИЕ]: {result.get('error', '')}"
                                elif fc.name in {
                                    "focus_window",
                                    "exit_zoom",
                                    "click",
                                    "paste_prompt_file",
                                    "wait_until_generated",
                                    "type_text",
                                    "press_key",
                                    "scroll",
                                    "drag",
                                    "wait",
                                }:
                                    need_fresh_frame = True
                                responses.append(
                                    types.FunctionResponse(
                                        id=fc.id,
                                        name=fc.name,
                                        response=result,
                                    )
                                )

                            self.active_zoom_box = None

                            if need_fresh_frame and self.task_active and not self.stop_event.is_set() and not self.compact_event.is_set():
                                # v4-Turbo fast settle (0.12s click / 0.16s drag / 0.06s wait)
                                settle = (
                                    0.06
                                    if last_tool_name in {"wait", "wait_until_generated", "done", "exit_zoom"}
                                    else (0.16 if last_tool_name == "drag" else 0.12)
                                )
                                await asyncio.sleep(settle)
                                tag = f"after_{self.actions_done:02d}_{last_tool_name}"
                                jpeg, g_diff, l_diff = await self._capture_frame(tag=tag)
                                send_jpeg = jpeg
                                if not extra_hint:
                                    extra_hint, zoom_jpeg, zoom_box = await self._check_stuck_and_advise(
                                        jpeg,
                                        g_diff,
                                        l_diff,
                                        last_tool_name,
                                        last_tool_args,
                                        batch_tools=batch_tools,
                                    )
                                    if self.compact_event.is_set():
                                        return
                                    if zoom_jpeg is not None and zoom_box is not None:
                                        send_jpeg = zoom_jpeg
                                        self.active_zoom_box = zoom_box
                                        self.zoom_armed_at = time.monotonic()
                                if self.is_non_blocking:
                                    for resp in responses:
                                        resp.scheduling = types.FunctionResponseScheduling.SILENT
                                await session.send_tool_response(function_responses=responses)
                                frame_label = f"Свежий ПОЛНОЭКРАННЫЙ кадр после {last_res_summary}."
                                await self._send_frame_turn(
                                    session,
                                    text=(
                                        f"{frame_label} "
                                        "Посмотри внимательно и сразу вызови следующий инструмент (или done, если вся задача полностью завершена)."
                                        + extra_hint
                                    ),
                                    tag=tag,
                                    precaptured_jpeg=send_jpeg,
                                )
                            elif not self.compact_event.is_set():
                                await session.send_tool_response(function_responses=responses)
                        finally:
                            self.in_tool_call = False

                # If model completed a turn with speech only (no tool call) while task is active, nudge quickly
                if not got_tool_in_turn and self.task_active and not self.stop_event.is_set() and not self.compact_event.is_set():
                    idle_nudges += 1
                    if idle_nudges <= 4:
                        await asyncio.sleep(0.15)
                        await self._send_frame_turn(
                            session,
                            text="НЕ говори без действия — немедленно вызови нужный инструмент по этому свежему кадру (или done, если задача завершена).",
                            tag=f"nudge_{idle_nudges}",
                        )
            except asyncio.CancelledError:
                return
            except Exception as exc:
                if not self.stop_event.is_set():
                    print(f"\n[SESSION ERROR] {exc}", flush=True)
                    self._log_event("session_error", {"error": str(exc)})
                    if self.task_active and self.compacts_done < self.args.max_compacts:
                        self.pending_handoff_note = (
                            f"WebSocket-сессия оборвалась ({type(exc).__name__}) и переподключена заново. "
                            "Посмотри на свежий экран и продолжай выполнение задачи."
                        )
                        self.compact_event.set()
                        return
                    self.stop_event.set()
                return

    async def _console_loop(self) -> None:
        while not self.stop_event.is_set():
            try:
                line = await asyncio.to_thread(input, "Задача (или /live /dry /snap /quit) > ")
            except (EOFError, KeyboardInterrupt):
                self.stop_event.set()
                return
            cmd = line.strip()
            if not cmd:
                continue
            if cmd == "/quit":
                self.stop_event.set()
                return
            if cmd == "/live":
                self.executor.dry_run = False
                print("[MODE] LIVE", flush=True)
                continue
            if cmd == "/dry":
                self.executor.dry_run = True
                print("[MODE] DRY-RUN", flush=True)
                continue
            if cmd == "/snap":
                jpeg, g_diff, l_diff = await self._capture_frame(tag="manual_snap")
                out = (self.run_dir or Path(".")) / "manual_snap.jpg"
                await asyncio.to_thread(out.write_bytes, jpeg)
                print(f"[SNAP] Saved {out.resolve()} ({len(jpeg)//1024} KB, diff={g_diff:.1f})", flush=True)
                continue
            sess = getattr(self, "_active_session", None)
            if sess is not None:
                await self._send_task(sess, cmd)
            else:
                print("[WARN] Сессия переподключается, повтори команду через секунду.", flush=True)

    async def _send_task(self, session: Any, text: str) -> None:
        self.t_task_start = time.monotonic()
        self.t_last_model_input = time.monotonic()
        self.current_task_text = text
        self.stale_streak = 0
        self.recovery_stage = 0
        self.done_rejects = 0
        self.consecutive_stuck_compacts = 0
        self.session_actions = 0
        self.last_advisor_step = -99
        self.recent_actions.clear()
        self.dead_clicks.clear()
        self.recent_twin_advice.clear()
        self.action_digest.clear()
        self.task_active = True
        preview = text[:120].replace("\n", " ") + ("..." if len(text) > 120 else "")
        print(f"\n[{self._ts()}] [ЗАДАЧА] {preview}", flush=True)
        self._log_event("task_start", {"chars": len(text), "preview": preview})
        await self._send_frame_turn(session, text=text, tag="start")

    def _save_summary(self) -> None:
        dec_stats = {}
        if self.decision_gate:
            dec_stats = {
                "model": self.decision_gate.model,
                "calls": self.decision_gate.calls_count,
                "total_tokens": self.decision_gate.total_tokens,
                "total_latency_s": self.decision_gate.total_latency_s,
                "history": self.decision_gate.history,
            }
        twin_stats = self.twin_advisor.stats() if self.twin_advisor else {}
        adv_stats = {}
        if self.advisor:
            adv_stats = {
                "calls": self.advisor.calls_count,
                "success": self.advisor.success_count,
                "total_latency_s": self.advisor.total_latency_s,
                "history": self.advisor.history,
            }
        summary = {
            "version": "8.2-turbo",
            "model": self.args.model,
            "decision_model": self.args.decision_model,
            "resolution": self.args.resolution,
            "duration_s": round(time.monotonic() - self.t_session_start, 2),
            "frames_sent": self.frames_sent,
            "frame_kb_sent": round(self.frame_bytes_sent / 1024.0, 1),
            "actions_done": self.actions_done,
            "compacts_done": self.compacts_done,
            "decision_triage_calls": self.decision_triage_calls,
            "decision_fast_saves": self.decision_fast_saves,
            "safety_blocks": self.safety_blocks,
            "done_rejects": self.done_rejects,
            "kill_switch_triggered": self.kill_switch.triggered.is_set(),
            "last_usage_metadata": self.last_usage,
            "usage_samples_count": len(self.usage_samples),
            "decision_gate": {k: v for k, v in dec_stats.items() if k != "history"},
            "twin_advisor": {k: v for k, v in twin_stats.items() if k != "history"},
            "advisor": {k: v for k, v in adv_stats.items() if k != "history"},
            "decision_gate_history": dec_stats.get("history", []),
            "twin_advisor_history": twin_stats.get("history", []),
            "advisor_history": adv_stats.get("history", []),
            "usage_samples": self.usage_samples,
            "events": self.events_log,
        }
        print("\n=== RUN SUMMARY ===", flush=True)
        print(
            json.dumps(
                {k: v for k, v in summary.items() if k not in {"events", "usage_samples", "decision_gate_history", "twin_advisor_history", "advisor_history"}},
                ensure_ascii=False,
                indent=2,
            ),
            flush=True,
        )
        if self.run_dir:
            out = self.run_dir / "summary.json"
            out.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"[SAVED] Полный отчёт: {out.resolve()}", flush=True)

    def _launch_open_url(self) -> None:
        import webbrowser

        print(f"[OPEN URL] {self.args.open_url}", flush=True)
        chrome_candidates = [
            Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        ]
        chrome_exe = next((p for p in chrome_candidates if p.exists()), None)
        if chrome_exe is not None and self.args.app_window:
            self._app_profile_dir = tempfile.mkdtemp(prefix="lsa_chrome_")
            cmd = [
                str(chrome_exe),
                f"--user-data-dir={self._app_profile_dir}",
                "--no-first-run",
                "--no-default-browser-check",
                "--start-maximized",
                f"--app={self.args.open_url}",
            ]
            self._app_proc = subprocess.Popen(cmd)
        elif chrome_exe is not None:
            subprocess.Popen([str(chrome_exe), self.args.open_url])
        else:
            webbrowser.open_new_tab(self.args.open_url)

    async def run(self) -> None:
        self.loop = asyncio.get_running_loop()
        api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
        if not api_key:
            print("ОШИБКА: не найден GEMINI_API_KEY.", file=sys.stderr)
            sys.exit(1)

        self.decision_gate = Decision2Engine(api_key=api_key, model=self.args.decision_model)
        self.twin_advisor = LiveTwinAdvisor(api_key=api_key, model=self.args.model) if not self.args.no_twin else None
        self.advisor = ScreenAdvisor(api_key=api_key) if (self.args.with_advisor and ScreenAdvisor is not None) else None

        if self.args.open_url:
            self._launch_open_url()
            await asyncio.sleep(2.0 if self.args.app_window else 1.5)

        if self.args.focus_window:
            fres: dict[str, Any] = {"ok": False}
            retries = 10 if self.args.open_url else 1
            for _ in range(retries):
                fres = focus_window_by_query(self.args.focus_window, maximize=self.args.maximize)
                if fres.get("ok"):
                    break
                await asyncio.sleep(0.5)
            print(f"[FOCUS] {fres}", flush=True)
            self._log_event("auto_focus", fres)

        model = self.args.model
        need_non_blocking = ("gemini-4-live" in model) or ("extended-thinking" in model)
        self.is_non_blocking = need_non_blocking
        behavior = "NON_BLOCKING" if need_non_blocking else "BLOCKING"

        sys_prompt = SYSTEM_PROMPT

        res_enum = (
            types.MediaResolution.MEDIA_RESOLUTION_HIGH
            if self.args.resolution == "high"
            else types.MediaResolution.MEDIA_RESOLUTION_MEDIUM
        )
        trig_tok = 9000 if self.args.resolution == "high" else 8000
        targ_tok = 4500 if self.args.resolution == "high" else 4000
        config_kwargs: dict[str, Any] = dict(
            response_modalities=[types.Modality.AUDIO],
            media_resolution=res_enum,
            system_instruction=types.Content(parts=[types.Part(text=sys_prompt)]),
            tools=build_tools(
                behavior,
                enable_flow_tools=bool(self.args.flow_tools),
            ),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            context_window_compression=types.ContextWindowCompressionConfig(
                trigger_tokens=trig_tok,
                sliding_window=types.SlidingWindow(target_tokens=targ_tok),
            ),
            session_resumption=types.SessionResumptionConfig(),
        )
        if self.args.thinking_level:
            config_kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_level=self.args.thinking_level
            )

        config = types.LiveConnectConfig(**config_kwargs)
        client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})

        mode_name = "LIVE (РЕАЛЬНЫЕ КЛИКИ!)" if not self.executor.dry_run else "DRY-RUN"
        m = self.capturer.monitor
        print("=" * 72)
        print(
            f"Live Screen Agent v8.2 Turbo | {model} ({self.args.resolution.upper()}, {behavior}) "
            f"+ {self.args.decision_model} OTK + Dual-Live:HIGH"
        )
        print(
            f"Монитор #{m.index}: {m.width}x{m.height} | Режим: {mode_name} | "
            f"SafetyGuard: {'ON' if self.args.safety_guard else 'OFF'}"
        )
        print("Аварийная остановка в любой момент: нажми ESC ДВАЖДЫ быстро")
        print("=" * 72)

        self.kill_switch.start()
        watchdog_task = asyncio.create_task(self._watchdog_loop(), name="watchdog")
        console_task = (
            asyncio.create_task(self._console_loop(), name="console")
            if not self.args.once
            else None
        )
        initial_task = self.args.task
        if not initial_task and self.args.task_file:
            initial_task = Path(self.args.task_file).read_text(encoding="utf-8").strip()

        session_num = 0
        try:
            while not self.stop_event.is_set() and not self.kill_switch.triggered.is_set():
                session_num += 1
                self.compact_event.clear()
                self.session_actions = 0
                self.active_zoom_box = None
                self.stale_streak = 0
                if session_num > 1:
                    self.recent_actions.clear()

                connected = False
                for attempt in range(3):
                    if self.stop_event.is_set() or self.kill_switch.triggered.is_set():
                        break
                    try:
                        async with client.aio.live.connect(model=model, config=config) as session:
                            connected = True
                            self._active_session = session
                            if session_num == 1:
                                print("[CONNECTED] WebSocket открыт!\n", flush=True)
                            else:
                                self.compacts_done += 1
                                print(
                                    f"\n[{self._ts()}] [CONNECTED FRESH SESSION #{session_num} | компакт #{self.compacts_done}] "
                                    "0 токенов истории!\n",
                                    flush=True,
                                )

                            recv_task = asyncio.create_task(self._receive_loop(session), name=f"receive_{session_num}")

                            if session_num == 1 and initial_task:
                                if self.args.delay > 0:
                                    print(f"Старт через {self.args.delay}с...", flush=True)
                                    await asyncio.sleep(self.args.delay)
                                await self._send_task(session, initial_task)
                            elif session_num > 1 and self.current_task_text:
                                # Capture fresh frame first so we detect if screen transitioned during compact!
                                fresh_jpeg, h_gdiff, h_ldiff = await self._capture_frame(tag=f"compact_{self.compacts_done}")
                                handoff_note = self.pending_handoff_note
                                if h_gdiff >= 2.0:
                                    # Screen already transitioned (e.g., next track loaded during twin consult)!
                                    self.consecutive_stuck_compacts = 0
                                    self.dead_clicks.clear()
                                    self.recent_twin_advice.clear()
                                    handoff_note = (
                                        "Экран уже перешёл на новый этап/трек во время автокомпакта! "
                                        "Игнорируй старые ошибки прошлого экрана, прочитай новую верхнюю инструкцию и действуй."
                                    )
                                    print(
                                        f"[{self._ts()}] [HANDOFF RESET] Обнаружена смена экрана (diff={h_gdiff:.1f}) -> "
                                        "сбросил счётчик застоев и старую подсказку!",
                                        flush=True,
                                    )
                                recent_str = "\n".join(f"- {item}" for item in self.action_digest[-6:]) or "(нет)"
                                handoff_prompt = (
                                    f"[АВТОКОМПАКТ #{self.compacts_done} — ЧИСТАЯ СЕССИЯ, 0 ТОКЕНОВ ИСТОРИИ]\n"
                                    f"Исходная задача:\n{self.current_task_text}\n\n"
                                    f"Последние шаги прошлой сессии:\n{recent_str}\n\n"
                                    f"ДИРЕКТИВА ПРОДОЛЖЕНИЯ:\n{handoff_note}\n\n"
                                    "Посмотри на свежий скриншот текущего состояния экрана и СРАЗУ вызови нужный инструмент!"
                                )
                                self.pending_handoff_note = ""
                                self.task_active = True
                                self.t_last_model_input = time.monotonic()
                                await self._send_frame_turn(
                                    session,
                                    text=handoff_prompt,
                                    tag=f"compact_{self.compacts_done}",
                                    precaptured_jpeg=fresh_jpeg,
                                )

                            stop_wait = asyncio.create_task(self.stop_event.wait())
                            compact_wait = asyncio.create_task(self.compact_event.wait())
                            done_waits, pending_waits = await asyncio.wait(
                                [stop_wait, compact_wait], return_when=asyncio.FIRST_COMPLETED
                            )
                            for pw in pending_waits:
                                pw.cancel()
                            await asyncio.gather(*pending_waits, return_exceptions=True)

                            recv_task.cancel()
                            await asyncio.gather(recv_task, return_exceptions=True)
                            self._active_session = None
                        break
                    except Exception as exc:
                        print(f"[{self._ts()}] [CONNECT WARN attempt={attempt + 1}/3] {exc}", flush=True)
                        self._log_event("connect_retry", {"attempt": attempt + 1, "error": str(exc)})
                        if attempt < 2:
                            await asyncio.sleep(1.0 * (attempt + 1))

                if not connected or self.stop_event.is_set() or self.kill_switch.triggered.is_set():
                    break
        finally:
            watchdog_task.cancel()
            await asyncio.gather(watchdog_task, return_exceptions=True)
            if console_task is not None:
                console_task.cancel()
            self.kill_switch.close()
            self._save_summary()
            if self._app_proc is not None and self.args.close_app_on_exit:
                try:
                    self._app_proc.terminate()
                except Exception:
                    pass
            print("[EXIT] Сессия закрыта.", flush=True)


def run_offline_test(args: argparse.Namespace) -> None:
    import ctypes
    from win_control import INPUT

    if args.focus_window:
        print("[FOCUS]", focus_window_by_query(args.focus_window), flush=True)
        time.sleep(0.35)

    capturer = ScreenCapturer(
        monitor_index=args.monitor,
        max_width=args.max_width,
        jpeg_quality=args.quality,
        draw_grid=not args.no_grid,
    )
    executor = WinExecutor(capturer.monitor, capturer, dry_run=True)
    if not args.no_grid:
        capturer.set_last_click(500, 500)
    jpeg, diff = capturer.capture_jpeg(force=True)
    assert jpeg is not None and len(jpeg) > 1000
    print(f"[OK] sizeof(INPUT) = {ctypes.sizeof(INPUT)} bytes")
    print(f"[OK] Monitor #{capturer.monitor.index}: {capturer.monitor.width}x{capturer.monitor.height}")
    print(f"[OK] norm(500, 500) -> {executor.norm_to_screen_px(500, 500)}")
    print(f"[OK] Frame captured: {len(jpeg)//1024} KB (diff={diff:.1f})")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Live Screen Agent v8.0 — Gemini 4 Live + Gemini Decision 2 + Dual-Live Twin")
    p.add_argument("--task", type=str, default="")
    p.add_argument("--task-file", type=str, default="")
    p.add_argument("--payload-file", type=str, default="batch_5_payload.txt", help="Prompt file used by paste_prompt_file()")
    p.add_argument("--open-url", type=str, default="", help="Open URL in Chrome/default browser before starting")
    p.add_argument("--app-window", action="store_true", help="Open --open-url in a clean isolated Chrome --app window (no personal tabs/bookmarks)")
    p.add_argument("--close-app-on-exit", action="store_true", help="Terminate the isolated Chrome --app process on exit")
    p.add_argument("--focus-window", type=str, default="", help="Auto-focus window matching query before start")
    p.add_argument("--maximize", action="store_true", help="Maximize the focused window on start")
    p.add_argument("--flow-tools", action="store_true", help="Enable Google Flow specific tools")
    p.add_argument("--decision-model", type=str, default=DEFAULT_DECISION_MODEL, help="Gemini Decisions API model (default: gemini-decision-2)")
    p.add_argument("--decision-triage", action="store_true", help="Enable optional L1.5 Gemini Decision 2 stuck triage (off by default for Turbo speed)")
    p.add_argument("--no-decision-triage", action="store_true", help="Deprecated alias (triage is off by default in Turbo v8.2)")
    p.add_argument("--safety-guard", action="store_true", help="Enable Skydive-style Gemini Decision 2 multimodal safety guardrail")
    p.add_argument("--no-verify-done", action="store_true", help="Disable OTK visual check on done()")
    p.add_argument("--no-twin", action="store_true", help="Disable Dual-Live gemini-4-live:HIGH fresh-eyes twin consultant")
    p.add_argument("--compact-every", type=int, default=36, help="Auto-compact: respawn fresh 0-token WebSocket every N actions (0 to disable)")
    p.add_argument("--max-compacts", type=int, default=20, help="Maximum auto-compact session respawns per run")
    p.add_argument("--with-advisor", action="store_true", help="Enable optional legacy Flash ScreenAdvisor fallback (off by default)")
    p.add_argument("--no-advisor", action="store_true", help="Deprecated no-op (advisor is off by default)")
    p.add_argument("--live", action="store_true")
    p.add_argument("--once", action="store_true")
    p.add_argument("--delay", type=float, default=1.0)
    p.add_argument("--max-seconds", type=float, default=280.0)
    p.add_argument("--model", type=str, default=DEFAULT_MODEL)
    p.add_argument("--thinking-level", type=str, default="", help="Optional thinking_level (leave empty for fast default)")
    p.add_argument("--monitor", type=int, default=1)
    p.add_argument("--fps", type=float, default=0.35)
    p.add_argument("--diff-threshold", type=float, default=5.0)
    p.add_argument("--max-width", type=int, default=1280)
    p.add_argument("--quality", type=int, default=75)
    p.add_argument("--resolution", choices=["medium", "high"], default="medium")
    p.add_argument("--no-grid", action="store_true")
    p.add_argument("--min-y", type=int, default=0, help="Guardrail: block clicks/drags with normalized y < min_y (e.g. 110 for Chrome tabs)")
    p.add_argument("--max-y", type=int, default=0, help="Guardrail: block clicks/drags with normalized y > max_y (e.g. 958 for Windows taskbar)")
    p.add_argument("--run-dir", type=str, default="")
    p.add_argument("--save-frames", action="store_true")
    p.add_argument("--verbose", action="store_true")
    p.add_argument("--test-capture", action="store_true")
    return p.parse_args()


def main() -> None:
    enable_dpi_awareness()
    load_dotenv(Path(__file__).resolve().parent / ".env")
    args = parse_args()
    if args.test_capture:
        run_offline_test(args)
        return
    agent = LiveScreenAgent(args)
    try:
        asyncio.run(agent.run())
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
