/* ==========================================================================
   DuoWatch — Live Chat, Clickable Timecodes, Flying Reactions & Episode Queue
   ========================================================================== */

(function () {
  'use strict';

  const DW = (window.DW = window.DW || {});

  const MAX_MESSAGES = 120;
  const TYPING_STOP_MS = 3200;
  const REACTION_COOLDOWN_MS = 180;

  let els = {};
  let messagesUnsub = null;
  let reactionsUnsub = null;
  let playlistUnsub = null;

  let renderedMessageIds = new Set();
  let handledReactionIds = new Set();
  let typingClearTimer = null;
  let isCurrentlyTyping = false;
  let lastReactionSentAt = 0;

  function cacheDom() {
    els = {
      chatMessages: document.getElementById('dw-chat-messages'),
      chatForm: document.getElementById('dw-chat-form'),
      chatInput: document.getElementById('dw-chat-input'),
      insertTimeBtn: document.getElementById('dw-btn-insert-time'),
      chatUnread: document.getElementById('dw-chat-unread'),
      landscapeUnread: document.getElementById('dw-landscape-unread'),

      reactionsBar: document.getElementById('dw-reactions-bar'),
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

              if (!initialMessages && data.senderId !== DW.state.profileId) {
                hasNewPartnerMessage = true;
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

    // Панель быстрых летящих реакций
    if (els.reactionsBar) {
      els.reactionsBar.addEventListener('click', function (event) {
        const btn = event.target.closest('.dw-react-btn');
        if (!btn) return;
        const emoji = btn.dataset.reaction;
        if (emoji) sendReaction(emoji);
      });
    }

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
      bindEvents();
    },

    joinRoom: subscribeRoomStreams,
    leaveRoom: unsubscribeRoomStreams,
    addToPlaylist: addToPlaylist,
    playNextEpisode: playNextEpisode,
    highlightCurrentInPlaylist: highlightCurrentInPlaylist,
    clearUnread: clearUnread,
    sendReaction: sendReaction
  };
})();