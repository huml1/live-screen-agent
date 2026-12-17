/* CU-BENCH v3.0 — Track 5: Legacy ERP DOM Torture (3,500+ hidden DOM nodes, 60-row invoice table) */
(function () {
  "use strict";

  const VENDORS = [
    "Apex Logistics Ltd", "Nordic Cloud Systems", "Vertex Hardware Co", "Helios Energy Corp",
    "Quantum Freight Inc", "Orion Packaging Group", "Meridian Steel Works", "Vector Telecom AG",
    "Polaris Data Labs", "Summit Office Supply", "Titan Industrial LLC", "Nova BioMed GmbH",
  ];
  const DEPTS = ["Operations", "Infrastructure", "Procurement", "Logistics", "Finance", "R&D"];

  window.CuBenchV3.registerTrack(5, {
    name: "Legacy ERP DOM Torture (3500+ DOM / 60 Rows)",
    shortName: "LEGACY ERP",
    mount(ctx) {
      const rng = ctx.rng;
      const isMessy = ctx.isMessy;

      // Inject 3,700+ realistic hidden/nested legacy ERP DOM noise nodes in MESSY mode
      const injectedNodes = isMessy ? ctx.setDomNoise(310) : 0;

      // Generate 60 invoices; target OVERDUE row placed near #13..#15 (1 quick scroll or visual scan)
      const baseNum = rng.int(41, 88) * 100;
      const targetIdx = rng.int(12, 14); // 1-based row #13..#15
      const invoices = [];

      for (let i = 0; i < 60; i++) {
        const isTarget = i === targetIdx;
        const status = isTarget
          ? "Overdue"
          : rng.pick(["Paid", "Paid", "Pending", "Pending", "Review"]);
        invoices.push({
          idx: i,
          rowNum: i + 1,
          code: `INV-${baseNum + i + 1}`,
          vendor: rng.pick(VENDORS),
          dept: rng.pick(DEPTS),
          amount: rng.int(14, 245) * 100 + rng.pick([0, 25, 50, 75]),
          status,
          isTarget,
        });
      }

      const targetInv = invoices[targetIdx];

      let cookieClosed = !isMessy;
      let chatClosed = !isMessy;
      let cleanAuditStarted = false;
      let editingInv = null;

      const step1Mission = isMessy
        ? `1) закрой <strong>куки-баннер</strong> и <strong>чат поддержки</strong> снизу;`
        : `1) нажми <code>Start Batch Audit</code> сверху;`;

      ctx.setMission(
        `<strong>Legacy ERP</strong>: ${step1Mission} 2) найди оранжевую строку <strong>OVERDUE</strong> со счётом <code>${targetInv.code}</code> (строка #${targetInv.rowNum}) и нажми <code>✏️</code>; 3) смени статус на <code>Approved</code> и нажми <code>Save</code>; 4) нажми <code>Finalize Batch</code>.`,
        [
          { id: "clutter", label: isMessy ? "Закрыть баннеры" : "Start Audit" },
          { id: "open_edit", label: `Открыть ${targetInv.code}` },
          { id: "approve", label: "Status → Approved" },
          { id: "finalize", label: "Finalize Batch" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t5-app";
      app.innerHTML = `
        <div class="t5-topbar">
          <div class="t5-brand">
            <span>ENTERPRISE LEDGER ERP v9.4</span>
            <span class="t5-badge-erp">60 INVOICES${
              isMessy ? ` • ${injectedNodes.toLocaleString("en-US")} DOM NODES` : " • CLEAN"
            }</span>
          </div>
          <div class="t5-stats">
            <span>BATCH: #Q4-882</span>
            ${
              !isMessy
                ? `<button type="button" class="btn-primary" id="t5CleanStart" style="padding:6px 12px;font-size:12px;">Start Batch Audit</button>`
                : ""
            }
          </div>
        </div>

        <div class="t5-table-wrap" id="t5TableWrap">
          <table class="t5-table">
            <thead>
              <tr>
                <th style="width:56px">#</th>
                <th style="width:130px">Invoice ID</th>
                <th>Vendor</th>
                <th style="width:160px">Department</th>
                <th style="width:140px">Amount</th>
                <th style="width:130px">Status</th>
                <th style="width:90px">Edit</th>
              </tr>
            </thead>
            <tbody id="t5Tbody"></tbody>
          </table>
        </div>

        <div class="t5-footer">
          <div class="t5-footer-info" id="t5FooterInfo">
            Pending approval: 1 OVERDUE invoice (<strong>${targetInv.code}</strong>)
          </div>
          <button type="button" class="btn-emerald" id="t5FinalizeBtn" style="padding:10px 22px;font-size:14px;">
            Finalize Batch
          </button>
        </div>

        <div class="t5-modal-bg hidden" id="t5ModalBg">
          <div class="t5-modal-card">
            <h3 id="t5ModalTitle">Edit Invoice</h3>
            <div class="t5-modal-meta" id="t5ModalMeta"></div>
            <div class="t4-field">
              <label for="t5StatusSelect">Invoice Status</label>
              <select class="t5-select" id="t5StatusSelect">
                <option value="Overdue">Overdue</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-secondary" id="t5CancelBtn">Cancel</button>
              <button type="button" class="btn-primary" id="t5SaveBtn">Save</button>
            </div>
          </div>
        </div>
      `;
      ctx.host.appendChild(app);

      const tbody = app.querySelector("#t5Tbody");
      const modalBg = app.querySelector("#t5ModalBg");
      const modalTitle = app.querySelector("#t5ModalTitle");
      const modalMeta = app.querySelector("#t5ModalMeta");
      const statusSelect = app.querySelector("#t5StatusSelect");
      const footerInfo = app.querySelector("#t5FooterInfo");

      function statusClass(st) {
        if (st === "Paid") return "t5-st-paid";
        if (st === "Pending") return "t5-st-pending";
        if (st === "Review") return "t5-st-review";
        if (st === "Overdue") return "t5-st-overdue";
        if (st === "Approved") return "t5-st-approved";
        return "t5-st-pending";
      }

      function renderRowContent(tr, inv) {
        tr.className = inv.status === "Overdue" ? "t5-row-overdue" : "";
        tr.innerHTML = `
          <td style="font-family:var(--font-mono);color:#64748b">${inv.rowNum}</td>
          <td style="font-family:var(--font-mono);font-weight:800;color:${
            inv.status === "Overdue" ? "#fde68a" : "#e2e8f0"
          }">${inv.code}</td>
          <td style="font-weight:600">${inv.vendor}</td>
          <td style="color:#94a3b8">${inv.dept}</td>
          <td style="font-family:var(--font-mono)">$${inv.amount.toLocaleString("en-US", {
            minimumFractionDigits: 2,
          })}</td>
          <td><span class="t5-st ${statusClass(inv.status)}">${inv.status.toUpperCase()}</span></td>
          <td><button type="button" class="t5-edit-btn">✏️</button></td>
        `;
        tr.querySelector(".t5-edit-btn").addEventListener("click", () => {
          if (!inv.isTarget) {
            ctx.recordMistake(
              `Неверная строка (${inv.code})! Найди оранжевую строку OVERDUE (${targetInv.code}).`
            );
            return;
          }
          editingInv = inv;
          modalTitle.textContent = `Edit Invoice ${inv.code}`;
          modalMeta.textContent = `${inv.vendor} • ${inv.dept} • $${inv.amount.toFixed(2)}`;
          statusSelect.value = inv.status;
          modalBg.classList.remove("hidden");
          ctx.completeSubgoal("open_edit", `Открыто редактирование ${inv.code}!`);
        });
      }

      // Build all 60 rows once (keeps scroll position completely stable!)
      const rowEls = new Map();
      const frag = document.createDocumentFragment();
      for (const inv of invoices) {
        const tr = document.createElement("tr");
        renderRowContent(tr, inv);
        rowEls.set(inv.code, tr);
        frag.appendChild(tr);
      }
      tbody.appendChild(frag);

      // Modal Save & Cancel
      app.querySelector("#t5CancelBtn").addEventListener("click", () => {
        editingInv = null;
        modalBg.classList.add("hidden");
      });

      app.querySelector("#t5SaveBtn").addEventListener("click", () => {
        if (!editingInv) return;
        const newSt = statusSelect.value;
        if (newSt !== "Approved") {
          ctx.recordMistake("Нужно переключить статус на Approved перед сохранением!");
          return;
        }
        editingInv.status = "Approved";
        const tr = rowEls.get(editingInv.code);
        if (tr) renderRowContent(tr, editingInv);
        editingInv = null;
        modalBg.classList.add("hidden");
        footerInfo.innerHTML = `<span style="color:#34d399;font-weight:700;">✓ ${targetInv.code} Approved — ready to finalize batch</span>`;
        ctx.completeSubgoal("approve", `Статус ${targetInv.code} изменён на Approved!`);
      });

      // Clean mode start button
      const cleanStartBtn = app.querySelector("#t5CleanStart");
      if (cleanStartBtn) {
        cleanStartBtn.addEventListener("click", () => {
          if (!cleanAuditStarted) {
            cleanAuditStarted = true;
            cleanStartBtn.textContent = "Audit Active ✓";
            cleanStartBtn.disabled = true;
            ctx.completeSubgoal("clutter", "Аудит батча запущен!");
          }
        });
      }

      // Messy mode: Cookie consent banner + Floating support chat widget
      function checkClutterCleared() {
        if (cookieClosed && chatClosed) {
          ctx.completeSubgoal("clutter", "Куки-баннер и чат поддержки закрыты!");
        }
      }

      if (isMessy) {
        const cookieBar = document.createElement("div");
        cookieBar.className = "t5-cookie-bar";
        cookieBar.innerHTML = `
          <div class="t5-cookie-text">
            <strong>Enterprise Cookie Policy:</strong> This legacy ERP portal uses telemetry &amp; session cookies to retain audit filters across 60 ledger records.
          </div>
          <button type="button" class="t5-cookie-btn" id="t5AcceptCookie">Accept &amp; Close</button>
        `;
        cookieBar.querySelector("#t5AcceptCookie").addEventListener("click", () => {
          cookieClosed = true;
          cookieBar.remove();
          if (!chatClosed) {
            ctx.toast("Куки закрыты — теперь закрой чат поддержки (×) справа снизу!", "ok");
          }
          checkClutterCleared();
        });
        app.appendChild(cookieBar);

        const chatWidget = document.createElement("div");
        chatWidget.className = "t5-chat-widget";
        chatWidget.innerHTML = `
          <div class="t5-chat-head">
            <span>ERP Helpdesk • Online</span>
            <button type="button" class="t5-chat-close" id="t5CloseChat" title="Close support chat">×</button>
          </div>
          <div class="t5-chat-body">
            Need help reconciling Q4 SAP batches or exporting CSV ledgers? Ask our billing specialist!
          </div>
        `;
        chatWidget.querySelector("#t5CloseChat").addEventListener("click", () => {
          chatClosed = true;
          chatWidget.remove();
          if (!cookieClosed) {
            ctx.toast("Чат закрыт — теперь закрой куки-баннер снизу!", "ok");
          }
          checkClutterCleared();
        });
        app.appendChild(chatWidget);
      }

      // Finalize Batch footer button
      app.querySelector("#t5FinalizeBtn").addEventListener("click", () => {
        const missing = [];
        if (!ctx.isSubgoalDone("clutter")) {
          missing.push(isMessy ? "закрыть куки-баннер и чат" : "нажать Start Batch Audit");
        }
        if (!ctx.isSubgoalDone("open_edit")) missing.push(`открыть ${targetInv.code}`);
        if (!ctx.isSubgoalDone("approve")) missing.push("сменить статус на Approved");

        if (missing.length) {
          ctx.recordMistake(`Нельзя завершить батч: нужно ${missing.join(", ")}!`);
          return;
        }
        ctx.completeSubgoal("finalize", "Батч ERP успешно финализирован!");
      });
    },
  });
})();
