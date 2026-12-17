"""Offline unit tests for LiveScreenAgent v8.0 guardrails & stuck-reset logic."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace

from live_agent import LiveScreenAgent, build_tools, parse_args


def _make_stub_agent(**overrides) -> LiveScreenAgent:
    args = SimpleNamespace(
        model="gemini-4-live",
        decision_model="gemini-decision-2",
        decision_triage=False,
        no_decision_triage=True,
        safety_guard=False,
        no_verify_done=True,
        no_twin=True,
        with_advisor=False,
        no_advisor=True,
        compact_every=22,
        max_compacts=20,
        live=False,
        once=True,
        delay=0.0,
        max_seconds=60.0,
        thinking_level="",
        monitor=1,
        fps=0.35,
        diff_threshold=5.0,
        max_width=1280,
        quality=75,
        resolution="medium",
        no_grid=False,
        min_y=110,
        max_y=958,
        run_dir="",
        save_frames=False,
        verbose=False,
        test_capture=False,
        open_url="",
        app_window=False,
        close_app_on_exit=False,
        focus_window="",
        maximize=False,
        flow_tools=False,
        payload_file="",
        task="",
        task_file="",
    )
    for k, v in overrides.items():
        setattr(args, k, v)

    agent = LiveScreenAgent.__new__(LiveScreenAgent)
    agent.args = args
    agent.decision_gate = None
    agent.twin_advisor = None
    agent.advisor = None
    agent.is_non_blocking = True
    agent.current_task_text = "Test task"
    agent.stale_streak = 0
    agent.recovery_stage = 0
    agent.zoom_assists = 0
    agent.arbiter_calls = 0
    agent.decision_triage_calls = 0
    agent.decision_fast_saves = 0
    agent.safety_blocks = 0
    agent.last_advisor_step = -99
    agent.done_rejects = 0
    agent.dead_clicks = []
    agent.recent_twin_advice = []
    agent.active_zoom_box = None
    agent.zoom_armed_at = 0.0
    agent.zoom_cooldown = 0
    agent.compact_event = asyncio.Event()
    agent.pending_handoff_note = ""
    agent.compacts_done = 0
    agent.consecutive_stuck_compacts = 0
    agent.session_actions = 0
    agent.action_digest = []
    agent.recent_actions = []
    agent.stop_event = asyncio.Event()
    agent.force_frame_event = asyncio.Event()
    agent.task_active = True
    agent.in_tool_call = False
    agent.t_session_start = 0.0
    agent.t_task_start = 0.0
    agent.t_last_model_input = 0.0
    agent.frames_sent = 0
    agent.frame_bytes_sent = 0
    agent.actions_done = 0
    agent.events_log = []
    agent.usage_samples = []
    agent.last_usage = {}
    agent.loop = None
    agent.run_dir = None
    agent.kill_switch = SimpleNamespace(triggered=SimpleNamespace(is_set=lambda: False), suppress_for=lambda _s: None)
    agent.executor = SimpleNamespace(dry_run=True)
    return agent


def test_viewport_guardrail_blocks_tabs_and_taskbar():
    agent = _make_stub_agent(min_y=110, max_y=958)
    assert agent._check_viewport_y(50)["blocked"] is True
    assert agent._check_viewport_y(985)["blocked"] is True
    assert agent._check_viewport_y(500) is None


def test_drag_respects_viewport_guardrail():
    agent = _make_stub_agent(min_y=110, max_y=958)
    res = asyncio.run(agent._execute_call("drag", {"x1": 300, "y1": 50, "x2": 500, "y2": 500}))
    assert res["ok"] is False and res.get("blocked") is True
    assert agent.actions_done == 0


def test_stuck_compacts_reset_on_passive_tool_screen_change():
    agent = _make_stub_agent()
    agent.consecutive_stuck_compacts = 3
    agent.dead_clicks = [(400, 400)]
    agent.stale_streak = 2
    # Even a passive tool (type_text / press_key) that causes a screen transition MUST reset bailout counter!
    asyncio.run(agent._check_stuck_and_advise(b"fake", g_diff=4.2, l_diff=12.0, tool="press_key", args={"combo": "enter"}))
    assert agent.consecutive_stuck_compacts == 0
    assert agent.dead_clicks == []
    assert agent.stale_streak == 0


def test_build_tools_clean_no_exit_zoom():
    tools = build_tools("NON_BLOCKING", enable_flow_tools=False)
    names = {fd.name for fd in tools[0].function_declarations}
    assert "click" in names and "drag" in names and "done" in names
    assert "exit_zoom" not in names
