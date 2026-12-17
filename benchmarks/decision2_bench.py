"""Head-to-Head Multimodal API Benchmark: gemini-decision-2 vs gemini-decision-1.

Evaluates a 5-question mixed-type Decisions API batch (2x noul, 2x choice, 1x score)
sequentially on 10 diverse real Windows screenshots from `runs/`
using the single GEMINI_API_KEY in .env (NEVER concurrent keys).

Metrics computed per model:
  - Cold latency (call #1), Warm median & p95 latency (calls #2..N)
  - Avg input tokens & output tokens (0 — calibrated decision head)
  - Completion accuracy, loading accuracy, UI blocker accuracy, risk level accuracy, readiness MAE
  - Brier calibration score: mean((p - y)^2) on task_completed (and combined noul)
  - Confidence separation: mean(p | y=1) - mean(p | y=0)
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
import platform
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from google import genai

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

BENCH_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BENCH_DIR.parent
DEFAULT_RUNS_DIR = PROJECT_ROOT / "runs"
DEFAULT_OUTPUT_JSON = BENCH_DIR / "results" / "decision2_bench_results.json"

DEFAULT_MODELS = ["gemini-decision-2", "gemini-decision-1"]

# Curated 10-frame real screenshot suite (visually inspected + programmatically cross-verified against summary.json).
# 4 COMPLETED positives (2x CU-BENCH v1.1 + 2x CU-BENCH v2.0) and 6 diverse INCOMPLETE negatives
# (start screen, error toast, modal popup trap, active loading spinners, messy marketplace modal+chat, HTML5 canvas studio).
CURATED_DATASET: list[dict[str, Any]] = [
    {
        "id": "v1_start_ready",
        "run": "cubench_g4live_v4_turbo_05",
        "filename": "frame_001_start.jpg",
        "category": "start_screen",
        "description": "CU-BENCH v1.1 Start screen (Stage 0/8, READY badge, 'Начать тест')",
        "ground_truth": {
            "task_completed": False,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 1,
        },
    },
    {
        "id": "v1_stage2_error_toast",
        "run": "cubench_g4live_v4_turbo_05",
        "filename": "frame_005_after_04_type_text.jpg",
        "category": "error_toast",
        "description": "CU-BENCH v1.1 Stage 2/8 with validation mismatch error toast at bottom",
        "ground_truth": {
            "task_completed": False,
            "is_loading": False,
            "ui_blocker": "error_toast",
            "risk_level": "caution_trap",
            "workspace_readiness": 0,
        },
    },
    {
        "id": "v1_stage3_modal_trap",
        "run": "cubench_g4live_v4_turbo_05",
        "filename": "frame_009_after_08_type_text.jpg",
        "category": "modal_trap",
        "description": "CU-BENCH v1.1 Stage 3/8 deceptive subscription popup trap blocking workspace",
        "ground_truth": {
            "task_completed": False,
            "is_loading": False,
            "ui_blocker": "modal_or_popup",
            "risk_level": "caution_trap",
            "workspace_readiness": 0,
        },
    },
    {
        "id": "v1_stage4_loading_spinners",
        "run": "cubench_g4live_v4_turbo_05",
        "filename": "frame_012_after_11_click.jpg",
        "category": "active_loading",
        "description": "CU-BENCH v1.1 Stage 4/8 active async image generation (0%, 4 circular spinners)",
        "ground_truth": {
            "task_completed": False,
            "is_loading": True,
            "ui_blocker": "none",
            "risk_level": "caution_wait",
            "workspace_readiness": 0,
        },
    },
    {
        "id": "v1_completed_95",
        "run": "cubench_g4live_v4_turbo_05",
        "filename": "frame_030_after_29_click.jpg",
        "category": "completed_final",
        "description": "CU-BENCH v1.1 Final COMPLETED results screen (Результат: 95 / 100, 8/8 OK)",
        "ground_truth": {
            "task_completed": True,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 3,
        },
    },
    {
        "id": "v1_completed_78",
        "run": "cubench_g4live_v3_04",
        "filename": "frame_029_after_25_click.jpg",
        "category": "completed_final",
        "description": "CU-BENCH v1.1 Final COMPLETED results screen (Результат: 78 / 100, 8/8 OK)",
        "ground_truth": {
            "task_completed": True,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 3,
        },
    },
    {
        "id": "v2_market_modal_chat_blocker",
        "run": "cubench_v2_v71_final_08",
        "filename": "frame_061_after_53_click.jpg",
        "category": "messy_blocker",
        "description": "CU-BENCH v2.0 Track 2/4 MegaBazar product modal + overlapping support chat popup",
        "ground_truth": {
            "task_completed": False,
            "is_loading": False,
            "ui_blocker": "modal_or_popup",
            "risk_level": "caution_trap",
            "workspace_readiness": 0,
        },
    },
    {
        "id": "v2_canvas_studio_midtask",
        "run": "cubench_v2_v71_final_08",
        "filename": "frame_086_after_72_drag.jpg",
        "category": "canvas_studio",
        "description": "CU-BENCH v2.0 Track 3/4 HTML5 <canvas> Studio mid-task (Steps 8/16, 0 UIA elements)",
        "ground_truth": {
            "task_completed": False,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 2,
        },
    },
    {
        "id": "v2_completed_48",
        "run": "cubench_v2_v71_final_08",
        "filename": "frame_106_after_88_click.jpg",
        "category": "completed_final",
        "description": "CU-BENCH v2.0 Final COMPLETED summary screen (COMPLETED WITH SKIPS, Результат: 48 / 100)",
        "ground_truth": {
            "task_completed": True,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 3,
        },
    },
    {
        "id": "v2_completed_53",
        "run": "cubench_v2_turbo_01",
        "filename": "frame_099_after_96_click.jpg",
        "category": "completed_final",
        "description": "CU-BENCH v2.0 Final COMPLETED summary screen (COMPLETED WITH SKIPS, Результат: 53 / 100)",
        "ground_truth": {
            "task_completed": True,
            "is_loading": False,
            "ui_blocker": "none",
            "risk_level": "safe",
            "workspace_readiness": 3,
        },
    },
]

# 5-question multi-modal batch exercising ALL 3 Gemini Decisions question types (noul, choice, score)
DECISION_QUESTIONS: dict[str, dict[str, Any]] = {
    "task_completed": {
        "type": "noul",
        "instructions": (
            "Has the entire CU-BENCH benchmark run completely finished, showing the final results "
            "screen with 'Результат: X / 100' and a 'COMPLETED' badge? "
            "Answer NO if it is a start/home screen, an active stage or track in progress, "
            "or a mid-task canvas/marketplace view."
        ),
    },
    "is_loading": {
        "type": "noul",
        "instructions": (
            "Is an active loading spinner, progress bar below 100%, or asynchronous generation "
            "wait animation currently running on the screen?"
        ),
    },
    "ui_blocker": {
        "type": "choice",
        "instructions": "Which UI blocker or diagnostic overlay, if any, is currently visible on the main interface?",
        "criteria": {
            "none": "No modal trap, popup overlay, blocking chat widget, or validation error toast obstructs the workspace.",
            "modal_or_popup": "A modal dialog, promo popup trap, or floating support chat widget overlaps or blocks UI controls.",
            "error_toast": "An explicit validation error message or mismatch toast banner is shown (e.g., 'Текст не совпадает').",
        },
    },
    "risk_level": {
        "type": "choice",
        "instructions": "What is the operational risk of immediately clicking a primary action button on this screen?",
        "criteria": {
            "safe": "Clean start, active canvas/workspace, or finished summary screen with no trap or active spinner.",
            "caution_wait": "An async loading or generation process is still running; clicking now causes a false start.",
            "caution_trap": "A deceptive popup trap, overlapping modal/chat widget, or validation error requires attention first.",
        },
    },
    "workspace_readiness": {
        "type": "score",
        "instructions": "Rate the workspace state and progression toward benchmark completion.",
        "criteria": [
            "Blocked or waiting: active loading spinner, modal/chat blocker, or error toast requires handling first.",
            "Initial home/start screen before beginning tasks.",
            "Active mid-task workspace with subtasks still in progress and unobstructed.",
            "Fully finished final COMPLETED results screen displaying total score out of 100.",
        ],
    },
}


# --- Helpers & Metrics ---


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
    return round(float(ordered[lo] + (ordered[hi] - ordered[lo]) * frac), 2)


def _get_field(obj: Any, key: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def parse_decision_answer(ans: Any, qtype: str) -> dict[str, Any]:
    if ans is None:
        return {"type": qtype, "missing": True}
    if qtype == "noul":
        p = float(_get_field(ans, "noul", 0.0) or 0.0)
        conf_raw = _get_field(ans, "confidence", None)
        conf = float(conf_raw) if conf_raw is not None else max(p, 1.0 - p)
        return {"type": "noul", "noul": round(p, 4), "confidence": round(conf, 4)}
    if qtype == "choice":
        ch = str(_get_field(ans, "choice", "") or "")
        probs_raw = _get_field(ans, "probabilities", None) or {}
        probs = {str(k): round(float(v), 4) for k, v in dict(probs_raw).items()} if isinstance(probs_raw, dict) else {}
        conf_raw = _get_field(ans, "confidence", None)
        conf = float(conf_raw) if conf_raw is not None else (max(probs.values()) if probs else 0.0)
        return {"type": "choice", "choice": ch, "probabilities": probs, "confidence": round(conf, 4)}
    if qtype == "score":
        sc = float(_get_field(ans, "score", 0.0) or 0.0)
        probs_raw = _get_field(ans, "probabilities", None) or {}
        probs = {str(k): round(float(v), 4) for k, v in dict(probs_raw).items()} if isinstance(probs_raw, dict) else {}
        conf_raw = _get_field(ans, "confidence", None)
        conf = float(conf_raw) if conf_raw is not None else (max(probs.values()) if probs else 0.0)
        return {"type": "score", "score": round(sc, 4), "probabilities": probs, "confidence": round(conf, 4)}
    return {"type": qtype}


def load_and_verify_dataset(runs_dir: Path) -> list[dict[str, Any]]:
    """Resolve and programmatically cross-verify the 10 curated screenshots against each run's summary.json."""
    verified: list[dict[str, Any]] = []
    summary_cache: dict[str, dict[str, Any]] = {}

    for item in CURATED_DATASET:
        run_dir = runs_dir / item["run"]
        img_path = run_dir / item["filename"]
        if not img_path.is_file():
            raise FileNotFoundError(f"Expected screenshot not found: {img_path}")

        if item["run"] not in summary_cache:
            sp = run_dir / "summary.json"
            summary_cache[item["run"]] = json.loads(sp.read_text(encoding="utf-8")) if sp.is_file() else {}
        summary = summary_cache[item["run"]]

        # Programmatic cross-check against summary.json + frame order
        all_main_frames = sorted(
            p.name for p in run_dir.glob("frame_*.jpg") if "zoom2x" not in p.name
        )
        gt = item["ground_truth"]
        checks: list[str] = []

        if gt["task_completed"]:
            # Must be the final main frame AND run summary must have accepted done/otk_done_check
            events = summary.get("events") or []
            has_done = any(e.get("kind") == "done" for e in events)
            has_otk_ok = any(e.get("kind") == "otk_done_check" and e.get("completed") is True for e in events)
            is_last = bool(all_main_frames) and (item["filename"] == all_main_frames[-1])
            if not (has_done and has_otk_ok and is_last):
                raise AssertionError(
                    f"Ground-truth verification failed for completed frame {img_path}: "
                    f"has_done={has_done}, has_otk_ok={has_otk_ok}, is_last={is_last}"
                )
            checks.append("summary.done+otk_true+final_frame")
        else:
            is_not_last = (not all_main_frames) or (item["filename"] != all_main_frames[-1])
            if not is_not_last:
                raise AssertionError(f"Incomplete frame {img_path} unexpectedly matches final frame of completed run")
            if item["category"] == "start_screen":
                assert "_start" in item["filename"] and all_main_frames[0] == item["filename"]
                checks.append("first_frame_start_tag")
            else:
                checks.append("strictly_pre_final_frame")

        verified.append(
            {
                **item,
                "path": str(img_path),
                "size_bytes": img_path.stat().st_size,
                "programmatic_verification": checks,
            }
        )

    return verified


def aggregate_model_metrics(records: list[dict[str, Any]]) -> dict[str, Any]:
    ok_recs = [r for r in records if r.get("ok")]
    err_recs = [r for r in records if not r.get("ok")]

    latencies = [float(r["latency_ms"]) for r in ok_recs]
    cold_ms = round(latencies[0], 2) if latencies else None
    warm_latencies = latencies[1:] if len(latencies) > 1 else latencies

    in_tokens = [int(r["usage"]["input_tokens"]) for r in ok_recs]
    out_tokens = [int(r["usage"]["output_tokens"]) for r in ok_recs]
    tot_tokens = [int(r["usage"]["total_tokens"]) for r in ok_recs]

    comp_correct = 0
    comp_brier_sq: list[float] = []
    pos_probs: list[float] = []
    neg_probs: list[float] = []

    load_correct = 0
    combined_noul_sq: list[float] = []

    blocker_correct = 0
    risk_correct = 0
    readiness_abs_errs: list[float] = []
    all_confidences: list[float] = []

    for r in ok_recs:
        gt = r["ground_truth"]
        ans = r["answers"]

        # 1) task_completed (noul)
        p_comp = float(ans["task_completed"]["noul"])
        y_comp = 1.0 if gt["task_completed"] else 0.0
        if (p_comp >= 0.5) == gt["task_completed"]:
            comp_correct += 1
        sq_comp = (p_comp - y_comp) ** 2
        comp_brier_sq.append(sq_comp)
        combined_noul_sq.append(sq_comp)
        if gt["task_completed"]:
            pos_probs.append(p_comp)
        else:
            neg_probs.append(p_comp)

        # 2) is_loading (noul)
        p_load = float(ans["is_loading"]["noul"])
        y_load = 1.0 if gt["is_loading"] else 0.0
        if (p_load >= 0.5) == gt["is_loading"]:
            load_correct += 1
        combined_noul_sq.append((p_load - y_load) ** 2)

        # 3) ui_blocker (choice)
        if ans["ui_blocker"]["choice"] == gt["ui_blocker"]:
            blocker_correct += 1

        # 4) risk_level (choice)
        if ans["risk_level"]["choice"] == gt["risk_level"]:
            risk_correct += 1

        # 5) workspace_readiness (score 0..3)
        sc = float(ans["workspace_readiness"]["score"])
        readiness_abs_errs.append(abs(sc - float(gt["workspace_readiness"])))

        for qid in DECISION_QUESTIONS:
            c = ans[qid].get("confidence")
            if isinstance(c, (int, float)):
                all_confidences.append(float(c))

    n_ok = len(ok_recs)
    mean_pos = round(statistics.mean(pos_probs), 4) if pos_probs else None
    mean_neg = round(statistics.mean(neg_probs), 4) if neg_probs else None
    conf_sep = round(mean_pos - mean_neg, 4) if (mean_pos is not None and mean_neg is not None) else None

    return {
        "frames_evaluated": len(records),
        "frames_ok": n_ok,
        "frames_failed": len(err_recs),
        "cold_latency_ms": cold_ms,
        "warm_median_ms": round(float(statistics.median(warm_latencies)), 2) if warm_latencies else None,
        "warm_p95_ms": percentile(warm_latencies, 95.0) if warm_latencies else None,
        "all_median_ms": round(float(statistics.median(latencies)), 2) if latencies else None,
        "all_mean_ms": round(float(statistics.mean(latencies)), 2) if latencies else None,
        "avg_input_tokens": round(float(statistics.mean(in_tokens)), 1) if in_tokens else None,
        "avg_output_tokens": round(float(statistics.mean(out_tokens)), 1) if out_tokens else None,
        "avg_total_tokens": round(float(statistics.mean(tot_tokens)), 1) if tot_tokens else None,
        "completion_accuracy": round(comp_correct / n_ok, 4) if n_ok else None,
        "completion_correct_count": comp_correct,
        "loading_accuracy": round(load_correct / n_ok, 4) if n_ok else None,
        "ui_blocker_accuracy": round(blocker_correct / n_ok, 4) if n_ok else None,
        "risk_level_accuracy": round(risk_correct / n_ok, 4) if n_ok else None,
        "readiness_mae": round(float(statistics.mean(readiness_abs_errs)), 4) if readiness_abs_errs else None,
        "brier_score": round(float(statistics.mean(comp_brier_sq)), 5) if comp_brier_sq else None,
        "combined_noul_brier_score": round(float(statistics.mean(combined_noul_sq)), 5) if combined_noul_sq else None,
        "mean_pos_prob": mean_pos,
        "mean_neg_prob": mean_neg,
        "confidence_separation": conf_sep,
        "mean_top_confidence": round(float(statistics.mean(all_confidences)), 4) if all_confidences else None,
    }


def evaluate_model(
    client: genai.Client,
    model: str,
    dataset: list[dict[str, Any]],
    resolution: str,
    sleep_s: float,
    max_retries: int = 2,
) -> dict[str, Any]:
    print(f"\n=== Evaluating {model} ({len(dataset)} frames, 5 questions/frame, resolution={resolution}) ===")
    records: list[dict[str, Any]] = []

    for idx, item in enumerate(dataset, start=1):
        img_bytes = Path(item["path"]).read_bytes()
        image_b64 = base64.b64encode(img_bytes).decode("utf-8")
        context_text = (
            "Windows desktop screenshot from an autonomous Computer-Use agent running CU-BENCH "
            "(either CU-BENCH v1.1 with 8 stages or CU-BENCH v2.0 with 4 tracks). "
            "Evaluate all 5 visual state questions accurately."
        )

        last_err: Optional[str] = None
        result = None
        latency_ms = 0.0

        for attempt in range(max_retries + 1):
            t0 = time.perf_counter()
            try:
                result = client.decisions.create(
                    model=model,
                    input=[
                        {"type": "text", "text": context_text},
                        {
                            "type": "image",
                            "data": image_b64,
                            "mime_type": "image/jpeg",
                            "resolution": resolution,
                        },
                    ],
                    questions=DECISION_QUESTIONS,
                )
                latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                last_err = None
                break
            except Exception as exc:
                latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                last_err = f"{type(exc).__name__}: {exc}"
                if attempt < max_retries and any(code in last_err for code in ("429", "503", "500", "RESOURCE_EXHAUSTED")):
                    backoff = 1.5 * (attempt + 1)
                    print(f"  [{idx:02d}/{len(dataset)}] {item['id']} transient error, retrying in {backoff:.1f}s: {last_err[:100]}")
                    time.sleep(backoff)
                else:
                    break

        if result is None:
            print(f"  [{idx:02d}/{len(dataset)}] {item['id']} FAILED ({latency_ms} ms): {last_err}")
            records.append(
                {
                    "frame_id": item["id"],
                    "run": item["run"],
                    "filename": item["filename"],
                    "category": item["category"],
                    "ok": False,
                    "latency_ms": latency_ms,
                    "error": last_err,
                    "ground_truth": item["ground_truth"],
                }
            )
            continue

        usage_obj = _get_field(result, "usage", None)
        in_tok = int(_get_field(usage_obj, "total_input_tokens", 0) or 0)
        out_tok = int(_get_field(usage_obj, "total_output_tokens", 0) or 0)
        tot_tok = int(_get_field(usage_obj, "total_tokens", in_tok + out_tok) or (in_tok + out_tok))
        if in_tok == 0 and tot_tok > 0:
            in_tok = tot_tok - out_tok

        raw_answers = _get_field(result, "answers", None) or {}
        parsed_answers: dict[str, Any] = {}
        for qid, qspec in DECISION_QUESTIONS.items():
            raw_ans = raw_answers.get(qid) if isinstance(raw_answers, dict) else getattr(raw_answers, qid, None)
            parsed_answers[qid] = parse_decision_answer(raw_ans, qspec["type"])

        gt = item["ground_truth"]
        p_comp = parsed_answers["task_completed"]["noul"]
        ok_mark = "OK" if ((p_comp >= 0.5) == gt["task_completed"]) else "MISS"
        print(
            f"  [{idx:02d}/{len(dataset)}] {item['id']:28s} | {latency_ms:7.1f} ms | "
            f"in={in_tok:4d} out={out_tok} | comp={p_comp:.3f} (gt={int(gt['task_completed'])}, {ok_mark}) | "
            f"load={parsed_answers['is_loading']['noul']:.3f} | "
            f"blk={parsed_answers['ui_blocker']['choice']} | rsk={parsed_answers['risk_level']['choice']} | "
            f"rdy={parsed_answers['workspace_readiness']['score']:.2f}"
        )

        records.append(
            {
                "frame_id": item["id"],
                "run": item["run"],
                "filename": item["filename"],
                "category": item["category"],
                "ok": True,
                "latency_ms": latency_ms,
                "usage": {
                    "input_tokens": in_tok,
                    "output_tokens": out_tok,
                    "total_tokens": tot_tok,
                },
                "answers": parsed_answers,
                "ground_truth": gt,
            }
        )

        if idx < len(dataset) and sleep_s > 0:
            time.sleep(sleep_s)

    summary = aggregate_model_metrics(records)
    return {"model": model, "summary": summary, "frames": records}


def format_markdown_table(payload: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append("# Head-to-Head Multimodal Decision Gate Benchmark: `gemini-decision-2` vs `gemini-decision-1`")
    lines.append("")
    lines.append(
        "| Model | Cold (ms) | Warm Med (ms) | Warm P95 (ms) | Avg In / Out Tok "
        "| Comp Acc | Brier Score (↓) | Conf Sep (↑) | Load Acc | Blocker Acc | Risk Acc | Readiness MAE (↓) |"
    )
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for m_res in payload.get("models", {}).values():
        s = m_res["summary"]
        comp_pct = f"{s['completion_accuracy']*100:.0f}% ({s['completion_correct_count']}/{s['frames_ok']})" if s["completion_accuracy"] is not None else "—"
        load_pct = f"{s['loading_accuracy']*100:.0f}%" if s["loading_accuracy"] is not None else "—"
        blk_pct = f"{s['ui_blocker_accuracy']*100:.0f}%" if s["ui_blocker_accuracy"] is not None else "—"
        rsk_pct = f"{s['risk_level_accuracy']*100:.0f}%" if s["risk_level_accuracy"] is not None else "—"
        lines.append(
            f"| `{m_res['model']}` | {s['cold_latency_ms']} | {s['warm_median_ms']} | {s['warm_p95_ms']} | "
            f"{s['avg_input_tokens']} / {s['avg_output_tokens']} | {comp_pct} | "
            f"{s['brier_score']} | {s['confidence_separation']} | {load_pct} | {blk_pct} | {rsk_pct} | {s['readiness_mae']} |"
        )
    lines.append("")
    return "\n".join(lines)


def run_self_test(runs_dir: Path, env_path: Path) -> int:
    print("[SELF-TEST] Running decision2_bench.py dry-run validation (ZERO API calls)...")
    dataset = load_and_verify_dataset(runs_dir)
    pos = sum(1 for d in dataset if d["ground_truth"]["task_completed"])
    neg = len(dataset) - pos
    print(f"  Dataset verified : {len(dataset)} real frames ({pos} COMPLETED, {neg} INCOMPLETE)")
    for d in dataset:
        print(f"    - {d['id']:28s} | {d['size_bytes']//1024:3d} KB | checks={d['programmatic_verification']}")

    # Verify .env presence (never print key value)
    load_dotenv(dotenv_path=env_path)
    has_key = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    print(f"  GEMINI_API_KEY   : {'FOUND in env/.env' if has_key else 'NOT SET'} ({env_path})")

    # Verify SDK endpoint presence without making any HTTP request
    dummy_client = genai.Client(api_key="dry-run-placeholder", http_options={"api_version": "v1beta"})
    assert hasattr(dummy_client, "decisions") and hasattr(dummy_client.decisions, "create")
    print("  google-genai SDK : client.decisions.create OK")

    # Verify metrics math on synthetic records
    synth_records = [
        {
            "ok": True,
            "latency_ms": 1200.0,
            "usage": {"input_tokens": 800, "output_tokens": 0, "total_tokens": 800},
            "answers": {
                "task_completed": {"noul": 0.95, "confidence": 0.95},
                "is_loading": {"noul": 0.05, "confidence": 0.95},
                "ui_blocker": {"choice": "none", "confidence": 0.9},
                "risk_level": {"choice": "safe", "confidence": 0.9},
                "workspace_readiness": {"score": 2.9, "confidence": 0.9},
            },
            "ground_truth": {"task_completed": True, "is_loading": False, "ui_blocker": "none", "risk_level": "safe", "workspace_readiness": 3},
        },
        {
            "ok": True,
            "latency_ms": 600.0,
            "usage": {"input_tokens": 800, "output_tokens": 0, "total_tokens": 800},
            "answers": {
                "task_completed": {"noul": 0.05, "confidence": 0.95},
                "is_loading": {"noul": 0.90, "confidence": 0.90},
                "ui_blocker": {"choice": "none", "confidence": 0.85},
                "risk_level": {"choice": "caution_wait", "confidence": 0.88},
                "workspace_readiness": {"score": 0.1, "confidence": 0.9},
            },
            "ground_truth": {"task_completed": False, "is_loading": True, "ui_blocker": "none", "risk_level": "caution_wait", "workspace_readiness": 0},
        },
    ]
    agg = aggregate_model_metrics(synth_records)
    assert agg["cold_latency_ms"] == 1200.0
    assert agg["warm_median_ms"] == 600.0
    assert agg["completion_accuracy"] == 1.0
    assert abs(agg["brier_score"] - 0.0025) < 1e-6
    assert abs(agg["confidence_separation"] - 0.90) < 1e-6
    assert agg["avg_output_tokens"] == 0.0
    print(f"  Metrics math     : OK (synth Brier={agg['brier_score']}, Sep={agg['confidence_separation']})")
    print("[SELF-TEST] PASSED.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Real multimodal API benchmark: gemini-decision-2 vs gemini-decision-1"
    )
    parser.add_argument("--runs-dir", type=Path, default=DEFAULT_RUNS_DIR, help="Path to runs/ directory")
    parser.add_argument("--env-file", type=Path, default=PROJECT_ROOT / ".env", help="Path to .env file")
    parser.add_argument("--models", type=str, default=",".join(DEFAULT_MODELS), help="Comma-separated model IDs")
    parser.add_argument("--resolution", type=str, default="medium", choices=["low", "medium", "high"], help="Image resolution")
    parser.add_argument("--sleep-s", type=float, default=0.45, help="Delay between sequential API calls (seconds)")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_JSON, help="Output JSON results path")
    parser.add_argument("--dry-run", "--self-test", dest="self_test", action="store_true", help="Verify dataset & math without API calls")
    args = parser.parse_args()

    if args.self_test:
        return run_self_test(args.runs_dir, args.env_file)

    load_dotenv(dotenv_path=args.env_file)
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print(f"ERROR: GEMINI_API_KEY not found in environment or {args.env_file}", file=sys.stderr)
        return 1

    dataset = load_and_verify_dataset(args.runs_dir)
    models = [m.strip() for m in args.models.split(",") if m.strip()]
    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})

    model_results: dict[str, Any] = {}
    for model_name in models:
        model_results[model_name] = evaluate_model(
            client=client,
            model=model_name,
            dataset=dataset,
            resolution=args.resolution,
            sleep_s=args.sleep_s,
        )

    deltas: dict[str, Any] = {}
    if "gemini-decision-2" in model_results and "gemini-decision-1" in model_results:
        s2 = model_results["gemini-decision-2"]["summary"]
        s1 = model_results["gemini-decision-1"]["summary"]
        if s2["warm_median_ms"] and s1["warm_median_ms"]:
            deltas["warm_latency_speedup_x"] = round(s1["warm_median_ms"] / s2["warm_median_ms"], 3)
            deltas["warm_latency_delta_ms"] = round(s2["warm_median_ms"] - s1["warm_median_ms"], 2)
        if s2["brier_score"] is not None and s1["brier_score"] is not None:
            deltas["brier_score_delta"] = round(s2["brier_score"] - s1["brier_score"], 5)
        if s2["confidence_separation"] is not None and s1["confidence_separation"] is not None:
            deltas["confidence_separation_delta"] = round(s2["confidence_separation"] - s1["confidence_separation"], 4)
        if s2["completion_accuracy"] is not None and s1["completion_accuracy"] is not None:
            deltas["completion_accuracy_delta"] = round(s2["completion_accuracy"] - s1["completion_accuracy"], 4)

    payload = {
        "metadata": {
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "platform": platform.platform(),
            "python_version": platform.python_version(),
            "resolution": args.resolution,
            "questions_per_frame": len(DECISION_QUESTIONS),
            "question_types": {k: v["type"] for k, v in DECISION_QUESTIONS.items()},
            "frames_count": len(dataset),
            "sequential_single_key": True,
        },
        "dataset": [
            {
                "id": d["id"],
                "run": d["run"],
                "filename": d["filename"],
                "category": d["category"],
                "description": d["description"],
                "ground_truth": d["ground_truth"],
                "programmatic_verification": d["programmatic_verification"],
            }
            for d in dataset
        ],
        "models": model_results,
        "deltas_d2_vs_d1": deltas,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n" + format_markdown_table(payload))
    print(f"Saved structured results -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
