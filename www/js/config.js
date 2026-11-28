/* =========================================================================
   DUOCRAFT 2.0 — КОНФИГУРАЦИЯ, FIREBASE, WORKFLOW YAML И СОСТОЯНИЕ
   ========================================================================= */
(function () {
  const DC = (window.DC = window.DC || {});

  // 1. Точный конфиг Firebase Firestore (коллекция `duocraft_rooms`)
  const firebaseConfig = {
    apiKey: "AIzaSyB4rUBDRQ8VcjPapAzcAo-W1IKoCqgcwWA",
    authDomain: "mur-calendar.firebaseapp.com",
    projectId: "mur-calendar",
    storageBucket: "mur-calendar.firebasestorage.app",
    messagingSenderId: "1015823190163",
    appId: "1:1015823190163:web:2ce025f850310e5ee16566"
  };

  DC.db = null;
  DC.isCloudConnected = false;

  try {
    if (typeof firebase !== "undefined") {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      DC.db = firebase.firestore();
      DC.isCloudConnected = true;
    }
  } catch (err) {
    console.error("Firebase init error:", err);
    DC.db = null;
    DC.isCloudConnected = false;
  }

  // 2. Обновлённый Workflow YAML для GitHub Actions
  // Включает @capacitor/filesystem и @capacitor/share для сохранения .html/.apk на Android
  DC.BUILD_APK_YAML = `name: Build DuoCraft APK

on:
  push:
    paths:
      - 'app-config.json'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Setup Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Read App Config
        id: cfg
        run: |
          APP_NAME=$(node -e "const c=require('./app-config.json'); console.log(c.appName || 'DuoCraft App')")
          APP_ID=$(node -e "const c=require('./app-config.json'); console.log(c.appId || 'com.duocraft.app')")
          echo "app_name=$APP_NAME" >> $GITHUB_OUTPUT
          echo "app_id=$APP_ID" >> $GITHUB_OUTPUT

      - name: Install Capacitor & Build APK
        run: |
          rm -rf android package.json package-lock.json capacitor.config.*
          npm init -y
          npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/filesystem @capacitor/share
          npx cap init "\${{ steps.cfg.outputs.app_name }}" "\${{ steps.cfg.outputs.app_id }}" --web-dir www
          npx cap add android
          npx cap sync android
          cd android
          chmod +x gradlew
          ./gradlew assembleDebug
          cp app/build/outputs/apk/debug/app-debug.apk ../duocraft-app.apk

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: duocraft-apk
          path: duocraft-app.apk
          retention-days: 7

      - name: Publish Latest APK Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: latest-apk
          name: DuoCraft Latest APK
          body: "Автоматически собранный APK из студии DuoCraft 2.0"
          files: duocraft-app.apk
          overwrite_files: true
`;

  // 3. Константы ролей, реакций и вариаций «Переливов»
  DC.CLIENT_ID = "cli_" + Math.random().toString(36).slice(2, 10);

  DC.ROLE_META = {
    anton: { name: "Антон", emoji: "⚡" },
    kristina: { name: "Кристина", emoji: "🐾" }
  };

  DC.REACT_EMOJIS = {
    heart: "❤️",
    fire: "🔥",
    purr: "🐾",
    love: "😍",
    sparkle: "✨"
  };

  DC.RAINBOW_STYLES = {
    classic: "Классическая радуга",
    cyber: "Кибер-неон",
    aurora: "Северное сияние",
    sunset: "Закат",
    acid: "Кислотный"
  };

  // 4. Глобальное состояние приложения
  DC.state = {
    roomCode: "LOVE26",
    role: "anton",
    mainMode: "studio",
    mobileTab: "files",

    themePreset: "minimal",
    accentColor: "#7c5cff",
    rainbowMode: false,
    rainbowStyle: "classic",

    projects: [],
    activeProjectId: null,
    activeFilePath: null,
    selectedFolder: "",
    collapsedFolders: new Set(),
    searchQuery: "",
    lastLocalWriteAt: 0,

    myPublished: null,
    partnerPublished: null,
    lastSeenPartnerUpdatedAt: 0,
    reviewsData: {
      list: [],
      reactions: {
        anton: { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 },
        kristina: { heart: 0, fire: 0, purr: 0, love: 0, sparkle: 0 }
      }
    },
    selectedRating: 5,

    fullscreenSource: "studio",
    lastApkBuild: null
  };

  DC.unsubs = {
    ws: null,
    myPub: null,
    partnerPub: null,
    reviews: null
  };

  DC.timers = {
    saveCloud: null,
    preview: null,
    toast: null,
    apkPoll: null,
    apkElapsed: null
  };

  DC.flags = {
    isSettingTextarea: false
  };

  // 5. Классификация всех типов файлов
  const TEXT_EXTS = new Set([
    "html", "htm", "css", "scss", "less", "js", "mjs", "cjs", "ts", "jsx", "tsx",
    "json", "txt", "md", "xml", "svg", "yml", "yaml", "env", "csv", "ini", "sql"
  ]);
  const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "avif"]);
  const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "opus", "weba"]);
  const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v", "ogv", "mkv"]);
  const FONT_EXTS = new Set(["ttf", "otf", "woff", "woff2", "eot"]);

  const MIME_MAP = {
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    js: "application/javascript",
    mjs: "application/javascript",
    json: "application/json",
    txt: "text/plain",
    md: "text/markdown",
    xml: "application/xml",
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    ico: "image/x-icon",
    avif: "image/avif",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    aac: "audio/aac",
    flac: "audio/flac",
    opus: "audio/opus",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    ogv: "video/ogg",
    ttf: "font/ttf",
    otf: "font/otf",
    woff: "font/woff",
    woff2: "font/woff2",
    pdf: "application/pdf",
    zip: "application/zip",
    apk: "application/vnd.android.package-archive"
  };

  DC.getPartnerRole = function () {
    return DC.state.role === "anton" ? "kristina" : "anton";
  };

  DC.normalizePath = function (p) {
    return String(p || "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/\/{2,}/g, "/")
      .replace(/^(\.\/|\/)+/, "")
      .replace(/\/+$/, "");
  };

  DC.getExtension = function (path) {
    const clean = DC.normalizePath(path).toLowerCase();
    const base = clean.split("/").pop() || "";
    const idx = base.lastIndexOf(".");
    return idx > 0 ? base.slice(idx + 1) : "";
  };

  DC.getMimeFromPath = function (path, fallbackMime) {
    const ext = DC.getExtension(path);
    return MIME_MAP[ext] || fallbackMime || "application/octet-stream";
  };

  DC.detectFileKind = function (filename, mime) {
    const ext = DC.getExtension(filename);
    const m = String(mime || "").toLowerCase();

    if (ext === "svg") return "file";
    if (IMAGE_EXTS.has(ext) || m.startsWith("image/")) return "image";
    if (AUDIO_EXTS.has(ext) || m.startsWith("audio/")) return "audio";
    if (VIDEO_EXTS.has(ext) || m.startsWith("video/")) return "video";
    if (FONT_EXTS.has(ext) || m.startsWith("font/") || m.includes("font")) return "font";
    if (TEXT_EXTS.has(ext) || m.startsWith("text/") || m.includes("json") || m.includes("javascript")) return "file";
    return "binary";
  };

  DC.defaultFolderForKind = function (kind) {
    if (kind === "image") return "img";
    if (kind === "audio") return "audio";
    if (kind === "video") return "video";
    if (kind === "font") return "fonts";
    if (kind === "binary") return "assets";
    return "";
  };

  DC.getFileIcon = function (item, isCollapsed) {
    if (!item) return "📄";
    if (item.kind === "folder") return isCollapsed ? "📁" : "📂";
    if (item.kind === "image") return "🖼️";
    if (item.kind === "audio") return "🎵";
    if (item.kind === "video") return "🎬";
    if (item.kind === "font") return "🔤";
    if (item.kind === "binary") return "📦";

    const ext = DC.getExtension(item.path);
    if (ext === "html" || ext === "htm") return "🌐";
    if (ext === "css" || ext === "scss") return "🎨";
    if (ext === "js" || ext === "mjs" || ext === "ts") return "⚡";
    if (ext === "json") return "🧾";
    if (ext === "svg") return "✨";
    if (ext === "md" || ext === "txt") return "📝";
    return "📄";
  };

  DC.escapeHtml = function (str) {
    return String(str || "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  };

  DC.escapeRegExp = function (str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  };

  DC.formatBytes = function (bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} Б`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} КБ`;
    return `${(n / (1024 * 1024)).toFixed(2)} МБ`;
  };

  // 6. Универсальное сохранение файлов (ПК / Мобильный браузер / Нативный APK Android)
  DC.blobToPureBase64 = function (blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(reader.error || new Error("Ошибка чтения Blob"));
      reader.readAsDataURL(blob);
    });
  };

  // Возвращает объект { ok: boolean, mode: 'native' | 'share' | 'web' | 'error', savedPath?: string }
  DC.saveFileUniversal = async function (blob, filename, mimeType) {
    const safeName = String(filename || "file.bin").replace(/[\\/:*?"<>|]/g, "_");
    const mime = mimeType || (blob && blob.type) || DC.getMimeFromPath(safeName);
    const cap = window.Capacitor;
    const isNative = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    const isWebView = isNative || /;\s*wv\)/i.test(navigator.userAgent || "");

    // А) Нативный Capacitor APK: сохраняем в Documents/DuoCraft/ + открываем шторку Android Share
    if (cap && cap.Plugins && cap.Plugins.Filesystem) {
      const { Filesystem, Share } = cap.Plugins;
      try {
        const base64Data = await DC.blobToPureBase64(blob);
        let savedPath = "";
        let shareUri = "";

        if (typeof Filesystem.requestPermissions === "function") {
          try { await Filesystem.requestPermissions(); } catch (e) {}
        }

        // Пишем файл в Documents/DuoCraft/
        try {
          const targetPath = `DuoCraft/${safeName}`;
          const docRes = await Filesystem.writeFile({
            path: targetPath,
            data: base64Data,
            directory: "DOCUMENTS",
            recursive: true
          });
          savedPath = `Documents/${targetPath}`;
          shareUri = (docRes && docRes.uri) || "";
        } catch (docErr) {
          // Фоллбек на уникальное имя, если Scoped Storage не дал перезаписать старый файл
          try {
            const dot = safeName.lastIndexOf(".");
            const stamp = Date.now().toString().slice(-4);
            const altName = dot > 0
              ? `${safeName.slice(0, dot)}_${stamp}${safeName.slice(dot)}`
              : `${safeName}_${stamp}`;
            const altPath = `DuoCraft/${altName}`;
            const altRes = await Filesystem.writeFile({
              path: altPath,
              data: base64Data,
              directory: "DOCUMENTS",
              recursive: true
            });
            savedPath = `Documents/${altPath}`;
            shareUri = (altRes && altRes.uri) || "";
          } catch (altErr) {
            console.warn("Documents write skipped, using CACHE:", altErr);
          }
        }

        // Кладём копию в CACHE, чтобы FileProvider в Share гарантированно открыл файл на любом Android
        if (Share && typeof Share.share === "function") {
          try {
            const cacheRes = await Filesystem.writeFile({
              path: safeName,
              data: base64Data,
              directory: "CACHE",
              recursive: true
            });
            if (cacheRes && cacheRes.uri) {
              shareUri = cacheRes.uri;
            }
          } catch (cacheErr) {
            console.warn("Cache write warning:", cacheErr);
          }
        }

        if (savedPath && typeof DC.showToast === "function") {
          DC.showToast(`Сохранено: ${savedPath} ✅`);
        }

        if (Share && typeof Share.share === "function" && shareUri) {
          try {
            await Share.share({
              title: safeName,
              url: shareUri,
              dialogTitle: `Сохранить или открыть ${safeName}`
            });
          } catch (shareErr) {
            // Если пользователь просто закрыл шторку Share — файл всё равно уже лежит в Documents/DuoCraft
          }
        }

        return { ok: true, mode: "native", savedPath };
      } catch (nativeErr) {
        console.error("Native saveFileUniversal error:", nativeErr);
        if (typeof DC.showToast === "function") {
          DC.showToast("Ошибка записи на телефон: " + (nativeErr.message || "нет доступа"));
        }
        return { ok: false, mode: "error" };
      }
    }

    // Б) Если это Android WebView (старый APK без плагинов Filesystem/Share)
    if (isWebView) {
      try {
        if (navigator.share && navigator.canShare) {
          const fileObj = new File([blob], safeName, { type: mime });
          if (navigator.canShare({ files: [fileObj] })) {
            await navigator.share({ files: [fileObj], title: safeName });
            return { ok: true, mode: "share" };
          }
        }
      } catch (webShareErr) {
        if (webShareErr && webShareErr.name === "AbortError") {
          return { ok: false, mode: "share" };
        }
      }

      if (typeof DC.showToast === "function") {
        DC.showToast("Обнови build-apk.yml и пересобери APK — в старом APK Android блокирует blob-скачивание!");
      }
      return { ok: false, mode: "error" };
    }

    // В) Обычный браузер (ПК или мобильный браузер) — классическое скачивание в Загрузки
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true, mode: "web" };
  };
})();
