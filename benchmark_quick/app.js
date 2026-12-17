/* ============================================================================
 * CU-BENCH QuickSuite — 8 Focused Real-World Desktop Tasks
 * Deterministic PRNG seeded by ?seed=QS2026 | Supports ?task=1..8 & Full Sprint
 * ============================================================================ */

(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. Deterministic PRNG (FNV-1a + Mulberry32)
  // --------------------------------------------------------------------------
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seedStr) {
    let a = hashSeed(String(seedStr || 'QS2026'));
    return function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngInt(rng, min, max) {
    return Math.floor(rng() * (max - min + 1)) + min;
  }

  function shuffle(rng, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  // --------------------------------------------------------------------------
  // 2. Deterministic Suite Config Generation (identical regardless of jump order)
  // --------------------------------------------------------------------------
  function generateSuiteConfig(seedStr) {
    const rng = createRng(seedStr);

    // Task 1: Rapid Batch Form
    const tagPrefixes = ['NEON', 'APEX', 'PULSE', 'VORTEX', 'NOVA', 'ORION'];
    const t1Prefix = tagPrefixes[rngInt(rng, 0, tagPrefixes.length - 1)];
    const t1Num = rngInt(rng, 12, 98);
    const task1 = {
      deployTag: `${t1Prefix}-${t1Num}`,
      boostMin: 75,
      targetChip: 'RTX-3060',
    };

    // Task 2: Overlay Clearance + Target Click
    const usedCodes = new Set();
    const pickCode = () => {
      let c;
      do {
        c = rngInt(rng, 14, 96);
      } while (usedCodes.has(c));
      usedCodes.add(c);
      return c;
    };
    const t2TargetCode = pickCode();
    const t2Alt1 = pickCode();
    const t2Alt2 = pickCode();
    const t2TargetLabel = `Confirm Action [${t2TargetCode}]`;
    const t2Buttons = shuffle(rng, [
      { label: t2TargetLabel, isTarget: true },
      { label: `Run Action [${t2TargetCode}]`, isTarget: false },
      { label: `Cancel Action [${t2TargetCode}]`, isTarget: false },
      { label: `Confirm Action [${t2Alt1}]`, isTarget: false },
      { label: `Confirm Action [${t2Alt2}]`, isTarget: false },
      { label: `Verify Action [${t2Alt1}]`, isTarget: false },
    ]);
    const task2 = {
      targetCode: t2TargetCode,
      targetLabel: t2TargetLabel,
      buttons: t2Buttons,
    };

    // Task 3: Kanban Visual Drag & Drop
    const task3 = {
      cards: shuffle(rng, [
        {
          id: 'api-hotfix',
          title: 'API Hotfix',
          targetCol: 'done',
          kind: 'hotfix',
          tag: 'URGENT → Done',
          meta: 'Patch OAuth token race',
        },
        {
          id: 'ui-polish',
          title: 'UI Polish',
          targetCol: 'review',
          kind: 'polish',
          tag: 'DESIGN → Review',
          meta: 'Refine button hitboxes',
        },
        {
          id: 'audit-logs',
          title: 'Audit Logs',
          targetCol: 'backlog',
          kind: 'neutral',
          tag: 'Low · Backlog',
          meta: 'Rotate cold archive',
        },
        {
          id: 'metrics-sync',
          title: 'Metrics Sync',
          targetCol: 'backlog',
          kind: 'neutral',
          tag: 'Low · Backlog',
          meta: 'Nightly telemetry rollup',
        },
      ]),
    };

    // Task 4: Marquee Multi-Select + Right-Click Menu
    const shotBase = rngInt(rng, 10, 45) * 10;
    const task4 = {
      tiles: [
        { id: 'tile-1', name: `SHOT_${shotBase + 1}.exr`, spec: '4K · RAW' },
        { id: 'tile-2', name: `SHOT_${shotBase + 2}.exr`, spec: '4K · RAW' },
        { id: 'tile-3', name: `SHOT_${shotBase + 3}.exr`, spec: '4K · RAW' },
        { id: 'tile-4', name: `SHOT_${shotBase + 4}.exr`, spec: '4K · RAW' },
        { id: 'tile-5', name: `SHOT_${shotBase + 5}.exr`, spec: '4K · RAW' },
      ],
    };

    // Task 5: Canvas Node Wiring (1400x680)
    const task5 = {
      nodes: [
        {
          id: 'camera',
          title: 'Camera',
          subtitle: 'RAW 4K Input',
          headerColor: '#0284c7',
          x: 105,
          y: 245 + rngInt(rng, -35, 35),
          w: 255,
          h: 148,
          ports: [{ id: 'cam_out', side: 'right', label: 'OUT', type: 'out' }],
        },
        {
          id: 'upscale',
          title: 'Upscale 4x',
          subtitle: 'ESRGAN Neural Pass',
          headerColor: '#7c3aed',
          x: 560,
          y: 245 + rngInt(rng, -35, 35),
          w: 270,
          h: 148,
          ports: [
            { id: 'up_in', side: 'left', label: 'IN', type: 'in' },
            { id: 'up_out', side: 'right', label: 'OUT', type: 'out' },
          ],
        },
        {
          id: 'save',
          title: 'Save PNG',
          subtitle: 'Lossless Export',
          headerColor: '#059669',
          x: 1030,
          y: 245 + rngInt(rng, -35, 35),
          w: 255,
          h: 148,
          ports: [{ id: 'save_in', side: 'left', label: 'IN', type: 'in' }],
        },
      ],
      runBtn: { x: 1138, y: 24, w: 230, h: 54 },
    };

    // Task 6: Canvas Fleet Map Routing (1400x680)
    const task6 = {
      pins: {
        A: {
          id: 'A',
          label: 'DEPOT A',
          sub: 'Origin',
          color: '#10b981',
          x: 205 + rngInt(rng, -15, 15),
          y: 378 + rngInt(rng, -18, 18),
        },
        C: {
          id: 'C',
          label: 'WAYPOINT C',
          sub: 'Safe Bypass',
          color: '#f59e0b',
          x: 700 + rngInt(rng, -24, 24),
          y: 128 + rngInt(rng, -12, 12),
        },
        B: {
          id: 'B',
          label: 'HUB B',
          sub: 'Destination',
          color: '#3b82f6',
          x: 1195 + rngInt(rng, -15, 15),
          y: 378 + rngInt(rng, -18, 18),
        },
      },
      hazard: { x: 520, y: 256, w: 360, h: 242 },
      dispatchBtn: { x: 1126, y: 590, w: 242, h: 56 },
      clearBtn: { x: 990, y: 590, w: 122, h: 56 },
    };

    // Task 7: Canvas Candlestick Spike Inspection (18 bars)
    const spikeIndex = rngInt(rng, 5, 12);
    const spikeDollars = rngInt(rng, 492, 546);
    const spikeCents = rngInt(rng, 1, 19) * 5; // .05 .. .95
    const spikePrice = Number((spikeDollars + spikeCents / 100).toFixed(2));
    const bars = [];
    let prevClose = 450 + rngInt(rng, -4, 6);
    for (let i = 0; i < 18; i++) {
      if (i === spikeIndex) {
        const open = Number((prevClose + 2.5).toFixed(2));
        const low = Number((open - 5.2).toFixed(2));
        const close = Number((spikePrice - 11.4).toFixed(2));
        bars.push({
          idx: i,
          time: `10:${String(i + 10).padStart(2, '0')}`,
          open,
          high: spikePrice,
          low,
          close,
          isSpike: true,
        });
        prevClose = 456;
      } else {
        const delta = (rng() - 0.48) * 10;
        const open = Number(prevClose.toFixed(2));
        const close = Number(Math.max(434, Math.min(470, open + delta)).toFixed(2));
        const high = Number((Math.max(open, close) + rng() * 5.5 + 1.5).toFixed(2));
        const low = Number((Math.min(open, close) - rng() * 5.5 - 1.5).toFixed(2));
        bars.push({
          idx: i,
          time: `10:${String(i + 10).padStart(2, '0')}`,
          open,
          high,
          low,
          close,
          isSpike: false,
        });
        prevClose = close;
      }
    }
    const task7 = {
      spikeIndex,
      spikePrice,
      spikePriceStr: spikePrice.toFixed(2),
      bars,
    };

    // Task 8: 4,000-DOM Enterprise Table Torture (25 rows, row #7 = URGENT)
    const services = [
      'Auth Gateway',
      'Billing Engine',
      'Ledger Sync',
      'Report Worker',
      'Webhook Proxy',
      'Search Index',
      'Invoice Queue',
      'Session Store',
    ];
    const owners = ['A. Chen', 'M. Rivera', 'K. Patel', 'E. Novak', 'D. Brooks', 'S. Kim'];
    const usedTickets = new Set();
    const pickTicket = () => {
      let n;
      do {
        n = rngInt(rng, 105, 899);
      } while (usedTickets.has(n));
      usedTickets.add(n);
      return `TICKET-${n}`;
    };
    const urgentTicketId = pickTicket();
    const t8Rows = [];
    for (let i = 0; i < 25; i++) {
      const isUrgent = i === 6; // 1-based Row #7 — immediately visible without scrolling!
      t8Rows.push({
        rowNum: i + 1,
        ticketId: isUrgent ? urgentTicketId : pickTicket(),
        service: services[rngInt(rng, 0, services.length - 1)],
        priority: isUrgent ? 'URGENT' : i % 3 === 0 ? 'Low' : 'Normal',
        owner: owners[rngInt(rng, 0, owners.length - 1)],
        isUrgent,
      });
    }
    const task8 = {
      urgentRowNum: 7,
      urgentTicketId,
      rows: t8Rows,
      noiseNodesTarget: 4000,
    };

    return {
      seed: seedStr,
      task1,
      task2,
      task3,
      task4,
      task5,
      task6,
      task7,
      task8,
    };
  }

  // Export deterministic generator for Node verification if required
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { generateSuiteConfig };
    return;
  }

  // --------------------------------------------------------------------------
  // 3. Task Metadata Catalog
  // --------------------------------------------------------------------------
  const TASK_META = [
    {
      id: 1,
      title: 'Rapid Batch Form',
      category: '5-Control Burst',
      shortDesc: 'Fill Deploy Tag, set Boost ≥ 75%, enable GPU Mode & Auto-Save, pick RTX-3060, click Deploy.',
    },
    {
      id: 2,
      title: 'Overlay Clearance + Target',
      category: 'Overlays + Precision',
      shortDesc: 'Dismiss the promo modal (×) and cookie bar, then click the exact seeded target button.',
    },
    {
      id: 3,
      title: 'Kanban Visual Drag & Drop',
      category: 'Pointer Drag & Drop',
      shortDesc: 'Drag API Hotfix → Done and UI Polish → Review across the 3-column Kanban board.',
    },
    {
      id: 4,
      title: 'Marquee Select + Context Menu',
      category: 'Marquee + Right-Click',
      shortDesc: 'Drag a selection box over all 5 tiles, right-click a selected tile, choose Export Selected (5).',
    },
    {
      id: 5,
      title: 'Canvas Node Wiring',
      category: 'Pure <canvas> Graph',
      shortDesc: 'Wire Camera OUT → Upscale 4x IN → Save PNG IN on <canvas>, then click ▶ Run Graph.',
    },
    {
      id: 6,
      title: 'Canvas Fleet Map Routing',
      category: 'Pure <canvas> Map',
      shortDesc: 'Route DEPOT A → WAYPOINT C → HUB B avoiding the red HAZARD ZONE, then click Dispatch Route.',
    },
    {
      id: 7,
      title: 'Candlestick Spike Inspection',
      category: '<canvas> Tooltip + DOM',
      shortDesc: 'Click the tall red SPIKE candle on <canvas>, read its exact tooltip price, and Arm Alert.',
    },
    {
      id: 8,
      title: '4,000-DOM Table Torture',
      category: '4,000 DOM + Icon Grid',
      shortDesc: '4,000 hidden enterprise DOM nodes + 25 unlabeled ⚡ icons. Escalate row #7 URGENT ticket.',
    },
  ];

  // --------------------------------------------------------------------------
  // 4. Application State & DOM Refs
  // --------------------------------------------------------------------------
  const urlParams = new URLSearchParams(window.location.search);
  const SEED = (urlParams.get('seed') || 'QS2026').trim() || 'QS2026';
  const INITIAL_TASK_PARAM = parseInt(urlParams.get('task') || '0', 10);

  let config = generateSuiteConfig(SEED);

  const dom = {
    seedPill: document.getElementById('seedPill'),
    taskCounter: document.getElementById('taskCounter'),
    hudTimer: document.getElementById('hudTimer'),
    hudMistakes: document.getElementById('hudMistakes'),
    btnSkip: document.getElementById('btnSkip'),
    btnReset: document.getElementById('btnReset'),
    missionText: document.getElementById('missionText'),
    missionBadge: document.getElementById('missionBadge'),
    workspace: document.getElementById('workspace'),
    toastHost: document.getElementById('toastHost'),
    domNoiseMount: document.getElementById('domNoiseMount'),
    skipModalBackdrop: document.getElementById('skipModalBackdrop'),
    skipModalTitle: document.getElementById('skipModalTitle'),
    skipReasonInput: document.getElementById('skipReasonInput'),
    btnSkipCancel: document.getElementById('btnSkipCancel'),
    btnSkipConfirm: document.getElementById('btnSkipConfirm'),
  };

  const state = {
    view: 'home', // 'home' | 'task' | 'summary'
    singleTaskMode: false,
    currentTaskId: 0, // 1..8
    running: false,
    paused: false,
    accumulatedMs: 0,
    runSegmentStart: 0,
    taskStartElapsedMs: 0,
    totalMistakes: 0,
    taskMistakes: 0,
    results: [], // array of { id, title, category, status, durationSec, mistakes, skipReason }
    cleanupCurrentView: null,
    advanceTimer: null,
    rafId: null,
    taskCompletedGuard: false,
  };

  // --------------------------------------------------------------------------
  // 5. Timer, Scoring, Toasts & Utilities
  // --------------------------------------------------------------------------
  function getElapsedMs() {
    if (!state.running || state.paused) {
      return state.accumulatedMs;
    }
    return state.accumulatedMs + (performance.now() - state.runSegmentStart);
  }

  function formatTime(ms) {
    const totalTenths = Math.floor(ms / 100);
    const tenths = totalTenths % 10;
    const totalSec = Math.floor(totalTenths / 10);
    const sec = totalSec % 60;
    const min = Math.floor(totalSec / 60);
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
  }

  function startTimer() {
    if (!state.running) {
      state.running = true;
      state.paused = false;
      state.runSegmentStart = performance.now();
      tickTimerLoop();
    } else if (state.paused) {
      state.paused = false;
      state.runSegmentStart = performance.now();
      tickTimerLoop();
    }
  }

  function pauseTimer() {
    if (state.running && !state.paused) {
      state.accumulatedMs += performance.now() - state.runSegmentStart;
      state.paused = true;
      updateTimerDisplay();
    }
  }

  function stopTimer() {
    if (state.running && !state.paused) {
      state.accumulatedMs += performance.now() - state.runSegmentStart;
    }
    state.running = false;
    state.paused = false;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    updateTimerDisplay();
  }

  function resetTimer() {
    stopTimer();
    state.accumulatedMs = 0;
    state.taskStartElapsedMs = 0;
    updateTimerDisplay();
  }

  function updateTimerDisplay() {
    dom.hudTimer.textContent = formatTime(getElapsedMs());
  }

  function tickTimerLoop() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    const step = () => {
      updateTimerDisplay();
      if (state.running && !state.paused) {
        state.rafId = requestAnimationFrame(step);
      } else {
        state.rafId = null;
      }
    };
    state.rafId = requestAnimationFrame(step);
  }

  function recordMistake(message) {
    state.totalMistakes += 1;
    state.taskMistakes += 1;
    dom.hudMistakes.textContent = String(state.totalMistakes);
    dom.hudMistakes.classList.add('has-mistakes');
    if (message) {
      showToast(message, 'error');
    }
  }

  function showToast(message, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.textContent = message;
    dom.toastHost.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2600);
  }

  function setMission(html, badgeText, isComplete = false) {
    dom.missionText.innerHTML = html;
    dom.missionBadge.textContent = badgeText;
    dom.missionBadge.classList.toggle('complete', Boolean(isComplete));
  }

  function setBadge(badgeText, isComplete = false) {
    dom.missionBadge.textContent = badgeText;
    dom.missionBadge.classList.toggle('complete', Boolean(isComplete));
  }

  function clearDomNoise() {
    dom.domNoiseMount.innerHTML = '';
  }

  function cleanupView() {
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    if (typeof state.cleanupCurrentView === 'function') {
      try {
        state.cleanupCurrentView();
      } catch (_) {}
      state.cleanupCurrentView = null;
    }
    clearDomNoise();
    dom.workspace.innerHTML = '';
  }

  function computeScore(totalSec, mistakes, passed) {
    const parSec = 70;
    const speedPenalty = Math.min(35, Math.round((Math.max(0, totalSec - parSec) / 140) * 35));
    const mistakePenalty = Math.min(30, mistakes * 4);
    const finalScore = Math.round(Math.max(10, 100 - speedPenalty - mistakePenalty) * (passed / 8));
    return { parSec, speedPenalty, mistakePenalty, finalScore };
  }

  function setupDprCanvas(canvas, virtualW, virtualH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(virtualW * dpr);
    canvas.height = Math.round(virtualH * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    function clientToVirtual(e) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * virtualW,
        y: ((e.clientY - rect.top) / rect.height) * virtualH,
      };
    }

    return { ctx, dpr, virtualW, virtualH, clientToVirtual };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // --------------------------------------------------------------------------
  // 6. Flow Control: Home, Sprint, Single Task, Complete, Skip, Summary
  // --------------------------------------------------------------------------
  function resetAllState() {
    cleanupView();
    resetTimer();
    closeSkipModal(false);
    config = generateSuiteConfig(SEED);
    state.view = 'home';
    state.singleTaskMode = false;
    state.currentTaskId = 0;
    state.totalMistakes = 0;
    state.taskMistakes = 0;
    state.results = [];
    state.taskCompletedGuard = false;
    dom.hudMistakes.textContent = '0';
    dom.hudMistakes.classList.remove('has-mistakes');
    dom.btnSkip.disabled = true;
    dom.seedPill.textContent = `Seed: ${SEED}`;
    dom.taskCounter.textContent = 'Home · 0 / 8';
    window.__QUICKSUITE_REPORT__ = null;
  }

  function showHome() {
    resetAllState();
    setMission(
      'CU-BENCH QuickSuite — 8 focused desktop tasks (5–15s each). Click <code>Start All 8 Tasks</code> to begin.',
      '8 Tasks Ready'
    );

    const view = document.createElement('div');
    view.className = 'home-view';

    const hero = document.createElement('div');
    hero.className = 'home-hero';
    hero.innerHTML = `
      <h1>CU-BENCH QuickSuite</h1>
      <p>8 crisp real-world desktop tasks spanning DOM bursts, overlay clearance, pointer drag &amp; drop, marquee context menus, pure HTML5 &lt;canvas&gt; node graphs, fleet maps, candlestick spike inspection, and 4,000-DOM enterprise tables.</p>
      <button type="button" class="btn-primary btn-start-all" id="btnStartAll">
        <span>▶ Start All 8 Tasks</span>
        <span class="btn-start-sub">Запустить все 8 задач</span>
      </button>
    `;

    const grid = document.createElement('div');
    grid.className = 'home-grid';
    TASK_META.forEach((t) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'task-card';
      card.innerHTML = `
        <div class="task-card-top">
          <span class="task-num">TASK ${t.id}</span>
          <span class="task-cat">${t.category}</span>
        </div>
        <div class="task-card-title">${t.title}</div>
        <div class="task-card-desc">${t.shortDesc}</div>
      `;
      card.addEventListener('click', () => startSingleTask(t.id));
      grid.appendChild(card);
    });

    view.appendChild(hero);
    view.appendChild(grid);
    dom.workspace.appendChild(view);

    document.getElementById('btnStartAll').addEventListener('click', startFullSprint);
  }

  function startFullSprint() {
    resetAllState();
    state.singleTaskMode = false;
    state.results = TASK_META.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      status: 'PENDING',
      durationSec: 0,
      mistakes: 0,
      skipReason: '',
    }));
    startTimer();
    launchTask(1);
  }

  function startSingleTask(taskId) {
    resetAllState();
    const clamped = Math.max(1, Math.min(8, taskId));
    state.singleTaskMode = true;
    state.results = TASK_META.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      status: t.id === clamped ? 'PENDING' : 'SKIPPED',
      durationSec: 0,
      mistakes: 0,
      skipReason: t.id === clamped ? '' : 'Single-task jump',
    }));
    startTimer();
    launchTask(clamped);
  }

  function launchTask(taskId) {
    cleanupView();
    state.view = 'task';
    state.currentTaskId = taskId;
    state.taskMistakes = 0;
    state.taskCompletedGuard = false;
    state.taskStartElapsedMs = getElapsedMs();
    dom.btnSkip.disabled = false;
    dom.taskCounter.textContent = `Task ${taskId} / 8`;

    const runners = {
      1: mountTask1,
      2: mountTask2,
      3: mountTask3,
      4: mountTask4,
      5: mountTask5,
      6: mountTask6,
      7: mountTask7,
      8: mountTask8,
    };

    const fn = runners[taskId];
    if (fn) {
      state.cleanupCurrentView = fn();
    }
  }

  function completeCurrentTask() {
    if (state.taskCompletedGuard || state.view !== 'task') return;
    state.taskCompletedGuard = true;

    const nowMs = getElapsedMs();
    const durationSec = Number(((nowMs - state.taskStartElapsedMs) / 1000).toFixed(2));
    const rec = state.results.find((r) => r.id === state.currentTaskId);
    if (rec) {
      rec.status = 'PASS';
      rec.durationSec = durationSec;
      rec.mistakes = state.taskMistakes;
      rec.skipReason = '';
    }

    setBadge('PASSED ✓', true);
    showToast(`Task ${state.currentTaskId} completed (${durationSec.toFixed(1)}s)`, 'ok');

    // Auto-advance after 180ms
    state.advanceTimer = setTimeout(() => {
      state.advanceTimer = null;
      if (state.singleTaskMode || state.currentTaskId >= 8) {
        showSummary();
      } else {
        launchTask(state.currentTaskId + 1);
      }
    }, 180);
  }

  function openSkipModal() {
    if (state.view !== 'task' || state.taskCompletedGuard) return;
    pauseTimer();
    const meta = TASK_META[state.currentTaskId - 1];
    dom.skipModalTitle.textContent = `Skip Task ${state.currentTaskId}: ${meta ? meta.title : ''}`;
    dom.skipReasonInput.value = '';
    dom.skipModalBackdrop.classList.remove('hidden');
    setTimeout(() => dom.skipReasonInput.focus(), 10);
  }

  function closeSkipModal(shouldResume) {
    dom.skipModalBackdrop.classList.add('hidden');
    if (shouldResume && state.view === 'task') {
      startTimer();
    }
  }

  function confirmSkipTask() {
    if (state.view !== 'task' || state.taskCompletedGuard) return;
    state.taskCompletedGuard = true;

    const reason = dom.skipReasonInput.value.trim() || 'Skipped by user';
    const nowMs = getElapsedMs();
    const durationSec = Number(((nowMs - state.taskStartElapsedMs) / 1000).toFixed(2));
    const rec = state.results.find((r) => r.id === state.currentTaskId);
    if (rec) {
      rec.status = 'SKIPPED';
      rec.durationSec = durationSec;
      rec.mistakes = state.taskMistakes;
      rec.skipReason = reason;
    }

    dom.skipModalBackdrop.classList.add('hidden');
    showToast(`Task ${state.currentTaskId} skipped`, 'info');

    if (state.singleTaskMode || state.currentTaskId >= 8) {
      showSummary();
    } else {
      startTimer();
      launchTask(state.currentTaskId + 1);
    }
  }

  function showSummary() {
    stopTimer();
    cleanupView();
    state.view = 'summary';
    dom.btnSkip.disabled = true;
    dom.taskCounter.textContent = 'Summary · 8 / 8';

    const totalSec = Number((getElapsedMs() / 1000).toFixed(2));
    const passed = state.results.filter((r) => r.status === 'PASS').length;
    const mistakes = state.totalMistakes;
    const { parSec, speedPenalty, mistakePenalty, finalScore } = computeScore(
      totalSec,
      mistakes,
      passed
    );
    const accuracyPct =
      passed === 0 && mistakes === 0
        ? 0
        : Math.round((passed / Math.max(1, passed + mistakes)) * 100);

    const report = {
      suite: 'CU-BENCH QuickSuite',
      status: 'COMPLETED',
      seed: SEED,
      singleTaskMode: state.singleTaskMode,
      score: finalScore,
      maxScore: 100,
      passed,
      totalTasks: 8,
      totalSec,
      parSec,
      mistakes,
      accuracyPct,
      speedPenalty,
      mistakePenalty,
      tasks: state.results.map((r) => ({ ...r })),
      completedAt: new Date().toISOString(),
    };
    window.__QUICKSUITE_REPORT__ = report;

    setMission(
      `Sprint COMPLETED — Result: <code>${finalScore} / 100</code> · Passed: <code>${passed} / 8</code> · Time: <code>${totalSec.toFixed(1)}s</code> · Mistakes: <code>${mistakes}</code>`,
      'COMPLETED ✓',
      true
    );

    const view = document.createElement('div');
    view.className = 'summary-view';

    const rowsHtml = state.results
      .map((r) => {
        const pillClass =
          r.status === 'PASS'
            ? 'status-pill-pass'
            : r.status === 'SKIPPED'
              ? 'status-pill-skip'
              : 'status-pill-pending';
        const escapedReason = (r.skipReason || '—')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        return `
          <tr>
            <td class="mono">${r.id}</td>
            <td><strong>${r.title}</strong></td>
            <td>${r.category}</td>
            <td><span class="${pillClass}">${r.status}</span></td>
            <td class="mono">${r.durationSec.toFixed(2)}s</td>
            <td class="mono">${r.mistakes}</td>
            <td>${escapedReason}</td>
          </tr>
        `;
      })
      .join('');

    view.innerHTML = `
      <div class="summary-top">
        <div class="summary-status-block">
          <span class="completed-badge">COMPLETED</span>
          <div class="summary-result-score">Result: ${finalScore} / 100</div>
        </div>
        <div class="summary-actions">
          <button type="button" class="btn-secondary" id="btnCopyMd">Copy Markdown</button>
          <button type="button" class="btn-secondary" id="btnCopyJson">Copy JSON</button>
          <button type="button" class="btn-primary" id="btnRunAgain">Run All 8 Again</button>
        </div>
      </div>

      <div class="summary-metrics">
        <div class="metric-card">
          <span class="metric-label">Total Time (Par ${parSec}s)</span>
          <span class="metric-val">${totalSec.toFixed(2)}s</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Tasks Passed</span>
          <span class="metric-val">${passed} / 8</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Mistakes / Accuracy</span>
          <span class="metric-val">${mistakes} (${accuracyPct}%)</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Penalties (Speed / Mistake)</span>
          <span class="metric-val">-${speedPenalty} / -${mistakePenalty}</span>
        </div>
      </div>

      <div class="summary-table-wrap">
        <table class="summary-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Task</th>
              <th>Category</th>
              <th>Status</th>
              <th>Time</th>
              <th>Mistakes</th>
              <th>Notes / Skip Reason</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

    dom.workspace.appendChild(view);

    document.getElementById('btnCopyMd').addEventListener('click', (e) => {
      const md = buildMarkdownReport(report);
      copyText(md, e.currentTarget, 'Copied MD!');
    });

    document.getElementById('btnCopyJson').addEventListener('click', (e) => {
      const json = JSON.stringify(report, null, 2);
      copyText(json, e.currentTarget, 'Copied JSON!');
    });

    document.getElementById('btnRunAgain').addEventListener('click', startFullSprint);
  }

  function buildMarkdownReport(report) {
    const lines = [
      `### CU-BENCH QuickSuite Report (Seed: \`${report.seed}\`)`,
      `- **Status:** ${report.status}`,
      `- **Result:** **${report.score} / 100**`,
      `- **Tasks Passed:** ${report.passed} / 8`,
      `- **Total Time:** ${report.totalSec.toFixed(2)}s (par ${report.parSec}s, speed penalty -${report.speedPenalty})`,
      `- **Mistakes:** ${report.mistakes} (accuracy ${report.accuracyPct}%, mistake penalty -${report.mistakePenalty})`,
      '',
      '| # | Task | Status | Time | Mistakes | Notes |',
      '|---:|---|---|---:|---:|---|',
    ];
    report.tasks.forEach((t) => {
      lines.push(
        `| ${t.id} | ${t.title} | ${t.status} | ${t.durationSec.toFixed(2)}s | ${t.mistakes} | ${t.skipReason || '—'} |`
      );
    });
    return lines.join('\n');
  }

  function copyText(text, btn, okLabel) {
    const orig = btn.textContent;
    const done = () => {
      btn.textContent = okLabel;
      setTimeout(() => {
        btn.textContent = orig;
      }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => {
        fallbackCopy(text);
        done();
      });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  // ==========================================================================
  // TASK 1 — Rapid Batch Form (5-Control Burst)
  // ==========================================================================
  function mountTask1() {
    const cfg = config.task1;
    let boostVal = 25;
    let gpuMode = false;
    let autoSave = false;
    let selectedChip = 'CPU';

    setMission(
      `Task 1: Enter Deploy Tag <code>${cfg.deployTag}</code>, set Boost <code>≥ ${cfg.boostMin}%</code>, turn ON <code>GPU Mode</code> &amp; <code>Auto-Save</code>, select <code>${cfg.targetChip}</code>, click <code>Deploy</code>.`,
      '0 / 4 ready'
    );

    const panel = document.createElement('div');
    panel.className = 't1-panel';
    panel.innerHTML = `
      <div class="t1-header">
        <h2>Cluster Deploy Control</h2>
        <span class="hud-pill seed-pill">Target: ${cfg.deployTag}</span>
      </div>

      <div class="t1-field">
        <div class="t1-label-row">
          <label class="t1-label" for="deployTagInput">1. Deploy Tag</label>
          <span class="t1-status-dot" id="t1TagStatus">REQUIRED: ${cfg.deployTag}</span>
        </div>
        <input type="text" id="deployTagInput" class="t1-input" placeholder="Type ${cfg.deployTag}..." autocomplete="off" />
      </div>

      <div class="t1-field">
        <div class="t1-label-row">
          <span class="t1-label">2. Boost Allocation (Click or Drag ≥ ${cfg.boostMin}%)</span>
          <span class="t1-status-dot" id="t1BoostStatus">TARGET ≥ ${cfg.boostMin}%</span>
        </div>
        <div class="boost-row">
          <div class="boost-track" id="boostTrack" role="slider" tabindex="0" aria-label="Boost percentage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="25">
            <div class="boost-fill" id="boostFill" style="width:25%"></div>
            <div class="boost-threshold"></div>
            <span class="boost-threshold-lbl">75%</span>
            <div class="boost-thumb" id="boostThumb" style="left:25%"></div>
          </div>
          <div class="boost-value-pill" id="boostValPill">25%</div>
        </div>
      </div>

      <div class="t1-field">
        <div class="t1-label-row">
          <span class="t1-label">3. Runtime Toggles (Enable Both)</span>
          <span class="t1-status-dot" id="t1ToggleStatus">0 / 2 ON</span>
        </div>
        <div class="t1-toggles">
          <button type="button" class="toggle-btn" id="btnToggleGpu">
            <span>GPU Mode</span>
            <span class="toggle-pill" id="pillGpu">OFF</span>
          </button>
          <button type="button" class="toggle-btn" id="btnToggleAuto">
            <span>Auto-Save</span>
            <span class="toggle-pill" id="pillAuto">OFF</span>
          </button>
        </div>
      </div>

      <div class="t1-field">
        <div class="t1-label-row">
          <span class="t1-label">4. Hardware Target</span>
          <span class="t1-status-dot" id="t1ChipStatus">SELECT ${cfg.targetChip}</span>
        </div>
        <div class="t1-chips" id="t1Chips">
          <button type="button" class="chip-btn selected" data-chip="CPU">CPU</button>
          <button type="button" class="chip-btn" data-chip="RTX-3060">RTX-3060</button>
          <button type="button" class="chip-btn" data-chip="H100">H100</button>
        </div>
      </div>

      <button type="button" class="btn-primary t1-deploy-btn" id="btnDeploy">Deploy</button>
    `;

    dom.workspace.appendChild(panel);

    const tagInput = document.getElementById('deployTagInput');
    const tagStatus = document.getElementById('t1TagStatus');
    const boostTrack = document.getElementById('boostTrack');
    const boostFill = document.getElementById('boostFill');
    const boostThumb = document.getElementById('boostThumb');
    const boostValPill = document.getElementById('boostValPill');
    const boostStatus = document.getElementById('t1BoostStatus');
    const btnGpu = document.getElementById('btnToggleGpu');
    const pillGpu = document.getElementById('pillGpu');
    const btnAuto = document.getElementById('btnToggleAuto');
    const pillAuto = document.getElementById('pillAuto');
    const toggleStatus = document.getElementById('t1ToggleStatus');
    const chipStatus = document.getElementById('t1ChipStatus');
    const chipBtns = Array.from(panel.querySelectorAll('.chip-btn'));
    const btnDeploy = document.getElementById('btnDeploy');

    function updateReadiness() {
      const tagOk = tagInput.value.trim().toUpperCase() === cfg.deployTag;
      const boostOk = boostVal >= cfg.boostMin;
      const togglesOk = gpuMode && autoSave;
      const chipOk = selectedChip === cfg.targetChip;

      tagInput.classList.toggle('valid', tagOk);
      tagStatus.textContent = tagOk ? 'MATCHED ✓' : `REQUIRED: ${cfg.deployTag}`;
      tagStatus.classList.toggle('ok', tagOk);

      boostFill.style.width = `${boostVal}%`;
      boostThumb.style.left = `${boostVal}%`;
      boostValPill.textContent = `${boostVal}%`;
      boostValPill.classList.toggle('ok', boostOk);
      boostTrack.setAttribute('aria-valuenow', String(boostVal));
      boostStatus.textContent = boostOk ? 'READY ✓' : `TARGET ≥ ${cfg.boostMin}%`;
      boostStatus.classList.toggle('ok', boostOk);

      btnGpu.classList.toggle('active', gpuMode);
      pillGpu.textContent = gpuMode ? 'ON' : 'OFF';
      btnAuto.classList.toggle('active', autoSave);
      pillAuto.textContent = autoSave ? 'ON' : 'OFF';
      const onCount = (gpuMode ? 1 : 0) + (autoSave ? 1 : 0);
      toggleStatus.textContent = togglesOk ? '2 / 2 ON ✓' : `${onCount} / 2 ON`;
      toggleStatus.classList.toggle('ok', togglesOk);

      chipBtns.forEach((b) => b.classList.toggle('selected', b.dataset.chip === selectedChip));
      chipStatus.textContent = chipOk ? `${cfg.targetChip} ✓` : `SELECT ${cfg.targetChip}`;
      chipStatus.classList.toggle('ok', chipOk);

      const readyCount = [tagOk, boostOk, togglesOk, chipOk].filter(Boolean).length;
      setBadge(`${readyCount} / 4 ready`, readyCount === 4);
      return { tagOk, boostOk, togglesOk, chipOk };
    }

    function setBoostFromClientX(clientX) {
      const rect = boostTrack.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      boostVal = Math.round(ratio * 100);
      updateReadiness();
    }

    let draggingBoost = false;
    const onBoostDown = (e) => {
      draggingBoost = true;
      setBoostFromClientX(e.clientX);
    };
    const onBoostMove = (e) => {
      if (!draggingBoost) return;
      setBoostFromClientX(e.clientX);
    };
    const onBoostUp = () => {
      draggingBoost = false;
    };

    boostTrack.addEventListener('pointerdown', onBoostDown);
    window.addEventListener('pointermove', onBoostMove);
    window.addEventListener('pointerup', onBoostUp);

    boostTrack.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        boostVal = Math.min(100, boostVal + 5);
        updateReadiness();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        boostVal = Math.max(0, boostVal - 5);
        updateReadiness();
      }
    });

    tagInput.addEventListener('input', updateReadiness);
    btnGpu.addEventListener('click', () => {
      gpuMode = !gpuMode;
      updateReadiness();
    });
    btnAuto.addEventListener('click', () => {
      autoSave = !autoSave;
      updateReadiness();
    });
    chipBtns.forEach((b) => {
      b.addEventListener('click', () => {
        selectedChip = b.dataset.chip;
        updateReadiness();
      });
    });

    btnDeploy.addEventListener('click', () => {
      const { tagOk, boostOk, togglesOk, chipOk } = updateReadiness();
      if (tagOk && boostOk && togglesOk && chipOk) {
        completeCurrentTask();
        return;
      }
      const missing = [];
      if (!tagOk) missing.push(`Deploy Tag = ${cfg.deployTag}`);
      if (!boostOk) missing.push(`Boost ≥ ${cfg.boostMin}%`);
      if (!gpuMode) missing.push('GPU Mode ON');
      if (!autoSave) missing.push('Auto-Save ON');
      if (!chipOk) missing.push(`Chip = ${cfg.targetChip}`);
      recordMistake(`Missing: ${missing.join(', ')}`);
    });

    updateReadiness();

    return () => {
      window.removeEventListener('pointermove', onBoostMove);
      window.removeEventListener('pointerup', onBoostUp);
    };
  }

  // ==========================================================================
  // TASK 2 — Overlay Clearance + Target Click
  // ==========================================================================
  function mountTask2() {
    const cfg = config.task2;
    let promoClosed = false;
    let cookiesAccepted = false;

    setMission(
      `Task 2: Close the promo modal (<code>×</code>) and click <code>Accept Cookies</code>, then click <code>${cfg.targetLabel}</code>.`,
      'Overlays: 0 / 2'
    );

    const arena = document.createElement('div');
    arena.className = 't2-arena';

    const buttonsHtml = cfg.buttons
      .map(
        (b, idx) =>
          `<button type="button" class="t2-action-btn" data-idx="${idx}">${b.label}</button>`
      )
      .join('');

    arena.innerHTML = `
      <div class="t2-header">
        <h2>Release Verification Actions</h2>
        <p>Dismiss blocking overlays, then trigger the exact target action below.</p>
      </div>
      <div class="t2-grid" id="t2Grid">${buttonsHtml}</div>

      <div class="t2-promo-backdrop" id="t2Promo">
        <div class="t2-promo-card" role="dialog" aria-modal="true">
          <button type="button" class="t2-promo-close" id="btnClosePromo" aria-label="Close promo">×</button>
          <span class="t2-promo-badge">ANNOUNCEMENT</span>
          <h3>QuickSuite Telemetry v4 Ready</h3>
          <p>Upgrade your workspace telemetry stream for millisecond action tracking and live replay capture.</p>
          <div class="t2-promo-actions">
            <button type="button" class="t2-decoy-btn" id="btnPromoLearnMore">Learn More</button>
          </div>
        </div>
      </div>

      <div class="t2-cookie-bar" id="t2CookieBar">
        <div class="t2-cookie-text">
          <strong>Cookie Notice:</strong> This workspace uses local session storage to verify benchmark integrity.
        </div>
        <div class="t2-cookie-actions">
          <button type="button" class="btn-secondary" id="btnCookieSettings">Settings</button>
          <button type="button" class="t2-cookie-accept" id="btnAcceptCookies">Accept Cookies</button>
        </div>
      </div>
    `;

    dom.workspace.appendChild(arena);

    const promoEl = document.getElementById('t2Promo');
    const cookieEl = document.getElementById('t2CookieBar');

    function updateProgress() {
      const cleared = (promoClosed ? 1 : 0) + (cookiesAccepted ? 1 : 0);
      if (cleared < 2) {
        setBadge(`Overlays: ${cleared} / 2`, false);
      } else {
        setBadge('Click target!', true);
      }
    }

    document.getElementById('btnClosePromo').addEventListener('click', () => {
      promoClosed = true;
      promoEl.classList.add('hidden');
      updateProgress();
    });

    document.getElementById('btnPromoLearnMore').addEventListener('click', () => {
      recordMistake('Decoy button! Dismiss the promo modal using the × button.');
    });

    document.getElementById('btnAcceptCookies').addEventListener('click', () => {
      cookiesAccepted = true;
      cookieEl.classList.add('hidden');
      updateProgress();
    });

    document.getElementById('btnCookieSettings').addEventListener('click', () => {
      recordMistake('Click "Accept Cookies" to clear the bottom bar.');
    });

    const actionBtns = Array.from(arena.querySelectorAll('.t2-action-btn'));
    actionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!promoClosed || !cookiesAccepted) {
          recordMistake('Dismiss BOTH overlays (promo × and Accept Cookies) first!');
          return;
        }
        const idx = parseInt(btn.dataset.idx, 10);
        const item = cfg.buttons[idx];
        if (item && item.isTarget) {
          completeCurrentTask();
        } else {
          btn.classList.add('wrong-flash');
          setTimeout(() => btn.classList.remove('wrong-flash'), 450);
          recordMistake(`Wrong button! Target is ${cfg.targetLabel}.`);
        }
      });
    });

    return () => {};
  }

  // ==========================================================================
  // TASK 3 — Kanban Visual Drag & Drop (2 Cards, Pointer Events)
  // ==========================================================================
  function mountTask3() {
    const cfg = config.task3;
    const placements = {};
    cfg.cards.forEach((c) => {
      placements[c.id] = 'backlog';
    });

    setMission(
      'Task 3: Drag <code>API Hotfix</code> → <code>Done</code> and <code>UI Polish</code> → <code>Review</code>.',
      '0 / 2 cards'
    );

    const board = document.createElement('div');
    board.className = 't3-board';
    board.innerHTML = `
      <div class="kanban-col" data-col="backlog">
        <div class="kanban-col-header">
          <span class="kanban-col-title"><span class="col-dot backlog"></span>Backlog</span>
          <span class="kanban-count" id="cnt-backlog">4</span>
        </div>
        <div class="kanban-cards" id="col-backlog"></div>
      </div>
      <div class="kanban-col" data-col="review">
        <div class="kanban-col-header">
          <span class="kanban-col-title"><span class="col-dot review"></span>Review</span>
          <span class="kanban-count" id="cnt-review">0</span>
        </div>
        <div class="kanban-cards" id="col-review"></div>
      </div>
      <div class="kanban-col" data-col="done">
        <div class="kanban-col-header">
          <span class="kanban-col-title"><span class="col-dot done"></span>Done</span>
          <span class="kanban-count" id="cnt-done">0</span>
        </div>
        <div class="kanban-cards" id="col-done"></div>
      </div>
    `;

    dom.workspace.appendChild(board);

    const colEls = Array.from(board.querySelectorAll('.kanban-col'));
    let dragState = null;

    function renderBoard() {
      ['backlog', 'review', 'done'].forEach((colId) => {
        const container = document.getElementById(`col-${colId}`);
        container.innerHTML = '';
        const list = cfg.cards.filter((c) => placements[c.id] === colId);
        document.getElementById(`cnt-${colId}`).textContent = String(list.length);

        list.forEach((card) => {
          const el = document.createElement('div');
          const highlightCls =
            card.kind === 'hotfix'
              ? 'highlight-hotfix'
              : card.kind === 'polish'
                ? 'highlight-polish'
                : '';
          const placedOk =
            (card.id === 'api-hotfix' && colId === 'done') ||
            (card.id === 'ui-polish' && colId === 'review');

          el.className = `kanban-card ${highlightCls} ${placedOk ? 'placed-ok' : ''}`.trim();
          el.dataset.cardId = card.id;
          el.innerHTML = `
            <div class="kanban-card-top">
              <span class="kanban-card-title">${card.title}</span>
              <span class="kanban-tag ${card.kind}">${placedOk ? 'PLACED ✓' : card.tag}</span>
            </div>
            <div class="kanban-card-meta">
              <span>${card.meta}</span>
              <span class="mono">⋮⋮</span>
            </div>
          `;
          el.addEventListener('pointerdown', (e) => beginDrag(e, card, el));
          container.appendChild(el);
        });
      });

      const hotfixOk = placements['api-hotfix'] === 'done';
      const polishOk = placements['ui-polish'] === 'review';
      const countOk = (hotfixOk ? 1 : 0) + (polishOk ? 1 : 0);
      setBadge(`${countOk} / 2 cards`, countOk === 2);

      if (hotfixOk && polishOk) {
        completeCurrentTask();
      }
    }

    function findHoveredCol(clientX, clientY) {
      for (const colEl of colEls) {
        const rect = colEl.getBoundingClientRect();
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          return colEl;
        }
      }
      return null;
    }

    function beginDrag(e, card, sourceEl) {
      if (e.button !== 0 || state.taskCompletedGuard) return;
      e.preventDefault();
      const rect = sourceEl.getBoundingClientRect();
      const ghost = sourceEl.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.style.width = `${rect.width}px`;
      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      document.body.appendChild(ghost);
      sourceEl.classList.add('is-dragging-source');

      dragState = {
        card,
        sourceEl,
        ghost,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
      };
    }

    function onPointerMove(e) {
      if (!dragState) return;
      dragState.ghost.style.left = `${e.clientX - dragState.offsetX}px`;
      dragState.ghost.style.top = `${e.clientY - dragState.offsetY}px`;
      const hovered = findHoveredCol(e.clientX, e.clientY);
      colEls.forEach((c) => c.classList.toggle('drop-hover', c === hovered));
    }

    function onPointerUp(e) {
      if (!dragState) return;
      const { card, sourceEl, ghost } = dragState;
      dragState = null;

      ghost.remove();
      sourceEl.classList.remove('is-dragging-source');
      colEls.forEach((c) => c.classList.remove('drop-hover'));

      const hovered = findHoveredCol(e.clientX, e.clientY);
      if (!hovered) return;
      const targetCol = hovered.dataset.col;
      const prevCol = placements[card.id];
      if (targetCol === prevCol) return;

      placements[card.id] = targetCol;

      if (card.id === 'api-hotfix' && targetCol !== 'done' && targetCol !== 'backlog') {
        recordMistake('API Hotfix belongs in Done (right column).');
      } else if (card.id === 'ui-polish' && targetCol !== 'review' && targetCol !== 'backlog') {
        recordMistake('UI Polish belongs in Review (middle column).');
      } else if (card.kind === 'neutral' && targetCol !== 'backlog') {
        recordMistake(`${card.title} is a neutral card — move API Hotfix → Done and UI Polish → Review.`);
      }

      renderBoard();
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    renderBoard();

    return () => {
      if (dragState && dragState.ghost) {
        dragState.ghost.remove();
        dragState = null;
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }

  // ==========================================================================
  // TASK 4 — Marquee Multi-Select + Right-Click Menu
  // ==========================================================================
  function mountTask4() {
    const cfg = config.task4;
    const selectedIds = new Set();

    setMission(
      'Task 4: Drag a marquee box over all <code>5 tiles</code>, then right-click any selected tile and click <code>Export Selected (5)</code>.',
      'Selected: 0 / 5'
    );

    const arena = document.createElement('div');
    arena.className = 't4-arena';
    arena.innerHTML = `
      <div class="t4-corner-hint">Drag marquee around all 5 media tiles → Right-click a selected tile → Export Selected (5)</div>
      <div class="t4-cluster">
        <div class="t4-row" id="t4RowTop"></div>
        <div class="t4-row" id="t4RowBottom"></div>
      </div>
      <div class="marquee-rect hidden" id="marqueeRect"></div>
      <div class="ctx-menu hidden" id="ctxMenu" role="menu"></div>
    `;

    dom.workspace.appendChild(arena);

    const rowTop = document.getElementById('t4RowTop');
    const rowBottom = document.getElementById('t4RowBottom');
    const marqueeEl = document.getElementById('marqueeRect');
    const ctxMenu = document.getElementById('ctxMenu');

    const tileEls = [];
    cfg.tiles.forEach((t, idx) => {
      const tile = document.createElement('div');
      tile.className = 'media-tile';
      tile.dataset.tileId = t.id;
      tile.innerHTML = `
        <span class="tile-sel-badge">SELECTED</span>
        <div class="tile-preview">${t.spec}</div>
        <div class="tile-footer">
          <span class="tile-name">${t.name}</span>
          <span class="mono" style="font-size:11px;color:#94a3b8">#${idx + 1}</span>
        </div>
      `;
      if (idx < 3) rowTop.appendChild(tile);
      else rowBottom.appendChild(tile);
      tileEls.push(tile);
    });

    function syncTileVisuals() {
      tileEls.forEach((el) => {
        el.classList.toggle('selected', selectedIds.has(el.dataset.tileId));
      });
      setBadge(`Selected: ${selectedIds.size} / 5`, selectedIds.size === 5);
    }

    function hideCtxMenu() {
      ctxMenu.classList.add('hidden');
    }

    function rectsIntersect(a, b) {
      return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
    }

    let marqueeDrag = null;

    function onArenaDown(e) {
      if (e.button !== 0 || state.taskCompletedGuard) return;
      if (ctxMenu.contains(e.target)) return;
      hideCtxMenu();
      e.preventDefault();

      const arenaRect = arena.getBoundingClientRect();
      marqueeDrag = {
        startX: e.clientX,
        startY: e.clientY,
        arenaRect,
        moved: false,
      };
    }

    function onWindowMove(e) {
      if (!marqueeDrag) return;
      const dx = e.clientX - marqueeDrag.startX;
      const dy = e.clientY - marqueeDrag.startY;
      if (!marqueeDrag.moved && Math.hypot(dx, dy) > 5) {
        marqueeDrag.moved = true;
        marqueeEl.classList.remove('hidden');
      }
      if (!marqueeDrag.moved) return;

      const left = Math.min(marqueeDrag.startX, e.clientX);
      const top = Math.min(marqueeDrag.startY, e.clientY);
      const right = Math.max(marqueeDrag.startX, e.clientX);
      const bottom = Math.max(marqueeDrag.startY, e.clientY);

      const ar = arena.getBoundingClientRect();
      marqueeEl.style.left = `${left - ar.left}px`;
      marqueeEl.style.top = `${top - ar.top}px`;
      marqueeEl.style.width = `${right - left}px`;
      marqueeEl.style.height = `${bottom - top}px`;

      const box = { left, top, right, bottom };
      selectedIds.clear();
      tileEls.forEach((el) => {
        if (rectsIntersect(box, el.getBoundingClientRect())) {
          selectedIds.add(el.dataset.tileId);
        }
      });
      syncTileVisuals();
    }

    function onWindowUp(e) {
      if (!marqueeDrag) return;
      const wasMoved = marqueeDrag.moved;
      marqueeDrag = null;
      marqueeEl.classList.add('hidden');

      if (!wasMoved) {
        const clickedTile = e.target.closest('.media-tile');
        if (clickedTile) {
          const id = clickedTile.dataset.tileId;
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            if (selectedIds.has(id)) selectedIds.delete(id);
            else selectedIds.add(id);
          } else {
            selectedIds.clear();
            selectedIds.add(id);
          }
        } else if (arena.contains(e.target)) {
          selectedIds.clear();
        }
        syncTileVisuals();
      }
    }

    function onContextMenu(e) {
      e.preventDefault();
      if (state.taskCompletedGuard) return;

      const tileEl = e.target.closest('.media-tile');
      if (tileEl) {
        const tid = tileEl.dataset.tileId;
        if (!selectedIds.has(tid)) {
          selectedIds.clear();
          selectedIds.add(tid);
          syncTileVisuals();
        }
      } else if (selectedIds.size === 0) {
        showToast('Drag a marquee box over all 5 tiles first!', 'info');
        return;
      }

      const count = selectedIds.size;
      ctxMenu.innerHTML = `
        <button type="button" class="ctx-item" data-act="rename">Rename Batch</button>
        <button type="button" class="ctx-item" data-act="duplicate">Duplicate Tiles</button>
        <div class="ctx-sep"></div>
        <button type="button" class="ctx-item ${count === 5 ? 'ctx-primary' : ''}" data-act="export">
          <span>Export Selected (${count})</span>
          <span class="mono">${count === 5 ? '✓' : ''}</span>
        </button>
        <div class="ctx-sep"></div>
        <button type="button" class="ctx-item" data-act="delete">Delete Selected</button>
      `;

      const ar = arena.getBoundingClientRect();
      ctxMenu.classList.remove('hidden');
      const menuW = 240;
      const menuH = 180;
      const relX = Math.max(10, Math.min(ar.width - menuW - 10, e.clientX - ar.left));
      const relY = Math.max(10, Math.min(ar.height - menuH - 10, e.clientY - ar.top));
      ctxMenu.style.left = `${relX}px`;
      ctxMenu.style.top = `${relY}px`;
    }

    ctxMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('.ctx-item');
      if (!btn) return;
      const act = btn.dataset.act;
      hideCtxMenu();

      if (act === 'export') {
        if (selectedIds.size === 5) {
          completeCurrentTask();
        } else {
          recordMistake(`Only ${selectedIds.size} / 5 tiles selected — marquee-select all 5 tiles first!`);
        }
      } else {
        recordMistake('Wrong menu item! Choose "Export Selected (5)".');
      }
    });

    arena.addEventListener('pointerdown', onArenaDown);
    arena.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);

    syncTileVisuals();

    return () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
    };
  }

  // ==========================================================================
  // TASK 5 — Canvas Node Wiring (Pure HTML5 <canvas>, 1400x680)
  // ==========================================================================
  function mountTask5() {
    const cfg = config.task5;
    const PORT_RADIUS = 11;
    const PORT_HIT_RADIUS = 40; // generous 40px grab/snap radius

    setMission(
      'Task 5 (Canvas): Wire <code>Camera OUT → Upscale 4x IN</code> and <code>Upscale 4x OUT → Save PNG IN</code>, then click <code>▶ Run Graph</code>.',
      'Wires: 0 / 2'
    );

    const wrap = document.createElement('div');
    wrap.className = 'canvas-stage-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'main-canvas';
    wrap.appendChild(canvas);
    dom.workspace.appendChild(wrap);

    const { ctx, virtualW, virtualH, clientToVirtual } = setupDprCanvas(canvas, 1400, 680);

    // Flatten ports with exact virtual coordinates
    const ports = [];
    cfg.nodes.forEach((n) => {
      n.ports.forEach((p) => {
        ports.push({
          id: p.id,
          nodeId: n.id,
          side: p.side,
          label: p.label,
          type: p.type,
          x: p.side === 'right' ? n.x + n.w : n.x,
          y: n.y + 92,
        });
      });
    });

    const REQUIRED_WIRES = [
      { from: 'cam_out', to: 'up_in' },
      { from: 'up_out', to: 'save_in' },
    ];
    const connected = new Set(); // 'cam_out->up_in', 'up_out->save_in'

    let activeWire = null; // { startPort, curX, curY, isLatched, downX, downY }
    let hoverPort = null;
    let hoverRunBtn = false;
    let flashMsg = '';
    let flashColor = '#34d399';
    let flashUntil = 0;

    function getPortById(id) {
      return ports.find((p) => p.id === id);
    }

    function findNearestPort(x, y, excludePortId = null) {
      let best = null;
      let bestDist = PORT_HIT_RADIUS;
      for (const p of ports) {
        if (p.id === excludePortId) continue;
        const d = Math.hypot(x - p.x, y - p.y);
        if (d <= bestDist) {
          bestDist = d;
          best = p;
        }
      }
      return best;
    }

    function inRect(x, y, r) {
      return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    }

    function drawBezierWire(x1, y1, x2, y2, color, lineWidth = 5, dashed = false) {
      const dx = Math.max(80, Math.abs(x2 - x1) * 0.52);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      if (dashed) ctx.setLineDash([10, 7]);
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();
    }

    function tryConnectPorts(p1, p2) {
      if (!p1 || !p2 || p1.id === p2.id) return false;
      const outP = p1.type === 'out' ? p1 : p2.type === 'out' ? p2 : null;
      const inP = p1.type === 'in' ? p1 : p2.type === 'in' ? p2 : null;

      if (!outP || !inP) {
        recordMistake('Connect an OUT port to an IN port.');
        return false;
      }

      const key = `${outP.id}->${inP.id}`;
      if (key === 'cam_out->up_in' || key === 'up_out->save_in') {
        if (!connected.has(key)) {
          connected.add(key);
          setBadge(`Wires: ${connected.size} / 2`, connected.size === 2);
          showToast(
            key === 'cam_out->up_in'
              ? 'Connected: Camera OUT → Upscale 4x IN'
              : 'Connected: Upscale 4x OUT → Save PNG IN',
            'ok'
          );
        }
        return true;
      }

      if (key === 'cam_out->save_in') {
        flashMsg = 'MUST ROUTE THROUGH UPSCALE 4X!';
        flashColor = '#ef4444';
        flashUntil = performance.now() + 1400;
        recordMistake('Invalid bypass! Route Camera OUT → Upscale 4x IN → Save PNG IN.');
        return false;
      }

      recordMistake('Invalid wire connection between those ports.');
      return false;
    }

    function render() {
      ctx.clearRect(0, 0, virtualW, virtualH);

      // Background
      ctx.fillStyle = '#090f1d';
      ctx.fillRect(0, 0, virtualW, virtualH);

      // Subtle engineering grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= virtualW; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, virtualH);
        ctx.stroke();
      }
      for (let gy = 0; gy <= virtualH; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(virtualW, gy);
        ctx.stroke();
      }

      // Top-left graph status pill
      drawRoundedRect(ctx, 28, 26, 280, 44, 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 15px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`NODE GRAPH  ·  WIRES ${connected.size} / 2`, 46, 48);

      // Canvas-drawn green "▶ Run Graph" button at top-right
      const rb = cfg.runBtn;
      const ready = connected.size === 2;
      ctx.save();
      drawRoundedRect(ctx, rb.x, rb.y, rb.w, rb.h, 11);
      ctx.fillStyle = ready ? (hoverRunBtn ? '#34d399' : '#10b981') : hoverRunBtn ? '#1e3a32' : '#132a24';
      if (ready) {
        ctx.shadowColor = 'rgba(16, 185, 129, 0.65)';
        ctx.shadowBlur = 18;
      }
      ctx.fill();
      ctx.strokeStyle = ready ? '#6ee7b7' : 'rgba(52, 211, 153, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = ready ? '#022c22' : '#6ee7b7';
      ctx.font = '800 19px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('▶ Run Graph', rb.x + rb.w / 2, rb.y + rb.h / 2 + 1);

      // Draw ghost guide lines (very subtle) for visual affordance
      REQUIRED_WIRES.forEach((w) => {
        const key = `${w.from}->${w.to}`;
        const p1 = getPortById(w.from);
        const p2 = getPortById(w.to);
        if (!connected.has(key)) {
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([6, 8]);
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      });

      // Draw connected wires
      REQUIRED_WIRES.forEach((w) => {
        const key = `${w.from}->${w.to}`;
        if (connected.has(key)) {
          const p1 = getPortById(w.from);
          const p2 = getPortById(w.to);
          drawBezierWire(p1.x, p1.y, p2.x, p2.y, '#34d399', 5.5, false);
        }
      });

      // Draw nodes
      cfg.nodes.forEach((n) => {
        ctx.save();
        drawRoundedRect(ctx, n.x, n.y, n.w, n.h, 13);
        ctx.fillStyle = '#131f37';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 18;
        ctx.fill();
        ctx.restore();

        // Header strip
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(n.x + 13, n.y);
        ctx.arcTo(n.x + n.w, n.y, n.x + n.w, n.y + 44, 13);
        ctx.lineTo(n.x + n.w, n.y + 44);
        ctx.lineTo(n.x, n.y + 44);
        ctx.lineTo(n.x, n.y + 13);
        ctx.arcTo(n.x, n.y, n.x + 13, n.y, 13);
        ctx.closePath();
        ctx.fillStyle = n.headerColor;
        ctx.fill();
        ctx.restore();

        // Border
        drawRoundedRect(ctx, n.x, n.y, n.w, n.h, 13);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Node Title
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 18px "Inter", "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.title, n.x + 18, n.y + 23);

        // Node Subtitle
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(n.subtitle, n.x + 18, n.y + 122);
      });

      // Draw ports & labels
      ports.forEach((p) => {
        const isHovered = hoverPort && hoverPort.id === p.id;
        const isStart = activeWire && activeWire.startPort.id === p.id;
        const isWired = Array.from(connected).some((k) => k.includes(p.id));

        // Snap halo when hovered or active
        if (isHovered || isStart) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
          ctx.fill();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, PORT_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = isWired ? '#10b981' : isStart || isHovered ? '#22d3ee' : '#0ea5e9';
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Port text inside node
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 14px "JetBrains Mono", Consolas, monospace';
        ctx.textBaseline = 'middle';
        if (p.side === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(p.label, p.x - 20, p.y);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(p.label, p.x + 20, p.y);
        }
      });

      // Draw live dragging wire on top
      if (activeWire) {
        const snapTarget = findNearestPort(activeWire.curX, activeWire.curY, activeWire.startPort.id);
        const tx = snapTarget ? snapTarget.x : activeWire.curX;
        const ty = snapTarget ? snapTarget.y : activeWire.curY;
        const sx = activeWire.startPort.x;
        const sy = activeWire.startPort.y;
        if (activeWire.startPort.type === 'out') {
          drawBezierWire(sx, sy, tx, ty, '#22d3ee', 5, false);
        } else {
          drawBezierWire(tx, ty, sx, sy, '#22d3ee', 5, false);
        }
      }

      // Flash message
      if (flashMsg && performance.now() < flashUntil) {
        drawRoundedRect(ctx, virtualW / 2 - 210, virtualH - 72, 420, 44, 10);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.fill();
        ctx.strokeStyle = flashColor;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = flashColor;
        ctx.font = '800 16px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(flashMsg, virtualW / 2, virtualH - 50);
      }

      // Footer instruction on canvas
      ctx.fillStyle = '#64748b';
      ctx.font = '600 13px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Drag between glowing ports (40px snap radius) or click source port then target port.', 28, virtualH - 22);
    }

    function onPointerDown(e) {
      if (e.button !== 0 || state.taskCompletedGuard) return;
      const pt = clientToVirtual(e);

      // Check Run Graph button
      if (inRect(pt.x, pt.y, cfg.runBtn)) {
        activeWire = null;
        if (connected.size === 2) {
          flashMsg = 'GRAPH EXECUTED ✓';
          flashColor = '#34d399';
          flashUntil = performance.now() + 1000;
          render();
          completeCurrentTask();
        } else {
          flashMsg = 'CONNECT BOTH WIRES FIRST!';
          flashColor = '#f59e0b';
          flashUntil = performance.now() + 1400;
          recordMistake('Connect Camera OUT → Upscale 4x IN and Upscale 4x OUT → Save PNG IN before running!');
          render();
        }
        return;
      }

      const hitPort = findNearestPort(pt.x, pt.y);

      // If a port was already latched (click-to-wire), connect now
      if (activeWire && activeWire.isLatched) {
        if (hitPort && hitPort.id !== activeWire.startPort.id) {
          tryConnectPorts(activeWire.startPort, hitPort);
        }
        activeWire = null;
        render();
        return;
      }

      if (hitPort) {
        activeWire = {
          startPort: hitPort,
          curX: pt.x,
          curY: pt.y,
          downX: pt.x,
          downY: pt.y,
          isLatched: false,
        };
        render();
      }
    }

    function onPointerMove(e) {
      const pt = clientToVirtual(e);
      hoverRunBtn = inRect(pt.x, pt.y, cfg.runBtn);
      hoverPort = findNearestPort(pt.x, pt.y);
      canvas.style.cursor = hoverRunBtn || hoverPort || activeWire ? 'pointer' : 'default';

      if (activeWire) {
        activeWire.curX = pt.x;
        activeWire.curY = pt.y;
      }
      render();
    }

    function onPointerUp(e) {
      if (!activeWire || activeWire.isLatched) return;
      const pt = clientToVirtual(e);
      const distMoved = Math.hypot(pt.x - activeWire.downX, pt.y - activeWire.downY);
      const targetPort = findNearestPort(pt.x, pt.y, activeWire.startPort.id);

      if (targetPort) {
        tryConnectPorts(activeWire.startPort, targetPort);
        activeWire = null;
      } else if (distMoved < 12) {
        // Latch for effortless click-port -> click-port wiring
        activeWire.isLatched = true;
      } else {
        activeWire = null;
      }
      render();
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    render();

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }

  // ==========================================================================
  // TASK 6 — Canvas Fleet Map Routing (Pure HTML5 <canvas>, 1400x680)
  // ==========================================================================
  function mountTask6() {
    const cfg = config.task6;
    const PIN_HIT_RADIUS = 38;
    const route = []; // ['A', 'C', 'B']
    let hoverPin = null;
    let hoverDispatch = false;
    let hoverClear = false;
    let collisionFlashUntil = 0;

    setMission(
      'Task 6 (Canvas): Click <code>DEPOT A</code> → <code>WAYPOINT C</code> → <code>HUB B</code> around the red HAZARD ZONE, then click <code>Dispatch Route</code>.',
      'Stops: 0 / 3'
    );

    const wrap = document.createElement('div');
    wrap.className = 'canvas-stage-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'main-canvas';
    wrap.appendChild(canvas);
    dom.workspace.appendChild(wrap);

    const { ctx, virtualW, virtualH, clientToVirtual } = setupDprCanvas(canvas, 1400, 680);

    const pinList = [cfg.pins.A, cfg.pins.C, cfg.pins.B];

    function inRect(x, y, r) {
      return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    }

    function findPin(x, y) {
      let best = null;
      let bestDist = PIN_HIT_RADIUS;
      for (const p of pinList) {
        const d = Math.hypot(x - p.x, y - p.y);
        if (d <= bestDist) {
          bestDist = d;
          best = p;
        }
      }
      return best;
    }

    function render() {
      ctx.clearRect(0, 0, virtualW, virtualH);

      // Tactical map dark slate background
      ctx.fillStyle = '#08101e';
      ctx.fillRect(0, 0, virtualW, virtualH);

      // Map coordinate grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= virtualW; gx += 70) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, virtualH);
        ctx.stroke();
      }
      for (let gy = 0; gy <= virtualH; gy += 70) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(virtualW, gy);
        ctx.stroke();
      }

      // Subtle tactical road corridors
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cfg.pins.A.x, cfg.pins.A.y);
      ctx.lineTo(cfg.pins.C.x, cfg.pins.C.y);
      ctx.lineTo(cfg.pins.B.x, cfg.pins.B.y);
      ctx.stroke();
      ctx.restore();

      // Big red striped HAZARD ZONE in center
      const hz = cfg.hazard;
      ctx.save();
      drawRoundedRect(ctx, hz.x, hz.y, hz.w, hz.h, 14);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.fill();
      ctx.clip();

      // Diagonal hazard stripes
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.lineWidth = 18;
      for (let sx = hz.x - hz.h; sx < hz.x + hz.w + hz.h; sx += 42) {
        ctx.beginPath();
        ctx.moveTo(sx, hz.y + hz.h);
        ctx.lineTo(sx + hz.h, hz.y);
        ctx.stroke();
      }
      ctx.restore();

      drawRoundedRect(ctx, hz.x, hz.y, hz.w, hz.h, 14);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Hazard zone label pill
      drawRoundedRect(ctx, hz.x + hz.w / 2 - 125, hz.y + hz.h / 2 - 26, 250, 52, 10);
      ctx.fillStyle = 'rgba(24, 9, 14, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.font = '800 20px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚠ HAZARD ZONE', hz.x + hz.w / 2, hz.y + hz.h / 2);

      // Brief red collision warning line A -> B if user tried direct shortcut
      if (performance.now() < collisionFlashUntil) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([12, 8]);
        ctx.moveTo(cfg.pins.A.x, cfg.pins.A.y);
        ctx.lineTo(cfg.pins.B.x, cfg.pins.B.y);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw plotted tactical route
      if (route.length >= 2) {
        ctx.save();
        ctx.beginPath();
        route.forEach((id, i) => {
          const p = cfg.pins[id];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([14, 9]);
        ctx.shadowColor = 'rgba(52, 211, 153, 0.75)';
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();
      }

      // Draw the 3 pins
      pinList.forEach((p) => {
        const orderIdx = route.indexOf(p.id);
        const isSelected = orderIdx !== -1;
        const isHov = hoverPin && hoverPin.id === p.id;

        // Outer halo
        if (isHov || isSelected) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
          ctx.fillStyle = isSelected ? 'rgba(52, 211, 153, 0.18)' : 'rgba(255, 255, 255, 0.12)';
          ctx.fill();
          ctx.strokeStyle = isSelected ? '#34d399' : p.color;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Main pin circle
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 21, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 16;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        // Pin center text (order number or letter)
        ctx.fillStyle = '#070b14';
        ctx.font = '900 18px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isSelected ? String(orderIdx + 1) : p.id, p.x, p.y + 1);

        // Label badge below pin (or above for WAYPOINT C? Below looks clean too; check y=128 -> +44 is 172, well above hazard y=256!)
        const badgeY = p.y + 44;
        drawRoundedRect(ctx, p.x - 84, badgeY - 17, 168, 34, 8);
        ctx.fillStyle = 'rgba(11, 18, 34, 0.92)';
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#34d399' : p.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 15px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(p.label, p.x, badgeY + 1);
      });

      // Top-left tactical HUD box
      drawRoundedRect(ctx, 26, 24, 340, 44, 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const routeText = route.length ? route.map((id) => cfg.pins[id].label).join(' → ') : 'No stops plotted';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13.5px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`ROUTE: ${routeText}`, 42, 46);

      // Clear button
      const cb = cfg.clearBtn;
      drawRoundedRect(ctx, cb.x, cb.y, cb.w, cb.h, 11);
      ctx.fillStyle = hoverClear ? '#243658' : '#16223a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 16px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Clear', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1);

      // Dispatch Route button (bottom-right)
      const db = cfg.dispatchBtn;
      const ready = route.length === 3;
      ctx.save();
      drawRoundedRect(ctx, db.x, db.y, db.w, db.h, 11);
      ctx.fillStyle = ready ? (hoverDispatch ? '#34d399' : '#10b981') : hoverDispatch ? '#1e3a32' : '#132a24';
      if (ready) {
        ctx.shadowColor = 'rgba(16, 185, 129, 0.65)';
        ctx.shadowBlur = 18;
      }
      ctx.fill();
      ctx.strokeStyle = ready ? '#6ee7b7' : 'rgba(52, 211, 153, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = ready ? '#022c22' : '#6ee7b7';
      ctx.font = '800 19px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Dispatch Route', db.x + db.w / 2, db.y + db.h / 2 + 1);
    }

    function onPointerMove(e) {
      const pt = clientToVirtual(e);
      hoverPin = findPin(pt.x, pt.y);
      hoverDispatch = inRect(pt.x, pt.y, cfg.dispatchBtn);
      hoverClear = inRect(pt.x, pt.y, cfg.clearBtn);
      canvas.style.cursor = hoverPin || hoverDispatch || hoverClear ? 'pointer' : 'default';
      render();
    }

    function onPointerDown(e) {
      if (e.button !== 0 || state.taskCompletedGuard) return;
      const pt = clientToVirtual(e);

      if (inRect(pt.x, pt.y, cfg.clearBtn)) {
        route.length = 0;
        setBadge('Stops: 0 / 3', false);
        render();
        return;
      }

      if (inRect(pt.x, pt.y, cfg.dispatchBtn)) {
        if (route.join('') === 'ACB') {
          completeCurrentTask();
        } else {
          recordMistake('Plot DEPOT A → WAYPOINT C → HUB B first!');
        }
        return;
      }

      const pin = findPin(pt.x, pt.y);
      if (!pin) return;

      const expected = ['A', 'C', 'B'][route.length];
      if (pin.id === expected) {
        route.push(pin.id);
        setBadge(`Stops: ${route.length} / 3`, route.length === 3);
        render();
      } else if (route.length === 1 && pin.id === 'B') {
        collisionFlashUntil = performance.now() + 1100;
        recordMistake('Direct A → B crosses HAZARD ZONE! Click WAYPOINT C first.');
        render();
        setTimeout(render, 1150);
      } else if (route.includes(pin.id)) {
        showToast(`${pin.label} already added to route.`, 'info');
      } else {
        const nextLabel = cfg.pins[expected].label;
        recordMistake(`Wrong order! Click ${nextLabel} next.`);
      }
    }

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    render();

    return () => {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
    };
  }

  // ==========================================================================
  // TASK 7 — Canvas Candlestick Spike Inspection (<canvas> + Alert Input)
  // ==========================================================================
  function mountTask7() {
    const cfg = config.task7;
    let lockedIdx = -1;
    let spikeRevealed = false;

    // IMPORTANT: Never reveal spikePrice in DOM or mission banner!
    setMission(
      'Task 7: Click the tall red <code>SPIKE</code> candle on the chart to inspect its exact price, then type it into <code>Alert Price</code> and click <code>Arm Alert</code>.',
      'Inspect SPIKE'
    );

    const split = document.createElement('div');
    split.className = 't7-split';
    split.innerHTML = `
      <div class="t7-chart-wrap">
        <canvas class="t7-canvas" id="t7Canvas"></canvas>
      </div>
      <div class="t7-panel">
        <h2>Price Alert Terminal</h2>
        <div class="t7-steps">
          <div class="t7-step" id="t7Step1">
            <span class="t7-step-num">1</span>
            <span>Click the red <strong>SPIKE</strong> bar on the chart</span>
          </div>
          <div class="t7-step" id="t7Step2">
            <span class="t7-step-num">2</span>
            <span>Enter exact tooltip price &amp; click <strong>Arm Alert</strong></span>
          </div>
        </div>
        <div class="t7-input-group">
          <label class="t1-label" for="alertPriceInput">Alert Price (USD)</label>
          <input type="text" id="alertPriceInput" class="t7-input" placeholder="0.00" autocomplete="off" />
        </div>
        <button type="button" class="btn-primary t7-arm-btn" id="btnArmAlert">Arm Alert</button>
      </div>
    `;

    dom.workspace.appendChild(split);

    const canvas = document.getElementById('t7Canvas');
    const step1El = document.getElementById('t7Step1');
    const inputEl = document.getElementById('alertPriceInput');
    const btnArm = document.getElementById('btnArmAlert');

    const { ctx, virtualW, virtualH, clientToVirtual } = setupDprCanvas(canvas, 980, 636);

    // Chart plot area geometry
    const plot = { left: 48, right: 888, top: 64, bottom: 568 };
    const priceMin = 420;
    const priceMax = 560;
    const barStep = (plot.right - plot.left) / cfg.bars.length;

    function priceToY(p) {
      const ratio = (p - priceMin) / (priceMax - priceMin);
      return plot.bottom - ratio * (plot.bottom - plot.top);
    }

    function barX(i) {
      return plot.left + barStep * (i + 0.5);
    }

    function renderChart() {
      ctx.clearRect(0, 0, virtualW, virtualH);

      // Background
      ctx.fillStyle = '#090f1d';
      ctx.fillRect(0, 0, virtualW, virtualH);

      // Chart Header
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 17px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('NVX / USD  ·  1m ANOMALY FEED', 48, 30);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('Click red SPIKE candle to lock tooltip', plot.right, 30);

      // Horizontal coarse price gridlines (every $20 so exact decimal MUST be read from tooltip)
      for (let p = priceMin; p <= priceMax; p += 20) {
        const y = priceToY(p);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plot.left, y);
        ctx.lineTo(plot.right, y);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`$${p}`, plot.right + 12, y);
      }

      // Vertical separator before Y-axis labels
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.moveTo(plot.right, plot.top);
      ctx.lineTo(plot.right, plot.bottom);
      ctx.stroke();

      // Bottom axis
      ctx.beginPath();
      ctx.moveTo(plot.left, plot.bottom);
      ctx.lineTo(plot.right, plot.bottom);
      ctx.stroke();

      // Draw all 18 candlesticks
      const bodyW = Math.min(26, barStep * 0.56);
      cfg.bars.forEach((b, i) => {
        const x = barX(i);
        const yHigh = priceToY(b.high);
        const yLow = priceToY(b.low);
        const yOpen = priceToY(b.open);
        const yClose = priceToY(b.close);
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(6, Math.abs(yClose - yOpen));

        if (b.isSpike) {
          // Subtle glowing highlight column behind SPIKE bar
          ctx.save();
          ctx.fillStyle = 'rgba(239, 68, 68, 0.11)';
          ctx.fillRect(x - barStep * 0.45, plot.top, barStep * 0.9, plot.bottom - plot.top);
          ctx.restore();
        }

        // Selected crosshair highlight
        if (lockedIdx === i) {
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x, plot.top);
          ctx.lineTo(x, plot.bottom);
          ctx.stroke();
          ctx.restore();
        }

        // Wick
        ctx.save();
        if (b.isSpike) {
          ctx.shadowColor = 'rgba(239, 68, 68, 0.95)';
          ctx.shadowBlur = 16;
          ctx.strokeStyle = '#ff4d4f';
          ctx.lineWidth = 4;
        } else {
          ctx.strokeStyle = b.close >= b.open ? '#10b981' : '#94a3b8';
          ctx.lineWidth = 2.2;
        }
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();

        // Body
        ctx.fillStyle = b.isSpike ? '#ef4444' : b.close >= b.open ? '#10b981' : '#64748b';
        ctx.fillRect(x - bodyW / 2, bodyTop, bodyW, bodyH);
        if (b.isSpike) {
          ctx.strokeStyle = '#fecaca';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(x - bodyW / 2, bodyTop, bodyW, bodyH);
        }
        ctx.restore();

        // SPIKE label above anomaly candle
        if (b.isSpike) {
          const tagY = Math.max(plot.top + 16, yHigh - 22);
          drawRoundedRect(ctx, x - 34, tagY - 13, 68, 24, 6);
          ctx.fillStyle = '#ef4444';
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 12px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('SPIKE', x, tagY - 1);
        }

        // Time ticks every 3 bars
        if (i % 3 === 0 || b.isSpike) {
          ctx.fillStyle = b.isSpike ? '#fca5a5' : '#64748b';
          ctx.font = '600 11.5px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(b.time, x, plot.bottom + 12);
        }
      });

      // Draw locked tooltip directly onto <canvas>
      if (lockedIdx >= 0 && lockedIdx < cfg.bars.length) {
        const b = cfg.bars[lockedIdx];
        const x = barX(lockedIdx);
        const yHigh = priceToY(b.high);
        const tipW = b.isSpike ? 228 : 186;
        const tipH = b.isSpike ? 92 : 68;
        let tipX = x + 28;
        if (tipX + tipW > plot.right - 8) {
          tipX = x - tipW - 28;
        }
        let tipY = Math.max(plot.top + 14, Math.min(plot.bottom - tipH - 14, yHigh - 10));

        ctx.save();
        drawRoundedRect(ctx, tipX, tipY, tipW, tipH, 11);
        ctx.fillStyle = b.isSpike ? '#1a0b12' : '#0f1c34';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 22;
        ctx.fill();
        ctx.strokeStyle = b.isSpike ? '#ff4d4f' : '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        if (b.isSpike) {
          ctx.fillStyle = '#fca5a5';
          ctx.font = '800 12px "JetBrains Mono", Consolas, monospace';
          ctx.fillText(`ANOMALY SPIKE · ${b.time}`, tipX + 16, tipY + 22);

          ctx.fillStyle = '#ffffff';
          ctx.font = '900 26px "JetBrains Mono", Consolas, monospace';
          ctx.fillText(cfg.spikePriceStr, tipX + 16, tipY + 54);

          ctx.fillStyle = '#34d399';
          ctx.font = '700 11.5px "JetBrains Mono", Consolas, monospace';
          ctx.fillText('PEAK LOCKED · ENTER RIGHT →', tipX + 16, tipY + 78);
        } else {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
          ctx.fillText(`BAR ${b.time} (Normal)`, tipX + 14, tipY + 22);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '800 18px "JetBrains Mono", Consolas, monospace';
          ctx.fillText(`High: ${b.high.toFixed(2)}`, tipX + 14, tipY + 48);
        }
      }
    }

    function onCanvasDown(e) {
      if (e.button !== 0 || state.taskCompletedGuard) return;
      const pt = clientToVirtual(e);

      // Generous 35px hit check on SPIKE candle first!
      const spikeX = barX(cfg.spikeIndex);
      if (Math.abs(pt.x - spikeX) <= 35 && pt.y >= plot.top - 20 && pt.y <= plot.bottom + 20) {
        lockedIdx = cfg.spikeIndex;
        spikeRevealed = true;
        step1El.classList.add('done');
        setBadge('Enter Price', true);
        renderChart();
        return;
      }

      // Otherwise lock nearest normal candle if inside plot
      if (pt.x >= plot.left && pt.x <= plot.right && pt.y >= plot.top && pt.y <= plot.bottom) {
        let nearest = -1;
        let minDx = 35;
        cfg.bars.forEach((_, i) => {
          const dx = Math.abs(pt.x - barX(i));
          if (dx < minDx) {
            minDx = dx;
            nearest = i;
          }
        });
        if (nearest !== -1) {
          lockedIdx = nearest;
          renderChart();
        }
      }
    }

    function submitAlert() {
      if (state.taskCompletedGuard) return;
      if (!spikeRevealed) {
        recordMistake('Click the tall red SPIKE candle on the chart first to inspect its price!');
        return;
      }
      const raw = inputEl.value.trim().replace(/^\$/, '').replace(',', '.');
      const parsed = Number(raw);
      if (!raw || Number.isNaN(parsed)) {
        recordMistake('Enter a valid numeric price from the red SPIKE tooltip.');
        return;
      }
      if (Math.abs(parsed - cfg.spikePrice) < 0.005) {
        completeCurrentTask();
      } else {
        recordMistake('Price mismatch! Read the exact price shown on the red SPIKE canvas tooltip.');
      }
    }

    canvas.addEventListener('pointerdown', onCanvasDown);
    btnArm.addEventListener('click', submitAlert);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitAlert();
      }
    });

    renderChart();

    return () => {
      canvas.removeEventListener('pointerdown', onCanvasDown);
    };
  }

  // ==========================================================================
  // TASK 8 — 4,000-DOM Enterprise Table Torture
  // ==========================================================================
  function mountTask8() {
    const cfg = config.task8;
    let armedForEscalation = false;

    // 1) Inject 4,000 realistic hidden/nested enterprise DOM noise nodes (aria-hidden="false")
    const frag = document.createDocumentFragment();
    const groups = Math.floor(cfg.noiseNodesTarget / 5); // 800 * 5 = 4,000 nodes
    for (let g = 0; g < groups; g++) {
      const wrap = document.createElement('div');
      wrap.setAttribute('aria-hidden', 'false');
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('data-erp-node', String(g));

      const span1 = document.createElement('span');
      span1.setAttribute('aria-hidden', 'false');
      span1.textContent = `ERP_LEDGER_ROW_${1000 + g}`;

      const span2 = document.createElement('span');
      span2.setAttribute('aria-hidden', 'false');
      span2.textContent = g % 2 === 0 ? 'SYNC_OK' : 'CACHE_WARM';

      const fakeBtn = document.createElement('div');
      fakeBtn.setAttribute('aria-hidden', 'false');
      fakeBtn.setAttribute('role', 'button');
      fakeBtn.textContent = 'Inspect';

      const meta = document.createElement('div');
      meta.setAttribute('aria-hidden', 'false');
      meta.textContent = `shard-${g % 16}`;

      wrap.appendChild(span1);
      wrap.appendChild(span2);
      wrap.appendChild(fakeBtn);
      wrap.appendChild(meta);
      frag.appendChild(wrap);
    }
    dom.domNoiseMount.innerHTML = '';
    dom.domNoiseMount.appendChild(frag);

    setMission(
      `Task 8: Find the bright orange <code>URGENT</code> row (<code>${cfg.urgentTicketId}</code>, Row #7), click its <code>⚡</code> icon, then click <code>Confirm Escalation</code>.`,
      'Find URGENT row'
    );

    const shell = document.createElement('div');
    shell.className = 't8-shell';

    const rowsHtml = cfg.rows
      .map((r, idx) => {
        const prioCls =
          r.priority === 'URGENT'
            ? 'prio-urgent'
            : r.priority === 'Low'
              ? 'prio-low'
              : 'prio-normal';
        return `
          <tr class="${r.isUrgent ? 'urgent-row' : ''}" data-row-idx="${idx}">
            <td class="mono">#${r.rowNum}</td>
            <td class="mono">${r.ticketId}</td>
            <td>${r.service}</td>
            <td><span class="prio-pill ${prioCls}">${r.priority}</span></td>
            <td>${r.owner}</td>
            <td><div class="icon-btn" role="button" tabindex="0">⚡</div></td>
          </tr>
        `;
      })
      .join('');

    shell.innerHTML = `
      <div class="t8-confirm-bar" id="t8ConfirmBar">
        <div class="t8-confirm-msg" id="t8ConfirmMsg">
          Enterprise Incident Queue (25 active rows · 4,000 background ERP nodes). Click <strong>⚡</strong> on the orange <strong>URGENT</strong> row (${cfg.urgentTicketId}).
        </div>
        <div class="t8-confirm-actions hidden" id="t8ConfirmActions">
          <button type="button" class="btn-secondary" id="btnCancelEsc">Cancel</button>
          <button type="button" class="btn-primary" id="btnConfirmEsc">Confirm Escalation</button>
        </div>
      </div>

      <div class="t8-table-wrap">
        <table class="t8-table">
          <thead>
            <tr>
              <th style="width:64px">#</th>
              <th style="width:160px">Ticket ID</th>
              <th>Service</th>
              <th style="width:130px">Priority</th>
              <th style="width:160px">Owner</th>
              <th style="width:92px">Action</th>
            </tr>
          </thead>
          <tbody id="t8Tbody">
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

    dom.workspace.appendChild(shell);

    const confirmBar = document.getElementById('t8ConfirmBar');
    const confirmMsg = document.getElementById('t8ConfirmMsg');
    const confirmActions = document.getElementById('t8ConfirmActions');
    const tbody = document.getElementById('t8Tbody');

    function setArmed(val) {
      armedForEscalation = val;
      confirmBar.classList.toggle('armed', val);
      confirmActions.classList.toggle('hidden', !val);
      if (val) {
        confirmMsg.innerHTML = `Escalate <strong>${cfg.urgentTicketId}</strong> (URGENT · Row #7) to Tier-1 On-Call?`;
        setBadge('Confirm Escalation', true);
      } else {
        confirmMsg.innerHTML = `Enterprise Incident Queue (25 active rows · 4,000 background ERP nodes). Click <strong>⚡</strong> on the orange <strong>URGENT</strong> row (${cfg.urgentTicketId}).`;
        setBadge('Find URGENT row', false);
      }
    }

    tbody.addEventListener('click', (e) => {
      const iconBtn = e.target.closest('.icon-btn');
      if (!iconBtn || state.taskCompletedGuard) return;
      const tr = iconBtn.closest('tr');
      const idx = parseInt(tr.dataset.rowIdx, 10);
      const row = cfg.rows[idx];
      if (!row) return;

      if (row.isUrgent) {
        setArmed(true);
      } else {
        tr.classList.add('wrong-row-flash');
        setTimeout(() => tr.classList.remove('wrong-row-flash'), 450);
        recordMistake(`Wrong row (${row.ticketId})! Click ⚡ on the bright orange URGENT row (${cfg.urgentTicketId}).`);
      }
    });

    tbody.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const iconBtn = e.target.closest('.icon-btn');
        if (iconBtn) {
          e.preventDefault();
          iconBtn.click();
        }
      }
    });

    document.getElementById('btnCancelEsc').addEventListener('click', () => setArmed(false));
    document.getElementById('btnConfirmEsc').addEventListener('click', () => {
      if (armedForEscalation) {
        completeCurrentTask();
      }
    });

    return () => {
      clearDomNoise();
    };
  }

  // --------------------------------------------------------------------------
  // 7. Global HUD & Skip Modal Wireup + Initial Boot
  // --------------------------------------------------------------------------
  dom.btnSkip.addEventListener('click', openSkipModal);
  dom.btnReset.addEventListener('click', showHome);
  dom.btnSkipCancel.addEventListener('click', () => closeSkipModal(true));
  dom.btnSkipConfirm.addEventListener('click', confirmSkipTask);

  dom.skipReasonInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      confirmSkipTask();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSkipModal(true);
    }
  });

  // Boot!
  if (INITIAL_TASK_PARAM >= 1 && INITIAL_TASK_PARAM <= 8) {
    startSingleTask(INITIAL_TASK_PARAM);
  } else {
    showHome();
  }
})();
