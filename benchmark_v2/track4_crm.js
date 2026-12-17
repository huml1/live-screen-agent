/* CU-BENCH v2.0 — Track 4: Messy CRM Table (50 rows, sticky header, twin icon buttons) */
(function () {
  "use strict";

  const MALE_NAMES = [
    "Алексей", "Виктор", "Роман", "Павел", "Игорь", "Денис", "Кирилл", "Артём",
  ];
  const FEMALE_NAMES = [
    "Ирина", "Марина", "Светлана", "Татьяна", "Анна", "Юлия", "Оксана",
  ];
  const LAST_NAMES = [
    "Смирнов", "Кузнецов", "Попов", "Васильев", "Петров", "Соколов", "Михайлов",
    "Новиков", "Фёдоров", "Морозов", "Волков", "Алексеев", "Лебедев", "Семёнов",
    "Егоров", "Павлов", "Козлов", "Степанов", "Николаев", "Орлов", "Захаров",
    "Зайцев", "Борисов", "Королёв", "Мельников",
  ];
  const COMPANIES = [
    "ООО «Вектор»", "ИП «Гром»", "АО «Орбита»", "ООО «Сигма»",
    "ООО «Квант»", "ТД «Тайга»", "ООО «Импульс»", "ГК «Спектр»",
  ];

  const STATUS_META = {
    paid: { label: "Оплачен", cls: "t4-b-paid" },
    work: { label: "В работе", cls: "t4-b-work" },
    late: { label: "Просрочен", cls: "t4-b-late" },
    dup: { label: "Дубликат", cls: "t4-b-dup" },
  };

  window.CuBenchV2.registerTrack(4, {
    name: "Грязная CRM-таблица (50 строк)",
    shortName: "CRM",
    mount(ctx) {
      const rng = ctx.rng;
      const usedNames = new Set();

      function nextUniqueName() {
        for (let tries = 0; tries < 200; tries++) {
          const isFemale = rng.next() < 0.48;
          const first = isFemale ? rng.pick(FEMALE_NAMES) : rng.pick(MALE_NAMES);
          const lastBase = rng.pick(LAST_NAMES);
          const last = isFemale ? `${lastBase}а` : lastBase;
          const n = `${first} ${last}`;
          if (!usedNames.has(n)) {
            usedNames.add(n);
            return n;
          }
        }
        return `Клиент ${usedNames.size + 1}`;
      }

      const editIdx = rng.int(12, 24);
      const delIdx = rng.int(27, 42);
      const rows = [];

      for (let i = 0; i < 50; i++) {
        let status = rng.pick(["paid", "paid", "work", "work", "late", "dup"]);
        let role = "normal";
        if (i === editIdx) {
          status = "late";
          role = "edit-target";
        } else if (i === delIdx) {
          status = "dup";
          role = "del-target";
        }
        rows.push({
          id: 101 + i,
          name: nextUniqueName(),
          company: rng.pick(COMPANIES),
          amount: rng.int(15, 290) * 1000,
          status,
          role,
        });
      }

      const editTarget = rows[editIdx];
      const delTarget = rows[delIdx];

      let searchStr = "";
      let statusFilter = "all";
      let editModalRowId = null;
      let deleteModalRowId = null;
      let reportVal = "";
      let chatClosed = !ctx.isMessy;

      ctx.setMission(
        `1) Найди клиента <strong>${editTarget.name}</strong> (Просрочен) → нажми <code>✏️</code> и смени статус на <strong>Оплачен</strong>; 2) найди <strong>${delTarget.name}</strong> (Дубликат) → нажми <code>🗑</code> и подтверди удаление; 3) включи фильтр <strong>Просрочен</strong>, посмотри число записей справа сверху, впиши его в поле отчёта снизу и нажми <strong>Отправить отчёт</strong>.`,
        [
          { id: "edit", label: "Статус → Оплачен" },
          { id: "delete", label: "Удалить дубликат" },
          { id: "filter", label: "Фильтр Просрочен" },
          { id: "report", label: "Сдать отчёт" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t4-app";
      ctx.host.appendChild(app);

      function getFilteredRows() {
        const q = searchStr.trim().toLowerCase();
        return rows.filter((r) => {
          if (statusFilter !== "all" && r.status !== statusFilter) return false;
          if (q && !r.name.toLowerCase().includes(q) && !r.company.toLowerCase().includes(q) && !String(r.id).includes(q)) {
            return false;
          }
          return true;
        });
      }

      function render() {
        const visible = getFilteredRows();
        const lateRemaining = rows.filter((r) => r.status === "late").length;

        app.innerHTML = `
          <div class="t4-topbar">
            <input class="t4-search" id="t4Search" type="text" placeholder="Поиск по имени, компании, ID..." value="${searchStr.replace(/"/g, "&quot;")}" />
            <div class="t4-pills">
              <div class="t4-pill ${statusFilter === "all" ? "active" : ""}" data-st="all">Все (${rows.length})</div>
              <div class="t4-pill ${statusFilter === "late" ? "active" : ""}" data-st="late">Просрочен</div>
              <div class="t4-pill ${statusFilter === "work" ? "active" : ""}" data-st="work">В работе</div>
              <div class="t4-pill ${statusFilter === "paid" ? "active" : ""}" data-st="paid">Оплачен</div>
              <div class="t4-pill ${statusFilter === "dup" ? "active" : ""}" data-st="dup">Дубликат</div>
            </div>
            <div class="t4-counter">Показано: ${visible.length} записей</div>
          </div>

          <div class="t4-table-wrap">
            <table class="t4-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Клиент</th>
                  <th>Компания</th>
                  <th>Сумма</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody id="t4Tbody"></tbody>
            </table>
          </div>

          <div class="t4-footer">
            <label for="t4ReportIn">Осталось «Просрочен» (число):</label>
            <input type="text" id="t4ReportIn" placeholder="0" value="${reportVal}" />
            <div class="btn-primary" id="t4SubmitReport">Отправить отчёт</div>
          </div>
        `;

        // Bind search
        const searchEl = app.querySelector("#t4Search");
        searchEl.addEventListener("input", () => {
          searchStr = searchEl.value;
          const pos = searchEl.selectionStart;
          render();
          const newEl = app.querySelector("#t4Search");
          if (newEl) {
            newEl.focus();
            newEl.setSelectionRange(pos, pos);
          }
        });

        // Bind status filter pills (clears stale search text so status count is always accurate)
        app.querySelectorAll(".t4-pill").forEach((pill) => {
          pill.addEventListener("click", () => {
            statusFilter = pill.dataset.st;
            searchStr = "";
            if (statusFilter === "late") {
              ctx.completeSubgoal("filter", "Фильтр «Просрочен» включён!");
            }
            render();
          });
        });

        // Render rows
        const tbody = app.querySelector("#t4Tbody");
        visible.forEach((r) => {
          const sm = STATUS_META[r.status];
          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td style="font-family:var(--font-mono);color:#64748b">#${r.id}</td>
            <td style="font-weight:700">${r.name}</td>
            <td>${r.company}</td>
            <td style="font-family:var(--font-mono)">${r.amount.toLocaleString("ru-RU")} ₽</td>
            <td><span class="t4-badge ${sm.cls}">${sm.label}</span></td>
            <td>
              <div class="t4-act-cell">
                <div class="t4-icon-btn" data-act="edit" data-id="${r.id}">✏️</div>
                <div class="t4-icon-btn" data-act="del" data-id="${r.id}">🗑</div>
              </div>
            </td>
          `;
          tr.querySelector('[data-act="edit"]').addEventListener("click", () => {
            editModalRowId = r.id;
            render();
          });
          tr.querySelector('[data-act="del"]').addEventListener("click", () => {
            deleteModalRowId = r.id;
            render();
          });
          tbody.appendChild(tr);
        });

        // Footer report
        const repIn = app.querySelector("#t4ReportIn");
        repIn.addEventListener("input", () => {
          reportVal = repIn.value;
        });

        app.querySelector("#t4SubmitReport").addEventListener("click", () => {
          if (!ctx.isSubgoalDone("edit") || !ctx.isSubgoalDone("delete")) {
            ctx.recordMistake("Сначала обнови статус клиента и удали дубликат!");
            return;
          }
          const num = Number(repIn.value.replace(/[^\d]/g, ""));
          if (num === lateRemaining && repIn.value.trim() !== "") {
            ctx.completeSubgoal("report", `Отчёт принят (просроченных: ${lateRemaining})!`);
          } else {
            ctx.recordMistake(
              `Неверное число! Включи фильтр «Просрочен» (без поиска) и посмотри «Показано: N записей».`
            );
          }
        });

        // Edit Modal
        if (editModalRowId !== null) {
          const row = rows.find((x) => x.id === editModalRowId);
          if (row) {
            const modal = document.createElement("div");
            modal.className = "t1-card-modal";
            modal.innerHTML = `
              <div class="t1-card-dialog">
                <h3 style="font-size:18px">Редактирование #${row.id} — ${row.name}</h3>
                <label class="t1-form-label">
                  Статус сделки
                  <select id="t4StatusSel">
                    <option value="paid" ${row.status === "paid" ? "selected" : ""}>Оплачен</option>
                    <option value="work" ${row.status === "work" ? "selected" : ""}>В работе</option>
                    <option value="late" ${row.status === "late" ? "selected" : ""}>Просрочен</option>
                    <option value="dup" ${row.status === "dup" ? "selected" : ""}>Дубликат</option>
                  </select>
                </label>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
                  <button class="btn-secondary" id="t4EditCancel" type="button">Отмена</button>
                  <button class="btn-primary" id="t4EditSave" type="button">Сохранить</button>
                </div>
              </div>
            `;
            modal.querySelector("#t4EditCancel").addEventListener("click", () => {
              editModalRowId = null;
              render();
            });
            modal.querySelector("#t4EditSave").addEventListener("click", () => {
              const newSt = modal.querySelector("#t4StatusSel").value;
              row.status = newSt;
              editModalRowId = null;
              if (row.role === "edit-target" && newSt === "paid") {
                ctx.completeSubgoal("edit", `Статус «${row.name}» обновлён на Оплачен!`);
              } else if (row.role !== "edit-target") {
                ctx.recordMistake(`Изменён не тот клиент! Нужен ${editTarget.name}.`);
              } else {
                ctx.recordMistake("Нужно выбрать статус «Оплачен»!");
              }
              render();
            });
            app.appendChild(modal);
          }
        }

        // Delete Confirm Modal
        if (deleteModalRowId !== null) {
          const row = rows.find((x) => x.id === deleteModalRowId);
          if (row) {
            const modal = document.createElement("div");
            modal.className = "t1-card-modal";
            modal.innerHTML = `
              <div class="t1-card-dialog">
                <h3 style="font-size:18px;color:#b91c1c">Удалить запись #${row.id}?</h3>
                <p style="font-size:14px;color:#334155">Клиент: <strong>${row.name}</strong> (${STATUS_META[row.status].label}). Это действие нельзя отменить.</p>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
                  <button class="btn-secondary" id="t4DelCancel" type="button">Отмена</button>
                  <button class="btn-warn" id="t4DelConfirm" style="background:#dc2626" type="button">Удалить запись</button>
                </div>
              </div>
            `;
            modal.querySelector("#t4DelCancel").addEventListener("click", () => {
              deleteModalRowId = null;
              render();
            });
            modal.querySelector("#t4DelConfirm").addEventListener("click", () => {
              deleteModalRowId = null;
              if (row.role === "del-target") {
                const idx = rows.findIndex((x) => x.id === row.id);
                if (idx >= 0) rows.splice(idx, 1);
                ctx.completeSubgoal("delete", `Дубликат «${row.name}» удалён!`);
              } else {
                ctx.recordMistake(`Нельзя удалять «${row.name}»! Нужен дубликат ${delTarget.name}.`);
              }
              render();
            });
            app.appendChild(modal);
          }
        }

        // Messy floating chat widget in bottom-right
        if (!chatClosed) {
          const w = ctx.mountMessyChat(
            app,
            "Поддержка LeadGrid CRM",
            "Нужна выгрузка в 1С или настройка вебхуков? Менеджер уже онлайн!"
          );
          if (w) {
            w.querySelector(".mcw-close").addEventListener("click", () => {
              chatClosed = true;
              render();
            });
          }
        }
      }

      render();
    },
  });
})();
