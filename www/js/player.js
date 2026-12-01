/* ==========================================================================
   DuoWatch — Smart URL Parser, Multi-Engine Video Player & Synced Room Timer
   Supports: VK Video API, HLS (.m3u8 via Hls.js), Native MP4/WebM,
             Embed Iframes (YouTube/RuTube/Kodik/etc.) & External Site Cards
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  // Известные домены, которые блокируют встраивание через X-Frame-Options / CSP
  const XFRAME_BLOCKED_HOSTS = [
    'jut.su',
    'animego.org',
    'animego.me',
    'animego.la',
    'animego.one',
    'shikimori.one',
    'shikimori.me',
    'anilibria.tv',
    'anilibria.top',
    'aniliberty.top',
    'yummy-anime.ru',
    'yummyanime.tv',
    'hdrezka.ag',
    'rezka.ag',
    'kinopoisk.ru',
    'hd.kinopoisk.ru',
    'netflix.com',
    'okko.tv',
    'ivi.ru',
    'kion.ru',
    'wink.ru',
    'premier.one',
    'start.ru',
    'more.tv',
    'twitch.tv',
    'tiktok.com',
    'instagram.com',
    't.me'
  ];

  // Известные iframe-плееры, которые корректно открываются внутри контейнера
  const EMBED_HOST_HINTS = [
    'kodik.info',
    'kodik.cc',
    'kodik.biz',
    'aniqit.com',
    'anivod.com',
    'alloha.tv',
    'sibnet.ru',
    'kinescope.io',
    'player.vimeo.com',
    'rutube.ru/play/embed',
    'ok.ru/videoembed',
    'dzen.ru/embed',
    'youtube.com/embed',
    'youtube-nocookie.com/embed',
    'coub.com/embed',
    'myvi.tv/embed',
    'stormo.tv/embed',
    'pladform.ru',
    'voidboost.',
    'ashdi.vip',
    'cdnmovies'
  ];

  let els = {};
  let hlsInstance = null;
  let vkPlayer = null;
  let vkReady = false;
  let vkCurrentTime = 0;
  let vkDuration = 0;
  let vkIsPlaying = false;
  let vkPendingCommand = null;

  let currentDescriptor = null;
  let programmaticDepth = 0;
  let bufferingTimer = null;
  let lastTimeEmit = 0;

  // Виртуальный синхронный таймер для iframe и внешних сайтов
  let timerState = {
    isPlaying: false,
    baseTime: 0,
    startedAtMs: 0,
    rafId: null
  };

  let handlers = {
    onPlay: function () {},
    onPause: function () {},
    onSeek: function () {},
    onBufferingChange: function () {},
    onTimeUpdate: function () {},
    onEnded: function () {},
    onTimerToggle: function () {},
    onTimerReset: function () {}
  };

  function cacheDom() {
    els = {
      empty: document.getElementById('dw-player-empty'),
      video: document.getElementById('dw-native-video'),
      embedMount: document.getElementById('dw-embed-mount'),
      externalCard: document.getElementById('dw-external-card'),
      externalTitle: document.getElementById('dw-external-title'),
      externalUrl: document.getElementById('dw-external-url'),
      extTimer: document.getElementById('dw-ext-timer'),
      extPlayBtn: document.getElementById('dw-ext-play-btn'),
      extResetBtn: document.getElementById('dw-ext-reset-btn'),
      extOpenLink: document.getElementById('dw-btn-open-external'),
      typeBadge: document.getElementById('dw-player-type-badge'),
      nowPlayingTitle: document.getElementById('dw-now-playing-title'),
      iframeTimerBar: document.getElementById('dw-iframe-timer-bar'),
      iframeTimerToggle: document.getElementById('dw-iframe-timer-toggle'),
      iframeTimerVal: document.getElementById('dw-iframe-timer')
    };
  }

  function runProgrammatic(fn) {
    programmaticDepth += 1;
    try {
      return fn();
    } finally {
      setTimeout(function () {
        programmaticDepth = Math.max(0, programmaticDepth - 1);
      }, 320);
    }
  }

  function isProgrammatic() {
    return programmaticDepth > 0;
  }

  // ------------------------------------------------------------------------
  // 1. Умный парсер ссылок (VK, HLS .m3u8, MP4/WebM, Embeds, Внешние сайты)
  // ------------------------------------------------------------------------
  function normalizeInputUrl(raw) {
    let str = String(raw || '').trim();
    if (!str) return '';

    // Если пользователь вставил целиком HTML-код <iframe src="...">
    const iframeMatch = str.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch && iframeMatch[1]) {
      str = iframeMatch[1].trim();
    }

    if (str.startsWith('//')) {
      str = 'https:' + str;
    } else if (!/^https?:\/\//i.test(str)) {
      str = 'https://' + str;
    }
    return str;
  }

  function extractDomainTitle(urlObj) {
    const host = (urlObj.hostname || '').replace(/^www\./i, '');
    const pathPart = (urlObj.pathname || '')
      .split('/')
      .filter(Boolean)
      .pop();
    if (pathPart && pathPart.length > 2 && pathPart.length < 48) {
      return decodeURIComponent(pathPart).replace(/[-_]+/g, ' ');
    }
    return host || 'Видео';
  }

  function parseVkUrl(urlStr, urlObj) {
    const host = (urlObj.hostname || '').toLowerCase();
    const isVkHost =
      host === 'vk.com' ||
      host.endsWith('.vk.com') ||
      host === 'vkvideo.ru' ||
      host.endsWith('.vkvideo.ru') ||
      host === 'vk.ru' ||
      host.endsWith('.vk.ru');

    if (!isVkHost) return null;

    let oid = null;
    let id = null;
    let hash = urlObj.searchParams.get('hash') || '';

    // Вариант 1: Уже embed-ссылка video_ext.php?oid=...&id=...
    if (urlObj.pathname.includes('video_ext.php')) {
      oid = urlObj.searchParams.get('oid');
      id = urlObj.searchParams.get('id');
    }

    // Вариант 2: /video-123_456, /clip-123_456, /video123_456
    if (!oid || !id) {
      const pathMatch = urlStr.match(/(?:video|clip)(-?\d+)_(\d+)/i);
      if (pathMatch) {
        oid = pathMatch[1];
        id = pathMatch[2];
      }
    }

    // Вариант 3: z=video-123_456 в query
    if (!oid || !id) {
      const zParam = urlObj.searchParams.get('z') || '';
      const zMatch = zParam.match(/(?:video|clip)(-?\d+)_(\d+)/i);
      if (zMatch) {
        oid = zMatch[1];
        id = zMatch[2];
      }
    }

    if (!oid || !id) return null;

    let embedUrl =
      'https://vk.com/video_ext.php?oid=' +
      encodeURIComponent(oid) +
      '&id=' +
      encodeURIComponent(id) +
      '&hd=2&js_api=1';

    if (hash) {
      embedUrl += '&hash=' + encodeURIComponent(hash);
    }

    return {
      type: 'vk',
      rawUrl: urlStr,
      embedUrl: embedUrl,
      badge: 'VK Видео',
      defaultTitle: 'VK Видео (' + oid + '_' + id + ')',
      canControl: true,
      supportsRate: false
    };
  }

  function parseYouTubeOrRutube(urlStr, urlObj) {
    const host = (urlObj.hostname || '').toLowerCase();

    // YouTube -> чистый embed
    if (host.includes('youtube.com') || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = urlObj.pathname.replace(/^\//, '').split('/')[0];
      } else if (urlObj.pathname.startsWith('/embed/')) {
        videoId = urlObj.pathname.split('/')[2] || '';
      } else if (urlObj.pathname.startsWith('/shorts/')) {
        videoId = urlObj.pathname.split('/')[2] || '';
      } else {
        videoId = urlObj.searchParams.get('v') || '';
      }
      if (videoId) {
        return {
          type: 'iframe',
          rawUrl: urlStr,
          embedUrl: 'https://www.youtube.com/embed/' + encodeURIComponent(videoId) + '?rel=0&playsinline=1',
          badge: 'YouTube Embed',
          defaultTitle: 'YouTube (' + videoId + ')',
          canControl: false,
          supportsRate: false
        };
      }
    }

    // RuTube -> embed
    if (host.includes('rutube.ru')) {
      const rtMatch = urlObj.pathname.match(/\/(?:video|play\/embed)\/([a-zA-Z0-9]+)/);
      if (rtMatch && rtMatch[1]) {
        return {
          type: 'iframe',
          rawUrl: urlStr,
          embedUrl: 'https://rutube.ru/play/embed/' + rtMatch[1],
          badge: 'RuTube Embed',
          defaultTitle: 'RuTube Видео',
          canControl: false,
          supportsRate: false
        };
      }
    }

    return null;
  }

  function parseUrl(rawInput, customTitle) {
    const normalized = normalizeInputUrl(rawInput);
    if (!normalized) {
      return {
        type: 'empty',
        rawUrl: '',
        embedUrl: '',
        badge: 'Ожидание',
        title: 'Видео не выбрано',
        canControl: false,
        supportsRate: false
      };
    }

    let urlObj = null;
    try {
      urlObj = new URL(normalized);
    } catch (_) {
      return null;
    }

    const lowerUrl = normalized.toLowerCase();
    const lowerPath = (urlObj.pathname || '').toLowerCase();
    const host = (urlObj.hostname || '').toLowerCase().replace(/^www\./, '');

    // 1. VK Видео
    const vkInfo = parseVkUrl(normalized, urlObj);
    if (vkInfo) {
      vkInfo.title = customTitle || vkInfo.defaultTitle;
      return vkInfo;
    }

    // 2. HLS потоки (.m3u8) — Kodik, AniLibria и др.
    if (
      lowerPath.includes('.m3u8') ||
      lowerUrl.includes('.m3u8?') ||
      lowerUrl.includes('format=m3u8') ||
      lowerUrl.includes('/hls/')
    ) {
      return {
        type: 'hls',
        rawUrl: normalized,
        embedUrl: normalized,
        badge: 'HLS .m3u8',
        title: customTitle || extractDomainTitle(urlObj),
        canControl: true,
        supportsRate: true
      };
    }

    // 3. Прямые видеофайлы (.mp4, .webm, .ogg, .mov, .m4v)
    if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(lowerPath) || /\.(mp4|webm)(\?|&|$)/i.test(lowerUrl)) {
      return {
        type: 'native',
        rawUrl: normalized,
        embedUrl: normalized,
        badge: lowerPath.includes('.webm') ? 'WebM' : 'MP4',
        title: customTitle || extractDomainTitle(urlObj),
        canControl: true,
        supportsRate: true
      };
    }

    // 4. YouTube / RuTube авто-конвертация в embed
    const ytRt = parseYouTubeOrRutube(normalized, urlObj);
    if (ytRt) {
      ytRt.title = customTitle || ytRt.defaultTitle;
      return ytRt;
    }

    // 5. Известные сайты, запрещающие X-Frame-Options (Jut.su, AnimeGO и др.)
    const isBlockedSite = XFRAME_BLOCKED_HOSTS.some(function (blocked) {
      return host === blocked || host.endsWith('.' + blocked);
    });
    if (isBlockedSite) {
      return {
        type: 'external',
        rawUrl: normalized,
        embedUrl: normalized,
        badge: 'Внешний сайт',
        title: customTitle || host,
        canControl: false,
        supportsRate: false
      };
    }

    // 6. Прямые embed-ссылки (Kodik, Sibnet, Alloha, Kinescope, /embed/, /player/)
    const isDirectEmbed =
      EMBED_HOST_HINTS.some(function (hint) {
        return lowerUrl.includes(hint);
      }) ||
      /\/(embed|player|iframe|videoembed|shell\.php)/i.test(lowerPath) ||
      host.startsWith('player.') ||
      host.startsWith('embed.');

    if (isDirectEmbed) {
      return {
        type: 'iframe',
        rawUrl: normalized,
        embedUrl: normalized,
        badge: 'Embed + Таймер',
        title: customTitle || host,
        canControl: false,
        supportsRate: false
      };
    }

    // 7. Прочие обычные веб-страницы -> безопасная карточка внешнего просмотра с таймером
    return {
      type: 'external',
      rawUrl: normalized,
      embedUrl: normalized,
      badge: 'Сайт · Таймер',
      title: customTitle || host,
      canControl: false,
      supportsRate: false
    };
  }

  // ------------------------------------------------------------------------
  // 2. Виртуальный синхронный таймер (для Embed Iframe и External Site)
  // ------------------------------------------------------------------------
  function getTimerCurrentSeconds() {
    if (!timerState.isPlaying) {
      return Math.max(0, timerState.baseTime);
    }
    const elapsed = (Date.now() - timerState.startedAtMs) / 1000;
    return Math.max(0, timerState.baseTime + elapsed);
  }

  function renderTimerUI() {
    const formatted = DW.utils.formatTime(getTimerCurrentSeconds());
    if (els.iframeTimerVal) els.iframeTimerVal.textContent = formatted;
    if (els.extTimer) els.extTimer.textContent = formatted;

    if (els.iframeTimerToggle) {
      els.iframeTimerToggle.textContent = timerState.isPlaying ? '⏸' : '▶';
    }
    if (els.extPlayBtn) {
      els.extPlayBtn.textContent = timerState.isPlaying ? 'Пауза таймера' : 'Старт таймера';
    }
  }

  function startTimerLoop() {
    if (timerState.rafId) return;
    function tick() {
      renderTimerUI();
      DW.state.currentTime = getTimerCurrentSeconds();
      if (timerState.isPlaying) {
        timerState.rafId = requestAnimationFrame(tick);
      } else {
        timerState.rafId = null;
      }
    }
    timerState.rafId = requestAnimationFrame(tick);
  }

  function stopTimerLoop() {
    if (timerState.rafId) {
      cancelAnimationFrame(timerState.rafId);
      timerState.rafId = null;
    }
  }

  function setTimerState(isPlaying, timeSec) {
    timerState.baseTime = Math.max(0, Number(timeSec) || 0);
    timerState.startedAtMs = Date.now();
    timerState.isPlaying = Boolean(isPlaying);
    DW.state.isPlaying = timerState.isPlaying;
    DW.state.currentTime = timerState.baseTime;
    renderTimerUI();
    if (timerState.isPlaying) {
      startTimerLoop();
    } else {
      stopTimerLoop();
    }
  }

  // ------------------------------------------------------------------------
  // 3. Очистка и переключение режимов плеера
  // ------------------------------------------------------------------------
  function clearBufferingTimer() {
    if (bufferingTimer) {
      clearTimeout(bufferingTimer);
      bufferingTimer = null;
    }
    if (DW.state.isLocalBuffering) {
      DW.state.isLocalBuffering = false;
      handlers.onBufferingChange(false);
    }
  }

  function destroyActivePlayer() {
    clearBufferingTimer();
    stopTimerLoop();
    timerState.isPlaying = false;
    timerState.baseTime = 0;

    // Очистка HLS.js
    if (hlsInstance) {
      try {
        hlsInstance.destroy();
      } catch (_) {}
      hlsInstance = null;
    }

    // Очистка нативного <video>
    if (els.video) {
      try {
        els.video.pause();
        els.video.removeAttribute('src');
        els.video.load();
        els.video.playbackRate = 1.0;
      } catch (_) {}
      els.video.classList.add('hidden');
    }

    // Очистка VK / Iframe
    vkPlayer = null;
    vkReady = false;
    vkCurrentTime = 0;
    vkDuration = 0;
    vkIsPlaying = false;
    vkPendingCommand = null;

    if (els.embedMount) {
      els.embedMount.innerHTML = '';
      els.embedMount.classList.add('hidden');
    }

    if (els.externalCard) els.externalCard.classList.add('hidden');
    if (els.empty) els.empty.classList.add('hidden');
    if (els.iframeTimerBar) els.iframeTimerBar.classList.add('hidden');
  }

  // ------------------------------------------------------------------------
  // 4. Инициализация движков (Native / HLS / VK / Iframe / External)
  // ------------------------------------------------------------------------
  function initNativeOrHls(desc) {
    const video = els.video;
    if (!video) return;

    video.classList.remove('hidden');
    video.playbackRate = 1.0;

    if (desc.type === 'hls') {
      if (typeof window.Hls !== 'undefined' && window.Hls.isSupported()) {
        hlsInstance = new window.Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
          maxBufferLength: 30
        });
        hlsInstance.loadSource(desc.embedUrl);
        hlsInstance.attachMedia(video);

        hlsInstance.on(window.Hls.Events.ERROR, function (_, data) {
          if (!data || !data.fatal) return;
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
            hlsInstance.startLoad();
          } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
            hlsInstance.recoverMediaError();
          } else {
            DW.utils.toast('Поток HLS недоступен или заблокирован CORS', 'error');
            try {
              hlsInstance.destroy();
            } catch (_) {}
            hlsInstance = null;
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Нативная поддержка HLS (iOS / Safari WebView)
        video.src = desc.embedUrl;
      } else {
        DW.utils.toast('Браузер не поддерживает потоки .m3u8', 'error');
      }
    } else {
      video.src = desc.embedUrl;
    }
  }

  function initVkPlayer(desc) {
    if (!els.embedMount) return;
    els.embedMount.classList.remove('hidden');

    const iframe = document.createElement('iframe');
    iframe.id = 'dw-vk-iframe';
    iframe.src = desc.embedUrl;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('frameborder', '0');

    els.embedMount.appendChild(iframe);

    iframe.addEventListener('load', function () {
      if (typeof window.VK === 'undefined' || !window.VK.VideoPlayer) {
        DW.utils.toast('VK Player API недоступен — используем синхро-таймер', 'error');
        if (els.iframeTimerBar) els.iframeTimerBar.classList.remove('hidden');
        return;
      }

      try {
        vkPlayer = window.VK.VideoPlayer(iframe);
      } catch (err) {
        if (typeof DW.reportError === 'function') {
          DW.reportError('VK VideoPlayer init: ' + (err.message || err));
        }
        return;
      }

      vkPlayer.on('inited', function (state) {
        vkReady = true;
        if (state && typeof state.duration === 'number') {
          vkDuration = state.duration;
          DW.state.duration = vkDuration;
        }
        if (vkPendingCommand) {
          const cmd = vkPendingCommand;
          vkPendingCommand = null;
          if (typeof cmd.seek === 'number') {
            DW.player.seek(cmd.seek, true);
          }
          if (cmd.play === true) {
            DW.player.play(true);
          } else if (cmd.play === false) {
            DW.player.pause(true);
          }
        }
      });

      vkPlayer.on('started', function (state) {
        vkReady = true;
        vkIsPlaying = true;
        DW.state.isPlaying = true;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        if (state && typeof state.duration === 'number') vkDuration = state.duration;
        clearBufferingTimer();
        if (!isProgrammatic()) {
          handlers.onPlay(vkCurrentTime);
        }
      });

      vkPlayer.on('resumed', function (state) {
        vkIsPlaying = true;
        DW.state.isPlaying = true;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        clearBufferingTimer();
        if (!isProgrammatic()) {
          handlers.onPlay(vkCurrentTime);
        }
      });

      vkPlayer.on('paused', function (state) {
        vkIsPlaying = false;
        DW.state.isPlaying = false;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        if (!isProgrammatic()) {
          handlers.onPause(vkCurrentTime);
        }
      });

      vkPlayer.on('timeupdate', function (state) {
        if (!state || typeof state.time !== 'number') return;
        const prevTime = vkCurrentTime;
        vkCurrentTime = state.time;
        DW.state.currentTime = vkCurrentTime;
        if (typeof state.duration === 'number') {
          vkDuration = state.duration;
          DW.state.duration = vkDuration;
        }

        // Детектируем ручную перемотку в VK (скачок > 1.8 сек между тиками)
        if (!isProgrammatic() && Math.abs(vkCurrentTime - prevTime) > 1.8 && prevTime > 0) {
          handlers.onSeek(vkCurrentTime, vkIsPlaying);
        }

        const now = Date.now();
        if (now - lastTimeEmit > 500) {
          lastTimeEmit = now;
          handlers.onTimeUpdate(vkCurrentTime, vkDuration);
        }
      });

      vkPlayer.on('ended', function () {
        vkIsPlaying = false;
        DW.state.isPlaying = false;
        handlers.onEnded();
      });

      vkPlayer.on('error', function () {
        DW.utils.toast('VK Видео сообщило об ошибке загрузки', 'error');
      });

      // Поддержка события буферизации, если версия VK API его отдаёт
      try {
        vkPlayer.on('buffering', function () {
          scheduleLocalBuffering(true);
        });
      } catch (_) {}
    });
  }

  function initIframePlayer(desc) {
    if (!els.embedMount) return;
    els.embedMount.classList.remove('hidden');

    const iframe = document.createElement('iframe');
    iframe.src = desc.embedUrl;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('frameborder', '0');
    els.embedMount.appendChild(iframe);

    if (els.iframeTimerBar) {
      els.iframeTimerBar.classList.remove('hidden');
    }
    setTimerState(false, 0);
  }

  function initExternalCard(desc) {
    if (!els.externalCard) return;
    els.externalCard.classList.remove('hidden');
    if (els.externalTitle) els.externalTitle.textContent = desc.title || 'Внешний сайт';
    if (els.externalUrl) els.externalUrl.textContent = desc.rawUrl;
    if (els.extOpenLink) els.extOpenLink.href = desc.rawUrl;
    setTimerState(false, 0);
  }

  // ------------------------------------------------------------------------
  // 5. Навешивание слушателей на нативный <video> и кнопки таймера
  // ------------------------------------------------------------------------
  function scheduleLocalBuffering(active) {
    if (active) {
      if (bufferingTimer || DW.state.isLocalBuffering) return;
      // Небольшая задержка 450мс отсекает микро-буфер при обычной перемотке
      bufferingTimer = setTimeout(function () {
        bufferingTimer = null;
        if (DW.state.playerType === 'native' || DW.state.playerType === 'hls') {
          if (els.video && els.video.readyState >= 3) return;
        }
        DW.state.isLocalBuffering = true;
        handlers.onBufferingChange(true);
      }, 450);
    } else {
      clearBufferingTimer();
    }
  }

  function bindNativeVideoEvents() {
    const video = els.video;
    if (!video) return;

    video.addEventListener('play', function () {
      DW.state.isPlaying = true;
      if (!isProgrammatic()) {
        handlers.onPlay(video.currentTime || 0);
      }
    });

    video.addEventListener('pause', function () {
      DW.state.isPlaying = false;
      // Игнорируем автоматическую паузу в самом конце видео
      if (video.ended) return;
      if (!isProgrammatic()) {
        handlers.onPause(video.currentTime || 0);
      }
    });

    video.addEventListener('seeked', function () {
      DW.state.currentTime = video.currentTime || 0;
      if (!isProgrammatic()) {
        handlers.onSeek(video.currentTime || 0, !video.paused);
      }
    });

    video.addEventListener('waiting', function () {
      if (!video.paused && !video.ended) {
        scheduleLocalBuffering(true);
      }
    });

    video.addEventListener('stalled', function () {
      if (!video.paused && !video.ended) {
        scheduleLocalBuffering(true);
      }
    });

    video.addEventListener('playing', function () {
      scheduleLocalBuffering(false);
    });

    video.addEventListener('canplay', function () {
      scheduleLocalBuffering(false);
    });

    video.addEventListener('loadedmetadata', function () {
      DW.state.duration = Number(video.duration) || 0;
    });

    video.addEventListener('timeupdate', function () {
      DW.state.currentTime = video.currentTime || 0;
      const now = Date.now();
      if (now - lastTimeEmit > 500) {
        lastTimeEmit = now;
        handlers.onTimeUpdate(video.currentTime || 0, Number(video.duration) || 0);
      }
    });

    video.addEventListener('ended', function () {
      DW.state.isPlaying = false;
      scheduleLocalBuffering(false);
      handlers.onEnded();
    });

    video.addEventListener('error', function () {
      if (!DW.state.videoUrl) return;
      scheduleLocalBuffering(false);
      DW.utils.toast('Не удалось воспроизвести видеофайл по этой ссылке', 'error');
    });
  }

  function bindTimerButtons() {
    if (els.iframeTimerToggle) {
      els.iframeTimerToggle.addEventListener('click', function () {
        handlers.onTimerToggle(!timerState.isPlaying, getTimerCurrentSeconds());
      });
    }
    if (els.extPlayBtn) {
      els.extPlayBtn.addEventListener('click', function () {
        handlers.onTimerToggle(!timerState.isPlaying, getTimerCurrentSeconds());
      });
    }
    if (els.extResetBtn) {
      els.extResetBtn.addEventListener('click', function () {
        handlers.onTimerReset();
      });
    }
  }

  // ------------------------------------------------------------------------
  // 6. Публичный API модуля DW.player
  // ------------------------------------------------------------------------
  DW.player = {
    init: function () {
      cacheDom();
      bindNativeVideoEvents();
      bindTimerButtons();
    },

    setHandlers: function (map) {
      handlers = Object.assign({}, handlers, map || {});
    },

    parseUrl: parseUrl,

    load: function (rawUrl, customTitle) {
      const desc = parseUrl(rawUrl, customTitle);
      if (!desc) {
        DW.utils.toast('Некорректная ссылка на видео', 'error');
        return null;
      }

      destroyActivePlayer();
      currentDescriptor = desc;

      DW.state.playerType = desc.type;
      DW.state.videoUrl = desc.rawUrl;
      DW.state.videoTitle = desc.title;
      DW.state.isPlaying = false;
      DW.state.currentTime = 0;
      DW.state.duration = 0;
      DW.state.playbackRate = 1.0;

      if (els.typeBadge) els.typeBadge.textContent = desc.badge;
      if (els.nowPlayingTitle) els.nowPlayingTitle.textContent = desc.title;

      if (desc.type === 'empty') {
        if (els.empty) els.empty.classList.remove('hidden');
      } else if (desc.type === 'native' || desc.type === 'hls') {
        initNativeOrHls(desc);
      } else if (desc.type === 'vk') {
        initVkPlayer(desc);
      } else if (desc.type === 'iframe') {
        initIframePlayer(desc);
      } else if (desc.type === 'external') {
        initExternalCard(desc);
      }

      return desc;
    },

    play: function (asProgrammatic) {
      const exec = function () {
        const type = DW.state.playerType;
        if (type === 'native' || type === 'hls') {
          if (!els.video) return;
          const p = els.video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {
              DW.utils.toast('Нажмите на плеер, чтобы разрешить звук/воспроизведение');
            });
          }
        } else if (type === 'vk') {
          if (vkPlayer && vkReady) {
            try {
              vkPlayer.play();
            } catch (_) {}
          } else {
            vkPendingCommand = Object.assign({}, vkPendingCommand, { play: true });
          }
        } else if (type === 'iframe' || type === 'external') {
          setTimerState(true, getTimerCurrentSeconds());
        }
      };
      return asProgrammatic ? runProgrammatic(exec) : exec();
    },

    pause: function (asProgrammatic) {
      const exec = function () {
        const type = DW.state.playerType;
        if (type === 'native' || type === 'hls') {
          if (els.video) els.video.pause();
        } else if (type === 'vk') {
          if (vkPlayer && vkReady) {
            try {
              vkPlayer.pause();
            } catch (_) {}
          } else {
            vkPendingCommand = Object.assign({}, vkPendingCommand, { play: false });
          }
        } else if (type === 'iframe' || type === 'external') {
          setTimerState(false, getTimerCurrentSeconds());
        }
      };
      return asProgrammatic ? runProgrammatic(exec) : exec();
    },

    seek: function (seconds, asProgrammatic) {
      const target = Math.max(0, Number(seconds) || 0);
      const exec = function () {
        const type = DW.state.playerType;
        if (type === 'native' || type === 'hls') {
          if (els.video && isFinite(target)) {
            try {
              els.video.currentTime = target;
            } catch (_) {}
          }
        } else if (type === 'vk') {
          vkCurrentTime = target;
          if (vkPlayer && vkReady) {
            try {
              vkPlayer.seek(target);
            } catch (_) {}
          } else {
            vkPendingCommand = Object.assign({}, vkPendingCommand, { seek: target });
          }
        } else if (type === 'iframe' || type === 'external') {
          setTimerState(timerState.isPlaying, target);
        }
        DW.state.currentTime = target;
      };
      return asProgrammatic ? runProgrammatic(exec) : exec();
    },

    setTimerState: setTimerState,

    setPlaybackRate: function (rate) {
      const safeRate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
      DW.state.playbackRate = safeRate;
      if ((DW.state.playerType === 'native' || DW.state.playerType === 'hls') && els.video) {
        if (Math.abs(els.video.playbackRate - safeRate) > 0.005) {
          els.video.playbackRate = safeRate;
        }
      }
    },

    getPlaybackRate: function () {
      if ((DW.state.playerType === 'native' || DW.state.playerType === 'hls') && els.video) {
        return els.video.playbackRate || 1.0;
      }
      return DW.state.playbackRate || 1.0;
    },

    getCurrentTime: function () {
      const type = DW.state.playerType;
      if ((type === 'native' || type === 'hls') && els.video) {
        return Number(els.video.currentTime) || 0;
      }
      if (type === 'vk') {
        return Number(vkCurrentTime) || 0;
      }
      if (type === 'iframe' || type === 'external') {
        return getTimerCurrentSeconds();
      }
      return 0;
    },

    getDuration: function () {
      const type = DW.state.playerType;
      if ((type === 'native' || type === 'hls') && els.video) {
        return Number(els.video.duration) || 0;
      }
      if (type === 'vk') {
        return Number(vkDuration) || 0;
      }
      return 0;
    },

    isPlaying: function () {
      const type = DW.state.playerType;
      if ((type === 'native' || type === 'hls') && els.video) {
        return !els.video.paused && !els.video.ended;
      }
      if (type === 'vk') {
        return vkIsPlaying;
      }
      if (type === 'iframe' || type === 'external') {
        return timerState.isPlaying;
      }
      return false;
    },

    supportsRate: function () {
      return Boolean(currentDescriptor && currentDescriptor.supportsRate);
    },

    isControllable: function () {
      return Boolean(currentDescriptor && currentDescriptor.canControl);
    },

    isTimerMode: function () {
      return DW.state.playerType === 'iframe' || DW.state.playerType === 'external';
    }
  };
})();