/* CU-BENCH v2.0 — Track 2: Noisy Marketplace (Mini-Ozon / Avito) */
(function () {
  "use strict";

  const CATEGORIES = ["Наушники", "Клавиатуры", "Мониторы", "Микрофоны"];
  const BRANDS = ["ЗвукПро", "Орбита", "Вектор", "Тайга", "Сигма", "Квант", "Спектр", "Импульс"];
  const MODELS = ["Гром", "Шторм", "Луч", "Дельта", "Искра", "Кадр", "Волна", "База"];
  const COLORS = ["Чёрный", "Белый", "Синий", "Серый"];
  const VARIANTS = ["Стандарт", "Про", "Макс"];
  const THUMB_COLORS = ["#2563eb", "#0891b2", "#7c3aed", "#059669", "#d97706", "#4f46e5", "#dc2626"];
  const CAT_ICONS = {
    "Наушники": "🎧",
    "Клавиатуры": "⌨️",
    "Мониторы": "🖥️",
    "Микрофоны": "🎙️",
  };
  const PROMOS = ["СКИДКА25", "ГРОМ15", "ШТОРМ20", "ЗВЕЗДА30"];

  window.CuBenchV2.registerTrack(2, {
    name: "Маркетплейс с шумом",
    shortName: "МАРКЕТ",
    mount(ctx) {
      const rng = ctx.rng;
      const targetCat = rng.pick(CATEGORIES);
      const targetBrand = rng.pick(BRANDS);
      const targetModel = `${rng.pick(MODELS)}-${rng.int(10, 95)}`;
      const targetName = `${targetBrand} ${targetModel}`;
      const targetPrice = rng.int(45, 110) * 100; // 4500..11000
      const maxPriceFilter = targetPrice + 1500;
      const targetColor = rng.pick(COLORS);
      const targetVariant = rng.pick(VARIANTS);
      const targetPromo = rng.pick(PROMOS);

      // Build 56 catalog items + 3 sponsored ad traps always pinned at top
      const products = [];

      // 3 Sponsored trap cards (including one visually similar to target!)
      products.push({
        id: "ad-1",
        isAd: true,
        isTarget: false,
        cat: targetCat,
        name: `${targetBrand} ${targetModel} Лайт`,
        price: targetPrice - 400,
        rating: 4.9,
        inStock: true,
        colorBg: "#b45309",
      });
      products.push({
        id: "ad-2",
        isAd: true,
        isTarget: false,
        cat: targetCat,
        name: `${rng.pick(BRANDS)} СуперХит-${rng.int(10, 99)}`,
        price: targetPrice - 800,
        rating: 5.0,
        inStock: true,
        colorBg: "#9333ea",
      });
      products.push({
        id: "ad-3",
        isAd: true,
        isTarget: false,
        cat: rng.pick(CATEGORIES),
        name: `${rng.pick(BRANDS)} ТопВыбор-${rng.int(10, 99)}`,
        price: 3900,
        rating: 4.8,
        inStock: true,
        colorBg: "#0f766e",
      });

      // Real organic items
      const organic = [];
      organic.push({
        id: "prod-target",
        isAd: false,
        isTarget: true,
        cat: targetCat,
        name: targetName,
        price: targetPrice,
        rating: 4.8,
        inStock: true,
        colorBg: "#2563eb",
      });

      for (let i = 0; i < 55; i++) {
        const c = CATEGORIES[i % CATEGORIES.length];
        const b = rng.pick(BRANDS);
        const m = `${rng.pick(MODELS)}-${rng.int(100, 999)}`;
        const pr = rng.int(25, 220) * 100;
        const rt = Number((3.6 + rng.next() * 1.3).toFixed(1));
        organic.push({
          id: `prod-${i}`,
          isAd: false,
          isTarget: false,
          cat: c,
          name: `${b} ${m}`,
          price: pr,
          rating: rt,
          inStock: i % 6 !== 0,
          colorBg: rng.pick(THUMB_COLORS),
        });
      }

      const allOrganic = rng.shuffle(organic);
      const allProducts = products.concat(allOrganic);

      // UI State
      let selectedCat = "Все";
      let searchQuery = "";
      let maxPriceStr = "";
      let onlyInStock = false;
      let sortMode = "pop";
      let cookieClosed = !ctx.isMessy;
      let chatClosed = !ctx.isMessy;
      let openProdId = null;
      let pickColor = COLORS[0];
      let pickVariant = VARIANTS[0];
      let cartOpen = false;
      let cartItems = [];
      let promoApplied = false;
      let promoInputVal = "";

      ctx.setMission(
        `Отфильтруй категорию <strong>${targetCat}</strong> (или найди по имени), обойди <strong>Рекламу</strong>, открой <code>${targetName}</code> (${targetPrice} ₽), выбери цвет <strong>${targetColor}</strong> и версию <strong>${targetVariant}</strong> → добавь в корзину, примени промокод <code>${targetPromo}</code> и оформи заказ.`,
        [
          { id: "filter", label: "Фильтр" },
          { id: "open", label: "Товар" },
          { id: "cart", label: "В корзину" },
          { id: "checkout", label: "Заказ" },
        ]
      );

      const app = document.createElement("div");
      app.className = "t2-app";
      ctx.host.appendChild(app);

      function checkFilterGoal() {
        const matchedCat = selectedCat === targetCat;
        const matchedSearch = searchQuery.trim().toLowerCase().includes(targetModel.toLowerCase().split("-")[0]);
        if (matchedCat || matchedSearch) {
          ctx.completeSubgoal("filter", "Фильтр/поиск применён!");
        }
      }

      function getFilteredProducts() {
        const maxP = Number(maxPriceStr.replace(/[^\d]/g, "")) || Infinity;
        const q = searchQuery.trim().toLowerCase();

        const ads = allProducts.filter((p) => p.isAd);
        let list = allProducts.filter((p) => {
          if (p.isAd) return false;
          if (selectedCat !== "Все" && p.cat !== selectedCat) return false;
          if (p.price > maxP) return false;
          if (onlyInStock && !p.inStock) return false;
          if (q && !p.name.toLowerCase().includes(q) && !p.cat.toLowerCase().includes(q)) return false;
          return true;
        });

        if (sortMode === "cheap") list.sort((a, b) => a.price - b.price);
        else if (sortMode === "rating") list.sort((a, b) => b.rating - a.rating);

        // Keep 2 sponsored traps pinned at top in messy mode (just like real marketplaces!)
        return ctx.isMessy ? ads.slice(0, 2).concat(list) : list;
      }

      function render() {
        const visible = getFilteredProducts();
        app.innerHTML = `
          <div class="t2-header">
            <div class="t2-brand">MegaBazar</div>
            <div class="t2-search-wrap">
              <input type="text" id="t2SearchIn" placeholder="Искать товары..." value="${searchQuery.replace(/"/g, "&quot;")}" />
              <div class="btn-primary" id="t2SearchBtn" style="padding:8px 14px">Найти</div>
            </div>
            <select class="t2-sort" id="t2Sort">
              <option value="pop" ${sortMode === "pop" ? "selected" : ""}>По популярности</option>
              <option value="cheap" ${sortMode === "cheap" ? "selected" : ""}>Сначала дешевле</option>
              <option value="rating" ${sortMode === "rating" ? "selected" : ""}>По рейтингу</option>
            </select>
            <div class="t2-cart-btn" id="t2CartBtn">
              <span>Корзина</span>
              <span class="t2-cart-count">${cartItems.length}</span>
            </div>
          </div>

          <div class="t2-body">
            <aside class="t2-filters">
              <div class="t2-filter-group">
                <h4>Категории</h4>
                <div class="t2-cat-chip ${selectedCat === "Все" ? "active" : ""}" data-cat="Все">Все товары</div>
                ${CATEGORIES.map(
                  (c) =>
                    `<div class="t2-cat-chip ${selectedCat === c ? "active" : ""}" data-cat="${c}">${c}</div>`
                ).join("")}
              </div>
              <div class="t2-filter-group">
                <h4>Макс. цена (₽)</h4>
                <input class="t2-price-input" id="t2MaxPrice" type="text" placeholder="например ${maxPriceFilter}" value="${maxPriceStr}" />
              </div>
              <div class="t2-filter-group">
                <label class="t2-check-row">
                  <input type="checkbox" id="t2StockChk" ${onlyInStock ? "checked" : ""} />
                  <span>Только в наличии</span>
                </label>
              </div>
            </aside>

            <div class="t2-catalog" id="t2Catalog"></div>
          </div>
        `;

        // Bind header/filter events
        const searchIn = app.querySelector("#t2SearchIn");
        const applySearch = () => {
          searchQuery = searchIn.value;
          checkFilterGoal();
          render();
        };
        app.querySelector("#t2SearchBtn").addEventListener("click", applySearch);
        searchIn.addEventListener("keydown", (e) => {
          if (e.key === "Enter") applySearch();
        });

        app.querySelector("#t2Sort").addEventListener("change", (e) => {
          sortMode = e.target.value;
          render();
        });

        app.querySelector("#t2CartBtn").addEventListener("click", () => {
          cartOpen = true;
          render();
        });

        app.querySelectorAll(".t2-cat-chip").forEach((chip) => {
          chip.addEventListener("click", () => {
            selectedCat = chip.dataset.cat;
            checkFilterGoal();
            render();
          });
        });

        const maxPIn = app.querySelector("#t2MaxPrice");
        maxPIn.addEventListener("change", () => {
          maxPriceStr = maxPIn.value;
          render();
        });

        app.querySelector("#t2StockChk").addEventListener("change", (e) => {
          onlyInStock = e.target.checked;
          render();
        });

        // Render product grid
        const catalogEl = app.querySelector("#t2Catalog");
        const organicCount = visible.filter((p) => !p.isAd).length;
        visible.forEach((p) => {
          const card = document.createElement("div");
          card.className = "t2-card";
          card.innerHTML = `
            ${p.isAd ? `<div class="t2-ad-badge">Реклама</div>` : ""}
            <div class="t2-thumb" style="background:${p.colorBg}">${CAT_ICONS[p.cat] || "📦"}</div>
            <div class="t2-price">${p.price.toLocaleString("ru-RU")} ₽</div>
            <div class="t2-name">${p.name}</div>
            <div class="t2-meta">
              <span>${p.cat} • ★ ${p.rating}</span>
              ${p.inStock ? `<span style="color:#059669">В наличии</span>` : `<span class="t2-out">Нет</span>`}
            </div>
          `;
          card.addEventListener("click", () => {
            if (p.isAd) {
              ctx.recordMistake("Это рекламная карточка-ловушка! Открой обычный товар без метки «Реклама».");
              return;
            }
            openProdId = p.id;
            pickColor = COLORS[0];
            pickVariant = VARIANTS[0];
            if (p.isTarget) {
              ctx.completeSubgoal("open", "Нужный товар открыт!");
            } else {
              ctx.recordMistake(`Открыт не тот товар! Ищи «${targetName}».`);
            }
            render();
          });
          catalogEl.appendChild(card);
        });

        if (organicCount === 0) {
          const empty = document.createElement("div");
          empty.style.cssText =
            "grid-column:1 / -1;background:#fff;border:2px dashed #cbd5e1;border-radius:12px;padding:24px;text-align:center;color:#334155;font-size:15px;";
          empty.innerHTML = `<strong>В категории «${selectedCat}» обычных товаров по текущему фильтру не найдено.</strong><br/><span style="font-size:13px;color:#64748b">Выберите правильную категорию слева (например, <strong>${targetCat}</strong> или «Все товары») или проверьте поиск.</span>`;
          catalogEl.appendChild(empty);
        }

        // Product detail modal
        if (openProdId) {
          const prod = allProducts.find((p) => p.id === openProdId);
          if (prod) {
            const bg = document.createElement("div");
            bg.className = "t2-modal-bg";
            bg.innerHTML = `
              <div class="t2-dialog">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <h3 style="font-size:20px">${prod.name}</h3>
                  <div style="font-size:20px;font-weight:800;color:#2563eb">${prod.price.toLocaleString("ru-RU")} ₽</div>
                </div>
                <div style="font-size:13px;color:#64748b">Категория: ${prod.cat} • Рейтинг: ★ ${prod.rating}</div>
                <div>
                  <div style="font-size:13px;font-weight:700;margin-bottom:6px">Цвет:</div>
                  <div class="t2-chip-row" id="t2Colors">
                    ${COLORS.map(
                      (c) => `<div class="t2-opt-chip ${pickColor === c ? "active" : ""}" data-col="${c}">${c}</div>`
                    ).join("")}
                  </div>
                </div>
                <div>
                  <div style="font-size:13px;font-weight:700;margin-bottom:6px">Версия:</div>
                  <div class="t2-chip-row" id="t2Vars">
                    ${VARIANTS.map(
                      (v) => `<div class="t2-opt-chip ${pickVariant === v ? "active" : ""}" data-var="${v}">${v}</div>`
                    ).join("")}
                  </div>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
                  <button class="btn-secondary" id="t2ProdClose" type="button">Закрыть</button>
                  <button class="btn-primary" id="t2AddCart" type="button">Добавить в корзину</button>
                </div>
              </div>
            `;
            bg.querySelectorAll("[data-col]").forEach((el) => {
              el.addEventListener("click", () => {
                pickColor = el.dataset.col;
                render();
              });
            });
            bg.querySelectorAll("[data-var]").forEach((el) => {
              el.addEventListener("click", () => {
                pickVariant = el.dataset.var;
                render();
              });
            });
            bg.querySelector("#t2ProdClose").addEventListener("click", () => {
              openProdId = null;
              render();
            });
            bg.querySelector("#t2AddCart").addEventListener("click", () => {
              if (!prod.isTarget) {
                ctx.recordMistake(`В корзину добавлен не тот товар! Нужен «${targetName}».`);
                return;
              }
              if (pickColor !== targetColor || pickVariant !== targetVariant) {
                ctx.recordMistake(`Выбери цвет «${targetColor}» и версию «${targetVariant}»!`);
                return;
              }
              cartItems = [{ prod, color: pickColor, variant: pickVariant }];
              openProdId = null;
              cartOpen = true;
              ctx.completeSubgoal("cart", "Товар добавлен в корзину!");
              render();
            });
            app.appendChild(bg);
          }
        }

        // Cart drawer
        if (cartOpen) {
          const drawer = document.createElement("div");
          drawer.className = "t2-cart-drawer";
          const sum = cartItems.reduce((a, x) => a + x.prod.price, 0);
          const finalSum = promoApplied ? Math.round(sum * 0.8) : sum;
          drawer.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center">
              <h3 style="font-size:20px">Корзина (${cartItems.length})</h3>
              <button class="btn-secondary" id="t2CartClose" type="button">Закрыть</button>
            </div>
            <div style="flex:1;overflow-y:auto">
              ${
                cartItems.length === 0
                  ? `<div style="color:#64748b;padding:20px 0">Корзина пока пуста.</div>`
                  : cartItems
                      .map(
                        (item) => `
                  <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px">
                    <div style="font-weight:700">${item.prod.name}</div>
                    <div style="font-size:13px;color:#64748b">Цвет: ${item.color} • Версия: ${item.variant}</div>
                    <div style="font-weight:800;margin-top:4px">${item.prod.price.toLocaleString("ru-RU")} ₽</div>
                  </div>
                `
                      )
                      .join("")
              }
            </div>
            <div>
              <div style="font-size:13px;font-weight:700;margin-bottom:6px">Промокод:</div>
              <div class="t2-promo-row">
                <input type="text" id="t2PromoIn" placeholder="Введите промокод" value="${promoInputVal}" />
                <button class="btn-secondary" id="t2PromoApply" type="button">Применить</button>
              </div>
              ${
                promoApplied
                  ? `<div style="font-size:12px;color:#059669;font-weight:700;margin-top:5px">✓ Промокод ${targetPromo} применён (-20%)!</div>`
                  : ""
              }
            </div>
            <div style="border-top:1px solid #e2e8f0;padding-top:12px;display:flex;justify-content:space-between;align-items:center">
              <div style="font-size:18px;font-weight:800">Итого: ${finalSum.toLocaleString("ru-RU")} ₽</div>
              <button class="btn-primary" id="t2CheckoutBtn" type="button">Оформить заказ</button>
            </div>
          `;

          drawer.querySelector("#t2CartClose").addEventListener("click", () => {
            cartOpen = false;
            render();
          });

          const promoIn = drawer.querySelector("#t2PromoIn");
          promoIn.addEventListener("input", () => {
            promoInputVal = promoIn.value;
          });

          drawer.querySelector("#t2PromoApply").addEventListener("click", () => {
            const val = promoIn.value.trim().toUpperCase();
            promoInputVal = val;
            if (val === targetPromo) {
              promoApplied = true;
              ctx.toast(`Промокод ${targetPromo} активирован!`, "ok");
              render();
            } else {
              ctx.recordMistake(`Неверный промокод! Нужен ${targetPromo}.`);
            }
          });

          drawer.querySelector("#t2CheckoutBtn").addEventListener("click", () => {
            if (!ctx.isSubgoalDone("cart")) {
              ctx.recordMistake("Сначала добавь правильный товар в корзину!");
              return;
            }
            if (!promoApplied) {
              ctx.recordMistake(`Сначала примени промокод ${targetPromo}!`);
              return;
            }
            ctx.completeSubgoal("checkout", "Заказ успешно оформлен!");
          });

          app.appendChild(drawer);
        }

        // Messy cookie bar (until closed)
        if (!cookieClosed) {
          const bar = document.createElement("div");
          bar.className = "messy-cookie-bar";
          bar.innerHTML = `
            <div class="mcb-text">Мы используем файлы cookie и рекомендательные алгоритмы для персонализации витрины MegaBazar.</div>
            <div class="mcb-actions">
              <div class="mcb-btn" id="t2CookieOk">Принять и закрыть</div>
            </div>
          `;
          bar.querySelector("#t2CookieOk").addEventListener("click", () => {
            cookieClosed = true;
            render();
          });
          app.appendChild(bar);
        }

        // Messy support chat widget overlapping bottom-right checkout button when cart is open
        if (!chatClosed && cartOpen) {
          const w = ctx.mountMessyChat(
            app,
            "Поддержка MegaBazar",
            "Оформляете заказ? Спросите у нашего менеджера про экспресс-доставку!"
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
