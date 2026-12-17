/* CU-BENCH v3.0 — Track 2: GeoDispatch Live Fleet Map (Canvas Vector Map + Sidebar) */
(function () {
  "use strict";

  const DRIVERS = [
    "M. Kovalev", "A. Sokolov", "D. Volkov", "E. Morozova", "I. Petrov", "S. Orlov",
    "R. Ivanov", "K. Lebedev", "N. Smirnova", "V. Popov",
  ];
  const BAYS = ["Bay-01", "Bay-02", "Bay-04", "Bay-07", "Bay-09", "Bay-12"];

  window.CuBenchV3.registerTrack(2, {
    name: "GeoDispatch Live Fleet Map (Map + UI)",
    shortName: "GEODISPATCH",
    mount(ctx) {
      const rng = ctx.rng;
      const isMessy = ctx.isMessy;

      // Deterministic map coordinates (VW = 1040, VH = 720)
      const VW = 1040;
      const VH = 720;
      const PIN_HIT_R = 36; // Generous > 28px pin hitbox

      const waypointIsNorth = rng.next() < 0.5;
      const pins = {
        depot: {
          id: "depot",
          label: "DEPOT A",
          sub: "ORIGIN",
          x: rng.int(145, 205),
          y: rng.int(315, 405),
          color: "#10b981",
          stroke: "#6ee7b7",
        },
        waypoint: {
          id: "waypoint",
          label: "WAYPOINT C",
          sub: "SAFE RELAY",
          x: rng.int(470, 570),
          y: waypointIsNorth ? rng.int(118, 154) : rng.int(566, 602),
          color: "#f59e0b",
          stroke: "#fde68a",
        },
        hub: {
          id: "hub",
          label: "HUB B",
          sub: "DESTINATION",
          x: rng.int(835, 895),
          y: rng.int(315, 405),
          color: "#3b82f6",
          stroke: "#93c5fd",
        },
      };

      const hazard = { x: 395, y: 252, w: 250, h: 216 };

      // Deterministic 6-vehicle fleet (only ONE green READY card matching seeded unit code)
      const usedNums = new Set();
      function nextCode(prefix) {
        for (let i = 0; i < 100; i++) {
          const n = rng.int(14, 96);
          if (!usedNums.has(n)) {
            usedNums.add(n);
            return `${prefix}-${n}`;
          }
        }
        return `${prefix}-99`;
      }

      const readyIdx = rng.int(0, 5);
      const nonReadyStatuses = rng.shuffle([
        { key: "busy", label: "IN TRANSIT", dot: "busy", pill: "t2-st-busy" },
        { key: "maint", label: "MAINTENANCE", dot: "maint", pill: "t2-st-maint" },
        { key: "offline", label: "OFFLINE", dot: "offline", pill: "t2-st-offline" },
        { key: "busy", label: "IN TRANSIT", dot: "busy", pill: "t2-st-busy" },
        { key: "maint", label: "MAINTENANCE", dot: "maint", pill: "t2-st-maint" },
      ]);

      const driversPool = rng.shuffle(DRIVERS);
      const baysPool = rng.shuffle(BAYS);
      const vehicles = [];
      let nonIdx = 0;

      for (let i = 0; i < 6; i++) {
        const isReady = i === readyIdx;
        const st = isReady
          ? { key: "ready", label: "READY", dot: "ready", pill: "t2-st-ready" }
          : nonReadyStatuses[nonIdx++];
        vehicles.push({
          id: `veh-${i}`,
          code: nextCode(isReady ? "VAN" : rng.pick(["VAN", "TRK"])),
          driver: driversPool[i],
          bay: baysPool[i],
          isReady,
          status: st,
        });
      }

      const targetVeh = vehicles[readyIdx];

      let noticeCleared = false;
      let routeSeq = []; // ["depot", "waypoint", "hub"]
      let hazardFlashUntil = 0;
      let hazardTimer = null;
      let assignedVehId = null;
      let hoverPinId = null;

      const step1Text = isMessy
        ? `1) закрой жёлтый баннер <code>Dismiss Notice</code> справа снизу;`
        : `1) нажми <code>Start Routing</code> в боковой панели;`;

      ctx.setMission(
        `<strong>GeoDispatch</strong>: ${step1Text} 2) на карте кликни <code>DEPOT A</code> → <code>WAYPOINT C</code> → <code>HUB B</code> (в обход красной <strong>HAZARD ZONE</strong>); 3) справа нажми <code>Assign</code> на зелёной READY-машине <code>${targetVeh.code}</code>; 4) нажми <code>Confirm Dispatch</code>.`,
        [
          { id: "notice", label: isMessy ? "Закрыть баннер" : "Start Routing" },
          { id: "route", label: "Безопасный маршрут" },
          { id: "vehicle", label: `Назначить ${targetVeh.code}` },
          { id: "dispatch", label: "Confirm Dispatch" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t2-app";
      app.innerHTML = `
        <div class="t2-map-col">
          <div class="canvas-frame" id="t2Wrap">
            <canvas id="t2Canvas"></canvas>
          </div>
        </div>
        <aside class="t2-sidebar" id="t2Sidebar"></aside>
      `;
      ctx.host.appendChild(app);

      const wrap = app.querySelector("#t2Wrap");
      const canvas = app.querySelector("#t2Canvas");
      const sidebar = app.querySelector("#t2Sidebar");
      const g = canvas.getContext("2d");
      const vp = ctx.createCanvasViewport(canvas, wrap, VW, VH);

      // Decorative deterministic road grid lines
      const roadLines = [
        [60, 140, 980, 140],
        [60, 360, 980, 360],
        [60, 580, 980, 580],
        [180, 60, 180, 660],
        [520, 60, 520, 660],
        [865, 60, 865, 660],
      ];

      function roundRect(x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
      }

      function drawMap() {
        vp.begin(g);

        // Tactical dark radar background
        g.fillStyle = "#08101e";
        g.fillRect(0, 0, VW, VH);

        // Subtle lat/lon tactical grid
        g.strokeStyle = "#122038";
        g.lineWidth = 1;
        for (let x = 40; x < VW; x += 60) {
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x, VH);
          g.stroke();
        }
        for (let y = 40; y < VH; y += 60) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(VW, y);
          g.stroke();
        }

        // Vector arterial corridors
        g.strokeStyle = "#1c2f4d";
        g.lineWidth = 8;
        g.lineCap = "round";
        for (const [x1, y1, x2, y2] of roadLines) {
          g.beginPath();
          g.moveTo(x1, y1);
          g.lineTo(x2, y2);
          g.stroke();
        }

        // Map HUD header overlay inside canvas
        g.fillStyle = "rgba(11, 18, 34, 0.88)";
        roundRect(18, 16, 430, 44, 8);
        g.fill();
        g.strokeStyle = "#243554";
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = "#38bdf8";
        g.font = "800 14px Consolas, monospace";
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillText("GEODISPATCH LIVE VECTOR MAP • SECTOR 07", 34, 38);

        // Compass badge top-right
        g.fillStyle = "rgba(11, 18, 34, 0.88)";
        roundRect(VW - 122, 16, 104, 44, 8);
        g.fill();
        g.strokeStyle = "#243554";
        g.stroke();
        g.fillStyle = "#94a3b8";
        g.font = "800 13px Consolas, monospace";
        g.textAlign = "center";
        g.fillText("▲ NORTH", VW - 70, 38);

        // HAZARD ZONE in center with crisp red diagonal warning stripes
        g.save();
        roundRect(hazard.x, hazard.y, hazard.w, hazard.h, 14);
        g.fillStyle = "rgba(127, 29, 29, 0.42)";
        g.fill();
        g.clip();
        g.strokeStyle = "rgba(239, 68, 68, 0.45)";
        g.lineWidth = 14;
        for (let sx = hazard.x - hazard.h; sx < hazard.x + hazard.w + hazard.h; sx += 34) {
          g.beginPath();
          g.moveTo(sx, hazard.y + hazard.h);
          g.lineTo(sx + hazard.h, hazard.y);
          g.stroke();
        }
        g.restore();

        g.save();
        roundRect(hazard.x, hazard.y, hazard.w, hazard.h, 14);
        g.strokeStyle = "#ef4444";
        g.lineWidth = 3.5;
        g.setLineDash([12, 6]);
        g.stroke();
        g.setLineDash([]);

        // Center badge inside hazard zone
        roundRect(hazard.x + 25, hazard.y + 72, hazard.w - 50, 72, 10);
        g.fillStyle = "rgba(24, 6, 9, 0.9)";
        g.fill();
        g.strokeStyle = "#f87171";
        g.lineWidth = 2;
        g.stroke();

        g.fillStyle = "#fca5a5";
        g.font = "900 19px Segoe UI, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("⚠ HAZARD ZONE", hazard.x + hazard.w / 2, hazard.y + 98);
        g.fillStyle = "#f87171";
        g.font = "700 12px Consolas, monospace";
        g.fillText("ROAD CLOSED • DO NOT CROSS", hazard.x + hazard.w / 2, hazard.y + 124);
        g.restore();

        // Flashing illegal direct line if user clicked HUB B directly
        if (performance.now() < hazardFlashUntil) {
          g.save();
          g.strokeStyle = "#ef4444";
          g.lineWidth = 6;
          g.setLineDash([10, 8]);
          g.beginPath();
          g.moveTo(pins.depot.x, pins.depot.y);
          g.lineTo(pins.hub.x, pins.hub.y);
          g.stroke();
          g.restore();
        }

        // Drawn safe route polyline
        if (routeSeq.length >= 2) {
          g.save();
          g.shadowColor = "#34d399";
          g.shadowBlur = 14;
          g.strokeStyle = routeSeq.length === 3 ? "#10b981" : "#38bdf8";
          g.lineWidth = 6;
          g.lineCap = "round";
          g.lineJoin = "round";
          g.beginPath();
          routeSeq.forEach((pid, idx) => {
            const pt = pins[pid];
            if (idx === 0) g.moveTo(pt.x, pt.y);
            else g.lineTo(pt.x, pt.y);
          });
          g.stroke();
          g.restore();
        }

        // Draw map pins
        Object.values(pins).forEach((pin) => {
          const seqIdx = routeSeq.indexOf(pin.id);
          const isPicked = seqIdx >= 0;
          const isHover = hoverPinId === pin.id;

          g.save();
          // Outer halo
          g.beginPath();
          g.arc(pin.x, pin.y, isHover ? 34 : 28, 0, Math.PI * 2);
          g.fillStyle = isPicked
            ? "rgba(16, 185, 129, 0.25)"
            : isHover
            ? "rgba(255, 255, 255, 0.16)"
            : "rgba(15, 23, 42, 0.45)";
          g.fill();

          // Core circle (radius 22px, hitbox 36px)
          g.beginPath();
          g.arc(pin.x, pin.y, 22, 0, Math.PI * 2);
          g.fillStyle = pin.color;
          g.shadowColor = pin.color;
          g.shadowBlur = isPicked ? 18 : 10;
          g.fill();
          g.shadowBlur = 0;
          g.lineWidth = isPicked ? 4 : 3;
          g.strokeStyle = isPicked ? "#ffffff" : pin.stroke;
          g.stroke();

          // Step symbol inside pin
          g.fillStyle = "#ffffff";
          g.font = "900 16px Consolas, monospace";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(isPicked ? "✓" : pin.label.slice(-1), pin.x, pin.y + 1);

          // High-contrast label plate below/above pin
          const labelY = pin.y < 190 ? pin.y + 44 : pin.y - 46;
          const plateW = 146;
          const plateH = 32;
          roundRect(pin.x - plateW / 2, labelY - plateH / 2, plateW, plateH, 8);
          g.fillStyle = "rgba(8, 15, 30, 0.94)";
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = pin.stroke;
          g.stroke();

          g.fillStyle = "#f8fafc";
          g.font = "800 14px Segoe UI, sans-serif";
          g.fillText(pin.label, pin.x, labelY);
          g.restore();
        });

        // Bottom hint strip
        g.fillStyle = "#64748b";
        g.font = "600 13px Consolas, monospace";
        g.textAlign = "left";
        g.fillText(
          `ROUTE: ${
            routeSeq.length
              ? routeSeq.map((id) => pins[id].label).join(" → ")
              : "Click DEPOT A to begin"
          }`,
          24,
          VH - 18
        );

        vp.end(g);
      }

      function renderSidebar() {
        const seqLabel = routeSeq.length
          ? routeSeq.map((id) => pins[id].label).join(" → ")
          : "Not routed yet";

        sidebar.innerHTML = `
          <div class="t2-side-head">
            <span class="t2-side-title">FLEET DISPATCH • 6 UNITS</span>
            ${
              !isMessy
                ? `<button type="button" class="${
                    noticeCleared ? "btn-secondary" : "btn-primary"
                  }" id="t2StartRoutingBtn" style="padding:5px 10px;font-size:12px;">${
                    noticeCleared ? "Routing Active ✓" : "Start Routing"
                  }</button>`
                : `<span class="t2-veh-status t2-st-ready">LIVE</span>`
            }
          </div>

          <div class="t2-route-box">
            <span class="t2-route-seq">${seqLabel}</span>
            <button type="button" class="t2-reset-route" id="t2ClearRoute">Clear</button>
          </div>

          <div class="t2-fleet-list" id="t2FleetList">
            ${vehicles
              .map((v) => {
                const isSel = assignedVehId === v.id;
                return `
                  <div class="t2-veh-card ${isSel ? "assigned" : ""}">
                    <div class="t2-veh-info">
                      <div class="t2-veh-top">
                        <span class="t2-dot ${v.status.dot}"></span>
                        <span class="t2-veh-code">${v.code}</span>
                        <span class="t2-veh-status ${v.status.pill}">${v.status.label}</span>
                      </div>
                      <div class="t2-veh-meta">${v.driver} • ${v.bay}</div>
                    </div>
                    <button type="button" class="t2-assign-btn ${
                      isSel ? "selected" : ""
                    }" data-vid="${v.id}">${isSel ? "Assigned" : "Assign"}</button>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="t2-side-footer">
            <button type="button" class="btn-emerald t2-dispatch-btn" id="t2ConfirmDispatch">
              Confirm Dispatch
            </button>
          </div>
        `;

        const startBtn = sidebar.querySelector("#t2StartRoutingBtn");
        if (startBtn) {
          startBtn.addEventListener("click", () => {
            if (!noticeCleared) {
              noticeCleared = true;
              ctx.completeSubgoal("notice", "Маршрутизация активирована!");
              renderSidebar();
            }
          });
        }

        sidebar.querySelector("#t2ClearRoute").addEventListener("click", () => {
          if (!ctx.isSubgoalDone("route")) {
            routeSeq = [];
            drawMap();
            renderSidebar();
          }
        });

        sidebar.querySelectorAll(".t2-assign-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            const v = vehicles.find((x) => x.id === btn.dataset.vid);
            if (!v) return;
            if (v.isReady) {
              assignedVehId = v.id;
              ctx.completeSubgoal("vehicle", `Машина ${v.code} (READY) назначена!`);
              renderSidebar();
            } else {
              ctx.recordMistake(
                `Машина ${v.code} в статусе ${v.status.label}! Выбери зелёную READY-машину ${targetVeh.code}.`
              );
            }
          });
        });

        sidebar.querySelector("#t2ConfirmDispatch").addEventListener("click", () => {
          const missing = [];
          if (!ctx.isSubgoalDone("notice")) {
            missing.push(isMessy ? "закрыть баннер" : "нажать Start Routing");
          }
          if (!ctx.isSubgoalDone("route")) missing.push("проложить маршрут DEPOT A → WAYPOINT C → HUB B");
          if (!ctx.isSubgoalDone("vehicle")) missing.push(`назначить ${targetVeh.code}`);
          if (missing.length) {
            ctx.recordMistake(`Нельзя отправить: нужно ${missing.join(", ")}!`);
            return;
          }
          ctx.completeSubgoal("dispatch", `Диспетчерский рейс ${targetVeh.code} подтверждён!`);
        });

        // Blocking fleet notice overlay covering bottom-right Confirm Dispatch button in MESSY mode
        const existingOverlay = app.querySelector(".t2-alert-overlay");
        if (existingOverlay) existingOverlay.remove();

        if (isMessy && !noticeCleared) {
          const banner = document.createElement("div");
          banner.className = "t2-alert-overlay";
          banner.innerHTML = `
            <div class="t2-alert-head">
              <span>⚠ FLEET OPS PRIORITY NOTICE</span>
              <span>MSG #409</span>
            </div>
            <div class="t2-alert-body">
              Central corridor is blocked by an active <strong>HAZARD ZONE</strong>. All dispatches must detour via <strong>WAYPOINT C</strong>. Dismiss this alert to unlock dispatch controls.
            </div>
            <button type="button" class="t2-alert-dismiss" id="t2DismissAlert">Dismiss Notice ×</button>
          `;
          banner.querySelector("#t2DismissAlert").addEventListener("click", () => {
            noticeCleared = true;
            banner.remove();
            ctx.completeSubgoal("notice", "Уведомление закрыто!");
          });
          app.appendChild(banner);
        }
      }

      function findPinNear(vx, vy) {
        let best = null;
        let bestD = PIN_HIT_R;
        for (const pin of Object.values(pins)) {
          const d = Math.hypot(vx - pin.x, vy - pin.y);
          if (d <= bestD) {
            bestD = d;
            best = pin;
          }
        }
        return best;
      }

      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        const pin = findPinNear(p.x, p.y);

        if (!pin) {
          if (
            p.x >= hazard.x &&
            p.x <= hazard.x + hazard.w &&
            p.y >= hazard.y &&
            p.y <= hazard.y + hazard.h
          ) {
            ctx.recordMistake("Нельзя кликать в HAZARD ZONE! Кликай по точкам DEPOT A → WAYPOINT C → HUB B.");
          }
          return;
        }

        if (ctx.isSubgoalDone("route")) return;

        if (routeSeq.length === 0) {
          if (pin.id === "depot") {
            routeSeq = ["depot"];
            ctx.toast("Точка 1/3: DEPOT A выбрана. Теперь кликни WAYPOINT C!", "ok");
          } else {
            ctx.recordMistake("Начни маршрут с зелёной точки DEPOT A!");
          }
        } else if (routeSeq.length === 1) {
          if (pin.id === "waypoint") {
            routeSeq = ["depot", "waypoint"];
            ctx.toast("Точка 2/3: WAYPOINT C добавлена. Теперь кликни HUB B!", "ok");
          } else if (pin.id === "hub") {
            hazardFlashUntil = performance.now() + 900;
            ctx.recordMistake("Прямой путь в HUB B идёт через HAZARD ZONE! Сначала кликни WAYPOINT C.");
            clearTimeout(hazardTimer);
            hazardTimer = setTimeout(drawMap, 950);
          } else {
            ctx.toast("DEPOT A уже выбрана — кликни жёлтую точку WAYPOINT C!", "ok");
          }
        } else if (routeSeq.length === 2) {
          if (pin.id === "hub") {
            routeSeq = ["depot", "waypoint", "hub"];
            ctx.completeSubgoal("route", "Безопасный маршрут DEPOT A → WAYPOINT C → HUB B проложен!");
          } else if (pin.id === "depot") {
            ctx.toast("Теперь завершай маршрут — кликни синюю точку HUB B!", "err");
          }
        }

        drawMap();
        renderSidebar();
      });

      function onCanvasMove(e) {
        const p = vp.clientToVirtual(e.clientX, e.clientY);
        const pin = findPinNear(p.x, p.y);
        const nextHover = pin ? pin.id : null;
        canvas.style.cursor = nextHover ? "pointer" : "default";
        if (nextHover !== hoverPinId) {
          hoverPinId = nextHover;
          drawMap();
        }
      }

      function onResize() {
        vp.resize();
        drawMap();
      }

      canvas.addEventListener("mousemove", onCanvasMove);
      window.addEventListener("resize", onResize);

      ctx.onCleanup(() => {
        clearTimeout(hazardTimer);
        canvas.removeEventListener("mousemove", onCanvasMove);
        window.removeEventListener("resize", onResize);
      });

      renderSidebar();
      requestAnimationFrame(onResize);
    },
  });
})();
