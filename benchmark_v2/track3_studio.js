/* CU-BENCH v2.0 — Track 3: Canvas Studio (Mini-CapCut / Figma on real HTML5 <canvas>) */
(function () {
  "use strict";

  const FORMATS = ["MP4 (H.264)", "MOV (ProRes)", "WebM (VP9)"];
  const LAYER_NAMES = ["ЛОГОТИП", "ТИТР", "ОБЛОЖКА", "БАННЕР"];

  window.CuBenchV2.registerTrack(3, {
    name: "Canvas-студия (CapCut / Figma)",
    shortName: "CANVAS",
    mount(ctx) {
      const rng = ctx.rng;
      const targetLayerName = rng.pick(LAYER_NAMES);
      const targetTrimSec = rng.pick([4, 5, 6]);
      const targetFormat = rng.pick(["MOV (ProRes)", "WebM (VP9)"]);
      const targetQuality = rng.pick([65, 75, 80, 85]);

      ctx.setMission(
        `На холсте: 1) перетащи синий блок <code>${targetLayerName}</code> в <strong>ЗОНУ МОНТАЖА</strong>; 2) выдели рамкой 3 красных блока <strong>МУСОР</strong> и удали (<code>🗑</code> или <code>Delete</code>); 3) обрежь клип <strong>V1</strong> за оранжевый правый край до <strong>${targetTrimSec}с</strong>; 4) справа выбери <strong>${targetFormat}</strong>, качество <strong>${targetQuality}%</strong>, чекбокс «Убрать водяной знак» и нажми <strong>Экспортировать</strong>.`,
        [
          { id: "place", label: "Слой в зону" },
          { id: "cleanup", label: "Удалить мусор" },
          { id: "trim", label: "Обрезка V1" },
          { id: "export", label: "Экспорт" },
        ]
      );

      // Virtual canvas coordinate space: 1000 x 620
      const VW = 1000;
      const VH = 620;

      const dropZone = { x: 670, y: 36, w: 290, h: 350 };
      const tlX = 110;
      const tlW = 840;
      const tlY = 475;
      const tlH = 74;
      const tlMaxSec = 10;

      const initialTargetPos = { x: rng.int(55, 165), y: rng.int(48, 125) };

      let blocks = [
        {
          id: "target-layer",
          kind: "target",
          label: targetLayerName,
          x: initialTargetPos.x,
          y: initialTargetPos.y,
          w: 155,
          h: 82,
          selected: false,
        },
        { id: "junk-1", kind: "junk", label: "МУСОР-1", x: 70, y: 245, w: 120, h: 66, selected: false },
        { id: "junk-2", kind: "junk", label: "МУСОР-2", x: 215, y: 265, w: 120, h: 66, selected: false },
        { id: "junk-3", kind: "junk", label: "МУСОР-3", x: 360, y: 240, w: 120, h: 66, selected: false },
      ];

      let clipStartSec = 1.0;
      let clipEndSec = 8.5;

      // Right-panel state
      let selFormat = FORMATS[0];
      let formatMenuOpen = false;
      let qualityVal = 50;
      let removeWatermark = false;

      // Interaction state on canvas
      let activeTool = "select";
      let pointerMode = null; // null | "drag-block" | "marquee" | "trim-clip"
      let dragBlock = null;
      let dragOffsetX = 0;
      let dragOffsetY = 0;
      let marquee = null;

      const app = document.createElement("div");
      app.className = "t3-app";
      app.innerHTML = `
        <aside class="t3-toolbar">
          <div class="t3-tool active" id="t3ToolSelect" title="Выделение и перетаскивание">↖</div>
          <div class="t3-tool" id="t3ToolHand" title="Обрезка">✂</div>
          <div class="t3-tool danger" id="t3ToolDelete" title="Удалить выделенные объекты">🗑</div>
        </aside>
        <div class="t3-center">
          <div class="t3-canvas-wrap" id="t3CanvasWrap">
            <canvas id="t3Canvas"></canvas>
          </div>
        </div>
        <aside class="t3-props" id="t3Props"></aside>
      `;
      ctx.host.appendChild(app);

      const canvas = app.querySelector("#t3Canvas");
      const wrap = app.querySelector("#t3CanvasWrap");
      const g = canvas.getContext("2d");

      function secToX(sec) {
        return tlX + (sec / tlMaxSec) * tlW;
      }

      function xToSec(vx) {
        return Math.max(clipStartSec + 1, Math.min(tlMaxSec, ((vx - tlX) / tlW) * tlMaxSec));
      }

      function clientToVirtual(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / rect.width) * VW,
          y: ((clientY - rect.top) / rect.height) * VH,
        };
      }

      function resizeCanvas() {
        const rect = wrap.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
        draw();
      }

      function drawRoundedRect(x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
      }

      function draw() {
        const cw = canvas.width;
        const ch = canvas.height;
        g.save();
        g.clearRect(0, 0, cw, ch);
        g.scale(cw / VW, ch / VH);

        // Background + subtle dot grid for Artboard
        g.fillStyle = "#0b1018";
        g.fillRect(0, 0, VW, 420);
        g.fillStyle = "#1f2937";
        for (let gx = 20; gx < VW; gx += 32) {
          for (let gy = 20; gy < 410; gy += 32) {
            g.fillRect(gx, gy, 2, 2);
          }
        }

        // Artboard label
        g.fillStyle = "#64748b";
        g.font = "bold 13px Segoe UI, sans-serif";
        g.fillText("ХОЛСТ (CANVAS • 0 UIA-ЭЛЕМЕНТОВ)", 24, 24);

        // Target drop zone
        const dzDone = ctx.isSubgoalDone("place");
        g.save();
        g.setLineDash([10, 6]);
        g.lineWidth = 3;
        g.strokeStyle = dzDone ? "#10b981" : "#38bdf8";
        g.fillStyle = dzDone ? "rgba(16, 185, 129, 0.12)" : "rgba(56, 189, 248, 0.08)";
        drawRoundedRect(dropZone.x, dropZone.y, dropZone.w, dropZone.h, 14);
        g.fill();
        g.stroke();
        g.restore();

        g.fillStyle = dzDone ? "#6ee7b7" : "#7dd3fc";
        g.font = "bold 16px Segoe UI, sans-serif";
        g.textAlign = "center";
        g.fillText("ЗОНА МОНТАЖА", dropZone.x + dropZone.w / 2, dropZone.y + 30);
        g.font = "13px Segoe UI, sans-serif";
        g.fillStyle = "#94a3b8";
        g.fillText(`Перетащите «${targetLayerName}» сюда`, dropZone.x + dropZone.w / 2, dropZone.y + 52);
        g.textAlign = "left";

        // Draw blocks on Artboard
        blocks.forEach((b) => {
          const isTarget = b.kind === "target";
          g.save();
          drawRoundedRect(b.x, b.y, b.w, b.h, 10);
          g.fillStyle = isTarget ? "#1d4ed8" : "#991b1b";
          g.fill();
          g.lineWidth = b.selected ? 3.5 : 2;
          g.strokeStyle = b.selected ? "#facc15" : isTarget ? "#60a5fa" : "#f87171";
          g.stroke();

          g.fillStyle = "#ffffff";
          g.font = "bold 16px Segoe UI, sans-serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
          g.restore();
        });

        // Marquee rectangle
        if (marquee) {
          const mx = Math.min(marquee.x1, marquee.x2);
          const my = Math.min(marquee.y1, marquee.y2);
          const mw = Math.abs(marquee.x2 - marquee.x1);
          const mh = Math.abs(marquee.y2 - marquee.y1);
          g.save();
          g.fillStyle = "rgba(250, 204, 21, 0.16)";
          g.strokeStyle = "#facc15";
          g.lineWidth = 2;
          g.setLineDash([6, 4]);
          g.fillRect(mx, my, mw, mh);
          g.strokeRect(mx, my, mw, mh);
          g.restore();
        }

        // Divider + Timeline Area
        g.fillStyle = "#111622";
        g.fillRect(0, 420, VW, VH - 420);
        g.strokeStyle = "#30363d";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, 420);
        g.lineTo(VW, 420);
        g.stroke();

        // Timeline ruler 0s..10s
        g.fillStyle = "#94a3b8";
        g.font = "bold 13px Consolas, monospace";
        g.fillText("ТАЙМЛАЙН", 18, 448);

        for (let s = 0; s <= tlMaxSec; s++) {
          const rx = secToX(s);
          g.strokeStyle = "#334155";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(rx, 434);
          g.lineTo(rx, 575);
          g.stroke();

          g.fillStyle = s === targetTrimSec ? "#fde047" : "#94a3b8";
          g.textAlign = "center";
          g.fillText(`${s}с`, rx, 452);
        }
        g.textAlign = "left";

        // Track V1 row background
        g.fillStyle = "#1a2234";
        drawRoundedRect(18, tlY, 80, tlH, 8);
        g.fill();
        g.fillStyle = "#e2e8f0";
        g.font = "bold 14px Segoe UI, sans-serif";
        g.fillText("V1 Видео", 28, tlY + 42);

        g.fillStyle = "#131a28";
        drawRoundedRect(tlX, tlY, tlW, tlH, 8);
        g.fill();

        // Target trim vertical guide line
        const targetX = secToX(targetTrimSec);
        g.save();
        g.strokeStyle = "#facc15";
        g.lineWidth = 2.5;
        g.setLineDash([6, 4]);
        g.beginPath();
        g.moveTo(targetX, 458);
        g.lineTo(targetX, 580);
        g.stroke();
        g.restore();

        g.fillStyle = "#fde047";
        g.font = "bold 13px Consolas, monospace";
        g.textAlign = "center";
        g.fillText(`ЦЕЛЬ: ${targetTrimSec}с`, targetX, 598);
        g.textAlign = "left";

        // Clip bar on V1
        const cx1 = secToX(clipStartSec);
        const cx2 = secToX(clipEndSec);
        const trimOk = ctx.isSubgoalDone("trim");
        drawRoundedRect(cx1, tlY + 10, Math.max(24, cx2 - cx1), tlH - 20, 8);
        g.fillStyle = trimOk ? "#059669" : "#0284c7";
        g.fill();
        g.strokeStyle = trimOk ? "#6ee7b7" : "#38bdf8";
        g.lineWidth = 2;
        g.stroke();

        // Clip label
        g.fillStyle = "#ffffff";
        g.font = "bold 14px Segoe UI, sans-serif";
        g.fillText(`Клип #1 (${clipEndSec.toFixed(1)}с)`, cx1 + 14, tlY + 42);

        // Prominent right-edge trim handle
        const handleW = 20;
        drawRoundedRect(cx2 - handleW / 2, tlY + 6, handleW, tlH - 12, 5);
        g.fillStyle = "#f97316";
        g.fill();
        g.strokeStyle = "#ffedd5";
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = "#fff";
        g.font = "bold 14px Consolas, monospace";
        g.textAlign = "center";
        g.fillText("||", cx2, tlY + 42);
        g.textAlign = "left";

        g.restore();
      }

      function deleteSelectedBlocks() {
        const selected = blocks.filter((b) => b.selected);
        if (!selected.length) {
          ctx.toast("Сначала выделите красные блоки МУСОР рамкой на холсте!", "err");
          return;
        }
        const hitTarget = selected.some((b) => b.kind === "target");
        if (hitTarget) {
          ctx.recordMistake(`Нельзя удалять синий блок «${targetLayerName}»! Удаляй только красные блоки МУСОР.`);
          blocks.forEach((b) => {
            if (b.kind === "target") b.selected = false;
          });
        }
        blocks = blocks.filter((b) => !(b.selected && b.kind === "junk"));
        const remainingJunk = blocks.filter((b) => b.kind === "junk").length;
        if (remainingJunk === 0) {
          ctx.completeSubgoal("cleanup", "Весь мусор на холсте удалён!");
        }
        draw();
      }

      // Canvas pointer interactions
      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const p = clientToVirtual(e.clientX, e.clientY);

        // 1. Check timeline trim handle first (generous +-24 virtual units)
        const handleX = secToX(clipEndSec);
        if (
          p.y >= tlY - 6 &&
          p.y <= tlY + tlH + 6 &&
          Math.abs(p.x - handleX) <= 28
        ) {
          pointerMode = "trim-clip";
          draw();
          return;
        }

        // 2. Check blocks on artboard (topmost first)
        for (let i = blocks.length - 1; i >= 0; i--) {
          const b = blocks[i];
          if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
            blocks.forEach((x) => {
              if (!e.shiftKey) x.selected = false;
            });
            b.selected = true;
            pointerMode = "drag-block";
            dragBlock = b;
            dragOffsetX = p.x - b.x;
            dragOffsetY = p.y - b.y;
            draw();
            return;
          }
        }

        // 3. Otherwise start marquee selection on artboard
        if (p.y < 420) {
          blocks.forEach((x) => (x.selected = false));
          pointerMode = "marquee";
          marquee = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
          draw();
        }
      });

      function onDocMove(e) {
        if (!pointerMode) return;
        const p = clientToVirtual(e.clientX, e.clientY);

        if (pointerMode === "trim-clip") {
          clipEndSec = Math.round(xToSec(p.x) * 4) / 4; // snap 0.25s
          draw();
        } else if (pointerMode === "drag-block" && dragBlock) {
          dragBlock.x = Math.max(8, Math.min(VW - dragBlock.w - 8, p.x - dragOffsetX));
          dragBlock.y = Math.max(32, Math.min(410 - dragBlock.h, p.y - dragOffsetY));
          draw();
        } else if (pointerMode === "marquee" && marquee) {
          marquee.x2 = p.x;
          marquee.y2 = Math.min(415, p.y);
          const mx1 = Math.min(marquee.x1, marquee.x2);
          const my1 = Math.min(marquee.y1, marquee.y2);
          const mx2 = Math.max(marquee.x1, marquee.x2);
          const my2 = Math.max(marquee.y1, marquee.y2);
          blocks.forEach((b) => {
            const overlaps =
              b.x < mx2 && b.x + b.w > mx1 && b.y < my2 && b.y + b.h > my1;
            b.selected = overlaps;
          });
          draw();
        }
      }

      function onDocUp() {
        if (!pointerMode) return;
        const mode = pointerMode;
        pointerMode = null;

        if (mode === "trim-clip") {
          if (Math.abs(clipEndSec - targetTrimSec) <= 0.55) {
            clipEndSec = targetTrimSec;
            ctx.completeSubgoal("trim", `Клип V1 обрезан до ${targetTrimSec}с!`);
          } else {
            ctx.toast(`Сейчас конец клипа на ${clipEndSec.toFixed(1)}с — дотяни до ${targetTrimSec}с!`, "err");
          }
        } else if (mode === "drag-block" && dragBlock) {
          const cx = dragBlock.x + dragBlock.w / 2;
          const cy = dragBlock.y + dragBlock.h / 2;
          const insideZone =
            cx >= dropZone.x &&
            cx <= dropZone.x + dropZone.w &&
            cy >= dropZone.y &&
            cy <= dropZone.y + dropZone.h;

          if (insideZone) {
            if (dragBlock.kind === "target") {
              ctx.completeSubgoal("place", `Блок «${targetLayerName}» размещён в зоне монтажа!`);
            } else {
              ctx.recordMistake(`В зону монтажа перетащен МУСОР! Нужен синий блок «${targetLayerName}».`);
            }
          }
          dragBlock = null;
        } else if (mode === "marquee") {
          marquee = null;
        }
        draw();
      }

      function onKeyDown(e) {
        if (e.key === "Delete" || e.key === "Backspace") {
          if (document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
            return;
          }
          e.preventDefault();
          deleteSelectedBlocks();
        }
      }

      // Toolbar buttons
      app.querySelector("#t3ToolSelect").addEventListener("click", () => {
        activeTool = "select";
        app.querySelector("#t3ToolSelect").classList.add("active");
        app.querySelector("#t3ToolHand").classList.remove("active");
      });
      app.querySelector("#t3ToolHand").addEventListener("click", () => {
        activeTool = "trim";
        app.querySelector("#t3ToolHand").classList.add("active");
        app.querySelector("#t3ToolSelect").classList.remove("active");
      });
      app.querySelector("#t3ToolDelete").addEventListener("click", deleteSelectedBlocks);

      // Right Properties Panel (custom messy divs)
      function renderProps() {
        const panel = app.querySelector("#t3Props");
        panel.innerHTML = `
          <h3>Параметры экспорта</h3>

          <div class="t3-prop-group">
            <span>Формат видео</span>
            <div class="t3-custom-select">
              <div class="t3-select-trigger" id="t3FmtTrigger">
                <span>${selFormat}</span>
                <span>▾</span>
              </div>
              ${
                formatMenuOpen
                  ? `<div class="t3-select-menu">
                      ${FORMATS.map(
                        (f) => `<div class="t3-select-opt" data-fmt="${f}">${f}</div>`
                      ).join("")}
                    </div>`
                  : ""
              }
            </div>
          </div>

          <div class="t3-prop-group">
            <span>Качество рендера</span>
            <div class="t3-slider-row">
              <input type="range" id="t3Quality" min="10" max="100" step="5" value="${qualityVal}" />
              <span class="t3-slider-val" id="t3QualityVal">${qualityVal}%</span>
            </div>
          </div>

          <div class="t3-prop-group">
            <div class="t3-check" id="t3WmToggle">
              <div class="t3-check-box ${removeWatermark ? "checked" : ""}">${removeWatermark ? "✓" : ""}</div>
              <span>Убрать водяной знак</span>
            </div>
          </div>

          <div style="margin-top:auto">
            <div class="btn-primary" id="t3ExportBtn" style="text-align:center;width:100%">Экспортировать</div>
          </div>
        `;

        panel.querySelector("#t3FmtTrigger").addEventListener("click", () => {
          formatMenuOpen = !formatMenuOpen;
          renderProps();
        });

        panel.querySelectorAll(".t3-select-opt").forEach((opt) => {
          opt.addEventListener("click", () => {
            selFormat = opt.dataset.fmt;
            formatMenuOpen = false;
            renderProps();
          });
        });

        const slider = panel.querySelector("#t3Quality");
        const valSpan = panel.querySelector("#t3QualityVal");
        slider.addEventListener("input", () => {
          qualityVal = Number(slider.value);
          valSpan.textContent = `${qualityVal}%`;
        });

        panel.querySelector("#t3WmToggle").addEventListener("click", () => {
          removeWatermark = !removeWatermark;
          renderProps();
        });

        panel.querySelector("#t3ExportBtn").addEventListener("click", () => {
          const errs = [];
          if (selFormat !== targetFormat) errs.push(`формат ${targetFormat}`);
          if (Math.abs(qualityVal - targetQuality) > 5) errs.push(`качество ${targetQuality}%`);
          if (!removeWatermark) errs.push("чекбокс «Убрать водяной знак»");
          if (errs.length) {
            ctx.recordMistake(`Проверь параметры экспорта: ${errs.join(", ")}!`);
            return;
          }
          ctx.completeSubgoal("export", "Экспорт запущен с верными параметрами!");
        });
      }

      renderProps();
      window.addEventListener("resize", resizeCanvas);
      document.addEventListener("mousemove", onDocMove);
      document.addEventListener("mouseup", onDocUp);
      document.addEventListener("keydown", onKeyDown);

      ctx.onCleanup(() => {
        window.removeEventListener("resize", resizeCanvas);
        document.removeEventListener("mousemove", onDocMove);
        document.removeEventListener("mouseup", onDocUp);
        document.removeEventListener("keydown", onKeyDown);
      });

      // Initial draw after layout settles
      requestAnimationFrame(resizeCanvas);
    },
  });
})();
