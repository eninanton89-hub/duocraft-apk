/* ==========================================================================
   DuoWatch — Smart URL Parser, Cloudflare Worker Extractor, Kodik Auto-Sync,
              Multi-Engine Video Player & Local File Sync
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  const DIRECT_EMBED_HINTS = [
    'kodik.info',
    'kodik.cc',
    'kodik.biz',
    'kodik.online',
    'kodik.top',
    'kodik.me',
    'kodik.pw',
    'kodikplayer.com',
    'kodik-storage.com',
    'gencit.info',
    'arcchid.link',
    'aniqit.com',
    'anivod.com',
    'alloha.tv',
    'stravers.live',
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
    'voidboost.',
    'ashdi.vip',
    'cdnmovies'
  ];

  const KODIK_URL_REGEX =
    /(kodik|kodikplayer|kodik-storage|gencit\.info|arcchid\.link|aniqit\.com|anivod\.com|\/tvb\/|\/seria\/\d+|\/serial\/\d+|\/video\/\d+\/[a-z0-9]{8,}|\/uv\/\d+)/i;

  const JUNK_IFRAME_REGEX =
    /\/protected\/|fragment|comment|disqus|mc\.yandex|googletagmanager|doubleclick|vk\.com\/(rtrg|widget)|facebook\.com|t\.me\/|telegram|banner|reklama|teaser|promo|counter|metrica|captcha/i;

  let els = {};
  let hlsInstance = null;
  let vkPlayer = null;
  let vkReady = false;
  let vkCurrentTime = 0;
  let vkDuration = 0;
  let vkIsPlaying = false;
  let vkPendingCommand = null;

  // Kodik postMessage авто-синхронизация
  let activeIframeEl = null;
  let kodikActive = false;
  let kodikConfirmed = false;
  let kodikLoaded = false;
  let kodikStarted = false;
  let kodikInAd = false;
  let kodikCurrentTime = 0;
  let kodikDuration = 0;
  let kodikIsPlaying = false;
  let kodikPendingCommand = null;
  let kodikAutoplayHintShown = false;

  // Отмена зависшего запроса к парсеру
  let activeResolveController = null;

  // Защита от эхо-перезаписи при программном seek на HLS/Kodik
  let pendingProgrammaticSeekTarget = null;
  let pendingProgrammaticSeekUntil = 0;
  let pendingInitialSeek = null;

  // Локальный файл с устройства
  let localObjectUrl = null;
  let localFileName = '';

  let currentDescriptor = null;
  let programmaticDepth = 0;
  let bufferingTimer = null;
  let lastTimeEmit = 0;

  // Виртуальный синхронный таймер для обычных iframe и внешних сайтов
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
    onKodikFirstStart: function () {},
    onBufferingChange: function () {},
    onTimeUpdate: function () {},
    onEnded: function () {},
    onTimerToggle: function () {},
    onTimerReset: function () {}
  };

  function isLikelyKodikUrl(url) {
    return KODIK_URL_REGEX.test(String(url || ''));
  }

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
      iframeTimerVal: document.getElementById('dw-iframe-timer'),
      sourceBar: document.getElementById('dw-source-bar'),
      localFileInput: document.getElementById('dw-local-file-input')
    };
  }

  function runProgrammatic(fn, lockMs) {
    const hold = typeof lockMs === 'number' ? Math.max(450, lockMs) : 1200;
    programmaticDepth += 1;
    try {
      return fn();
    } finally {
      setTimeout(function () {
        programmaticDepth = Math.max(0, programmaticDepth - 1);
      }, hold);
    }
  }

  function isProgrammatic() {
    return programmaticDepth > 0;
  }

  // ------------------------------------------------------------------------
  // 1. Парсер ссылок + интеграция с Cloudflare Worker (/extract)
  // ------------------------------------------------------------------------
  function normalizeInputUrl(raw) {
    let str = String(raw || '').trim();
    if (!str) return '';

    if (str.startsWith('local://')) return str;

    const iframeMatch = str.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch && iframeMatch[1]) {
      str = iframeMatch[1].trim();
    } else if (/\s/.test(str)) {
      const urlMatch = str.match(/(?:https?:)?\/\/[^\s"'<>]+/i);
      if (urlMatch && urlMatch[0]) {
        str = urlMatch[0].trim();
      }
    }

    str = str.replace(/^["'<>]+|["'<>]+$/g, '').trim();
    if (!str) return '';

    if (str.startsWith('//')) {
      str = 'https:' + str;
    } else if (!/^https?:\/\//i.test(str)) {
      str = 'https://' + str;
    }
    return str;
  }

  function extractDomainTitle(urlObj) {
    const host = (urlObj.hostname || '').replace(/^www\./i, '');
    const pathPart = (urlObj.pathname || '').split('/').filter(Boolean).pop();
    if (pathPart && pathPart.length > 2 && pathPart.length < 48) {
      try {
        return decodeURIComponent(pathPart).replace(/[-_]+/g, ' ');
      } catch (_) {
        return pathPart;
      }
    }
    return host || 'Видео';
  }

  function parseVkDirect(urlStr, urlObj) {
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
    const hash = urlObj.searchParams.get('hash') || '';

    if (urlObj.pathname.includes('video_ext.php')) {
      oid = urlObj.searchParams.get('oid');
      id = urlObj.searchParams.get('id');
    }

    if (!oid || !id) {
      const m = urlStr.match(/(?:video|clip)(-?\d+)_(\d+)/i);
      if (m) {
        oid = m[1];
        id = m[2];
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
      url: embedUrl,
      rawUrl: urlStr,
      hasHash: Boolean(hash),
      badge: 'VK Видео',
      label: 'VK Видео',
      title: 'VK Видео (' + oid + '_' + id + ')'
    };
  }

  function parseYouTubeOrRutube(urlStr, urlObj) {
    const host = (urlObj.hostname || '').toLowerCase();

    if (host.includes('youtube.com') || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = urlObj.pathname.replace(/^\//, '').split('/')[0];
      } else if (urlObj.pathname.startsWith('/embed/') || urlObj.pathname.startsWith('/shorts/')) {
        videoId = urlObj.pathname.split('/')[2] || '';
      } else {
        videoId = urlObj.searchParams.get('v') || '';
      }
      if (videoId) {
        return {
          type: 'iframe',
          url: 'https://www.youtube.com/embed/' + encodeURIComponent(videoId) + '?rel=0&playsinline=1',
          rawUrl: urlStr,
          badge: 'YouTube',
          label: 'YouTube',
          title: 'YouTube (' + videoId + ')'
        };
      }
    }

    if (host.includes('rutube.ru')) {
      const rt = urlObj.pathname.match(/\/(?:video|play\/embed)\/([a-zA-Z0-9]+)/);
      if (rt && rt[1]) {
        return {
          type: 'iframe',
          url: 'https://rutube.ru/play/embed/' + rt[1],
          rawUrl: urlStr,
          badge: 'RuTube',
          label: 'RuTube',
          title: 'RuTube Видео'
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
        url: '',
        rawUrl: '',
        badge: 'Ожидание',
        label: 'Ожидание',
        title: 'Видео не выбрано',
        needsExtract: false
      };
    }

    if (normalized.startsWith('local://')) {
      const fname = normalized.replace('local://', '') || 'Локальный файл';
      return {
        type: 'local-wait',
        url: normalized,
        rawUrl: normalized,
        badge: 'Локальный файл',
        label: 'Локальный файл',
        title: customTitle || '📁 ' + fname,
        needsExtract: false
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

    // 1. VK Видео (если уже с hash — запускаем сразу, если без hash — сначала пробуем через Worker)
    const vkInfo = parseVkDirect(normalized, urlObj);
    if (vkInfo) {
      vkInfo.title = customTitle || vkInfo.title;
      vkInfo.needsExtract = !vkInfo.hasHash;
      return vkInfo;
    }

    // 2. Прямые HLS (.m3u8)
    if (
      lowerPath.includes('.m3u8') ||
      lowerUrl.includes('.m3u8?') ||
      lowerUrl.includes('format=m3u8') ||
      lowerUrl.includes('/hls/')
    ) {
      return {
        type: 'hls',
        url: normalized,
        rawUrl: normalized,
        badge: 'HLS .m3u8',
        label: 'HLS поток',
        title: customTitle || extractDomainTitle(urlObj),
        needsExtract: false
      };
    }

    // 3. Прямые MP4 / WebM
    if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(lowerPath) || /\.(mp4|webm)(\?|&|$)/i.test(lowerUrl)) {
      return {
        type: 'native',
        url: normalized,
        rawUrl: normalized,
        badge: lowerPath.includes('.webm') ? 'WebM' : 'MP4',
        label: 'Прямое видео',
        title: customTitle || extractDomainTitle(urlObj),
        needsExtract: false
      };
    }

    // 4. YouTube / RuTube
    const ytRt = parseYouTubeOrRutube(normalized, urlObj);
    if (ytRt) {
      ytRt.title = customTitle || ytRt.title;
      ytRt.needsExtract = false;
      return ytRt;
    }

    // 5. Уже прямая ссылка на балансер / embed-плеер
    const isDirectEmbed =
      DIRECT_EMBED_HINTS.some(function (h) {
        return lowerUrl.includes(h);
      }) ||
      /\/(embed|player|iframe|videoembed|tvb|seria)\//i.test(lowerPath) ||
      host.startsWith('player.') ||
      host.startsWith('embed.');

    if (isDirectEmbed) {
      return {
        type: 'iframe',
        url: normalized,
        rawUrl: normalized,
        badge: 'Плеер · ' + host,
        label: host,
        title: customTitle || host,
        needsExtract: false
      };
    }

    // 6. Любая веб-страница сайта -> прогоняем через Cloudflare Worker (/extract)
    return {
      type: 'external',
      url: normalized,
      rawUrl: normalized,
      badge: 'Внешний сайт',
      label: host,
      title: customTitle || host,
      needsExtract: true
    };
  }

  function isJunkIframe(iframeUrl, pageUrl) {
    if (!iframeUrl) return true;
    if (JUNK_IFRAME_REGEX.test(iframeUrl)) return true;

    try {
      const iObj = new URL(iframeUrl);
      const pObj = new URL(pageUrl);
      const iHost = iObj.hostname.replace(/^www\./i, '').toLowerCase();
      const pHost = pObj.hostname.replace(/^www\./i, '').toLowerCase();
      const iPath = iObj.pathname.toLowerCase();

      // Если iframe с того же домена, что и страница, но не похож на плеер — это виджет/комменты
      if (iHost === pHost && !/(player|embed|video|stream|watch|frame)/i.test(iPath)) {
        return true;
      }
    } catch (_) {}

    return false;
  }

  function labelIframePlayer(iframeUrl, idx) {
    let host = 'Плеер';
    try {
      host = new URL(iframeUrl).hostname.replace(/^www\./i, '');
    } catch (_) {}

    const lower = iframeUrl.toLowerCase();
    if (isLikelyKodikUrl(lower)) {
      return 'Плеер ' + (idx + 1) + ' · Kodik';
    }
    if (lower.includes('alloha') || lower.includes('stravers.live')) {
      return 'Плеер ' + (idx + 1) + ' · ' + host.split('.')[0];
    }
    if (lower.includes('sibnet')) {
      return 'Плеер ' + (idx + 1) + ' · Sibnet';
    }
    return 'Плеер ' + (idx + 1) + ' · ' + host;
  }

  function abortResolve() {
    if (activeResolveController) {
      try {
        activeResolveController.abort();
      } catch (_) {}
      activeResolveController = null;
    }
  }

  function extractSourcesFromHtml(html, pageUrl, customTitle, fallbackParsed) {
    const text = String(html || '');
    const sources = [];
    const seen = new Set();

    function addUrl(url) {
      let clean = String(url || '').replace(/\\\//g, '/').replace(/&amp;/g, '&').trim();
      if (!clean || clean.startsWith('javascript:') || clean.startsWith('about:')) return '';
      if (clean.startsWith('//')) clean = 'https:' + clean;
      else if (clean.startsWith('/')) {
        try {
          clean = new URL(clean, pageUrl).href;
        } catch (_) {
          return '';
        }
      }
      if (!/^https?:\/\//i.test(clean)) return '';
      return clean;
    }

    // 1. VK embed с hash
    const vkMatch = text.match(/https?:\/\/(?:www\.)?vk(?:video)?\.(?:com|ru)\/video_ext\.php\?[^"'\\s<>]+/i);
    if (vkMatch && vkMatch[0]) {
      const vkUrl = addUrl(vkMatch[0]);
      if (vkUrl && !seen.has(vkUrl)) {
        seen.add(vkUrl);
        sources.push({ type: 'vk', url: vkUrl, label: 'VK Видео', badge: 'VK Видео' });
      }
    }

    // 2. Все iframe (src / data-src)
    const foundIframes = [];
    const iframeRe = /<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/gi;
    let m = null;
    while ((m = iframeRe.exec(text)) !== null) {
      const u = addUrl(m[1]);
      if (u && !seen.has(u) && !isJunkIframe(u, pageUrl)) {
        seen.add(u);
        foundIframes.push(u);
      }
    }

    // Дополнительно ищем зашитые в скрипты ссылки Kodik / балансеров
    const scriptKodikRe = /((?:https?:)?\/\/[a-z0-9.-]+\/(?:seria|serial|video|uv|tvb|embed)\/[^"'\\s<>]+)/gi;
    while ((m = scriptKodikRe.exec(text)) !== null) {
      const u = addUrl(m[1]);
      if (u && !seen.has(u) && !isJunkIframe(u, pageUrl)) {
        seen.add(u);
        foundIframes.push(u);
      }
    }

    foundIframes.sort(function (a, b) {
      return (isLikelyKodikUrl(b) ? 1 : 0) - (isLikelyKodikUrl(a) ? 1 : 0);
    });

    foundIframes.forEach(function (ifr, idx) {
      const label = labelIframePlayer(ifr, idx);
      sources.push({ type: 'iframe', url: ifr, label: label, badge: label });
    });

    // 3. Прямые .m3u8 / .mp4
    const mediaRe = /https?:\/\/[^"'\\s<>]+\.(?:m3u8|mp4)(?:\?[^"'\\s<>]*)?/gi;
    while ((m = mediaRe.exec(text)) !== null) {
      const u = addUrl(m[0]);
      if (!u || seen.has(u) || JUNK_IFRAME_REGEX.test(u)) continue;
      seen.add(u);
      const isHls = u.toLowerCase().includes('.m3u8');
      sources.push({
        type: isHls ? 'hls' : 'native',
        url: u,
        label: isHls ? 'HLS Auto' : 'MP4 Auto',
        badge: isHls ? 'HLS' : 'MP4'
      });
    }

    let pageTitle = '';
    const titleMatch = text.match(/<title[^>]*>([^<]{2,120})<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      pageTitle = titleMatch[1].replace(/\s+/g, ' ').trim();
    }

    return {
      rawUrl: fallbackParsed.rawUrl,
      title: customTitle || pageTitle || fallbackParsed.title,
      sources: sources.slice(0, 8)
    };
  }

  function fetchTextWithTimeout(url, ms) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = ctrl
      ? setTimeout(function () {
          try { ctrl.abort(); } catch (_) {}
        }, ms)
      : null;
    return fetch(url, { method: 'GET', mode: 'cors', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        if (tid) clearTimeout(tid);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .catch(function (err) {
        if (tid) clearTimeout(tid);
        throw err;
      });
  }

  function resolveViaClientProxy(rawInput, customTitle) {
    const parsed = parseUrl(rawInput, customTitle);
    if (!parsed || !parsed.needsExtract) {
      return Promise.resolve({ failed: true, rawUrl: rawInput, title: customTitle || '', sources: [] });
    }

    const encoded = encodeURIComponent(parsed.rawUrl);
    const proxies = [
      'https://api.codetabs.com/v1/proxy?quest=' + encoded,
      'https://api.allorigins.win/raw?url=' + encoded
    ];

    function tryNext(idx) {
      if (idx >= proxies.length) {
        return Promise.resolve({
          failed: true,
          rawUrl: parsed.rawUrl,
          title: parsed.title,
          sources: []
        });
      }
      return fetchTextWithTimeout(proxies[idx], 7000)
        .then(function (html) {
          const extracted = extractSourcesFromHtml(html, parsed.rawUrl, customTitle, parsed);
          if (extracted.sources && extracted.sources.length) {
            return extracted;
          }
          return tryNext(idx + 1);
        })
        .catch(function () {
          return tryNext(idx + 1);
        });
    }

    return tryNext(0);
  }

  function resolveUrl(rawInput, customTitle, options) {
    const opts = options || {};
    const parsed = parseUrl(rawInput, customTitle);
    if (!parsed) {
      return Promise.resolve(null);
    }

    const parserBase = String(DW.PARSER_URL || '').replace(/\/+$/, '');

    // Если ссылка прямая (mp4/m3u8/youtube/embed/local) или Worker не настроен — отдаём сразу
    if (!parsed.needsExtract || !parserBase) {
      return Promise.resolve({
        rawUrl: parsed.rawUrl,
        title: parsed.title,
        sources:
          parsed.type === 'empty'
            ? []
            : [
                {
                  type: parsed.type,
                  url: parsed.url,
                  label: parsed.label,
                  badge: parsed.badge
                }
              ]
      });
    }

    // Отменяем предыдущий зависший запрос к парсеру, если он ещё висел
    abortResolve();

    const endpoint = parserBase + '/extract?url=' + encodeURIComponent(parsed.rawUrl);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeResolveController = controller;
    let timedOut = false;
    const timeoutMs = Number(opts.timeoutMs) || 6500;
    const timeoutId = controller
      ? setTimeout(function () {
          timedOut = true;
          try {
            controller.abort();
          } catch (_) {}
        }, timeoutMs)
      : null;

    return fetch(endpoint, {
      method: 'GET',
      mode: 'cors',
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timeoutId) clearTimeout(timeoutId);
        if (activeResolveController === controller) activeResolveController = null;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.ok) {
          throw new Error((data && data.error) || 'Парсер не нашёл видео на странице');
        }

        const sources = [];

        // 1. Прямые видео (.m3u8 / .mp4) — прогоняем через /proxy воркера, чтобы не было 403/CORS
        if (Array.isArray(data.videos)) {
          data.videos.forEach(function (v) {
            if (!v || (!v.proxyUrl && !v.url)) return;
            const isHls = v.type === 'hls';
            const q = v.quality || 'Auto';
            sources.push({
              type: isHls ? 'hls' : 'native',
              url: v.proxyUrl || v.url,
              label: (isHls ? 'HLS ' : 'MP4 ') + q,
              badge: (isHls ? 'HLS ' : 'MP4 ') + q
            });
          });
        }

        // 2. VK embed с вытащенным hash
        if (data.vkEmbed) {
          sources.push({
            type: 'vk',
            url: data.vkEmbed,
            label: 'VK Видео',
            badge: 'VK Видео'
          });
        }

        // 3. Встроенные балансеры — Kodik ставим первым для автосинхронизации
        if (Array.isArray(data.iframes)) {
          const cleanIframes = data.iframes
            .filter(function (ifr) {
              return !isJunkIframe(ifr, data.sourceUrl || parsed.rawUrl);
            })
            .sort(function (a, b) {
              return (isLikelyKodikUrl(b) ? 1 : 0) - (isLikelyKodikUrl(a) ? 1 : 0);
            });

          cleanIframes.forEach(function (ifr, idx) {
            const label = labelIframePlayer(ifr, idx);
            sources.push({
              type: 'iframe',
              url: ifr,
              label: label,
              badge: label
            });
          });
        }

        const resolvedTitle = customTitle || data.title || parsed.title;

        // Если парсер ничего не нашёл — оставляем аккуратный fallback
        if (!sources.length) {
          sources.push({
            type: parsed.type === 'vk' ? 'vk' : 'external',
            url: parsed.url,
            label: parsed.label,
            badge: parsed.badge
          });
        }

        return {
          rawUrl: parsed.rawUrl,
          title: resolvedTitle,
          sources: sources.slice(0, 8)
        };
      })
      .catch(function (err) {
        if (timeoutId) clearTimeout(timeoutId);
        if (activeResolveController === controller) activeResolveController = null;

        // Если запрос отменён новым запуском видео — молча выходим без ошибки
        if (!timedOut && err && err.name === 'AbortError') {
          return { aborted: true, rawUrl: parsed.rawUrl, title: parsed.title, sources: [] };
        }

        let reason = 'не удалось разобрать страницу';
        if (timedOut) {
          reason = 'workers.dev не ответил (в РФ часто нужен VPN)';
        } else if (err && /failed to fetch|networkerror/i.test(String(err.message || err))) {
          reason = 'нет доступа к workers.dev (в РФ нужен VPN)';
        } else if (parsed.type === 'vk' && !parsed.hasHash) {
          reason = 'ссылка VK без hash — скопируйте «Код для вставки» (iframe) из VK';
        } else if (err && err.message) {
          reason = err.message;
        }
        if (!opts.silent) {
          DW.utils.toast('Парсер: ' + reason, 'error');
        }
        return {
          failed: true,
          networkBlocked: Boolean(timedOut || (err && /failed to fetch|networkerror/i.test(String(err.message || err)))),
          errorReason: reason,
          rawUrl: parsed.rawUrl,
          title: parsed.title,
          sources: []
        };
      });
  }

  // ------------------------------------------------------------------------
  // 2. Переключатель источников (Плеер 1 / Плеер 2 / 1080p / 720p)
  // ------------------------------------------------------------------------
  function renderSourceBar(sources, activeIndex) {
    if (!els.sourceBar) return;

    if (!Array.isArray(sources) || sources.length <= 1) {
      els.sourceBar.innerHTML = '';
      els.sourceBar.classList.add('hidden');
      return;
    }

    const fragment = document.createDocumentFragment();
    sources.forEach(function (src, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dw-source-pill' + (idx === activeIndex ? ' is-active' : '');
      btn.dataset.sourceIdx = String(idx);
      btn.textContent = src.label || 'Источник ' + (idx + 1);
      fragment.appendChild(btn);
    });

    els.sourceBar.innerHTML = '';
    els.sourceBar.appendChild(fragment);
    els.sourceBar.classList.remove('hidden');
  }

  // ------------------------------------------------------------------------
  // 3. Виртуальный синхронный таймер (для не-Kodik iframe и внешних сайтов)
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
  // 4. Очистка и переключение движков плеера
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

  function destroyActivePlayer(keepLocalBlob) {
    clearBufferingTimer();
    stopTimerLoop();
    timerState.isPlaying = false;
    timerState.baseTime = 0;

    if (!keepLocalBlob && localObjectUrl) {
      URL.revokeObjectURL(localObjectUrl);
      localObjectUrl = null;
      localFileName = '';
    }

    if (hlsInstance) {
      try {
        hlsInstance.destroy();
      } catch (_) {}
      hlsInstance = null;
    }

    if (els.video) {
      try {
        els.video.pause();
        els.video.removeAttribute('src');
        els.video.load();
        els.video.playbackRate = 1.0;
      } catch (_) {}
      els.video.classList.add('hidden');
    }

    vkPlayer = null;
    vkReady = false;
    vkCurrentTime = 0;
    vkDuration = 0;
    vkIsPlaying = false;
    vkPendingCommand = null;

    activeIframeEl = null;
    kodikActive = false;
    kodikConfirmed = false;
    kodikLoaded = false;
    kodikStarted = false;
    kodikInAd = false;
    kodikCurrentTime = 0;
    kodikDuration = 0;
    kodikIsPlaying = false;
    kodikPendingCommand = null;
    kodikAutoplayHintShown = false;
    pendingProgrammaticSeekTarget = null;
    pendingProgrammaticSeekUntil = 0;
    pendingInitialSeek = null;

    if (els.embedMount) {
      els.embedMount.innerHTML = '';
      els.embedMount.classList.add('hidden');
    }

    if (els.externalCard) els.externalCard.classList.add('hidden');
    if (els.empty) els.empty.classList.add('hidden');
    if (els.iframeTimerBar) els.iframeTimerBar.classList.add('hidden');
  }

  function initNativeOrHls(url, isHls) {
    const video = els.video;
    if (!video) return;

    video.classList.remove('hidden');
    video.playbackRate = 1.0;

    if (isHls) {
      if (typeof window.Hls !== 'undefined' && window.Hls.isSupported()) {
        hlsInstance = new window.Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
          maxBufferLength: 30
        });
        hlsInstance.loadSource(url);
        hlsInstance.attachMedia(video);

        hlsInstance.on(window.Hls.Events.ERROR, function (_, data) {
          if (!data || !data.fatal) return;
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
            hlsInstance.startLoad();
          } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
            hlsInstance.recoverMediaError();
          } else {
            DW.utils.toast('Поток HLS недоступен — попробуйте другой плеер выше', 'error');
            try {
              hlsInstance.destroy();
            } catch (_) {}
            hlsInstance = null;
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
      } else {
        DW.utils.toast('Браузер не поддерживает потоки .m3u8', 'error');
      }
    } else {
      video.src = url;
    }
  }

  function initVkPlayer(embedUrl) {
    if (!els.embedMount) return;
    els.embedMount.classList.remove('hidden');

    const iframe = document.createElement('iframe');
    iframe.id = 'dw-vk-iframe';
    iframe.src = embedUrl;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('frameborder', '0');

    els.embedMount.appendChild(iframe);
    activeIframeEl = iframe;

    iframe.addEventListener('load', function () {
      if (typeof window.VK === 'undefined' || !window.VK.VideoPlayer) {
        if (els.iframeTimerBar) els.iframeTimerBar.classList.remove('hidden');
        return;
      }

      try {
        vkPlayer = window.VK.VideoPlayer(iframe);
      } catch (_) {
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
          if (typeof cmd.seek === 'number') DW.player.seek(cmd.seek, true);
          if (cmd.play === true) DW.player.play(true);
          else if (cmd.play === false) DW.player.pause(true);
        }
      });

      vkPlayer.on('started', function (state) {
        vkReady = true;
        vkIsPlaying = true;
        DW.state.isPlaying = true;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        clearBufferingTimer();
        if (!isProgrammatic()) handlers.onPlay(vkCurrentTime);
      });

      vkPlayer.on('resumed', function (state) {
        vkIsPlaying = true;
        DW.state.isPlaying = true;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        clearBufferingTimer();
        if (!isProgrammatic()) handlers.onPlay(vkCurrentTime);
      });

      vkPlayer.on('paused', function (state) {
        vkIsPlaying = false;
        DW.state.isPlaying = false;
        if (state && typeof state.time === 'number') vkCurrentTime = state.time;
        if (!isProgrammatic()) handlers.onPause(vkCurrentTime);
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
        if (!isProgrammatic() && Math.abs(vkCurrentTime - prevTime) > 1.8 && prevTime > 0) {
          handlers.onSeek(vkCurrentTime, vkIsPlaying);
        }
      });

      vkPlayer.on('ended', function () {
        vkIsPlaying = false;
        DW.state.isPlaying = false;
        handlers.onEnded();
      });
    });
  }

  function flushKodikPendingCommand() {
    if (!kodikPendingCommand || !activeIframeEl || !activeIframeEl.contentWindow) return;
    const cmd = kodikPendingCommand;
    kodikPendingCommand = null;
    runProgrammatic(function () {
      if (typeof cmd.seek === 'number' && isFinite(cmd.seek)) {
        pendingProgrammaticSeekTarget = cmd.seek;
        pendingProgrammaticSeekUntil = Date.now() + 3000;
        kodikCurrentTime = cmd.seek;
        sendKodikCommand({ method: 'seek', seconds: Math.floor(cmd.seek) });
      }
      if (cmd.play === true) {
        kodikIsPlaying = true;
        sendKodikCommand({ method: 'play' });
      } else if (cmd.play === false) {
        kodikIsPlaying = false;
        sendKodikCommand({ method: 'pause' });
      }
    }, 1500);
  }

  function initIframePlayer(embedUrl) {
    if (!els.embedMount) return;
    els.embedMount.classList.remove('hidden');

    const isKodik = isLikelyKodikUrl(embedUrl);

    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
    els.embedMount.appendChild(iframe);
    activeIframeEl = iframe;

    if (isKodik) {
      kodikActive = true;
      kodikConfirmed = false;
      kodikLoaded = false;
      kodikStarted = false;
      kodikInAd = false;
      kodikPendingCommand = null;
      kodikAutoplayHintShown = false;

      if (els.typeBadge) els.typeBadge.textContent = 'Kodik Синхро';
      if (els.iframeTimerBar) els.iframeTimerBar.classList.add('hidden');
      stopTimerLoop();

      iframe.addEventListener('load', function () {
        kodikLoaded = true;
        if (kodikPendingCommand) {
          setTimeout(flushKodikPendingCommand, 350);
        }
        const isLocalProto =
          window.location.protocol === 'file:' || window.location.protocol === 'content:';
        if (isLocalProto) {
          setTimeout(function () {
            if (DW.state.playerType === 'iframe' && kodikActive && !kodikConfirmed) {
              DW.utils.toast('Kodik может не синкаться из локального file:// — лучше через APK/HTTPS');
            }
          }, 3500);
        }
      });
    } else {
      if (els.iframeTimerBar) {
        els.iframeTimerBar.classList.remove('hidden');
      }
      setTimerState(false, 0);
    }
  }

  function initExternalCard(rawUrl, title, isLocalPrompt) {
    if (!els.externalCard) return;
    els.externalCard.classList.remove('hidden');

    if (els.externalTitle) {
      els.externalTitle.textContent = isLocalPrompt
        ? 'Партнёр смотрит локальный файл'
        : title || 'Внешний сайт';
    }
    if (els.externalUrl) {
      els.externalUrl.textContent = isLocalPrompt
        ? 'Выберите файл: ' + title
        : rawUrl;
    }

    if (els.extOpenLink) {
      if (isLocalPrompt) {
        els.extOpenLink.href = '#';
        els.extOpenLink.textContent = '📁 Выбрать файл с устройства';
        els.extOpenLink.dataset.localTrigger = 'true';
      } else {
        els.extOpenLink.href = rawUrl;
        els.extOpenLink.textContent = 'Открыть сайт в браузере ↗';
        els.extOpenLink.dataset.localTrigger = 'false';
      }
    }

    setTimerState(false, 0);
  }

  // ------------------------------------------------------------------------
  // 5. Kodik postMessage слушатель (авто-синхронизация балансера Kodik/gencit)
  // ------------------------------------------------------------------------
  function sendKodikCommand(valueObj) {
    if (!activeIframeEl || !activeIframeEl.contentWindow) return;
    try {
      activeIframeEl.contentWindow.postMessage(
        {
          key: 'kodik_player_api',
          value: valueObj
        },
        '*'
      );
    } catch (_) {}
  }

  function parseKodikSeconds(val) {
    if (typeof val === 'number') return val;
    if (typeof val === 'string' && val.trim() !== '') return Number(val);
    if (val && typeof val === 'object') {
      if (val.time !== undefined) return Number(val.time);
      if (val.seconds !== undefined) return Number(val.seconds);
    }
    return NaN;
  }

  function normalizeIframeMessage(rawData, fromActiveFrame) {
    let data = rawData;
    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          data = JSON.parse(trimmed);
        } catch (_) {
          return null;
        }
      } else {
        return null;
      }
    }

    if (!data || typeof data !== 'object') return null;

    if (typeof data.key === 'string' && data.key.startsWith('kodik_player_')) {
      return { key: data.key, value: data.value };
    }

    if (!fromActiveFrame) return null;

    const evName = String(data.event || data.type || data.action || '').toLowerCase();
    if (!evName) return null;

    if (evName === 'play' || evName === 'started' || evName === 'video_started') {
      return { key: 'kodik_player_play', value: data.time || data.seconds || data.value };
    }
    if (evName === 'pause' || evName === 'paused') {
      return { key: 'kodik_player_pause', value: data.time || data.seconds || data.value };
    }
    if (evName === 'time' || evName === 'timeupdate' || evName === 'time_update') {
      return { key: 'kodik_player_time_update', value: data.time !== undefined ? data.time : data.value };
    }
    if (evName === 'seek' || evName === 'seeked') {
      return { key: 'kodik_player_seek', value: data.time !== undefined ? data.time : data.value };
    }
    if (evName === 'duration' || evName === 'duration_update') {
      return { key: 'kodik_player_duration_update', value: data.duration !== undefined ? data.duration : data.value };
    }
    if (evName === 'end' || evName === 'ended' || evName === 'finish') {
      return { key: 'kodik_player_video_ended', value: null };
    }
    return null;
  }

  function bindKodikListener() {
    DW._iframeMsgLog = [];

    window.addEventListener('message', function (event) {
      if (DW.state.playerType !== 'iframe') return;

      const fromActiveFrame = Boolean(
        activeIframeEl && activeIframeEl.contentWindow && event.source === activeIframeEl.contentWindow
      );

      if (fromActiveFrame && event.data) {
        DW._iframeMsgLog.push(event.data);
        if (DW._iframeMsgLog.length > 10) DW._iframeMsgLog.shift();
      }

      const norm = normalizeIframeMessage(event && event.data, fromActiveFrame);
      if (!norm) return;

      const data = norm;

      if (!kodikConfirmed) {
        kodikActive = true;
        kodikConfirmed = true;
        kodikLoaded = true;
        if (els.typeBadge) els.typeBadge.textContent = 'Kodik Авто-Синхро';
        if (els.iframeTimerBar) els.iframeTimerBar.classList.add('hidden');
        stopTimerLoop();
        DW.utils.toast('Автосинхронизация Kodik активна', 'success');
      }

      const key = data.key;
      const val = data.value;

      if (key === 'kodik_player_ad_started' || key === 'kodik_player_ad_start') {
        kodikInAd = true;
        return;
      }

      if (
        key === 'kodik_player_ad_ended' ||
        key === 'kodik_player_ad_end' ||
        key === 'kodik_player_ad_complete'
      ) {
        kodikInAd = false;
        return;
      }

      if (key === 'kodik_player_play' || key === 'kodik_player_video_started') {
        kodikInAd = false;
        kodikIsPlaying = true;
        DW.state.isPlaying = true;

        if (!kodikStarted) {
          kodikStarted = true;
          kodikPendingCommand = null;
          if (!isProgrammatic()) {
            const handledBySync = handlers.onKodikFirstStart(kodikCurrentTime);
            if (!handledBySync) {
              handlers.onPlay(kodikCurrentTime);
            }
          }
          return;
        }

        if (!isProgrammatic()) {
          handlers.onPlay(kodikCurrentTime);
        }
      } else if (key === 'kodik_player_pause') {
        kodikIsPlaying = false;
        DW.state.isPlaying = false;
        if (!kodikInAd && !isProgrammatic()) {
          handlers.onPause(kodikCurrentTime);
        }
      } else if (key === 'kodik_player_time_update') {
        const sec = parseKodikSeconds(val);
        if (!isNaN(sec)) {
          const prev = kodikCurrentTime;
          kodikCurrentTime = sec;
          DW.state.currentTime = sec;

          const matchesPending =
            pendingProgrammaticSeekTarget !== null &&
            Date.now() < pendingProgrammaticSeekUntil &&
            Math.abs(sec - pendingProgrammaticSeekTarget) < 3.5;

          if (matchesPending) {
            pendingProgrammaticSeekTarget = null;
            pendingProgrammaticSeekUntil = 0;
          } else if (!kodikInAd && kodikStarted && !isProgrammatic() && prev > 0 && Math.abs(sec - prev) > 2.5) {
            handlers.onSeek(sec, kodikIsPlaying);
          }

          const now = Date.now();
          if (now - lastTimeEmit > 500) {
            lastTimeEmit = now;
            handlers.onTimeUpdate(sec, kodikDuration);
          }
        }
      } else if (key === 'kodik_player_seek') {
        const sec = parseKodikSeconds(val);
        if (!isNaN(sec)) {
          kodikCurrentTime = sec;
          DW.state.currentTime = sec;

          const matchesPending =
            pendingProgrammaticSeekTarget !== null &&
            Date.now() < pendingProgrammaticSeekUntil &&
            Math.abs(sec - pendingProgrammaticSeekTarget) < 3.5;

          if (matchesPending) {
            pendingProgrammaticSeekTarget = null;
            pendingProgrammaticSeekUntil = 0;
            return;
          }

          if (!kodikInAd && !isProgrammatic()) {
            handlers.onSeek(sec, kodikIsPlaying);
          }
        }
      } else if (key === 'kodik_player_duration_update') {
        const dur = parseKodikSeconds(val);
        if (!isNaN(dur)) {
          kodikDuration = dur;
          DW.state.duration = dur;
        }
      } else if (key === 'kodik_player_video_ended') {
        kodikIsPlaying = false;
        DW.state.isPlaying = false;
        handlers.onEnded();
      }
    });
  }

  // ------------------------------------------------------------------------
  // 6. Слушатели нативного <video> и кнопок таймера
  // ------------------------------------------------------------------------
  function scheduleLocalBuffering(active) {
    if (active) {
      if (bufferingTimer || DW.state.isLocalBuffering) return;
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
      if (!isProgrammatic()) handlers.onPlay(video.currentTime || 0);
    });

    video.addEventListener('pause', function () {
      DW.state.isPlaying = false;
      if (video.ended) return;
      if (!isProgrammatic()) handlers.onPause(video.currentTime || 0);
    });

    video.addEventListener('seeked', function () {
      const cur = video.currentTime || 0;
      DW.state.currentTime = cur;
      const matchesPending =
        pendingProgrammaticSeekTarget !== null &&
        Date.now() < pendingProgrammaticSeekUntil &&
        Math.abs(cur - pendingProgrammaticSeekTarget) < 2.5;
      if (matchesPending) {
        pendingProgrammaticSeekTarget = null;
        pendingProgrammaticSeekUntil = 0;
        return;
      }
      if (!isProgrammatic()) handlers.onSeek(cur, !video.paused);
    });

    video.addEventListener('waiting', function () {
      if (!video.paused && !video.ended) scheduleLocalBuffering(true);
    });

    video.addEventListener('stalled', function () {
      if (!video.paused && !video.ended) scheduleLocalBuffering(true);
    });

    video.addEventListener('playing', function () {
      scheduleLocalBuffering(false);
    });

    video.addEventListener('canplay', function () {
      scheduleLocalBuffering(false);
    });

    video.addEventListener('loadedmetadata', function () {
      const dur = Number(video.duration) || 0;
      DW.state.duration = dur;
      if (pendingInitialSeek !== null && isFinite(pendingInitialSeek)) {
        const target = dur > 1 ? Math.min(pendingInitialSeek, Math.max(0, dur - 0.5)) : pendingInitialSeek;
        pendingInitialSeek = null;
        runProgrammatic(function () {
          pendingProgrammaticSeekTarget = target;
          pendingProgrammaticSeekUntil = Date.now() + 3000;
          try {
            video.currentTime = target;
          } catch (_) {}
        }, 1400);
      }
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
      DW.utils.toast('Видео не загрузилось — попробуйте другой плеер или файл', 'error');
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
    if (els.extOpenLink) {
      els.extOpenLink.addEventListener('click', function (event) {
        if (els.extOpenLink.dataset.localTrigger === 'true') {
          event.preventDefault();
          if (els.localFileInput) els.localFileInput.click();
        }
      });
    }
  }

  // ------------------------------------------------------------------------
  // 7. Публичный API DW.player
  // ------------------------------------------------------------------------
  DW.player = {
    init: function () {
      cacheDom();
      bindNativeVideoEvents();
      bindTimerButtons();
      bindKodikListener();
    },

    setHandlers: function (map) {
      handlers = Object.assign({}, handlers, map || {});
    },

    parseUrl: parseUrl,
    resolveUrl: resolveUrl,
    resolveViaClientProxy: resolveViaClientProxy,
    abortResolve: abortResolve,

    loadResolved: function (rawUrl, title, sources, activeIndex) {
      const list = Array.isArray(sources) ? sources : [];
      const safeIdx = Math.max(0, Math.min(list.length - 1, Number(activeIndex) || 0));
      const active = list[safeIdx] || {
        type: 'empty',
        url: '',
        badge: 'Ожидание',
        label: 'Ожидание'
      };

      destroyActivePlayer(false);

      currentDescriptor = active;
      DW.state.sources = list;
      DW.state.activeSourceIndex = safeIdx;
      DW.state.playerType = active.type;
      DW.state.videoUrl = rawUrl || '';
      DW.state.videoTitle = title || active.label || 'Видео';
      DW.state.isPlaying = false;
      DW.state.currentTime = 0;
      DW.state.duration = 0;
      DW.state.playbackRate = 1.0;

      if (els.typeBadge) els.typeBadge.textContent = active.badge || 'Видео';
      if (els.nowPlayingTitle) els.nowPlayingTitle.textContent = DW.state.videoTitle;

      renderSourceBar(list, safeIdx);

      if (active.type === 'empty') {
        if (els.empty) els.empty.classList.remove('hidden');
      } else if (active.type === 'native' || active.type === 'hls') {
        initNativeOrHls(active.url, active.type === 'hls');
      } else if (active.type === 'vk') {
        initVkPlayer(active.url);
      } else if (active.type === 'iframe') {
        initIframePlayer(active.url);
      } else if (active.type === 'local-wait') {
        initExternalCard(rawUrl, DW.state.videoTitle, true);
      } else {
        initExternalCard(rawUrl, DW.state.videoTitle, false);
      }

      return active;
    },

    loadLocalFile: function (file) {
      if (!file) return null;
      destroyActivePlayer(false);

      localObjectUrl = URL.createObjectURL(file);
      localFileName = file.name || 'video.mp4';

      currentDescriptor = {
        type: 'native',
        url: localObjectUrl,
        badge: 'Локальный файл',
        label: localFileName
      };

      DW.state.sources = [];
      DW.state.activeSourceIndex = 0;
      DW.state.playerType = 'native';
      DW.state.videoUrl = 'local://' + localFileName;
      DW.state.videoTitle = '📁 ' + localFileName;
      DW.state.isPlaying = false;
      DW.state.currentTime = 0;
      DW.state.playbackRate = 1.0;

      if (els.typeBadge) els.typeBadge.textContent = 'Файл с устройства';
      if (els.nowPlayingTitle) els.nowPlayingTitle.textContent = DW.state.videoTitle;

      renderSourceBar([], 0);
      initNativeOrHls(localObjectUrl, false);

      return {
        rawUrl: DW.state.videoUrl,
        title: DW.state.videoTitle
      };
    },

    hasLocalFile: function () {
      return Boolean(localObjectUrl && DW.state.playerType === 'native');
    },

    play: function (asProgrammatic) {
      const exec = function () {
        const type = DW.state.playerType;
        if (type === 'native' || type === 'hls') {
          if (!els.video) return;
          const p = els.video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {
              DW.utils.toast('Нажмите на видео, чтобы разрешить воспроизведение');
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
        } else if (type === 'iframe' && kodikActive) {
          if (!kodikLoaded) {
            kodikPendingCommand = Object.assign({}, kodikPendingCommand, { play: true });
          } else {
            kodikIsPlaying = true;
            sendKodikCommand({ method: 'play' });
            if (!kodikStarted && !kodikAutoplayHintShown) {
              setTimeout(function () {
                if (DW.state.playerType === 'iframe' && kodikActive && !kodikStarted && !kodikAutoplayHintShown) {
                  kodikAutoplayHintShown = true;
                  DW.utils.toast('Нажмите ▶ в плеере Kodik — дальше синхро пойдёт само');
                }
              }, 1600);
            }
          }
        } else if (type === 'iframe' || type === 'external' || type === 'local-wait') {
          setTimerState(true, getTimerCurrentSeconds());
        }
      };
      return asProgrammatic ? runProgrammatic(exec, 1300) : exec();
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
        } else if (type === 'iframe' && kodikActive) {
          if (!kodikLoaded) {
            kodikPendingCommand = Object.assign({}, kodikPendingCommand, { play: false });
          } else {
            kodikIsPlaying = false;
            sendKodikCommand({ method: 'pause' });
          }
        } else if (type === 'iframe' || type === 'external' || type === 'local-wait') {
          setTimerState(false, getTimerCurrentSeconds());
        }
      };
      return asProgrammatic ? runProgrammatic(exec, 1300) : exec();
    },

    seek: function (seconds, asProgrammatic) {
      const target = Math.max(0, Number(seconds) || 0);
      const exec = function () {
        if (asProgrammatic) {
          pendingProgrammaticSeekTarget = target;
          pendingProgrammaticSeekUntil = Date.now() + 3000;
        }
        const type = DW.state.playerType;
        if (type === 'native' || type === 'hls') {
          if (els.video && isFinite(target)) {
            if (els.video.readyState < 1) {
              pendingInitialSeek = target;
            } else {
              pendingInitialSeek = null;
              try {
                els.video.currentTime = target;
              } catch (_) {}
            }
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
        } else if (type === 'iframe' && kodikActive) {
          kodikCurrentTime = target;
          if (!kodikLoaded) {
            kodikPendingCommand = Object.assign({}, kodikPendingCommand, { seek: target });
          } else {
            sendKodikCommand({ method: 'seek', seconds: Math.floor(target) });
          }
        } else if (type === 'iframe' || type === 'external' || type === 'local-wait') {
          setTimerState(timerState.isPlaying, target);
        }
        DW.state.currentTime = target;
      };
      return asProgrammatic ? runProgrammatic(exec, 1400) : exec();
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
      if (type === 'vk') return Number(vkCurrentTime) || 0;
      if (type === 'iframe' && kodikActive) return Number(kodikCurrentTime) || 0;
      if (type === 'iframe' || type === 'external' || type === 'local-wait') {
        return getTimerCurrentSeconds();
      }
      return 0;
    },

    getDuration: function () {
      const type = DW.state.playerType;
      if ((type === 'native' || type === 'hls') && els.video) {
        return Number(els.video.duration) || 0;
      }
      if (type === 'vk') return Number(vkDuration) || 0;
      if (type === 'iframe' && kodikActive) return Number(kodikDuration) || 0;
      return 0;
    },

    isPlaying: function () {
      const type = DW.state.playerType;
      if ((type === 'native' || type === 'hls') && els.video) {
        return !els.video.paused && !els.video.ended;
      }
      if (type === 'vk') return vkIsPlaying;
      if (type === 'iframe' && kodikActive) return kodikIsPlaying;
      if (type === 'iframe' || type === 'external' || type === 'local-wait') {
        return timerState.isPlaying;
      }
      return false;
    },

    supportsRate: function () {
      return DW.state.playerType === 'native' || DW.state.playerType === 'hls';
    },

    isControllable: function () {
      const t = DW.state.playerType;
      return t === 'native' || t === 'hls' || t === 'vk' || (t === 'iframe' && kodikActive);
    },

    isTimerMode: function () {
      const t = DW.state.playerType;
      return (t === 'iframe' && !kodikActive) || t === 'external' || t === 'local-wait';
    },

    isReadyForDrift: function () {
      const t = DW.state.playerType;
      if (t === 'native' || t === 'hls') {
        return Boolean(els.video && els.video.readyState >= 3 && !els.video.seeking);
      }
      if (t === 'vk') return Boolean(vkPlayer && vkReady);
      if (t === 'iframe' && kodikActive) {
        return Boolean(kodikConfirmed && kodikStarted && !kodikInAd);
      }
      return false;
    }
  };
})();