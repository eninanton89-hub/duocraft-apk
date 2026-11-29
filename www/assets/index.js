(() => {
  const WEATHER_TYPES = ["clear", "fog", "rain", "storm"];
  const WEATHER_LABELS = {
    clear: "Ясно",
    fog: "Туман",
    rain: "Дождь",
    storm: "Гроза"
  };
  const MAIN_NPCS = [
    "Дамиан Вальден",
    "Дариан Рэйвен",
    "Элиан Вейн",
    "Люциан Морт",
    "Дамиэль"
  ];

  // Определяем базовый URL папки расширения, если загружено в SillyTavern
  const scriptSrc = document.currentScript?.src || "";
  const extensionBaseUrl = scriptSrc ? scriptSrc.replace(/\/js\/index\.js(?:\?.*)?$/, "/") : "";

  function resolveAssetPath(relPath) {
    if (!relPath) return "";
    if (/^(https?:|data:|blob:|\/)/i.test(relPath)) return relPath;
    return extensionBaseUrl ? `${extensionBaseUrl}${relPath.replace(/^\.\//, "")}` : relPath;
  }

  const gameState = {
    year: 1240,
    month: 7,
    day: 14,
    timeMinutes: 13 * 60,
    weather: "clear",
    location: "KVAELIS_GATE",
    coins: 50,
    inventory: [],
    aiItemsThisScene: 0,
    postCount: 0,
    sceneText: "",
    relations: {}
  };

  MAIN_NPCS.forEach((name) => {
    gameState.relations[name] = {
      general: 0,
      romance: 0,
      trust: 0,
      hostility: 0,
      lastDelta: 0,
      lastReason: "нейтралитет"
    };
  });

  if (typeof LOCATIONS !== "undefined" && LOCATIONS[gameState.location]) {
    LOCATIONS[gameState.location].visited = true;
  }

  let activePanel = null;

  function buildStageMarkup() {
    if (document.getElementById("gvnStage")) return document.getElementById("gvnStage");

    const host =
      document.querySelector("#chat") ||
      document.querySelector("#sheld") ||
      document.body;

    const stage = document.createElement("div");
    stage.id = "gvnStage";
    stage.className = "gvn-stage";
    stage.innerHTML = `
      <img id="gvnBg" class="gvn-bg" alt="" />
      <div id="gvnWeatherLayer" class="gvn-weather-layer"></div>

      <div class="gvn-hud-top">
        <div class="gvn-badge gvn-loc-title" id="gvnLocTitle">???</div>
        <div class="gvn-badge" id="gvnMeta">14 июля 1240 г., 13:00 · день · Ясно</div>
      </div>

      <div class="gvn-controls-row">
        <button type="button" class="gvn-btn" id="gvnBtnMove">Карта</button>
        <button type="button" class="gvn-btn" id="gvnBtnInv">Рюкзак</button>
        <button type="button" class="gvn-btn" id="gvnBtnMemory">Память / Связи</button>
        <button type="button" class="gvn-btn" id="gvnBtnWeather">Погода</button>
        <button type="button" class="gvn-btn" id="gvnBtnTime">+3ч</button>
      </div>

      <div class="gvn-popup" id="gvnPopup"></div>

      <div class="gvn-panel" id="gvnMovePanel">
        <div class="gvn-panel-header"><span>Ближайшие переходы</span></div>
        <div id="gvnMoveList"></div>
      </div>

      <div class="gvn-panel" id="gvnInvPanel">
        <div class="gvn-panel-header">
          <span>Рюкзак</span>
          <span id="gvnInvCoins">Монеты: 0</span>
        </div>
        <div id="gvnInvList"></div>
      </div>

      <div class="gvn-panel" id="gvnMemPanel">
        <div class="gvn-panel-header">
          <span>Архивариус и связи</span>
          <button type="button" class="gvn-btn" id="gvnBtnSummaryNow">Сводка сейчас</button>
        </div>
        <div class="gvn-log-box" id="gvnMemContent"></div>
      </div>

      <div class="gvn-textbox">
        <div class="gvn-speaker">
          <span id="gvnSpeaker">Сцена</span>
          <span class="gvn-post-counter" id="gvnPostCounter">Постов: 0</span>
        </div>
        <div class="gvn-dialogue" id="gvnDialogue"></div>
      </div>
    `;

    if (host === document.querySelector("#chat") && host.parentNode) {
      host.parentNode.insertBefore(stage, host);
    } else {
      host.prepend(stage);
    }
    return stage;
  }

  function showPopup(text) {
    const popup = document.getElementById("gvnPopup");
    if (!popup || !text) return;
    popup.textContent = text;
    popup.classList.add("visible");
  }

  function togglePanel(name) {
    const movePanel = document.getElementById("gvnMovePanel");
    const invPanel = document.getElementById("gvnInvPanel");
    const memPanel = document.getElementById("gvnMemPanel");

    activePanel = activePanel === name ? null : name;

    if (movePanel) movePanel.classList.toggle("open", activePanel === "move");
    if (invPanel) invPanel.classList.toggle("open", activePanel === "inv");
    if (memPanel) memPanel.classList.toggle("open", activePanel === "mem");

    if (activePanel === "move") renderMovePanel();
    if (activePanel === "inv") renderInventoryPanel();
    if (activePanel === "mem") renderMemoryPanel();
  }

  function renderMovePanel() {
    const container = document.getElementById("gvnMoveList");
    if (!container) return;

    const nearby = typeof getNearbyLocations === "function" ? getNearbyLocations(gameState.location) : [];
    container.innerHTML = "";

    if (!nearby.length) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "gvn-badge";
      emptyEl.textContent = "Рядом нет доступных переходов.";
      container.appendChild(emptyEl);
      return;
    }

    nearby.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gvn-move-item";

      const labelSpan = document.createElement("span");
      labelSpan.textContent = item.label;

      const minSpan = document.createElement("span");
      minSpan.textContent = `${item.minutes} мин`;

      btn.appendChild(labelSpan);
      btn.appendChild(minSpan);

      btn.addEventListener("click", () => {
        const res = typeof moveToLocation === "function"
          ? moveToLocation(gameState, item.id)
          : { ok: false, message: "Переход недоступен." };
        if (!res.ok) {
          showPopup(res.message);
          return;
        }
        resetSceneItemCounter(gameState);
        gameState.sceneText = "";
        activePanel = null;
        document.getElementById("gvnMovePanel")?.classList.remove("open");
        showPopup(res.popupText);
        renderScene();
      });
      container.appendChild(btn);
    });
  }

  function renderInventoryPanel() {
    const list = document.getElementById("gvnInvList");
    const coinsEl = document.getElementById("gvnInvCoins");
    if (coinsEl) coinsEl.textContent = `Монеты: ${gameState.coins}`;
    if (!list) return;

    list.innerHTML = "";
    if (!Array.isArray(gameState.inventory) || !gameState.inventory.length) {
      const emptyEl = document.createElement("div");
      emptyEl.style.cssText = "font-size:11px;color:#b8b4ac;";
      emptyEl.textContent = "Рюкзак пуст.";
      list.appendChild(emptyEl);
      return;
    }

    gameState.inventory.forEach((item) => {
      const row = document.createElement("div");
      row.style.cssText = "padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;";
      row.textContent = `${item.name} ×${item.count} — ${item.description}`;
      list.appendChild(row);
    });
  }

  function buildSummaryDraft() {
    const loc = (typeof LOCATIONS !== "undefined") ? LOCATIONS[gameState.location] : null;
    const placeName = loc ? loc.name : "Неизвестная точка";
    const dt = typeof formatFullDateTime === "function" ? formatFullDateTime(gameState) : "";
    const weatherLabel = WEATHER_LABELS[gameState.weather] || "Ясно";
    const itemsText = gameState.inventory.length
      ? gameState.inventory.map((i) => `${i.name} (×${i.count})`).join(", ")
      : "пусто";

    return [
      `Сводка архивариуса (постов: ${gameState.postCount}):`,
      `• Место и время: ${placeName}, ${dt}, погода — ${weatherLabel}.`,
      `• Рюкзак и монеты: ${gameState.coins} монет; вещи — ${itemsText}.`,
      `• Фиксируй ключевые решения, союзы/конфликты, тайны и временные скачки.`,
      `можно копировать. кратко, но с деталями. Сохрани это в память`
    ].join("\n");
  }

  function renderMemoryPanel(customText = "") {
    const box = document.getElementById("gvnMemContent");
    if (!box) return;
    if (customText) {
      box.textContent = customText;
      return;
    }
    const relLines = MAIN_NPCS.map((name) => {
      const r = gameState.relations[name] || { general: 0, romance: 0, trust: 0, hostility: 0, lastDelta: 0, lastReason: "" };
      const d = r.lastDelta > 0 ? `+${r.lastDelta}` : String(r.lastDelta || 0);
      return `${name}: общее ${r.general}/100 | романтика ${r.romance}/100 | доверие ${r.trust}/100 | враждебность ${r.hostility}/100 (${d}: ${r.lastReason})`;
    });
    box.textContent = [`Постов: ${gameState.postCount}`, "", "Связи (-100..+100):", ...relLines].join("\n");
  }

  function cycleWeather() {
    const idx = WEATHER_TYPES.indexOf(gameState.weather);
    gameState.weather = WEATHER_TYPES[(idx + 1) % WEATHER_TYPES.length];
    renderScene();
  }

  function advanceDemoTime(minutes = 180) {
    if (typeof advanceTime === "function") advanceTime(gameState, minutes);
    renderScene();
  }

  function renderScene() {
    const loc = (typeof LOCATIONS !== "undefined") ? LOCATIONS[gameState.location] : null;
    const visual = (typeof getLocationVisualState === "function")
      ? getLocationVisualState(gameState, gameState.location)
      : {
          bg: loc?.bg || "",
          environment: loc?.environment || "outdoor",
          phase: "день",
          weather: gameState.weather || "clear",
          cssFilter: "brightness(1) contrast(1) saturate(1)"
        };
    const phase = typeof getTimePhase === "function" ? getTimePhase(gameState.timeMinutes) : "день";

    const bgEl = document.getElementById("gvnBg");
    const weatherLayer = document.getElementById("gvnWeatherLayer");
    const locTitleEl = document.getElementById("gvnLocTitle");
    const metaEl = document.getElementById("gvnMeta");
    const speakerEl = document.getElementById("gvnSpeaker");
    const postCounterEl = document.getElementById("gvnPostCounter");
    const dialogueEl = document.getElementById("gvnDialogue");

    if (bgEl) {
      const resolvedBg = resolveAssetPath(visual.bg);
      if (resolvedBg) {
        bgEl.src = resolvedBg;
        bgEl.style.opacity = "1";
      } else {
        bgEl.removeAttribute("src");
        bgEl.style.opacity = "0";
      }
      bgEl.style.filter = visual.cssFilter;
    }

    if (weatherLayer) {
      weatherLayer.className = "gvn-weather-layer";
      if (visual.weather && visual.weather !== "clear") {
        weatherLayer.classList.add(`weather-${visual.weather}`);
      }
    }

    if (locTitleEl) locTitleEl.textContent = loc ? loc.name : "???";

    if (metaEl) {
      const wLabel = WEATHER_LABELS[visual.weather] || "Ясно";
      const envNote = visual.environment === "indoor" ? " (внутри)" : "";
      const dt = typeof formatFullDateTime === "function" ? formatFullDateTime(gameState) : "14 июля 1240 г., 13:00";
      metaEl.textContent = `${dt} · ${phase} · ${wLabel}${envNote}`;
    }

    if (speakerEl) speakerEl.textContent = loc ? loc.zone : "Сцена";
    if (postCounterEl) postCounterEl.textContent = `Постов: ${gameState.postCount}`;

    if (dialogueEl) {
      if (gameState.sceneText) {
        dialogueEl.textContent = gameState.sceneText;
      } else {
        const note = typeof getAtmosphereNote === "function" ? getAtmosphereNote(phase) : "";
        const placeDesc = loc ? loc.name : "Неизвестная точка";
        dialogueEl.textContent = `${note} Текущая точка: ${placeDesc}.`.trim();
      }
    }
  }

  window.NovelEngineBridge = {
    getState: () => gameState,
    setSceneText: (text) => {
      gameState.sceneText = typeof text === "string" ? text : "";
      renderScene();
    },
    recordPost: (text = "") => {
      gameState.postCount += 1;
      if (typeof text === "string" && text.trim()) {
        gameState.sceneText = text.trim();
      }
      if (gameState.postCount % 30 === 0) {
        showPopup(`Достигнут 30-й пост (${gameState.postCount}) — готова сводка архивариуса.`);
        renderMemoryPanel(buildSummaryDraft());
      }
      renderScene();
      return gameState.postCount;
    },
    triggerSummaryNow: () => {
      const draft = buildSummaryDraft();
      renderMemoryPanel(draft);
      if (activePanel !== "mem") togglePanel("mem");
      return draft;
    }
  };

  function bindStEventsIfAvailable() {
    try {
      const eventSource = window.SillyTavern?.eventSource || window.eventSource;
      const eventTypes = window.SillyTavern?.event_types || window.event_types;
      if (!eventSource || !eventTypes || typeof eventSource.on !== "function") return;

      const onAiMessage = (data) => {
        const text = typeof data === "string"
          ? data
          : (data?.mes || data?.message || "");
        if (typeof text === "string" && text.trim().toLowerCase() === "сводка сейчас") {
          window.NovelEngineBridge.triggerSummaryNow();
          return;
        }
        window.NovelEngineBridge.recordPost(text);
      };

      const onUserMessage = (data) => {
        const text = typeof data === "string"
          ? data
          : (data?.mes || data?.message || "");
        if (typeof text === "string" && text.trim().toLowerCase() === "сводка сейчас") {
          window.NovelEngineBridge.triggerSummaryNow();
          return;
        }
        gameState.postCount += 1;
        if (gameState.postCount % 30 === 0) {
          showPopup(`Достигнут 30-й пост (${gameState.postCount}) — готова сводка архивариуса.`);
          renderMemoryPanel(buildSummaryDraft());
        }
        renderScene();
      };

      if (eventTypes.MESSAGE_RECEIVED) eventSource.on(eventTypes.MESSAGE_RECEIVED, onAiMessage);
      if (eventTypes.MESSAGE_SENT) eventSource.on(eventTypes.MESSAGE_SENT, onUserMessage);
    } catch (_) {
      // Игнорируем в standalone-режиме вне SillyTavern
    }
  }

  function initEngine() {
    buildStageMarkup();
    if (typeof addItem === "function") {
      addItem(gameState, "LANTERN", 1);
      addItem(gameState, "OLD_KEY", 1);
    }

    document.getElementById("gvnBtnMove")?.addEventListener("click", () => togglePanel("move"));
    document.getElementById("gvnBtnInv")?.addEventListener("click", () => togglePanel("inv"));
    document.getElementById("gvnBtnMemory")?.addEventListener("click", () => togglePanel("mem"));
    document.getElementById("gvnBtnSummaryNow")?.addEventListener("click", () => window.NovelEngineBridge.triggerSummaryNow());
    document.getElementById("gvnBtnWeather")?.addEventListener("click", cycleWeather);
    document.getElementById("gvnBtnTime")?.addEventListener("click", () => advanceDemoTime(180));

    bindStEventsIfAvailable();
    renderScene();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEngine);
  } else {
    initEngine();
  }
})();
