"""Offline unit tests for Decision2Engine (otk_decision.py) using mocked Decisions API."""
from __future__ import annotations

from types import SimpleNamespace

from otk_decision import DEFAULT_DECISION_MODEL, Decision2Engine, DecisionGate


class _FakeDecisionsAPI:
    def __init__(self, answers_map: dict):
        self.answers_map = answers_map
        self.last_kwargs = None

    def create(self, **kwargs):
        self.last_kwargs = kwargs
        return SimpleNamespace(
            answers=self.answers_map,
            usage=SimpleNamespace(total_tokens=420),
        )


def _make_engine(answers_map: dict, model: str = DEFAULT_DECISION_MODEL) -> Decision2Engine:
    eng = Decision2Engine.__new__(Decision2Engine)
    eng.client = SimpleNamespace(decisions=_FakeDecisionsAPI(answers_map))
    eng.model = model
    eng.calls_count = 0
    eng.total_tokens = 0
    eng.total_latency_s = 0.0
    eng.history = []
    return eng


def test_default_model_and_backward_compat_alias():
    assert DEFAULT_DECISION_MODEL == "gemini-decision-2"
    assert DecisionGate is Decision2Engine


def test_triage_screen_state_fast_handles_loading_spinner():
    answers = {
        "ui_blocker": SimpleNamespace(type="choice", choice="loading_spinner", confidence=0.91, probabilities={"loading_spinner": 0.91, "none": 0.09}),
        "stuck_cause": SimpleNamespace(type="choice", choice="progressing", confidence=0.82, probabilities={"progressing": 0.82}),
        "has_error_toast": SimpleNamespace(type="noul", noul=0.04, confidence=0.96),
        "needs_highres_twin": SimpleNamespace(type="noul", noul=0.12, confidence=0.88),
        "progress_score": SimpleNamespace(type="score", score=1.8, confidence=0.77, probabilities={"2": 0.8}, legend={"2": "Mid"}),
    }
    eng = _make_engine(answers)
    res = eng.triage_screen_state(b"\xff\xd8fakejpeg", "Complete benchmark", "click(500,500)")
    assert res["ui_blocker"] == "loading_spinner"
    assert res["fast_handled"] is True
    assert "wait(ms=2500)" in res["hint"]
    assert eng.calls_count == 1 and eng.total_tokens == 420


def test_verify_done_consensus_gate():
    # Rejects premature done when screen is still mid-task
    eng_mid = _make_engine(
        {
            "task_completed": SimpleNamespace(type="noul", noul=0.18, confidence=0.82),
            "screen_phase": SimpleNamespace(type="choice", choice="mid_task", confidence=0.94, probabilities={"mid_task": 0.94}),
            "completion_rubric": SimpleNamespace(type="score", score=1.1, confidence=0.80, probabilities={}, legend={}),
        }
    )
    out_mid = eng_mid.verify_done(b"\xff\xd8fake", "Finish all 4 tracks", "Done!")
    assert out_mid["completed"] is False
    assert out_mid["phase"] == "mid_task"

    # Accepts genuine COMPLETED screen
    eng_done = _make_engine(
        {
            "task_completed": SimpleNamespace(type="noul", noul=0.96, confidence=0.96),
            "screen_phase": SimpleNamespace(type="choice", choice="final_completed", confidence=0.98, probabilities={"final_completed": 0.98}),
            "completion_rubric": SimpleNamespace(type="score", score=2.92, confidence=0.95, probabilities={}, legend={}),
        }
    )
    out_done = eng_done.verify_done(b"\xff\xd8fake", "Finish all 4 tracks", "Score 95/100")
    assert out_done["completed"] is True
    assert out_done["score"] > 2.5


def test_safety_guardrail_blocks_checkout():
    eng = _make_engine(
        {
            "risk_category": SimpleNamespace(type="choice", choice="payment_checkout", confidence=0.93, probabilities={"payment_checkout": 0.93}),
            "require_user_confirm": SimpleNamespace(type="noul", noul=0.89, confidence=0.89),
        }
    )
    risk = eng.assess_safety_risk(b"\xff\xd8fake", "click(x=700, y=820)")
    assert risk["blocked"] is True
    assert risk["risk_category"] == "payment_checkout"


def test_before_after_pair_verification():
    eng = _make_engine(
        {
            "action_succeeded": SimpleNamespace(type="noul", noul=0.88, confidence=0.88),
            "transition_type": SimpleNamespace(type="choice", choice="intended_progress", confidence=0.90, probabilities={"intended_progress": 0.90}),
        }
    )
    res = eng.verify_action_pair(b"\xff\xd8before", b"\xff\xd8after", "drag node wire")
    assert res["succeeded"] is True
    assert res["transition"] == "intended_progress"
    assert eng.history[-1]["num_images"] == 2
