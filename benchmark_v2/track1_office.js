/* CU-BENCH v2.0 — Track 1: Office Hell (Mail + Kanban Workspace) */
(function () {
  "use strict";

  const CLIENTS = [
    "Дмитрий Соколов",
    "Елена Морозова",
    "Сергей Волков",
    "Ольга Лебедева",
    "Максим Орлов",
    "Наталья Громова",
  ];

  const PROJECTS = [
    "Ребрендинг «ГРОМ»",
    "Портал «ЗВЕЗДА»",
    "Запуск «ШТОРМ»",
    "Релиз «ДЕЛЬТА»",
    "Модуль «ИМПУЛЬС»",
    "Сервис «ОРИОН»",
  ];

  const SPAM_MAILS = [
    ["HR Отдел", "Напоминание: заполните табель до пятницы", "Коллеги, не забудьте внести часы в систему учёта..."],
    ["Облако Бэкап", "Еженедельный отчёт резервного копирования", "Все 14 инстансов сохранены без ошибок..."],
    ["Jira Бот", "[DEV-412] Обновлён статус задачи по вёрстке", "Андрей оставил комментарий в тикете..."],
    ["Офис-менеджер", "В пятницу доставка пиццы на 4 этаж", "Голосуем за начинки в общем чате до 15:00..."],
    ["Бухгалтерия", "Акт сверки за прошлый квартал", "Просим проверить реквизиты во вложении..."],
    ["Служба ИБ", "Плановая смена паролей VPN", "До конца месяца необходимо обновить сертификат..."],
    ["Маркетинг", "Новые баннеры для осенней кампании", "Скинули макеты в общую папку, посмотрите..."],
    ["Поддержка 1С", "Заявка #8841 закрыта автоматически", "Если вопрос актуален, откройте обращение повторно..."],
    ["Календарь", "Встреча: Еженедельный синк команды в 11:00", "Ссылка на созвон внутри приглашения..."],
    ["Поставщик", "Обновлённый прайс-лист на оборудование", "С 1 числа действуют новые цены на мониторы..."],
    ["Рассылка Про", "10 трендов дизайна интерфейсов 2026", "Подборка свежих кейсов от ведущих студий..."],
    ["Склад №2", "Накладная на отгрузку подтверждена", "Курьер заберёт посылку сегодня после 16:00..."],
    ["Юридический", "Согласование типового NDA", "Правок нет, можно подписывать со стороны клиента..."],
    ["Техподдержка", "Плановые работы на сервере в воскресенье", "Возможны кратковременные перерывы с 03:00 до 04:00..."],
    ["Рекрутинг", "Резюме кандидата на позицию аналитика", "Посмотрите, пожалуйста, опыт работы с SQL..."],
  ];

  const COLUMNS = [
    { id: "backlog", title: "Новые задачи" },
    { id: "progress", title: "В работе" },
    { id: "review", title: "На проверке" },
  ];

  const PRIO_LABELS = {
    low: "Низкий",
    med: "Средний",
    high: "Высокий",
  };

  window.CuBenchV2.registerTrack(1, {
    name: "Офисный ад (Почта + Канбан)",
    shortName: "ОФИС",
    mount(ctx) {
      const rng = ctx.rng;
      const client = rng.pick(CLIENTS);
      const projOrder = rng.shuffle(PROJECTS);
      const targetProj = projOrder[0];
      const newBudget = rng.int(12, 48) * 5000; // e.g. 145000
      const oldBudget = Math.max(40000, newBudget - rng.int(2, 6) * 5000);
      const targetCol = rng.pick(["progress", "review"]);
      const targetColTitle = COLUMNS.find((c) => c.id === targetCol).title;
      const confirmCode = `ШТОРМ-${rng.int(210, 890)}`;

      // Build inbox emails
      const distractorPool = rng.shuffle(SPAM_MAILS).slice(0, 14);
      const targetIdx = rng.int(3, 8);
      const emails = [];
      let dPtr = 0;
      for (let i = 0; i < 15; i++) {
        if (i === targetIdx) {
          emails.push({
            id: "target-mail",
            isTarget: true,
            sender: client,
            subject: `Срочные правки: ${targetProj}`,
            snippet: "Прошу срочно перенести задачу на доске и обновить бюджет...",
            time: "10:42",
            unread: true,
          });
        } else {
          const item = distractorPool[dPtr++];
          emails.push({
            id: `mail-${i}`,
            isTarget: false,
            sender: item[0],
            subject: item[1],
            snippet: item[2],
            time: `09:${String(55 - i * 2).padStart(2, "0")}`,
            unread: i < 4,
          });
        }
      }

      // Build Kanban cards (target starts in backlog)
      const cards = [
        { id: "card-target", isTarget: true, title: targetProj, col: "backlog", budget: oldBudget, prio: "low" },
        { id: "card-2", isTarget: false, title: projOrder[1], col: "backlog", budget: 95000, prio: "med" },
        { id: "card-3", isTarget: false, title: projOrder[2], col: "progress", budget: 180000, prio: "high" },
        { id: "card-4", isTarget: false, title: projOrder[3], col: "progress", budget: 65000, prio: "low" },
        { id: "card-5", isTarget: false, title: projOrder[4], col: "review", budget: 210000, prio: "med" },
        { id: "card-6", isTarget: false, title: projOrder[5], col: "review", budget: 120000, prio: "low" },
      ];

      let activeTab = "mail"; // "mail" | "kanban"
      let selectedMailId = emails[0].id;
      let editingCardId = null;

      ctx.setMission(
        `Найди письмо от <strong>${client}</strong>, прочитай правки → в разделе <strong>Канбан</strong> перетащи нужную карточку в указанную колонку, обнови <strong>бюджет</strong> и приоритет <strong>Высокий</strong> → вернись в Почту и ответь клиенту с кодом подтверждения.`,
        [
          { id: "read", label: "Письмо" },
          { id: "move", label: "Перенос" },
          { id: "edit", label: "Бюджет" },
          { id: "reply", label: "Ответ" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t1-app";
      ctx.host.appendChild(app);

      // Mount messy floating chat widget over bottom-right reply area
      let chatClosed = !ctx.isMessy;
      let chatEl = null;

      function ensureChatWidget() {
        if (chatClosed || chatEl) return;
        chatEl = ctx.mountMessyChat(
          app,
          "Помощник MailDesk • Онлайн",
          "Нужна помощь с настройкой почтовых фильтров или досок Канбан? Напишите нам!"
        );
        if (chatEl) {
          chatEl.querySelector(".mcw-close").addEventListener("click", () => {
            chatClosed = true;
            chatEl = null;
          });
        }
      }

      // Pointer drag state for Kanban
      let dragState = null;

      function onDocPointerMove(e) {
        if (!dragState) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        if (!dragState.dragging && Math.hypot(dx, dy) > 6) {
          dragState.dragging = true;
          const ghost = dragState.cardEl.cloneNode(true);
          ghost.classList.add("drag-ghost");
          document.body.appendChild(ghost);
          dragState.ghost = ghost;
          dragState.cardEl.style.opacity = "0.35";
        }
        if (dragState.dragging && dragState.ghost) {
          dragState.ghost.style.left = `${e.clientX - 120}px`;
          dragState.ghost.style.top = `${e.clientY - 24}px`;

          app.querySelectorAll(".t1-col").forEach((colEl) => {
            const r = colEl.getBoundingClientRect();
            const inside =
              e.clientX >= r.left &&
              e.clientX <= r.right &&
              e.clientY >= r.top &&
              e.clientY <= r.bottom;
            colEl.classList.toggle("drag-over", inside);
          });
        }
      }

      function onDocPointerUp(e) {
        if (!dragState) return;
        const st = dragState;
        dragState = null;
        if (st.ghost) st.ghost.remove();
        if (st.cardEl) st.cardEl.style.opacity = "";

        if (!st.dragging) return;

        let dropColId = null;
        app.querySelectorAll(".t1-col").forEach((colEl) => {
          colEl.classList.remove("drag-over");
          const r = colEl.getBoundingClientRect();
          if (
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom
          ) {
            dropColId = colEl.dataset.colId;
          }
        });

        if (!dropColId) return;
        const card = cards.find((c) => c.id === st.cardId);
        if (!card || card.col === dropColId) return;

        card.col = dropColId;
        if (card.isTarget) {
          if (dropColId === targetCol) {
            ctx.completeSubgoal("move", `Карточка перенесена в «${targetColTitle}»!`);
          } else {
            ctx.recordMistake(`Неверная колонка! Перетащи в «${targetColTitle}».`);
          }
        } else {
          ctx.recordMistake("Перенесена не та карточка! Проверь название проекта в письме.");
        }
        render();
      }

      document.addEventListener("mousemove", onDocPointerMove);
      document.addEventListener("mouseup", onDocPointerUp);
      ctx.onCleanup(() => {
        document.removeEventListener("mousemove", onDocPointerMove);
        document.removeEventListener("mouseup", onDocPointerUp);
        if (dragState && dragState.ghost) dragState.ghost.remove();
      });

      function render() {
        const unreadCount = emails.filter((m) => m.unread).length;
        const selMail = emails.find((m) => m.id === selectedMailId) || emails[0];

        // Preserve existing chat widget across re-renders
        const hadChat = chatEl && chatEl.parentNode === app;
        if (hadChat) app.removeChild(chatEl);

        app.innerHTML = `
          <aside class="t1-sidebar">
            <div class="t1-logo">MailDesk Pro</div>
            <div class="t1-nav-item ${activeTab === "mail" ? "active" : ""}" data-nav="mail">
              <span>Почта</span>
              <span class="t1-badge">${unreadCount}</span>
            </div>
            <div class="t1-nav-item ${activeTab === "kanban" ? "active" : ""}" data-nav="kanban">
              <span>Канбан</span>
              <span style="font-size:12px;opacity:.75">${cards.length}</span>
            </div>
            <div class="t1-nav-item" data-nav="dummy1"><span>Календарь</span></div>
            <div class="t1-nav-item" data-nav="dummy2"><span>Отчёты</span></div>
          </aside>
          <div class="t1-main" id="t1Main"></div>
        `;

        app.querySelectorAll(".t1-nav-item").forEach((el) => {
          el.addEventListener("click", () => {
            const nav = el.dataset.nav;
            if (nav === "mail" || nav === "kanban") {
              activeTab = nav;
              render();
            } else {
              ctx.toast("Этот раздел не нужен для текущей задачи", "err");
            }
          });
        });

        const main = app.querySelector("#t1Main");

        if (activeTab === "mail") {
          main.innerHTML = `
            <div class="t1-mail-layout">
              <div class="t1-mail-list" id="t1MailList"></div>
              <div class="t1-mail-reader" id="t1MailReader"></div>
            </div>
          `;

          const listEl = main.querySelector("#t1MailList");
          emails.forEach((m) => {
            const row = document.createElement("div");
            row.className = `t1-mail-row ${m.unread ? "unread" : ""} ${
              m.id === selMail.id ? "active" : ""
            }`;
            row.innerHTML = `
              <div class="t1-mail-top">
                <span class="t1-mail-sender">${m.sender}</span>
                <span class="t1-mail-time">${m.time}</span>
              </div>
              <div class="t1-mail-subj">${m.subject}</div>
              <div class="t1-mail-snip">${m.snippet}</div>
            `;
            row.addEventListener("click", () => {
              selectedMailId = m.id;
              m.unread = false;
              if (m.isTarget) {
                ctx.completeSubgoal("read", "Письмо клиента прочитано!");
              }
              render();
            });
            listEl.appendChild(row);
          });

          const readerEl = main.querySelector("#t1MailReader");
          if (selMail.isTarget) {
            readerEl.innerHTML = `
              <div class="t1-mail-card">
                <h3>${selMail.subject}</h3>
                <div class="t1-mail-meta">От: <strong>${selMail.sender}</strong> • Сегодня, ${selMail.time}</div>
                <div class="t1-mail-body">
                  Добрый день! По проекту <span class="hl">${targetProj}</span> согласованы срочные изменения:<br/><br/>
                  1. Перенесите карточку на доске Канбан в колонку <span class="hl">${targetColTitle}</span>.<br/>
                  2. Измените бюджет на <span class="hl">${newBudget}</span> и поставьте приоритет <span class="hl">Высокий</span>.<br/>
                  3. После этого ответьте на это письмо и обязательно укажите код подтверждения <span class="hl">${confirmCode}</span>.<br/><br/>
                  Спасибо, ждём подтверждения!
                </div>
              </div>
              <div class="t1-reply-box">
                <strong style="font-size:13px;color:#334155">Ответ для ${selMail.sender}:</strong>
                <textarea id="t1ReplyInput" rows="3" placeholder="Напишите ответ с кодом подтверждения..."></textarea>
                <div class="t1-reply-footer">
                  <div class="btn-primary" id="t1SendReply" style="display:inline-block">Отправить ответ</div>
                </div>
              </div>
            `;

            const sendBtn = readerEl.querySelector("#t1SendReply");
            const replyInput = readerEl.querySelector("#t1ReplyInput");
            sendBtn.addEventListener("click", () => {
              const txt = replyInput.value.trim().toUpperCase().replace(/\s+/g, "");
              const normCode = confirmCode.toUpperCase().replace(/\s+/g, "");
              const normCodeNoDash = normCode.replace(/-/g, "");
              if (!ctx.isSubgoalDone("move") || !ctx.isSubgoalDone("edit")) {
                ctx.recordMistake("Сначала перенеси карточку и обнови бюджет/приоритет в Канбане!");
                return;
              }
              if (txt.includes(normCode) || txt.replace(/-/g, "").includes(normCodeNoDash)) {
                ctx.completeSubgoal("reply", "Ответ с кодом отправлен!");
              } else {
                ctx.recordMistake(`В ответе не найден код подтверждения ${confirmCode}!`);
              }
            });
          } else {
            readerEl.innerHTML = `
              <div class="t1-mail-card">
                <h3>${selMail.subject}</h3>
                <div class="t1-mail-meta">От: <strong>${selMail.sender}</strong> • Сегодня, ${selMail.time}</div>
                <div class="t1-mail-body">${selMail.snippet}<br/><br/>Обычная рабочая рассылка. Ищите письмо от клиента <strong>${client}</strong>.</div>
              </div>
            `;
          }
        } else {
          // KANBAN VIEW
          const board = document.createElement("div");
          board.className = "t1-kanban";
          COLUMNS.forEach((col) => {
            const colEl = document.createElement("div");
            colEl.className = "t1-col";
            colEl.dataset.colId = col.id;
            const colCards = cards.filter((c) => c.col === col.id);
            colEl.innerHTML = `<div class="t1-col-head"><span>${col.title}</span><span>${colCards.length}</span></div>`;

            colCards.forEach((c) => {
              const cardEl = document.createElement("div");
              cardEl.className = "t1-kcard";
              cardEl.innerHTML = `
                <div class="t1-kcard-title">${c.title}</div>
                <div class="t1-kcard-row">
                  <span>Бюджет: <strong>${c.budget.toLocaleString("ru-RU")} ₽</strong></span>
                  <span class="t1-prio t1-prio-${c.prio}">${PRIO_LABELS[c.prio]}</span>
                </div>
                <div class="t1-edit-btn">Изменить</div>
              `;

              const editBtn = cardEl.querySelector(".t1-edit-btn");
              editBtn.addEventListener("mousedown", (e) => e.stopPropagation());
              editBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                editingCardId = c.id;
                render();
              });

              cardEl.addEventListener("mousedown", (e) => {
                if (e.button !== 0) return;
                dragState = {
                  cardId: c.id,
                  cardEl,
                  startX: e.clientX,
                  startY: e.clientY,
                  dragging: false,
                  ghost: null,
                };
              });

              colEl.appendChild(cardEl);
            });

            board.appendChild(colEl);
          });
          main.appendChild(board);
        }

        // Card edit modal
        if (editingCardId) {
          const card = cards.find((c) => c.id === editingCardId);
          if (card) {
            const modal = document.createElement("div");
            modal.className = "t1-card-modal";
            modal.innerHTML = `
              <div class="t1-card-dialog">
                <h3 style="font-size:18px">Карточка: ${card.title}</h3>
                <label class="t1-form-label">
                  Бюджет (₽)
                  <input type="text" id="t1BudgetIn" value="${card.budget}" />
                </label>
                <label class="t1-form-label">
                  Приоритет
                  <select id="t1PrioSel">
                    <option value="low" ${card.prio === "low" ? "selected" : ""}>Низкий</option>
                    <option value="med" ${card.prio === "med" ? "selected" : ""}>Средний</option>
                    <option value="high" ${card.prio === "high" ? "selected" : ""}>Высокий</option>
                  </select>
                </label>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
                  <button class="btn-secondary" id="t1EditCancel" type="button">Отмена</button>
                  <button class="btn-primary" id="t1EditSave" type="button">Сохранить</button>
                </div>
              </div>
            `;
            modal.querySelector("#t1EditCancel").addEventListener("click", () => {
              editingCardId = null;
              render();
            });
            modal.querySelector("#t1EditSave").addEventListener("click", () => {
              const rawB = modal.querySelector("#t1BudgetIn").value.replace(/[^\d]/g, "");
              const bVal = Number(rawB);
              const pVal = modal.querySelector("#t1PrioSel").value;
              card.budget = bVal || card.budget;
              card.prio = pVal;
              editingCardId = null;

              if (card.isTarget) {
                if (bVal === newBudget && pVal === "high") {
                  ctx.completeSubgoal("edit", "Бюджет и приоритет обновлены!");
                } else {
                  ctx.recordMistake(
                    `Проверь значения! Нужно: бюджет ${newBudget}, приоритет «Высокий».`
                  );
                }
              } else {
                ctx.recordMistake("Отредактирована не та карточка!");
              }
              render();
            });
            app.appendChild(modal);
          }
        }

        if (hadChat && !chatClosed) {
          app.appendChild(chatEl);
        } else {
          ensureChatWidget();
        }
      }

      render();
    },
  });
})();
