/* =========================================================================
   DUOCRAFT 2.0 — INDEXEDDB (ТЯЖЁЛЫЕ МЕДИА), LOCALSTORAGE, FIRESTORE И UI-УТИЛИТЫ
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. INDEXEDDB ХРАНИЛИЩЕ ДЛЯ МЕДИАФАЙЛОВ (АУДИО, ВИДЕО, ФОТО, ШРИФТЫ, BIN)
  // =========================================================================
  const IDB_NAME = "duocraft_media_db_v2";
  const IDB_VERSION = 1;
  const IDB_STORE = "assets";

  let idbPromise = null;
  const blobUrlCache = new Map(); // assetId -> objectURL

  function openMediaDB() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB не поддерживается в этом браузере"));
        return;
      }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (e) => {
        const database = e.target.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Ошибка открытия IndexedDB"));
    });
    return idbPromise;
  }

  DC.idb = {
    generateId() {
      return "ast_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    },

    async putAsset(assetId, blob, meta = {}) {
      const database = await openMediaDB();
      return new Promise((resolve, reject) => {
        const tx = database.transaction(IDB_STORE, "readwrite");
        const store = tx.objectStore(IDB_STORE);
        const record = {
          id: assetId,
          blob,
          mime: meta.mime || blob.type || "application/octet-stream",
          size: blob.size || meta.size || 0,
          name: meta.name || "",
          updatedAt: Date.now()
        };
        store.put(record);
        tx.oncomplete = () => {
          // Инвалидируем старый ObjectURL если обновлялся тот же assetId
          if (blobUrlCache.has(assetId)) {
            URL.revokeObjectURL(blobUrlCache.get(assetId));
            blobUrlCache.delete(assetId);
          }
          resolve(record);
        };
        tx.onerror = () => reject(tx.error || new Error("Ошибка записи в IndexedDB"));
      });
    },

    async getAsset(assetId) {
      if (!assetId) return null;
      try {
        const database = await openMediaDB();
        return await new Promise((resolve, reject) => {
          const tx = database.transaction(IDB_STORE, "readonly");
          const store = tx.objectStore(IDB_STORE);
          const req = store.get(assetId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
      } catch (err) {
        console.warn("IDB getAsset error:", err);
        return null;
      }
    },

    async deleteAsset(assetId) {
      if (!assetId) return;
      if (blobUrlCache.has(assetId)) {
        URL.revokeObjectURL(blobUrlCache.get(assetId));
        blobUrlCache.delete(assetId);
      }
      try {
        const database = await openMediaDB();
        await new Promise((resolve, reject) => {
          const tx = database.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).delete(assetId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch (err) {
        console.warn("IDB deleteAsset error:", err);
      }
    },

    async getObjectUrl(assetId) {
      if (!assetId) return "";
      if (blobUrlCache.has(assetId)) return blobUrlCache.get(assetId);
      const record = await this.getAsset(assetId);
      if (!record || !record.blob) return "";
      const url = URL.createObjectURL(record.blob);
      blobUrlCache.set(assetId, url);
      return url;
    },

    blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("Ошибка чтения Blob"));
        reader.readAsDataURL(blob);
      });
    },

    async getDataUrl(assetId) {
      const record = await this.getAsset(assetId);
      if (!record || !record.blob) return "";
      return await this.blobToDataUrl(record.blob);
    },

    async getBase64(assetId) {
      const dataUrl = await this.getDataUrl(assetId);
      const idx = dataUrl.indexOf(",");
      return idx >= 0 ? dataUrl.slice(idx + 1) : "";
    },

    revokeAll() {
      blobUrlCache.forEach((url) => URL.revokeObjectURL(url));
      blobUrlCache.clear();
    }
  };

  // =========================================================================
  // 2. LOCALSTORAGE И FIRESTORE ДОСТУП
  // =========================================================================
  DC.readLS = function (key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  };

  DC.writeLS = function (key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      console.warn("localStorage quota warning:", e);
      return false;
    }
  };

  DC.fsDoc = function (docName) {
    if (!DC.db || !DC.state.roomCode) return null;
    return DC.db
      .collection("duocraft_rooms")
      .doc(DC.state.roomCode)
      .collection("data")
      .doc(docName);
  };

  // =========================================================================
  // 3. ТОСТЫ, БУФЕР ОБМЕНА, СТАТУС ОБЛАКА И АНИМИРОВАННЫЕ МОДАЛКИ
  // =========================================================================
  DC.showToast = function (msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(DC.timers.toast);
    DC.timers.toast = setTimeout(() => {
      el.classList.remove("is-visible");
    }, 2600);
  };

  DC.copyToClipboardSafe = function (text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  };

  DC.setSyncStatus = function (mode) {
    const dot = document.getElementById("syncDot");
    const label = document.getElementById("syncLabel");
    if (!dot || !label) return;
    dot.className = "w-1.5 h-1.5 rounded-full shrink-0";
    if (mode === "ok") {
      dot.classList.add("bg-emerald-400");
      label.textContent = "Облако OK";
    } else if (mode === "syncing") {
      dot.classList.add("bg-sky-400", "animate-pulse");
      label.textContent = "Синхронизация...";
    } else {
      dot.classList.add("bg-amber-400");
      label.textContent = "Локально";
    }
  };

  DC.openModal = function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden");
    el.classList.add("flex");
    // Перезапускаем анимацию появления
    el.classList.remove("is-open");
    void el.offsetWidth;
    el.classList.add("is-open");
  };

  DC.closeModal = function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("is-open");
    el.classList.add("hidden");
    el.classList.remove("flex");
  };

  DC.closeAllClosableModals = function () {
    const closable = ["apkModal", "themeModal", "shortcutsModal", "fullscreenModal", "myReviewsModal", "promptModal", "confirmModal"];
    let closedAny = false;
    closable.forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.classList.contains("hidden")) {
        if (id === "fullscreenModal") {
          const iframe = document.getElementById("fullscreenIframe");
          if (iframe) iframe.srcdoc = "";
        }
        DC.closeModal(id);
        closedAny = true;
      }
    });
    // roomModal закрываем только если пользователь уже вошёл в комнату
    const roomClose = document.getElementById("closeRoomModalBtn");
    const roomModal = document.getElementById("roomModal");
    if (!closedAny && roomModal && !roomModal.classList.contains("hidden") && roomClose && !roomClose.classList.contains("hidden")) {
      DC.closeModal("roomModal");
    }
  };

  // Кастомный prompt
  DC.showCustomPrompt = function ({ title, subtitle = "", placeholder = "", defaultValue = "", chips = [], confirmText = "Готово" }) {
    return new Promise((resolve) => {
      const input = document.getElementById("promptInput");
      const chipsBox = document.getElementById("promptChips");

      document.getElementById("promptTitle").textContent = title;
      document.getElementById("promptSubtitle").textContent = subtitle;
      document.getElementById("promptConfirmBtn").textContent = confirmText;
      input.placeholder = placeholder;
      input.value = defaultValue;

      chipsBox.innerHTML = "";
      chips.forEach((chip) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dc-btn px-2.5 py-1 rounded-lg dc-surface-2 border dc-border font-code text-[11px] hover:opacity-85 cursor-pointer";
        b.textContent = chip;
        b.onclick = () => {
          input.value = chip;
          input.focus();
        };
        chipsBox.appendChild(b);
      });

      DC.openModal("promptModal");
      setTimeout(() => {
        input.focus();
        input.select();
      }, 45);

      const done = (val) => {
        DC.closeModal("promptModal");
        document.getElementById("promptConfirmBtn").onclick = null;
        document.getElementById("promptCancelBtn").onclick = null;
        document.getElementById("promptCloseBtn").onclick = null;
        input.onkeydown = null;
        resolve(val);
      };

      document.getElementById("promptConfirmBtn").onclick = () => done(input.value.trim());
      document.getElementById("promptCancelBtn").onclick = () => done(null);
      document.getElementById("promptCloseBtn").onclick = () => done(null);
      input.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          done(input.value.trim());
        }
        if (e.key === "Escape") done(null);
      };
    });
  };

  // Кастомный confirm
  DC.showCustomConfirm = function (title, text, okText = "Удалить") {
    return new Promise((resolve) => {
      document.getElementById("confirmTitle").textContent = title;
      document.getElementById("confirmText").textContent = text;
      document.getElementById("confirmOkBtn").textContent = okText;
      DC.openModal("confirmModal");

      const done = (val) => {
        DC.closeModal("confirmModal");
        document.getElementById("confirmOkBtn").onclick = null;
        document.getElementById("confirmCancelBtn").onclick = null;
        resolve(val);
      };

      document.getElementById("confirmOkBtn").onclick = () => done(true);
      document.getElementById("confirmCancelBtn").onclick = () => done(false);
    });
  };

  // =========================================================================
  // 4. СЖАТИЕ ЛЁГКИХ КАРТИНОК (ДЛЯ СИНХРОНИЗАЦИИ ЧЕРЕЗ FIRESTORE)
  // =========================================================================
  DC.compressImageToDataURL = function (file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Ошибка чтения файла"));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Файл не является картинкой"));
        img.onload = () => {
          const maxDim = 820;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          let out = canvas.toDataURL("image/webp", 0.78);
          if (!out.startsWith("data:image/webp")) {
            out = canvas.toDataURL("image/jpeg", 0.78);
          }
          resolve({ dataUrl: out, width, height });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  // =========================================================================
  // 5. РАБОТА С АКТИВНЫМ ПРОЕКТОМ, ФАЙЛОМ И СОХРАНЕНИЕМ В ОБЛАКО
  // =========================================================================
  DC.getActiveProject = function () {
    return DC.state.projects.find((p) => p.id === DC.state.activeProjectId) || null;
  };

  DC.getActiveFile = function () {
    const proj = DC.getActiveProject();
    if (!proj || !DC.state.activeFilePath) return null;
    return proj.files.find((f) => f.path === DC.state.activeFilePath) || null;
  };

  DC.flushEditorToState = function () {
    const file = DC.getActiveFile();
    const proj = DC.getActiveProject();
    if (!file || !proj || file.kind !== "file") return;
    const ta = document.getElementById("codeTextarea");
    if (ta && file.content !== ta.value) {
      file.content = ta.value;
      proj.updatedAt = Date.now();
    }
  };

  // Обновляет индикатор кол-ва файлов и объёма IndexedDB внизу левой панели
  DC.updateStorageFooter = function () {
    const proj = DC.getActiveProject();
    const countEl = document.getElementById("fileCountLabel");
    const mediaEl = document.getElementById("mediaStorageHint");
    if (!countEl || !mediaEl) return;
    if (!proj) {
      countEl.textContent = "0 файлов";
      mediaEl.textContent = "IndexedDB: 0 Б";
      return;
    }
    const realFiles = proj.files.filter((f) => f.kind !== "folder");
    const idbFiles = realFiles.filter((f) => f.storage === "idb");
    const idbBytes = idbFiles.reduce((acc, f) => acc + (Number(f.size) || 0), 0);

    countEl.textContent = `${realFiles.length} файл(ов)`;
    mediaEl.textContent = idbFiles.length
      ? `IndexedDB: ${idbFiles.length} (${DC.formatBytes(idbBytes)})`
      : "IndexedDB: пусто";
  };

  // Подготавливаем проекты к сохранению: для файлов в IndexedDB поле content всегда пустое (""),
  // чтобы не раздувать localStorage и Firestore > 1 МБ.
  function sanitizeProjectsForCloud(projects) {
    return projects.map((proj) => ({
      id: proj.id,
      name: proj.name,
      updatedAt: proj.updatedAt || Date.now(),
      files: (proj.files || []).map((f) => {
        const clean = {
          path: DC.normalizePath(f.path),
          kind: f.kind || "file",
          content: f.storage === "idb" ? "" : (f.content || "")
        };
        if (f.storage === "idb") {
          clean.storage = "idb";
          clean.assetId = f.assetId || "";
          clean.mime = f.mime || DC.getMimeFromPath(f.path);
          clean.size = Number(f.size) || 0;
        } else if (f.mime) {
          clean.mime = f.mime;
        }
        if (typeof f.order === "number") {
          clean.order = f.order;
        }
        return clean;
      })
    }));
  }

  DC.saveWorkspaceNow = async function (immediateCloud = false) {
    DC.flushEditorToState();
    DC.updateStorageFooter();

    const sanitized = sanitizeProjectsForCloud(DC.state.projects);
    const payload = {
      projects: sanitized,
      activeProjectId: DC.state.activeProjectId,
      updatedAt: Date.now(),
      updatedBy: DC.CLIENT_ID
    };

    DC.state.lastLocalWriteAt = payload.updatedAt;
    DC.writeLS(`${DC.state.role}_ws`, payload);

    const hint = document.getElementById("saveStateHint");
    const pushCloud = async () => {
      const ref = DC.fsDoc(`${DC.state.role}_ws`);
      if (!ref) {
        DC.setSyncStatus("local");
        if (hint) hint.textContent = "• локально";
        return;
      }
      try {
        const jsonSize = JSON.stringify(payload).length;
        if (jsonSize > 940000) {
          DC.showToast("Слишком большой объём встроенных данных (лимит облака 1 МБ)");
          if (hint) hint.textContent = "• лимит 1 МБ";
          return;
        }
        DC.setSyncStatus("syncing");
        await ref.set(payload);
        DC.setSyncStatus("ok");
        if (hint) hint.textContent = "• в облаке ✓";
      } catch (err) {
        console.error("Firestore save workspace error:", err);
        DC.setSyncStatus("local");
        if (hint) hint.textContent = "• локально";
      }
    };

    clearTimeout(DC.timers.saveCloud);
    if (immediateCloud) {
      await pushCloud();
    } else {
      if (hint) hint.textContent = "• сохраняю...";
      DC.timers.saveCloud = setTimeout(pushCloud, 650);
    }
  };

  DC.saveReviewsData = async function () {
    DC.writeLS("reviews", DC.state.reviewsData);
    const ref = DC.fsDoc("reviews");
    if (ref) {
      try {
        await ref.set(DC.state.reviewsData);
        DC.setSyncStatus("ok");
      } catch (err) {
        console.error("Firestore reviews error:", err);
        DC.setSyncStatus("local");
      }
    }
  };
})();