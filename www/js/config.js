/* ==========================================================================
   DuoWatch — Firebase Firestore Setup, Shared State, Profiles & IndexedDB
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  // ------------------------------------------------------------------------
  // 1. Firebase Configuration (Отдельная коллекция duowatch_rooms)
  // ------------------------------------------------------------------------
  const firebaseConfig = {
    apiKey: "AIzaSyB4rUBDRQ8VcjPapAzcAo-W1IKoCqgcwWA",
    authDomain: "mur-calendar.firebaseapp.com",
    projectId: "mur-calendar",
    storageBucket: "mur-calendar.firebasestorage.app",
    messagingSenderId: "1015823190163",
    appId: "1:1015823190163:web:2ce025f850310e5ee16566"
  };

  DW.ROOMS_COLLECTION = 'duowatch_rooms';
  DW.DEFAULT_ROOM_CODE = 'LOVE26';
DW.PARSER_URL = 'https://duowatch-parser.eninanton89.workers.dev';

  let firebaseApp = null;
  let db = null;

  try {
    if (typeof firebase === 'undefined') {
      throw new Error('Firebase SDK не загрузился. Проверьте подключение к сети.');
    }
    firebaseApp = firebase.apps && firebase.apps.length
      ? firebase.apps[0]
      : firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch (_) {
      // Игнорируем повторный вызов settings
    }
  } catch (err) {
    if (typeof DW.reportError === 'function') {
      DW.reportError('Ошибка инициализации Firebase: ' + (err.message || err));
    }
  }

  DW.firebaseApp = firebaseApp;
  DW.db = db;

  DW.getRoomRef = function (roomCode) {
    if (!DW.db) return null;
    const code = DW.utils.normalizeRoomCode(roomCode || DW.state.roomCode);
    return DW.db.collection(DW.ROOMS_COLLECTION).doc(code);
  };

  DW.serverTimestamp = function () {
    if (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue) {
      return firebase.firestore.FieldValue.serverTimestamp();
    }
    return Date.now();
  };

  // ------------------------------------------------------------------------
  // 2. Профили участников (Антон ⚡ и Кристина 🐾)
  // ------------------------------------------------------------------------
  DW.PROFILES = {
    anton: {
      id: 'anton',
      name: 'Антон',
      emoji: '⚡',
      label: 'Антон ⚡',
      partnerId: 'kristina',
      partnerName: 'Кристина',
      partnerEmoji: '🐾',
      defaultTheme: 'minimal-dark',
      defaultAccent: '#ef4444'
    },
    kristina: {
      id: 'kristina',
      name: 'Кристина',
      emoji: '🐾',
      label: 'Кристина 🐾',
      partnerId: 'anton',
      partnerName: 'Антон',
      partnerEmoji: '⚡',
      defaultTheme: 'cat-dark',
      defaultAccent: '#e06db5'
    }
  };

  DW.getProfile = function (id) {
    return DW.PROFILES[id || DW.state.profileId] || DW.PROFILES.anton;
  };

  // ------------------------------------------------------------------------
  // 3. Единое состояние приложения
  // ------------------------------------------------------------------------
  DW.state = {
    clientId: 'cli_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36),
    profileId: null,
    roomCode: DW.DEFAULT_ROOM_CODE,
    joined: false,
    activeTab: 'chat',
    unreadChat: 0,

    // Состояние плеера
    playerType: 'empty', // empty | vk | hls | native | iframe | external
    videoUrl: '',
    videoTitle: '',
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    playbackRate: 1.0,
    isLocalBuffering: false,
    remoteBufferingBy: null,
    partnerOnline: false,

    // Очередь серий, метаданные релиза и Центр активности
    playlist: [],
    animeMeta: null,
    activity: [],

    // Индивидуальные настройки текущего профиля
    settings: {
      theme: 'minimal-dark',
      accent: '#ef4444',
      iridescent: 'none',
      turbo: false,
      bgDim: 45,
      bgBlur: 0
    },
    hasCustomBg: false,
    bgObjectUrl: null
  };

  // ------------------------------------------------------------------------
  // 4. LocalStorage: Сессия и индивидуальные настройки профиля
  // ------------------------------------------------------------------------
  const SESSION_KEY = 'duowatch_session_v1';
  const PREFS_PREFIX = 'duowatch_prefs_v1_';

  DW.storage = {
    loadSession: function () {
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && DW.PROFILES[parsed.profileId]) {
          return {
            profileId: parsed.profileId,
            roomCode: DW.utils.normalizeRoomCode(parsed.roomCode || DW.DEFAULT_ROOM_CODE)
          };
        }
      } catch (_) {}
      return null;
    },

    saveSession: function (profileId, roomCode) {
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({
          profileId: profileId,
          roomCode: DW.utils.normalizeRoomCode(roomCode)
        }));
      } catch (_) {}
    },

    loadProfileSettings: function (profileId) {
      const profile = DW.PROFILES[profileId] || DW.PROFILES.anton;
      const defaults = {
        theme: profile.defaultTheme,
        accent: profile.defaultAccent || '#ef4444',
        iridescent: 'none',
        turbo: false,
        bgDim: 45,
        bgBlur: 0
      };
      try {
        const raw = localStorage.getItem(PREFS_PREFIX + profile.id);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        return Object.assign({}, defaults, parsed);
      } catch (_) {
        return defaults;
      }
    },

    saveProfileSettings: function (profileId, settings) {
      if (!profileId) return;
      try {
        localStorage.setItem(PREFS_PREFIX + profileId, JSON.stringify(settings));
      } catch (_) {}
    }
  };

  // ------------------------------------------------------------------------
  // 5. IndexedDB для хранения кастомных фонов (без лимита localStorage)
  // ------------------------------------------------------------------------
  const IDB_NAME = 'duowatch_assets_db';
  const IDB_VERSION = 1;
  const IDB_STORE = 'backgrounds';

  function openBgDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB недоступна в этом браузере'));
        return;
      }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = function (event) {
        const database = event.target.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Ошибка открытия IndexedDB'));
      };
    });
  }

  DW.bgStore = {
    save: function (profileId, blob) {
      return openBgDb().then(function (database) {
        return new Promise(function (resolve, reject) {
          const tx = database.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(blob, 'bg_' + profileId);
          tx.oncomplete = function () {
            database.close();
            resolve();
          };
          tx.onerror = function () {
            database.close();
            reject(tx.error || new Error('Не удалось сохранить фон'));
          };
        });
      });
    },

    load: function (profileId) {
      return openBgDb().then(function (database) {
        return new Promise(function (resolve, reject) {
          const tx = database.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get('bg_' + profileId);
          req.onsuccess = function () {
            database.close();
            resolve(req.result || null);
          };
          req.onerror = function () {
            database.close();
            reject(req.error || new Error('Не удалось загрузить фон'));
          };
        });
      });
    },

    remove: function (profileId) {
      return openBgDb().then(function (database) {
        return new Promise(function (resolve, reject) {
          const tx = database.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete('bg_' + profileId);
          tx.oncomplete = function () {
            database.close();
            resolve();
          };
          tx.onerror = function () {
            database.close();
            reject(tx.error || new Error('Не удалось удалить фон'));
          };
        });
      });
    },

    applyBlobToDOM: function (blob) {
      const bgImgEl = document.getElementById('dw-bg-image');
      if (DW.state.bgObjectUrl) {
        URL.revokeObjectURL(DW.state.bgObjectUrl);
        DW.state.bgObjectUrl = null;
      }

      if (blob && bgImgEl) {
        const url = URL.createObjectURL(blob);
        DW.state.bgObjectUrl = url;
        DW.state.hasCustomBg = true;
        bgImgEl.style.backgroundImage = 'url("' + url + '")';
        document.body.classList.add('dw-has-custom-bg');
      } else if (bgImgEl) {
        DW.state.hasCustomBg = false;
        bgImgEl.style.backgroundImage = '';
        document.body.classList.remove('dw-has-custom-bg');
      }
    }
  };

  // ------------------------------------------------------------------------
  // 6. Общие утилиты и применение тем / кастомизации
  // ------------------------------------------------------------------------
  const THEME_COLORS = {
    'minimal-dark': '#09090d',
    'minimal-light': '#f6f7fb',
    'cat-dark': '#0c0a11',
    'cat-light': '#fcf5f9'
  };

  DW.utils = {
    normalizeRoomCode: function (raw) {
      const cleaned = String(raw || '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 20);
      return cleaned || DW.DEFAULT_ROOM_CODE;
    },

    generateRoomCode: function () {
      const prefixes = ['LOVE', 'DUO', 'KINO', 'NYAN', 'VIBE', 'STAR'];
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
      let suffix = '';
      for (let i = 0; i < 3; i++) {
        suffix += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return prefix + suffix;
    },

    formatTime: function (totalSeconds) {
      const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      const mm = h > 0 ? String(m).padStart(2, '0') : String(m).padStart(2, '0');
      const ss = String(s).padStart(2, '0');
      return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
    },

    parseTimecodeToSeconds: function (tc) {
      const parts = String(tc || '').trim().split(':').map(Number);
      if (parts.some(isNaN)) return null;
      if (parts.length === 2) {
        return parts[0] * 60 + parts[1];
      }
      if (parts.length === 3) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      return null;
    },

    escapeHtml: function (str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    debounce: function (fn, delay) {
      let timer = null;
      return function () {
        const ctx = this;
        const args = arguments;
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          fn.apply(ctx, args);
        }, delay);
      };
    },

    copyToClipboard: function (text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).catch(function () {
          return fallbackCopy(text);
        });
      }
      return fallbackCopy(text);
    },

    toast: function (message, type) {
      const container = document.getElementById('dw-toast-container');
      if (!container) return;

      const el = document.createElement('div');
      el.className = 'dw-toast' + (type ? ' dw-toast--' + type : '');
      el.textContent = message;
      container.appendChild(el);

      // Не копим больше 3 тостов одновременно
      while (container.children.length > 3) {
        container.removeChild(container.firstChild);
      }

      setTimeout(function () {
        el.classList.add('is-leaving');
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 230);
      }, 2400);
    },

    applySettingsToDOM: function (settings) {
      const cfg = Object.assign({}, DW.state.settings, settings || {});
      DW.state.settings = cfg;

      const root = document.documentElement;
      root.setAttribute('data-theme', cfg.theme || 'minimal-dark');
      root.setAttribute('data-iridescent', cfg.iridescent || 'none');
      document.body.removeAttribute('data-theme');

      if (cfg.accent && /^#[0-9a-f]{6}$/i.test(cfg.accent)) {
        const hex = cfg.accent.slice(1);
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const luma = (r * 299 + g * 587 + b * 114) / 1000;
        const contrast = luma >= 165 ? '#0f172a' : '#ffffff';

        root.style.setProperty('--dw-accent', cfg.accent);
        root.style.setProperty('--dw-accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',0.16)');
        root.style.setProperty('--dw-accent-contrast', contrast);
        root.style.setProperty('--dw-bubble-self', cfg.accent);
        root.style.setProperty('--dw-bubble-self-text', contrast);
      } else {
        root.style.removeProperty('--dw-accent');
        root.style.removeProperty('--dw-accent-soft');
        root.style.removeProperty('--dw-accent-contrast');
        root.style.removeProperty('--dw-bubble-self');
        root.style.removeProperty('--dw-bubble-self-text');
      }

      document.body.classList.toggle('dw-turbo', Boolean(cfg.turbo));

      const dimRatio = Math.max(0, Math.min(90, Number(cfg.bgDim) || 0)) / 100;
      const blurPx = Math.max(0, Math.min(20, Number(cfg.bgBlur) || 0));
      root.style.setProperty('--dw-bg-dim', String(dimRatio));
      root.style.setProperty('--dw-bg-blur', blurPx + 'px');

      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', THEME_COLORS[cfg.theme] || '#09090d');
      }
    }
  };

  function fallbackCopy(text) {
    return new Promise(function (resolve) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (_) {}
      resolve();
    });
  }
})();