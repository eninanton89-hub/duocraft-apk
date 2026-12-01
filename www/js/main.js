/* ==========================================================================
   DuoWatch — App Bootstrap, Room Entry, Tabs, Customization & IndexedDB UI
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  let els = {};
  let draftProfileId = 'anton';

  function cacheDom() {
    els = {
      headerProfile: document.getElementById('dw-header-profile'),
      roomBadge: document.getElementById('dw-room-badge'),
      roomCodeText: document.getElementById('dw-room-code-text'),
      btnRoomModal: document.getElementById('dw-btn-room-modal'),
      btnSettings: document.getElementById('dw-btn-settings'),

      // URL Bar & Controls
      urlBar: document.getElementById('dw-url-bar'),
      urlInput: document.getElementById('dw-url-input'),
      btnClearUrl: document.getElementById('dw-btn-clear-url'),
      btnQuickQueue: document.getElementById('dw-btn-quick-queue'),
      btnCountdown: document.getElementById('dw-btn-countdown'),
      btnCountdownExt: document.getElementById('dw-btn-countdown-ext'),
      btnForceSync: document.getElementById('dw-btn-force-sync'),
stageWrap: document.getElementById('dw-stage-wrap'),
      btnFullscreen: document.getElementById('dw-btn-fullscreen'),
      btnExitFullscreen: document.getElementById('dw-btn-exit-fullscreen'),

      // Tabs & Mobile Landscape Chat
      tabsWrap: document.querySelector('.dw-tabs'),
      tabChat: document.getElementById('dw-tab-chat'),
      tabPlaylist: document.getElementById('dw-tab-playlist'),
      panelChat: document.getElementById('dw-panel-chat'),
      panelPlaylist: document.getElementById('dw-panel-playlist'),
      btnLandscapeChat: document.getElementById('dw-btn-landscape-chat'),
      btnCloseOverlayChat: document.getElementById('dw-btn-close-overlay-chat'),

      // Room Login Modal
      modalRoom: document.getElementById('dw-modal-room'),
      btnCloseRoomModal: document.getElementById('dw-btn-close-room-modal'),
      profileCards: document.querySelectorAll('.dw-profile-card'),
      inputRoomCode: document.getElementById('dw-input-room-code'),
      btnGenCode: document.getElementById('dw-btn-gen-code'),
      btnJoinRoom: document.getElementById('dw-btn-join-room'),

      // Settings Modal
      modalSettings: document.getElementById('dw-modal-settings'),
      btnCloseSettings: document.getElementById('dw-btn-close-settings'),
      settingsProfileLabel: document.getElementById('dw-settings-profile-label'),
      toggleTurbo: document.getElementById('dw-toggle-turbo'),
      themeOptions: document.querySelectorAll('[data-set-theme]'),
      iriOptions: document.querySelectorAll('[data-set-iri]'),
      bgUpload: document.getElementById('dw-bg-upload'),
      btnClearBg: document.getElementById('dw-btn-clear-bg'),
      sliderDim: document.getElementById('dw-slider-dim'),
      valDim: document.getElementById('dw-val-dim'),
      sliderBlur: document.getElementById('dw-slider-blur'),
      valBlur: document.getElementById('dw-val-blur'),
      btnSwitchRoomFromSettings: document.getElementById('dw-btn-switch-room-from-settings')
    };
  }

  // ------------------------------------------------------------------------
  // 1. Управление модалками (120 FPS Spring Open/Close)
  // ------------------------------------------------------------------------
  function openModal(type) {
    if (type === 'room' && els.modalRoom) {
      draftProfileId = DW.state.profileId || draftProfileId || 'anton';
      updateProfileCardsSelection(draftProfileId);
      if (els.inputRoomCode) {
        els.inputRoomCode.value = DW.state.roomCode || DW.DEFAULT_ROOM_CODE;
      }
      if (els.btnCloseRoomModal) {
        els.btnCloseRoomModal.classList.toggle('hidden', !DW.state.joined);
      }
      els.modalRoom.classList.add('is-open');
    } else if (type === 'settings' && els.modalSettings) {
      syncSettingsModalControls();
      els.modalSettings.classList.add('is-open');
    }
  }

  function closeModal(type) {
    if (type === 'room' && els.modalRoom) {
      // Нельзя закрыть экран входа, пока не выбран профиль при первом запуске
      if (!DW.state.joined) return;
      els.modalRoom.classList.remove('is-open');
    } else if (type === 'settings' && els.modalSettings) {
      els.modalSettings.classList.remove('is-open');
    }
  }

  function updateProfileCardsSelection(profileId) {
    els.profileCards.forEach(function (card) {
      const selected = card.dataset.profile === profileId;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  // ------------------------------------------------------------------------
  // 2. Индивидуальные темы, переливы, Turbo и кастомный фон профиля (IndexedDB)
  // ------------------------------------------------------------------------
  function loadAndApplyProfileCustomization(profileId) {
    const profile = DW.getProfile(profileId);
    const settings = DW.storage.loadProfileSettings(profile.id);
    DW.utils.applySettingsToDOM(settings);
    syncSettingsModalControls();

    // Подгружаем индивидуальный фон профиля из IndexedDB
    DW.bgStore
      .load(profile.id)
      .then(function (blob) {
        DW.bgStore.applyBlobToDOM(blob);
      })
      .catch(function () {
        DW.bgStore.applyBlobToDOM(null);
      });
  }

  const persistSettingsDebounced = DW.utils.debounce(function () {
    if (DW.state.profileId) {
      DW.storage.saveProfileSettings(DW.state.profileId, DW.state.settings);
    }
  }, 140);

  function updateSettings(partial, immediateSave) {
    DW.utils.applySettingsToDOM(partial);
    syncSettingsModalControls();
    if (immediateSave && DW.state.profileId) {
      DW.storage.saveProfileSettings(DW.state.profileId, DW.state.settings);
    } else {
      persistSettingsDebounced();
    }
  }

  function syncSettingsModalControls() {
    const cfg = DW.state.settings;
    const profile = DW.getProfile();

    if (els.settingsProfileLabel) {
      els.settingsProfileLabel.textContent = 'Профиль: ' + profile.label + ' · личные настройки';
    }

    if (els.toggleTurbo) {
      els.toggleTurbo.checked = Boolean(cfg.turbo);
    }

    els.themeOptions.forEach(function (btn) {
      btn.classList.toggle('is-selected', btn.dataset.setTheme === cfg.theme);
    });

    els.iriOptions.forEach(function (btn) {
      btn.classList.toggle('is-selected', btn.dataset.setIri === (cfg.iridescent || 'none'));
    });

    if (els.sliderDim) els.sliderDim.value = String(cfg.bgDim);
    if (els.valDim) els.valDim.textContent = cfg.bgDim + '%';

    if (els.sliderBlur) els.sliderBlur.value = String(cfg.bgBlur);
    if (els.valBlur) els.valBlur.textContent = cfg.bgBlur + 'px';
  }

  // ------------------------------------------------------------------------
  // 3. Вход в комнату и связка всех модулей
  // ------------------------------------------------------------------------
  function enterRoom(profileId, rawRoomCode) {
    const profile = DW.PROFILES[profileId] ? DW.PROFILES[profileId] : DW.PROFILES.anton;
    const roomCode = DW.utils.normalizeRoomCode(rawRoomCode || DW.DEFAULT_ROOM_CODE);

    DW.state.profileId = profile.id;
    DW.state.roomCode = roomCode;
    draftProfileId = profile.id;

    DW.storage.saveSession(profile.id, roomCode);

    // Обновляем шапку
    if (els.headerProfile) els.headerProfile.textContent = profile.label;
    if (els.roomCodeText) els.roomCodeText.textContent = roomCode;

    // Загружаем индивидуальную тему, переливы, Turbo и фон из IndexedDB
    loadAndApplyProfileCustomization(profile.id);

    // Запускаем синхронизацию комнаты и потоки чата/реакций/очереди
    DW.sync.joinRoom(roomCode);
    DW.chat.joinRoom(roomCode);

    if (els.modalRoom) {
      els.modalRoom.classList.remove('is-open');
    }

    DW.utils.toast('Комната ' + roomCode + ' · ' + profile.label, 'success');
  }

  // ------------------------------------------------------------------------
  // 4. Переключение вкладок (Чат / Очередь) и альбомного оверлей-чата
  // ------------------------------------------------------------------------
  function setActiveTab(tabName) {
    const tab = tabName === 'playlist' ? 'playlist' : 'chat';
    DW.state.activeTab = tab;

    if (els.tabsWrap) {
      els.tabsWrap.setAttribute('data-active-tab', tab);
    }

    if (els.tabChat && els.tabPlaylist) {
      const isChat = tab === 'chat';
      els.tabChat.classList.toggle('is-active', isChat);
      els.tabChat.setAttribute('aria-selected', isChat ? 'true' : 'false');
      els.tabPlaylist.classList.toggle('is-active', !isChat);
      els.tabPlaylist.setAttribute('aria-selected', !isChat ? 'true' : 'false');
    }

    if (els.panelChat && els.panelPlaylist) {
      els.panelChat.classList.toggle('is-active', tab === 'chat');
      els.panelPlaylist.classList.toggle('is-active', tab === 'playlist');
    }

    if (tab === 'chat' && DW.chat) {
      DW.chat.clearUnread();
    }
  }

  function setLandscapeChatOpen(open) {
    document.body.classList.toggle('dw-landscape-chat-open', Boolean(open));
    if (open && DW.state.activeTab === 'chat' && DW.chat) {
      DW.chat.clearUnread();
    }
  }

function syncFullscreenUI(active) {
    if (els.stageWrap) {
      els.stageWrap.classList.toggle('is-fullscreen', active);
    }
    if (els.btnExitFullscreen) {
      els.btnExitFullscreen.classList.toggle('hidden', !active);
    }
  }

  function enterFullscreen() {
    if (!els.stageWrap) return;
    syncFullscreenUI(true);

    const req =
      els.stageWrap.requestFullscreen ||
      els.stageWrap.webkitRequestFullscreen ||
      els.stageWrap.msRequestFullscreen;

    if (typeof req === 'function') {
      try {
        const res = req.call(els.stageWrap);
        if (res && typeof res.catch === 'function') {
          res.catch(function () {});
        }
      } catch (_) {}
    }

    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('landscape').catch(function () {});
    }
  }

  function exitFullscreen() {
    syncFullscreenUI(false);

    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exit === 'function') {
        try {
          exit.call(document);
        } catch (_) {}
      }
    }

    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      try {
        screen.orientation.unlock();
      } catch (_) {}
    }
  }

  // ------------------------------------------------------------------------
  // 5. Навешивание всех UI-обработчиков
  // ------------------------------------------------------------------------
  function bindEvents() {
    // Копирование кода комнаты по клику на бейдж в шапке
    if (els.roomBadge) {
      els.roomBadge.addEventListener('click', function () {
        const code = DW.state.roomCode || DW.DEFAULT_ROOM_CODE;
        DW.utils.copyToClipboard(code).then(function () {
          DW.utils.toast('Код комнаты ' + code + ' скопирован', 'success');
        });
      });
    }

    // Кнопки открытия модалок
    if (els.btnRoomModal) {
      els.btnRoomModal.addEventListener('click', function () {
        openModal('room');
      });
    }
    if (els.btnSettings) {
      els.btnSettings.addEventListener('click', function () {
        openModal('settings');
      });
    }
    if (els.btnCloseRoomModal) {
      els.btnCloseRoomModal.addEventListener('click', function () {
        closeModal('room');
      });
    }
    if (els.btnCloseSettings) {
      els.btnCloseSettings.addEventListener('click', function () {
        closeModal('settings');
      });
    }
    if (els.btnSwitchRoomFromSettings) {
      els.btnSwitchRoomFromSettings.addEventListener('click', function () {
        closeModal('settings');
        openModal('room');
      });
    }

    // Закрытие модалок по клику на подложку
    document.querySelectorAll('[data-close-modal]').forEach(function (backdrop) {
      backdrop.addEventListener('click', function () {
        closeModal(backdrop.dataset.closeModal);
      });
    });

    // Закрытие по Escape
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (els.modalSettings && els.modalSettings.classList.contains('is-open')) {
        closeModal('settings');
      } else if (els.modalRoom && els.modalRoom.classList.contains('is-open')) {
        closeModal('room');
      } else if (document.body.classList.contains('dw-landscape-chat-open')) {
        setLandscapeChatOpen(false);
      }
    });

    // Выбор профиля в модалке входа
    els.profileCards.forEach(function (card) {
      card.addEventListener('click', function () {
        draftProfileId = card.dataset.profile || 'anton';
        updateProfileCardsSelection(draftProfileId);
        // Предпросмотр личной темы выбранного профиля сразу при клике
        loadAndApplyProfileCustomization(draftProfileId);
      });
    });

    // Генерация случайного кода комнаты
    if (els.btnGenCode && els.inputRoomCode) {
      els.btnGenCode.addEventListener('click', function () {
        els.inputRoomCode.value = DW.utils.generateRoomCode();
      });
    }

    // Подтверждение входа в комнату
    if (els.btnJoinRoom) {
      els.btnJoinRoom.addEventListener('click', function () {
        const code = els.inputRoomCode ? els.inputRoomCode.value : DW.DEFAULT_ROOM_CODE;
        enterRoom(draftProfileId, code);
      });
    }

    if (els.inputRoomCode) {
      els.inputRoomCode.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          enterRoom(draftProfileId, els.inputRoomCode.value);
        }
      });
    }

    // Верхняя строка загрузки ссылки
    if (els.urlBar && els.urlInput) {
      els.urlBar.addEventListener('submit', function (event) {
        event.preventDefault();
        const rawUrl = els.urlInput.value.trim();
        if (!rawUrl) {
          DW.utils.toast('Вставьте ссылку на видео');
          return;
        }
        DW.sync.loadVideo(rawUrl);
      });

      els.urlInput.addEventListener('input', function () {
        if (els.btnClearUrl) {
          els.btnClearUrl.classList.toggle('hidden', !els.urlInput.value.trim());
        }
      });
    }

    if (els.btnClearUrl && els.urlInput) {
      els.btnClearUrl.addEventListener('click', function () {
        els.urlInput.value = '';
        els.btnClearUrl.classList.add('hidden');
        els.urlInput.focus();
      });
    }

    // Быстрое добавление ссылки из верхней строки в очередь серий
    if (els.btnQuickQueue && els.urlInput) {
      els.btnQuickQueue.addEventListener('click', function () {
        const rawUrl = els.urlInput.value.trim();
        if (!rawUrl) {
          setActiveTab('playlist');
          DW.utils.toast('Вставьте ссылку или добавьте серию в очередь');
          return;
        }
        if (DW.chat.addToPlaylist(rawUrl, '')) {
          els.urlInput.value = '';
          if (els.btnClearUrl) els.btnClearUrl.classList.add('hidden');
        }
      });
    }

    // Кнопки «Старт на 3-2-1» и «Синхро»
    if (els.btnCountdown) {
      els.btnCountdown.addEventListener('click', function () {
        DW.sync.triggerCountdown();
      });
    }
    if (els.btnCountdownExt) {
      els.btnCountdownExt.addEventListener('click', function () {
        DW.sync.triggerCountdown();
      });
    }
    if (els.btnForceSync) {
      els.btnForceSync.addEventListener('click', function () {
        DW.sync.forceSync();
      });
    }
if (els.btnFullscreen) {
      els.btnFullscreen.addEventListener('click', enterFullscreen);
    }
    if (els.btnExitFullscreen) {
      els.btnExitFullscreen.addEventListener('click', exitFullscreen);
    }
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement) syncFullscreenUI(false);
    });
    document.addEventListener('webkitfullscreenchange', function () {
      if (!document.webkitFullscreenElement) syncFullscreenUI(false);
    });
    // Вкладки «Чат» и «Очередь»
    if (els.tabChat) {
      els.tabChat.addEventListener('click', function () {
        setActiveTab('chat');
      });
    }
    if (els.tabPlaylist) {
      els.tabPlaylist.addEventListener('click', function () {
        setActiveTab('playlist');
      });
    }

    // Полупрозрачный оверлей-чат в альбомной ориентации телефона
    if (els.btnLandscapeChat) {
      els.btnLandscapeChat.addEventListener('click', function () {
        setLandscapeChatOpen(true);
      });
    }
    if (els.btnCloseOverlayChat) {
      els.btnCloseOverlayChat.addEventListener('click', function () {
        setLandscapeChatOpen(false);
      });
    }

    // Настройки: 120 FPS Turbo
    if (els.toggleTurbo) {
      els.toggleTurbo.addEventListener('change', function () {
        updateSettings({ turbo: els.toggleTurbo.checked }, true);
        DW.utils.toast(
          els.toggleTurbo.checked ? 'Режим 120 FPS Turbo включён' : 'Стеклянный эффект восстановлен'
        );
      });
    }

    // Настройки: Темы оформления
    els.themeOptions.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const theme = btn.dataset.setTheme;
        if (theme) updateSettings({ theme: theme }, true);
      });
    });

    // Настройки: 5 палитр переливов
    els.iriOptions.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const iri = btn.dataset.setIri || 'none';
        updateSettings({ iridescent: iri }, true);
      });
    });

    // Настройки: Загрузка своего фона из галереи в IndexedDB
    if (els.bgUpload) {
      els.bgUpload.addEventListener('change', function () {
        const file = els.bgUpload.files && els.bgUpload.files[0];
        if (!file) return;

        if (!file.type || !file.type.startsWith('image/')) {
          DW.utils.toast('Выберите изображение (JPG, PNG, WebP)', 'error');
          els.bgUpload.value = '';
          return;
        }

        const profileId = DW.state.profileId || draftProfileId || 'anton';
        DW.bgStore.applyBlobToDOM(file);
        DW.bgStore
          .save(profileId, file)
          .then(function () {
            DW.utils.toast('Фон сохранён в памяти устройства', 'success');
          })
          .catch(function (err) {
            if (typeof DW.reportError === 'function') {
              DW.reportError('Ошибка сохранения фона: ' + (err.message || err));
            }
          });

        els.bgUpload.value = '';
      });
    }

    // Настройки: Удаление своего фона
    if (els.btnClearBg) {
      els.btnClearBg.addEventListener('click', function () {
        const profileId = DW.state.profileId || draftProfileId || 'anton';
        DW.bgStore.applyBlobToDOM(null);
        DW.bgStore
          .remove(profileId)
          .then(function () {
            DW.utils.toast('Свой фон удалён');
          })
          .catch(function () {});
      });
    }

    // Настройки: Ползунки затемнения (0-90%) и размытия (0-20px) в реальном времени
    if (els.sliderDim) {
      els.sliderDim.addEventListener('input', function () {
        const val = Number(els.sliderDim.value) || 0;
        if (els.valDim) els.valDim.textContent = val + '%';
        updateSettings({ bgDim: val }, false);
      });
    }

    if (els.sliderBlur) {
      els.sliderBlur.addEventListener('input', function () {
        const val = Number(els.sliderBlur.value) || 0;
        if (els.valBlur) els.valBlur.textContent = val + 'px';
        updateSettings({ bgBlur: val }, false);
      });
    }
  }

  // ------------------------------------------------------------------------
  // 6. Запуск приложения (Boot)
  // ------------------------------------------------------------------------
  function bootstrap() {
    cacheDom();

    // Инициализируем модули строго в порядке зависимостей
    DW.player.init();
    DW.sync.init();
    DW.chat.init();
    bindEvents();

    // Поддержка URL-параметра ?room=CODE (удобно делиться ссылкой)
    let urlRoomCode = null;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('room')) {
        urlRoomCode = DW.utils.normalizeRoomCode(params.get('room'));
      }
    } catch (_) {}

    // Проверяем сохранённую сессию в localStorage
    const savedSession = DW.storage.loadSession();
    if (savedSession && savedSession.profileId) {
      enterRoom(savedSession.profileId, urlRoomCode || savedSession.roomCode);
    } else {
      draftProfileId = 'anton';
      DW.state.roomCode = urlRoomCode || DW.DEFAULT_ROOM_CODE;
      loadAndApplyProfileCustomization(draftProfileId);
      openModal('room');
    }
  }

  DW.main = {
    openModal: openModal,
    closeModal: closeModal,
    enterRoom: enterRoom,
    setActiveTab: setActiveTab
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();