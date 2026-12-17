/* CU-BENCH v3.0 — Track 3: ColorCut NLE & Color Grading Studio (Canvas Preview + Timeline + Color Wheel) */
(function () {
  "use strict";

  window.CuBenchV3.registerTrack(3, {
    name: "ColorCut NLE & Color Grading Studio (Canvas)",
    shortName: "COLORCUT",
    mount(ctx) {
      const rng = ctx.rng;
      const targetSec = rng.pick([3.0, 4.0, 5.0, 6.0, 7.0]);
      const targetSecStr = `${String(targetSec.toFixed(1)).padStart(4, "0")}s`;
      const TOLERANCE = 0.8;

      let playheadSec = targetSec <= 5.0 ? 8.5 : 1.5;
      let clipSplitAt = null; // number | null
      let scrubbing = false;
      let draggingWheel = false;

      // Color wheel state (normalized -1..1, center = 0,0)
      let wheelNx = 0;
      let wheelNy = 0;
      let gradeLabel = "NEUTRAL";

      // Export animation state (2.5s canvas progress bar)
      let exporting = false;
      let exportPct = 0;
      let exportRaf = null;
      let hoverSplit = false;

      // Deterministic waveform bars for timeline visual richness
      const waveHeights = [];
      for (let i = 0; i < 90; i++) {
        waveHeights.push(rng.int(12, 48));
      }

      ctx.setMission(
        `<strong>ColorCut NLE</strong>: 1) перетащи/кликни таймлайн к бирюзовой метке <code>${targetSecStr}</code> (±0.8s) до появления <strong>MARKER LOCKED</strong>; 2) нажми <code>✂ Split</code> на тулбаре холста; 3) кликни/перетяни точку на <strong>Color Wheel</strong> в верхний правый сектор <code>WARM AMBER</code>; 4) нажми <code>Export 60 FPS</code> и дождись 100%.`,
        [
          { id: "scrub", label: `Метка ${targetSecStr}` },
          { id: "split", label: "Split клипа" },
          { id: "grade", label: "WARM AMBER" },
          { id: "export", label: "Export 60 FPS" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t3-app";
      app.innerHTML = `
        <div class="t3-main-col">
          <div class="canvas-frame" id="t3NleWrap">
            <canvas id="t3NleCanvas"></canvas>
          </div>
        </div>
        <aside class="t3-grade-col">
          <div class="t3-panel-head">
            <h3>Color Wheel • 2D</h3>
            <span class="t3-grade-pill" id="t3GradePill">NEUTRAL</span>
          </div>
          <div class="t3-wheel-wrap" id="t3WheelWrap">
            <canvas id="t3WheelCanvas"></canvas>
          </div>
          <div class="t3-readout-grid">
            <div class="t3-readout"><span>Temp</span><strong id="t3ValTemp">0</strong></div>
            <div class="t3-readout"><span>Tint</span><strong id="t3ValTint">0</strong></div>
            <div class="t3-readout"><span>Playhead</span><strong id="t3ValSec">${playheadSec.toFixed(1)}s</strong></div>
          </div>
          <div class="t3-export-box">
            <div class="t3-export-hint" id="t3ExportHint">Заверши 3 шага и запусти 60 FPS рендер</div>
            <button type="button" class="btn-emerald" id="t3ExportBtn" style="width:100%;padding:13px 16px;font-size:15px;">
              Export 60 FPS
            </button>
          </div>
        </aside>
      `;
      ctx.host.appendChild(app);

      // ---- 1. Main NLE Canvas (Preview + Canvas Toolbar + Scrubbable Timeline) ----
      const VW = 1040;
      const VH = 740;
      const nleWrap = app.querySelector("#t3NleWrap");
      const nleCanvas = app.querySelector("#t3NleCanvas");
      const g = nleCanvas.getContext("2d");
      const nleVp = ctx.createCanvasViewport(nleCanvas, nleWrap, VW, VH);

      const previewRect = { x: 24, y: 18, w: 992, h: 404 };
      const btnSplit = { x: 420, y: 438, w: 200, h: 46 };
      const tlX = 92;
      const tlW = 910;
      const tlMaxSec = 10.0;
      const tlTopY = 508;
      const clipY = 562;
      const clipH = 114;

      function secToX(sec) {
        return tlX + (sec / tlMaxSec) * tlW;
      }

      function xToSec(vx) {
        return Math.max(0, Math.min(tlMaxSec, ((vx - tlX) / tlW) * tlMaxSec));
      }

      function roundRect(ctx2d, x, y, w, h, r) {
        ctx2d.beginPath();
        ctx2d.moveTo(x + r, y);
        ctx2d.arcTo(x + w, y, x + w, y + h, r);
        ctx2d.arcTo(x + w, y + h, x, y + h, r);
        ctx2d.arcTo(x, y + h, x, y, r);
        ctx2d.arcTo(x, y, x + w, y, r);
        ctx2d.closePath();
      }

      function isMarkerLocked() {
        return Math.abs(playheadSec - targetSec) <= TOLERANCE;
      }

      function drawNle() {
        nleVp.begin(g);

        // Background
        g.fillStyle = "#080d18";
        g.fillRect(0, 0, VW, VH);

        // ---- PREVIEW MONITOR ----
        g.save();
        roundRect(g, previewRect.x, previewRect.y, previewRect.w, previewRect.h, 12);
        g.clip();

        // Stylized cinema frame affected live by Color Wheel (wheelNx, wheelNy)
        const warmAmt = Math.max(0, wheelNx) * Math.max(0, -wheelNy);
        const coolAmt = Math.max(0, -wheelNx) * Math.max(0, -wheelNy);
        const indigoAmt = Math.max(0, -wheelNx) * Math.max(0, wheelNy);
        const roseAmt = Math.max(0, wheelNx) * Math.max(0, wheelNy);

        const skyGrad = g.createLinearGradient(0, previewRect.y, 0, previewRect.y + previewRect.h);
        skyGrad.addColorStop(0, "#101b33");
        skyGrad.addColorStop(0.55, "#1e293b");
        skyGrad.addColorStop(1, "#0b1120");
        g.fillStyle = skyGrad;
        g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);

        // Sun / Horizon orb reacting to playhead position
        const sunX = previewRect.x + 180 + (playheadSec / tlMaxSec) * 620;
        const sunY = previewRect.y + 175 + Math.sin(playheadSec * 0.7) * 28;
        const sunGrad = g.createRadialGradient(sunX, sunY, 12, sunX, sunY, 150);
        sunGrad.addColorStop(0, warmAmt > 0.05 ? "#fde68a" : "#7dd3fc");
        sunGrad.addColorStop(0.4, warmAmt > 0.05 ? "rgba(245, 158, 11, 0.55)" : "rgba(56, 189, 248, 0.35)");
        sunGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        g.fillStyle = sunGrad;
        g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);

        // Stylized silhouette skyline
        g.fillStyle = "#0a101d";
        const bldgs = [
          [40, 260, 75, 160], [130, 210, 88, 210], [235, 285, 65, 135],
          [320, 185, 110, 235], [450, 240, 80, 180], [555, 195, 95, 225],
          [675, 255, 90, 165], [790, 205, 115, 215], [920, 265, 85, 155],
        ];
        for (const [bx, by, bw, bh] of bldgs) {
          g.fillRect(previewRect.x + bx, previewRect.y + by, bw, bh);
        }

        // Live Color Grading Tint overlay from 2D Color Wheel
        if (warmAmt > 0.01) {
          g.fillStyle = `rgba(245, 158, 11, ${Math.min(0.42, 0.14 + warmAmt * 0.45)})`;
          g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
        } else if (coolAmt > 0.01) {
          g.fillStyle = `rgba(6, 182, 212, ${Math.min(0.38, 0.12 + coolAmt * 0.42)})`;
          g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
        } else if (indigoAmt > 0.01) {
          g.fillStyle = `rgba(99, 102, 241, ${Math.min(0.38, 0.12 + indigoAmt * 0.42)})`;
          g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
        } else if (roseAmt > 0.01) {
          g.fillStyle = `rgba(244, 63, 94, ${Math.min(0.38, 0.12 + roseAmt * 0.42)})`;
          g.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
        }

        // Preview top overlay metadata
        g.fillStyle = "rgba(8, 13, 24, 0.78)";
        g.fillRect(previewRect.x, previewRect.y, previewRect.w, 40);
        g.fillStyle = "#e2e8f0";
        g.font = "800 14px Consolas, monospace";
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillText("PROGRAM MONITOR • 1920×1080 @ 60 FPS", previewRect.x + 16, previewRect.y + 20);
        g.textAlign = "right";
        g.fillStyle = "#38bdf8";
        g.fillText(
          `TC 00:${String(playheadSec.toFixed(1)).padStart(4, "0")} / 00:10.0  |  GRADE: ${gradeLabel}`,
          previewRect.x + previewRect.w - 16,
          previewRect.y + 20
        );

        // MARKER LOCKED banner inside preview canvas
        if (isMarkerLocked()) {
          roundRect(g, previewRect.x + 315, previewRect.y + 62, 362, 54, 12);
          g.fillStyle = "rgba(6, 78, 59, 0.92)";
          g.fill();
          g.strokeStyle = "#34d399";
          g.lineWidth = 3;
          g.stroke();
          g.fillStyle = "#a7f3d0";
          g.font = "900 22px Consolas, monospace";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText("✓ MARKER LOCKED", previewRect.x + 496, previewRect.y + 89);
        } else {
          roundRect(g, previewRect.x + 336, previewRect.y + 62, 320, 44, 10);
          g.fillStyle = "rgba(15, 23, 42, 0.85)";
          g.fill();
          g.strokeStyle = "#334155";
          g.lineWidth = 2;
          g.stroke();
          g.fillStyle = "#94a3b8";
          g.font = "700 15px Consolas, monospace";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(`SCRUB TO CYAN TICK (${targetSecStr})`, previewRect.x + 496, previewRect.y + 84);
        }

        // Split confirmation chip
        if (clipSplitAt !== null) {
          roundRect(g, previewRect.x + 18, previewRect.y + 54, 180, 34, 8);
          g.fillStyle = "rgba(30, 58, 138, 0.9)";
          g.fill();
          g.strokeStyle = "#60a5fa";
          g.lineWidth = 2;
          g.stroke();
          g.fillStyle = "#dbeafe";
          g.font = "800 13px Consolas, monospace";
          g.textAlign = "center";
          g.fillText(`✂ SPLIT @ ${clipSplitAt.toFixed(1)}s`, previewRect.x + 108, previewRect.y + 71);
        }

        // Export 60 FPS Canvas Progress Bar Overlay
        if (exporting || exportPct >= 100) {
          roundRect(g, previewRect.x + 160, previewRect.y + 276, 672, 92, 14);
          g.fillStyle = "rgba(7, 11, 20, 0.94)";
          g.fill();
          g.strokeStyle = exportPct >= 100 ? "#10b981" : "#38bdf8";
          g.lineWidth = 3;
          g.stroke();

          g.fillStyle = "#f8fafc";
          g.font = "800 16px Consolas, monospace";
          g.textAlign = "left";
          g.fillText(
            exportPct >= 100 ? "✓ EXPORT 60 FPS COMPLETE" : "RENDERING 60 FPS MASTER...",
            previewRect.x + 188,
            previewRect.y + 305
          );
          g.textAlign = "right";
          g.fillStyle = exportPct >= 100 ? "#34d399" : "#38bdf8";
          g.fillText(`${Math.round(exportPct)}%`, previewRect.x + 804, previewRect.y + 305);

          // Bar track
          roundRect(g, previewRect.x + 188, previewRect.y + 328, 616, 22, 11);
          g.fillStyle = "#1e293b";
          g.fill();

          // Bar fill
          const fillW = Math.max(12, (616 * Math.min(100, exportPct)) / 100);
          roundRect(g, previewRect.x + 188, previewRect.y + 328, fillW, 22, 11);
          g.fillStyle = exportPct >= 100 ? "#10b981" : "#0ea5e9";
          g.fill();
        }

        g.restore();

        // Preview frame border
        roundRect(g, previewRect.x, previewRect.y, previewRect.w, previewRect.h, 12);
        g.strokeStyle = isMarkerLocked() ? "#10b981" : "#243554";
        g.lineWidth = 2.5;
        g.stroke();

        // ---- CANVAS TOOLBAR (with Split scissors button) ----
        g.fillStyle = "#0f172a";
        roundRect(g, 24, 430, 992, 62, 10);
        g.fill();
        g.strokeStyle = "#24324a";
        g.lineWidth = 1.5;
        g.stroke();

        g.fillStyle = "#94a3b8";
        g.font = "700 13px Consolas, monospace";
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillText("CANVAS TOOLBAR", 44, 461);

        // Prominent ✂ Split button drawn on canvas toolbar
        const splitDone = clipSplitAt !== null;
        const canSplitNow = isMarkerLocked() && !splitDone;
        g.save();
        roundRect(g, btnSplit.x, btnSplit.y, btnSplit.w, btnSplit.h, 10);
        g.fillStyle = splitDone
          ? "#065f46"
          : canSplitNow
          ? hoverSplit
            ? "#0284c7"
            : "#0369a1"
          : hoverSplit
          ? "#334155"
          : "#1e293b";
        if (canSplitNow) {
          g.shadowColor = "#38bdf8";
          g.shadowBlur = 14;
        }
        g.fill();
        g.strokeStyle = splitDone ? "#34d399" : canSplitNow ? "#7dd3fc" : "#475569";
        g.lineWidth = 2.5;
        g.stroke();
        g.fillStyle = "#ffffff";
        g.font = "800 17px Segoe UI, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(
          splitDone ? "✂ Split ✓" : "✂ Split",
          btnSplit.x + btnSplit.w / 2,
          btnSplit.y + btnSplit.h / 2
        );
        g.restore();

        // Timecode pill right of toolbar
        g.fillStyle = "#38bdf8";
        g.font = "800 15px Consolas, monospace";
        g.textAlign = "right";
        g.fillText(`PLAYHEAD: ${String(playheadSec.toFixed(1)).padStart(4, "0")}s`, 996, 461);

        // ---- SCRUBBABLE CANVAS TIMELINE ----
        g.fillStyle = "#0d1424";
        roundRect(g, 24, tlTopY, 992, 214, 12);
        g.fill();
        g.strokeStyle = "#243554";
        g.lineWidth = 2;
        g.stroke();

        // Ruler ticks 0s..10s
        for (let s = 0; s <= tlMaxSec; s++) {
          const rx = secToX(s);
          g.strokeStyle = s === targetSec ? "#22d3ee" : "#24324a";
          g.lineWidth = s === targetSec ? 2 : 1;
          g.beginPath();
          g.moveTo(rx, tlTopY + 14);
          g.lineTo(rx, tlTopY + 196);
          g.stroke();

          g.fillStyle = s === targetSec ? "#22d3ee" : "#94a3b8";
          g.font = s === targetSec ? "800 13px Consolas, monospace" : "700 12px Consolas, monospace";
          g.textAlign = "center";
          g.fillText(`${String(s).padStart(2, "0")}.0s`, rx, tlTopY + 32);
        }

        // Track V1 label box
        roundRect(g, 36, clipY, 48, clipH, 8);
        g.fillStyle = "#172554";
        g.fill();
        g.fillStyle = "#93c5fd";
        g.font = "800 14px Consolas, monospace";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("V1", 60, clipY + clipH / 2);

        // Timeline clip track background
        roundRect(g, tlX, clipY, tlW, clipH, 8);
        g.fillStyle = "#111b30";
        g.fill();

        // Draw V1 clip (single piece or split into PART A & PART B)
        function drawClipSegment(x1, x2, label, accent) {
          const w = Math.max(16, x2 - x1);
          roundRect(g, x1, clipY + 8, w, clipH - 16, 8);
          g.fillStyle = accent;
          g.fill();
          g.strokeStyle = "#7dd3fc";
          g.lineWidth = 2;
          g.stroke();

          // Waveform bars inside segment
          g.save();
          roundRect(g, x1, clipY + 8, w, clipH - 16, 8);
          g.clip();
          g.fillStyle = "rgba(255, 255, 255, 0.22)";
          for (let i = 0; i < waveHeights.length; i++) {
            const wx = tlX + 6 + i * 10;
            if (wx >= x1 + 4 && wx <= x2 - 6) {
              const wh = waveHeights[i];
              g.fillRect(wx, clipY + clipH - 12 - wh, 5, wh);
            }
          }
          g.restore();

          g.fillStyle = "#ffffff";
          g.font = "800 13px Consolas, monospace";
          g.textAlign = "left";
          g.textBaseline = "top";
          if (w > 95) g.fillText(label, x1 + 12, clipY + 18);
        }

        if (clipSplitAt === null) {
          drawClipSegment(secToX(0.3), secToX(9.7), "MAIN_SEQUENCE_60FPS.MOV", "#1d4ed8");
        } else {
          const cutX = secToX(clipSplitAt);
          drawClipSegment(secToX(0.3), cutX - 4, "CLIP_PART_A", "#059669");
          drawClipSegment(cutX + 4, secToX(9.7), "CLIP_PART_B", "#0284c7");
        }

        // Glowing CYAN Target Marker tick on timeline
        const tx = secToX(targetSec);
        g.save();
        g.strokeStyle = "#22d3ee";
        g.lineWidth = 3.5;
        g.shadowColor = "#22d3ee";
        g.shadowBlur = 12;
        g.beginPath();
        g.moveTo(tx, tlTopY + 42);
        g.lineTo(tx, tlTopY + 194);
        g.stroke();

        // Cyan diamond marker
        g.fillStyle = "#22d3ee";
        g.beginPath();
        g.moveTo(tx, tlTopY + 42);
        g.lineTo(tx + 9, tlTopY + 52);
        g.lineTo(tx, tlTopY + 62);
        g.lineTo(tx - 9, tlTopY + 52);
        g.closePath();
        g.fill();

        // Cyan target tag below clip
        roundRect(g, tx - 62, tlTopY + 178, 124, 24, 6);
        g.fillStyle = "#083344";
        g.fill();
        g.strokeStyle = "#22d3ee";
        g.lineWidth = 1.5;
        g.stroke();
        g.shadowBlur = 0;
        g.fillStyle = "#67e8f9";
        g.font = "800 12px Consolas, monospace";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(`TARGET ${targetSecStr}`, tx, tlTopY + 190);
        g.restore();

        // Playhead needle (bright amber/red draggable scrubber)
        const px = secToX(playheadSec);
        g.save();
        g.strokeStyle = "#f97316";
        g.lineWidth = 3.5;
        g.beginPath();
        g.moveTo(px, tlTopY + 42);
        g.lineTo(px, tlTopY + 178);
        g.stroke();

        // Playhead top handle cap
        g.fillStyle = "#f97316";
        g.beginPath();
        g.moveTo(px - 12, tlTopY + 38);
        g.lineTo(px + 12, tlTopY + 38);
        g.lineTo(px + 12, tlTopY + 50);
        g.lineTo(px, tlTopY + 62);
        g.lineTo(px - 12, tlTopY + 50);
        g.closePath();
        g.fill();
        g.strokeStyle = "#fff7ed";
        g.lineWidth = 1.5;
        g.stroke();
        g.restore();

        nleVp.end(g);
      }

      // ---- 2. 2D Color Wheel Canvas ----
      const WW = 340;
      const WH = 340;
      const wheelCX = 170;
      const wheelCY = 170;
      const wheelR = 114;

      const wheelWrap = app.querySelector("#t3WheelWrap");
      const wheelCanvas = app.querySelector("#t3WheelCanvas");
      const wg = wheelCanvas.getContext("2d");
      const wheelVp = ctx.createCanvasViewport(wheelCanvas, wheelWrap, WW, WH);

      // Pre-render smooth color wheel bitmap to offscreen canvas for crisp instant redraws
      const offWheel = document.createElement("canvas");
      offWheel.width = WW;
      offWheel.height = WH;
      const og = offWheel.getContext("2d");
      (function bakeColorWheel() {
        const img = og.createImageData(WW, WH);
        const data = img.data;
        for (let py = 0; py < WH; py++) {
          for (let px = 0; px < WW; px++) {
            const dx = px - wheelCX;
            const dy = py - wheelCY;
            const r = Math.hypot(dx, dy);
            if (r > wheelR) continue;
            const sat = r / wheelR;
            // Map canvas quadrants smoothly:
            // Top-Right (-90..0 deg) => Warm Amber/Gold (hue 25..58)
            // Bottom-Right (0..90 deg) => Crimson/Rose (hue 330..360 / 0..20)
            // Bottom-Left (90..180 deg) => Deep Indigo/Violet (hue 235..290)
            // Top-Left (-180..-90 deg) => Cool Cyan/Teal (hue 170..215)
            let deg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180
            let hue;
            if (deg >= -90 && deg < 0) {
              // Top-right: WARM AMBER (38 -> 26)
              const t = (deg + 90) / 90;
              hue = 46 - t * 22;
            } else if (deg >= 0 && deg < 90) {
              // Bottom-right: CRIMSON ROSE (356 -> 322)
              const t = deg / 90;
              hue = 358 - t * 38;
            } else if (deg >= 90) {
              // Bottom-left: DEEP INDIGO (275 -> 225)
              const t = (deg - 90) / 90;
              hue = 280 - t * 50;
            } else {
              // Top-left (-180..-90): COOL CYAN (205 -> 168)
              const t = (deg + 180) / 90;
              hue = 210 - t * 42;
            }

            // HSL to RGB (L = 0.56 - sat*0.04, S = sat * 0.92)
            const h = ((hue % 360) + 360) % 360;
            const s = sat * 0.92;
            const l = 0.54 - sat * 0.04;
            const c = (1 - Math.abs(2 * l - 1)) * s;
            const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
            const m = l - c / 2;
            let r1 = 0, g1 = 0, b1 = 0;
            if (h < 60) { r1 = c; g1 = x; }
            else if (h < 120) { r1 = x; g1 = c; }
            else if (h < 180) { g1 = c; b1 = x; }
            else if (h < 240) { g1 = x; b1 = c; }
            else if (h < 300) { r1 = x; b1 = c; }
            else { r1 = c; b1 = x; }

            const idx = (py * WW + px) * 4;
            data[idx] = Math.round((r1 + m) * 255);
            data[idx + 1] = Math.round((g1 + m) * 255);
            data[idx + 2] = Math.round((b1 + m) * 255);
            data[idx + 3] = 235;
          }
        }
        og.putImageData(img, 0, 0);
      })();

      function drawWheel() {
        wheelVp.begin(wg);

        wg.fillStyle = "#090e1a";
        wg.fillRect(0, 0, WW, WH);

        // Draw baked wheel
        wg.drawImage(offWheel, 0, 0);

        // Highlight top-right WARM AMBER arc
        wg.save();
        wg.beginPath();
        wg.arc(wheelCX, wheelCY, wheelR + 4, -Math.PI / 2, 0);
        wg.strokeStyle = "#fbbf24";
        wg.lineWidth = 4;
        wg.stroke();
        wg.restore();

        // Outer ring
        wg.beginPath();
        wg.arc(wheelCX, wheelCY, wheelR, 0, Math.PI * 2);
        wg.strokeStyle = "#334155";
        wg.lineWidth = 2;
        wg.stroke();

        // Quadrant crosshairs
        wg.save();
        wg.strokeStyle = "rgba(255, 255, 255, 0.45)";
        wg.lineWidth = 1.5;
        wg.setLineDash([5, 4]);
        wg.beginPath();
        wg.moveTo(wheelCX - wheelR, wheelCY);
        wg.lineTo(wheelCX + wheelR, wheelCY);
        wg.moveTo(wheelCX, wheelCY - wheelR);
        wg.lineTo(wheelCX, wheelCY + wheelR);
        wg.stroke();
        wg.restore();

        // Quadrant labels in 4 corners (super readable, zero overlap with wheel!)
        wg.font = "800 11.5px Consolas, monospace";
        wg.textBaseline = "middle";

        wg.fillStyle = "#67e8f9";
        wg.textAlign = "left";
        wg.fillText("COOL CYAN", 12, 22);

        // Bright pill for target WARM AMBER quadrant
        roundRect(wg, WW - 122, 10, 112, 24, 6);
        wg.fillStyle = "#451a03";
        wg.fill();
        wg.strokeStyle = "#f59e0b";
        wg.lineWidth = 1.5;
        wg.stroke();
        wg.fillStyle = "#fde68a";
        wg.textAlign = "center";
        wg.fillText("WARM AMBER", WW - 66, 22);

        wg.fillStyle = "#a5b4fc";
        wg.textAlign = "left";
        wg.fillText("DEEP INDIGO", 12, WH - 18);

        wg.fillStyle = "#fda4af";
        wg.textAlign = "right";
        wg.fillText("CRIMSON ROSE", WW - 12, WH - 18);

        // Draggable puck
        const px = wheelCX + wheelNx * wheelR;
        const py = wheelCY + wheelNy * wheelR;
        wg.beginPath();
        wg.arc(px, py, 12, 0, Math.PI * 2);
        wg.fillStyle = "#ffffff";
        wg.shadowColor = "rgba(0,0,0,0.7)";
        wg.shadowBlur = 8;
        wg.fill();
        wg.shadowBlur = 0;
        wg.lineWidth = 3;
        wg.strokeStyle = "#0f172a";
        wg.stroke();

        wheelVp.end(wg);
      }

      function updateReadouts() {
        const tempEl = app.querySelector("#t3ValTemp");
        const tintEl = app.querySelector("#t3ValTint");
        const secEl = app.querySelector("#t3ValSec");
        const pill = app.querySelector("#t3GradePill");
        if (tempEl) tempEl.textContent = `${wheelNx >= 0 ? "+" : ""}${Math.round(wheelNx * 100)}`;
        if (tintEl) tintEl.textContent = `${wheelNy <= 0 ? "+" : ""}${Math.round(-wheelNy * 100)}`;
        if (secEl) secEl.textContent = `${playheadSec.toFixed(1)}s`;
        if (pill) {
          pill.textContent = gradeLabel;
          pill.classList.toggle("warm", gradeLabel === "WARM AMBER");
        }
      }

      function setPlayheadFromVirtualX(vx) {
        playheadSec = Math.round(xToSec(vx) * 10) / 10;
        if (isMarkerLocked()) {
          ctx.completeSubgoal("scrub", `Метка ${targetSecStr} поймана — MARKER LOCKED!`);
        }
        updateReadouts();
        drawNle();
      }

      function setWheelFromVirtual(vx, vy, finalize) {
        let dx = vx - wheelCX;
        let dy = vy - wheelCY;
        const dist = Math.hypot(dx, dy);
        if (dist > wheelR) {
          dx = (dx / dist) * wheelR;
          dy = (dy / dist) * wheelR;
        }
        wheelNx = dx / wheelR;
        wheelNy = dy / wheelR;

        if (dist < 14) {
          gradeLabel = "NEUTRAL";
        } else if (dx > 0 && dy < 0) {
          gradeLabel = "WARM AMBER";
        } else if (dx < 0 && dy < 0) {
          gradeLabel = "COOL CYAN";
        } else if (dx < 0 && dy > 0) {
          gradeLabel = "DEEP INDIGO";
        } else {
          gradeLabel = "CRIMSON ROSE";
        }

        if (gradeLabel === "WARM AMBER") {
          ctx.completeSubgoal("grade", "Цветокоррекция WARM AMBER применена!");
        } else if (finalize && dist >= 18) {
          ctx.recordMistake(`Выбран сектор ${gradeLabel}! Кликни правый верхний сектор WARM AMBER.`);
        }

        updateReadouts();
        drawWheel();
        drawNle();
      }

      // NLE Canvas mouse events
      nleCanvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || exporting) return;
        const p = nleVp.clientToVirtual(e.clientX, e.clientY);

        // 1. Canvas Split button
        if (
          p.x >= btnSplit.x &&
          p.x <= btnSplit.x + btnSplit.w &&
          p.y >= btnSplit.y &&
          p.y <= btnSplit.y + btnSplit.h
        ) {
          if (!isMarkerLocked()) {
            ctx.recordMistake(`Сначала наведи таймлайн на метку ${targetSecStr} (MARKER LOCKED)!`);
            return;
          }
          clipSplitAt = playheadSec;
          ctx.completeSubgoal("split", `Клип разрезан на ${playheadSec.toFixed(1)}s!`);
          drawNle();
          return;
        }

        // 2. Timeline scrubbing area (generous full timeline panel)
        if (p.y >= tlTopY && p.y <= VH - 10 && p.x >= tlX - 24 && p.x <= tlX + tlW + 24) {
          scrubbing = true;
          setPlayheadFromVirtualX(p.x);
        }
      });

      // Color Wheel Canvas mouse events (accept clicks anywhere on the wheel canvas including corner quadrant labels)
      wheelCanvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || exporting) return;
        const p = wheelVp.clientToVirtual(e.clientX, e.clientY);
        if (p.x >= 0 && p.x <= WW && p.y >= 0 && p.y <= WH) {
          draggingWheel = true;
          setWheelFromVirtual(p.x, p.y, false);
        }
      });

      function onDocMove(e) {
        if (scrubbing) {
          const p = nleVp.clientToVirtual(e.clientX, e.clientY);
          setPlayheadFromVirtualX(p.x);
          return;
        }
        if (draggingWheel) {
          const p = wheelVp.clientToVirtual(e.clientX, e.clientY);
          setWheelFromVirtual(p.x, p.y, false);
          return;
        }
        // Hover cursor on NLE canvas
        const p = nleVp.clientToVirtual(e.clientX, e.clientY);
        const overSplit =
          p.x >= btnSplit.x &&
          p.x <= btnSplit.x + btnSplit.w &&
          p.y >= btnSplit.y &&
          p.y <= btnSplit.y + btnSplit.h;
        const overTl = p.y >= tlTopY && p.y <= VH - 10 && p.x >= tlX - 20 && p.x <= tlX + tlW + 20;
        nleCanvas.style.cursor = overSplit ? "pointer" : overTl ? "ew-resize" : "default";
        if (overSplit !== hoverSplit) {
          hoverSplit = overSplit;
          drawNle();
        }
      }

      function onDocUp(e) {
        if (scrubbing) {
          scrubbing = false;
          if (!isMarkerLocked() && !ctx.isSubgoalDone("scrub")) {
            ctx.toast(
              `Сейчас ${playheadSec.toFixed(1)}s — дотяни до бирюзовой метки ${targetSecStr}!`,
              "err"
            );
          }
        }
        if (draggingWheel) {
          draggingWheel = false;
          const p = wheelVp.clientToVirtual(e.clientX, e.clientY);
          setWheelFromVirtual(p.x, p.y, true);
        }
      }

      // Export 60 FPS button (runs 2.5s progress bar on preview canvas and auto-completes track)
      const exportBtn = app.querySelector("#t3ExportBtn");
      const exportHint = app.querySelector("#t3ExportHint");
      exportBtn.addEventListener("click", () => {
        if (exporting) return;
        const missing = [];
        if (!ctx.isSubgoalDone("scrub")) missing.push(`метку ${targetSecStr}`);
        if (!ctx.isSubgoalDone("split")) missing.push("кнопку Split");
        if (!ctx.isSubgoalDone("grade")) missing.push("сектор WARM AMBER");
        if (missing.length) {
          ctx.recordMistake(`Перед экспортом заверши: ${missing.join(", ")}!`);
          return;
        }

        exporting = true;
        exportBtn.disabled = true;
        exportHint.textContent = "Идёт рендер 60 FPS (2.5с)...";
        const startT = performance.now();
        const DURATION = 2500;

        function tickExport(now) {
          const elapsed = now - startT;
          exportPct = Math.min(100, (elapsed / DURATION) * 100);
          exportBtn.textContent = `Exporting ${Math.round(exportPct)}%...`;
          drawNle();
          if (elapsed < DURATION) {
            exportRaf = requestAnimationFrame(tickExport);
          } else {
            exportPct = 100;
            exportBtn.textContent = "Export Complete ✓";
            exportHint.textContent = "Готово! 60 FPS мастер-файл собран.";
            drawNle();
            ctx.completeSubgoal("export", "Рендер 60 FPS завершён (100%)!");
          }
        }

        exportRaf = requestAnimationFrame(tickExport);
      });

      function onResize() {
        nleVp.resize();
        wheelVp.resize();
        drawNle();
        drawWheel();
      }

      window.addEventListener("resize", onResize);
      document.addEventListener("mousemove", onDocMove);
      document.addEventListener("mouseup", onDocUp);

      ctx.onCleanup(() => {
        if (exportRaf) cancelAnimationFrame(exportRaf);
        window.removeEventListener("resize", onResize);
        document.removeEventListener("mousemove", onDocMove);
        document.removeEventListener("mouseup", onDocUp);
      });

      updateReadouts();
      requestAnimationFrame(onResize);
    },
  });
})();
