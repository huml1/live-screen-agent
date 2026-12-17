"""Fresh-eyes HIGH-resolution consultant powered by a short-lived concurrent gemini-4-live session.

Opens a zero-history WebSocket session on the same Free Tier API key, inspects a single
HIGH-resolution screenshot (1120 image tokens) with a structured NON_BLOCKING tool call
(`report_advice`), and closes immediately (~1.8-2.2s total, zero 503 Flash overload).
"""
from __future__ import annotations

import asyncio
import time
from typing import Any

from google import genai
from google.genai import types

TWIN_SYSTEM_PROMPT = """Ты — старший визуальный аналитик экрана (0..1000 x 0..1000) со СВЕЖИМ взглядом (без старой истории).
Твоя задача: мгновенно понять, почему основной быстрый агент застрял на этом экране, и дать ОДИН точный, безошибочный следующий шаг.

ПРАВИЛА:
1. НЕ говори вслух — СРАЗУ вызови инструмент report_advice(problem, next_step, x, y).
2. ПЕРВЫМ ДЕЛОМ проверь:
   - Есть ли красный/жёлтый тост или баннер ошибки (часто вверху по центру экрана)? Если есть — прочитай его ДОСЛОВНО и укажи, чего именно не хватает (кнопка «Применить», слайдер, чекбокс, другое поле, и т.д.).
   - Есть ли мешающий чат-виджет, куки-баннер или модальное окно, перекрывающее кнопку? Если да — дай точные координаты его крестика «×» или кнопки закрытия.
   - Не путает ли агент некликабельный индикатор прогресса (зелёные/серые галочки сверху справа) с реальной кнопкой действия?
   - Если нужного товара/строки нет в списке — проверь активную категорию или фильтр слева/сверху! Возможно, включена не та категория и нужно кликнуть по правильной категории.
   - Правильно ли введён текст/промокод/число (проверь посимвольно против верхней инструкции)?
3. Координаты (x, y) в report_advice должны указывать СТРОГО В ЦЕНТР нужной кнопки, поля, крестика или ползунка по глобальной сетке 0..1000 на этом скриншоте.
   - ДЛЯ ПОЛЗУНКА (slider): НЕ давай координату текущей ручки! Если нужно увеличить значение (например с 50% до 85%), дай координату ПРАВЕЕ на самой полосе ползунка (около 85% длины полосы), куда надо КЛИКНУТЬ!
   - ДЛЯ HTML5 CANVAS (таймлайн, узлы/порты, карта, график, цветовой круг): точно укажи координаты целевой точки/пина/свечи/порта на холсте, и если нужен drag(x1,y1,x2,y2), явно напиши начальную и конечную точки в next_step!
4. НИКОГДА не советуй нажимать «Пропустить трек / Пропустить этап», пока на экране виден понятный способ исправить ошибку и выполнить задачу!
"""


def _build_twin_tools() -> list[types.Tool]:
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name="report_advice",
                    description="Return fresh-eyes visual diagnosis and exact next screen target (0..1000).",
                    behavior="NON_BLOCKING",
                    parameters={
                        "type": "OBJECT",
                        "properties": {
                            "problem": {
                                "type": "STRING",
                                "description": "Short Russian description of what is wrong or blocking progress (quote any red error toast verbatim).",
                            },
                            "next_step": {
                                "type": "STRING",
                                "description": "Exact Russian instruction for the next action (e.g. 'Нажми кнопку Применить рядом с промокодом СКИДКА25').",
                            },
                            "action_type": {
                                "type": "STRING",
                                "description": "Recommended tool: click, drag, type, key, scroll, or wait.",
                            },
                            "x": {
                                "type": "INTEGER",
                                "description": "Exact normalized X coordinate (0..1000) of the target element center (or drag start X).",
                            },
                            "y": {
                                "type": "INTEGER",
                                "description": "Exact normalized Y coordinate (0..1000) of the target element center (or drag start Y).",
                            },
                            "x2": {
                                "type": "INTEGER",
                                "description": "Optional drag end X coordinate (0..1000) when action_type='drag'.",
                            },
                            "y2": {
                                "type": "INTEGER",
                                "description": "Optional drag end Y coordinate (0..1000) when action_type='drag'.",
                            },
                        },
                        "required": ["problem", "next_step", "x", "y"],
                    },
                )
            ]
        )
    ]


def _safe_coord(val: Any) -> int | None:
    if val is None:
        return None
    try:
        return max(0, min(1000, int(round(float(val)))))
    except (TypeError, ValueError):
        return None


class LiveTwinAdvisor:
    """Short-lived concurrent gemini-4-live HIGH-resolution fresh-eyes consultant."""

    def __init__(
        self,
        api_key: str,
        model: str = "gemini-4-live",
        timeout_s: float = 10.0,
    ) -> None:
        self.client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
        self.model = model
        self.timeout_s = timeout_s
        self.calls = 0
        self.success = 0
        self.total_latency_s = 0.0
        self.history: list[dict[str, Any]] = []

    async def diagnose_stuck(
        self,
        jpeg_bytes: bytes,
        task_text: str,
        recent_actions: list[dict[str, Any]],
        trigger_reason: str,
        decision_context: str = "",
        dead_clicks: list[tuple[int, int]] | None = None,
        previous_advice: list[str] | None = None,
    ) -> dict[str, Any]:
        self.calls += 1
        t0 = time.monotonic()
        recent_lines = "\n".join(
            f"- {a.get('tool')}({a.get('args')}) -> diff={a.get('diff')}, local={a.get('local_diff')}"
            for a in recent_actions[-5:]
        )
        dec_block = f"\nСигнал быстрого классификатора Decision-2:\n{decision_context}\n" if decision_context else ""
        dead_block = ""
        if dead_clicks:
            pts = ", ".join(f"({x},{y})" for x, y in dead_clicks[-6:])
            dead_block = (
                f"\nНЕРАБОЧИЕ ТОЧКИ (уже кликали, эффекта 0 — НЕ давай координаты в радиусе 30 от них! "
                f"Проверь оверлей/баннер/тост/другой контрол): [{pts}]\n"
            )
        prev_block = ""
        if previous_advice:
            prev_lines = "\n".join(f"- {p}" for p in previous_advice[-2:])
            prev_block = f"\nПредыдущие твои советы на этом же экране (НЕ повторяй их!):\n{prev_lines}\n"
        prompt = (
            f"Задача пользователя (кратко): {task_text[:450]}\n\n"
            f"Причина вызова свежего взгляда: {trigger_reason}\n"
            f"{dec_block}{dead_block}{prev_block}"
            f"Последние действия агента:\n{recent_lines}\n\n"
            "Посмотри на этот HIGH-кадр свежим взглядом и СРАЗУ вызови report_advice(problem, next_step, x, y)."
        )

        cfg = types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            media_resolution=types.MediaResolution.MEDIA_RESOLUTION_HIGH,
            tools=_build_twin_tools(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            system_instruction=types.Content(parts=[types.Part(text=TWIN_SYSTEM_PROMPT)]),
        )

        async def _query() -> dict[str, Any]:
            transcript_parts: list[str] = []
            async with self.client.aio.live.connect(model=self.model, config=cfg) as session:
                await session.send_client_content(
                    turns=types.Content(
                        role="user",
                        parts=[
                            types.Part.from_bytes(data=jpeg_bytes, mime_type="image/jpeg"),
                            types.Part(text=prompt),
                        ],
                    ),
                    turn_complete=True,
                )
                async for msg in session.receive():
                    tc = getattr(msg, "tool_call", None)
                    if tc and getattr(tc, "function_calls", None):
                        fc = tc.function_calls[0]
                        args = dict(fc.args or {})
                        return {
                            "ok": True,
                            "problem": str(args.get("problem", "")).strip(),
                            "next_step": str(args.get("next_step", "")).strip(),
                            "action_type": str(args.get("action_type", "click")).strip().lower(),
                            "x": _safe_coord(args.get("x")),
                            "y": _safe_coord(args.get("y")),
                            "x2": _safe_coord(args.get("x2")),
                            "y2": _safe_coord(args.get("y2")),
                        }
                    sc = getattr(msg, "server_content", None)
                    if sc:
                        ot = getattr(sc, "output_transcription", None)
                        if ot and getattr(ot, "text", None):
                            transcript_parts.append(ot.text)
                        if getattr(sc, "turn_complete", False):
                            txt = "".join(transcript_parts).strip()
                            if txt:
                                return {
                                    "ok": True,
                                    "problem": txt[:240],
                                    "next_step": txt[:240],
                                    "x": None,
                                    "y": None,
                                }
                            return {"ok": False, "error": "empty_turn_without_tool"}
            return {"ok": False, "error": "stream_ended_without_reply"}

        try:
            res = await asyncio.wait_for(_query(), timeout=self.timeout_s)
        except Exception as exc:
            res = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

        lat = round(time.monotonic() - t0, 2)
        res["latency_s"] = lat
        res["model"] = f"{self.model}:HIGH"
        self.total_latency_s += lat
        if res.get("ok"):
            self.success += 1
        self.history.append({"trigger": trigger_reason, **res})
        return res

    def stats(self) -> dict[str, Any]:
        return {
            "model": f"{self.model}:HIGH",
            "calls": self.calls,
            "success": self.success,
            "total_latency_s": round(self.total_latency_s, 2),
            "history": self.history,
        }
