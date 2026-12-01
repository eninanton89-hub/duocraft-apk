/* ==========================================================================
   DuoWatch — Zero-Lag Realtime Sync Engine (Firestore)
   Features: Worker Auto-Resolve Sync, Source Switcher Sync, Local File Sync,
             Anti-Ping-Pong (800ms), Smart Drift, Auto-Pause Buffering & 3-2-1
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  const ECHO_LOCK_MS = 1250;
  const GRACE_PERIOD_MS = 3500;
  const HARD_SEEK_COOLDOWN_MS = 5000;
  const DRIFT_MIN_SEC = 0.55;
  const DRIFT_MED_SEC = 1.4;
  const DRIFT_HARD_SEEK_SEC = 3.2;
  const DRIFT_SETTLE_SEC = 0.2;
  const DRIFT_GENTLE_FAST = 1.04;
  const DRIFT_GENTLE_SLOW = 0.96;
  const DRIFT_FAST_RATE = 1.07;
  const DRIFT_SLOW_RATE = 0.93;
  const DRIFT_TICK_MS = 1200;
  const PRESENCE_INTERVAL_MS = 12000;
  const PARTNER_STALE_MS = 32000;

  let roomUnsubscribe = null;
  let driftTimer = null;
  let presenceTimer = null;
  let countdownInterval = null;
  let driftPillHideTimer = null;

  let ignoreLocalUntil = 0;
  let graceUntil = 0;
  let lastHardSeekAt = 0;
  let lastRemoteState = null;
  let lastAppliedPlaybackSig = '';
  let lastHandledCountdownId = null;
  let lastHandledAutoNextCancelAt = 0;
  let lastHandledResolveReqId = null;
  let pendingPeerResolveId = null;
  let pendingPeerResolveTimer = null;
  let pausedByPartnerBuffer = false;
  let serverOffsetMs = 0;
  let hasServerOffset = false;
  let lastCalibratedPresMs = 0;
  let lastCalibratedPatchMs = 0;
  let isResolvingVideo = false;
  let resolveSeq = 0;
  let lastResolvingUrl = '';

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
      urlInput: document.getElementById('dw-url-input'),
      loadBtn: document.getElementById('dw-btn-load-url')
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

  function setLoadButtonBusy(busy) {
    isResolvingVideo = Boolean(busy);
    if (!els.loadBtn) return;
    els.loadBtn.textContent = isResolvingVideo ? 'Поиск...' : 'Смотреть';
  }

  function armEchoLock(ms) {
    const duration = typeof ms === 'number' ? ms : ECHO_LOCK_MS;
    ignoreLocalUntil = Math.max(ignoreLocalUntil, Date.now() + duration);
  }

  function isEchoLocked() {
    return Date.now() < ignoreLocalUntil;
  }

  function armGracePeriod(ms) {
    const duration = typeof ms === 'number' ? ms : GRACE_PERIOD_MS;
    graceUntil = Math.max(graceUntil, Date.now() + duration);
  }

  function isInGracePeriod() {
    return Date.now() < graceUntil;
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
    if (ts && typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts === 'number' && isFinite(ts)) return ts;
    return typeof fallbackMs === 'number' ? fallbackMs : getServerNow();
  }

  function computeExpectedTime(state) {
    if (!state) return 0;
    const base = Math.max(0, Number(state.currentTime) || 0);
    if (!state.isPlaying || state.bufferingBy) return base;
    const updatedMs = toMillis(state.updatedAt, state.updatedAtMs);
    const elapsedSec = Math.max(0, (getServerNow() - updatedMs) / 1000);
    const rate = Number(state.playbackRate) || 1.0;
    return base + Math.min(elapsedSec, 43200) * rate;
  }

  function pushRoomPatch(patch) {
    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined) return Promise.resolve();

    const profile = DW.getProfile();
    setSyncDot('syncing');

    const nowLocal = Date.now();
    const payload = Object.assign({}, patch, {
      syncEventId: 'ev_' + nowLocal + '_' + Math.random().toString(36).slice(2, 6),
      clientSentAtMs: nowLocal,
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

    if (els.bufferingOverlay) {
      els.bufferingOverlay.classList.add('hidden');
    }

    if (pausedByPartnerBuffer) {
      pausedByPartnerBuffer = false;
      if (lastRemoteState && lastRemoteState.isPlaying && DW.player.isControllable()) {
        const resumeAt = Math.max(0, Number(lastRemoteState.currentTime) || 0);
        armEchoLock(1400);
        armGracePeriod(3200);
        if (Math.abs(DW.player.getCurrentTime() - resumeAt) > 0.65) {
          DW.player.seek(resumeAt, true);
        }
        DW.player.play(true);
      }
    }

    return false;
  }

  function runSmartDriftCheck() {
    if (!DW.state.joined || !lastRemoteState) return;
    if (!DW.player.isControllable() || !DW.player.isReadyForDrift()) return;
    if (DW.state.isLocalBuffering || DW.state.remoteBufferingBy) return;
    if (isInGracePeriod() || isEchoLocked()) return;

    if (!lastRemoteState.isPlaying || !DW.player.isPlaying()) {
      if (DW.player.getPlaybackRate() !== 1.0) {
        DW.player.setPlaybackRate(1.0);
        hideDriftPill();
      }
      return;
    }

    const expected = computeExpectedTime(lastRemoteState);
    const local = DW.player.getCurrentTime();
    const diff = expected - local;
    const absDiff = Math.abs(diff);
    const now = Date.now();

    if (absDiff > DRIFT_HARD_SEEK_SEC && now - lastHardSeekAt > HARD_SEEK_COOLDOWN_MS) {
      lastHardSeekAt = now;
      DW.player.setPlaybackRate(1.0);
      armEchoLock(1500);
      armGracePeriod(3000);
      DW.player.seek(expected, true);
      showDriftPill('Выравнивание (' + (diff > 0 ? '+' : '') + diff.toFixed(1) + 'с)', 'drift', 1800);
      return;
    }

    if (absDiff >= DRIFT_MIN_SEC) {
      if (DW.player.supportsRate()) {
        const isLarge = absDiff >= DRIFT_MED_SEC;
        const targetRate = diff > 0
          ? (isLarge ? DRIFT_FAST_RATE : DRIFT_GENTLE_FAST)
          : (isLarge ? DRIFT_SLOW_RATE : DRIFT_GENTLE_SLOW);
        DW.player.setPlaybackRate(targetRate);
        showDriftPill('Smart Drift ×' + targetRate.toFixed(2), 'drift');
      } else if (absDiff > 2.4 && now - lastHardSeekAt > HARD_SEEK_COOLDOWN_MS) {
        lastHardSeekAt = now;
        armEchoLock(1500);
        armGracePeriod(3000);
        DW.player.seek(expected, true);
        showDriftPill('Синхронизация', 'drift', 1500);
      }
      return;
    }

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

  function startLocalCountdown(targetServerMs, countdownId) {
    if (!targetServerMs || countdownId === lastHandledCountdownId) return;
    if (targetServerMs - getServerNow() <= -1500) return;

    lastHandledCountdownId = countdownId;

    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }

    if (els.countdownOverlay) els.countdownOverlay.classList.remove('hidden');

    let lastDisplayed = '';

    function tick() {
      const remMs = targetServerMs - getServerNow();
      if (remMs <= 0) {
        clearInterval(countdownInterval);
        countdownInterval = null;
        if (els.countdownNum) els.countdownNum.textContent = 'GO!';

        armEchoLock(950);
        if (DW.player.isTimerMode()) {
          DW.player.setTimerState(true, DW.player.getCurrentTime());
        } else if (DW.player.isControllable()) {
          DW.player.play(true);
        }

        setTimeout(function () {
          if (els.countdownOverlay) els.countdownOverlay.classList.add('hidden');
        }, 650);
        return;
      }

      const secLeft = String(Math.min(3, Math.ceil(remMs / 1000)));
      if (secLeft !== lastDisplayed && els.countdownNum) {
        lastDisplayed = secLeft;
        els.countdownNum.textContent = secLeft;
        els.countdownNum.style.animation = 'none';
        void els.countdownNum.offsetWidth;
        els.countdownNum.style.animation = '';
      }
    }

    tick();
    countdownInterval = setInterval(tick, 60);
  }

  function updatePartnerPresenceUI(presence) {
    const profile = DW.getProfile();
    const partnerData = presence && presence[profile.partnerId];
    const now = Date.now();

    let isOnline = false;
    if (partnerData && partnerData.online) {
      const seenMs = toMillis(partnerData.lastSeen, partnerData.lastSeenMs || 0);
      if (now - seenMs < PARTNER_STALE_MS) isOnline = true;
    }

    DW.state.partnerOnline = isOnline;

    if (els.partnerStatus && els.partnerText) {
      els.partnerStatus.setAttribute('data-online', isOnline ? 'true' : 'false');
      els.partnerText.textContent = isOnline
        ? profile.partnerName + ' ' + profile.partnerEmoji + ' в сети'
        : 'Ждём ' + (profile.partnerId === 'kristina' ? 'Кристину' : 'Антона');
    }

    if (els.typingIndicator && els.typingText) {
      const typingAt = (partnerData && Number(partnerData.typingAt)) || 0;
      const isTyping = Boolean(partnerData && partnerData.typing && now - typingAt < 6500);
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
    const nowLocal = Date.now();
    const patch = {};
    patch['presence.' + myId + '.online'] = Boolean(isOnline);
    patch['presence.' + myId + '.lastSeen'] = DW.serverTimestamp();
    patch['presence.' + myId + '.lastSeenMs'] = nowLocal;
    patch['presence.' + myId + '.clientId'] = DW.state.clientId;

    roomRef.update(patch).catch(function () {
      const nested = { presence: {} };
      nested.presence[myId] = {
        online: Boolean(isOnline),
        lastSeen: DW.serverTimestamp(),
        lastSeenMs: nowLocal,
        clientId: DW.state.clientId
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

  function calibrateServerOffset(serverTs, sentLocalMs) {
    if (!serverTs || typeof serverTs.toMillis !== 'function') return false;
    const sent = Number(sentLocalMs);
    if (!sent || !isFinite(sent)) return false;

    const now = Date.now();
    const rtt = now - sent;
    if (rtt < 0 || rtt > 4000) return false;

    const estimatedLocalAtWrite = sent + rtt / 2;
    const measured = serverTs.toMillis() - estimatedLocalAtWrite;
    serverOffsetMs = hasServerOffset ? serverOffsetMs * 0.65 + measured * 0.35 : measured;
    hasServerOffset = true;
    return true;
  }

  function buildPlaybackSignature(data) {
    const updatedMs =
      data.updatedAt && typeof data.updatedAt.toMillis === 'function'
        ? data.updatedAt.toMillis()
        : Number(data.updatedAtMs) || 0;
    return [
      data.syncEventId || '',
      data.videoUrl || '',
      Number(data.activeSourceIndex) || 0,
      data.isPlaying ? '1' : '0',
      Math.round((Number(data.currentTime) || 0) * 10),
      data.bufferingBy || '',
      updatedMs
    ].join('|');
  }

  function applyPlaybackState(data, isInitialLoad, partnerIsBuffering) {
    const expectedTime = computeExpectedTime(data);

    if (DW.player.isTimerMode()) {
      DW.player.setTimerState(Boolean(data.isPlaying) && !partnerIsBuffering, expectedTime);
      return;
    }

    if (!DW.player.isControllable()) return;

    const localTime = DW.player.getCurrentTime();
    const diff = Math.abs(expectedTime - localTime);

    armEchoLock(ECHO_LOCK_MS);

    if (isInitialLoad || diff > 1.8 || (!data.isPlaying && diff > 0.5)) {
      DW.player.setPlaybackRate(1.0);
      armGracePeriod(2800);
      DW.player.seek(expectedTime, true);
    }

    if (partnerIsBuffering) {
      DW.player.pause(true);
      return;
    }

    if (data.isPlaying) {
      if (!DW.player.isPlaying()) DW.player.play(true);
    } else {
      if (DW.player.isPlaying()) DW.player.pause(true);
      DW.player.setPlaybackRate(1.0);
      hideDriftPill();
    }
  }

  function applyRemoteSnapshot(doc, isInitialLoad) {
    if (!doc.exists) {
      setSyncDot('synced');
      return;
    }

    const data = doc.data() || {};
    const isPendingLocal = doc.metadata && doc.metadata.hasPendingWrites;

    // Калибруем серверное смещение часов ТОЛЬКО по своим свежим подтверждённым записям (без «старения» от presence)
    if (!isPendingLocal) {
      const myPres = data.presence && DW.state.profileId && data.presence[DW.state.profileId];
      if (
        myPres &&
        myPres.clientId === DW.state.clientId &&
        myPres.lastSeenMs &&
        myPres.lastSeenMs !== lastCalibratedPresMs
      ) {
        if (calibrateServerOffset(myPres.lastSeen, myPres.lastSeenMs)) {
          lastCalibratedPresMs = myPres.lastSeenMs;
        }
      }

      if (
        data.updatedByClient === DW.state.clientId &&
        data.clientSentAtMs &&
        data.clientSentAtMs !== lastCalibratedPatchMs
      ) {
        if (calibrateServerOffset(data.updatedAt, data.clientSentAtMs)) {
          lastCalibratedPatchMs = data.clientSentAtMs;
        }
      }
    }

    lastRemoteState = data;
    setSyncDot('synced');

    updatePartnerPresenceUI(data.presence);

    if (data.countdownTarget && data.countdownId) {
      startLocalCountdown(Number(data.countdownTarget), String(data.countdownId));
    }

    const cancelTs = Number(data.autoNextCancelAt) || 0;
    if (cancelTs && cancelTs !== lastHandledAutoNextCancelAt) {
      lastHandledAutoNextCancelAt = cancelTs;
      if (!isInitialLoad && DW.main && typeof DW.main.cancelAutoNextOverlay === 'function') {
        DW.main.cancelAutoNextOverlay(false);
      }
    }

    // Peer-Relay: если устройство партнёра не достучалось до workers.dev, разбираем ссылку за него
    const req = data.resolveRequest;
    if (
      !isInitialLoad &&
      req &&
      req.id &&
      req.url &&
      req.requestedByClient !== DW.state.clientId &&
      req.id !== lastHandledResolveReqId &&
      Date.now() - (Number(req.createdAtMs) || 0) < 20000
    ) {
      lastHandledResolveReqId = req.id;
      DW.player.resolveUrl(req.url, req.title || '', { silent: true, timeoutMs: 8000 }).then(function (res) {
        if (!res || res.aborted || res.failed || !res.sources || !res.sources.length) return;
        DW.sync.loadDirectSources(res.rawUrl, res.title, res.sources, req.options || {});
      });
    }

    const partnerIsBuffering = handlePartnerBufferingUI(data.bufferingBy);
    const playbackSig = buildPlaybackSignature(data);

    if (!isInitialLoad && data.updatedByClient === DW.state.clientId) {
      lastAppliedPlaybackSig = playbackSig;
      return;
    }

    // Игнорируем снапшоты, в которых изменился только presence или индикатор набора текста
    if (!isInitialLoad && playbackSig === lastAppliedPlaybackSig) {
      return;
    }
    lastAppliedPlaybackSig = playbackSig;

    const incomingUrl = String(data.videoUrl || '').trim();
    const incomingTitle = String(data.videoTitle || '').trim();
    const incomingSources = Array.isArray(data.sources) ? data.sources : null;
    const incomingIdx = Number(data.activeSourceIndex) || 0;
    const incomingAnimeMeta = data.animeMeta || null;

    if (!incomingUrl) return;

    // Особый случай: локальный файл с устройства
    if (incomingUrl.startsWith('local://')) {
      if (DW.player.hasLocalFile()) {
        applyPlaybackState(data, isInitialLoad, partnerIsBuffering);
      } else if (DW.state.videoUrl !== incomingUrl) {
        armEchoLock(1300);
        armGracePeriod(3800);
        DW.player.loadResolved(incomingUrl, incomingTitle, [
          {
            type: 'local-wait',
            url: incomingUrl,
            label: 'Локальный файл',
            badge: 'Локальный файл'
          }
        ], 0);
        DW.utils.toast('Выберите этот же файл через кнопку 📁', 'success');
      }
      return;
    }

    const urlChanged = incomingUrl !== DW.state.videoUrl;
    const sourceIdxChanged =
      incomingSources &&
      incomingSources.length > 0 &&
      incomingIdx !== (DW.state.activeSourceIndex || 0);

    if (urlChanged || sourceIdxChanged) {
      // Отменяем собственный зависший «Поиск...», раз партнёр уже запустил видео
      resolveSeq += 1;
      pendingPeerResolveId = null;
      if (pendingPeerResolveTimer) {
        clearTimeout(pendingPeerResolveTimer);
        pendingPeerResolveTimer = null;
      }
      if (DW.player && typeof DW.player.abortResolve === 'function') {
        DW.player.abortResolve();
      }
      setLoadButtonBusy(false);

      armEchoLock(1500);
      armGracePeriod(4200);
      DW.state.animeMeta = incomingAnimeMeta;
      if (DW.main && typeof DW.main.cancelAutoNextOverlay === 'function') {
        DW.main.cancelAutoNextOverlay(false);
      }

      if (els.urlInput) els.urlInput.value = incomingUrl;
      if (DW.chat && typeof DW.chat.highlightCurrentInPlaylist === 'function') {
        DW.chat.highlightCurrentInPlaylist(incomingUrl);
      }

      if (incomingSources && incomingSources.length > 0) {
        DW.player.loadResolved(incomingUrl, incomingTitle, incomingSources, incomingIdx);
        applyPlaybackState(data, isInitialLoad, partnerIsBuffering);
      } else if (lastResolvingUrl !== incomingUrl) {
        // Обратная совместимость со старыми записями без sources (без дублей)
        lastResolvingUrl = incomingUrl;
        DW.player.resolveUrl(incomingUrl, incomingTitle).then(function (res) {
          lastResolvingUrl = '';
          if (!res || res.aborted || res.failed || !res.sources.length) return;
          armGracePeriod(4200);
          DW.player.loadResolved(res.rawUrl, res.title, res.sources, 0);
          applyPlaybackState(data, isInitialLoad, partnerIsBuffering);
        });
      }

      if (!isInitialLoad && urlChanged && data.updatedBy && data.updatedBy !== DW.state.profileId) {
        const who = DW.PROFILES[data.updatedBy] ? DW.PROFILES[data.updatedBy].name : 'Партнёр';
        DW.utils.toast(who + ' включил(а): ' + (incomingTitle || 'новое видео'));
      }
      return;
    }

    applyPlaybackState(data, isInitialLoad, partnerIsBuffering);
  }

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
        const t = Number(timeSec) || 0;
        pushRoomPatch({
          isPlaying: false,
          currentTime: t,
          playbackRate: 1.0
        });
        if (DW.activity && typeof DW.activity.trackProgress === 'function') {
          DW.activity.trackProgress(t, DW.player.getDuration(), true);
        }
      },

      onSeek: function (timeSec, isPlayingNow) {
        if (isEchoLocked() || !DW.state.joined) return;
        DW.player.setPlaybackRate(1.0);
        armGracePeriod(2200);
        const t = Number(timeSec) || 0;
        pushRoomPatch({
          isPlaying: Boolean(isPlayingNow),
          currentTime: t,
          playbackRate: 1.0
        });
        if (DW.activity && typeof DW.activity.trackProgress === 'function') {
          DW.activity.trackProgress(t, DW.player.getDuration(), true);
        }
      },

      onTimeUpdate: function (timeSec, durSec) {
        if (!DW.state.joined) return;
        if (DW.activity && typeof DW.activity.trackProgress === 'function') {
          DW.activity.trackProgress(timeSec, durSec, false);
        }
      },

      onKodikFirstStart: function (localSec) {
        if (!DW.state.joined || !lastRemoteState) return false;
        if (lastRemoteState.updatedByClient === DW.state.clientId) return false;
        const expected = computeExpectedTime(lastRemoteState);
        if (lastRemoteState.isPlaying && Math.abs(expected - (Number(localSec) || 0)) > 2.5) {
          armEchoLock(1600);
          armGracePeriod(3500);
          DW.player.seek(expected, true);
          showDriftPill('Kodik синхронизирован', 'ok', 1800);
          return true;
        }
        return false;
      },

      onBufferingChange: function (isBuffering) {
        if (!DW.state.joined || !DW.state.videoUrl) return;
        const myId = DW.state.profileId;
        if (isBuffering) {
          pushRoomPatch({
            bufferingBy: myId,
            currentTime: DW.player.getCurrentTime()
          });
        } else if (!lastRemoteState || lastRemoteState.bufferingBy === myId) {
          armGracePeriod(2800);
          pushRoomPatch({
            bufferingBy: null,
            currentTime: DW.player.getCurrentTime()
          });
        }
      },

      onEnded: function () {
        if (!DW.state.joined) return;
        const endTime = DW.player.getDuration() || DW.player.getCurrentTime();
        if (!isEchoLocked()) {
          pushRoomPatch({
            isPlaying: false,
            currentTime: endTime,
            bufferingBy: null
          });
        }
        if (DW.activity && typeof DW.activity.markCurrentWatched === 'function') {
          DW.activity.markCurrentWatched();
        }
        if (DW.main && typeof DW.main.triggerAutoNextOverlay === 'function') {
          DW.main.triggerAutoNextOverlay();
        }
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

  DW.sync = {
    init: function () {
      cacheDom();
      bindPlayerCallbacks();

      window.addEventListener('beforeunload', function () {
        if (DW.state.joined) pingPresence(false);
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
      lastAppliedPlaybackSig = '';
      lastHandledCountdownId = null;
      pausedByPartnerBuffer = false;
      lastCalibratedPresMs = 0;
      lastCalibratedPatchMs = 0;
      armGracePeriod(3500);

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
      if (DW.state.joined) pingPresence(false);
      if (roomUnsubscribe) {
        roomUnsubscribe();
        roomUnsubscribe = null;
      }
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
      if (DW.player && typeof DW.player.abortResolve === 'function') {
        DW.player.abortResolve();
      }
      resolveSeq += 1;
      setLoadButtonBusy(false);
      stopDriftLoop();
      stopPresenceLoop();
      hideDriftPill();
      if (els.bufferingOverlay) els.bufferingOverlay.classList.add('hidden');
      if (els.countdownOverlay) els.countdownOverlay.classList.add('hidden');
      DW.state.joined = false;
      setSyncDot('idle');
    },

    loadVideo: function (rawUrl, customTitle, options) {
      const mySeq = ++resolveSeq;
      pendingPeerResolveId = null;
      if (pendingPeerResolveTimer) {
        clearTimeout(pendingPeerResolveTimer);
        pendingPeerResolveTimer = null;
      }
      if (DW.player && typeof DW.player.abortResolve === 'function') {
        DW.player.abortResolve();
      }
      setLoadButtonBusy(true);

      return DW.player
        .resolveUrl(rawUrl, customTitle, { silent: true, timeoutMs: 6500 })
        .then(function (resolved) {
          if (mySeq !== resolveSeq) return false;
          if (!resolved) {
            setLoadButtonBusy(false);
            DW.utils.toast('Некорректная ссылка на видео', 'error');
            return false;
          }
          if (resolved.aborted) {
            setLoadButtonBusy(false);
            return false;
          }
          if (!resolved.failed && resolved.sources && resolved.sources.length) {
            setLoadButtonBusy(false);
            return DW.sync.loadDirectSources(resolved.rawUrl, resolved.title, resolved.sources, options);
          }

          // Worker недоступен (например, на ПК без VPN): пробуем Peer-Relay через партнёра и клиентский прокси
          const roomRef = DW.getRoomRef();
          const canPeerRelay = Boolean(DW.state.joined && DW.state.partnerOnline && roomRef);

          if (canPeerRelay) {
            const reqId = 'pr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
            pendingPeerResolveId = reqId;
            DW.utils.toast('Парсер на ПК не отвечает — подключаю телефон...');
            roomRef
              .set(
                {
                  resolveRequest: {
                    id: reqId,
                    url: resolved.rawUrl,
                    title: customTitle || '',
                    options: options || {},
                    requestedByClient: DW.state.clientId,
                    createdAtMs: Date.now()
                  }
                },
                { merge: true }
              )
              .catch(function () {});

            pendingPeerResolveTimer = setTimeout(function () {
              if (mySeq === resolveSeq && pendingPeerResolveId === reqId) {
                pendingPeerResolveId = null;
                setLoadButtonBusy(false);
              }
            }, 9000);
          }

          return DW.player.resolveViaClientProxy(resolved.rawUrl, customTitle).then(function (fallback) {
            if (mySeq !== resolveSeq) return false;
            if (fallback && !fallback.failed && fallback.sources && fallback.sources.length) {
              pendingPeerResolveId = null;
              if (pendingPeerResolveTimer) {
                clearTimeout(pendingPeerResolveTimer);
                pendingPeerResolveTimer = null;
              }
              setLoadButtonBusy(false);
              return DW.sync.loadDirectSources(fallback.rawUrl, fallback.title, fallback.sources, options);
            }
            if (!canPeerRelay) {
              setLoadButtonBusy(false);
              DW.utils.toast('Парсер: ' + (resolved.errorReason || 'не удалось разобрать страницу'), 'error');
            }
            return false;
          });
        })
        .catch(function () {
          if (mySeq === resolveSeq) setLoadButtonBusy(false);
          return false;
        });
    },

    loadDirectSources: function (rawUrl, title, sources, options) {
      if (!Array.isArray(sources) || !sources.length) return false;
      const opts = options || {};
      const startTime = Math.max(0, Number(opts.startTime) || 0);
      const autoPlay = Boolean(opts.autoPlay);
      const animeMeta = opts.animeMeta || null;

      if (DW.main && typeof DW.main.cancelAutoNextOverlay === 'function') {
        DW.main.cancelAutoNextOverlay(false);
      }

      armEchoLock(1600);
      armGracePeriod(4200);
      DW.state.animeMeta = animeMeta;
      DW.player.loadResolved(rawUrl, title, sources, 0);

      if (startTime > 0) {
        DW.player.seek(startTime, true);
      }
      if (autoPlay) {
        DW.player.play(true);
      }

      if (els.urlInput) els.urlInput.value = rawUrl;
      if (DW.chat && typeof DW.chat.highlightCurrentInPlaylist === 'function') {
        DW.chat.highlightCurrentInPlaylist(rawUrl);
      }

      pushRoomPatch({
        videoUrl: rawUrl,
        videoTitle: title,
        sources: sources,
        activeSourceIndex: 0,
        animeMeta: animeMeta,
        isPlaying: autoPlay,
        currentTime: startTime,
        playbackRate: 1.0,
        bufferingBy: null
      });

      if (DW.activity && typeof DW.activity.trackStart === 'function') {
        DW.activity.trackStart({
          rawUrl: rawUrl,
          title: title,
          sources: sources,
          animeMeta: animeMeta,
          startTime: startTime
        });
      }

      const count = sources.length;
      DW.utils.toast(
        startTime > 0
          ? 'Продолжаем с ' + DW.utils.formatTime(startTime)
          : (count > 1
            ? 'Найдено источников: ' + count + ' · загружено для обоих'
            : 'Видео загружено для обоих'),
        'success'
      );
      return true;
    },

    switchSource: function (index) {
      const list = DW.state.sources || [];
      const idx = Number(index);
      if (isNaN(idx) || idx < 0 || idx >= list.length) return;
      if (idx === DW.state.activeSourceIndex) return;

      armEchoLock(1500);
      armGracePeriod(4200);
      DW.player.loadResolved(DW.state.videoUrl, DW.state.videoTitle, list, idx);

      pushRoomPatch({
        activeSourceIndex: idx,
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1.0,
        bufferingBy: null
      });

      DW.utils.toast('Переключено: ' + (list[idx].label || 'Плеер ' + (idx + 1)), 'success');
    },

    loadLocalFile: function (file) {
      if (!file) return;
      const alreadyLocalRoom = Boolean(
        lastRemoteState &&
          typeof lastRemoteState.videoUrl === 'string' &&
          lastRemoteState.videoUrl.startsWith('local://')
      );

      armEchoLock(1000);
      const info = DW.player.loadLocalFile(file);
      if (!info) return;

      if (alreadyLocalRoom) {
        // Партнёр уже открыл локальный файл — просто подстраиваемся под текущую позицию комнаты
        DW.utils.toast('Файл загружен · синхронизируемся с комнатой', 'success');
        setTimeout(function () {
          DW.sync.forceSync();
        }, 450);
      } else {
        pushRoomPatch({
          videoUrl: info.rawUrl,
          videoTitle: info.title,
          sources: [],
          activeSourceIndex: 0,
          isPlaying: false,
          currentTime: 0,
          playbackRate: 1.0,
          bufferingBy: null
        });
        DW.utils.toast('Локальный файл готов · партнёру нужно открыть такой же', 'success');
      }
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

      if (DW.activity && typeof DW.activity.trackProgress === 'function') {
        DW.activity.trackProgress(target, DW.player.getDuration(), true);
      }

      DW.utils.toast('Перемотка на ' + DW.utils.formatTime(target), 'success');
    },

    cancelAutoNext: function () {
      const now = Date.now();
      lastHandledAutoNextCancelAt = now;
      pushRoomPatch({ autoNextCancelAt: now });
    },

    isLastController: function () {
      if (!lastRemoteState || !lastRemoteState.updatedByClient) return true;
      return lastRemoteState.updatedByClient === DW.state.clientId;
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