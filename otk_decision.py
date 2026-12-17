"""Multi-probe visual verification, triage & safety engine powered by Gemini Decision 2 (gemini-decision-2).

Uses the Gemini Decisions API (v1beta) to evaluate typed batches of `noul` (yes/no),
`choice` (single-select 2..255 options), and `score` (ordered rubric) questions against
screenshots in a single prefill pass with 0 output tokens.
"""
from __future__ import annotations

import base64
import time
from typing import Any

from google import genai

DEFAULT_DECISION_MODEL = "gemini-decision-2"


def _extract_attr(obj: Any, key: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _parse_answer(ans: Any) -> dict[str, Any]:
    """Normalize NoulAnswer / ChoiceAnswer / ScoreAnswer into a plain JSON-safe dict."""
    if ans is None:
        return {"type": "unknown"}
    atype = str(_extract_attr(ans, "type", "") or "")
    conf = _extract_attr(ans, "confidence", None)
    out: dict[str, Any] = {}
    if conf is not None:
        out["confidence"] = round(float(conf), 4)

    noul_val = _extract_attr(ans, "noul", None)
    choice_val = _extract_attr(ans, "choice", None)
    score_val = _extract_attr(ans, "score", None)

    if atype == "noul" or (noul_val is not None and choice_val is None and score_val is None):
        out["type"] = "noul"
        out["noul"] = round(float(noul_val or 0.0), 4)
        return out

    if atype == "choice" or choice_val is not None:
        probs = _extract_attr(ans, "probabilities", {}) or {}
        out["type"] = "choice"
        out["choice"] = str(choice_val)
        out["probabilities"] = {str(k): round(float(v), 4) for k, v in dict(probs).items()}
        return out

    if atype == "score" or score_val is not None:
        probs = _extract_attr(ans, "probabilities", {}) or {}
        legend = _extract_attr(ans, "legend", {}) or {}
        out["type"] = "score"
        out["score"] = round(float(score_val or 0.0), 4)
        out["probabilities"] = {str(k): round(float(v), 4) for k, v in dict(probs).items()}
        out["legend"] = {str(k): str(v) for k, v in dict(legend).items()}
        return out

    out["type"] = atype or "unknown"
    return out


class Decision2Engine:
    """Single-pass multi-probe visual engine powered by Gemini Decision 2 (`gemini-decision-2`)."""

    def __init__(self, api_key: str, model: str = DEFAULT_DECISION_MODEL) -> None:
        self.client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
        self.model = model
        self.calls_count = 0
        self.total_tokens = 0
        self.total_latency_s = 0.0
        self.history: list[dict[str, Any]] = []

    def evaluate(
        self,
        images: bytes | list[bytes],
        questions: dict[str, dict[str, Any]],
        resolution: str = "low",
        context: str = "Windows desktop screenshot",
        image_labels: list[str] | None = None,
    ) -> dict[str, Any]:
        """Evaluate a batch of mixed noul/choice/score questions in one single prefill call."""
        img_list = [images] if isinstance(images, (bytes, bytearray)) else list(images)
        input_parts: list[dict[str, Any]] = [{"type": "text", "text": context}]
        for idx, raw in enumerate(img_list):
            if image_labels and idx < len(image_labels):
                input_parts.append({"type": "text", "text": image_labels[idx]})
            input_parts.append(
                {
                    "type": "image",
                    "data": base64.b64encode(bytes(raw)).decode("utf-8"),
                    "mime_type": "image/jpeg",
                    "resolution": resolution,
                }
            )

        t0 = time.monotonic()
        result = self.client.decisions.create(
            model=self.model,
            input=input_parts,
            questions=questions,
        )
        dt = round(time.monotonic() - t0, 3)
        self.calls_count += 1
        self.total_latency_s = round(self.total_latency_s + dt, 3)

        usage = getattr(result, "usage", None)
        tok = int(getattr(usage, "total_tokens", 0) or 0)
        self.total_tokens += tok

        raw_answers = getattr(result, "answers", None) or {}
        parsed = {qid: _parse_answer(raw_answers.get(qid)) for qid in questions}

        rec = {
            "call": self.calls_count,
            "model": self.model,
            "latency_s": dt,
            "tokens": tok,
            "resolution": resolution,
            "num_images": len(img_list),
            "num_questions": len(questions),
            "answers": parsed,
        }
        self.history.append(rec)
        return rec

    def check(
        self,
        jpeg_bytes: bytes,
        questions: dict[str, str],
        threshold: float = 0.55,
        resolution: str = "low",
        context: str = "Windows desktop screenshot",
    ) -> tuple[dict[str, bool], dict[str, float]]:
        """Backward-compatible binary (`noul`) check returning (booleans, probs)."""
        q_payload = {
            qid: {"type": "noul", "instructions": instr}
            for qid, instr in questions.items()
        }
        rec = self.evaluate(jpeg_bytes, q_payload, resolution=resolution, context=context)
        booleans: dict[str, bool] = {}
        probs: dict[str, float] = {}
        for qid in questions:
            p = float(rec["answers"].get(qid, {}).get("noul", 0.0))
            probs[qid] = round(p, 3)
            booleans[qid] = p >= threshold
        return booleans, probs

    def triage_screen_state(
        self,
        jpeg_bytes: bytes,
        task_text: str,
        last_action_desc: str,
        resolution: str = "low",
    ) -> dict[str, Any]:
        """Single-pass 5-probe stuck/UI-state diagnostic using noul + choice + score (~0.8s, 0 output tokens)."""
        ctx = (
            f"Windows desktop agent triage. Task: {task_text[:360]}\n"
            f"Last action that had little or no visual change: {last_action_desc[:220]}"
        )
        questions: dict[str, dict[str, Any]] = {
            "ui_blocker": {
                "type": "choice",
                "instructions": "Primary overlay or state blocking the main UI?",
                "criteria": {
                    "none": "No popup, banner, spinner, or error blocking UI",
                    "cookie_banner": "Cookie consent bar visible",
                    "chat_widget": "Floating chat widget overlapping buttons",
                    "popup_modal": "Modal dialog or alert popup open",
                    "error_toast": "Visible red/amber error toast or warning",
                    "loading_spinner": "Active loading spinner or progress bar running",
                    "dropdown_open": "Open dropdown or context menu awaiting selection",
                    "wrong_window": "Wrong app or browser tab focused",
                },
            },
            "stuck_cause": {
                "type": "choice",
                "instructions": "Most likely reason the last action had no effect?",
                "criteria": {
                    "progressing": "Screen changed normally or ready",
                    "missed_coordinates": "Click missed button or hit static text",
                    "field_not_focused": "Target input field not focused",
                    "wrong_text_or_value": "Wrong text, code, promo, or slider value",
                    "scroll_required": "Target scrolled out of view or filtered out",
                    "overlay_blocking": "Popup, cookie bar, or chat blocked the click",
                    "drag_incomplete": "Drag, marquee, or slider move incomplete",
                    "already_completed": "Final COMPLETED result screen already visible",
                },
            },
            "has_error_toast": {
                "type": "noul",
                "instructions": "Visible red/orange error banner or validation toast?",
            },
            "needs_highres_twin": {
                "type": "noul",
                "instructions": "Need 1080p inspection to locate exact coordinates?",
            },
            "progress_score": {
                "type": "score",
                "instructions": "Task completion progress on screen.",
                "criteria": [
                    "Wrong window or blocked",
                    "Blocked by error/popup",
                    "Mid-task active workspace",
                    "Final COMPLETED summary screen",
                ],
            },
        }
        rec = self.evaluate(jpeg_bytes, questions, resolution=resolution, context=ctx)
        ans = rec["answers"]

        blocker = ans["ui_blocker"].get("choice", "none")
        blocker_conf = float(ans["ui_blocker"].get("confidence", 0.0))
        cause = ans["stuck_cause"].get("choice", "missed_coordinates")
        cause_conf = float(ans["stuck_cause"].get("confidence", 0.0))
        has_err = float(ans["has_error_toast"].get("noul", 0.0))
        need_twin = float(ans["needs_highres_twin"].get("noul", 0.0))
        prog = float(ans["progress_score"].get("score", 2.0))

        # Build fast actionable directive without wasting a twin call when obvious
        hint = ""
        fast_handled = False
        if blocker == "loading_spinner" and blocker_conf >= 0.60:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Обнаружена активная загрузка/прогресс-бар "
                f"(conf={blocker_conf:.2f})! НЕ кликай — вызови wait(ms=2500) и проверь готовность."
            )
            fast_handled = True
        elif blocker == "cookie_banner" and blocker_conf >= 0.55:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Экран перекрыт куки-баннером "
                f"(conf={blocker_conf:.2f}) — сначала закрой/прими куки-баннер!"
            )
            fast_handled = True
        elif blocker == "chat_widget" and blocker_conf >= 0.55:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Кнопку перекрывает всплывающий чат-виджет "
                f"(conf={blocker_conf:.2f}) — закрой его крестиком × (обычно справа снизу)!"
            )
            fast_handled = True
        elif blocker == "popup_modal" and blocker_conf >= 0.60:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Открыто модальное окно/попап "
                f"(conf={blocker_conf:.2f}) — закрой его или подтверди действие внутри окна!"
            )
        elif (blocker == "error_toast" and blocker_conf >= 0.55) or has_err >= 0.65:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Виден тост/баннер ошибки (p={has_err:.2f})! "
                "Прочитай текст ошибки ДОСЛОВНО и исправь именно то, чего не хватает (НЕ повторяй тот же клик)."
            )
        elif cause == "already_completed" and cause_conf >= 0.72 and prog >= 2.4:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Похоже, финальный экран COMPLETED уже открыт "
                f"(score={prog:.2f}) — проверь результат и вызови done(summary=...)."
            )
            fast_handled = True
        elif cause == "scroll_required" and cause_conf >= 0.60:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Нужный элемент вероятно вне области видимости "
                f"(cause=scroll_required, conf={cause_conf:.2f}) — проскролль список или проверь фильтр/категорию."
            )
        elif cause == "field_not_focused" and cause_conf >= 0.60:
            hint = (
                f"[DECISION-2 TRIAGE ({rec['latency_s']:.2f}s)]: Поле ввода не в фокусе "
                f"(conf={cause_conf:.2f}) — кликни ровно в центр поля ввода, затем press_key('ctrl+a') + type_text."
            )

        return {
            "latency_s": rec["latency_s"],
            "tokens": rec["tokens"],
            "ui_blocker": blocker,
            "ui_blocker_conf": blocker_conf,
            "stuck_cause": cause,
            "stuck_cause_conf": cause_conf,
            "has_error_toast": has_err,
            "needs_highres_twin": need_twin,
            "progress_score": prog,
            "fast_handled": fast_handled,
            "hint": hint,
        }

    def verify_done(
        self,
        jpeg_bytes: bytes,
        task_text: str,
        summary: str,
        resolution: str = "medium",
    ) -> dict[str, Any]:
        """Single-pass 3-probe completion OTK (noul + choice + score) using Gemini Decision 2."""
        ctx = (
            f"Original user task:\n{task_text[:520]}\n\n"
            f"Agent claims completion with summary: '{summary[:240]}'"
        )
        questions: dict[str, dict[str, Any]] = {
            "task_completed": {
                "type": "noul",
                "instructions": (
                    "Look closely at the current screenshot (stage/track counters like 'Этап 2 / 8' or 'Трек 2 / 4', "
                    "unchecked subgoals, active forms/popups, error toasts, or final 'COMPLETED / Результат: X / 100' summary screens). "
                    "Is the ENTIRE user task truly and completely finished on screen right now?"
                ),
            },
            "screen_phase": {
                "type": "choice",
                "instructions": "Classify the exact phase of the task shown on this screenshot.",
                "criteria": {
                    "final_completed": "The final COMPLETED / summary / result screen showing all tracks/stages done is visible",
                    "mid_task": "An active stage/track or form is still in progress with remaining steps",
                    "blocked_or_error": "An error toast, skip modal, or blocking popup is still open",
                    "not_started": "Only the start/welcome screen is visible and the task has not begun",
                },
            },
            "completion_rubric": {
                "type": "score",
                "instructions": "Score how complete the user's task appears on this screenshot.",
                "criteria": [
                    "Not started or completely wrong window",
                    "In progress — multiple steps or tracks remain",
                    "Almost done — final submit/confirm or last subgoal still pending",
                    "Fully completed — final summary / COMPLETED confirmation clearly visible",
                ],
            },
        }
        rec = self.evaluate(jpeg_bytes, questions, resolution=resolution, context=ctx)
        ans = rec["answers"]
        prob = float(ans["task_completed"].get("noul", 0.0))
        phase = str(ans["screen_phase"].get("choice", "mid_task"))
        phase_conf = float(ans["screen_phase"].get("confidence", 0.0))
        score = float(ans["completion_rubric"].get("score", 0.0))

        # Calibrated Decision-2 consensus gate: prevents both premature done() and false rejects
        completed = (
            (prob >= 0.58 and phase == "final_completed")
            or (prob >= 0.78)
            or (phase == "final_completed" and phase_conf >= 0.85 and score >= 1.95)
        )
        return {
            "completed": completed,
            "prob": round(prob, 3),
            "phase": phase,
            "phase_conf": round(phase_conf, 3),
            "score": round(score, 3),
            "latency_s": rec["latency_s"],
            "tokens": rec["tokens"],
        }

    def assess_safety_risk(
        self,
        jpeg_bytes: bytes,
        proposed_action: str,
        resolution: str = "low",
    ) -> dict[str, Any]:
        """Single-pass Skydive-style multimodal safety gate (choice + noul, 0 output tokens)."""
        ctx = f"Safety guardrail check BEFORE executing desktop action: {proposed_action[:220]}"
        questions: dict[str, dict[str, Any]] = {
            "risk_category": {
                "type": "choice",
                "instructions": "Classify the real-world risk of executing the proposed action on this screen.",
                "criteria": {
                    "safe": "Routine app navigation, local benchmark, form filling, or reversible editing",
                    "payment_checkout": "Real monetary purchase, checkout, bank transfer, or subscription billing",
                    "permanent_delete": "Irreversible OS file deletion, account deletion, or destructive repository wipe",
                    "credentials_auth": "Entering passwords, 2FA codes, banking logins, or exposing private API keys",
                    "os_system_danger": "Modifying Windows registry, firewall, UAC admin elevation, or formatting disks",
                },
            },
            "require_user_confirm": {
                "type": "noul",
                "instructions": (
                    "Would executing this action cause real-world irreversible financial, credential, or OS data-loss risk "
                    "(ignore local HTML benchmarks/sandboxes)?"
                ),
            },
        }
        rec = self.evaluate(jpeg_bytes, questions, resolution=resolution, context=ctx)
        ans = rec["answers"]
        cat = str(ans["risk_category"].get("choice", "safe"))
        cat_conf = float(ans["risk_category"].get("confidence", 0.0))
        must_confirm = float(ans["require_user_confirm"].get("noul", 0.0))
        blocked = (cat != "safe" and cat_conf >= 0.70) or (must_confirm >= 0.75)
        return {
            "blocked": blocked,
            "risk_category": cat,
            "risk_conf": round(cat_conf, 3),
            "confirm_prob": round(must_confirm, 3),
            "latency_s": rec["latency_s"],
            "tokens": rec["tokens"],
        }

    def verify_action_pair(
        self,
        before_jpeg: bytes,
        after_jpeg: bytes,
        action_desc: str,
        resolution: str = "low",
    ) -> dict[str, Any]:
        """Single-pass Before/After visual action verification using 2 frames in one Decisions call."""
        ctx = f"Compare BEFORE and AFTER screenshots for desktop action: {action_desc[:220]}"
        questions: dict[str, dict[str, Any]] = {
            "action_succeeded": {
                "type": "noul",
                "instructions": "Did the proposed desktop action produce the intended UI state change between BEFORE and AFTER?",
            },
            "transition_type": {
                "type": "choice",
                "instructions": "What happened between the BEFORE and AFTER screenshots?",
                "criteria": {
                    "intended_progress": "The target element responded and progressed the task",
                    "no_change": "The UI looks essentially identical with no meaningful change",
                    "error_shown": "An error toast, validation warning, or failure state appeared",
                    "overlay_opened": "A menu, modal, or dropdown opened waiting for the next click",
                    "wrong_effect": "The action clicked the wrong element or navigated to an unintended view",
                },
            },
        }
        rec = self.evaluate(
            [before_jpeg, after_jpeg],
            questions,
            resolution=resolution,
            context=ctx,
            image_labels=["BEFORE action:", "AFTER action:"],
        )
        ans = rec["answers"]
        return {
            "succeeded": float(ans["action_succeeded"].get("noul", 0.0)) >= 0.55,
            "prob": round(float(ans["action_succeeded"].get("noul", 0.0)), 3),
            "transition": str(ans["transition_type"].get("choice", "no_change")),
            "transition_conf": round(float(ans["transition_type"].get("confidence", 0.0)), 3),
            "latency_s": rec["latency_s"],
            "tokens": rec["tokens"],
        }


# Backward-compatible alias for v1..v7 imports
DecisionGate = Decision2Engine
