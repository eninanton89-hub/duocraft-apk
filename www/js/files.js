/* =========================================================================
   DUOCRAFT 2.0 — ПРОЕКТЫ, ДЕРЕВО ФАЙЛОВ, ПОИСК, ЗАГРУЗКА ЛЮБЫХ ФАЙЛОВ И DND
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ПУТЕЙ И СТРУКТУРЫ ПАПОК
  // =========================================================================
  function getParentDir(path) {
    const norm = DC.normalizePath(path);
    const idx = norm.lastIndexOf("/");
    return idx === -1 ? "" : norm.slice(0, idx);
  }

  function getBaseName(path) {
    const norm = DC.normalizePath(path);
    const idx = norm.lastIndexOf("/");
    return idx === -1 ? norm : norm.slice(idx + 1);
  }

  // Материализуем все неявные папки (если есть файл "a/b/c.js", то папки "a" и "a/b" тоже есть в массиве)
  function ensureExplicitFolders(proj) {
    if (!proj || !Array.isArray(proj.files)) return;
    const existing = new Set(proj.files.map((f) => DC.normalizePath(f.path).toLowerCase()));
    const toAdd = [];

    proj.files.forEach((f) => {
      const norm = DC.normalizePath(f.path);
      f.path = norm;
      const parts = norm.split("/");
      const limit = f.kind === "folder" ? parts.length : parts.length - 1;
      let acc = "";
      for (let i = 0; i < limit; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        const low = acc.toLowerCase();
        if (!existing.has(low)) {
          existing.add(low);
          toAdd.push({ path: acc, kind: "folder", content: "" });
        }
      }
    });

    if (toAdd.length) {
      proj.files.push(...toAdd);
    }

    // Присваиваем числовой порядок order, если его ещё нет
    const siblingsByParent = new Map();
    proj.files.forEach((f) => {
      const parent = getParentDir(f.path);
      if (!siblingsByParent.has(parent)) siblingsByParent.set(parent, []);
      siblingsByParent.get(parent).push(f);
    });

    siblingsByParent.forEach((list) => {
      const needsInit = list.some((item) => typeof item.order !== "number");
      if (needsInit) {
        list.sort((a, b) => {
          const ao = typeof a.order === "number" ? a.order : 999999;
          const bo = typeof b.order === "number" ? b.order : 999999;
          if (ao !== bo) return ao - bo;
          if (a.kind === "folder" && b.kind !== "folder") return -1;
          if (a.kind !== "folder" && b.kind === "folder") return 1;
          return a.path.localeCompare(b.path);
        });
        list.forEach((item, idx) => {
          item.order = idx;
        });
      }
    });
  }

  function getDirectChildren(proj, parentDir) {
    return proj.files
      .filter((f) => getParentDir(f.path) === parentDir)
      .sort((a, b) => {
        const ao = typeof a.order === "number" ? a.order : 999999;
        const bo = typeof b.order === "number" ? b.order : 999999;
        if (ao !== bo) return ao - bo;
        if (a.kind === "folder" && b.kind !== "folder") return -1;
        if (a.kind !== "folder" && b.kind === "folder") return 1;
        return a.path.localeCompare(b.path);
      });
  }

  function getNextOrder(proj, parentDir) {
    const kids = getDirectChildren(proj, parentDir);
    if (!kids.length) return 0;
    return Math.max(...kids.map((k) => (typeof k.order === "number" ? k.order : 0))) + 1;
  }

  function reindexParent(proj, parentDir) {
    const kids = getDirectChildren(proj, parentDir);
    kids.forEach((item, idx) => {
      item.order = idx;
    });
  }

  // =========================================================================
  // 2. РЕНДЕР СЕЛЕКТА ПРОЕКТОВ И ДЕРЕВА ФАЙЛОВ
  // =========================================================================
  DC.renderProjectSelect = function () {
    const sel = document.getElementById("projectSelect");
    if (!sel) return;
    sel.innerHTML = "";
    DC.state.projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === DC.state.activeProjectId) opt.selected = true;
      sel.appendChild(opt);
    });
  };

  DC.renderFileTree = function () {
    const tree = document.getElementById("fileTree");
    const targetHint = document.getElementById("targetFolderHint");
    if (!tree) return;

    if (targetHint) {
      targetHint.textContent = DC.state.selectedFolder ? `в /${DC.state.selectedFolder}` : "в корень /";
    }

    tree.innerHTML = "";
    const proj = DC.getActiveProject();
    if (!proj) {
      DC.updateStorageFooter();
      return;
    }

    ensureExplicitFolders(proj);
    DC.updateStorageFooter();

    const query = (DC.state.searchQuery || "").trim().toLowerCase();

    // Режим поиска/фильтрации
    if (query) {
      const matches = proj.files
        .filter((f) => f.kind !== "folder" && f.path.toLowerCase().includes(query))
        .sort((a, b) => a.path.localeCompare(b.path));

      if (!matches.length) {
        tree.innerHTML = `<div class="text-center text-xs dc-muted py-6 px-3">По запросу «${DC.escapeHtml(query)}» ничего не найдено</div>`;
        return;
      }

      matches.forEach((file) => {
        tree.appendChild(createFileRow(file, 0, true));
      });
      return;
    }

    // Корневая строка (также служит зоной сброса в корень при Drag-and-Drop)
    const rootEl = document.createElement("div");
    rootEl.dataset.dndRoot = "1";
    rootEl.dataset.dndPath = "";
    rootEl.dataset.dndKind = "root";
    rootEl.className = `tree-row flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer border ${
      DC.state.selectedFolder === ""
        ? "dc-surface-2 dc-border font-semibold"
        : "border-transparent dc-muted hover:opacity-90"
    }`;
    rootEl.innerHTML = `<span class="flex items-center gap-1.5 pointer-events-none"><span>🏠</span><span>Корень проекта</span></span><span class="text-[10px] dc-muted pointer-events-none">/</span>`;
    rootEl.addEventListener("click", () => {
      DC.state.selectedFolder = "";
      DC.renderFileTree();
    });
    tree.appendChild(rootEl);

    // Рекурсивный рендер дерева
    function renderBranch(parentDir, depth) {
      const children = getDirectChildren(proj, parentDir);
      children.forEach((item) => {
        if (item.kind === "folder") {
          tree.appendChild(createFolderRow(item, depth));
          if (!DC.state.collapsedFolders.has(item.path)) {
            renderBranch(item.path, depth + 1);
          }
        } else {
          tree.appendChild(createFileRow(item, depth, false));
        }
      });
    }

    renderBranch("", 0);
  };

  function createFolderRow(folder, depth) {
    const collapsed = DC.state.collapsedFolders.has(folder.path);
    const isTarget = DC.state.selectedFolder === folder.path;
    const shortName = getBaseName(folder.path);

    const fRow = document.createElement("div");
    fRow.dataset.dndPath = folder.path;
    fRow.dataset.dndKind = "folder";
    fRow.style.paddingLeft = `${10 + depth * 14}px`;
    fRow.className = `tree-row group flex items-center justify-between py-1.5 pr-1.5 rounded-xl text-xs cursor-pointer border mt-0.5 ${
      isTarget ? "dc-surface-2 dc-border font-semibold" : "border-transparent hover:opacity-95"
    }`;

    const left = document.createElement("div");
    left.className = "flex items-center gap-1.5 min-w-0 flex-1";
    left.innerHTML = `<span class="text-[10px] dc-muted w-3 text-center shrink-0">${collapsed ? "▸" : "▾"}</span><span class="shrink-0">${collapsed ? "📁" : "📂"}</span><span class="truncate font-medium">${DC.escapeHtml(shortName)}</span>`;
    left.addEventListener("click", () => {
      if (dnd.justDragged) return;
      DC.state.selectedFolder = folder.path;
      if (collapsed) DC.state.collapsedFolders.delete(folder.path);
      else DC.state.collapsedFolders.add(folder.path);
      DC.renderFileTree();
    });

    const actions = document.createElement("div");
    actions.className = "flex items-center gap-0.5 shrink-0";

    // Переименовать папку
    const renBtn = document.createElement("button");
    renBtn.className = "opacity-45 group-hover:opacity-100 w-6 h-6 rounded-lg flex items-center justify-center dc-muted hover:opacity-100 cursor-pointer text-[11px]";
    renBtn.title = "Переименовать папку";
    renBtn.textContent = "✎";
    renBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      renameFolder(folder.path);
    });

    // Удалить папку
    const delBtn = document.createElement("button");
    delBtn.className = "opacity-45 group-hover:opacity-100 w-6 h-6 rounded-lg flex items-center justify-center dc-muted hover:text-rose-400 cursor-pointer text-[11px]";
    delBtn.title = "Удалить папку";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteFolder(folder.path);
    });

    actions.appendChild(renBtn);
    actions.appendChild(delBtn);
    fRow.appendChild(left);
    fRow.appendChild(actions);

    attachDragHandlers(fRow, folder);
    return fRow;
  }

  function createFileRow(file, depth, showFullPath) {
    const isActive = DC.state.activeFilePath === file.path;
    const displayName = showFullPath ? file.path : getBaseName(file.path);
    const sizeBadge = file.storage === "idb" && file.size
      ? `<span class="text-[9.5px] dc-muted font-code shrink-0 ml-1">${DC.formatBytes(file.size)}</span>`
      : "";

    const row = document.createElement("div");
    row.dataset.dndPath = file.path;
    row.dataset.dndKind = file.kind;
    row.style.paddingLeft = `${14 + depth * 14}px`;
    row.className = `tree-row group flex items-center justify-between py-1.5 pr-1.5 rounded-xl text-xs cursor-pointer border ${
      isActive ? "dc-active-item font-semibold" : "border-transparent hover:opacity-95"
    }`;

    const left = document.createElement("div");
    left.className = "flex items-center gap-1.5 min-w-0 flex-1";
    left.innerHTML = `<span class="shrink-0">${DC.getFileIcon(file)}</span><span class="truncate font-code text-[12px]">${DC.escapeHtml(displayName)}</span>${sizeBadge}`;
    left.addEventListener("click", () => {
      if (dnd.justDragged) return;
      DC.flushEditorToState();
      DC.state.activeFilePath = file.path;
      const parent = getParentDir(file.path);
      if (parent) DC.state.selectedFolder = parent;
      DC.renderFileTree();
      DC.renderEditor();
      if (window.innerWidth <= 860 && typeof DC.setMobileTab === "function") {
        DC.setMobileTab("editor");
      }
    });

    const actions = document.createElement("div");
    actions.className = "flex items-center gap-0.5 shrink-0";

    const renBtn = document.createElement("button");
    renBtn.className = "opacity-45 group-hover:opacity-100 w-6 h-6 rounded-lg flex items-center justify-center dc-muted hover:opacity-100 cursor-pointer text-[11px]";
    renBtn.title = "Переименовать или переместить файл";
    renBtn.textContent = "✎";
    renBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      renameFile(file);
    });

    const delBtn = document.createElement("button");
    delBtn.className = "opacity-45 group-hover:opacity-100 w-6 h-6 rounded-lg flex items-center justify-center dc-muted hover:text-rose-400 cursor-pointer text-[11px]";
    delBtn.title = "Удалить файл";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteFile(file);
    });

    actions.appendChild(renBtn);
    actions.appendChild(delBtn);
    row.appendChild(left);
    row.appendChild(actions);

    if (!showFullPath) {
      attachDragHandlers(row, file);
    }
    return row;
  }

  // =========================================================================
  // 3. ОПЕРАЦИИ С ПАПКАМИ И ФАЙЛАМИ (ПЕРЕИМЕНОВАНИЕ, УДАЛЕНИЕ, ПЕРЕМЕЩЕНИЕ)
  // =========================================================================
  async function renameFolder(oldPath) {
    const proj = DC.getActiveProject();
    if (!proj) return;
    const nextRaw = await DC.showCustomPrompt({
      title: "Переименовать папку",
      subtitle: "Все вложенные файлы автоматически обновят путь",
      defaultValue: oldPath,
      confirmText: "Сохранить"
    });
    if (!nextRaw) return;
    const nextPath = DC.normalizePath(nextRaw).replace(/[^a-zA-Z0-9_\-/]/g, "");
    if (!nextPath || nextPath === oldPath) return;
    if (nextPath.startsWith(oldPath + "/")) {
      DC.showToast("Нельзя переместить папку внутрь самой себя");
      return;
    }
    if (proj.files.some((f) => f.path.toLowerCase() === nextPath.toLowerCase())) {
      DC.showToast("Такой путь уже занят");
      return;
    }

    DC.flushEditorToState();
    proj.files.forEach((f) => {
      if (f.path === oldPath) {
        f.path = nextPath;
      } else if (f.path.startsWith(oldPath + "/")) {
        f.path = nextPath + f.path.slice(oldPath.length);
      }
    });

    if (DC.state.selectedFolder === oldPath) {
      DC.state.selectedFolder = nextPath;
    } else if (DC.state.selectedFolder.startsWith(oldPath + "/")) {
      DC.state.selectedFolder = nextPath + DC.state.selectedFolder.slice(oldPath.length);
    }

    if (DC.state.activeFilePath && DC.state.activeFilePath.startsWith(oldPath + "/")) {
      DC.state.activeFilePath = nextPath + DC.state.activeFilePath.slice(oldPath.length);
    }

    if (DC.state.collapsedFolders.has(oldPath)) {
      DC.state.collapsedFolders.delete(oldPath);
      DC.state.collapsedFolders.add(nextPath);
    }

    DC.renderFileTree();
    DC.renderEditor();
    DC.updateStudioPreview();
    DC.saveWorkspaceNow(true);
    DC.showToast(`Папка переименована в /${nextPath}`);
  }

  async function deleteFolder(folderPath) {
    const proj = DC.getActiveProject();
    if (!proj) return;
    const ok = await DC.showCustomConfirm(
      "Удалить папку?",
      `Папка «${folderPath}» и все файлы внутри будут удалены.`
    );
    if (!ok) return;

    DC.flushEditorToState();
    const removed = proj.files.filter((f) => f.path === folderPath || f.path.startsWith(folderPath + "/"));
    proj.files = proj.files.filter((f) => f.path !== folderPath && !f.path.startsWith(folderPath + "/"));

    // Чистим медиафайлы из IndexedDB
    for (const item of removed) {
      if (item.storage === "idb" && item.assetId) {
        await DC.idb.deleteAsset(item.assetId);
      }
    }

    if (DC.state.selectedFolder === folderPath || DC.state.selectedFolder.startsWith(folderPath + "/")) {
      DC.state.selectedFolder = "";
    }
    if (DC.state.activeFilePath && DC.state.activeFilePath.startsWith(folderPath + "/")) {
      const fallback = proj.files.find((f) => f.kind !== "folder");
      DC.state.activeFilePath = fallback ? fallback.path : null;
    }

    DC.renderFileTree();
    DC.renderEditor();
    DC.updateStudioPreview();
    DC.saveWorkspaceNow(true);
    DC.showToast(`Папка /${folderPath} удалена`);
  }

  async function renameFile(file) {
    const proj = DC.getActiveProject();
    if (!proj) return;
    const nextRaw = await DC.showCustomPrompt({
      title: "Переименовать файл",
      subtitle: "Можно указать папку, например: audio/theme.mp3",
      defaultValue: file.path,
      confirmText: "Сохранить"
    });
    if (!nextRaw) return;
    const nextPath = DC.normalizePath(nextRaw);
    if (!nextPath || nextPath === file.path) return;
    if (proj.files.some((f) => f.path.toLowerCase() === nextPath.toLowerCase())) {
      DC.showToast("Файл с таким путём уже существует");
      return;
    }

    DC.flushEditorToState();
    const wasActive = DC.state.activeFilePath === file.path;
    file.path = nextPath;
    ensureExplicitFolders(proj);
    if (wasActive) DC.state.activeFilePath = nextPath;

    DC.renderFileTree();
    DC.renderEditor();
    DC.updateStudioPreview();
    DC.saveWorkspaceNow(true);
    DC.showToast("Файл переименован");
  }

  async function deleteFile(file) {
    const proj = DC.getActiveProject();
    if (!proj) return;
    const ok = await DC.showCustomConfirm("Удалить файл?", `Удалить «${file.path}» из проекта?`);
    if (!ok) return;

    DC.flushEditorToState();
    proj.files = proj.files.filter((f) => f.path !== file.path);
    if (file.storage === "idb" && file.assetId) {
      await DC.idb.deleteAsset(file.assetId);
    }
    if (DC.state.activeFilePath === file.path) {
      const fallback = proj.files.find((f) => f.kind !== "folder");
      DC.state.activeFilePath = fallback ? fallback.path : null;
    }

    DC.renderFileTree();
    DC.renderEditor();
    DC.updateStudioPreview();
    DC.saveWorkspaceNow(true);
    DC.showToast("Файл удалён");
  }

  // Перемещение элемента в другую папку и/или смена порядка
  function moveItem(sourcePath, targetDir, insertBeforePath = null, insertAfterPath = null) {
    const proj = DC.getActiveProject();
    if (!proj) return false;
    ensureExplicitFolders(proj);

    const item = proj.files.find((f) => f.path === sourcePath);
    if (!item) return false;

    const cleanTargetDir = DC.normalizePath(targetDir);
    const oldParent = getParentDir(sourcePath);
    const baseName = getBaseName(sourcePath);
    const newPath = cleanTargetDir ? `${cleanTargetDir}/${baseName}` : baseName;

    // Нельзя кинуть папку в саму себя или своего потомка
    if (item.kind === "folder") {
      if (cleanTargetDir === sourcePath || cleanTargetDir.startsWith(sourcePath + "/")) {
        DC.showToast("Нельзя перенести папку внутрь самой себя");
        return false;
      }
    }

    // Проверка коллизии имени при смене папки
    if (newPath.toLowerCase() !== sourcePath.toLowerCase()) {
      const collision = proj.files.some((f) => f.path.toLowerCase() === newPath.toLowerCase());
      if (collision) {
        DC.showToast(`В папке уже есть «${baseName}»`);
        return false;
      }
    }

    DC.flushEditorToState();

    // Обновляем путь самого элемента (и всех вложенных файлов, если это папка)
    if (newPath !== sourcePath) {
      if (item.kind === "folder") {
        proj.files.forEach((f) => {
          if (f.path === sourcePath) {
            f.path = newPath;
          } else if (f.path.startsWith(sourcePath + "/")) {
            f.path = newPath + f.path.slice(sourcePath.length);
          }
        });
        if (DC.state.activeFilePath && DC.state.activeFilePath.startsWith(sourcePath + "/")) {
          DC.state.activeFilePath = newPath + DC.state.activeFilePath.slice(sourcePath.length);
        }
        if (DC.state.selectedFolder === sourcePath) {
          DC.state.selectedFolder = newPath;
        } else if (DC.state.selectedFolder.startsWith(sourcePath + "/")) {
          DC.state.selectedFolder = newPath + DC.state.selectedFolder.slice(sourcePath.length);
        }
        if (DC.state.collapsedFolders.has(sourcePath)) {
          DC.state.collapsedFolders.delete(sourcePath);
          DC.state.collapsedFolders.add(newPath);
        }
      } else {
        const wasActive = DC.state.activeFilePath === sourcePath;
        item.path = newPath;
        if (wasActive) DC.state.activeFilePath = newPath;
      }
    }

    // Пересчитываем порядок внутри целевой папки
    const siblings = getDirectChildren(proj, cleanTargetDir).filter((f) => f.path !== newPath);

    let insertIndex = siblings.length;
    if (insertBeforePath) {
      const idx = siblings.findIndex((f) => f.path === insertBeforePath);
      if (idx !== -1) insertIndex = idx;
    } else if (insertAfterPath) {
      const idx = siblings.findIndex((f) => f.path === insertAfterPath);
      if (idx !== -1) insertIndex = idx + 1;
    }

    siblings.splice(insertIndex, 0, item);
    siblings.forEach((f, idx) => {
      f.order = idx;
    });

    if (oldParent !== cleanTargetDir) {
      reindexParent(proj, oldParent);
      if (cleanTargetDir) {
        DC.state.collapsedFolders.delete(cleanTargetDir);
      }
    }

    DC.renderFileTree();
    DC.renderEditor();
    DC.updateStudioPreview();
    DC.saveWorkspaceNow(true);
    return true;
  }

  // =========================================================================
  // 4. ВНУТРЕННИЙ DRAG-AND-DROP В ДЕРЕВЕ ФАЙЛОВ (МЫШЬ НА ПК + ДОЛГИЙ ТАП)
  // =========================================================================
  const dnd = {
    active: false,
    justDragged: false,
    sourcePath: null,
    sourceKind: null,
    sourceEl: null,
    ghostEl: null,
    targetEl: null,
    dropMode: null, // 'into' | 'before' | 'after'
    startX: 0,
    startY: 0,
    pressTimer: null,
    pointerId: null
  };

  function clearDropHighlight() {
    if (dnd.targetEl) {
      dnd.targetEl.classList.remove("dnd-over-folder", "dnd-over-before", "dnd-over-after");
      dnd.targetEl = null;
    }
    dnd.dropMode = null;
  }

  function createGhost(item, x, y) {
    const g = document.createElement("div");
    g.className = "dnd-ghost";
    g.innerHTML = `<span>${DC.getFileIcon(item)}</span><span>${DC.escapeHtml(getBaseName(item.path))}</span>`;
    g.style.left = `${x}px`;
    g.style.top = `${y}px`;
    document.body.appendChild(g);
    return g;
  }

  function startInternalDrag(row, item, clientX, clientY) {
    dnd.active = true;
    dnd.sourcePath = item.path;
    dnd.sourceKind = item.kind;
    dnd.sourceEl = row;
    row.classList.add("dnd-dragging");
    dnd.ghostEl = createGhost(item, clientX, clientY);
    document.body.style.userSelect = "none";
    if (navigator.vibrate) {
      try { navigator.vibrate(18); } catch (e) {}
    }
  }

  function updateDragPosition(clientX, clientY) {
    if (!dnd.active || !dnd.ghostEl) return;
    dnd.ghostEl.style.left = `${clientX}px`;
    dnd.ghostEl.style.top = `${clientY}px`;

    // Автопрокрутка дерева у верхнего/нижнего края
    const tree = document.getElementById("fileTree");
    if (tree) {
      const tr = tree.getBoundingClientRect();
      if (clientY < tr.top + 32) tree.scrollTop -= 8;
      else if (clientY > tr.bottom - 32) tree.scrollTop += 8;
    }

    // Определяем элемент под пальцем/курсором
    const elUnder = document.elementFromPoint(clientX, clientY);
    const row = elUnder ? elUnder.closest(".tree-row") : null;

    clearDropHighlight();

    if (!row || row.dataset.dndPath === dnd.sourcePath) return;

    const targetPath = row.dataset.dndPath || "";
    const targetKind = row.dataset.dndKind || "file";

    // Запрещаем кидать папку внутрь своего потомка
    if (dnd.sourceKind === "folder" && targetPath && targetPath.startsWith(dnd.sourcePath + "/")) {
      return;
    }

    const rect = row.getBoundingClientRect();
    const relY = (clientY - rect.top) / Math.max(1, rect.height);

    dnd.targetEl = row;

    if (targetKind === "root") {
      dnd.dropMode = "into";
      row.classList.add("dnd-over-folder");
    } else if (targetKind === "folder") {
      if (relY < 0.25) {
        dnd.dropMode = "before";
        row.classList.add("dnd-over-before");
      } else if (relY > 0.75) {
        dnd.dropMode = "after";
        row.classList.add("dnd-over-after");
      } else {
        dnd.dropMode = "into";
        row.classList.add("dnd-over-folder");
      }
    } else {
      if (relY < 0.5) {
        dnd.dropMode = "before";
        row.classList.add("dnd-over-before");
      } else {
        dnd.dropMode = "after";
        row.classList.add("dnd-over-after");
      }
    }
  }

  function finishInternalDrag(commit) {
    clearTimeout(dnd.pressTimer);
    dnd.pressTimer = null;

    if (!dnd.active) return;

    const sourcePath = dnd.sourcePath;
    const targetEl = dnd.targetEl;
    const dropMode = dnd.dropMode;

    if (dnd.sourceEl) dnd.sourceEl.classList.remove("dnd-dragging");
    if (dnd.ghostEl) dnd.ghostEl.remove();
    clearDropHighlight();
    document.body.style.userSelect = "";

    dnd.active = false;
    dnd.sourcePath = null;
    dnd.sourceKind = null;
    dnd.sourceEl = null;
    dnd.ghostEl = null;

    // Предотвращаем случайный click сразу после drop
    dnd.justDragged = true;
    setTimeout(() => { dnd.justDragged = false; }, 160);

    if (commit && sourcePath && targetEl && dropMode) {
      const targetPath = targetEl.dataset.dndPath || "";
      const targetKind = targetEl.dataset.dndKind || "file";

      if (dropMode === "into" && (targetKind === "folder" || targetKind === "root")) {
        const destDir = targetKind === "root" ? "" : targetPath;
        if (moveItem(sourcePath, destDir)) {
          DC.showToast(destDir ? `Перемещено в /${destDir}` : "Перемещено в корень /");
        }
      } else if (dropMode === "before") {
        const destDir = getParentDir(targetPath);
        moveItem(sourcePath, destDir, targetPath, null);
      } else if (dropMode === "after") {
        const destDir = getParentDir(targetPath);
        moveItem(sourcePath, destDir, null, targetPath);
      }
    }
  }

  function attachDragHandlers(row, item) {
    // 1. Мышь на ПК (зажатие + сдвиг > 6px)
    row.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const startX = e.clientX;
      const startY = e.clientY;

      const onMove = (ev) => {
        if (!dnd.active) {
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (dist > 6) {
            startInternalDrag(row, item, ev.clientX, ev.clientY);
          }
        }
        if (dnd.active) {
          ev.preventDefault();
          updateDragPosition(ev.clientX, ev.clientY);
        }
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        finishInternalDrag(true);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });

    // 2. Тач на телефоне (долгий тап ~320мс -> перетаскивание)
    row.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1 || e.target.closest("button")) return;
      const touch = e.touches[0];
      dnd.startX = touch.clientX;
      dnd.startY = touch.clientY;

      clearTimeout(dnd.pressTimer);
      dnd.pressTimer = setTimeout(() => {
        startInternalDrag(row, item, dnd.startX, dnd.startY);
      }, 320);
    }, { passive: true });

    row.addEventListener("touchmove", (e) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (!dnd.active) {
        const dist = Math.hypot(touch.clientX - dnd.startX, touch.clientY - dnd.startY);
        if (dist > 8) {
          clearTimeout(dnd.pressTimer);
          dnd.pressTimer = null;
        }
      } else {
        e.preventDefault();
        updateDragPosition(touch.clientX, touch.clientY);
      }
    }, { passive: false });

    row.addEventListener("touchend", () => {
      clearTimeout(dnd.pressTimer);
      dnd.pressTimer = null;
      if (dnd.active) finishInternalDrag(true);
    });

    row.addEventListener("touchcancel", () => {
      clearTimeout(dnd.pressTimer);
      dnd.pressTimer = null;
      if (dnd.active) finishInternalDrag(false);
    });
  }

  // =========================================================================
  // 5. УНИВЕРСАЛЬНАЯ ЗАГРУЗКА ЛЮБЫХ ФАЙЛОВ ПАЧКОЙ + DROP С РАБОЧЕГО СТОЛА
  // =========================================================================
  const INLINE_IMAGE_LIMIT = 140 * 1024; // Картинки до 140 КБ (кроме GIF) инлайним для облака, всё тяжелее -> IndexedDB

  DC.importExternalFiles = async function (fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const proj = DC.getActiveProject();
    if (!proj) return;

    ensureExplicitFolders(proj);
    DC.flushEditorToState();

    let importedCount = 0;
    let lastAddedPath = null;

    if (files.length > 1) {
      DC.showToast(`Загружаю файлы (${files.length})...`);
    }

    for (const file of files) {
      try {
        const rawName = file.name || `file_${Date.now()}`;
        const safeName = rawName.replace(/[\\/:*?"<>|]/g, "_").trim() || "asset";
        const kind = DC.detectFileKind(safeName, file.type);
        const mime = file.type || DC.getMimeFromPath(safeName);
        const ext = DC.getExtension(safeName);

        // Выбираем папку: если выбрана папка — кидаем туда, иначе авто-папка по типу файла
        const folder = DC.state.selectedFolder || DC.defaultFolderForKind(kind);
        if (folder && !proj.files.some((f) => f.kind === "folder" && f.path.toLowerCase() === folder.toLowerCase())) {
          proj.files.push({
            path: folder,
            kind: "folder",
            content: "",
            order: getNextOrder(proj, getParentDir(folder))
          });
        }

        const fullPath = folder ? `${folder}/${safeName}` : safeName;
        let existing = proj.files.find((f) => f.path.toLowerCase() === fullPath.toLowerCase());

        if (kind === "file") {
          // Текстовый файл (HTML, CSS, JS, JSON, SVG, TXT, MD...)
          const textContent = await file.text();
          if (existing) {
            if (existing.storage === "idb" && existing.assetId) {
              await DC.idb.deleteAsset(existing.assetId);
            }
            existing.kind = "file";
            existing.content = textContent;
            existing.mime = mime;
            delete existing.storage;
            delete existing.assetId;
            delete existing.size;
          } else {
            proj.files.push({
              path: fullPath,
              kind: "file",
              content: textContent,
              mime,
              order: getNextOrder(proj, folder)
            });
          }
        } else if (kind === "image" && ext !== "gif" && file.size <= INLINE_IMAGE_LIMIT) {
          // Лёгкая статичная картинка -> сжимаем в dataURL, чтобы синхронизировалась с партнёром и телефоном
          const { dataUrl } = await DC.compressImageToDataURL(file);
          if (existing) {
            if (existing.storage === "idb" && existing.assetId) {
              await DC.idb.deleteAsset(existing.assetId);
            }
            existing.kind = "image";
            existing.content = dataUrl;
            existing.mime = mime;
            delete existing.storage;
            delete existing.assetId;
            delete existing.size;
          } else {
            proj.files.push({
              path: fullPath,
              kind: "image",
              content: dataUrl,
              mime,
              order: getNextOrder(proj, folder)
            });
          }
        } else {
          // Тяжёлые картинки, GIF, аудио, видео, шрифты, бинарники -> IndexedDB
          const assetId = (existing && existing.assetId) ? existing.assetId : DC.idb.generateId();
          await DC.idb.putAsset(assetId, file, { mime, size: file.size, name: safeName });

          if (existing) {
            existing.kind = kind;
            existing.content = "";
            existing.storage = "idb";
            existing.assetId = assetId;
            existing.mime = mime;
            existing.size = file.size;
          } else {
            proj.files.push({
              path: fullPath,
              kind,
              content: "",
              storage: "idb",
              assetId,
              mime,
              size: file.size,
              order: getNextOrder(proj, folder)
            });
          }
        }

        if (folder) DC.state.collapsedFolders.delete(folder);
        lastAddedPath = fullPath;
        importedCount++;
      } catch (err) {
        console.error("Import file error:", file.name, err);
        DC.showToast(`Ошибка загрузки: ${file.name}`);
      }
    }

    if (importedCount > 0) {
      if (lastAddedPath) DC.state.activeFilePath = lastAddedPath;
      ensureExplicitFolders(proj);
      DC.renderFileTree();
      DC.renderEditor();
      DC.updateStudioPreview();
      await DC.saveWorkspaceNow(true);
      DC.showToast(
        importedCount === 1
          ? `Файл добавлен: ${lastAddedPath}`
          : `Загружено файлов: ${importedCount} ✨`
      );
    }
  };

  // =========================================================================
  // 6. ИНИЦИАЛИЗАЦИЯ КНОПОК ПАНЕЛИ ФАЙЛОВ, ПОИСКА И ВНЕШНЕГО DROPZONE
  // =========================================================================
  DC.initFiles = function () {
    // Смена проекта
    document.getElementById("projectSelect").addEventListener("change", (e) => {
      DC.flushEditorToState();
      DC.state.activeProjectId = e.target.value;
      const proj = DC.getActiveProject();
      const defFile =
        proj?.files.find((f) => DC.normalizePath(f.path).toLowerCase() === "index.html") ||
        proj?.files.find((f) => f.kind !== "folder");
      DC.state.activeFilePath = defFile ? defFile.path : null;
      DC.state.selectedFolder = "";
      DC.renderFileTree();
      DC.renderEditor();
      DC.updateStudioPreview();
      DC.saveWorkspaceNow(true);
    });

    // Новый проект
    document.getElementById("newProjectBtn").addEventListener("click", async () => {
      const name = await DC.showCustomPrompt({
        title: "Новый проект",
        subtitle: "Название вашего мини-приложения",
        placeholder: "Например: Окно в 3:00",
        chips: ["Открытка 💖", "Кошачий кликер 🐾", "Медиа-плеер 🎵"]
      });
      if (!name) return;

      DC.flushEditorToState();
      const proj = {
        id: "proj_" + Date.now().toString(36),
        name,
        updatedAt: Date.now(),
        files: [
          { path: "css", kind: "folder", content: "", order: 0 },
          { path: "js", kind: "folder", content: "", order: 1 },
          { path: "img", kind: "folder", content: "", order: 2 },
          {
            path: "index.html",
            kind: "file",
            order: 3,
            content: `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${DC.escapeHtml(name)}</title>
  <link rel="stylesheet" href="css/style.css" />
</head>
<body>
  <div class="box">
    <h1>${DC.escapeHtml(name)}</h1>
    <p>Вставьте код или перетащите аудио, видео, фото и шрифты в левую панель!</p>
  </div>
  <script src="js/app.js"></` + `script>
</body>
</html>`
          },
          {
            path: "css/style.css",
            kind: "file",
            order: 0,
            content: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: -apple-system, sans-serif;
  background: #10101a;
  color: #f4f5fa;
}
.box {
  padding: 24px;
  border-radius: 22px;
  background: #1a1a28;
  text-align: center;
}`
          },
          {
            path: "js/app.js",
            kind: "file",
            order: 0,
            content: `console.log("Старт: ${name.replace(/"/g, "")}");`
          }
        ]
      };

      DC.state.projects.unshift(proj);
      DC.state.activeProjectId = proj.id;
      DC.state.activeFilePath = "index.html";
      DC.state.selectedFolder = "";
      DC.renderProjectSelect();
      DC.renderFileTree();
      DC.renderEditor();
      DC.updateStudioPreview();
      DC.saveWorkspaceNow(true);
      DC.showToast(`Проект «${name}» создан!`);
    });

    // Переименовать проект
    document.getElementById("renameProjectBtn").addEventListener("click", async () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      const next = await DC.showCustomPrompt({
        title: "Переименовать проект",
        defaultValue: proj.name,
        confirmText: "Сохранить"
      });
      if (!next) return;
      proj.name = next;
      DC.renderProjectSelect();
      DC.saveWorkspaceNow(true);
      DC.showToast("Название обновлено");
    });

    // Удалить проект
    document.getElementById("deleteProjectBtn").addEventListener("click", async () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      if (DC.state.projects.length <= 1) {
        DC.showToast("Нельзя удалить последний проект");
        return;
      }
      const ok = await DC.showCustomConfirm("Удалить проект?", `Проект «${proj.name}» и все его файлы будут удалены.`);
      if (!ok) return;

      for (const f of proj.files || []) {
        if (f.storage === "idb" && f.assetId) {
          await DC.idb.deleteAsset(f.assetId);
        }
      }

      DC.state.projects = DC.state.projects.filter((p) => p.id !== proj.id);
      DC.state.activeProjectId = DC.state.projects[0]?.id || null;
      const firstFile = DC.state.projects[0]?.files.find((f) => f.kind !== "folder");
      DC.state.activeFilePath = firstFile ? firstFile.path : null;
      DC.renderProjectSelect();
      DC.renderFileTree();
      DC.renderEditor();
      DC.updateStudioPreview();
      DC.saveWorkspaceNow(true);
      DC.showToast("Проект удалён");
    });

    // Добавить папку
    document.getElementById("addFolderBtn").addEventListener("click", async () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      const prefix = DC.state.selectedFolder ? DC.state.selectedFolder + "/" : "";
      const raw = await DC.showCustomPrompt({
        title: "Новая папка",
        subtitle: prefix ? `Внутри /${DC.state.selectedFolder} (или укажите полный путь)` : "Например: css, js, img, audio, video, fonts",
        placeholder: "audio",
        chips: ["css", "js", "img", "audio", "video", "fonts"]
      });
      if (!raw) return;
      const clean = DC.normalizePath(raw).replace(/[^a-zA-Z0-9_\-/]/g, "");
      if (!clean) {
        DC.showToast("Используйте латиницу, цифры, _ или -");
        return;
      }
      const folder = clean.includes("/") ? clean : prefix + clean;
      if (!proj.files.some((f) => f.kind === "folder" && f.path.toLowerCase() === folder.toLowerCase())) {
        proj.files.push({
          path: folder,
          kind: "folder",
          content: "",
          order: getNextOrder(proj, getParentDir(folder))
        });
      }
      ensureExplicitFolders(proj);
      DC.state.selectedFolder = folder;
      DC.state.collapsedFolders.delete(folder);
      DC.renderFileTree();
      DC.saveWorkspaceNow(true);
      DC.showToast(`Папка /${folder} создана`);
    });

    // Добавить текстовый файл
    document.getElementById("addFileBtn").addEventListener("click", async () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      const prefix = DC.state.selectedFolder ? DC.state.selectedFolder + "/" : "";
      const raw = await DC.showCustomPrompt({
        title: "Новый файл",
        subtitle: prefix ? `Внутри папки /${DC.state.selectedFolder}` : "В корне проекта",
        placeholder: "style.css",
        chips: ["index.html", "style.css", "app.js", "data.json"]
      });
      if (!raw) return;
      const clean = DC.normalizePath(raw);
      const fullPath = clean.includes("/") ? clean : prefix + clean;
      if (proj.files.some((f) => f.path.toLowerCase() === fullPath.toLowerCase())) {
        DC.showToast("Такой файл уже существует");
        return;
      }
      DC.flushEditorToState();
      proj.files.push({
        path: fullPath,
        kind: "file",
        content: "",
        order: getNextOrder(proj, getParentDir(fullPath))
      });
      ensureExplicitFolders(proj);
      DC.state.activeFilePath = fullPath;
      DC.renderFileTree();
      DC.renderEditor();
      DC.saveWorkspaceNow(true);
      DC.showToast(`Файл ${fullPath} создан`);
    });

    // Загрузка любых файлов пачкой
    const fileInput = document.getElementById("universalFileInput");
    document.getElementById("uploadMediaBtn").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async (e) => {
      const list = e.target.files;
      if (list && list.length) {
        await DC.importExternalFiles(list);
      }
      fileInput.value = "";
    });

    // Поиск / фильтр файлов
    const searchInput = document.getElementById("fileSearchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    searchInput.addEventListener("input", () => {
      DC.state.searchQuery = searchInput.value;
      clearSearchBtn.classList.toggle("hidden", !searchInput.value);
      DC.renderFileTree();
    });
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      DC.state.searchQuery = "";
      clearSearchBtn.classList.add("hidden");
      DC.renderFileTree();
      searchInput.focus();
    });

    // Развернуть / свернуть все папки
    document.getElementById("expandAllBtn").addEventListener("click", () => {
      DC.state.collapsedFolders.clear();
      DC.renderFileTree();
      DC.showToast("Все папки развёрнуты");
    });
    document.getElementById("collapseAllBtn").addEventListener("click", () => {
      const proj = DC.getActiveProject();
      if (!proj) return;
      ensureExplicitFolders(proj);
      proj.files.forEach((f) => {
        if (f.kind === "folder") DC.state.collapsedFolders.add(f.path);
      });
      DC.renderFileTree();
      DC.showToast("Все папки свёрнуты");
    });

    // Внешний Drag-and-Drop файлов с рабочего стола прямо на левую панель
    const panelFiles = document.getElementById("panelFiles");
    const dropOverlay = document.getElementById("dropFilesOverlay");
    const dropLabel = document.getElementById("dropTargetFolderLabel");
    let externalDragDepth = 0;

    function isExternalFileDrag(e) {
      return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
    }

    panelFiles.addEventListener("dragenter", (e) => {
      if (!isExternalFileDrag(e)) return;
      e.preventDefault();
      externalDragDepth++;
      if (dropLabel) {
        dropLabel.textContent = DC.state.selectedFolder
          ? `Будет добавлено в папку /${DC.state.selectedFolder}`
          : "Автосортировка по папкам (img, audio, video, fonts...)";
      }
      dropOverlay.classList.add("is-active");
    });

    panelFiles.addEventListener("dragover", (e) => {
      if (!isExternalFileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });

    panelFiles.addEventListener("dragleave", (e) => {
      if (!isExternalFileDrag(e)) return;
      externalDragDepth = Math.max(0, externalDragDepth - 1);
      if (externalDragDepth === 0) {
        dropOverlay.classList.remove("is-active");
      }
    });

    panelFiles.addEventListener("drop", async (e) => {
      if (!isExternalFileDrag(e)) return;
      e.preventDefault();
      externalDragDepth = 0;
      dropOverlay.classList.remove("is-active");
      if (e.dataTransfer.files && e.dataTransfer.files.length) {
        await DC.importExternalFiles(e.dataTransfer.files);
      }
    });
  };
})();