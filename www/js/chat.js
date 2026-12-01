/* ==========================================================================
   DuoWatch — Live Chat, Clickable Timecodes, Flying Reactions & Episode Queue
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  const MAX_MESSAGES = 120;
  const TYPING_STOP_MS = 3200;
  const REACTION_COOLDOWN_MS = 180;
  const QUICK_REACTIONS_PREFIX = 'duowatch_quick_reactions_v1_';
  const DEFAULT_QUICK_REACTIONS = ['❤️', '🔥', '😂', '😱', '🐾'];
  const EMOJI_CATALOG = [
    '❤️', '🔥', '😂', '😱', '🐾', '😍', '🥺',
    '😭', '💀', '🤯', '🤬', '👏', '🎉', '💯',
    '✨', '💖', '🫶', '🥰', '😎', '🤡', '👀',
    '🍿', '⚡', '💋', '😈', '🙈', '🫡', '👍'
  ];

  let els = {};
  let messagesUnsub = null;
  let reactionsUnsub = null;
  let playlistUnsub = null;

  let renderedMessageIds = new Set();
  let handledReactionIds = new Set();
  let quickReactions = DEFAULT_QUICK_REACTIONS.slice();
  let typingClearTimer = null;
  let isCurrentlyTyping = false;
  let lastReactionSentAt = 0;

  function cacheDom() {
    els = {
      stageWrap: document.getElementById('dw-stage-wrap'),
      fsChatLayer: document.getElementById('dw-fs-chat-layer'),
      chatMessages: document.getElementById('dw-chat-messages'),
      chatForm: document.getElementById('dw-chat-form'),
      chatInput: document.getElementById('dw-chat-input'),
      insertTimeBtn: document.getElementById('dw-btn-insert-time'),
      chatUnread: document.getElementById('dw-chat-unread'),
      landscapeUnread: document.getElementById('dw-landscape-unread'),

      reactionsBar: document.getElementById('dw-reactions-bar'),
      reactionsSlots: document.getElementById('dw-reactions-slots'),
      btnReactPicker: document.getElementById('dw-btn-react-picker'),
      reactPicker: document.getElementById('dw-react-picker'),
      reactPickerGrid: document.getElementById('dw-react-picker-grid'),
      reactionsLayer: document.getElementById('dw-reactions-layer'),

      playlistForm: document.getElementById('dw-playlist-form'),
      plTitle: document.getElementById('dw-pl-title'),
      plUrl: document.getElementById('dw-pl-url'),
      plList: document.getElementById('dw-playlist-list'),
      plEmpty: document.getElementById('dw-playlist-empty'),
      plCount: document.getElementById('dw-playlist-count'),
      nextEpBtn: document.getElementById('dw-btn-next-ep')
    };
  }

  function isLandscapeOverlayHidden() {
    if (!window.matchMedia) return false;
    const isLandscapeMobile = window.matchMedia('(max-height: 520px) and (orientation: landscape)').matches;
    return isLandscapeMobile && !document.body.classList.contains('dw-landscape-chat-open');
  }

  function updateUnreadBadges() {
    const count = DW.state.unreadChat || 0;
    const text = count > 99 ? '99+' : String(count);

    if (els.chatUnread) {
      els.chatUnread.textContent = text;
      els.chatUnread.classList.toggle('hidden', count <= 0);
    }
    if (els.landscapeUnread) {
      els.landscapeUnread.textContent = text;
      els.landscapeUnread.classList.toggle('hidden', count <= 0);
    }
  }

  function clearUnread() {
    if (DW.state.unreadChat === 0) return;
    DW.state.unreadChat = 0;
    updateUnreadBadges();
  }

  function isNearBottom(container) {
    if (!container) return true;
    return container.scrollHeight - container.scrollTop - container.clientHeight < 110;
  }

  function scrollToBottom(force) {
    if (!els.chatMessages) return;
    if (force || isNearBottom(els.chatMessages)) {
      requestAnimationFrame(function () {
        if (els.chatMessages) {
          els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
        }
      });
    }
  }

  function formatClock(ts, fallbackMs) {
    let ms = fallbackMs || Date.now();
    if (ts && typeof ts.toMillis === 'function') {
      ms = ts.toMillis();
    } else if (typeof ts === 'number') {
      ms = ts;
    }
    const d = new Date(ms);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }

  // ------------------------------------------------------------------------
  // 1. Форматирование текста сообщений + кликабельные таймкоды (12:45, 1:05:20)
  // ------------------------------------------------------------------------
  function formatMessageWithTimecodes(rawText) {
    const escaped = DW.utils.escapeHtml(rawText);

    // Ищем таймкоды формата MM:SS или H:MM:SS, не являющиеся частью большего числа
    return escaped.replace(/(^|[^\d:])(\d{1,2}:\d{2}(?::\d{2})?)(?!\d)/g, function (match, prefix, tc) {
      const parts = tc.split(':').map(Number);
      if (parts.length === 2) {
        if (parts[1] >= 60) return match;
      } else if (parts.length === 3) {
        if (parts[1] >= 60 || parts[2] >= 60) return match;
      } else {
        return match;
      }

      const seconds = DW.utils.parseTimecodeToSeconds(tc);
      if (seconds === null || !isFinite(seconds)) return match;

      return (
        prefix +
        '<button type="button" class="dw-timecode-badge" data-seek="' +
        seconds +
        '" title="Перемотать видео на ' +
        tc +
        '">⏱ ' +
        tc +
        '</button>'
      );
    });
  }

  function renderMessageNode(id, data) {
    if (!els.chatMessages || renderedMessageIds.has(id)) return;
    renderedMessageIds.add(id);

    const isSelf = data.senderId === DW.state.profileId;
    const isSystem = data.type === 'system';

    const row = document.createElement('div');
    row.dataset.msgId = id;

    if (isSystem) {
      row.className = 'dw-msg-row dw-msg-row--system';
      row.textContent = data.text || '';
      els.chatMessages.appendChild(row);
      return;
    }

    row.className = 'dw-msg-row ' + (isSelf ? 'dw-msg-row--self' : 'dw-msg-row--partner');

    const senderProfile = DW.PROFILES[data.senderId];
    const senderLabel = senderProfile
      ? senderProfile.name + ' ' + senderProfile.emoji
      : DW.utils.escapeHtml(data.senderName || 'Участник');

    const timeStr = formatClock(data.createdAt, data.createdAtMs);
    const bodyHtml = formatMessageWithTimecodes(data.text || '');

    const bubble = document.createElement('div');
    bubble.className = 'dw-chat-bubble ' + (isSelf ? 'dw-chat-bubble--self' : 'dw-chat-bubble--partner');
    bubble.innerHTML =
      '<div class="dw-msg-meta">' +
      '<span class="dw-msg-sender">' + DW.utils.escapeHtml(senderLabel) + '</span>' +
      '<span class="dw-msg-time">' + timeStr + '</span>' +
      '</div>' +
      '<div class="dw-msg-text">' + bodyHtml + '</div>';

    row.appendChild(bubble);
    els.chatMessages.appendChild(row);

    // Ограничиваем DOM-узлы, чтобы скролл всегда держал 120 FPS
    const rows = els.chatMessages.querySelectorAll('.dw-msg-row');
    if (rows.length > MAX_MESSAGES) {
      const oldest = rows[0];
      if (oldest && oldest.parentNode) {
        oldest.parentNode.removeChild(oldest);
      }
    }
  }

  function resetChatContainer() {
    renderedMessageIds.clear();
    if (!els.chatMessages) return;
    els.chatMessages.innerHTML =
      '<div class="dw-chat-welcome">' +
      '<span>Сообщения синхронизируются в реальном времени.</span>' +
      '<span>Пишите таймкоды вроде <b>12:45</b> — клик перемотает видео у обоих.</span>' +
      '</div>';
  }

  function sendChatMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;

    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined) {
      DW.utils.toast('Сначала войдите в комнату', 'error');
      return;
    }

    const profile = DW.getProfile();
    stopTypingNow();

    roomRef
      .collection('messages')
      .add({
        text: text.slice(0, 600),
        senderId: profile.id,
        senderName: profile.name,
        clientId: DW.state.clientId,
        type: 'text',
        createdAt: DW.serverTimestamp(),
        createdAtMs: Date.now()
      })
      .catch(function (err) {
        if (typeof DW.reportError === 'function') {
          DW.reportError('Не удалось отправить сообщение: ' + (err.message || err));
        }
      });
  }

  // ------------------------------------------------------------------------
  // 2. Индикатор «печатает...»
  // ------------------------------------------------------------------------
  function notifyTypingActivity() {
    if (!DW.state.joined) return;
    if (!isCurrentlyTyping) {
      isCurrentlyTyping = true;
      if (DW.sync && typeof DW.sync.setTyping === 'function') {
        DW.sync.setTyping(true);
      }
    }
    if (typingClearTimer) clearTimeout(typingClearTimer);
    typingClearTimer = setTimeout(stopTypingNow, TYPING_STOP_MS);
  }

  function stopTypingNow() {
    if (typingClearTimer) {
      clearTimeout(typingClearTimer);
      typingClearTimer = null;
    }
    if (isCurrentlyTyping) {
      isCurrentlyTyping = false;
      if (DW.sync && typeof DW.sync.setTyping === 'function') {
        DW.sync.setTyping(false);
      }
    }
  }

  // ------------------------------------------------------------------------
  // 3. Летящие реакции поверх видео (GPU translate3d, работают при свёрнутом чате)
  // ------------------------------------------------------------------------
  function spawnFlyingReaction(emoji, seedOffset) {
    if (!els.reactionsLayer) return;

    const el = document.createElement('span');
    el.className = 'dw-flying-reaction';
    el.textContent = emoji;

    // Разброс по горизонтали (14% - 86% ширины плеера)
    const leftPct = typeof seedOffset === 'number'
      ? Math.max(12, Math.min(88, seedOffset))
      : 14 + Math.random() * 72;
    const driftMid = Math.round((Math.random() - 0.5) * 34);
    const driftEnd = Math.round((Math.random() - 0.5) * 64);

    el.style.left = leftPct.toFixed(1) + '%';
    el.style.setProperty('--dw-rx-mid', driftMid + 'px');
    el.style.setProperty('--dw-rx-end', driftEnd + 'px');

    els.reactionsLayer.appendChild(el);

    setTimeout(function () {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }, 1950);
  }

  function isFullscreenChatActive() {
    const isFs = Boolean(
      (els.stageWrap && els.stageWrap.classList.contains('is-fullscreen')) ||
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      (window.matchMedia && window.matchMedia('(max-height: 520px) and (orientation: landscape)').matches)
    );
    if (!isFs) return false;
    return !document.body.classList.contains('dw-landscape-chat-open');
  }

  function spawnFullscreenChatBubble(data) {
    if (!els.fsChatLayer || !data || data.type === 'system') return;
    const rawText = String(data.text || '').trim();
    if (!rawText) return;

    const isSelf = data.senderId === DW.state.profileId;
    const senderProfile = DW.PROFILES[data.senderId];
    const senderLabel = senderProfile
      ? senderProfile.name + ' ' + senderProfile.emoji
      : String(data.senderName || 'Участник');

    const item = document.createElement('div');
    item.className = 'dw-fs-chat-item' + (isSelf ? ' dw-fs-chat-item--self' : '');

    const nameEl = document.createElement('div');
    nameEl.className = 'dw-fs-chat-item__name';
    nameEl.textContent = senderLabel;

    const textEl = document.createElement('div');
    textEl.className = 'dw-fs-chat-item__text';
    textEl.textContent = rawText.length > 150 ? rawText.slice(0, 147) + '…' : rawText;

    item.appendChild(nameEl);
    item.appendChild(textEl);
    els.fsChatLayer.appendChild(item);

    while (els.fsChatLayer.children.length > 4) {
      els.fsChatLayer.removeChild(els.fsChatLayer.firstChild);
    }

    setTimeout(function () {
      item.classList.add('is-leaving');
      setTimeout(function () {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, 300);
    }, 4500);
  }

  function renderQuickReactions() {
    if (!els.reactionsSlots) return;
    const frag = document.createDocumentFragment();
    quickReactions.slice(0, 5).forEach(function (emoji) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dw-react-btn';
      btn.dataset.reaction = emoji;
      btn.setAttribute('aria-label', 'Реакция ' + emoji);
      btn.textContent = emoji;
      frag.appendChild(btn);
    });
    els.reactionsSlots.innerHTML = '';
    els.reactionsSlots.appendChild(frag);
  }

  function renderReactionPickerGrid() {
    if (!els.reactPickerGrid) return;
    const frag = document.createDocumentFragment();
    EMOJI_CATALOG.forEach(function (emoji) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dw-react-picker__item';
      btn.dataset.pickReaction = emoji;
      btn.setAttribute('aria-label', 'Выбрать ' + emoji);
      btn.textContent = emoji;
      frag.appendChild(btn);
    });
    els.reactPickerGrid.innerHTML = '';
    els.reactPickerGrid.appendChild(frag);
  }

  function loadProfileReactions(profileId) {
    const pid = profileId || DW.state.profileId || 'anton';
    let list = DEFAULT_QUICK_REACTIONS.slice();
    try {
      const raw = localStorage.getItem(QUICK_REACTIONS_PREFIX + pid);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 5) {
          list = parsed.map(String);
        }
      }
    } catch (_) {}
    quickReactions = list;
    renderQuickReactions();
  }

  function saveProfileReactions(profileId) {
    const pid = profileId || DW.state.profileId || 'anton';
    try {
      localStorage.setItem(QUICK_REACTIONS_PREFIX + pid, JSON.stringify(quickReactions.slice(0, 5)));
    } catch (_) {}
  }

  function promoteQuickReaction(emoji) {
    if (!emoji) return;
    if (quickReactions.indexOf(emoji) === -1) {
      quickReactions = [emoji].concat(quickReactions).slice(0, 5);
      saveProfileReactions();
      renderQuickReactions();
    }
  }

  function setReactPickerOpen(open) {
    if (!els.reactPicker || !els.btnReactPicker) return;
    const next = Boolean(open);
    els.reactPicker.classList.toggle('hidden', !next);
    els.btnReactPicker.setAttribute('aria-expanded', next ? 'true' : 'false');
  }

  function sendReaction(emoji) {
    const now = Date.now();
    if (now - lastReactionSentAt < REACTION_COOLDOWN_MS) return;
    lastReactionSentAt = now;

    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined) {
      spawnFlyingReaction(emoji);
      return;
    }

    const leftPct = 15 + Math.random() * 70;
    const reactionId = 'rx_' + now + '_' + Math.random().toString(36).slice(2, 7);

    // Моментальный локальный вылет для ощущения 120 FPS без задержки сети
    handledReactionIds.add(reactionId);
    spawnFlyingReaction(emoji, leftPct);

    const profile = DW.getProfile();
    roomRef
      .collection('reactions')
      .doc(reactionId)
      .set({
        id: reactionId,
        emoji: emoji,
        leftPct: leftPct,
        senderId: profile.id,
        clientId: DW.state.clientId,
        createdAt: DW.serverTimestamp(),
        createdAtMs: now
      })
      .catch(function () {});
  }

  // ------------------------------------------------------------------------
  // 4. Очередь серий (Плейлист в реальном времени)
  // ------------------------------------------------------------------------
  function renderPlaylist(items) {
    DW.state.playlist = items || [];

    if (els.plCount) {
      els.plCount.textContent = String(DW.state.playlist.length);
    }

    if (!els.plList || !els.plEmpty) return;

    if (!DW.state.playlist.length) {
      els.plList.innerHTML = '';
      els.plEmpty.classList.remove('hidden');
      return;
    }

    els.plEmpty.classList.add('hidden');

    const currentUrl = DW.state.videoUrl || '';
    const fragment = document.createDocumentFragment();

    DW.state.playlist.forEach(function (item, idx) {
      const isCurrent = Boolean(currentUrl && item.url === currentUrl);

      const card = document.createElement('div');
      card.className = 'dw-pl-item' + (isCurrent ? ' is-current' : '');
      card.dataset.plId = item.id;
      card.dataset.plUrl = item.url;

      const safeTitle = DW.utils.escapeHtml(item.title || 'Серия ' + (idx + 1));
      const safeUrl = DW.utils.escapeHtml(item.url || '');

      card.innerHTML =
        '<div class="dw-pl-item__index">' + (isCurrent ? '▶' : idx + 1) + '</div>' +
        '<div class="dw-pl-item__info" data-action="play" title="Запустить для обоих">' +
        '<div class="dw-pl-item__title">' + safeTitle + '</div>' +
        '<div class="dw-pl-item__url">' + safeUrl + '</div>' +
        '</div>' +
        '<div class="dw-pl-item__actions">' +
        '<button type="button" class="dw-pl-btn dw-pl-btn--play" data-action="play" title="Смотреть сейчас" aria-label="Запустить">▶</button>' +
        '<button type="button" class="dw-pl-btn dw-pl-btn--del" data-action="delete" title="Удалить из очереди" aria-label="Удалить">✕</button>' +
        '</div>';

      fragment.appendChild(card);
    });

    els.plList.innerHTML = '';
    els.plList.appendChild(fragment);
  }

  function highlightCurrentInPlaylist(activeUrl) {
    if (!els.plList) return;
    const nodes = els.plList.querySelectorAll('.dw-pl-item');
    nodes.forEach(function (node, idx) {
      const isMatch = Boolean(activeUrl && node.dataset.plUrl === activeUrl);
      node.classList.toggle('is-current', isMatch);
      const indexEl = node.querySelector('.dw-pl-item__index');
      if (indexEl) {
        indexEl.textContent = isMatch ? '▶' : String(idx + 1);
      }
    });
  }

  function addToPlaylist(rawUrl, customTitle) {
    const desc = DW.player.parseUrl(rawUrl, customTitle);
    if (!desc || desc.type === 'empty') {
      DW.utils.toast('Вставьте корректную ссылку для очереди', 'error');
      return false;
    }

    const roomRef = DW.getRoomRef();
    if (!roomRef || !DW.state.joined) {
      DW.utils.toast('Сначала войдите в комнату', 'error');
      return false;
    }

    const nextNum = (DW.state.playlist ? DW.state.playlist.length : 0) + 1;
    const title = String(customTitle || '').trim() || desc.title || 'Серия ' + nextNum;
    const profile = DW.getProfile();

    roomRef
      .collection('playlist')
      .add({
        title: title.slice(0, 120),
        url: desc.rawUrl,
        badge: desc.badge,
        addedBy: profile.id,
        createdAt: DW.serverTimestamp(),
        createdAtMs: Date.now()
      })
      .then(function () {
        DW.utils.toast('Добавлено в очередь: ' + title, 'success');
      })
      .catch(function (err) {
        if (typeof DW.reportError === 'function') {
          DW.reportError('Ошибка добавления в очередь: ' + (err.message || err));
        }
      });

    return true;
  }

  function removeFromPlaylist(itemId) {
    const roomRef = DW.getRoomRef();
    if (!roomRef || !itemId) return;
    roomRef
      .collection('playlist')
      .doc(itemId)
      .delete()
      .catch(function (err) {
        if (typeof DW.reportError === 'function') {
          DW.reportError('Не удалось удалить из очереди: ' + (err.message || err));
        }
      });
  }

  function playEpisodeItem(item) {
    if (!item || !item.url) return;
    if (DW.sync && typeof DW.sync.loadVideo === 'function') {
      DW.sync.loadVideo(item.url, item.title);
    }
  }

  function playNextEpisode() {
    const list = DW.state.playlist || [];
    if (!list.length) {
      DW.utils.toast('Очередь серий пуста');
      return;
    }

    const currentUrl = DW.state.videoUrl || '';
    const currentIdx = list.findIndex(function (item) {
      return item.url === currentUrl;
    });

    const nextIdx = currentIdx >= 0 ? currentIdx + 1 : 0;
    if (nextIdx >= list.length) {
      DW.utils.toast('Это последняя серия в очереди');
      return;
    }

    playEpisodeItem(list[nextIdx]);
  }

  // ------------------------------------------------------------------------
  // 5. Подписки Firestore на чат, реакции и плейлист комнаты
  // ------------------------------------------------------------------------
  function subscribeRoomStreams(roomCode) {
    unsubscribeRoomStreams();
    resetChatContainer();
    clearUnread();
    handledReactionIds.clear();

    const roomRef = DW.getRoomRef(roomCode);
    if (!roomRef) return;

    // 1. Живой чат
    let initialMessages = true;
    messagesUnsub = roomRef
      .collection('messages')
      .orderBy('createdAtMs', 'asc')
      .limitToLast(MAX_MESSAGES)
      .onSnapshot(
        function (snapshot) {
          const shouldStick = initialMessages || isNearBottom(els.chatMessages);
          let hasNewPartnerMessage = false;

          snapshot.docChanges().forEach(function (change) {
            if (change.type === 'added') {
              const data = change.doc.data() || {};
              renderMessageNode(change.doc.id, data);

              if (!initialMessages) {
                if (data.senderId !== DW.state.profileId) {
                  hasNewPartnerMessage = true;
                }
                if (isFullscreenChatActive()) {
                  spawnFullscreenChatBubble(data);
                }
              }
            }
          });

          if (hasNewPartnerMessage && (DW.state.activeTab !== 'chat' || isLandscapeOverlayHidden())) {
            DW.state.unreadChat = (DW.state.unreadChat || 0) + 1;
            updateUnreadBadges();
          }

          scrollToBottom(initialMessages || shouldStick);
          initialMessages = false;
        },
        function (err) {
          if (typeof DW.reportError === 'function') {
            DW.reportError('Ошибка потока чата: ' + (err.message || err));
          }
        }
      );

    // 2. Летящие реакции (показываем только новые события после входа)
    let initialReactions = true;
    reactionsUnsub = roomRef
      .collection('reactions')
      .orderBy('createdAtMs', 'desc')
      .limit(12)
      .onSnapshot(
        function (snapshot) {
          if (initialReactions) {
            snapshot.docs.forEach(function (doc) {
              handledReactionIds.add(doc.id);
            });
            initialReactions = false;
            return;
          }

          snapshot.docChanges().forEach(function (change) {
            if (change.type !== 'added') return;
            const id = change.doc.id;
            if (handledReactionIds.has(id)) return;
            handledReactionIds.add(id);

            const data = change.doc.data() || {};
            if (data.emoji) {
              spawnFlyingReaction(data.emoji, data.leftPct);
            }
          });
        },
        function () {}
      );

    // 3. Очередь серий (Плейлист)
    playlistUnsub = roomRef
      .collection('playlist')
      .orderBy('createdAtMs', 'asc')
      .onSnapshot(
        function (snapshot) {
          const list = snapshot.docs.map(function (doc) {
            return Object.assign({ id: doc.id }, doc.data() || {});
          });
          renderPlaylist(list);
        },
        function (err) {
          if (typeof DW.reportError === 'function') {
            DW.reportError('Ошибка очереди серий: ' + (err.message || err));
          }
        }
      );

    // 4. Центр активности по аниме
    if (DW.activity && typeof DW.activity.joinRoom === 'function') {
      DW.activity.joinRoom(roomCode);
    }
  }

  function unsubscribeRoomStreams() {
    stopTypingNow();
    if (messagesUnsub) {
      messagesUnsub();
      messagesUnsub = null;
    }
    if (reactionsUnsub) {
      reactionsUnsub();
      reactionsUnsub = null;
    }
    if (playlistUnsub) {
      playlistUnsub();
      playlistUnsub = null;
    }
    if (DW.activity && typeof DW.activity.leaveRoom === 'function') {
      DW.activity.leaveRoom();
    }
  }

  // ------------------------------------------------------------------------
  // 6. Привязка UI-событий чата, реакций и плейлиста
  // ------------------------------------------------------------------------
  function bindEvents() {
    // Отправка сообщения (Enter / кнопка)
    if (els.chatForm) {
      els.chatForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!els.chatInput) return;
        const val = els.chatInput.value;
        if (!val.trim()) return;
        sendChatMessage(val);
        els.chatInput.value = '';
        scrollToBottom(true);
      });
    }

    // Отслеживание набора текста для индикатора «печатает...»
    if (els.chatInput) {
      els.chatInput.addEventListener('input', function () {
        if (els.chatInput.value.trim().length > 0) {
          notifyTypingActivity();
        } else {
          stopTypingNow();
        }
      });

      els.chatInput.addEventListener('blur', stopTypingNow);
    }

    // Вставка текущего таймкода в поле чата
    if (els.insertTimeBtn && els.chatInput) {
      els.insertTimeBtn.addEventListener('click', function () {
        const tc = DW.utils.formatTime(DW.player.getCurrentTime());
        const current = els.chatInput.value;
        const sep = current && !current.endsWith(' ') ? ' ' : '';
        els.chatInput.value = current + sep + tc + ' ';
        els.chatInput.focus();
      });
    }

    // Клик по бейджу таймкода в любом сообщении чата -> мгновенная перемотка у обоих
    if (els.chatMessages) {
      els.chatMessages.addEventListener('click', function (event) {
        const badge = event.target.closest('.dw-timecode-badge');
        if (!badge) return;
        const sec = Number(badge.dataset.seek);
        if (!isNaN(sec) && DW.sync && typeof DW.sync.seekTo === 'function') {
          DW.sync.seekTo(sec);
        }
      });
    }

    // Панель быстрых летящих реакций и Telegram-пикер
    if (els.reactionsBar) {
      els.reactionsBar.addEventListener('click', function (event) {
        const moreBtn = event.target.closest('#dw-btn-react-picker');
        if (moreBtn) {
          event.stopPropagation();
          const isOpen = els.reactPicker && !els.reactPicker.classList.contains('hidden');
          setReactPickerOpen(!isOpen);
          return;
        }
        const btn = event.target.closest('.dw-react-btn[data-reaction]');
        if (!btn) return;
        const emoji = btn.dataset.reaction;
        if (emoji) sendReaction(emoji);
      });
    }

    if (els.reactPickerGrid) {
      els.reactPickerGrid.addEventListener('click', function (event) {
        const item = event.target.closest('[data-pick-reaction]');
        if (!item) return;
        const emoji = item.dataset.pickReaction;
        if (emoji) {
          promoteQuickReaction(emoji);
          sendReaction(emoji);
          setReactPickerOpen(false);
        }
      });
    }

    document.addEventListener('click', function (event) {
      if (!els.reactPicker || els.reactPicker.classList.contains('hidden')) return;
      if (event.target.closest('.dw-reactions-wrap')) return;
      setReactPickerOpen(false);
    });

    // Форма добавления новой серии в очередь
    if (els.playlistForm) {
      els.playlistForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!els.plUrl) return;
        const url = els.plUrl.value.trim();
        const title = els.plTitle ? els.plTitle.value.trim() : '';
        if (addToPlaylist(url, title)) {
          els.plUrl.value = '';
          if (els.plTitle) els.plTitle.value = '';
        }
      });
    }

    // Клик по элементу очереди (запуск / удаление)
    if (els.plList) {
      els.plList.addEventListener('click', function (event) {
        const actionEl = event.target.closest('[data-action]');
        if (!actionEl) return;
        const card = actionEl.closest('.dw-pl-item');
        if (!card) return;

        const plId = card.dataset.plId;
        const action = actionEl.dataset.action;

        if (action === 'delete') {
          removeFromPlaylist(plId);
          return;
        }

        if (action === 'play') {
          const item = (DW.state.playlist || []).find(function (x) {
            return x.id === plId;
          });
          if (item) playEpisodeItem(item);
        }
      });
    }

    // Кнопка «Следующая серия»
    if (els.nextEpBtn) {
      els.nextEpBtn.addEventListener('click', playNextEpisode);
    }
  }

  // ------------------------------------------------------------------------
  // 7. Публичный API модуля DW.chat
  // ------------------------------------------------------------------------
  DW.chat = {
    init: function () {
      cacheDom();
      renderReactionPickerGrid();
      renderQuickReactions();
      bindEvents();
      if (DW.activity && typeof DW.activity.init === 'function') {
        DW.activity.init();
      }
    },

    joinRoom: subscribeRoomStreams,
    leaveRoom: unsubscribeRoomStreams,
    addToPlaylist: addToPlaylist,
    playNextEpisode: playNextEpisode,
    highlightCurrentInPlaylist: highlightCurrentInPlaylist,
    clearUnread: clearUnread,
    sendReaction: sendReaction,
    loadProfileReactions: loadProfileReactions,
    closeReactionPicker: function () { setReactPickerOpen(false); }
  };

  // ========================================================================
  // ЦЕНТР АКТИВНОСТИ ПО АНИМЕ (Смотрим / Хотим посмотреть / Просмотрено)
  // ========================================================================
  let actEls = {};
  let actUnsub = null;
  let actActiveSubtab = 'watching';
  let lastProgressPushAt = 0;
  let lastProgressPushSec = -1;

  function hashKey(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function makeActivityDocId(animeMeta, url, title) {
    if (animeMeta && animeMeta.releaseId != null) {
      return 'ani_' + String(animeMeta.releaseId).replace(/[^a-zA-Z0-9_-]/g, '');
    }
    if (url) {
      return 'url_' + hashKey(url);
    }
    return 'pln_' + hashKey(String(title || '').toLowerCase().trim());
  }

  function cacheActivityDom() {
    actEls = {
      subtabs: document.getElementById('dw-act-subtabs'),
      cntWatching: document.getElementById('dw-act-cnt-watching'),
      cntPlanned: document.getElementById('dw-act-cnt-planned'),
      cntWatched: document.getElementById('dw-act-cnt-watched'),
      addForm: document.getElementById('dw-act-add-form'),
      titleInput: document.getElementById('dw-act-title'),
      urlInput: document.getElementById('dw-act-url'),
      list: document.getElementById('dw-act-list'),
      empty: document.getElementById('dw-act-empty'),
      emptyTitle: document.getElementById('dw-act-empty-title'),
      emptyDesc: document.getElementById('dw-act-empty-desc')
    };
  }

  function setActivitySubtab(tab) {
    const next = tab === 'planned' || tab === 'watched' ? tab : 'watching';
    actActiveSubtab = next;

    if (actEls.subtabs) {
      actEls.subtabs.querySelectorAll('[data-act-tab]').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.dataset.actTab === next);
      });
    }
    if (actEls.addForm) {
      actEls.addForm.classList.toggle('hidden', next !== 'planned');
    }
    renderActivityList();
  }

  function renderActivityList() {
    const all = Array.isArray(DW.state.activity) ? DW.state.activity : [];
    const watching = all.filter(function (x) { return x.status === 'watching'; });
    const planned = all.filter(function (x) { return x.status === 'planned'; });
    const watched = all.filter(function (x) { return x.status === 'watched'; });

    if (actEls.cntWatching) actEls.cntWatching.textContent = String(watching.length);
    if (actEls.cntPlanned) actEls.cntPlanned.textContent = String(planned.length);
    if (actEls.cntWatched) actEls.cntWatched.textContent = String(watched.length);

    if (!actEls.list || !actEls.empty) return;

    const currentItems =
      actActiveSubtab === 'planned'
        ? planned
        : (actActiveSubtab === 'watched' ? watched : watching);

    if (!currentItems.length) {
      actEls.list.innerHTML = '';
      actEls.empty.classList.remove('hidden');
      if (actEls.emptyTitle && actEls.emptyDesc) {
        if (actActiveSubtab === 'planned') {
          actEls.emptyTitle.textContent = 'Список желаний пуст';
          actEls.emptyDesc.textContent = 'Добавьте аниме кнопкой «+ Хотим» в каталоге 🍿 или впишите вручную выше.';
        } else if (actActiveSubtab === 'watched') {
          actEls.emptyTitle.textContent = 'Просмотренного пока нет';
          actEls.emptyDesc.textContent = 'Досмотренные серии попадают сюда сами, или отмечайте их галочкой ✓.';
        } else {
          actEls.emptyTitle.textContent = 'Пока ничего не смотрим';
          actEls.emptyDesc.textContent = 'Запустите любое видео или аниме — серия и таймкод сохранятся автоматически.';
        }
      }
      return;
    }

    actEls.empty.classList.add('hidden');
    const frag = document.createDocumentFragment();

    currentItems.forEach(function (item) {
      const card = document.createElement('div');
      card.className = 'dw-act-card';
      card.dataset.actId = item.id;

      const timeSec = Math.max(0, Number(item.currentTime) || 0);
      const durSec = Math.max(0, Number(item.duration) || 0);
      const pct = durSec > 10 ? Math.min(100, Math.round((timeSec / durSec) * 100)) : 0;

      const metaParts = [];
      if (item.episodeLabel) metaParts.push(item.episodeLabel);
      if (item.status === 'watching' && timeSec > 0) {
        metaParts.push('Остановка: ' + DW.utils.formatTime(timeSec) + (durSec > 0 ? ' / ' + DW.utils.formatTime(durSec) : ''));
      } else if (item.status === 'planned' && item.url) {
        metaParts.push(item.url);
      } else if (item.status === 'watched') {
        metaParts.push('Просмотрено');
      }

      const canPlay = Boolean(
        (Array.isArray(item.sources) && item.sources.length) ||
        item.url ||
        (item.animeMeta && item.animeMeta.releaseId != null)
      );

      const playLabel =
        item.status === 'watching' && timeSec > 3
          ? 'Продолжить ▶ ' + DW.utils.formatTime(timeSec)
          : (item.status === 'watched' ? 'Пересмотреть ▶' : 'Смотреть ▶');

      const checkLabel = item.status === 'watched' ? '↩' : '✓';
      const checkTitle = item.status === 'watched' ? 'Вернуть из просмотренного' : 'Отметить просмотренным';

      card.innerHTML =
        '<div class="dw-act-card__top">' +
        '<div class="dw-act-card__info">' +
        '<div class="dw-act-card__title">' + DW.utils.escapeHtml(item.title || item.videoTitle || 'Без названия') + '</div>' +
        '<div class="dw-act-card__meta">' + DW.utils.escapeHtml(metaParts.join(' · ') || 'В списке комнаты') + '</div>' +
        '</div>' +
        '</div>' +
        (pct > 0 && item.status === 'watching'
          ? '<div class="dw-act-progress"><div class="dw-act-progress__fill" style="width:' + pct + '%"></div></div>'
          : '') +
        '<div class="dw-act-card__actions">' +
        (canPlay
          ? '<button type="button" class="dw-btn dw-btn--primary dw-btn--sm dw-iri-bg" data-act-action="play">' + DW.utils.escapeHtml(playLabel) + '</button>'
          : '<button type="button" class="dw-btn dw-btn--secondary dw-btn--sm" data-act-action="search" style="flex:1;">Найти в 🍿</button>') +
        '<button type="button" class="dw-pl-btn dw-pl-btn--check" data-act-action="toggle-watched" title="' + checkTitle + '" aria-label="' + checkTitle + '">' + checkLabel + '</button>' +
        '<button type="button" class="dw-pl-btn dw-pl-btn--del" data-act-action="delete" title="Удалить" aria-label="Удалить">✕</button>' +
        '</div>';

      frag.appendChild(card);
    });

    actEls.list.innerHTML = '';
    actEls.list.appendChild(frag);
  }

  function playActivityItem(item) {
    if (!item) return;
    const resumeTime = item.status === 'watching' ? Math.max(0, Number(item.currentTime) || 0) : 0;

    if (Array.isArray(item.sources) && item.sources.length && item.url) {
      DW.sync.loadDirectSources(item.url, item.videoTitle || item.title, item.sources, {
        startTime: resumeTime,
        autoPlay: true,
        animeMeta: item.animeMeta || null
      });
      return;
    }

    if (item.animeMeta && item.animeMeta.releaseId != null) {
      if (DW.main && typeof DW.main.playAniLibertyRelease === 'function') {
        DW.main.playAniLibertyRelease(
          item.animeMeta.releaseId,
          item.animeMeta.releaseTitle || item.title,
          item.animeMeta.epOrdinal || 1,
          resumeTime,
          true
        );
      }
      return;
    }

    if (item.url) {
      DW.sync.loadVideo(item.url, item.videoTitle || item.title, {
        startTime: resumeTime,
        autoPlay: true
      });
    }
  }

  function bindActivityEvents() {
    if (actEls.subtabs) {
      actEls.subtabs.addEventListener('click', function (event) {
        const btn = event.target.closest('[data-act-tab]');
        if (!btn) return;
        setActivitySubtab(btn.dataset.actTab);
      });
    }

    if (actEls.addForm) {
      actEls.addForm.addEventListener('submit', function (event) {
        event.preventDefault();
        const title = actEls.titleInput ? actEls.titleInput.value.trim() : '';
        const rawUrl = actEls.urlInput ? actEls.urlInput.value.trim() : '';
        if (!title && !rawUrl) {
          DW.utils.toast('Введите название или ссылку', 'error');
          return;
        }
        let cleanUrl = '';
        let autoTitle = title;
        if (rawUrl) {
          const parsed = DW.player.parseUrl(rawUrl, title);
          if (!parsed || parsed.type === 'empty') {
            DW.utils.toast('Некорректная ссылка', 'error');
            return;
          }
          cleanUrl = parsed.rawUrl;
          if (!autoTitle) autoTitle = parsed.title;
        }
        DW.activity.addPlanned({ title: autoTitle, url: cleanUrl });
        if (actEls.titleInput) actEls.titleInput.value = '';
        if (actEls.urlInput) actEls.urlInput.value = '';
      });
    }

    if (actEls.list) {
      actEls.list.addEventListener('click', function (event) {
        const btn = event.target.closest('[data-act-action]');
        if (!btn) return;
        const card = btn.closest('.dw-act-card');
        if (!card) return;
        const id = card.dataset.actId;
        const item = (DW.state.activity || []).find(function (x) { return x.id === id; });
        if (!item) return;

        const action = btn.dataset.actAction;
        if (action === 'play') {
          playActivityItem(item);
        } else if (action === 'search') {
          if (DW.main && typeof DW.main.openAnimeSearch === 'function') {
            DW.main.openAnimeSearch(item.title || '');
          }
        } else if (action === 'toggle-watched') {
          const nextStatus =
            item.status === 'watched'
              ? (item.url || (item.currentTime && item.currentTime > 0) ? 'watching' : 'planned')
              : 'watched';
          DW.activity.setStatus(item.id, nextStatus);
        } else if (action === 'delete') {
          DW.activity.remove(item.id);
        }
      });
    }
  }

  DW.activity = {
    init: function () {
      cacheActivityDom();
      bindActivityEvents();
      setActivitySubtab('watching');
    },

    joinRoom: function (roomCode) {
      DW.activity.leaveRoom();
      const roomRef = DW.getRoomRef(roomCode);
      if (!roomRef) return;

      actUnsub = roomRef
        .collection('activity')
        .orderBy('updatedAtMs', 'desc')
        .limit(80)
        .onSnapshot(
          function (snapshot) {
            DW.state.activity = snapshot.docs.map(function (doc) {
              return Object.assign({ id: doc.id }, doc.data() || {});
            });
            renderActivityList();
          },
          function () {}
        );
    },

    leaveRoom: function () {
      if (actUnsub) {
        actUnsub();
        actUnsub = null;
      }
      DW.state.activity = [];
      renderActivityList();
    },

    trackStart: function (info) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !DW.state.joined || !info) return;
      const url = String(info.rawUrl || '').trim();
      if (!url || url.startsWith('local://')) return;

      const animeMeta = info.animeMeta || null;
      const docId = makeActivityDocId(animeMeta, url, info.title);
      const displayTitle = (animeMeta && animeMeta.releaseTitle) || info.title || 'Видео';
      const epLabel = animeMeta && animeMeta.epOrdinal != null ? 'Серия ' + animeMeta.epOrdinal : '';
      const startTime = Math.max(0, Number(info.startTime) || 0);

      lastProgressPushAt = Date.now();
      lastProgressPushSec = startTime;

      roomRef
        .collection('activity')
        .doc(docId)
        .set(
          {
            title: String(displayTitle).slice(0, 140),
            videoTitle: String(info.title || displayTitle).slice(0, 160),
            episodeLabel: epLabel,
            url: url,
            sources: Array.isArray(info.sources) ? info.sources.slice(0, 6) : [],
            animeMeta: animeMeta,
            currentTime: startTime,
            duration: Number(DW.state.duration) || 0,
            status: 'watching',
            updatedAtMs: Date.now(),
            updatedBy: DW.state.profileId || 'anton'
          },
          { merge: true }
        )
        .catch(function () {});
    },

    trackProgress: function (timeSec, durSec, force) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !DW.state.joined) return;
      const url = String(DW.state.videoUrl || '').trim();
      if (!url || url.startsWith('local://')) return;

      const t = Math.max(0, Math.floor(Number(timeSec) || 0));
      const d = Math.max(0, Math.floor(Number(durSec) || 0));
      const now = Date.now();

      if (force) {
        if (now - lastProgressPushAt < 1200) return;
        if (Math.abs(t - lastProgressPushSec) < 1) return;
      } else {
        if (t < 5) return;
        if (now - lastProgressPushAt < 15000) return;
        if (Math.abs(t - lastProgressPushSec) < 5) return;
        if (DW.state.partnerOnline && DW.sync && !DW.sync.isLastController()) return;
      }

      const docId = makeActivityDocId(DW.state.animeMeta, url, DW.state.videoTitle);
      lastProgressPushAt = now;
      lastProgressPushSec = t;

      const patch = {
        currentTime: t,
        updatedAtMs: now
      };
      if (d > 0) patch.duration = d;

      roomRef
        .collection('activity')
        .doc(docId)
        .set(patch, { merge: true })
        .catch(function () {});
    },

    markCurrentWatched: function () {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !DW.state.joined) return;
      const url = String(DW.state.videoUrl || '').trim();
      if (!url || url.startsWith('local://')) return;

      const docId = makeActivityDocId(DW.state.animeMeta, url, DW.state.videoTitle);
      const dur = Math.max(0, Math.floor(Number(DW.player.getDuration()) || Number(DW.player.getCurrentTime()) || 0));

      roomRef
        .collection('activity')
        .doc(docId)
        .set(
          {
            title: String((DW.state.animeMeta && DW.state.animeMeta.releaseTitle) || DW.state.videoTitle || 'Видео').slice(0, 140),
            videoTitle: String(DW.state.videoTitle || 'Видео').slice(0, 160),
            episodeLabel:
              DW.state.animeMeta && DW.state.animeMeta.epOrdinal != null
                ? 'Серия ' + DW.state.animeMeta.epOrdinal
                : '',
            url: url,
            sources: Array.isArray(DW.state.sources) ? DW.state.sources.slice(0, 6) : [],
            animeMeta: DW.state.animeMeta || null,
            currentTime: dur,
            duration: dur,
            status: 'watched',
            updatedAtMs: Date.now()
          },
          { merge: true }
        )
        .catch(function () {});
    },

    addPlanned: function (item) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !DW.state.joined || !item) {
        DW.utils.toast('Сначала войдите в комнату', 'error');
        return;
      }
      const animeMeta = item.animeMeta || null;
      const docId = makeActivityDocId(animeMeta, item.url || '', item.title || '');
      const title = String(item.title || 'Без названия').slice(0, 140);

      roomRef
        .collection('activity')
        .doc(docId)
        .set(
          {
            title: title,
            videoTitle: title,
            episodeLabel: item.episodeLabel || '',
            url: item.url || '',
            sources: Array.isArray(item.sources) ? item.sources : [],
            animeMeta: animeMeta,
            currentTime: 0,
            duration: 0,
            status: 'planned',
            updatedAtMs: Date.now(),
            addedBy: DW.state.profileId || 'anton'
          },
          { merge: true }
        )
        .then(function () {
          DW.utils.toast('Добавлено в «Хотим посмотреть»: ' + title, 'success');
        })
        .catch(function () {});
    },

    setStatus: function (docId, status) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !docId) return;
      roomRef
        .collection('activity')
        .doc(docId)
        .set({ status: status, updatedAtMs: Date.now() }, { merge: true })
        .then(function () {
          DW.utils.toast(status === 'watched' ? 'Перенесено в «Просмотрено» ✓' : 'Возвращено из «Просмотрено»');
        })
        .catch(function () {});
    },

    remove: function (docId) {
      const roomRef = DW.getRoomRef();
      if (!roomRef || !docId) return;
      roomRef
        .collection('activity')
        .doc(docId)
        .delete()
        .catch(function () {});
    }
  };
})();