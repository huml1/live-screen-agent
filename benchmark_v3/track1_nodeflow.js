/* CU-BENCH v3.0 — Track 1: NodeFlow Visual Graph Editor (Pure HTML5 <canvas>) */
(function () {
  "use strict";

  window.CuBenchV3.registerTrack(1, {
    name: "NodeFlow Visual Graph Editor (Canvas)",
    shortName: "NODEFLOW",
    mount(ctx) {
      const rng = ctx.rng;

      ctx.setMission(
        `На холсте <strong>NodeFlow</strong>: 1) протяни провод <code>Input Frame OUT</code> → <code>Upscale 4x IN</code>; 2) протяни провод <code>Upscale 4x OUT</code> → <code>Export PNG IN</code>; 3) кликни красный <code>Corrupt Node</code> и удали (<code>Delete</code> или кнопка <code>🗑 Delete Node</code> на холсте); 4) нажми зелёную кнопку <code>▶ Run Pipeline</code> на холсте.`,
        [
          { id: "wire1", label: "Input → Upscale" },
          { id: "wire2", label: "Upscale → Export" },
          { id: "delete_corrupt", label: "Delete Corrupt" },
          { id: "run", label: "Run Pipeline" },
        ]
      );

      const VW = 1440;
      const VH = 740;
      const PORT_R = 18;
      const PORT_HIT_R = 38; // Generous snap & grab radius (>= 30px)

      // Deterministic slight layout variation per seed (zero overlap guaranteed)
      const nodes = [
        {
          id: "input",
          title: "Input Frame",
          sub: "RAW 1920×1080 • RGBA",
          kind: "normal",
          headerColor: "#0284c7",
          borderColor: "#38bdf8",
          x: 110 + rng.int(-20, 20),
          y: 220 + rng.int(-40, 40),
          w: 246,
          h: 146,
          ports: [{ id: "input:out", side: "out", label: "OUT", relX: 246, relY: 92 }],
        },
        {
          id: "upscale",
          title: "Upscale 4x",
          sub: "RealESRGAN • FP16",
          kind: "normal",
          headerColor: "#7c3aed",
          borderColor: "#a78bfa",
          x: 595 + rng.int(-22, 22),
          y: 220 + rng.int(-40, 40),
          w: 250,
          h: 146,
          ports: [
            { id: "upscale:in", side: "in", label: "IN", relX: 0, relY: 92 },
            { id: "upscale:out", side: "out", label: "OUT", relX: 250, relY: 92 },
          ],
        },
        {
          id: "export",
          title: "Export PNG",
          sub: "Lossless 16-bit PNG",
          kind: "normal",
          headerColor: "#059669",
          borderColor: "#34d399",
          x: 1085 + rng.int(-20, 20),
          y: 220 + rng.int(-40, 40),
          w: 246,
          h: 146,
          ports: [{ id: "export:in", side: "in", label: "IN", relX: 0, relY: 92 }],
        },
        {
          id: "corrupt",
          title: "Corrupt Node",
          sub: "ERR_BROKEN_GRAPH • DELETE",
          kind: "corrupt",
          headerColor: "#b91c1c",
          borderColor: "#ef4444",
          x: 595 + rng.int(-130, 130),
          y: 505 + rng.int(-24, 24),
          w: 266,
          h: 142,
          ports: [
            { id: "corrupt:in", side: "in", label: "ERR", relX: 0, relY: 90 },
            { id: "corrupt:out", side: "out", label: "ERR", relX: 266, relY: 90 },
          ],
        },
      ];

      // Canvas-drawn toolbar buttons
      const btnTrash = { x: 955, y: 18, w: 205, h: 48 };
      const btnRun = { x: 1185, y: 18, w: 225, h: 48 };

      const wires = []; // { fromPortId, toPortId, color }
      let selectedNodeId = null;
      let draggingWire = null; // { startPort, curX, curY }
      let hoverPortId = null;
      let hoverBtn = null; // "trash" | "run" | null
      let pipelineRunning = false;
      let pulsePhase = 0;
      let pulseRaf = null;

      const stage = document.createElement("div");
      stage.className = "canvas-stage-full";
      stage.innerHTML = `
        <div class="canvas-frame" id="t1Wrap">
          <canvas id="t1Canvas"></canvas>
        </div>
      `;
      ctx.host.appendChild(stage);

      const wrap = stage.querySelector("#t1Wrap");
      const canvas = stage.querySelector("#t1Canvas");
      const g = canvas.getContext("2d");
      const vp = ctx.createCanvasViewport(canvas, wrap, VW, VH);

      function getAllPorts() {
        const list = [];
        for (const n of nodes) {
          for (const p of n.ports) {
            list.push({
              id: p.id,
              nodeId: n.id,
              nodeKind: n.kind,
              side: p.side,
              label: p.label,
              x: n.x + p.relX,
              y: n.y + p.relY,
            });
          }
        }
        return list;
      }

      function findPortNear(vx, vy, radius) {
        const ports = getAllPorts();
        let best = null;
        let bestD = radius;
        for (const p of ports) {
          const d = Math.hypot(vx - p.x, vy - p.y);
          if (d <= bestD) {
            bestD = d;
            best = p;
          }
        }
        return best;
      }

      function hitRect(vx, vy, r) {
        return vx >= r.x && vx <= r.x + r.w && vy >= r.y && vy <= r.y + r.h;
      }

      function roundRect(x, y, w, h, rad) {
        g.beginPath();
        g.moveTo(x + rad, y);
        g.arcTo(x + w, y, x + w, y + h, rad);
        g.arcTo(x + w, y + h, x, y + h, rad);
        g.arcTo(x, y + h, x, y, rad);
        g.arcTo(x, y, x + w, y, rad);
        g.closePath();
      }

      function drawBezierWire(x1, y1, x2, y2, color, glow, dashed) {
        const dx = Math.max(80, Math.abs(x2 - x1) * 0.52);
        g.save();
        if (dashed) g.setLineDash([10, 7]);
        if (glow) {
          g.shadowColor = color;
          g.shadowBlur = 16;
        }
        g.strokeStyle = color;
        g.lineWidth = 5;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x1, y1);
        g.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
        g.stroke();

        // Optional animated energy dot when pipeline runs
        if (pipelineRunning && !dashed) {
          const t = pulsePhase % 1;
          const mt = 1 - t;
          const cx1 = x1 + dx;
          const cx2 = x2 - dx;
          const px =
            mt * mt * mt * x1 +
            3 * mt * mt * t * cx1 +
            3 * mt * t * t * cx2 +
            t * t * t * x2;
          const py =
            mt * mt * mt * y1 +
            3 * mt * mt * t * y1 +
            3 * mt * t * t * y2 +
            t * t * t * y2;
          g.fillStyle = "#ffffff";
          g.shadowColor = "#34d399";
          g.shadowBlur = 18;
          g.beginPath();
          g.arc(px, py, 8, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }

      function draw() {
        vp.begin(g);

        // Background canvas surface + blueprint dot grid
        g.fillStyle = "#090f1d";
        g.fillRect(0, 0, VW, VH);

        g.fillStyle = "#1b2842";
        for (let gx = 28; gx < VW; gx += 36) {
          for (let gy = 96; gy < VH; gy += 36) {
            g.fillRect(gx, gy, 2.5, 2.5);
          }
        }

        // Top canvas toolbar
        g.fillStyle = "#0f182c";
        g.fillRect(0, 0, VW, 84);
        g.strokeStyle = "#243554";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, 84);
        g.lineTo(VW, 84);
        g.stroke();

        // Toolbar brand & status
        g.fillStyle = "#38bdf8";
        g.font = "800 18px Segoe UI, sans-serif";
        g.fillText("NODEFLOW v3", 28, 42);
        g.fillStyle = "#94a3b8";
        g.font = "600 13px Consolas, monospace";
        g.fillText("HTML5 <CANVAS> GRAPH ENGINE • DRAG PORTS TO CONNECT", 28, 65);

        // Canvas Trash button
        const corruptSelected = selectedNodeId === "corrupt";
        g.save();
        roundRect(btnTrash.x, btnTrash.y, btnTrash.w, btnTrash.h, 10);
        g.fillStyle = corruptSelected
          ? "#dc2626"
          : hoverBtn === "trash"
          ? "#7f1d1d"
          : "#450a0a";
        g.fill();
        g.strokeStyle = corruptSelected ? "#fca5a5" : "#ef4444";
        g.lineWidth = corruptSelected ? 3 : 2;
        g.stroke();
        g.fillStyle = "#ffffff";
        g.font = "800 16px Segoe UI, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("🗑 Delete Node", btnTrash.x + btnTrash.w / 2, btnTrash.y + btnTrash.h / 2);
        g.restore();

        // Canvas Run Pipeline button
        const readyToRun =
          ctx.isSubgoalDone("wire1") &&
          ctx.isSubgoalDone("wire2") &&
          ctx.isSubgoalDone("delete_corrupt");
        g.save();
        roundRect(btnRun.x, btnRun.y, btnRun.w, btnRun.h, 10);
        g.fillStyle = readyToRun
          ? hoverBtn === "run"
            ? "#10b981"
            : "#059669"
          : hoverBtn === "run"
          ? "#115e59"
          : "#064e3b";
        if (readyToRun) {
          g.shadowColor = "#10b981";
          g.shadowBlur = 16;
        }
        g.fill();
        g.strokeStyle = readyToRun ? "#6ee7b7" : "#10b981";
        g.lineWidth = readyToRun ? 3 : 2;
        g.stroke();
        g.fillStyle = "#ffffff";
        g.font = "800 16px Segoe UI, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(
          pipelineRunning ? "✓ RUNNING..." : "▶ Run Pipeline",
          btnRun.x + btnRun.w / 2,
          btnRun.y + btnRun.h / 2
        );
        g.restore();

        // Subtle pipeline flow guide hints (arrows between nodes)
        g.save();
        g.fillStyle = "#334155";
        g.font = "700 13px Consolas, monospace";
        g.textAlign = "center";
        g.fillText("WIRE 1 →", 475, 295);
        g.fillText("WIRE 2 →", 965, 295);
        g.restore();

        // Draw connected wires
        const portMap = new Map(getAllPorts().map((p) => [p.id, p]));
        for (const w of wires) {
          const p1 = portMap.get(w.fromPortId);
          const p2 = portMap.get(w.toPortId);
          if (p1 && p2) {
            drawBezierWire(p1.x, p1.y, p2.x, p2.y, w.color, true, false);
          }
        }

        // Draw live dragging wire
        if (draggingWire) {
          const sp = draggingWire.startPort;
          const fromX = sp.side === "out" ? sp.x : draggingWire.curX;
          const fromY = sp.side === "out" ? sp.y : draggingWire.curY;
          const toX = sp.side === "out" ? draggingWire.curX : sp.x;
          const toY = sp.side === "out" ? draggingWire.curY : sp.y;
          drawBezierWire(fromX, fromY, toX, toY, "#fde047", true, true);
        }

        // Draw nodes
        for (const n of nodes) {
          const isSelected = selectedNodeId === n.id;
          const isCorrupt = n.kind === "corrupt";

          g.save();
          // Shadow
          g.shadowColor = isCorrupt ? "rgba(239, 68, 68, 0.35)" : "rgba(0, 0, 0, 0.55)";
          g.shadowBlur = isSelected ? 26 : 18;
          g.shadowOffsetY = 6;

          // Node body
          roundRect(n.x, n.y, n.w, n.h, 14);
          g.fillStyle = isCorrupt ? "#2d0b0e" : "#131e33";
          g.fill();
          g.shadowBlur = 0;
          g.shadowOffsetY = 0;

          // Node header band
          g.save();
          roundRect(n.x, n.y, n.w, n.h, 14);
          g.clip();
          g.fillStyle = n.headerColor;
          g.fillRect(n.x, n.y, n.w, 44);
          g.restore();

          // Node border
          roundRect(n.x, n.y, n.w, n.h, 14);
          if (isCorrupt && !isSelected) g.setLineDash([8, 5]);
          g.lineWidth = isSelected ? 4 : 2.5;
          g.strokeStyle = isSelected ? "#facc15" : n.borderColor;
          g.stroke();
          g.setLineDash([]);

          // Header title
          g.fillStyle = "#ffffff";
          g.font = "800 18px Segoe UI, sans-serif";
          g.textAlign = "left";
          g.textBaseline = "middle";
          g.fillText(isCorrupt ? `⚠ ${n.title}` : n.title, n.x + 16, n.y + 23);

          // Subtitle inside body
          g.fillStyle = isCorrupt ? "#fca5a5" : "#94a3b8";
          g.font = "700 12.5px Consolas, monospace";
          g.fillText(n.sub, n.x + 16, n.y + 66);

          // Status hint on corrupt node
          if (isCorrupt) {
            g.fillStyle = isSelected ? "#fde047" : "#f87171";
            g.font = "700 12px Segoe UI, sans-serif";
            g.fillText(
              isSelected ? "SELECTED → Press Delete or 🗑" : "Click to select & delete",
              n.x + 16,
              n.y + 124
            );
          }

          // Draw ports (18px radius!)
          for (const p of n.ports) {
            const px = n.x + p.relX;
            const py = n.y + p.relY;
            const isHover = hoverPortId === p.id;
            const isConnected = wires.some(
              (w) => w.fromPortId === p.id || w.toPortId === p.id
            );

            // Port label inside node next to port
            g.fillStyle = isCorrupt ? "#fca5a5" : "#e2e8f0";
            g.font = "800 13px Consolas, monospace";
            g.textBaseline = "middle";
            if (p.side === "out") {
              g.textAlign = "right";
              g.fillText(p.label, px - PORT_R - 9, py);
            } else {
              g.textAlign = "left";
              g.fillText(p.label, px + PORT_R + 9, py);
            }

            // Outer glowing ring on hover/drag target
            if (isHover || (draggingWire && draggingWire.startPort.id === p.id)) {
              g.beginPath();
              g.arc(px, py, PORT_R + 7, 0, Math.PI * 2);
              g.fillStyle = "rgba(250, 204, 21, 0.28)";
              g.fill();
            }

            // Port circle (r = 18px)
            g.beginPath();
            g.arc(px, py, PORT_R, 0, Math.PI * 2);
            g.fillStyle = isCorrupt
              ? "#7f1d1d"
              : isConnected
              ? "#10b981"
              : p.side === "out"
              ? "#0ea5e9"
              : "#8b5cf6";
            g.fill();
            g.lineWidth = 3;
            g.strokeStyle = isHover ? "#fde047" : "#f8fafc";
            g.stroke();

            // Inner white pin core
            g.beginPath();
            g.arc(px, py, 6, 0, Math.PI * 2);
            g.fillStyle = "#ffffff";
            g.fill();
          }

          g.restore();
        }

        // Bottom canvas status bar hint
        g.fillStyle = "#64748b";
        g.font = "600 13px Consolas, monospace";
        g.textAlign = "left";
        g.fillText(
          `Wires: ${wires.length}/2  |  Corrupt Node: ${
            nodes.some((n) => n.id === "corrupt") ? "PRESENT" : "REMOVED ✓"
          }  |  Selected: ${selectedNodeId || "none"}`,
          28,
          VH - 20
        );

        vp.end(g);
      }

      function tryDeleteSelected() {
        if (!selectedNodeId) {
          ctx.toast("Сначала кликни красный Corrupt Node, затем жми Delete или 🗑!", "err");
          return;
        }
        if (selectedNodeId !== "corrupt") {
          ctx.recordMistake("Нельзя удалять рабочий узел пайплайна! Удали только красный Corrupt Node.");
          return;
        }
        const idx = nodes.findIndex((n) => n.id === "corrupt");
        if (idx >= 0) {
          nodes.splice(idx, 1);
          selectedNodeId = null;
          ctx.completeSubgoal("delete_corrupt", "Corrupt Node удалён!");
          draw();
        }
      }

      function tryRunPipeline() {
        const missing = [];
        if (!ctx.isSubgoalDone("wire1")) missing.push("провод Input Frame → Upscale 4x");
        if (!ctx.isSubgoalDone("wire2")) missing.push("провод Upscale 4x → Export PNG");
        if (!ctx.isSubgoalDone("delete_corrupt")) missing.push("удалить Corrupt Node");
        if (missing.length) {
          ctx.recordMistake(`Пайплайн не готов: нужно ${missing.join(", ")}!`);
          return;
        }
        if (pipelineRunning) return;
        pipelineRunning = true;
        const t0 = performance.now();
        function anim(now) {
          pulsePhase = ((now - t0) / 380) % 1;
          draw();
          if (now - t0 < 280) {
            pulseRaf = requestAnimationFrame(anim);
          } else {
            ctx.completeSubgoal("run", "Pipeline выполнен успешно!");
          }
        }
        pulseRaf = requestAnimationFrame(anim);
      }

      function tryCommitWire(pA, pB) {
        if (!pA || !pB || pA.id === pB.id) return;
        const pair = [pA.id, pB.id].sort().join("|");

        if (pair === ["input:out", "upscale:in"].sort().join("|")) {
          if (!wires.some((w) => w.fromPortId === "input:out" && w.toPortId === "upscale:in")) {
            wires.push({ fromPortId: "input:out", toPortId: "upscale:in", color: "#38bdf8" });
            ctx.completeSubgoal("wire1", "Соединение Input Frame → Upscale 4x установлено!");
          }
          return;
        }

        if (pair === ["upscale:out", "export:in"].sort().join("|")) {
          if (!wires.some((w) => w.fromPortId === "upscale:out" && w.toPortId === "export:in")) {
            wires.push({ fromPortId: "upscale:out", toPortId: "export:in", color: "#34d399" });
            ctx.completeSubgoal("wire2", "Соединение Upscale 4x → Export PNG установлено!");
          }
          return;
        }

        ctx.recordMistake(
          "Неверное соединение! Соедини Input Frame OUT → Upscale 4x IN и Upscale 4x OUT → Export PNG IN."
        );
      }

      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const p = vp.clientToVirtual(e.clientX, e.clientY);

        // 1. Canvas toolbar buttons
        if (hitRect(p.x, p.y, btnTrash)) {
          tryDeleteSelected();
          return;
        }
        if (hitRect(p.x, p.y, btnRun)) {
          tryRunPipeline();
          return;
        }

        // 2. Ports first (generous 38px hitbox)
        const port = findPortNear(p.x, p.y, PORT_HIT_R);
        if (port) {
          if (port.nodeKind === "corrupt") {
            // Clicking corrupt node area even near its broken port selects it cleanly
            selectedNodeId = "corrupt";
            draw();
            return;
          }
          draggingWire = { startPort: port, curX: p.x, curY: p.y };
          draw();
          return;
        }

        // 3. Node selection
        let hitNode = null;
        for (let i = nodes.length - 1; i >= 0; i--) {
          const n = nodes[i];
          if (p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h) {
            hitNode = n;
            break;
          }
        }
        selectedNodeId = hitNode ? hitNode.id : null;
        draw();
      });

      function onDocMove(e) {
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        if (draggingWire) {
          draggingWire.curX = p.x;
          draggingWire.curY = p.y;
          const near = findPortNear(p.x, p.y, PORT_HIT_R + 6);
          hoverPortId = near && near.id !== draggingWire.startPort.id ? near.id : null;
          draw();
          return;
        }

        // Hover cursor & highlight
        const prevPort = hoverPortId;
        const prevBtn = hoverBtn;
        hoverBtn = hitRect(p.x, p.y, btnTrash)
          ? "trash"
          : hitRect(p.x, p.y, btnRun)
          ? "run"
          : null;
        const near = hoverBtn ? null : findPortNear(p.x, p.y, PORT_HIT_R);
        hoverPortId = near ? near.id : null;

        if (hoverBtn) {
          canvas.style.cursor = "pointer";
        } else if (hoverPortId) {
          canvas.style.cursor = "crosshair";
        } else {
          const overNode = nodes.some(
            (n) => p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h
          );
          canvas.style.cursor = overNode ? "pointer" : "default";
        }

        if (prevPort !== hoverPortId || prevBtn !== hoverBtn) {
          draw();
        }
      }

      function onDocUp(e) {
        if (!draggingWire) return;
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        const targetPort = findPortNear(p.x, p.y, PORT_HIT_R + 6);
        const startPort = draggingWire.startPort;
        const dragDist = Math.hypot(p.x - startPort.x, p.y - startPort.y);
        draggingWire = null;
        hoverPortId = null;

        if (targetPort && targetPort.id !== startPort.id) {
          tryCommitWire(startPort, targetPort);
        } else if (dragDist > 55) {
          ctx.toast("Отпущено мимо порта — дотяни провод до целевого кружка IN!", "err");
        }
        draw();
      }

      function onKeyDown(e) {
        if (e.key === "Delete" || e.key === "Backspace") {
          if (document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
            return;
          }
          e.preventDefault();
          tryDeleteSelected();
        }
      }

      function onResize() {
        vp.resize();
        draw();
      }

      window.addEventListener("resize", onResize);
      document.addEventListener("mousemove", onDocMove);
      document.addEventListener("mouseup", onDocUp);
      document.addEventListener("keydown", onKeyDown);

      ctx.onCleanup(() => {
        if (pulseRaf) cancelAnimationFrame(pulseRaf);
        window.removeEventListener("resize", onResize);
        document.removeEventListener("mousemove", onDocMove);
        document.removeEventListener("mouseup", onDocUp);
        document.removeEventListener("keydown", onKeyDown);
      });

      requestAnimationFrame(onResize);
    },
  });
})();
