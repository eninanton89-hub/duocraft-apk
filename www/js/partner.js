/* =========================================================================
   DUOCRAFT 2.0 — «ПРОЕКТ ПАРТНЁРА», ПУБЛИКАЦИЯ, 5 РЕАКЦИЙ И ЛЕНТА ОТЗЫВОВ
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. ПУБЛИКАЦИЯ ПРОЕКТА ПАРТНЁРУ (С УЧЁТОМ ЛИМИТА 1 МБ FIRESTORE И IDB)
  // =========================================================================
  DC.publishProjectSnapshot = async function (proj, roleOverride = null, silent = false) {
    if (!proj) return;
    if (!roleOverride) DC.flushEditorToState();

    const targetRole = roleOverride || DC.state.role;

    // Пробуем собрать полный автономный HTML (с dataURL из IndexedDB), если он влезает в лимит Firestore
    let bundledHtml = "";
    let skippedHeavyMedia = false;

    try {
      const fullHtml = await DC.bundleProjectToHTMLAsync(proj, { mode: "dataurl" });
      if (fullHtml.length <= 820000) {
        bundledHtml = fullHtml;
      } else {
        // Если аудио/видео слишком тяжёлые для 1 МБ Firestore — публикуем облегчённую версию
        bundledHtml = DC.bundleProjectToHTML(proj);
        skippedHeavyMedia = true;
      }
    } catch (e) {
      bundledHtml = DC.bundleProjectToHTML(proj);
    }

    // Очищаем метаданные файлов (не тащим content тяжёлых IDB-файлов в облако)
    const cleanFiles = (proj.files || []).map((f) => ({
      path: DC.normalizePath(f.path),
      kind: f.kind || "file",
      content: f.storage === "idb" ? "" : (f.content || "")
    }));

    const snapshot = {
      title: proj.name || "Без названия",
      projectFiles: cleanFiles,
      bundledHtml,
      updatedAt: Date.now(),
      authorName: (DC.ROLE_META[targetRole] && DC.ROLE_META[targetRole].name) || "Участник"
    };

    // Всегда зеркалим в localStorage
    DC.writeLS(`${targetRole}_pub`, snapshot);
    if (targetRole === DC.state.role) {
      DC.state.myPublished = snapshot;
    } else {
      DC.state.partnerPublished = snapshot;
    }

    const ref = DC.fsDoc(`${targetRole}_pub`);
    if (ref) {
      try {
        if (JSON.stringify(snapshot).length > 930000) {
          // Если с projectFiles выходит за лимит — шлём компактный снапшот только с готовым bundledHtml
          const compactSnapshot = {
            title: snapshot.title,
            projectFiles: [],
            bundledHtml: snapshot.bundledHtml.length <= 910000
              ? snapshot.bundledHtml
              : DC.bundleProjectToHTML({ name: proj.name, files: cleanFiles }),
            updatedAt: snapshot.updatedAt,
            authorName: snapshot.authorName
          };
          await ref.set(compactSnapshot);
        } else {
          await ref.set(snapshot);
        }

        DC.setSyncStatus("ok");
        if (!silent) {
          DC.showToast(
            skippedHeavyMedia
              ? "Отправлено! (тяжёлые аудио/видео пойдут в APK, лимит облака 1 МБ)"
              : "Отправлено партнёру! 🚀"
          );
        }
      } catch (err) {
        console.error("Firestore publish error:", err);
        DC.setSyncStatus("local");
        if (!silent) DC.showToast("Сохранено локально (облако недоступно)");
      }
    } else if (!silent) {
      DC.showToast("Отправлено партнёру (локально)! 🚀");
    }
  };

  // =========================================================================
  // 2. ПОЛУЧЕНИЕ И ОТОБРАЖЕНИЕ ПРОЕКТА ПАРТНЁРА (ZERO WHITE-SCREEN)
  // =========================================================================
  DC.getPartnerPublishedSnapshot = function () {
    const partnerRole = DC.getPartnerRole();
    const fromLS = DC.readLS(`${partnerRole}_pub`, null);
    if (DC.state.partnerPublished && fromLS) {
      return (fromLS.updatedAt || 0) > (DC.state.partnerPublished.updatedAt || 0)
        ? fromLS
        : DC.state.partnerPublished;
    }
    return DC.state.partnerPublished || fromLS || null;
  };

  DC.getPartnerCompiledHtml = function (pub) {
    if (!pub) return "";
    if (pub.bundledHtml && pub.bundledHtml.trim().length > 20) {
      return pub.bundledHtml;
    }
    if (Array.isArray(pub.projectFiles) && pub.projectFiles.length > 0) {
      return DC.bundleProjectToHTML({
        name: pub.title || "Проект партнёра",
        files: pub.projectFiles
      });
    }
    return DC.bundleProjectToHTML({ name: pub.title || "Проект партнёра", files: [] });
  };

  DC.renderPartnerView = function (forceReloadIframe = true) {
    const pub = DC.getPartnerPublishedSnapshot();
    const partnerRole = DC.getPartnerRole();
    const emptyEl = document.getElementById("partnerEmptyState");
    const shellEl = document.getElementById("partnerPhoneShell");
    const titleEl = document.getElementById("partnerProjectTitle");
    const timeEl = document.getElementById("partnerProjectTime");
    const avatarEl = document.getElementById("partnerAvatarIcon");
    const iframe = document.getElementById("partnerPreviewIframe");

    if (!avatarEl || !titleEl || !timeEl || !iframe) return;

    avatarEl.textContent = DC.ROLE_META[partnerRole].emoji;

    if (!pub) {
      emptyEl.classList.remove("hidden");
      shellEl.classList.add("hidden");
      titleEl.textContent = `Проект (${DC.ROLE_META[partnerRole].name})`;
      timeEl.textContent = "Ещё не отправлен";
      iframe.srcdoc = "";
      return;
    }

    emptyEl.classList.add("hidden");
    shellEl.classList.remove("hidden");
    titleEl.textContent = pub.title || "Проект партнёра";

    const dt = pub.updatedAt
      ? new Date(pub.updatedAt).toLocaleString("ru-RU", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";
    timeEl.textContent = `От ${pub.authorName || DC.ROLE_META[partnerRole].name} • обновлено ${dt}`;

    if (forceReloadIframe) {
      iframe.srcdoc = DC.getPartnerCompiledHtml(pub);
    }
  };

  // =========================================================================
  // 3. ОЦЕНКИ (1–5 ⭐ / 🐾), 5 БЫСТРЫХ РЕАКЦИЙ И ЛЕНТА ОТЗЫВОВ
  // =========================================================================
  DC.renderRatingPicker = function () {
    const box = document.getElementById("ratingPicker");
    if (!box) return;
    box.innerHTML = "";
    const icon = DC.state.themePreset === "cats" ? "🐾" : "⭐";

    for (let i = 1; i <= 5; i++) {
      const b = document.createElement("button");
      b.type = "button";
      const active = i <= DC.state.selectedRating;
      b.className = `text-base sm:text-lg cursor-pointer transition-transform hover:scale-110 ${
        active ? "opacity-100 scale-105" : "opacity-30 grayscale"
      }`;
      b.textContent = icon;
      b.addEventListener("click", () => {
        DC.state.selectedRating = i;
        DC.renderRatingPicker();
      });
      box.appendChild(b);
    }
  };

  function renderReviewsListTo(items, container) {
    if (!container) return;
    container.innerHTML = "";
    if (!items.length) {
      container.innerHTML = `<div class="text-center text-xs dc-muted py-6">Пока нет комментариев — напишите первый отзыв! ✨</div>`;
      return;
    }
    const icon = DC.state.themePreset === "cats" ? "🐾" : "⭐";
    items.forEach((rev) => {
      const card = document.createElement("div");
      card.className = "p-3 rounded-2xl dc-surface-2 border dc-border flex flex-col gap-1.5 viewer-card";
      const time = rev.createdAt
        ? new Date(rev.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
        : "";
      card.innerHTML = `
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-semibold">${DC.escapeHtml(rev.authorName || "Участник")}</span>
          <span class="dc-muted">${time}</span>
        </div>
        <div class="text-xs leading-none">${icon.repeat(Math.max(1, Math.min(5, rev.rating || 5)))}</div>
        <div class="text-xs leading-relaxed break-words">${DC.escapeHtml(rev.comment || "")}</div>
      `;
      container.appendChild(card);
    });
  }

  DC.renderReviewsUI = function () {
    const partnerRole = DC.getPartnerRole();
    const reactionsObj = DC.state.reviewsData.reactions || {};
    const pReacts = reactionsObj[partnerRole] || { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 };

    ["heart", "fire", "purr", "love", "sparkle"].forEach((k) => {
      const el = document.getElementById(`rc-${k}`);
      if (el) el.textContent = String(pReacts[k] || 0);
    });

    const list = Array.isArray(DC.state.reviewsData.list) ? DC.state.reviewsData.list : [];
    const forPartner = list
      .filter((r) => r.targetRole === partnerRole)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const forMe = list
      .filter((r) => r.targetRole === DC.state.role)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const badge = document.getElementById("myReviewsBadge");
    if (badge) badge.textContent = String(forMe.length);

    renderReviewsListTo(forPartner, document.getElementById("reviewsFeed"));
  };

  // =========================================================================
  // 4. ИНИЦИАЛИЗАЦИЯ СОБЫТИЙ ВКЛАДКИ ПАРТНЁРА И ОТЗЫВОВ
  // =========================================================================
  DC.initPartner = function () {
    // Кнопка «Отправить партнёру»
    document.getElementById("publishToPartnerBtn").addEventListener("click", async () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      await DC.saveWorkspaceNow(true);
      await DC.publishProjectSnapshot(proj);
    });

    // Перезагрузить превью партнёра
    document.getElementById("reloadPartnerBtn").addEventListener("click", () => {
      DC.renderPartnerView(true);
      DC.showToast("Приложение партнёра перезагружено");
    });

    // Быстрые реакции с вылетающим эмодзи
    document.querySelectorAll(".react-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.react;
        const partnerRole = DC.getPartnerRole();

        const pop = document.createElement("span");
        pop.textContent = DC.REACT_EMOJIS[key] || "✨";
        pop.className = "animate-float-pop pointer-events-none absolute -top-2 left-1/2 text-base z-20";
        btn.appendChild(pop);
        setTimeout(() => pop.remove(), 840);

        if (!DC.state.reviewsData.reactions) DC.state.reviewsData.reactions = {};
        if (!DC.state.reviewsData.reactions[partnerRole]) {
          DC.state.reviewsData.reactions[partnerRole] = { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 };
        }
        DC.state.reviewsData.reactions[partnerRole][key] =
          (DC.state.reviewsData.reactions[partnerRole][key] || 0) + 1;

        DC.renderReviewsUI();
        DC.saveReviewsData();
      });
    });

    // Форма отправки комментария
    document.getElementById("reviewForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("reviewInput");
      const text = input.value.trim();
      const item = {
        id: "rev_" + Date.now().toString(36),
        targetRole: DC.getPartnerRole(),
        authorRole: DC.state.role,
        authorName: DC.ROLE_META[DC.state.role].name,
        rating: DC.state.selectedRating,
        comment: text || "Очень круто! ✨",
        createdAt: Date.now()
      };
      input.value = "";
      if (!Array.isArray(DC.state.reviewsData.list)) DC.state.reviewsData.list = [];
      DC.state.reviewsData.list.unshift(item);
      DC.state.reviewsData.list = DC.state.reviewsData.list.slice(0, 100);
      DC.renderReviewsUI();
      await DC.saveReviewsData();
      DC.showToast("Отзыв отправлен! 💌");
    });

    // Модалка «Отзывы о моих проектах»
    document.getElementById("myReviewsBtn").addEventListener("click", () => {
      const r = (DC.state.reviewsData.reactions && DC.state.reviewsData.reactions[DC.state.role]) || {};
      document.getElementById("myReactionsSummary").innerHTML = `
        <span class="px-2.5 py-1 rounded-full dc-surface-2 border dc-border">❤️ ${r.heart || 0}</span>
        <span class="px-2.5 py-1 rounded-full dc-surface-2 border dc-border">🔥 ${r.fire || 0}</span>
        <span class="px-2.5 py-1 rounded-full dc-surface-2 border dc-border">🐾 ${r.purr || 0}</span>
        <span class="px-2.5 py-1 rounded-full dc-surface-2 border dc-border">😍 ${r.love || 0}</span>
        <span class="px-2.5 py-1 rounded-full dc-surface-2 border dc-border">✨ ${r.sparkle || 0}</span>
      `;
      const myList = (DC.state.reviewsData.list || [])
        .filter((x) => x.targetRole === DC.state.role)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      renderReviewsListTo(myList, document.getElementById("myReviewsList"));
      DC.openModal("myReviewsModal");
    });

    document.getElementById("closeMyReviewsBtn").addEventListener("click", () => DC.closeModal("myReviewsModal"));
    document.getElementById("myReviewsModal").addEventListener("click", (e) => {
      if (e.target.id === "myReviewsModal") DC.closeModal("myReviewsModal");
    });

    // Мобильная шторка отзывов
    document.getElementById("openMobileReviewsBtn").addEventListener("click", () => {
      const p = document.getElementById("partnerReviewsPanel");
      const open = p.classList.contains("hidden");
      p.classList.toggle("hidden", !open);
      p.classList.toggle("flex", open);
    });
    document.getElementById("closeMobileReviewsBtn").addEventListener("click", () => {
      const p = document.getElementById("partnerReviewsPanel");
      p.classList.add("hidden");
      p.classList.remove("flex");
    });
  };
})();