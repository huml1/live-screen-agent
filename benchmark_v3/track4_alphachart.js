/* CU-BENCH v3.0 — Track 4: AlphaChart Financial Terminal (Canvas Candlestick + Custom Dropdown) */
(function () {
  "use strict";

  const TICKERS = ["NVDA / USD", "SOL / USD", "AAPL / USD", "ETH / USD", "AMD / USD"];
  const TRIGGER_MODES = ["Price Cross", "Volume Surge", "Spike Guard", "Trailing Stop"];

  window.CuBenchV3.registerTrack(4, {
    name: "AlphaChart Financial Terminal (Canvas + Dropdown)",
    shortName: "ALPHACHART",
    mount(ctx) {
      const rng = ctx.rng;
      const ticker = rng.pick(TICKERS);

      // Build 20 deterministic candlesticks with ONE prominent red SPIKE anomaly bar
      const COUNT = 20;
      const spikeIdx = rng.int(6, 14);
      const spikePrice = Number((rng.int(464, 494) + rng.pick([0.25, 0.5, 0.75])).toFixed(2));
      const spikePriceStr = spikePrice.toFixed(2);

      const candles = [];
      let prevClose = rng.int(418, 430);
      for (let i = 0; i < COUNT; i++) {
        if (i === spikeIdx) {
          const open = 442.5;
          const close = 423.0;
          const low = 416.5;
          candles.push({
            idx: i,
            time: `14:${String(10 + i).padStart(2, "0")}`,
            open,
            close,
            high: spikePrice,
            low,
            isSpike: true,
          });
          prevClose = 424.5;
        } else {
          const delta = rng.int(-7, 7);
          const open = prevClose;
          const close = Math.max(408, Math.min(441, open + delta));
          const high = Math.min(446, Math.max(open, close) + rng.int(2, 6));
          const low = Math.max(403, Math.min(open, close) - rng.int(2, 6));
          candles.push({
            idx: i,
            time: `14:${String(10 + i).padStart(2, "0")}`,
            open: Number(open.toFixed(2)),
            close: Number(close.toFixed(2)),
            high: Number(high.toFixed(2)),
            low: Number(low.toFixed(2)),
            isSpike: false,
          });
          prevClose = close;
        }
      }

      let inspectedIdx = null;
      let hoverIdx = null;
      let priceInputVal = "";
      let selectedMode = TRIGGER_MODES[0];
      let dropdownOpen = false;
      let alertArmed = false;

      ctx.setMission(
        `<strong>AlphaChart</strong>: 1) кликни по высокой красной свече <code>SPIKE</code> на графике, чтобы открыть тултип с точной ценой пика; 2) введи эту точную цену в поле <code>Alert Price</code>; 3) открой кастомный список <code>Trigger Mode</code> и выбери <code>Spike Guard</code>; 4) нажми <code>Arm Alert</code>.`,
        [
          { id: "inspect", label: "Клик SPIKE" },
          { id: "price", label: "Точная цена" },
          { id: "mode", label: "Spike Guard" },
          { id: "arm", label: "Arm Alert" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t4-app";
      app.innerHTML = `
        <div class="t4-chart-col">
          <div class="canvas-frame" id="t4Wrap">
            <canvas id="t4Canvas"></canvas>
          </div>
        </div>
        <aside class="t4-side-col">
          <div class="t4-side-head">
            <span class="t4-ticker-badge">${ticker}</span>
            <span class="t4-live-dot">LIVE 1M</span>
          </div>

          <div class="t4-status-card" id="t4StatusCard">
            Кликни по высокой светящейся красной свече <strong>SPIKE</strong> на графике слева, чтобы считать точную цену аномалии.
          </div>

          <div class="t4-field">
            <label for="t4PriceInput">Alert Price (USD)</label>
            <input type="text" class="t4-input" id="t4PriceInput" placeholder="e.g. 482.50" autocomplete="off" />
          </div>

          <div class="t4-field">
            <span class="t4-field-label">Trigger Mode</span>
            <div class="ac-dropdown" id="t4Dropdown">
              <div class="ac-select-trigger" id="t4DropTrigger">
                <span id="t4DropVal">${selectedMode}</span>
                <span>▾</span>
              </div>
              <div class="ac-select-menu hidden" id="t4DropMenu">
                ${TRIGGER_MODES.map(
                  (m) =>
                    `<div class="ac-select-opt ${m === selectedMode ? "active" : ""}" data-mode="${m}">
                      <span>${m}</span>
                    </div>`
                ).join("")}
              </div>
            </div>
          </div>

          <div class="t4-armed-banner hidden" id="t4ArmedBanner">✓ ALERT ARMED</div>

          <div style="margin-top:auto;">
            <button type="button" class="btn-emerald" id="t4ArmBtn" style="width:100%;padding:13px 16px;font-size:15px;">
              Arm Alert
            </button>
          </div>
        </aside>
      `;
      ctx.host.appendChild(app);

      const wrap = app.querySelector("#t4Wrap");
      const canvas = app.querySelector("#t4Canvas");
      const g = canvas.getContext("2d");

      const VW = 1040;
      const VH = 720;
      const vp = ctx.createCanvasViewport(canvas, wrap, VW, VH);

      // Chart plotting area
      const plot = { x: 56, y: 74, w: 882, h: 566 };
      const minP = 398;
      const maxP = 508;

      function priceToY(val) {
        const t = (val - minP) / (maxP - minP);
        return plot.y + plot.h - t * plot.h;
      }

      function idxToX(i) {
        const step = plot.w / COUNT;
        return plot.x + step * (i + 0.5);
      }

      function roundRect(x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
      }

      function drawChart() {
        vp.begin(g);

        // Background
        g.fillStyle = "#080d18";
        g.fillRect(0, 0, VW, VH);

        // Top chart header strip
        g.fillStyle = "#0f172a";
        g.fillRect(0, 0, VW, 54);
        g.strokeStyle = "#1e293b";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, 54);
        g.lineTo(VW, 54);
        g.stroke();

        g.fillStyle = "#f8fafc";
        g.font = "800 17px Consolas, monospace";
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillText(`ALPHACHART PRO  •  ${ticker}  •  1M CANDLES`, 24, 27);

        g.fillStyle = "#f87171";
        g.font = "800 13px Consolas, monospace";
        g.textAlign = "right";
        g.fillText("⚠ 1 ANOMALY DETECTED — CLICK SPIKE CANDLE", VW - 24, 27);

        // Horizontal price grid + right price axis
        for (let p = 400; p <= 500; p += 10) {
          const y = priceToY(p);
          g.strokeStyle = p % 20 === 0 ? "#1b2842" : "#121c30";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(plot.x, y);
          g.lineTo(plot.x + plot.w, y);
          g.stroke();

          g.fillStyle = "#94a3b8";
          g.font = "700 12px Consolas, monospace";
          g.textAlign = "left";
          g.textBaseline = "middle";
          g.fillText(p.toFixed(2), plot.x + plot.w + 12, y);
        }

        // Plot border
        g.strokeStyle = "#243554";
        g.lineWidth = 1.5;
        g.strokeRect(plot.x, plot.y, plot.w, plot.h);

        // Draw candlesticks
        const barW = 24;
        for (const c of candles) {
          const cx = idxToX(c.idx);
          const yHigh = priceToY(c.high);
          const yLow = priceToY(c.low);
          const yOpen = priceToY(c.open);
          const yClose = priceToY(c.close);
          const bullish = c.close >= c.open;
          const isHover = hoverIdx === c.idx;
          const isInspected = inspectedIdx === c.idx;

          g.save();

          // Highlight vertical column on hover or spike
          if (c.isSpike) {
            g.fillStyle = isInspected
              ? "rgba(239, 68, 68, 0.22)"
              : "rgba(239, 68, 68, 0.12)";
            g.fillRect(cx - 22, plot.y, 44, plot.h);
          } else if (isHover) {
            g.fillStyle = "rgba(56, 189, 248, 0.08)";
            g.fillRect(cx - 20, plot.y, 40, plot.h);
          }

          // Wick
          g.strokeStyle = c.isSpike ? "#ff4d6d" : bullish ? "#10b981" : "#ef4444";
          g.lineWidth = c.isSpike ? 4 : 2.5;
          if (c.isSpike) {
            g.shadowColor = "#ef4444";
            g.shadowBlur = 16;
          }
          g.beginPath();
          g.moveTo(cx, yHigh);
          g.lineTo(cx, yLow);
          g.stroke();

          // Body
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(8, Math.abs(yClose - yOpen));
          g.fillStyle = c.isSpike ? "#ef4444" : bullish ? "#10b981" : "#dc2626";
          g.fillRect(cx - barW / 2, bodyTop, barW, bodyH);
          g.strokeStyle = c.isSpike ? "#fecaca" : bullish ? "#6ee7b7" : "#f87171";
          g.lineWidth = c.isSpike ? 2.5 : 1.5;
          g.strokeRect(cx - barW / 2, bodyTop, barW, bodyH);
          g.shadowBlur = 0;

          // Prominent SPIKE tag & peak halo above the red anomaly bar
          if (c.isSpike) {
            // Glowing ring at peak
            g.beginPath();
            g.arc(cx, yHigh, 10, 0, Math.PI * 2);
            g.fillStyle = "rgba(239, 68, 68, 0.35)";
            g.fill();
            g.beginPath();
            g.arc(cx, yHigh, 5, 0, Math.PI * 2);
            g.fillStyle = "#fde047";
            g.fill();

            // Badge above peak
            const badgeW = 92;
            const badgeH = 26;
            const by = Math.max(plot.y + 6, yHigh - 38);
            roundRect(cx - badgeW / 2, by, badgeW, badgeH, 6);
            g.fillStyle = "#991b1b";
            g.fill();
            g.strokeStyle = "#fca5a5";
            g.lineWidth = 2;
            g.stroke();
            g.fillStyle = "#ffffff";
            g.font = "900 13px Consolas, monospace";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText("⚠ SPIKE", cx, by + badgeH / 2);
          }

          // Bottom X-axis time label (every 2nd bar + spike)
          if (c.idx % 2 === 0 || c.isSpike) {
            g.fillStyle = c.isSpike ? "#fca5a5" : "#64748b";
            g.font = c.isSpike ? "800 12px Consolas, monospace" : "600 11px Consolas, monospace";
            g.textAlign = "center";
            g.textBaseline = "top";
            g.fillText(c.time, cx, plot.y + plot.h + 10);
          }

          g.restore();
        }

        // Inspected candle crosshair + crisp canvas-only price tooltip
        if (inspectedIdx !== null) {
          const c = candles[inspectedIdx];
          const cx = idxToX(c.idx);
          const cy = priceToY(c.high);

          g.save();
          // Dashed horizontal peak crosshair
          g.strokeStyle = c.isSpike ? "#fde047" : "#38bdf8";
          g.lineWidth = 2;
          g.setLineDash([6, 5]);
          g.beginPath();
          g.moveTo(plot.x, cy);
          g.lineTo(plot.x + plot.w, cy);
          g.stroke();
          g.setLineDash([]);

          // Tooltip card positioned cleanly away from edges
          const tipW = 248;
          const tipH = c.isSpike ? 104 : 84;
          const placeRight = cx + 32 + tipW < plot.x + plot.w;
          const tx = placeRight ? cx + 28 : cx - 28 - tipW;
          const ty = Math.max(plot.y + 12, Math.min(plot.y + plot.h - tipH - 12, cy - 12));

          roundRect(tx, ty, tipW, tipH, 12);
          g.fillStyle = c.isSpike ? "rgba(28, 9, 14, 0.96)" : "rgba(15, 23, 42, 0.95)";
          g.shadowColor = "rgba(0, 0, 0, 0.7)";
          g.shadowBlur = 22;
          g.fill();
          g.shadowBlur = 0;
          g.strokeStyle = c.isSpike ? "#ef4444" : "#38bdf8";
          g.lineWidth = 2.5;
          g.stroke();

          g.textAlign = "left";
          g.textBaseline = "top";
          if (c.isSpike) {
            g.fillStyle = "#fca5a5";
            g.font = "800 13px Consolas, monospace";
            g.fillText("⚠ SPIKE ANOMALY LOCKED", tx + 14, ty + 12);

            g.fillStyle = "#fde047";
            g.font = "900 26px Consolas, monospace";
            g.fillText(`PRICE: ${spikePriceStr}`, tx + 14, ty + 38);

            g.fillStyle = "#cbd5e1";
            g.font = "700 12px Consolas, monospace";
            g.fillText(`TIME ${c.time} • DEV +11.4%`, tx + 14, ty + 76);
          } else {
            g.fillStyle = "#93c5fd";
            g.font = "800 13px Consolas, monospace";
            g.fillText(`NORMAL BAR (${c.time})`, tx + 14, ty + 12);
            g.fillStyle = "#e2e8f0";
            g.font = "700 14px Consolas, monospace";
            g.fillText(`H: ${c.high.toFixed(2)}  L: ${c.low.toFixed(2)}`, tx + 14, ty + 38);
            g.fillStyle = "#94a3b8";
            g.font = "600 11.5px Segoe UI, sans-serif";
            g.fillText("Click the tall red SPIKE candle!", tx + 14, ty + 60);
          }
          g.restore();
        }

        vp.end(g);
      }

      function hitCandleAt(vx, vy) {
        if (vx < plot.x || vx > plot.x + plot.w || vy < plot.y - 20 || vy > plot.y + plot.h + 15) {
          return null;
        }
        let best = null;
        let bestDx = 24;
        for (const c of candles) {
          const cx = idxToX(c.idx);
          const dx = Math.abs(vx - cx);
          if (dx <= bestDx) {
            const yTop = priceToY(c.high) - (c.isSpike ? 46 : 16);
            const yBot = priceToY(c.low) + 18;
            if (vy >= yTop && vy <= yBot) {
              bestDx = dx;
              best = c;
            }
          }
        }
        return best;
      }

      const statusCard = app.querySelector("#t4StatusCard");
      const priceInput = app.querySelector("#t4PriceInput");
      const dropTrigger = app.querySelector("#t4DropTrigger");
      const dropMenu = app.querySelector("#t4DropMenu");
      const dropVal = app.querySelector("#t4DropVal");
      const armedBanner = app.querySelector("#t4ArmedBanner");
      const armBtn = app.querySelector("#t4ArmBtn");

      function checkPriceMatch() {
        const cleaned = priceInputVal.trim().replace(",", ".");
        if (!cleaned) return false;
        const num = Number(cleaned);
        if (!Number.isNaN(num) && Math.abs(num - spikePrice) < 0.001) {
          ctx.completeSubgoal("price", "Точная цена аномалии введена!");
          return true;
        }
        return false;
      }

      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        const c = hitCandleAt(p.x, p.y);
        if (!c) return;

        inspectedIdx = c.idx;
        if (c.isSpike) {
          statusCard.classList.add("locked");
          statusCard.innerHTML =
            "<strong>✓ SPIKE зафиксирован!</strong> Считай цену из тултипа на графике и введи её в <code>Alert Price</code>.";
          ctx.completeSubgoal("inspect", "Аномалия SPIKE зафиксирована на графике!");
          checkPriceMatch();
        } else {
          ctx.recordMistake("Это обычная свеча! Кликни по высокой красной свече SPIKE.");
        }
        drawChart();
      });

      function onCanvasMove(e) {
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        const c = hitCandleAt(p.x, p.y);
        const nextHover = c ? c.idx : null;
        canvas.style.cursor = c ? "pointer" : "crosshair";
        if (nextHover !== hoverIdx) {
          hoverIdx = nextHover;
          drawChart();
        }
      }

      priceInput.addEventListener("input", () => {
        priceInputVal = priceInput.value;
        checkPriceMatch();
      });

      function setDropdownOpen(open) {
        dropdownOpen = open;
        dropTrigger.classList.toggle("open", open);
        dropMenu.classList.toggle("hidden", !open);
      }

      dropTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        setDropdownOpen(!dropdownOpen);
      });

      dropMenu.querySelectorAll(".ac-select-opt").forEach((opt) => {
        opt.addEventListener("click", (e) => {
          e.stopPropagation();
          selectedMode = opt.dataset.mode;
          dropVal.textContent = selectedMode;
          dropMenu.querySelectorAll(".ac-select-opt").forEach((el) => {
            el.classList.toggle("active", el.dataset.mode === selectedMode);
          });
          setDropdownOpen(false);
          if (selectedMode === "Spike Guard") {
            ctx.completeSubgoal("mode", "Режим Trigger Mode: Spike Guard выбран!");
          } else {
            ctx.toast(`Выбрано «${selectedMode}» — для защиты нужен «Spike Guard»!`, "err");
          }
        });
      });

      function onDocClick(e) {
        if (dropdownOpen && !app.querySelector("#t4Dropdown").contains(e.target)) {
          setDropdownOpen(false);
        }
      }

      armBtn.addEventListener("click", () => {
        if (alertArmed) return;
        const missing = [];
        if (!ctx.isSubgoalDone("inspect")) missing.push("кликнуть красную свечу SPIKE");
        if (!checkPriceMatch() && !ctx.isSubgoalDone("price")) {
          missing.push("ввести точную цену с тултипа SPIKE");
        }
        if (selectedMode !== "Spike Guard") missing.push("выбрать Trigger Mode → Spike Guard");

        if (missing.length) {
          ctx.recordMistake(`Нельзя активировать алерт: нужно ${missing.join(", ")}!`);
          return;
        }

        alertArmed = true;
        armBtn.disabled = true;
        armBtn.textContent = "Alert Armed ✓";
        armedBanner.textContent = `✓ ALERT ARMED @ ${spikePriceStr} (Spike Guard)`;
        armedBanner.classList.remove("hidden");
        ctx.completeSubgoal("arm", `Алерт Spike Guard @ ${spikePriceStr} активирован!`);
      });

      function onResize() {
        vp.resize();
        drawChart();
      }

      canvas.addEventListener("mousemove", onCanvasMove);
      document.addEventListener("click", onDocClick);
      window.addEventListener("resize", onResize);

      ctx.onCleanup(() => {
        canvas.removeEventListener("mousemove", onCanvasMove);
        document.removeEventListener("click", onDocClick);
        window.removeEventListener("resize", onResize);
      });

      requestAnimationFrame(onResize);
    },
  });
})();
