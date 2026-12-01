/* ==========================================================================
   DuoWatch — App Bootstrap, Room Entry, Fullscreen, Local File & Settings UI
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  let els = {};
  let draftProfileId = 'anton';
  let aniEpisodesCache = {};
  let autoNextTimer = null;
  let autoNextTarget = null;

  function cacheDom() {
    els = {
      headerProfile: document.getElementById('dw-header-profile'),
      roomBadge: document.getElementById('dw-room-badge'),
      roomCodeText: document.getElementById('dw-room-code-text'),
      btnRoomModal: document.getElementById('dw-btn-room-modal'),
      btnSettings: document.getElementById('dw-btn-settings'),

      // URL Bar, Local File & Controls
      urlBar: document.getElementById('dw-url-bar'),
      urlInput: document.getElementById('dw-url-input'),
      btnClearUrl: document.getElementById('dw-btn-clear-url'),
      btnLocalFile: document.getElementById('dw-btn-local-file'),
      localFileInput: document.getElementById('dw-local-file-input'),
      btnQuickQueue: document.getElementById('dw-btn-quick-queue'),
      btnSkipOp: document.getElementById('dw-btn-skip-op'),
      btnCountdown: document.getElementById('dw-btn-countdown'),
      btnCountdownExt: document.getElementById('dw-btn-countdown-ext'),
      btnForceSync: document.getElementById('dw-btn-force-sync'),
      sourceBar: document.getElementById('dw-source-bar'),

      // Auto-Next Episode Overlay
      nextEpOverlay: document.getElementById('dw-next-ep-overlay'),
      nextEpCard: document.getElementById('dw-next-ep-card'),
      nextEpLabel: document.getElementById('dw-next-ep-label'),
      nextEpTitle: document.getElementById('dw-next-ep-title'),
      nextEpCancel: document.getElementById('dw-next-ep-cancel'),

      // Fullscreen
      stageWrap: document.getElementById('dw-stage-wrap'),
      btnFullscreen: document.getElementById('dw-btn-fullscreen'),
      btnExitFullscreen: document.getElementById('dw-btn-exit-fullscreen'),

      // Tabs & Mobile Landscape Chat
      tabsWrap: document.querySelector('.dw-tabs'),
      tabChat: document.getElementById('dw-tab-chat'),
      tabPlaylist: document.getElementById('dw-tab-playlist'),
      tabActivity: document.getElementById('dw-tab-activity'),
      panelChat: document.getElementById('dw-panel-chat'),
      panelPlaylist: document.getElementById('dw-panel-playlist'),
      panelActivity: document.getElementById('dw-panel-activity'),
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
accentSwatches: document.querySelectorAll('[data-set-accent]'),
      accentPicker: document.getElementById('dw-accent-picker'),
      btnAnimeCatalog: document.getElementById('dw-btn-anime-catalog'),
      modalAnime: document.getElementById('dw-modal-anime'),
      btnCloseAnime: document.getElementById('dw-btn-close-anime'),
      animeSearchForm: document.getElementById('dw-anime-search-form'),
      animeSearchInput: document.getElementById('dw-anime-search-input'),
      animeQuickTags: document.getElementById('dw-anime-quick-tags'),
      animeStatus: document.getElementById('dw-anime-status'),
      animeResults: document.getElementById('dw-anime-results'),
      bgUpload: document.getElementById('dw-bg-upload'),
      btnClearBg: document.getElementById('dw-btn-clear-bg'),
      sliderDim: document.getElementById('dw-slider-dim'),
      valDim: document.getElementById('dw-val-dim'),
      sliderBlur: document.getElementById('dw-slider-blur'),
      valBlur: document.getElementById('dw-val-blur'),
      btnSwitchRoomFromSettings: document.getElementById('dw-btn-switch-room-from-settings')
    };
  }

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
    } else if (type === 'anime' && els.modalAnime) {
      els.modalAnime.classList.add('is-open');
      if (els.animeSearchInput) els.animeSearchInput.focus();
    }
  }

  function closeModal(type) {
    if (type === 'room' && els.modalRoom) {
      if (!DW.state.joined) return;
      els.modalRoom.classList.remove('is-open');
    } else if (type === 'settings' && els.modalSettings) {
      els.modalSettings.classList.remove('is-open');
    } else if (type === 'anime' && els.modalAnime) {
      els.modalAnime.classList.remove('is-open');
    }
  }

  function updateProfileCardsSelection(profileId) {
    els.profileCards.forEach(function (card) {
      const selected = card.dataset.profile === profileId;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function loadAndApplyProfileCustomization(profileId) {
    const profile = DW.getProfile(profileId);
    const settings = DW.storage.loadProfileSettings(profile.id);
    DW.utils.applySettingsToDOM(settings);
    syncSettingsModalControls();
    if (DW.chat && typeof DW.chat.loadProfileReactions === 'function') {
      DW.chat.loadProfileReactions(profile.id);
    }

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
    if (els.toggleTurbo) els.toggleTurbo.checked = Boolean(cfg.turbo);

    els.themeOptions.forEach(function (btn) {
      btn.classList.toggle('is-selected', btn.dataset.setTheme === cfg.theme);
    });
    els.iriOptions.forEach(function (btn) {
      btn.classList.toggle('is-selected', btn.dataset.setIri === (cfg.iridescent || 'none'));
    });
const curAccent = String(cfg.accent || '#ef4444').toLowerCase();
    els.accentSwatches.forEach(function (btn) {
      btn.classList.toggle(
        'is-selected',
        (cfg.iridescent || 'none') === 'none' && btn.dataset.setAccent.toLowerCase() === curAccent
      );
    });
    if (els.accentPicker && /^#[0-9a-f]{6}$/i.test(curAccent)) {
      els.accentPicker.value = curAccent;
    }
    if (els.sliderDim) els.sliderDim.value = String(cfg.bgDim);
    if (els.valDim) els.valDim.textContent = cfg.bgDim + '%';
    if (els.sliderBlur) els.sliderBlur.value = String(cfg.bgBlur);
    if (els.valBlur) els.valBlur.textContent = cfg.bgBlur + 'px';
  }

  function enterRoom(profileId, rawRoomCode) {
    const profile = DW.PROFILES[profileId] ? DW.PROFILES[profileId] : DW.PROFILES.anton;
    const roomCode = DW.utils.normalizeRoomCode(rawRoomCode || DW.DEFAULT_ROOM_CODE);

    DW.state.profileId = profile.id;
    DW.state.roomCode = roomCode;
    draftProfileId = profile.id;

    DW.storage.saveSession(profile.id, roomCode);

    if (els.headerProfile) els.headerProfile.textContent = profile.label;
    if (els.roomCodeText) els.roomCodeText.textContent = roomCode;

    loadAndApplyProfileCustomization(profile.id);

    DW.sync.joinRoom(roomCode);
    DW.chat.joinRoom(roomCode);

    if (els.modalRoom) els.modalRoom.classList.remove('is-open');
    DW.utils.toast('Комната ' + roomCode + ' · ' + profile.label, 'success');
  }

  function setActiveTab(tabName) {
    const tab = tabName === 'playlist' || tabName === 'activity' ? tabName : 'chat';
    DW.state.activeTab = tab;

    if (els.tabsWrap) els.tabsWrap.setAttribute('data-active-tab', tab);

    const tabs = [
      { key: 'chat', btn: els.tabChat, panel: els.panelChat },
      { key: 'playlist', btn: els.tabPlaylist, panel: els.panelPlaylist },
      { key: 'activity', btn: els.tabActivity, panel: els.panelActivity }
    ];

    tabs.forEach(function (t) {
      const active = t.key === tab;
      if (t.btn) {
        t.btn.classList.toggle('is-active', active);
        t.btn.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      if (t.panel) {
        t.panel.classList.toggle('is-active', active);
      }
    });

    if (tab === 'chat' && DW.chat) DW.chat.clearUnread();
  }

  function setLandscapeChatOpen(open) {
    document.body.classList.toggle('dw-landscape-chat-open', Boolean(open));
    if (open && DW.state.activeTab === 'chat' && DW.chat) DW.chat.clearUnread();
  }

  // Полный экран сцены (с реакциями и оверлеями)
  function syncFullscreenUI(active) {
    if (els.stageWrap) els.stageWrap.classList.toggle('is-fullscreen', active);
    if (els.btnExitFullscreen) els.btnExitFullscreen.classList.toggle('hidden', !active);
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
        if (res && typeof res.catch === 'function') res.catch(function () {});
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

  function buildAniEpisodeSources(ep) {
    const sources = [];
    if (ep && ep.hls_1080) sources.push({ type: 'hls', url: ep.hls_1080, label: 'HLS 1080p', badge: 'HLS 1080p' });
    if (ep && ep.hls_720) sources.push({ type: 'hls', url: ep.hls_720, label: 'HLS 720p', badge: 'HLS 720p' });
    if (ep && ep.hls_480) sources.push({ type: 'hls', url: ep.hls_480, label: 'HLS 480p', badge: 'HLS 480p' });
    return sources;
  }

  function fetchAniLibertyEpisodesCached(releaseId) {
    const key = String(releaseId);
    if (Array.isArray(aniEpisodesCache[key]) && aniEpisodesCache[key].length) {
      return Promise.resolve(aniEpisodesCache[key]);
    }
    return fetch('https://aniliberty.top/api/v1/anime/releases/' + encodeURIComponent(key))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        const eps = Array.isArray(data && data.episodes) ? data.episodes : [];
        aniEpisodesCache[key] = eps;
        return eps;
      })
      .catch(function () {
        return [];
      });
  }

  function playAniLibertyRelease(releaseId, releaseTitle, targetOrdinal, startTime, autoPlay) {
    DW.utils.toast('Загружаем серию из AniLiberty...');
    return fetchAniLibertyEpisodesCached(releaseId).then(function (eps) {
      if (!eps.length) {
        DW.utils.toast('Серии релиза недоступны', 'error');
        return false;
      }
      const wanted = eps.find(function (e) { return Number(e.ordinal) === Number(targetOrdinal); }) || eps[0];
      const sources = buildAniEpisodeSources(wanted);
      if (!sources.length) {
        DW.utils.toast('Нет доступных HLS-потоков', 'error');
        return false;
      }
      const epNum = wanted.ordinal != null ? wanted.ordinal : 1;
      const title = (releaseTitle || 'Аниме') + ' — Серия ' + epNum;
      return DW.sync.loadDirectSources(sources[0].url, title, sources, {
        startTime: startTime || 0,
        autoPlay: autoPlay !== false,
        animeMeta: {
          releaseId: releaseId,
          releaseTitle: releaseTitle || 'Аниме',
          epOrdinal: epNum
        }
      });
    });
  }

  function resolveNextEpisodeTarget() {
    const list = DW.state.playlist || [];
    const currentUrl = DW.state.videoUrl || '';
    if (list.length && currentUrl) {
      const idx = list.findIndex(function (item) { return item.url === currentUrl; });
      if (idx >= 0 && idx + 1 < list.length) {
        const nextItem = list[idx + 1];
        return Promise.resolve({
          kind: 'playlist',
          title: nextItem.title || 'Серия ' + (idx + 2),
          item: nextItem
        });
      }
    }

    const meta = DW.state.animeMeta;
    if (meta && meta.releaseId != null && meta.epOrdinal != null) {
      return fetchAniLibertyEpisodesCached(meta.releaseId).then(function (eps) {
        if (!eps.length) return null;
        const curIdx = eps.findIndex(function (e) { return Number(e.ordinal) === Number(meta.epOrdinal); });
        let nextEp = null;
        if (curIdx >= 0 && curIdx + 1 < eps.length) {
          nextEp = eps[curIdx + 1];
        } else {
          nextEp = eps.find(function (e) { return Number(e.ordinal) > Number(meta.epOrdinal); }) || null;
        }
        if (!nextEp) return null;
        const sources = buildAniEpisodeSources(nextEp);
        if (!sources.length) return null;
        const epNum = nextEp.ordinal != null ? nextEp.ordinal : Number(meta.epOrdinal) + 1;
        return {
          kind: 'aniliberty',
          title: (meta.releaseTitle || 'Аниме') + ' — Серия ' + epNum,
          sources: sources,
          animeMeta: {
            releaseId: meta.releaseId,
            releaseTitle: meta.releaseTitle || 'Аниме',
            epOrdinal: epNum
          }
        };
      });
    }

    return Promise.resolve(null);
  }

  function cancelAutoNextOverlay(syncToRoom) {
    if (autoNextTimer) {
      clearInterval(autoNextTimer);
      autoNextTimer = null;
    }
    autoNextTarget = null;
    if (els.nextEpOverlay) els.nextEpOverlay.classList.add('hidden');
    if (syncToRoom && DW.sync && typeof DW.sync.cancelAutoNext === 'function') {
      DW.sync.cancelAutoNext();
    }
  }

  function executeAutoNextTarget() {
    const target = autoNextTarget;
    cancelAutoNextOverlay(false);
    if (!target) return;

    if (target.kind === 'playlist' && target.item) {
      DW.sync.loadVideo(target.item.url, target.item.title, { autoPlay: true });
    } else if (target.kind === 'aniliberty' && target.sources && target.sources.length) {
      DW.sync.loadDirectSources(target.sources[0].url, target.title, target.sources, {
        autoPlay: true,
        animeMeta: target.animeMeta
      });
    }
  }

  function triggerAutoNextOverlay() {
    resolveNextEpisodeTarget().then(function (target) {
      if (!target || !els.nextEpOverlay) return;
      cancelAutoNextOverlay(false);
      autoNextTarget = target;

      let left = 3;
      if (els.nextEpTitle) els.nextEpTitle.textContent = target.title || 'Следующая серия';
      if (els.nextEpLabel) els.nextEpLabel.textContent = 'Следующая серия через ' + left + '…';
      els.nextEpOverlay.classList.remove('hidden');

      autoNextTimer = setInterval(function () {
        left -= 1;
        if (left <= 0) {
          executeAutoNextTarget();
          return;
        }
        if (els.nextEpLabel) els.nextEpLabel.textContent = 'Следующая серия через ' + left + '…';
      }, 1000);
    });
  }

  function bindEvents() {
    if (els.roomBadge) {
      els.roomBadge.addEventListener('click', function () {
        const code = DW.state.roomCode || DW.DEFAULT_ROOM_CODE;
        DW.utils.copyToClipboard(code).then(function () {
          DW.utils.toast('Код комнаты ' + code + ' скопирован', 'success');
        });
      });
    }

    if (els.btnRoomModal) els.btnRoomModal.addEventListener('click', function () { openModal('room'); });
    if (els.btnSettings) els.btnSettings.addEventListener('click', function () { openModal('settings'); });
    if (els.btnCloseRoomModal) els.btnCloseRoomModal.addEventListener('click', function () { closeModal('room'); });
    if (els.btnCloseSettings) els.btnCloseSettings.addEventListener('click', function () { closeModal('settings'); });

    if (els.btnSwitchRoomFromSettings) {
      els.btnSwitchRoomFromSettings.addEventListener('click', function () {
        closeModal('settings');
        openModal('room');
      });
    }

    document.querySelectorAll('[data-close-modal]').forEach(function (backdrop) {
      backdrop.addEventListener('click', function () {
        closeModal(backdrop.dataset.closeModal);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (DW.chat && typeof DW.chat.closeReactionPicker === 'function') {
        DW.chat.closeReactionPicker();
      }
      if (els.modalAnime && els.modalAnime.classList.contains('is-open')) {
        closeModal('anime');
      } else if (els.modalSettings && els.modalSettings.classList.contains('is-open')) {
        closeModal('settings');
      } else if (els.modalRoom && els.modalRoom.classList.contains('is-open')) {
        closeModal('room');
      } else if (els.stageWrap && els.stageWrap.classList.contains('is-fullscreen')) {
        exitFullscreen();
      } else if (document.body.classList.contains('dw-landscape-chat-open')) {
        setLandscapeChatOpen(false);
      }
    });

    els.profileCards.forEach(function (card) {
      card.addEventListener('click', function () {
        draftProfileId = card.dataset.profile || 'anton';
        updateProfileCardsSelection(draftProfileId);
        loadAndApplyProfileCustomization(draftProfileId);
      });
    });

    if (els.btnGenCode && els.inputRoomCode) {
      els.btnGenCode.addEventListener('click', function () {
        els.inputRoomCode.value = DW.utils.generateRoomCode();
      });
    }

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

    // Загрузка ссылки через парсер
    if (els.urlBar && els.urlInput) {
      els.urlBar.addEventListener('submit', function (event) {
        event.preventDefault();
        const rawUrl = els.urlInput.value.trim();
        if (!rawUrl) {
          DW.utils.toast('Вставьте ссылку на видео или сайт');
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

    // Кнопка локального видеофайла 📁
    if (els.btnLocalFile && els.localFileInput) {
      els.btnLocalFile.addEventListener('click', function () {
        els.localFileInput.click();
      });
      els.localFileInput.addEventListener('change', function () {
        const file = els.localFileInput.files && els.localFileInput.files[0];
        if (file) {
          DW.sync.loadLocalFile(file);
        }
        els.localFileInput.value = '';
      });
    }

    // Переключение между найденными плеерами / качеством
    if (els.sourceBar) {
      els.sourceBar.addEventListener('click', function (event) {
        const pill = event.target.closest('[data-source-idx]');
        if (!pill) return;
        DW.sync.switchSource(Number(pill.dataset.sourceIdx));
      });
    }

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

    if (els.btnSkipOp) {
      els.btnSkipOp.addEventListener('click', function () {
        if (!DW.state.videoUrl) {
          DW.utils.toast('Сначала загрузите видео');
          return;
        }
        const cur = DW.player.getCurrentTime();
        const dur = DW.player.getDuration();
        let target = cur + 85;
        if (dur > 10 && target > dur - 2) {
          target = Math.max(0, dur - 2);
        }
        DW.sync.seekTo(target);
      });
    }

    if (els.nextEpCard) {
      els.nextEpCard.addEventListener('click', function (event) {
        if (event.target.closest('#dw-next-ep-cancel')) return;
        executeAutoNextTarget();
      });
    }

    if (els.nextEpCancel) {
      els.nextEpCancel.addEventListener('click', function (event) {
        event.stopPropagation();
        cancelAutoNextOverlay(true);
      });
    }

    if (els.btnCountdown) els.btnCountdown.addEventListener('click', function () { DW.sync.triggerCountdown(); });
    if (els.btnCountdownExt) els.btnCountdownExt.addEventListener('click', function () { DW.sync.triggerCountdown(); });
    if (els.btnForceSync) els.btnForceSync.addEventListener('click', function () { DW.sync.forceSync(); });

    // Полный экран
    if (els.btnFullscreen) els.btnFullscreen.addEventListener('click', enterFullscreen);
    if (els.btnExitFullscreen) els.btnExitFullscreen.addEventListener('click', exitFullscreen);
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement) syncFullscreenUI(false);
    });
    document.addEventListener('webkitfullscreenchange', function () {
      if (!document.webkitFullscreenElement) syncFullscreenUI(false);
    });

    if (els.tabChat) els.tabChat.addEventListener('click', function () { setActiveTab('chat'); });
    if (els.tabPlaylist) els.tabPlaylist.addEventListener('click', function () { setActiveTab('playlist'); });
    if (els.tabActivity) els.tabActivity.addEventListener('click', function () { setActiveTab('activity'); });

    if (els.btnLandscapeChat) els.btnLandscapeChat.addEventListener('click', function () { setLandscapeChatOpen(true); });
    if (els.btnCloseOverlayChat) els.btnCloseOverlayChat.addEventListener('click', function () { setLandscapeChatOpen(false); });

    if (els.toggleTurbo) {
      els.toggleTurbo.addEventListener('change', function () {
        updateSettings({ turbo: els.toggleTurbo.checked }, true);
        DW.utils.toast(
          els.toggleTurbo.checked ? 'Режим 120 FPS Turbo включён' : 'Стеклянный эффект восстановлен'
        );
      });
    }

    els.themeOptions.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const theme = btn.dataset.setTheme;
        if (theme) updateSettings({ theme: theme }, true);
      });
    });

    els.iriOptions.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const iri = btn.dataset.setIri || 'none';
        updateSettings({ iridescent: iri }, true);
      });
    });
els.accentSwatches.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const color = btn.dataset.setAccent;
        if (color) updateSettings({ accent: color, iridescent: 'none' }, true);
      });
    });

    if (els.accentPicker) {
      els.accentPicker.addEventListener('input', function () {
        updateSettings({ accent: els.accentPicker.value, iridescent: 'none' }, false);
      });
    }

    // Каталог аниме (AniLiberty API v1 — прямые .m3u8 потоки)
    function setAnimeStatus(text) {
      if (!els.animeStatus) return;
      els.animeStatus.textContent = text || '';
      els.animeStatus.classList.toggle('hidden', !text);
    }

    function searchAniLiberty(query) {
      const q = String(query || '').trim();
      if (!q || !els.animeResults) return;
      setAnimeStatus('Ищем в AniLiberty...');
      els.animeResults.innerHTML = '';

      fetch('https://aniliberty.top/api/v1/app/search/releases?query=' + encodeURIComponent(q))
        .then(function (r) { return r.json(); })
        .then(function (list) {
          if (!Array.isArray(list) || !list.length) {
            setAnimeStatus('Ничего не найдено. Попробуйте другое название.');
            return;
          }
          setAnimeStatus('Найдено релизов: ' + list.length + ' · нажмите, чтобы выбрать серию');
          const frag = document.createDocumentFragment();
          list.slice(0, 15).forEach(function (rel) {
            const title = (rel.name && (rel.name.main || rel.name.english)) || 'Аниме';
            const year = rel.year ? ' (' + rel.year + ')' : '';
            const epInfo = 'Серий: ' + (rel.episodes_total || '?');
            const item = document.createElement('div');
            item.className = 'dw-pl-item';
            item.innerHTML =
              '<div class="dw-pl-item__info">' +
              '<div class="dw-pl-item__title">' + DW.utils.escapeHtml(title + year) + '</div>' +
              '<div class="dw-pl-item__url">' + DW.utils.escapeHtml(epInfo) + ' · AniLiberty</div>' +
              '</div>' +
              '<div class="dw-pl-item__actions">' +
              '<button type="button" class="dw-btn dw-btn--ghost dw-btn--sm" data-plan-rel="1" title="Добавить в «Хотим посмотреть»">+ Хотим</button>' +
              '<button type="button" class="dw-btn dw-btn--secondary dw-btn--sm">Серии</button>' +
              '</div>';
            const planBtn = item.querySelector('[data-plan-rel]');
            if (planBtn) {
              planBtn.addEventListener('click', function (ev) {
                ev.stopPropagation();
                if (DW.activity && typeof DW.activity.addPlanned === 'function') {
                  DW.activity.addPlanned({
                    title: title,
                    episodeLabel: epInfo,
                    animeMeta: {
                      releaseId: rel.id,
                      releaseTitle: title,
                      epOrdinal: 1
                    }
                  });
                }
              });
            }
            item.addEventListener('click', function () {
              loadAniLibertyEpisodes(rel.id, title);
            });
            frag.appendChild(item);
          });
          els.animeResults.innerHTML = '';
          els.animeResults.appendChild(frag);
        })
        .catch(function () {
          setAnimeStatus('Ошибка запроса к AniLiberty API.');
        });
    }

    function loadAniLibertyEpisodes(releaseId, releaseTitle) {
      setAnimeStatus('Загружаем серии «' + releaseTitle + '»...');
      els.animeResults.innerHTML = '';

      fetchAniLibertyEpisodesCached(releaseId)
        .then(function (eps) {
          if (!eps.length) {
            setAnimeStatus('У этого релиза пока нет доступных серий.');
            return;
          }
          setAnimeStatus(releaseTitle + ' · выберите серию (' + eps.length + ')');
          const frag = document.createDocumentFragment();
          eps.forEach(function (ep) {
            const sources = buildAniEpisodeSources(ep);
            if (!sources.length) return;

            const epNum = ep.ordinal != null ? ep.ordinal : '?';
            const epLabel = releaseTitle + ' — Серия ' + epNum;
            const item = document.createElement('div');
            item.className = 'dw-pl-item';
            item.innerHTML =
              '<div class="dw-pl-item__index">' + DW.utils.escapeHtml(String(epNum)) + '</div>' +
              '<div class="dw-pl-item__info">' +
              '<div class="dw-pl-item__title">Серия ' + DW.utils.escapeHtml(String(epNum)) + (ep.name ? ' · ' + DW.utils.escapeHtml(ep.name) : '') + '</div>' +
              '<div class="dw-pl-item__url">' + sources.map(function (s) { return s.label; }).join(' / ') + '</div>' +
              '</div>' +
              '<button type="button" class="dw-btn dw-btn--primary dw-btn--sm dw-iri-bg">▶</button>';
            item.addEventListener('click', function () {
              DW.sync.loadDirectSources(sources[0].url, epLabel, sources, {
                animeMeta: {
                  releaseId: releaseId,
                  releaseTitle: releaseTitle,
                  epOrdinal: epNum
                }
              });
              closeModal('anime');
            });
            frag.appendChild(item);
          });
          els.animeResults.innerHTML = '';
          els.animeResults.appendChild(frag);
        })
        .catch(function () {
          setAnimeStatus('Не удалось загрузить список серий.');
        });
    }

    DW.main.openAnimeSearch = function (query) {
      openModal('anime');
      if (query && els.animeSearchInput) {
        els.animeSearchInput.value = query;
        searchAniLiberty(query);
      }
    };

    if (els.btnAnimeCatalog) els.btnAnimeCatalog.addEventListener('click', function () { openModal('anime'); });
    if (els.btnCloseAnime) els.btnCloseAnime.addEventListener('click', function () { closeModal('anime'); });
    if (els.animeSearchForm && els.animeSearchInput) {
      els.animeSearchForm.addEventListener('submit', function (e) {
        e.preventDefault();
        searchAniLiberty(els.animeSearchInput.value);
      });
    }
    if (els.animeQuickTags) {
      els.animeQuickTags.addEventListener('click', function (e) {
        const chip = e.target.closest('[data-anime-query]');
        if (!chip) return;
        const q = chip.dataset.animeQuery;
        if (els.animeSearchInput) els.animeSearchInput.value = q;
        searchAniLiberty(q);
      });
    }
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

  function bootstrap() {
    cacheDom();
    DW.player.init();
    DW.sync.init();
    DW.chat.init();
    bindEvents();

    let urlRoomCode = null;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('room')) {
        urlRoomCode = DW.utils.normalizeRoomCode(params.get('room'));
      }
    } catch (_) {}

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

  DW.main = Object.assign(DW.main || {}, {
    openModal: openModal,
    closeModal: closeModal,
    enterRoom: enterRoom,
    setActiveTab: setActiveTab,
    playAniLibertyRelease: playAniLibertyRelease,
    triggerAutoNextOverlay: triggerAutoNextOverlay,
    cancelAutoNextOverlay: cancelAutoNextOverlay
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();