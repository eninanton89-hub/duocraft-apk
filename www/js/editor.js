/* =========================================================================
   DUOCRAFT 2.0 — РЕДАКТОР КОДА, ПЛЕЕРЫ МЕДИА (АУДИО/ВИДЕО/ФОТО/ШРИФТЫ) И ХОТКЕИ
   ========================================================================= */
(function () {
  const DC = window.DC;

  let editorRenderToken = 0;
  let previewRenderToken = 0;

  function hideAllViewers() {
    const ids = [
      "codeEditorWrap",
      "imageViewerWrap",
      "audioViewerWrap",
      "videoViewerWrap",
      "genericViewerWrap",
      "emptyEditorWrap"
    ];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.add("hidden");
      el.classList.remove("flex");
    });

    // Ставим медиаплееры на паузу при переключении файлов
    const audioEl = document.getElementById("audioPreviewEl");
    if (audioEl && !audioEl.paused) audioEl.pause();
    const videoEl = document.getElementById("videoPreviewEl");
    if (videoEl && !videoEl.paused) videoEl.pause();
    const disc = document.getElementById("audioDiscIcon");
    if (disc) disc.classList.remove("is-playing");
  }

  function showViewer(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden");
    el.classList.add("flex");
  }

  // Статус-бар редактора: позиция курсора, количество строк и размер
  function updateCodeStats() {
    const ta = document.getElementById("codeTextarea");
    const posEl = document.getElementById("cursorPosLabel");
    const statsEl = document.getElementById("codeStatsLabel");
    if (!ta || !posEl || !statsEl) return;

    const val = ta.value || "";
    const pos = ta.selectionStart || 0;
    const before = val.slice(0, pos);
    const linesBefore = before.split("\n");
    const line = linesBefore.length;
    const col = linesBefore[linesBefore.length - 1].length + 1;
    const totalLines = val ? val.split("\n").length : 0;
    const bytes = new TextEncoder().encode(val).length;

    posEl.textContent = `Стр ${line}, Кол ${col}`;
    statsEl.textContent = `${totalLines} стр • ${DC.formatBytes(bytes)}`;
  }

  // Получить URL ресурса (из IndexedDB или встроенного content)
  async function resolveAssetPreviewUrl(file) {
    if (!file) return "";
    if (file.storage === "idb" && file.assetId) {
      return await DC.idb.getObjectUrl(file.assetId);
    }
    return file.content || "";
  }

  // Скачать активный медиафайл обратно на устройство
  async function downloadActiveAsset() {
    const file = DC.getActiveFile();
    if (!file) return;
    let url = "";
    let revokeLater = false;

    if (file.storage === "idb" && file.assetId) {
      const rec = await DC.idb.getAsset(file.assetId);
      if (!rec || !rec.blob) {
        DC.showToast("Файл не найден в локальной памяти устройства");
        return;
      }
      url = URL.createObjectURL(rec.blob);
      revokeLater = true;
    } else if (file.content) {
      url = file.content;
    } else {
      DC.showToast("Файл пуст");
      return;
    }

    const a = document.createElement("a");
    a.href = url;
    a.download = file.path.split("/").pop() || "file";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revokeLater) setTimeout(() => URL.revokeObjectURL(url), 1000);
    DC.showToast("Скачивание началось");
  }

  function copyActivePath() {
    const file = DC.getActiveFile();
    if (!file) return;
    DC.copyToClipboardSafe(file.path);
    DC.showToast(`Путь «${file.path}» скопирован!`);
  }

  // =========================================================================
  // 1. РЕНДЕР РЕДАКТОРА И ВСТРОЕННЫХ ПРЕДПРОСМОТРОВ МЕДИА
  // =========================================================================
  DC.renderEditor = async function () {
    const myToken = ++editorRenderToken;
    const file = DC.getActiveFile();
    const toolsBar = document.getElementById("codeToolsBar");
    const pathEl = document.getElementById("activeFilePath");
    const iconEl = document.getElementById("activeFileIcon");
    const ta = document.getElementById("codeTextarea");

    hideAllViewers();

    if (!file) {
      showViewer("emptyEditorWrap");
      toolsBar.classList.add("hidden");
      pathEl.textContent = "Нет файла";
      iconEl.textContent = "✨";
      return;
    }

    pathEl.textContent = file.path;
    iconEl.textContent = DC.getFileIcon(file);

    // 1. Текстовый редактор кода
    if (file.kind === "file") {
      showViewer("codeEditorWrap");
      toolsBar.classList.remove("hidden");
      DC.flags.isSettingTextarea = true;
      ta.value = file.content || "";
      DC.flags.isSettingTextarea = false;
      updateCodeStats();
      return;
    }

    toolsBar.classList.add("hidden");
    const assetUrl = await resolveAssetPreviewUrl(file);
    if (myToken !== editorRenderToken) return; // Пользователь уже кликнул другой файл

    const sizeBytes = file.storage === "idb"
      ? (file.size || 0)
      : Math.round(((file.content || "").length * 0.75));
    const storageTag = file.storage === "idb" ? "IndexedDB" : "Встроен (облако)";
    const missingText = !assetUrl ? " • нет на этом устройстве (перезагрузите файл)" : "";

    // 2. Картинка
    if (file.kind === "image") {
      showViewer("imageViewerWrap");
      document.getElementById("imagePreviewEl").src = assetUrl || "";
      document.getElementById("imageInfoText").textContent =
        `${file.path} • ${DC.formatBytes(sizeBytes)} • ${storageTag}${missingText}`;
      document.getElementById("imageSnippetHint").textContent = `<img src="${file.path}">`;
      return;
    }

    // 3. Аудио-плеер
    if (file.kind === "audio") {
      showViewer("audioViewerWrap");
      const audioEl = document.getElementById("audioPreviewEl");
      audioEl.src = assetUrl || "";
      audioEl.load();
      document.getElementById("audioFileName").textContent = file.path.split("/").pop();
      document.getElementById("audioInfoText").textContent =
        `${file.mime || "audio"} • ${DC.formatBytes(sizeBytes)} • ${storageTag}${missingText}`;
      document.getElementById("audioSnippetHint").textContent = `<audio src="${file.path}" controls></audio>`;
      return;
    }

    // 4. Видео-плеер
    if (file.kind === "video") {
      showViewer("videoViewerWrap");
      const videoEl = document.getElementById("videoPreviewEl");
      videoEl.src = assetUrl || "";
      videoEl.load();
      document.getElementById("videoFileName").textContent = file.path.split("/").pop();
      document.getElementById("videoInfoText").textContent =
        `${file.mime || "video"} • ${DC.formatBytes(sizeBytes)} • ${storageTag}${missingText}`;
      document.getElementById("videoSnippetHint").textContent = `<video src="${file.path}" controls></video>`;
      return;
    }

    // 5. Шрифты и любые другие бинарные ресурсы
    showViewer("genericViewerWrap");
    document.getElementById("genericFileIcon").textContent = DC.getFileIcon(file);
    document.getElementById("genericFileName").textContent = file.path.split("/").pop();
    document.getElementById("genericInfoText").textContent =
      `${file.mime || "resource"} • ${DC.formatBytes(sizeBytes)} • ${storageTag}${missingText}`;

    const fontBox = document.getElementById("fontSpecimenBox");
    const fontSample = document.getElementById("fontSpecimenSample");
    const fontSmall = document.getElementById("fontSpecimenSmall");
    const snippetBox = document.getElementById("genericSnippetBox");

    if (file.kind === "font" && assetUrl) {
      fontBox.classList.remove("hidden");
      snippetBox.innerHTML = `Подключение в CSS: <code class="font-code accent-text font-semibold">@font-face { font-family: 'MyFont'; src: url('${DC.escapeHtml(file.path)}'); }</code>`;
      try {
        const fam = "DCFont_" + (file.assetId || "preview").replace(/[^a-zA-Z0-9]/g, "");
        const face = new FontFace(fam, `url(${assetUrl})`);
        await face.load();
        document.fonts.add(face);
        if (myToken === editorRenderToken) {
          fontSample.style.fontFamily = `'${fam}', sans-serif`;
          fontSmall.style.fontFamily = `'${fam}', sans-serif`;
        }
      } catch (err) {
        console.warn("Font preview load error:", err);
        fontSample.style.fontFamily = "";
        fontSmall.style.fontFamily = "";
      }
    } else {
      fontBox.classList.add("hidden");
      snippetBox.innerHTML = `Файл хранится в <code class="font-code accent-text">IndexedDB</code> и при сборке APK заливается напрямую в <code class="font-code accent-text">www/${DC.escapeHtml(file.path)}</code>.`;
    }
  };

  // =========================================================================
  // 2. ЖИВОЕ ПРЕВЬЮ (С ПОДДЕРЖКОЙ ВСЕХ МЕДИА ИЗ INDEXEDDB)
  // =========================================================================
  DC.updateStudioPreview = async function () {
    const myToken = ++previewRenderToken;
    DC.flushEditorToState();
    const proj = DC.getActiveProject();
    const iframe = document.getElementById("studioPreviewIframe");
    if (!iframe) return;

    if (!proj) {
      iframe.srcdoc = `<!DOCTYPE html><html><body style="font-family:sans-serif;display:grid;place-items:center;height:100vh;color:#888;">Нет активного проекта</body></html>`;
      return;
    }

    const html = await DC.bundleProjectToHTMLAsync(proj, { mode: "blob" });
    if (myToken !== previewRenderToken) return;
    iframe.srcdoc = html;
  };

  // Скачать весь проект одним HTML-файлом (встраивает медиа как dataURL)
  DC.downloadBundledHtml = async function () {
    DC.flushEditorToState();
    const proj = DC.getActiveProject();
    if (!proj) return;
    DC.showToast("Собираю автономный HTML...");
    const html = await DC.bundleProjectToHTMLAsync(proj, { mode: "dataurl" });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe = (proj.name || "duocraft_app").replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
    a.download = `${safe}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    DC.showToast("Файл HTML скачан!");
  };

  // =========================================================================
  // 3. ИНИЦИАЛИЗАЦИЯ РЕДАКТОРА, ПЛЕЕРОВ И ГОРЯЧИХ КЛАВИШ
  // =========================================================================
  DC.initEditor = function () {
    const ta = document.getElementById("codeTextarea");

    ta.addEventListener("input", () => {
      if (DC.flags.isSettingTextarea) return;
      const file = DC.getActiveFile();
      if (!file || file.kind !== "file") return;
      file.content = ta.value;
      updateCodeStats();
      DC.saveWorkspaceNow(false);

      clearTimeout(DC.timers.preview);
      DC.timers.preview = setTimeout(() => DC.updateStudioPreview(), 320);
    });

    ta.addEventListener("keyup", updateCodeStats);
    ta.addEventListener("click", updateCodeStats);

    // Tab -> 2 пробела
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const s = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = s + 2;
        ta.dispatchEvent(new Event("input"));
      }
    });

    // Анимация диска аудио-плеера при воспроизведении
    const audioEl = document.getElementById("audioPreviewEl");
    const discEl = document.getElementById("audioDiscIcon");
    if (audioEl && discEl) {
      audioEl.addEventListener("play", () => discEl.classList.add("is-playing"));
      audioEl.addEventListener("pause", () => discEl.classList.remove("is-playing"));
      audioEl.addEventListener("ended", () => discEl.classList.remove("is-playing"));
    }

    // Кнопки панели редактора
    document.getElementById("saveNowBtn").addEventListener("click", async () => {
      await DC.saveWorkspaceNow(true);
      await DC.updateStudioPreview();
      DC.showToast("Сохранено и обновлено ✓");
    });

    document.getElementById("copyCodeBtn").addEventListener("click", () => {
      const file = DC.getActiveFile();
      if (!file || file.kind !== "file") return;
      DC.copyToClipboardSafe(ta.value);
      DC.showToast(`Код ${file.path} скопирован!`);
    });

    document.getElementById("pasteClipboardBtn").addEventListener("click", async () => {
      const file = DC.getActiveFile();
      if (!file || file.kind !== "file") return;
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const text = await navigator.clipboard.readText();
          if (text) {
            ta.value = text;
            file.content = text;
            updateCodeStats();
            await DC.updateStudioPreview();
            await DC.saveWorkspaceNow(true);
            DC.showToast("Код вставлен из буфера!");
            return;
          }
        }
        ta.focus();
        DC.showToast("Нажмите Ctrl+V (или «Вставить» на телефоне) прямо в поле кода");
      } catch (e) {
        ta.focus();
        DC.showToast("Нажмите Ctrl+V / «Вставить» в поле кода");
      }
    });

    document.getElementById("clearCodeBtn").addEventListener("click", () => {
      const file = DC.getActiveFile();
      if (!file || file.kind !== "file") return;
      ta.value = "";
      file.content = "";
      updateCodeStats();
      DC.updateStudioPreview();
      DC.saveWorkspaceNow(false);
      DC.showToast("Поле очищено");
    });

    // Кнопки копирования пути и скачивания в просмотрщиках медиа
    document.getElementById("copyImagePathBtn").addEventListener("click", copyActivePath);
    document.getElementById("copyAudioPathBtn").addEventListener("click", copyActivePath);
    document.getElementById("copyVideoPathBtn").addEventListener("click", copyActivePath);
    document.getElementById("copyGenericPathBtn").addEventListener("click", copyActivePath);

    document.getElementById("downloadImageAssetBtn").addEventListener("click", downloadActiveAsset);
    document.getElementById("downloadAudioAssetBtn").addEventListener("click", downloadActiveAsset);
    document.getElementById("downloadVideoAssetBtn").addEventListener("click", downloadActiveAsset);
    document.getElementById("downloadGenericAssetBtn").addEventListener("click", downloadActiveAsset);

    // Обновить превью и скачать 1 файл HTML
    document.getElementById("refreshPreviewBtn").addEventListener("click", () => {
      DC.updateStudioPreview();
      DC.showToast("Превью обновлено");
    });

    document.getElementById("downloadSingleHtmlQuickBtn").addEventListener("click", DC.downloadBundledHtml);
    document.getElementById("apkDownloadHtmlBtn").addEventListener("click", DC.downloadBundledHtml);

    // Модалка горячих клавиш
    document.getElementById("openShortcutsBtn").addEventListener("click", () => DC.openModal("shortcutsModal"));
    document.getElementById("closeShortcutsBtn").addEventListener("click", () => DC.closeModal("shortcutsModal"));
    document.getElementById("shortcutsModal").addEventListener("click", (e) => {
      if (e.target.id === "shortcutsModal") DC.closeModal("shortcutsModal");
    });

    // Глобальные горячие клавиши
    window.addEventListener("keydown", async (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || "").toLowerCase();

      // Ctrl + Shift + S -> отправить партнёру
      if (mod && e.shiftKey && key === "s") {
        e.preventDefault();
        const proj = DC.getActiveProject();
        if (proj && typeof DC.publishProjectSnapshot === "function") {
          await DC.saveWorkspaceNow(true);
          await DC.publishProjectSnapshot(proj);
        }
        return;
      }

      // Ctrl + S -> сохранить и обновить превью
      if (mod && !e.shiftKey && key === "s") {
        e.preventDefault();
        await DC.saveWorkspaceNow(true);
        await DC.updateStudioPreview();
        DC.showToast("Сохранено (Ctrl+S) ✓");
        return;
      }

      // Ctrl + K -> быстрый поиск файлов
      if (mod && key === "k") {
        e.preventDefault();
        if (DC.state.mainMode !== "studio" && typeof DC.setMainMode === "function") {
          DC.setMainMode("studio");
        }
        const searchEl = document.getElementById("fileSearchInput");
        if (searchEl) {
          searchEl.focus();
          searchEl.select();
        }
        return;
      }

      // Ctrl + Enter -> принудительно обновить превью
      if (mod && e.key === "Enter") {
        e.preventDefault();
        await DC.updateStudioPreview();
        DC.showToast("Превью обновлено");
        return;
      }

      // Escape -> закрыть активные модалки
      if (e.key === "Escape") {
        DC.closeAllClosableModals();
        return;
      }

      // Shift + ? (вне инпутов) -> открыть шпаргалку по клавишам
      const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
      if (e.key === "?" && tag !== "input" && tag !== "textarea" && tag !== "select") {
        DC.openModal("shortcutsModal");
      }
    });
  };
})();