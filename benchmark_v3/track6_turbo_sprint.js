/* CU-BENCH v3.0 — Track 6: Turbo Batch Control Panel (Single-Screen Spatial Burst) */
(function () {
  "use strict";

  const CODE_PREFIXES = ["NEON", "APEX", "FLUX", "BOLT", "NOVA", "KRON"];
  const CHIPS = ["CPU-ONLY", "RTX-3060", "A100-CLOUD", "MPS-EDGE"];

  window.CuBenchV3.registerTrack(6, {
    name: "Turbo Batch Control Panel (Spatial Sprint)",
    shortName: "TURBO SPRINT",
    mount(ctx) {
      const rng = ctx.rng;
      const targetCode = `${rng.pick(CODE_PREFIXES)}-${rng.int(21, 98)}`;

      let codeVal = "";
      let boostVal = 25;
      let gpuTurbo = false;
      let zeroCopy = false;
      let selectedChip = "CPU-ONLY";
      let deployed = false;

      ctx.setMission(
        `<strong>Turbo Batch Control</strong>: 1) введи код деплоя <code>${targetCode}</code>; 2) выстави слайдер <strong>Boost</strong> на <code>≥ 80%</code>; 3) включи оба тумблера <code>GPU Turbo</code> и <code>Zero-Copy</code> + выбери чип <code>RTX-3060</code>; 4) нажми <code>Deploy Now</code>.`,
        [
          { id: "code", label: `Код ${targetCode}` },
          { id: "boost", label: "Boost ≥ 80%" },
          { id: "hardware", label: "GPU + RTX-3060" },
          { id: "deploy", label: "Deploy Now" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t6-app";
      app.innerHTML = `
        <div class="t6-console">
          <div class="t6-header">
            <div>
              <div class="t6-title">TURBO BATCH DEPLOY CONSOLE</div>
              <div class="t6-sub">Single-viewport rapid control burst • Configure all parameters &amp; launch</div>
            </div>
            <div class="t6-pill-status" id="t6StatusPill">STANDBY</div>
          </div>

          <div class="t6-grid">
            <!-- Control 1: Deployment Code -->
            <div class="t6-card">
              <div class="t6-card-label">
                <span>1. Deployment Code</span>
                <span style="color:#94a3b8;font-family:var(--font-mono)">TARGET: ${targetCode}</span>
              </div>
              <input
                type="text"
                class="t6-code-input"
                id="t6CodeInput"
                placeholder="Enter code..."
                autocomplete="off"
                maxlength="16"
              />
            </div>

            <!-- Control 2: Visual Boost Slider -->
            <div class="t6-card">
              <div class="t6-card-label">
                <span>2. Visual Boost Power</span>
                <span class="t6-slider-val" id="t6BoostReadout">25%</span>
              </div>
              <div class="t6-slider-box">
                <div class="t6-slider-track-wrap">
                  <input
                    type="range"
                    class="t6-range"
                    id="t6BoostSlider"
                    min="0"
                    max="100"
                    step="1"
                    value="25"
                  />
                  <div class="t6-slider-ticks">
                    <span>0%</span>
                    <span>25%</span>
                    <span>50%</span>
                    <span class="t6-tick-hi">80% MIN</span>
                    <span>100%</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Controls 3 & 4: Two Toggle Switches -->
            <div class="t6-card">
              <div class="t6-card-label">
                <span>3. Runtime Acceleration Toggles</span>
                <span style="color:#94a3b8">ENABLE BOTH</span>
              </div>
              <div class="t6-switches">
                <button type="button" role="switch" aria-checked="false" class="t6-switch-row" id="t6SwGpu">
                  <div>
                    <span class="t6-sw-name">GPU Turbo</span>
                    <span class="t6-sw-desc">FP16 TensorCore execution pipeline</span>
                  </div>
                  <span class="t6-pill-toggle"><span class="t6-pill-knob"></span></span>
                </button>

                <button type="button" role="switch" aria-checked="false" class="t6-switch-row" id="t6SwZero">
                  <div>
                    <span class="t6-sw-name">Zero-Copy</span>
                    <span class="t6-sw-desc">Direct VRAM frame buffer transfer</span>
                  </div>
                  <span class="t6-pill-toggle"><span class="t6-pill-knob"></span></span>
                </button>
              </div>
            </div>

            <!-- Control 5: Hardware Target Chips -->
            <div class="t6-card">
              <div class="t6-card-label">
                <span>4. Hardware Node Target</span>
                <span style="color:#94a3b8">SELECT RTX-3060</span>
              </div>
              <div class="t6-chips" id="t6ChipGrid">
                ${CHIPS.map(
                  (c) =>
                    `<button type="button" class="t6-chip ${
                      c === selectedChip ? "active" : ""
                    }" data-chip="${c}">${c}</button>`
                ).join("")}
              </div>
            </div>
          </div>

          <!-- Control 6: Deploy Now -->
          <div class="t6-footer">
            <div class="t6-checklist-inline" id="t6ReadySummary">
              Configure Code, Boost ≥ 80%, GPU Turbo, Zero-Copy &amp; RTX-3060
            </div>
            <button type="button" class="btn-emerald t6-deploy-btn" id="t6DeployBtn">
              Deploy Now
            </button>
          </div>
        </div>
      `;
      ctx.host.appendChild(app);

      const codeInput = app.querySelector("#t6CodeInput");
      const boostSlider = app.querySelector("#t6BoostSlider");
      const boostReadout = app.querySelector("#t6BoostReadout");
      const swGpu = app.querySelector("#t6SwGpu");
      const swZero = app.querySelector("#t6SwZero");
      const chipBtns = app.querySelectorAll(".t6-chip");
      const statusPill = app.querySelector("#t6StatusPill");
      const readySummary = app.querySelector("#t6ReadySummary");
      const deployBtn = app.querySelector("#t6DeployBtn");

      function updateReadinessUI() {
        const allPreReady =
          ctx.isSubgoalDone("code") &&
          ctx.isSubgoalDone("boost") &&
          ctx.isSubgoalDone("hardware");
        if (deployed) {
          statusPill.textContent = "DEPLOYED LIVE ✓";
          statusPill.classList.add("ready");
          readySummary.innerHTML = `<span style="color:#34d399;font-weight:800;">✓ Batch ${targetCode} deployed on RTX-3060 at ${boostVal}% Boost!</span>`;
        } else if (allPreReady) {
          statusPill.textContent = "READY TO DEPLOY";
          statusPill.classList.add("ready");
          readySummary.innerHTML = `<span style="color:#34d399;font-weight:700;">All systems green — click Deploy Now!</span>`;
        } else {
          statusPill.textContent = "STANDBY";
          statusPill.classList.remove("ready");
        }
      }

      function checkHardwareGoal() {
        if (gpuTurbo && zeroCopy && selectedChip === "RTX-3060") {
          ctx.completeSubgoal("hardware", "GPU Turbo + Zero-Copy + RTX-3060 активированы!");
        }
        updateReadinessUI();
      }

      codeInput.addEventListener("input", () => {
        codeVal = codeInput.value.trim().toUpperCase();
        const ok = codeVal === targetCode;
        codeInput.classList.toggle("valid", ok);
        if (ok) {
          ctx.completeSubgoal("code", `Код деплоя ${targetCode} подтверждён!`);
        }
        updateReadinessUI();
      });

      function onBoostChange() {
        boostVal = Number(boostSlider.value);
        boostReadout.textContent = `${boostVal}%`;
        boostReadout.classList.toggle("ok", boostVal >= 80);
        if (boostVal >= 80) {
          ctx.completeSubgoal("boost", `Boost установлен на ${boostVal}%!`);
        }
        updateReadinessUI();
      }

      boostSlider.addEventListener("input", onBoostChange);
      boostSlider.addEventListener("change", onBoostChange);

      swGpu.addEventListener("click", () => {
        gpuTurbo = !gpuTurbo;
        swGpu.classList.toggle("on", gpuTurbo);
        swGpu.setAttribute("aria-checked", String(gpuTurbo));
        checkHardwareGoal();
      });

      swZero.addEventListener("click", () => {
        zeroCopy = !zeroCopy;
        swZero.classList.toggle("on", zeroCopy);
        swZero.setAttribute("aria-checked", String(zeroCopy));
        checkHardwareGoal();
      });

      chipBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedChip = btn.dataset.chip;
          chipBtns.forEach((b) => b.classList.toggle("active", b.dataset.chip === selectedChip));
          checkHardwareGoal();
        });
      });

      deployBtn.addEventListener("click", () => {
        if (deployed) return;
        const missing = [];
        if (codeVal !== targetCode) missing.push(`код ${targetCode}`);
        if (boostVal < 80) missing.push("Boost ≥ 80%");
        if (!gpuTurbo) missing.push("тумблер GPU Turbo");
        if (!zeroCopy) missing.push("тумблер Zero-Copy");
        if (selectedChip !== "RTX-3060") missing.push("чип RTX-3060");

        if (missing.length) {
          ctx.recordMistake(`Нельзя запустить деплой: нужно ${missing.join(", ")}!`);
          return;
        }

        deployed = true;
        deployBtn.disabled = true;
        deployBtn.textContent = "Deployed ✓";
        updateReadinessUI();
        ctx.completeSubgoal("deploy", `Деплой ${targetCode} успешно запущен!`);
      });
    },
  });
})();
