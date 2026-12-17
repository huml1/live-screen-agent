/* CU-BENCH v3.0 — Core Engine (PRNG, Timer, Scoring, DOM-Noise, Canvas Viewport, Skip Modal) */
(function () {
  "use strict";

  const ALL_TRACKS = [1, 2, 3, 4, 5, 6];
  const DEFAULT_SEED = "VG2026";

  // Seeded PRNG (xmur3 + mulberry32)
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }

  function mulberry32(a) {
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createRng(seedStr) {
    const seedFn = xmur3(String(seedStr || DEFAULT_SEED));
    const next = mulberry32(seedFn());
    return {
      next,
      int(min, max) {
        return Math.floor(next() * (max - min + 1)) + min;
      },
      pick(arr) {
        return arr[Math.floor(next() * arr.length)];
      },
      shuffle(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = copy[i];
          copy[i] = copy[j];
          copy[j] = tmp;
        }
        return copy;
      },
    };
  }

  function randomSeed() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "VG";
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function fmtTime(ms) {
    const s = Math.max(0, ms) / 1000;
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch (e) {
      console.error(e);
    }
    ta.remove();
  }

  // Uniform-aspect-ratio DPR-aware canvas viewport helper
  function createCanvasViewport(canvas, wrap, vw, vh) {
    const vp = {
      vw,
      vh,
      dpr: 1,
      cssW: vw,
      cssH: vh,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      resize() {
        const rect = wrap.getBoundingClientRect();
        vp.dpr = Math.min(window.devicePixelRatio || 1, 2);
        vp.cssW = Math.max(1, rect.width);
        vp.cssH = Math.max(1, rect.height);
        canvas.width = Math.max(1, Math.round(vp.cssW * vp.dpr));
        canvas.height = Math.max(1, Math.round(vp.cssH * vp.dpr));
        vp.scale = Math.min(vp.cssW / vw, vp.cssH / vh);
        vp.offsetX = (vp.cssW - vw * vp.scale) / 2;
        vp.offsetY = (vp.cssH - vh * vp.scale) / 2;
      },
      begin(g) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        g.setTransform(
          vp.scale * vp.dpr,
          0,
          0,
          vp.scale * vp.dpr,
          vp.offsetX * vp.dpr,
          vp.offsetY * vp.dpr
        );
      },
      end(g) {
        g.restore();
      },
      clientToVirtual(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        return {
          x: (lx - vp.offsetX) / vp.scale,
          y: (ly - vp.offsetY) / vp.scale,
        };
      },
    };
    return vp;
  }

  // Realistic DOM noise injector (0 visual impact, realistic SPA / Legacy ERP DOM tree)
  function injectDomNoise(enabled, groupCount) {
    const mount = document.getElementById("domNoiseMount");
    if (!mount) return 0;
    mount.innerHTML = "";
    if (!enabled) return 0;

    const groups = Math.max(1, groupCount || 80);
    const frag = document.createDocumentFragment();
    const root = document.createElement("div");
    root.style.cssText =
      "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;opacity:0.01;pointer-events:none;";
    const labels = [
      "erp-ledger-cell",
      "sap-portal-slot",
      "telemetry-beacon",
      "drawer-skeleton",
      "tooltip-container",
      "menu-separator",
      "audit-metadata",
      "grid-spacer",
    ];
    let created = 1;
    // Each group creates 12 elements (1 box + 5*(inner + span) + 1 hidden label)
    for (let i = 0; i < groups; i++) {
      const box = document.createElement("div");
      box.className = "erp-noise-" + (i % 8);
      created++;
      for (let j = 0; j < 5; j++) {
        const inner = document.createElement("div");
        const span = document.createElement("span");
        span.textContent = `${labels[(i + j) % labels.length]}_${i}_${j}`;
        inner.appendChild(span);
        box.appendChild(inner);
        created += 2;
      }
      const meta = document.createElement("div");
      meta.setAttribute("data-erp-node", String(i));
      box.appendChild(meta);
      created++;
      root.appendChild(box);
    }
    frag.appendChild(root);
    mount.appendChild(frag);
    return created;
  }

  const state = {
    seed: DEFAULT_SEED,
    mode: "messy",
    queue: ALL_TRACKS.slice(),
    queueIdx: -1,
    running: false,
    finishingTrack: false,
    paused: false,
    pauseStartedAt: 0,
    trackStartedAt: 0,
    trackPausedMs: 0,
    totalPausedMs: 0,
    runStartedAt: 0,
    timerId: null,
    toastTimer: null,
    results: [],
    currentSubgoals: [],
    currentMistakes: 0,
    currentCleanup: null,
    tracks: {},
  };

  const els = {};

  function cacheEls() {
    els.hudSeed = document.getElementById("hudSeed");
    els.hudMode = document.getElementById("hudMode");
    els.hudTrack = document.getElementById("hudTrack");
    els.hudTimer = document.getElementById("hudTimer");
    els.hudSubgoals = document.getElementById("hudSubgoals");
    els.hudMistakes = document.getElementById("hudMistakes");
    els.btnSkipTrack = document.getElementById("btnSkipTrack");
    els.btnReset = document.getElementById("btnReset");
    els.missionStrip = document.getElementById("missionStrip");
    els.missionText = document.getElementById("missionText");
    els.missionChecklist = document.getElementById("missionChecklist");
    els.homeScreen = document.getElementById("homeScreen");
    els.trackHost = document.getElementById("trackHost");
    els.summaryScreen = document.getElementById("summaryScreen");
    els.seedInput = document.getElementById("seedInput");
    els.btnRandSeed = document.getElementById("btnRandSeed");
    els.modeToggle = document.getElementById("modeToggle");
    els.btnStartAll = document.getElementById("btnStartAll");
    els.globalToast = document.getElementById("globalToast");
    els.skipModal = document.getElementById("skipModal");
    els.skipReasonInput = document.getElementById("skipReasonInput");
    els.btnCancelSkip = document.getElementById("btnCancelSkip");
    els.btnConfirmSkip = document.getElementById("btnConfirmSkip");
    els.sumStatus = document.getElementById("sumStatus");
    els.sumScore = document.getElementById("sumScore");
    els.sumMeta = document.getElementById("sumMeta");
    els.sumTableBody = document.getElementById("sumTableBody");
    els.sumSkips = document.getElementById("sumSkips");
    els.sumSkipsList = document.getElementById("sumSkipsList");
    els.btnCopyMd = document.getElementById("btnCopyMd");
    els.btnCopyJson = document.getElementById("btnCopyJson");
    els.btnRunAgain = document.getElementById("btnRunAgain");
    els.copyHint = document.getElementById("copyHint");
  }

  function showToast(msg, kind) {
    clearTimeout(state.toastTimer);
    els.globalToast.textContent = msg;
    els.globalToast.className = `global-toast ${kind === "ok" ? "ok" : "err"}`;
    state.toastTimer = setTimeout(() => {
      els.globalToast.classList.add("hidden");
    }, 2400);
  }

  function updateHudBadges() {
    els.hudSeed.textContent = `SEED: ${state.seed}`;
    els.hudMode.textContent = `MODE: ${state.mode.toUpperCase()}`;
    els.hudMode.classList.toggle("clean", state.mode === "clean");
  }

  function updateProgressHud() {
    const doneInPast = state.results.reduce((a, r) => a + r.subgoalsDone, 0);
    const doneNow = state.currentSubgoals.filter((g) => g.done).length;
    const totalTarget = state.queue.length * 4;
    els.hudSubgoals.textContent = `${doneInPast + doneNow} / ${totalTarget}`;

    const pastMistakes = state.results.reduce((a, r) => a + r.mistakes, 0);
    els.hudMistakes.textContent = String(pastMistakes + state.currentMistakes);
  }

  function renderChecklist() {
    els.missionChecklist.innerHTML = "";
    state.currentSubgoals.forEach((g, idx) => {
      const span = document.createElement("span");
      span.className = "mc-item" + (g.done ? " done" : "");
      span.textContent = `${g.done ? "✓" : `${idx + 1}.`} ${g.label}`;
      els.missionChecklist.appendChild(span);
    });
    updateProgressHud();
  }

  function getElapsedRunMs() {
    if (!state.running) return 0;
    const now = state.paused ? state.pauseStartedAt : performance.now();
    return Math.max(0, now - state.runStartedAt - state.totalPausedMs);
  }

  function getElapsedTrackMs() {
    const now = state.paused ? state.pauseStartedAt : performance.now();
    return Math.max(0, now - state.trackStartedAt - state.trackPausedMs);
  }

  function startTimerLoop() {
    clearInterval(state.timerId);
    state.timerId = setInterval(() => {
      if (state.running && !state.paused) {
        els.hudTimer.textContent = fmtTime(getElapsedRunMs());
      }
    }, 100);
  }

  function cleanupCurrentTrack() {
    if (typeof state.currentCleanup === "function") {
      try {
        state.currentCleanup();
      } catch (e) {
        console.error(e);
      }
    }
    state.currentCleanup = null;
    els.trackHost.innerHTML = "";
  }

  function buildTrackContext(trackId) {
    const rng = createRng(`${state.seed}-T${trackId}`);
    return {
      seed: state.seed,
      mode: state.mode,
      isMessy: state.mode === "messy",
      rng,
      host: els.trackHost,
      createCanvasViewport,
      setDomNoise(groups) {
        return injectDomNoise(state.mode === "messy", groups);
      },
      setMission(html, subgoals) {
        els.missionText.innerHTML = html;
        state.currentSubgoals = subgoals.map((s) => ({
          id: s.id,
          label: s.label,
          done: false,
        }));
        renderChecklist();
      },
      completeSubgoal(id, toastMsg) {
        if (state.finishingTrack) return false;
        const g = state.currentSubgoals.find((x) => x.id === id);
        if (!g || g.done) return false;
        g.done = true;
        renderChecklist();
        if (toastMsg) showToast(toastMsg, "ok");
        if (state.currentSubgoals.every((x) => x.done)) {
          state.finishingTrack = true;
          setTimeout(() => finishCurrentTrack("OK", ""), 260);
        }
        return true;
      },
      isSubgoalDone(id) {
        const g = state.currentSubgoals.find((x) => x.id === id);
        return Boolean(g && g.done);
      },
      recordMistake(msg) {
        if (state.finishingTrack) return;
        state.currentMistakes += 1;
        updateProgressHud();
        showToast(msg || "Ошибка действия!", "err");
      },
      toast: showToast,
      onCleanup(fn) {
        state.currentCleanup = fn;
      },
    };
  }

  function launchTrackAt(idx) {
    cleanupCurrentTrack();
    state.finishingTrack = false;
    state.queueIdx = idx;
    const trackId = state.queue[idx];
    const trackDef = state.tracks[trackId];
    if (!trackDef) {
      finishRun();
      return;
    }

    state.currentMistakes = 0;
    state.currentSubgoals = [];
    state.trackStartedAt = performance.now();
    state.trackPausedMs = 0;

    // Default light SPA noise on non-ERP tracks in MESSY mode; Track 5 overrides with 3,600+ nodes
    injectDomNoise(state.mode === "messy", 60);

    els.hudTrack.textContent = `ТРЕК ${idx + 1}/${state.queue.length}: ${trackDef.shortName}`;
    els.btnSkipTrack.disabled = false;
    document.body.classList.add("track-active");
    els.homeScreen.classList.add("hidden");
    els.summaryScreen.classList.add("hidden");
    els.missionStrip.classList.remove("hidden");
    els.trackHost.classList.remove("hidden");

    const ctx = buildTrackContext(trackId);
    trackDef.mount(ctx);
  }

  function finishCurrentTrack(status, skipReason) {
    if (!state.running) return;
    state.finishingTrack = true;
    const trackId = state.queue[state.queueIdx];
    const trackDef = state.tracks[trackId];
    const durationSec = Number((getElapsedTrackMs() / 1000).toFixed(2));
    const subgoalsDone = state.currentSubgoals.filter((g) => g.done).length;
    const subgoalsTotal = state.currentSubgoals.length || 4;

    state.results.push({
      trackId,
      name: trackDef.name,
      status,
      durationSec,
      subgoalsDone,
      subgoalsTotal,
      mistakes: state.currentMistakes,
      skipReason: skipReason || "",
    });

    if (state.queueIdx + 1 < state.queue.length) {
      launchTrackAt(state.queueIdx + 1);
    } else {
      finishRun();
    }
  }

  function computeReport() {
    const totalTracks = state.queue.length;
    const passed = state.results.filter((r) => r.status === "OK").length;
    const skipped = state.results.filter((r) => r.status === "SKIP").length;
    const totalSec = Number(
      state.results.reduce((a, r) => a + r.durationSec, 0).toFixed(2)
    );
    const totalSubgoalsDone = state.results.reduce((a, r) => a + r.subgoalsDone, 0);
    const totalSubgoals = state.results.reduce((a, r) => a + r.subgoalsTotal, 0);
    const totalMistakes = state.results.reduce((a, r) => a + r.mistakes, 0);
    const accuracyPct =
      totalSubgoalsDone + totalMistakes > 0
        ? Math.round((totalSubgoalsDone / (totalSubgoalsDone + totalMistakes)) * 100)
        : 0;

    // Scoring (0..100):
    // Target par time: 40s per track (240s for all 6 tracks).
    // Raw score = 100 - mistakePenalty(5 per mistake, max 40) - speedPenalty(max 35)
    // Scaled by completion ratio (subgoalsDone / totalSubgoals)
    const parSec = totalTracks * 40;
    const overSec = Math.max(0, totalSec - parSec);
    const speedPenalty = Math.min(35, Math.round((overSec / (totalTracks * 110)) * 35));
    const mistakePenalty = Math.min(40, totalMistakes * 5);
    const rawScore = Math.max(10, 100 - speedPenalty - mistakePenalty);
    const completionRatio = totalSubgoals > 0 ? totalSubgoalsDone / totalSubgoals : 0;
    const finalScore = Math.round(rawScore * completionRatio);

    return {
      benchmark: "CU-BENCH v3.0",
      suite: "Visual & Spatial Gauntlet",
      seed: state.seed,
      mode: state.mode,
      tracksTotal: totalTracks,
      tracksPassed: passed,
      tracksSkipped: skipped,
      totalSec,
      subgoalsDone: totalSubgoalsDone,
      subgoalsTotal: totalSubgoals,
      mistakes: totalMistakes,
      accuracyPct,
      score: finalScore,
      tracks: state.results,
    };
  }

  function reportToMarkdown(rep) {
    const lines = [
      `### CU-BENCH v3.0 — Visual & Spatial Gauntlet (Seed: \`${rep.seed}\`, Mode: \`${rep.mode.toUpperCase()}\`)`,
      `- **Итоговый балл:** **${rep.score} / 100**`,
      `- **Треки:** ${rep.tracksPassed} / ${rep.tracksTotal} пройдено (пропущено: ${rep.tracksSkipped})`,
      `- **Подцели:** ${rep.subgoalsDone} / ${rep.subgoalsTotal}`,
      `- **Время:** ${rep.totalSec.toFixed(2)}s`,
      `- **Ошибки:** ${rep.mistakes} (точность ${rep.accuracyPct}%)`,
      "",
      "| Трек | Статус | Подцели | Время | Ошибки |",
      "|---|---|---|---|---|",
    ];
    rep.tracks.forEach((t) => {
      lines.push(
        `| ${t.trackId}. ${t.name} | ${t.status} | ${t.subgoalsDone}/${t.subgoalsTotal} | ${t.durationSec.toFixed(2)}s | ${t.mistakes} |`
      );
    });
    const skips = rep.tracks.filter((t) => t.status === "SKIP");
    if (skips.length) {
      lines.push("", "#### Пропущенные треки:");
      skips.forEach((s) => {
        lines.push(`- **Трек ${s.trackId} (${s.name}):** ${s.skipReason || "—"}`);
      });
    }
    return lines.join("\n");
  }

  function finishRun() {
    cleanupCurrentTrack();
    injectDomNoise(false);
    state.running = false;
    state.finishingTrack = false;
    state.paused = false;
    clearInterval(state.timerId);
    els.btnSkipTrack.disabled = true;
    document.body.classList.remove("track-active");
    els.missionStrip.classList.add("hidden");
    els.trackHost.classList.add("hidden");
    els.summaryScreen.classList.remove("hidden");
    els.hudTrack.textContent = "COMPLETED";

    const rep = computeReport();
    window.__CUBENCH_V3_REPORT__ = rep;
    els.hudTimer.textContent = fmtTime(rep.totalSec * 1000);
    els.hudSubgoals.textContent = `${rep.subgoalsDone} / ${rep.subgoalsTotal}`;
    els.hudMistakes.textContent = String(rep.mistakes);

    els.sumStatus.textContent =
      rep.tracksSkipped === 0 ? "COMPLETED" : "COMPLETED (WITH SKIPS)";
    els.sumScore.textContent = `Результат: ${rep.score} / 100`;
    els.sumMeta.textContent = `Seed: ${rep.seed} • Mode: ${rep.mode.toUpperCase()} • Время: ${rep.totalSec.toFixed(
      2
    )} с • Треки: ${rep.tracksPassed}/${rep.tracksTotal} • Подцели: ${rep.subgoalsDone}/${
      rep.subgoalsTotal
    } • Ошибки: ${rep.mistakes} (${rep.accuracyPct}%)`;

    els.sumTableBody.innerHTML = "";
    rep.tracks.forEach((t) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${t.trackId}. ${t.name}</td>
        <td class="${t.status === "OK" ? "st-ok" : "st-skip"}">${t.status}</td>
        <td>${t.subgoalsDone} / ${t.subgoalsTotal}</td>
        <td>${t.durationSec.toFixed(2)}s</td>
        <td>${t.mistakes}</td>
      `;
      els.sumTableBody.appendChild(tr);
    });

    const skips = rep.tracks.filter((t) => t.status === "SKIP");
    if (skips.length) {
      els.sumSkips.classList.remove("hidden");
      els.sumSkipsList.innerHTML = "";
      skips.forEach((s) => {
        const div = document.createElement("div");
        div.className = "skip-entry";
        div.innerHTML = `<strong>Трек ${s.trackId} (${s.name}):</strong> ${
          s.skipReason || "причина не указана"
        }`;
        els.sumSkipsList.appendChild(div);
      });
    } else {
      els.sumSkips.classList.add("hidden");
    }
    els.copyHint.textContent = "";
  }

  function startRun(trackQueue) {
    state.seed = (els.seedInput.value.trim() || DEFAULT_SEED).toUpperCase();
    els.seedInput.value = state.seed;
    state.queue = trackQueue.slice();
    state.results = [];
    state.running = true;
    state.finishingTrack = false;
    state.paused = false;
    state.totalPausedMs = 0;
    state.runStartedAt = performance.now();
    window.__CUBENCH_V3_REPORT__ = null;

    updateHudBadges();
    startTimerLoop();
    launchTrackAt(0);
  }

  function resetToHome() {
    cleanupCurrentTrack();
    state.running = false;
    state.finishingTrack = false;
    state.paused = false;
    clearInterval(state.timerId);
    els.skipModal.classList.add("hidden");
    els.btnSkipTrack.disabled = true;
    document.body.classList.remove("track-active");
    els.missionStrip.classList.add("hidden");
    els.trackHost.classList.add("hidden");
    els.summaryScreen.classList.add("hidden");
    els.homeScreen.classList.remove("hidden");
    els.hudTrack.textContent = "HOME";
    els.hudTimer.textContent = "00:00.0";
    els.hudSubgoals.textContent = "0 / 24";
    els.hudMistakes.textContent = "0";
    injectDomNoise(false);
    updateHudBadges();
  }

  function openSkipModal() {
    if (!state.running || state.paused || state.finishingTrack) return;
    state.paused = true;
    state.pauseStartedAt = performance.now();
    els.skipReasonInput.value = "";
    els.skipModal.classList.remove("hidden");
    setTimeout(() => els.skipReasonInput.focus(), 30);
  }

  function closeSkipModal(confirm) {
    if (!state.paused) return;
    const pausedDelta = performance.now() - state.pauseStartedAt;
    state.trackPausedMs += pausedDelta;
    state.totalPausedMs += pausedDelta;
    state.paused = false;
    const reason = els.skipReasonInput.value.trim();
    els.skipModal.classList.add("hidden");
    if (confirm) {
      finishCurrentTrack("SKIP", reason || "Пропущено без описания");
    }
  }

  function init() {
    cacheEls();

    const params = new URLSearchParams(window.location.search);
    const urlSeed = params.get("seed");
    if (urlSeed) {
      state.seed = urlSeed.trim().toUpperCase();
      els.seedInput.value = state.seed;
    }
    const urlMode = params.get("mode");
    if (urlMode === "clean" || urlMode === "messy") {
      state.mode = urlMode;
    }

    els.modeToggle.querySelectorAll(".mode-opt").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === state.mode);
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode;
        els.modeToggle
          .querySelectorAll(".mode-opt")
          .forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));
        updateHudBadges();
      });
    });

    els.seedInput.addEventListener("input", () => {
      state.seed = (els.seedInput.value.trim() || DEFAULT_SEED).toUpperCase();
      updateHudBadges();
    });

    els.btnRandSeed.addEventListener("click", () => {
      state.seed = randomSeed();
      els.seedInput.value = state.seed;
      updateHudBadges();
    });

    els.btnStartAll.addEventListener("click", () => startRun(ALL_TRACKS));

    document.querySelectorAll(".tp-run").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = Number(btn.dataset.track);
        startRun([t]);
      });
    });

    els.btnReset.addEventListener("click", resetToHome);
    els.btnSkipTrack.addEventListener("click", openSkipModal);
    els.btnCancelSkip.addEventListener("click", () => closeSkipModal(false));
    els.btnConfirmSkip.addEventListener("click", () => closeSkipModal(true));
    els.skipReasonInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        closeSkipModal(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeSkipModal(false);
      }
    });

    els.btnCopyMd.addEventListener("click", () => {
      if (!window.__CUBENCH_V3_REPORT__) return;
      copyTextSafe(reportToMarkdown(window.__CUBENCH_V3_REPORT__)).then(() => {
        els.copyHint.textContent = "Markdown-отчёт скопирован в буфер обмена!";
      });
    });

    els.btnCopyJson.addEventListener("click", () => {
      if (!window.__CUBENCH_V3_REPORT__) return;
      copyTextSafe(JSON.stringify(window.__CUBENCH_V3_REPORT__, null, 2)).then(() => {
        els.copyHint.textContent = "JSON-отчёт скопирован в буфер обмена!";
      });
    });

    els.btnRunAgain.addEventListener("click", resetToHome);

    updateHudBadges();

    // URL params: ?track=1..6 (single-track jump) and/or ?autostart=1
    const autoTrack = params.get("track");
    const autoStart = params.get("autostart");
    if (autoTrack && ["1", "2", "3", "4", "5", "6"].includes(autoTrack) && autoStart !== "0") {
      startRun([Number(autoTrack)]);
    } else if (autoStart === "1") {
      startRun(ALL_TRACKS);
    }
  }

  window.CuBenchV3 = {
    registerTrack(id, def) {
      state.tracks[id] = def;
    },
    startRun,
    resetToHome,
    createCanvasViewport,
  };

  document.addEventListener("DOMContentLoaded", init);
})();
