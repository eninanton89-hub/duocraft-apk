/* ==========================================================================
   DuoWatch — Zero-Lag Realtime Sync Engine (Firestore)
   Features: Anti-Ping-Pong (800ms), Smart Drift Sync (1.06x/0.94x -> <0.12s),
             Auto-Pause on Partner Buffering, Presence & 3-2-1 Countdown
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  // Константы движка синхронизации
  const ECHO_LOCK_MS = 820;          // Защита от эха (Anti-Ping-Pong)
  const DRIFT_MIN_SEC = 0.35;        // Нижний порог плавной доводки playbackRate
  const DRIFT_HARD_SEEK_SEC = 2.0;   // Порог мгновенного точного seek
  const DRIFT_SETTLE_SEC = 0.12;     // Порог возврата playbackRate обратно в 1.0
  const DRIFT_FAST_RATE = 1.06;      // Ускорение, если отстаём
  const DRIFT_SLOW_RATE = 0.94;      // Замедление, если спешим
  const DRIFT_TICK_MS = 1000;        // Интервал проверки Smart Drift
  const PRESENCE_INTERVAL_MS = 12000;// Пинг онлайна каждые 12 сек
  const PARTNER_STALE_MS = 32000;    // Считаем партнёра оффлайн после 32 сек тишины

  let roomUnsubscribe = null;
  let driftTimer = null;
  let presenceTimer = null;
  let countdownInterval = null;
  let driftPillHideTimer = null;

  let ignoreLocalUntil = 0;
  let lastRemoteState = null;
  let lastHandledCountdownId = null;
  let pausedByPartnerBuffer = false;
  let serverOffsetMs = 0;
  let hasServerOffset = false;

  let els = {};

  function cacheDom() {
    els = {
      syncDot: document.getElementById('dw-sync-dot'),
      partnerStatus: document.getElementById('dw-partner-status'),
      partnerText: document.getElementById('dw-partner-text'),
      driftPill: document.getElementById('dw-drift-pill'),
      driftText: document.getElementById('dw-drift-text'),
      bufferingOverlay: document.getElementById('dw-buffering-overlay'),
      bufferingText: document.getElementById('dw-buffering-text'),
      countdownOverlay: document.getElementById('dw-countdown-overlay'),
      countdownNum: document.getElementById('dw-countdown-num'),
      typingIndicator: document.getElementById('dw-typing-indicator'),
      typingText: document.getElementById('dw-typing-text'),
      urlInput: document.getElementById('dw-url-input')
    };
  }

  function getServerNow() {
    return Date.now() + serverOffsetMs;
  }

  function setSyncDot(state) {
    if (els.syncDot) {
      els.syncDot.setAttribute('data-state', state || 'idle');
    }
  }

  function armEchoLock(ms) {
    const duration = typeof ms === 'number' ? ms : ECHO_LOCK_MS;
    ignoreLocalUntil = Math.max(ignoreLocalUntil, Date.now() + duration);
  }

  function isEchoLocked() {
    return Date.now() < ignoreLocalUntil;
  }

  function showDriftPill(text, mode, autoHideMs) {
    if (!els.driftPill || !els.driftText) return;
    els.driftText.textContent = text;
    els.driftPill.setAttribute('data-mode', mode || 'ok');
    els.driftPill.classList.add('is-visible');

    if (driftPillHideTimer) {
      clearTimeout(driftPillHideTimer);
      driftPillHideTimer = null;
    }
    if (autoHideMs) {
      driftPillHideTimer = setTimeout(function () {
        els.driftPill.classList.remove('is-visible');
      }, autoHideMs);
    }
  }

  function hideDriftPill() {
    if (els.driftPill) {
      els.driftPill.classList.remove('is-visible');
    }
  }

  function toMillis(ts, fallbackMs) {
    if (ts && typeof ts.toMillis === 'function') {
      return ts.toMillis();
    }
    if (typeof ts === 'number' && isFinite(ts)) {
      return ts;
    }
    return typeof fallbackMs === 'number' ? fallbackMs : getServerNow();
  }

  // ------------------------------------------------------------------------
  // 1. Расчёт эталонного времени комнаты с учётом прошедших секунд
  // ------------------------------------------------------------------------
  function computeExpectedTime(state) {
    if (!state) return 0;
    const base = Math.max(0, Number(state.currentTime) || 0);
    if (!state.isPlaying || state.bufferingBy) {
      return base;
    }
    const updatedMs = toMillis(state.updatedAt, state.updatedAtMs);
    const elapsedSec = Math.max(0, (getServerNow() - updatedMs) / 1000);
    const rate = Number(state.playbackRate) || 1.0;
    // Защита от аномального скачка часов при рассинхроне локальных часов > 12 ч
    const clampedElapsed = Math.min(elapsedSec, 43200);
    return base + clampedElapsed * rate;
  }

  // ------------------------------------------------------------------------
  // 2. Запись состояния воспроизведения в Firestore
  // ------------------------------------------------------------------------
  function pushRoomPatch(patch) {
    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined) return Promise.resolve();

    const profile = DW.getProfile();
    setSyncDot('syncing');

    const payload = Object.assign({}, patch, {
      updatedAt: DW.serverTimestamp(),
      updatedAtMs: getServerNow(),
      updatedBy: profile.id,
      updatedByClient: DW.state.clientId
    });

    return roomRef
      .set(payload, { merge: true })
      .then(function () {
        setSyncDot('synced');
      })
      .catch(function (err) {
        setSyncDot('error');
        if (typeof DW.reportError === 'function') {
          DW.reportError('Ошибка синхронизации: ' + (err.message || err));
        }
      });
  }

  // ------------------------------------------------------------------------
  // 3. Автопауза при буферизации партнёра
  // ------------------------------------------------------------------------
  function handlePartnerBufferingUI(bufferingBy) {
    const myId = DW.state.profileId;
    DW.state.remoteBufferingBy = bufferingBy || null;

    if (bufferingBy && bufferingBy !== myId) {
      const partnerProfile = DW.PROFILES[bufferingBy] || DW.PROFILES[DW.getProfile().partnerId];
      const name = partnerProfile ? partnerProfile.name : 'Партнёр';

      if (els.bufferingText) {
        els.bufferingText.textContent = name + ' подгружает видео...';
      }
      if (els.bufferingOverlay) {
        els.bufferingOverlay.classList.remove('hidden');
      }

      if (DW.player.isControllable() && DW.player.isPlaying()) {
        pausedByPartnerBuffer = true;
        armEchoLock(900);
        DW.player.pause(true);
      }
      return true;
    }

    // Буферизация у партнёра завершилась
    if (els.bufferingOverlay) {
      els.bufferingOverlay.classList.add('hidden');
    }

    if (pausedByPartnerBuffer) {
      pausedByPartnerBuffer = false;
      if (lastRemoteState && lastRemoteState.isPlaying && DW.player.isControllable()) {
        const resumeAt = Math.max(0, Number(lastRemoteState.currentTime) || 0);
        armEchoLock(900);
        if (Math.abs(DW.player.getCurrentTime() - resumeAt) > 0.45) {
          DW.player.seek(resumeAt, true);
        }
        DW.player.play(true);
      }
    }

    return false;
  }

  // ------------------------------------------------------------------------
  // 4. Smart Drift Sync (Плавная доводка playbackRate 1.06x / 0.94x)
  // ------------------------------------------------------------------------
  function runSmartDriftCheck() {
    if (!DW.state.joined || !lastRemoteState) return;
    if (!DW.player.isControllable()) return;
    if (DW.state.isLocalBuffering || DW.state.remoteBufferingBy) return;
    if (!lastRemoteState.isPlaying || !DW.player.isPlaying()) {
      if (DW.player.getPlaybackRate() !== 1.0) {
        DW.player.setPlaybackRate(1.0);
        hideDriftPill();
      }
      return;
    }

    const expected = computeExpectedTime(lastRemoteState);
    const local = DW.player.getCurrentTime();
    const diff = expected - local; // > 0: мы отстаём, < 0: мы опережаем
    const absDiff = Math.abs(diff);

    // Кейс 1: Разница > 2.0 сек — делаем точный seek и сбрасываем скорость
    if (absDiff > DRIFT_HARD_SEEK_SEC) {
      DW.player.setPlaybackRate(1.0);
      armEchoLock(850);
      DW.player.seek(expected, true);
      showDriftPill('Выравнивание (' + (diff > 0 ? '+' : '') + diff.toFixed(1) + 'с)', 'drift', 1800);
      return;
    }

    // Кейс 2: Разница 0.35 – 2.0 сек — плавная доводка без рывков перемотки
    if (absDiff >= DRIFT_MIN_SEC) {
      if (DW.player.supportsRate()) {
        const targetRate = diff > 0 ? DRIFT_FAST_RATE : DRIFT_SLOW_RATE;
        DW.player.setPlaybackRate(targetRate);
        showDriftPill('Smart Drift ×' + targetRate.toFixed(2), 'drift');
      } else if (absDiff > 1.35) {
        // Для VK iframe, где playbackRate недоступен извне — мягкий seek при рассинхроне > 1.35с
        armEchoLock(850);
        DW.player.seek(expected, true);
        showDriftPill('Синхронизация VK', 'drift', 1500);
      }
      return;
    }

    // Кейс 3: Разница < 0.12 сек — возвращаем ровно 1.0x
    if (absDiff < DRIFT_SETTLE_SEC && Math.abs(DW.player.getPlaybackRate() - 1.0) > 0.005) {
      DW.player.setPlaybackRate(1.0);
      showDriftPill('Синхронно', 'ok', 1500);
    }
  }

  function startDriftLoop() {
    if (driftTimer) clearInterval(driftTimer);
    driftTimer = setInterval(runSmartDriftCheck, DRIFT_TICK_MS);
  }

  function stopDriftLoop() {
    if (driftTimer) {
      clearInterval(driftTimer);
      driftTimer = null;
    }
  }

  // ------------------------------------------------------------------------
  // 5. Обратный отсчёт «Старт на 3-2-1» для обоих участников
  // ------------------------------------------------------------------------
  function startLocalCountdown(targetServerMs, countdownId) {
    if (!targetServerMs || countdownId === lastHandledCountdownId) return;
    const remainingInitial = targetServerMs - getServerNow();
    if (remainingInitial <= -1500) return;

    lastHandledCountdownId = countdownId;

    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }

    if (els.countdownOverlay) {
      els.countdownOverlay.classList.remove('hidden');
    }

    let lastDisplayed = '';

    function tick() {
      const remMs = targetServerMs - getServerNow();
      if (remMs <= 0) {
        clearInterval(countdownInterval);
        countdownInterval = null;

        if (els.countdownNum) {
          els.countdownNum.textContent = 'GO!';
        }

        // Запускаем воспроизведение / общий таймер секунда в секунду
        armEchoLock(950);
        if (DW.player.isTimerMode()) {
          DW.player.setTimerState(true, DW.player.getCurrentTime());
        } else if (DW.player.isControllable()) {
          DW.player.play(true);
        }

        setTimeout(function () {
          if (els.countdownOverlay) {
            els.countdownOverlay.classList.add('hidden');
          }
        }, 650);
        return;
      }

      const secLeft = String(Math.min(3, Math.ceil(remMs / 1000)));
      if (secLeft !== lastDisplayed && els.countdownNum) {
        lastDisplayed = secLeft;
        els.countdownNum.textContent = secLeft;
        // Перезапуск пружинной анимации цифры
        els.countdownNum.style.animation = 'none';
        void els.countdownNum.offsetWidth;
        els.countdownNum.style.animation = '';
      }
    }

    tick();
    countdownInterval = setInterval(tick, 60);
  }

  // ------------------------------------------------------------------------
  // 6. Присутствие партнёра (Online/Offline) и индикатор «печатает...»
  // ------------------------------------------------------------------------
  function updatePartnerPresenceUI(presence) {
    const profile = DW.getProfile();
    const partnerData = presence && presence[profile.partnerId];
    const now = Date.now();

    let isOnline = false;
    if (partnerData && partnerData.online) {
      const seenMs = toMillis(partnerData.lastSeen, partnerData.lastSeenMs || 0);
      if (now - seenMs < PARTNER_STALE_MS) {
        isOnline = true;
      }
    }

    DW.state.partnerOnline = isOnline;

    if (els.partnerStatus && els.partnerText) {
      els.partnerStatus.setAttribute('data-online', isOnline ? 'true' : 'false');
      els.partnerText.textContent = isOnline
        ? profile.partnerName + ' ' + profile.partnerEmoji + ' в сети'
        : 'Ждём ' + (profile.partnerId === 'kristina' ? 'Кристину' : 'Антона');
    }

    // Индикатор «печатает...»
    if (els.typingIndicator && els.typingText) {
      const typingAt = partnerData && Number(partnerData.typingAt) || 0;
      const isTyping = Boolean(partnerData && partnerData.typing && (now - typingAt < 6500));
      els.typingIndicator.classList.toggle('hidden', !isTyping);
      if (isTyping) {
        els.typingText.textContent = profile.partnerName + ' печатает...';
      }
    }
  }

  function pingPresence(isOnline) {
    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined || !DW.state.profileId) return;

    const myId = DW.state.profileId;
    const patch = {};
    patch['presence.' + myId + '.online'] = Boolean(isOnline);
    patch['presence.' + myId + '.lastSeen'] = DW.serverTimestamp();
    patch['presence.' + myId + '.lastSeenMs'] = Date.now();

    roomRef.update(patch).catch(function () {
      // Если документа комнаты ещё нет — создаём через set(merge)
      const nested = { presence: {} };
      nested.presence[myId] = {
        online: Boolean(isOnline),
        lastSeen: DW.serverTimestamp(),
        lastSeenMs: Date.now()
      };
      roomRef.set(nested, { merge: true }).catch(function () {});
    });
  }

  function startPresenceLoop() {
    if (presenceTimer) clearInterval(presenceTimer);
    pingPresence(true);
    presenceTimer = setInterval(function () {
      pingPresence(true);
      if (lastRemoteState && lastRemoteState.presence) {
        updatePartnerPresenceUI(lastRemoteState.presence);
      }
    }, PRESENCE_INTERVAL_MS);
  }

  function stopPresenceLoop() {
    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = null;
    }
  }

  // ------------------------------------------------------------------------
  // 7. Применение входящего снимка комнаты из Firestore
  // ------------------------------------------------------------------------
  function applyRemoteSnapshot(doc, isInitialLoad) {
    if (!doc.exists) {
      setSyncDot('synced');
      return;
    }

    const data = doc.data() || {};
    const isPendingLocal = doc.metadata && doc.metadata.hasPendingWrites;

    // Калибровка разницы часов с сервером Firebase при наличии реального Timestamp
    if (!isPendingLocal && data.updatedAt && typeof data.updatedAt.toMillis === 'function') {
      const srvMs = data.updatedAt.toMillis();
      const rawOffset = srvMs - Date.now();
      // Сглаживаем только реалистичные смещения, не сломанные локальные часы
      if (!hasServerOffset || Math.abs(rawOffset - serverOffsetMs) < 5000) {
        serverOffsetMs = hasServerOffset ? serverOffsetMs * 0.7 + rawOffset * 0.3 : rawOffset;
        hasServerOffset = true;
      }
    }

    lastRemoteState = data;
    setSyncDot('synced');

    // 1. Обновляем онлайн и «печатает...»
    updatePartnerPresenceUI(data.presence);

    // 2. Обратный отсчёт 3-2-1 (выполняется у обоих, включая инициатора)
    if (data.countdownTarget && data.countdownId) {
      startLocalCountdown(Number(data.countdownTarget), String(data.countdownId));
    }

    // 3. Автопауза при буферизации партнёра
    const partnerIsBuffering = handlePartnerBufferingUI(data.bufferingBy);

    // Пропускаем собственные локальные апдейты воспроизведения (Anti-Echo),
    // кроме первичного входа в уже существующую комнату
    if (!isInitialLoad && data.updatedByClient === DW.state.clientId) {
      return;
    }

    // 4. Смена видео, если URL в комнате отличается от текущего
    const incomingUrl = String(data.videoUrl || '').trim();
    const incomingTitle = String(data.videoTitle || '').trim();

    if (incomingUrl && incomingUrl !== DW.state.videoUrl) {
      armEchoLock(1100);
      DW.player.load(incomingUrl, incomingTitle);
      if (els.urlInput) els.urlInput.value = incomingUrl;
      if (DW.chat && typeof DW.chat.highlightCurrentInPlaylist === 'function') {
        DW.chat.highlightCurrentInPlaylist(incomingUrl);
      }
      if (!isInitialLoad && data.updatedBy && data.updatedBy !== DW.state.profileId) {
        const who = DW.PROFILES[data.updatedBy] ? DW.PROFILES[data.updatedBy].name : 'Партнёр';
        DW.utils.toast(who + ' включил(а): ' + (incomingTitle || 'новое видео'));
      }
    }

    if (!incomingUrl) return;

    // 5. Применение состояния воспроизведения / таймера
    const expectedTime = computeExpectedTime(data);

    if (DW.player.isTimerMode()) {
      DW.player.setTimerState(Boolean(data.isPlaying) && !partnerIsBuffering, expectedTime);
      return;
    }

    if (!DW.player.isControllable()) return;

    const localTime = DW.player.getCurrentTime();
    const diff = Math.abs(expectedTime - localTime);

    armEchoLock(ECHO_LOCK_MS);

    // Если разница заметна (или пришёл явный seek / вход в комнату) — синхронизируем позицию
    if (isInitialLoad || diff > 1.2 || (!data.isPlaying && diff > 0.35)) {
      DW.player.setPlaybackRate(1.0);
      DW.player.seek(expectedTime, true);
    }

    if (partnerIsBuffering) {
      DW.player.pause(true);
      return;
    }

    if (data.isPlaying) {
      if (!DW.player.isPlaying()) {
        DW.player.play(true);
      }
    } else {
      if (DW.player.isPlaying()) {
        DW.player.pause(true);
      }
      DW.player.setPlaybackRate(1.0);
      hideDriftPill();
    }
  }

  // ------------------------------------------------------------------------
  // 8. Привязка локальных событий плеера к отправке в Firestore
  // ------------------------------------------------------------------------
  function bindPlayerCallbacks() {
    DW.player.setHandlers({
      onPlay: function (timeSec) {
        if (isEchoLocked() || !DW.state.joined) return;
        DW.player.setPlaybackRate(1.0);
        pushRoomPatch({
          isPlaying: true,
          currentTime: Number(timeSec) || 0,
          playbackRate: 1.0,
          bufferingBy: null
        });
      },

      onPause: function (timeSec) {
        if (isEchoLocked() || !DW.state.joined) return;
        if (DW.state.remoteBufferingBy && DW.state.remoteBufferingBy !== DW.state.profileId) {
          return;
        }
        DW.player.setPlaybackRate(1.0);
        hideDriftPill();
        pushRoomPatch({
          isPlaying: false,
          currentTime: Number(timeSec) || 0,
          playbackRate: 1.0
        });
      },

      onSeek: function (timeSec, isPlayingNow) {
        if (isEchoLocked() || !DW.state.joined) return;
        DW.player.setPlaybackRate(1.0);
        pushRoomPatch({
          isPlaying: Boolean(isPlayingNow),
          currentTime: Number(timeSec) || 0,
          playbackRate: 1.0
        });
      },

      onBufferingChange: function (isBuffering) {
        if (!DW.state.joined || !DW.state.videoUrl) return;
        const roomRef = DW.getRoomRef();
        if (!roomRef) return;

        const myId = DW.state.profileId;
        if (isBuffering) {
          pushRoomPatch({
            bufferingBy: myId,
            currentTime: DW.player.getCurrentTime()
          });
        } else {
          // Снимаем флаг буферизации, только если он был выставлен нами
          if (!lastRemoteState || lastRemoteState.bufferingBy === myId) {
            pushRoomPatch({
              bufferingBy: null,
              currentTime: DW.player.getCurrentTime()
            });
          }
        }
      },

      onEnded: function () {
        if (isEchoLocked() || !DW.state.joined) return;
        pushRoomPatch({
          isPlaying: false,
          currentTime: DW.player.getDuration() || DW.player.getCurrentTime(),
          bufferingBy: null
        });
      },

      onTimerToggle: function (willPlay, timeSec) {
        if (!DW.state.joined) return;
        DW.player.setTimerState(willPlay, timeSec);
        pushRoomPatch({
          isPlaying: Boolean(willPlay),
          currentTime: Number(timeSec) || 0,
          playbackRate: 1.0
        });
      },

      onTimerReset: function () {
        if (!DW.state.joined) return;
        DW.player.setTimerState(false, 0);
        pushRoomPatch({
          isPlaying: false,
          currentTime: 0,
          playbackRate: 1.0
        });
      }
    });
  }

  // ------------------------------------------------------------------------
  // 9. Публичный API модуля DW.sync
  // ------------------------------------------------------------------------
  DW.sync = {
    init: function () {
      cacheDom();
      bindPlayerCallbacks();

      window.addEventListener('beforeunload', function () {
        if (DW.state.joined) {
          pingPresence(false);
        }
      });

      document.addEventListener('visibilitychange', function () {
        if (!DW.state.joined) return;
        if (document.visibilityState === 'visible') {
          pingPresence(true);
          runSmartDriftCheck();
        }
      });
    },

    joinRoom: function (roomCode) {
      DW.sync.leaveRoom();

      const code = DW.utils.normalizeRoomCode(roomCode);
      DW.state.roomCode = code;
      DW.state.joined = true;
      lastRemoteState = null;
      lastHandledCountdownId = null;
      pausedByPartnerBuffer = false;

      const roomRef = DW.getRoomRef(code);
      if (!roomRef) {
        setSyncDot('error');
        return;
      }

      setSyncDot('syncing');

      let initialSnapshot = true;

      roomUnsubscribe = roomRef.onSnapshot(
        function (doc) {
          applyRemoteSnapshot(doc, initialSnapshot);
          initialSnapshot = false;
        },
        function (err) {
          setSyncDot('error');
          if (typeof DW.reportError === 'function') {
            DW.reportError('Потеряна связь с комнатой: ' + (err.message || err));
          }
        }
      );

      startPresenceLoop();
      startDriftLoop();
    },

    leaveRoom: function () {
      if (DW.state.joined) {
        pingPresence(false);
      }
      if (roomUnsubscribe) {
        roomUnsubscribe();
        roomUnsubscribe = null;
      }
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
      stopDriftLoop();
      stopPresenceLoop();
      hideDriftPill();
      if (els.bufferingOverlay) els.bufferingOverlay.classList.add('hidden');
      if (els.countdownOverlay) els.countdownOverlay.classList.add('hidden');
      DW.state.joined = false;
      setSyncDot('idle');
    },

    loadVideo: function (rawUrl, customTitle) {
      const desc = DW.player.load(rawUrl, customTitle);
      if (!desc) return false;

      if (els.urlInput) els.urlInput.value = desc.rawUrl;
      if (DW.chat && typeof DW.chat.highlightCurrentInPlaylist === 'function') {
        DW.chat.highlightCurrentInPlaylist(desc.rawUrl);
      }

      armEchoLock(1100);
      pushRoomPatch({
        videoUrl: desc.rawUrl,
        videoTitle: desc.title,
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1.0,
        bufferingBy: null
      });

      DW.utils.toast('Видео загружено для обоих', 'success');
      return true;
    },

    seekTo: function (seconds) {
      const target = Math.max(0, Number(seconds) || 0);
      if (!DW.state.videoUrl) {
        DW.utils.toast('Сначала загрузите видео');
        return;
      }

      armEchoLock(900);
      DW.player.setPlaybackRate(1.0);
      DW.player.seek(target, true);

      pushRoomPatch({
        currentTime: target,
        isPlaying: DW.player.isPlaying(),
        playbackRate: 1.0
      });

      DW.utils.toast('Перемотка на ' + DW.utils.formatTime(target), 'success');
    },

    triggerCountdown: function () {
      if (!DW.state.joined) return;
      const targetMs = getServerNow() + 3300;
      const cid = 'cd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

      pushRoomPatch({
        countdownTarget: targetMs,
        countdownId: cid,
        countdownBy: DW.state.profileId
      });
    },

    forceSync: function () {
      if (!lastRemoteState || !DW.state.videoUrl) {
        DW.utils.toast('Комната уже синхронизирована');
        return;
      }

      const expected = computeExpectedTime(lastRemoteState);
      armEchoLock(950);

      if (DW.player.isTimerMode()) {
        DW.player.setTimerState(Boolean(lastRemoteState.isPlaying), expected);
      } else if (DW.player.isControllable()) {
        DW.player.setPlaybackRate(1.0);
        DW.player.seek(expected, true);
        if (lastRemoteState.isPlaying && !DW.state.remoteBufferingBy) {
          DW.player.play(true);
        } else {
          DW.player.pause(true);
        }
      }

      showDriftPill('Синхронизировано', 'ok', 1800);
      DW.utils.toast('Позиция синхронизирована: ' + DW.utils.formatTime(expected), 'success');
    },

    setTyping: function (isTyping) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !DW.state.joined || !DW.state.profileId) return;

      const myId = DW.state.profileId;
      const patch = {};
      patch['presence.' + myId + '.typing'] = Boolean(isTyping);
      patch['presence.' + myId + '.typingAt'] = Date.now();

      roomRef.update(patch).catch(function () {});
    },

    getServerNow: getServerNow
  };
})();