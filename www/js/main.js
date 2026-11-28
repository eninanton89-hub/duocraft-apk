/* =========================================================================
   DUOCRAFT 2.0 — ВХОД В КОМНАТУ, FIRESTORE РЕАЛТАЙМ, НАВИГАЦИЯ И СТАРТ
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. ВХОД В КОМНАТУ И ВЫБОР РОЛИ (АНТОН / КРИСТИНА)
  // =========================================================================
  function selectRoleCardUI(role) {
    DC.state.role = role;
    document.querySelectorAll(".role-card").forEach((card) => {
      const isSelected = card.dataset.role === role;
      card.style.borderColor = isSelected ? "var(--accent)" : "var(--border)";
      card.style.transform = isSelected ? "translateY(-1px)" : "";
    });
  }

  function clearSubscriptions() {
    if (DC.unsubs.ws) { DC.unsubs.ws(); DC.unsubs.ws = null; }
    if (DC.unsubs.myPub) { DC.unsubs.myPub(); DC.unsubs.myPub = null; }
    if (DC.unsubs.partnerPub) { DC.unsubs.partnerPub(); DC.unsubs.partnerPub = null; }
    if (DC.unsubs.reviews) { DC.unsubs.reviews(); DC.unsubs.reviews = null; }
  }

  // Применение данных рабочего пространства (из localStorage или Firestore)
  function applyWorkspaceData(wsData, fromCloud = false) {
    if (!wsData || !Array.isArray(wsData.projects) || !wsData.projects.length) return;

    const codeTextarea = document.getElementById("codeTextarea");
    // Игнорируем эхо собственной записи, если пользователь прямо сейчас печатает
    if (fromCloud && wsData.updatedBy === DC.CLIENT_ID && document.activeElement === codeTextarea) {
      return;
    }

    const prevTyping = document.activeElement === codeTextarea;
    const prevVal = codeTextarea ? codeTextarea.value : "";
    const prevPath = DC.state.activeFilePath;

    DC.state.projects = wsData.projects;

    if (!DC.state.activeProjectId || !DC.state.projects.some((p) => p.id === DC.state.activeProjectId)) {
      DC.state.activeProjectId =
        wsData.activeProjectId && DC.state.projects.some((p) => p.id === wsData.activeProjectId)
          ? wsData.activeProjectId
          : DC.state.projects[0].id;
    }

    const proj = DC.getActiveProject();
    if (proj) {
      if (!DC.state.activeFilePath || !proj.files.some((f) => f.path === DC.state.activeFilePath)) {
        const idx =
          proj.files.find((f) => DC.normalizePath(f.path).toLowerCase() === "index.html") ||
          proj.files.find((f) => f.kind !== "folder");
        DC.state.activeFilePath = idx ? idx.path : null;
      }
    }

    DC.renderProjectSelect();
    DC.renderFileTree();

    if (!prevTyping || prevPath !== DC.state.activeFilePath) {
      DC.renderEditor();
      DC.updateStudioPreview();
    } else {
      const f = DC.getActiveFile();
      if (f && f.kind === "file") f.content = prevVal;
    }
  }

  // Первичный посев стартовых проектов для новой комнаты (Антон + Кристина)
  async function ensureStarterDataSeeded() {
    const myRole = DC.state.role;
    const partnerRole = DC.getPartnerRole();

    let myWsLS = DC.readLS(`${myRole}_ws`, null);
    let partnerWsLS = DC.readLS(`${partnerRole}_ws`, null);
    let myPubLS = DC.readLS(`${myRole}_pub`, null);
    let partnerPubLS = DC.readLS(`${partnerRole}_pub`, null);

    const seedLocalRole = (r) => {
      const starter = DC.createStarterProject(r);
      const ws = {
        projects: [starter],
        activeProjectId: starter.id,
        updatedAt: Date.now(),
        updatedBy: DC.CLIENT_ID
      };
      const pub = {
        title: starter.name,
        projectFiles: starter.files,
        bundledHtml: DC.bundleProjectToHTML(starter),
        updatedAt: Date.now(),
        authorName: DC.ROLE_META[r].name
      };
      DC.writeLS(`${r}_ws`, ws);
      DC.writeLS(`${r}_pub`, pub);
      return { ws, pub };
    };

    if (!DC.db) {
      if (!myWsLS) {
        const s = seedLocalRole(myRole);
        myWsLS = s.ws;
        myPubLS = s.pub;
      }
      if (!partnerWsLS) {
        const s = seedLocalRole(partnerRole);
        partnerWsLS = s.ws;
        partnerPubLS = s.pub;
      }
      DC.state.myPublished = myPubLS;
      DC.state.partnerPublished = partnerPubLS;
      applyWorkspaceData(myWsLS, false);
      DC.renderPartnerView(true);
      return;
    }

    // В облаке Firestore: засеваем стартовые проекты, если комната совсем пустая
    const seedCloudIfEmpty = async (r) => {
      const wsRef = DC.fsDoc(`${r}_ws`);
      const pubRef = DC.fsDoc(`${r}_pub`);
      const [wsSnap, pubSnap] = await Promise.all([wsRef.get(), pubRef.get()]);

      let starter = null;
      if (!wsSnap.exists) {
        starter = DC.createStarterProject(r);
        const wsPayload = {
          projects: [starter],
          activeProjectId: starter.id,
          updatedAt: Date.now(),
          updatedBy: DC.CLIENT_ID
        };
        await wsRef.set(wsPayload);
        DC.writeLS(`${r}_ws`, wsPayload);
      }

      if (!pubSnap.exists) {
        if (!starter) {
          const existingWs = wsSnap.exists ? wsSnap.data() : null;
          starter = (existingWs && existingWs.projects && existingWs.projects[0]) || DC.createStarterProject(r);
        }
        await DC.publishProjectSnapshot(starter, r, true);
      }
    };

    try {
      await Promise.all([seedCloudIfEmpty("anton"), seedCloudIfEmpty("kristina")]);
    } catch (err) {
      console.warn("Cloud seed fallback:", err);
      if (!myWsLS) {
        const s = seedLocalRole(myRole);
        myWsLS = s.ws;
        myPubLS = s.pub;
      }
      if (!partnerWsLS) {
        const s = seedLocalRole(partnerRole);
        partnerWsLS = s.ws;
        partnerPubLS = s.pub;
      }
      DC.state.myPublished = myPubLS;
      DC.state.partnerPublished = partnerPubLS;
      applyWorkspaceData(myWsLS, false);
    }
  }

  async function enterRoom() {
    const rawCode = document
      .getElementById("roomCodeInput")
      .value.trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    const code = rawCode || "LOVE26";

    clearSubscriptions();
    DC.state.roomCode = code;
    DC.state.projects = [];
    DC.state.activeProjectId = null;
    DC.state.activeFilePath = null;
    DC.state.selectedFolder = "";
    DC.state.searchQuery = "";
    DC.state.myPublished = null;
    DC.state.partnerPublished = null;
    DC.state.lastSeenPartnerUpdatedAt = 0;

    const searchInput = document.getElementById("fileSearchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    if (searchInput) searchInput.value = "";
    if (clearSearchBtn) clearSearchBtn.classList.add("hidden");

    // Запоминаем последний вход
    DC.writeLS("duocraft_last_session", { roomCode: code, role: DC.state.role });

    // Загружаем индивидуальную тему роли
    DC.loadThemeForRole(DC.state.role);

    // Обновляем шапку
    document.getElementById("headerRoomCode").textContent = code;
    document.getElementById("headerRoleEmoji").textContent = DC.ROLE_META[DC.state.role].emoji;
    document.getElementById("headerRoleName").textContent = DC.ROLE_META[DC.state.role].name;
    document.getElementById("closeRoomModalBtn").classList.remove("hidden");
    DC.closeModal("roomModal");

    // Мгновенно подгружаем локальный кэш (интерфейс оживает сразу)
    const cachedWs = DC.readLS(`${DC.state.role}_ws`, null);
    if (cachedWs) applyWorkspaceData(cachedWs, false);

    DC.state.myPublished = DC.readLS(`${DC.state.role}_pub`, null);
    DC.state.partnerPublished = DC.readLS(`${DC.getPartnerRole()}_pub`, null);
    const cachedReviews = DC.readLS("reviews", null);
    if (cachedReviews) DC.state.reviewsData = cachedReviews;

    DC.renderReviewsUI();
    if (DC.state.mainMode === "partner") DC.renderPartnerView(true);

    if (!DC.db) {
      DC.setSyncStatus("local");
      await ensureStarterDataSeeded();
      DC.showToast(`Комната ${code} (${DC.ROLE_META[DC.state.role].name}) — локально`);
      return;
    }

    DC.setSyncStatus("syncing");
    await ensureStarterDataSeeded();

    const myRole = DC.state.role;
    const partnerRole = DC.getPartnerRole();

    // 1. Реалтайм-подписка на своё рабочее пространство (ПК <-> Телефон)
    DC.unsubs.ws = DC.fsDoc(`${myRole}_ws`).onSnapshot(
      (snap) => {
        DC.setSyncStatus("ok");
        if (snap.exists) {
          const data = snap.data();
          DC.writeLS(`${myRole}_ws`, data);
          applyWorkspaceData(data, true);
        }
      },
      (err) => {
        console.error("WS snapshot error:", err);
        DC.setSyncStatus("local");
      }
    );

    // 2. Реалтайм-подписка на публикацию партнёра
    DC.unsubs.partnerPub = DC.fsDoc(`${partnerRole}_pub`).onSnapshot(
      (snap) => {
        if (snap.exists) {
          const data = snap.data();
          const isFreshUpdate =
            DC.state.partnerPublished &&
            data.updatedAt &&
            data.updatedAt !== DC.state.partnerPublished.updatedAt;

          DC.state.partnerPublished = data;
          DC.writeLS(`${partnerRole}_pub`, data);

          if (DC.state.mainMode === "partner") {
            DC.renderPartnerView(true);
            DC.state.lastSeenPartnerUpdatedAt = data.updatedAt || 0;
          } else if (data.updatedAt && data.updatedAt !== DC.state.lastSeenPartnerUpdatedAt) {
            DC.setPartnerDot(true);
            if (isFreshUpdate) {
              DC.showToast(`${DC.ROLE_META[partnerRole].name} обновил(а) проект! 💝`);
            }
          }
        } else {
          DC.state.partnerPublished = null;
          if (DC.state.mainMode === "partner") DC.renderPartnerView(true);
        }
      },
      (err) => console.error("Partner pub snapshot error:", err)
    );

    // 3. Подписка на свою публикацию
    DC.unsubs.myPub = DC.fsDoc(`${myRole}_pub`).onSnapshot(
      (snap) => {
        if (snap.exists) {
          DC.state.myPublished = snap.data();
          DC.writeLS(`${myRole}_pub`, snap.data());
        }
      },
      () => {}
    );

    // 4. Подписка на отзывы и реакции
    DC.unsubs.reviews = DC.fsDoc("reviews").onSnapshot(
      (snap) => {
        if (snap.exists) {
          const data = snap.data();
          DC.state.reviewsData = {
            list: Array.isArray(data.list) ? data.list : [],
            reactions: data.reactions || {
              anton: { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 },
              kristina: { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 }
            }
          };
          DC.writeLS("reviews", DC.state.reviewsData);
          DC.renderReviewsUI();
        }
      },
      () => {}
    );

    DC.showToast(`Вы в комнате ${code} (${DC.ROLE_META[DC.state.role].name})`);
  }

  // =========================================================================
  // 2. НАВИГАЦИЯ (ПК / МОБИЛЬНЫЕ ВКЛАДКИ / ПОЛНОЭКРАННОЕ ПРЕВЬЮ)
  // =========================================================================
  DC.setPartnerDot = function (show) {
    document.getElementById("partnerDotDesktop").classList.toggle("hidden", !show);
    document.getElementById("partnerDotMobile").classList.toggle("hidden", !show);
  };

  DC.setMainMode = function (mode) {
    DC.state.mainMode = mode;
    const studioEl = document.getElementById("studioWorkspace");
    const partnerEl = document.getElementById("partnerWorkspace");
    const navStudio = document.getElementById("navStudioBtn");
    const navPartner = document.getElementById("navPartnerBtn");

    if (mode === "partner") {
      DC.flushEditorToState();
      studioEl.classList.add("hidden");
      partnerEl.classList.remove("hidden");
      partnerEl.classList.add("flex");

      navPartner.classList.add("accent-bg");
      navPartner.classList.remove("dc-muted");
      navStudio.classList.remove("accent-bg");
      navStudio.classList.add("dc-muted");

      DC.setPartnerDot(false);
      const pub = DC.getPartnerPublishedSnapshot();
      if (pub && pub.updatedAt) DC.state.lastSeenPartnerUpdatedAt = pub.updatedAt;
      DC.renderPartnerView(true);
      DC.renderReviewsUI();
    } else {
      partnerEl.classList.add("hidden");
      partnerEl.classList.remove("flex");
      studioEl.classList.remove("hidden");

      navStudio.classList.add("accent-bg");
      navStudio.classList.remove("dc-muted");
      navPartner.classList.remove("accent-bg");
      navPartner.classList.add("dc-muted");
    }
  };

  DC.setMobileTab = function (tab) {
    DC.state.mobileTab = tab;
    document.querySelectorAll(".mtab-btn").forEach((btn) => {
      const active = btn.dataset.mtab === tab;
      btn.classList.toggle("accent-text", active);
      btn.classList.toggle("font-semibold", active);
      btn.classList.toggle("dc-muted", !active);
    });

    if (tab === "partner") {
      DC.setMainMode("partner");
      const revPanel = document.getElementById("partnerReviewsPanel");
      revPanel.classList.add("hidden");
      revPanel.classList.remove("flex");
    } else {
      DC.setMainMode("studio");
      const map = { files: "panelFiles", editor: "panelEditor", preview: "panelPreview" };
      document.querySelectorAll(".mobile-panel").forEach((p) => p.classList.remove("mobile-active"));
      const target = document.getElementById(map[tab]);
      if (target) target.classList.add("mobile-active");
      if (tab === "preview") DC.updateStudioPreview();
    }
  };

  async function openFullscreen(source) {
    DC.state.fullscreenSource = source;
    const iframe = document.getElementById("fullscreenIframe");
    const titleEl = document.getElementById("fullscreenTitle");

    if (source === "partner") {
      const pub = DC.getPartnerPublishedSnapshot();
      titleEl.textContent = pub
        ? `${pub.title} (${pub.authorName || "Партнёр"})`
        : "Проект партнёра";
      iframe.srcdoc = DC.getPartnerCompiledHtml(pub);
    } else {
      DC.flushEditorToState();
      const proj = DC.getActiveProject();
      titleEl.textContent = proj ? proj.name : "Предпросмотр";
      iframe.srcdoc = proj
        ? await DC.bundleProjectToHTMLAsync(proj, { mode: "blob" })
        : "";
    }
    DC.openModal("fullscreenModal");
  }

  // =========================================================================
  // 3. ПРИВЯЗКА СОБЫТИЙ И ЗАПУСК ВСЕХ МОДУЛЕЙ
  // =========================================================================
  function bindNavigationAndRoomEvents() {
    document.querySelectorAll(".role-card").forEach((card) => {
      card.addEventListener("click", () => selectRoleCardUI(card.dataset.role));
    });

    document.getElementById("genCodeBtn").addEventListener("click", () => {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code = "";
      for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
      document.getElementById("roomCodeInput").value = code;
    });

    document.getElementById("quickRoleBtn").addEventListener("click", () => {
      DC.flushEditorToState();
      DC.saveWorkspaceNow(true);
      DC.openModal("roomModal");
    });

    document.getElementById("closeRoomModalBtn").addEventListener("click", () => DC.closeModal("roomModal"));
    document.getElementById("roomModal").addEventListener("click", (e) => {
      const closeBtn = document.getElementById("closeRoomModalBtn");
      if (e.target.id === "roomModal" && closeBtn && !closeBtn.classList.contains("hidden")) {
        DC.closeModal("roomModal");
      }
    });

    document.getElementById("roomCodePill").addEventListener("click", () => {
      DC.copyToClipboardSafe(DC.state.roomCode);
      DC.showToast(`Код комнаты ${DC.state.roomCode} скопирован!`);
    });

    document.getElementById("enterRoomBtn").addEventListener("click", enterRoom);
    document.getElementById("roomCodeInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") enterRoom();
    });

    // Переключение Студия / Партнёр и мобильных вкладок
    document.getElementById("navStudioBtn").addEventListener("click", () => DC.setMainMode("studio"));
    document.getElementById("navPartnerBtn").addEventListener("click", () => DC.setMainMode("partner"));

    document.querySelectorAll(".mtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => DC.setMobileTab(btn.dataset.mtab));
    });

    // Полноэкранный просмотр
    document.getElementById("fullscreenPreviewBtn").addEventListener("click", () => openFullscreen("studio"));
    document.getElementById("fullscreenPartnerBtn").addEventListener("click", () => openFullscreen("partner"));
    document.getElementById("fullscreenReloadBtn").addEventListener("click", () => openFullscreen(DC.state.fullscreenSource));
    document.getElementById("closeFullscreenBtn").addEventListener("click", () => {
      DC.closeModal("fullscreenModal");
      document.getElementById("fullscreenIframe").srcdoc = "";
    });
    document.getElementById("fullscreenModal").addEventListener("click", (e) => {
      if (e.target.id === "fullscreenModal") {
        DC.closeModal("fullscreenModal");
        document.getElementById("fullscreenIframe").srcdoc = "";
      }
    });

    // Автосброс редактора в localStorage при сворачивании вкладки или закрытии приложения
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && DC.state.projects.length) {
        DC.flushEditorToState();
        DC.saveWorkspaceNow(false);
      }
    });
  }

  // =========================================================================
  // 4. BOOTSTRAP ПРИЛОЖЕНИЯ
  // =========================================================================
  (function bootstrap() {
    bindNavigationAndRoomEvents();

    if (typeof DC.initThemes === "function") DC.initThemes();
    if (typeof DC.initFiles === "function") DC.initFiles();
    if (typeof DC.initEditor === "function") DC.initEditor();
    if (typeof DC.initPartner === "function") DC.initPartner();
    if (typeof DC.initApk === "function") DC.initApk();

    const last = DC.readLS("duocraft_last_session", null);
    if (last && last.roomCode) {
      document.getElementById("roomCodeInput").value = last.roomCode;
    }

    selectRoleCardUI(last && last.role ? last.role : "anton");
    DC.loadThemeForRole(DC.state.role);
    DC.renderRatingPicker();

    if (!DC.db) DC.setSyncStatus("local");
  })();
})();