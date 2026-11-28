/* =========================================================================
   DUOCRAFT 2.0 — ОБЛАЧНАЯ СБОРКА APK (GITHUB API + WWW/ МЕДИА + JSZIP)
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. НАСТРОЙКИ GITHUB И БАЗОВЫЕ ХЕЛПЕРЫ
  // =========================================================================
  function loadGhSettingsUI() {
    const saved = DC.readLS("duocraft_gh_settings", { owner: "", repo: "duocraft-apk", token: "" });
    document.getElementById("ghOwnerInput").value = saved.owner || "";
    document.getElementById("ghRepoInput").value = saved.repo || "duocraft-apk";
    document.getElementById("ghTokenInput").value = saved.token || "";

    const configured = Boolean(saved.owner && saved.repo && saved.token);
    document.getElementById("ghConfiguredTag").classList.toggle("hidden", !configured);
    document.getElementById("ghSettingsBody").classList.toggle("hidden", configured);
    document.getElementById("ghChevron").style.transform = configured ? "rotate(-90deg)" : "rotate(0deg)";
  }

  function saveGhSettingsFromUI() {
    const settings = {
      owner: document.getElementById("ghOwnerInput").value.trim(),
      repo: document.getElementById("ghRepoInput").value.trim() || "duocraft-apk",
      token: document.getElementById("ghTokenInput").value.trim()
    };
    DC.writeLS("duocraft_gh_settings", settings);
    const configured = Boolean(settings.owner && settings.repo && settings.token);
    document.getElementById("ghConfiguredTag").classList.toggle("hidden", !configured);
    return settings;
  }

  function translitSlug(str) {
    const map = {
      а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
      к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
      х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ы: "y", э: "e", ю: "yu", я: "ya"
    };
    const clean = String(str || "app")
      .toLowerCase()
      .split("")
      .map((c) => map[c] || c)
      .join("")
      .replace(/[^a-z0-9]/g, "");
    return (clean || "app").slice(0, 18);
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function encodeRepoPath(path) {
    return DC.normalizePath(path)
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
  }

  // Загрузка текстового или бинарного (already base64) файла в репозиторий через GitHub Contents API
  async function githubPutFile({ owner, repo, token, path, contentBase64, contentStr, message }) {
    const encodedPath = encodeRepoPath(path);
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json"
    };

    // 1. Проверяем, есть ли файл, чтобы получить его текущий SHA
    let sha = null;
    const getRes = await fetch(apiUrl, { headers, cache: "no-store" });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha || null;
    } else if (getRes.status === 401 || getRes.status === 403) {
      throw new Error("Ошибка доступа (401/403). Проверьте GitHub Token — нужны права repo + workflow.");
    } else if (getRes.status !== 404) {
      throw new Error(`Ошибка GitHub при проверке ${path} (код ${getRes.status}).`);
    }

    // 2. Загружаем обновлённый файл
    const b64 = typeof contentBase64 === "string" ? contentBase64 : utf8ToBase64(contentStr || "");
    const body = { message, content: b64 };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify(body)
    });

    if (!putRes.ok) {
      const errData = await putRes.json().catch(() => ({}));
      if (putRes.status === 401 || putRes.status === 403) {
        if (path.startsWith(".github/workflows/")) {
          throw new Error("Токену не хватает права «workflow» (403). Включите галочку workflow в настройках PAT на GitHub.");
        }
        throw new Error("Токен GitHub отклонён (401/403). Проверьте права доступа токена (repo / Contents Write).");
      }
      if (putRes.status === 404) {
        throw new Error(`Репозиторий ${owner}/${repo} не найден (404). Проверьте логин и имя репозитория.`);
      }
      throw new Error(`Не удалось загрузить ${path} (${putRes.status}): ${errData.message || "ошибка API"}`);
    }

    return await putRes.json();
  }

  function stopApkPolling() {
    clearInterval(DC.timers.apkPoll);
    clearInterval(DC.timers.apkElapsed);
    DC.timers.apkPoll = null;
    DC.timers.apkElapsed = null;
  }

  function setApkStatusUI({ title, desc, stateKind = "working", progress = null, showDownload = false, runUrl = null }) {
    const box = document.getElementById("apkBuildStatusBox");
    const titleEl = document.getElementById("apkStatusTitle");
    const descEl = document.getElementById("apkStatusDesc");
    const barEl = document.getElementById("apkProgressBar");
    const dlBtn = document.getElementById("apkDownloadBtn");
    const logLink = document.getElementById("apkRunLogLink");

    box.classList.remove("hidden");

    let dotHtml = `<span class="w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping inline-block"></span>`;
    if (stateKind === "success") dotHtml = `<span>✅</span>`;
    if (stateKind === "error") dotHtml = `<span>❌</span>`;

    titleEl.innerHTML = `${dotHtml}<span>${DC.escapeHtml(title)}</span>`;
    descEl.textContent = desc || "";

    if (typeof progress === "number" && barEl) {
      barEl.style.width = `${Math.max(4, Math.min(100, progress))}%`;
    }

    dlBtn.classList.toggle("hidden", !showDownload);

    if (runUrl) {
      logLink.href = runUrl;
      logLink.classList.remove("hidden");
    } else {
      logLink.classList.add("hidden");
    }
  }

  // =========================================================================
  // 2. УМНОЕ СКАЧИВАНИЕ ЧИСТОГО .APK ЧЕРЕЗ GITHUB API + РАСПАКОВКА ZIP (JSZIP)
  // =========================================================================
  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Проверяет сигнатуру ZIP (PK\x03\x04) и распаковывает .apk прямо в браузере через JSZip
  async function extractApkFromBlobIfZip(blob) {
    const headBytes = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    const isZip = headBytes[0] === 0x50 && headBytes[1] === 0x4b;

    if (!isZip) {
      return blob; // Уже чистый бинарный APK (или не ZIP)
    }

    // Примечание: сам .apk по формату тоже ZIP (содержит AndroidManifest.xml / classes.dex).
    // Если внутри архива лежит файл *.apk — значит это обёртка-артефакт GitHub Actions и его надо распаковать!
    if (typeof window.JSZip === "undefined") {
      return blob;
    }

    const zip = await window.JSZip.loadAsync(blob);
    const entries = Object.keys(zip.files);
    const nestedApkName = entries.find((name) => !zip.files[name].dir && name.toLowerCase().endsWith(".apk"));

    if (nestedApkName) {
      const apkBuffer = await zip.files[nestedApkName].async("arraybuffer");
      return new Blob([apkBuffer], { type: "application/vnd.android.package-archive" });
    }

    // Если внутри нет вложенного .apk, но есть AndroidManifest.xml — значит сам blob и есть чистый .apk
    return new Blob([blob], { type: "application/vnd.android.package-archive" });
  }

  async function downloadReadyApk() {
    const build = DC.state.lastApkBuild;
    const gh = build || saveGhSettingsFromUI();
    if (!gh.owner || !gh.repo || !gh.token) {
      DC.showToast("Заполните настройки GitHub");
      return;
    }

    const dlBtn = document.getElementById("apkDownloadBtn");
    const dlLabel = document.getElementById("apkDownloadBtnLabel");
    const safeFileName = `${translitSlug(gh.appName || "duocraft") || "duocraft-app"}.apk`;

    dlBtn.disabled = true;
    dlBtn.style.opacity = "0.75";

    const apiHeaders = {
      Authorization: `Bearer ${gh.token}`,
      Accept: "application/vnd.github+json"
    };

    try {
      // СТРАТЕГИЯ 1: Скачиваем артефакт сборки через GitHub Actions Artifacts API и распаковываем ZIP в браузере
      if (gh.runId) {
        dlLabel.textContent = "Ищу артефакт сборки...";
        const artUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/actions/runs/${gh.runId}/artifacts`;
        const artRes = await fetch(artUrl, { headers: apiHeaders, cache: "no-store" });

        if (artRes.ok) {
          const artData = await artRes.json();
          const artifacts = Array.isArray(artData.artifacts) ? artData.artifacts : [];
          const apkArt =
            artifacts.find((a) => !a.expired && /apk/i.test(a.name)) ||
            artifacts.find((a) => !a.expired);

          if (apkArt && apkArt.archive_download_url) {
            dlLabel.textContent = "Скачиваю артефакт из GitHub...";
            const zipRes = await fetch(apkArt.archive_download_url, {
              headers: { Authorization: `Bearer ${gh.token}` }
            });

            if (zipRes.ok) {
              const rawBlob = await zipRes.blob();
              dlLabel.textContent = "Распаковываю чистый .apk...";
              const apkBlob = await extractApkFromBlobIfZip(rawBlob);
              triggerBlobDownload(apkBlob, safeFileName);
              DC.showToast(`Чистый ${safeFileName} скачан! 🎉`);
              return;
            }
          }
        }
      }

      // СТРАТЕГИЯ 2: Получаем реальный asset из релиза latest-apk через GitHub Releases API (без 404)
      dlLabel.textContent = "Проверяю релиз latest-apk...";
      const relUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/releases/tags/latest-apk`;
      const relRes = await fetch(relUrl, { headers: apiHeaders, cache: "no-store" });

      if (relRes.ok) {
        const rel = await relRes.json();
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const apkAsset = assets.find((a) => /\.apk$/i.test(a.name)) || assets[0];

        if (apkAsset) {
          dlLabel.textContent = "Загружаю .apk из релиза...";
          // Пробуем авторизованное скачивание через asset API URL (работает и для приватных репозиториев)
          try {
            const binRes = await fetch(apkAsset.url, {
              headers: {
                Authorization: `Bearer ${gh.token}`,
                Accept: "application/octet-stream"
              }
            });
            if (binRes.ok) {
              const rawBlob = await binRes.blob();
              const apkBlob = await extractApkFromBlobIfZip(rawBlob);
              triggerBlobDownload(apkBlob, safeFileName);
              DC.showToast(`Готовый ${safeFileName} скачан! 🎉`);
              return;
            }
          } catch (corsErr) {
            console.warn("Release asset fetch CORS fallback:", corsErr);
          }

          // СТРАТЕГИЯ 3 (фоллбек для публичных репо, если браузер заблокировал CORS-редирект S3)
          if (apkAsset.browser_download_url) {
            window.open(apkAsset.browser_download_url, "_blank", "noopener,noreferrer");
            DC.showToast("Открыл прямую ссылку на скачивание APK");
            return;
          }
        }
      }

      throw new Error("Не найден ни артефакт, ни файл в релизе latest-apk. Нажмите «Обновить build-apk.yml на GitHub» и пересоберите.");
    } catch (err) {
      console.error("APK download error:", err);
      DC.showToast(err.message || "Не удалось скачать APK");
    } finally {
      dlBtn.disabled = false;
      dlBtn.style.opacity = "1";
      dlLabel.textContent = `Скачать готовый APK (${safeFileName})`;
    }
  }

  // =========================================================================
  // 3. ОБНОВЛЕНИЕ .github/workflows/build-apk.yml В 1 КЛИК
  // =========================================================================
  async function updateWorkflowOnGithub() {
    const gh = saveGhSettingsFromUI();
    if (!gh.owner || !gh.repo || !gh.token) {
      document.getElementById("ghSettingsBody").classList.remove("hidden");
      setApkStatusUI({
        title: "Заполните настройки GitHub",
        desc: "Укажите Username, Репозиторий и Token (с правами repo и workflow).",
        stateKind: "error",
        progress: 100
      });
      return;
    }

    const btn = document.getElementById("updateWorkflowBtn");
    btn.disabled = true;
    btn.style.opacity = "0.65";

    try {
      setApkStatusUI({
        title: "Обновляю build-apk.yml на GitHub...",
        desc: "Записываем актуальный workflow с поддержкой www/, upload-artifact и Releases.",
        stateKind: "working",
        progress: 50
      });

      await githubPutFile({
        owner: gh.owner,
        repo: gh.repo,
        token: gh.token,
        path: ".github/workflows/build-apk.yml",
        contentStr: DC.BUILD_APK_YAML,
        message: "DuoCraft 2.0: update build-apk.yml workflow"
      });

      setApkStatusUI({
        title: "build-apk.yml успешно обновлён!",
        desc: "Workflow актуален — теперь можно запускать сборку APK с медиафайлами и прямым скачиванием.",
        stateKind: "success",
        progress: 100
      });
      DC.showToast("build-apk.yml обновлён на GitHub! ✅");
    } catch (err) {
      setApkStatusUI({
        title: "Не удалось обновить build-apk.yml",
        desc: err.message || "Проверьте права токена (нужно право workflow).",
        stateKind: "error",
        progress: 100
      });
    } finally {
      btn.disabled = false;
      btn.style.opacity = "1";
    }
  }

  // =========================================================================
  // 4. СБОРКА APK: ЗАЛИВКА ВСЕХ ФАЙЛОВ И МЕДИА (IDB) В www/ + ОПРОС СТАТУСА
  // =========================================================================
  async function collectProjectFilesForWww(proj) {
    const entries = [];
    const files = (proj && Array.isArray(proj.files)) ? proj.files : [];
    let hasIndexHtml = false;

    for (const f of files) {
      if (!f || f.kind === "folder") continue;
      const norm = DC.normalizePath(f.path);
      if (!norm) continue;
      if (norm.toLowerCase() === "index.html") hasIndexHtml = true;

      if (f.storage === "idb" && f.assetId) {
        // Тяжёлый медиафайл / шрифт / GIF из IndexedDB -> чистый Base64 напрямую в www/<path>
        const base64 = await DC.idb.getBase64(f.assetId);
        if (base64) {
          entries.push({ path: `www/${norm}`, contentBase64: base64 });
        }
      } else if (f.kind === "image" && typeof f.content === "string" && f.content.startsWith("data:")) {
        // Лёгкая встроенная картинка -> вырезаем префикс data:...;base64, и кладём как файл в www/<path>
        const commaIdx = f.content.indexOf(",");
        if (commaIdx > 0) {
          entries.push({ path: `www/${norm}`, contentBase64: f.content.slice(commaIdx + 1) });
        }
      } else {
        // Текстовый файл (HTML, CSS, JS, JSON, SVG...)
        entries.push({ path: `www/${norm}`, contentStr: f.content || "" });
      }
    }

    // Если в проекте нет index.html — генерируем его через сборщик, чтобы Capacitor не выдал ошибку
    if (!hasIndexHtml) {
      const fallbackHtml = DC.bundleProjectToHTML(proj);
      entries.unshift({ path: "www/index.html", contentStr: fallbackHtml });
    }

    return entries;
  }

  async function startApkBuild() {
    stopApkPolling();
    DC.flushEditorToState();

    const proj = DC.getActiveProject();
    if (!proj) {
      DC.showToast("Нет активного проекта");
      return;
    }

    const gh = saveGhSettingsFromUI();
    if (!gh.owner || !gh.repo || !gh.token) {
      document.getElementById("ghSettingsBody").classList.remove("hidden");
      setApkStatusUI({
        title: "Заполните настройки GitHub",
        desc: "Укажите GitHub Username, название репозитория и Personal Access Token (достаточно ввести 1 раз).",
        stateKind: "error",
        progress: 100
      });
      return;
    }

    const appName = document.getElementById("apkAppNameInput").value.trim() || proj.name || "DuoCraft App";
    let appId = document.getElementById("apkPackageIdInput").value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9.]/g, "");
    if (!appId || !appId.includes(".")) appId = "com.duocraft.app";

    const startBtn = document.getElementById("startApkBuildBtn");
    startBtn.disabled = true;
    startBtn.style.opacity = "0.65";

    const startedAt = Date.now();
    const timerEl = document.getElementById("apkTimerText");
    timerEl.textContent = "0 сек";
    DC.timers.apkElapsed = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      timerEl.textContent = `${sec} сек`;
    }, 1000);

    try {
      setApkStatusUI({
        title: "Подготовка файлов и медиа из IndexedDB...",
        desc: "Собираем структуру проекта для заливки в папку www/ на GitHub.",
        stateKind: "working",
        progress: 8
      });

      const wwwFiles = await collectProjectFilesForWww(proj);
      const totalUploads = wwwFiles.length + 1; // + app-config.json

      // 1. Поочерёдно загружаем все файлы проекта (включая аудио, видео, фото, шрифты) в www/
      for (let i = 0; i < wwwFiles.length; i++) {
        const entry = wwwFiles[i];
        const pct = 10 + Math.round(((i + 1) / totalUploads) * 38);
        setApkStatusUI({
          title: `Загрузка на GitHub (${i + 1}/${wwwFiles.length})...`,
          desc: `Отправляем ${entry.path} в репозиторий ${gh.owner}/${gh.repo}`,
          stateKind: "working",
          progress: pct
        });

        await githubPutFile({
          owner: gh.owner,
          repo: gh.repo,
          token: gh.token,
          path: entry.path,
          contentBase64: entry.contentBase64,
          contentStr: entry.contentStr,
          message: `DuoCraft: upload ${entry.path}`
        });
      }

      // 2. Загружаем app-config.json ПОСЛЕДНИМ — он триггерит workflow build-apk.yml один раз
      setApkStatusUI({
        title: "Запускаю облачную сборку APK...",
        desc: "Обновляем app-config.json и отправляем сигнал GitHub Actions.",
        stateKind: "working",
        progress: 50
      });

      const configJson = JSON.stringify(
        { appName, appId, buildAt: new Date().toISOString() },
        null,
        2
      );

      await githubPutFile({
        owner: gh.owner,
        repo: gh.repo,
        token: gh.token,
        path: "app-config.json",
        contentStr: configJson,
        message: `DuoCraft: build APK for ${appName}`
      });

      // На случай если в репозитории старый workflow без триггера на app-config.json — пробуем дёрнуть workflow_dispatch
      try {
        await fetch(
          `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/actions/workflows/build-apk.yml/dispatches`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${gh.token}`,
              Accept: "application/vnd.github+json",
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ ref: "main" })
          }
        );
      } catch (e) {}

      setApkStatusUI({
        title: "Файлы в www/ загружены! Ждём старт...",
        desc: "GitHub Actions запускает сборку Android APK (обычно 2–4 минуты).",
        stateKind: "working",
        progress: 56
      });

      await new Promise((r) => setTimeout(r, 3200));

      const runsUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/actions/workflows/build-apk.yml/runs?per_page=3`;

      const pollOnce = async () => {
        try {
          const res = await fetch(runsUrl, {
            headers: {
              Authorization: `Bearer ${gh.token}`,
              Accept: "application/vnd.github+json"
            },
            cache: "no-store"
          });

          if (res.status === 404) {
            stopApkPolling();
            setApkStatusUI({
              title: "Workflow build-apk.yml не найден (404)",
              desc: "Нажмите кнопку «Обновить build-apk.yml на GitHub (в 1 клик)» ниже — файл создастся автоматически.",
              stateKind: "error",
              progress: 100
            });
            startBtn.disabled = false;
            startBtn.style.opacity = "1";
            return;
          }
          if (!res.ok) return;

          const data = await res.json();
          const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs : [];
          // Берём самый свежий запуск, созданный после старта
          const run = runs.find((r) => new Date(r.created_at).getTime() >= startedAt - 25000);
          if (!run) return;

          if (run.status === "queued" || run.status === "waiting") {
            setApkStatusUI({
              title: "В очереди на сборку (queued)...",
              desc: "Сервер GitHub выделяет машину для компиляции вашего APK.",
              stateKind: "working",
              progress: 64,
              runUrl: run.html_url
            });
          } else if (run.status === "in_progress") {
            const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
            const dynPct = Math.min(93, 70 + Math.floor(elapsedSec / 8));
            setApkStatusUI({
              title: "Собирается APK (in_progress)...",
              desc: "Идёт сборка Android-пакета Capacitor + Gradle со всеми медиафайлами из www/.",
              stateKind: "working",
              progress: dynPct,
              runUrl: run.html_url
            });
          } else if (run.status === "completed") {
            stopApkPolling();
            startBtn.disabled = false;
            startBtn.style.opacity = "1";

            if (run.conclusion === "success") {
              DC.state.lastApkBuild = {
                owner: gh.owner,
                repo: gh.repo,
                token: gh.token,
                runId: run.id,
                appName
              };
              const safeFileName = `${translitSlug(appName) || "duocraft-app"}.apk`;
              document.getElementById("apkDownloadBtnLabel").textContent = `Скачать готовый APK (${safeFileName})`;

              setApkStatusUI({
                title: "APK успешно собран!",
                desc: `Приложение «${appName}» готово. Нажмите зелёную кнопку — чистый .apk скачается напрямую через GitHub API (без 404 и без ручной распаковки).`,
                stateKind: "success",
                progress: 100,
                showDownload: true,
                runUrl: run.html_url
              });
              DC.showToast("APK готов к скачиванию! 🎉");
            } else {
              setApkStatusUI({
                title: `Сборка завершилась с ошибкой (${run.conclusion || "failure"})`,
                desc: "Откройте лог сборки на GitHub, чтобы посмотреть причину.",
                stateKind: "error",
                progress: 100,
                runUrl: run.html_url
              });
            }
          }
        } catch (pollErr) {
          console.warn("Poll error:", pollErr);
        }
      };

      await pollOnce();
      DC.timers.apkPoll = setInterval(pollOnce, 5000);
    } catch (err) {
      stopApkPolling();
      startBtn.disabled = false;
      startBtn.style.opacity = "1";
      setApkStatusUI({
        title: "Ошибка запуска сборки",
        desc: err.message || "Проверьте настройки GitHub и интернет.",
        stateKind: "error",
        progress: 100
      });
    }
  }

  // =========================================================================
  // 5. ИНИЦИАЛИЗАЦИЯ МОДАЛКИ APK
  // =========================================================================
  DC.openApkModal = function () {
    DC.flushEditorToState();
    const proj = DC.getActiveProject();
    const appName = proj ? proj.name : "DuoCraft App";
    document.getElementById("apkAppNameInput").value = appName;
    document.getElementById("apkPackageIdInput").value = `com.duocraft.${translitSlug(appName)}`;
    loadGhSettingsUI();
    DC.openModal("apkModal");
  };

  DC.initApk = function () {
    ["ghOwnerInput", "ghRepoInput", "ghTokenInput"].forEach((id) => {
      document.getElementById(id).addEventListener("change", saveGhSettingsFromUI);
    });

    document.getElementById("toggleGhSettingsBtn").addEventListener("click", () => {
      const body = document.getElementById("ghSettingsBody");
      const hidden = body.classList.toggle("hidden");
      document.getElementById("ghChevron").style.transform = hidden ? "rotate(-90deg)" : "rotate(0deg)";
    });

    document.getElementById("toggleTokenVisBtn").addEventListener("click", () => {
      const inp = document.getElementById("ghTokenInput");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    document.getElementById("openApkModalBtn").addEventListener("click", DC.openApkModal);
    document.getElementById("closeApkModalBtn").addEventListener("click", () => DC.closeModal("apkModal"));
    document.getElementById("apkModal").addEventListener("click", (e) => {
      if (e.target.id === "apkModal") DC.closeModal("apkModal");
    });

    document.getElementById("copyWorkflowYamlBtn").addEventListener("click", () => {
      const ok = DC.copyToClipboardSafe(DC.BUILD_APK_YAML);
      DC.showToast(ok ? "build-apk.yml скопирован в буфер!" : "Не удалось скопировать");
    });

    document.getElementById("startApkBuildBtn").addEventListener("click", startApkBuild);
    document.getElementById("updateWorkflowBtn").addEventListener("click", updateWorkflowOnGithub);
    document.getElementById("apkDownloadBtn").addEventListener("click", downloadReadyApk);
  };
})();