/**
 * CINEFLUX — Community & Smart Features Module (Inspired by the best of YouCine)
 * #1 Shorts / Cortes Verticais 9:16 (with direct "Assistir Filme Completo")
 * #3 Community Comments & Star Ratings (with replies, likes & author-only delete)
 * #5 Parental Control with 4-digit PIN (Age Rating Lock + Kids Mode Lock)
 * #6 Referral Program ("Indique e Ganhe +3 dias grátis") connected to Billing
 * #7 Deep Link Share (#filme=<id>) & Broken Stream / Issue Reporting + Admin Queue
 * #8 Smart TV QR Code Pairing & Connected Devices Manager
 */
window.CineFluxFeatures = (function () {
  const COMMENTS_KEY = 'cineflux_comments_v1';
  const PARENTAL_KEY = 'cineflux_parental_v1';
  const REFERRAL_KEY = 'cineflux_referral_v1';
  const REPORTS_KEY = 'cineflux_reports_v1';
  const DEVICES_KEY = 'cineflux_devices_v1';

  const SEED_COMMENTS = {
    'horizonte-zero': [
      {
        id: 'c_seed_1',
        authorId: 'seed_lucas',
        authorName: 'Lucas M.',
        authorInitial: 'L',
        stars: 5,
        text: 'Fotografia cyberpunk absurda em 4K! O episódio 4 da primeira temporada me deixou sem fôlego.',
        date: 'Há 2 dias',
        likes: 24,
        replies: [
          { id: 'r_seed_1', authorName: 'Camila R.', text: 'Concordo demais! A trilha sonora lembra muito Blade Runner.', date: 'Há 1 dia' }
        ]
      },
      {
        id: 'c_seed_2',
        authorId: 'seed_rafa',
        authorName: 'Rafael S.',
        authorInitial: 'R',
        stars: 5,
        text: 'Dublagem PT-BR impecável, já terminei a 2ª temporada esperando a terceira!',
        date: 'Há 5 horas',
        likes: 11,
        replies: []
      }
    ],
    'imperio-cinzas': [
      {
        id: 'c_seed_3',
        authorId: 'seed_ana',
        authorName: 'Ana Paula',
        authorInitial: 'A',
        stars: 5,
        text: 'Nível HBO de produção! A Rainha Valéria rouba todas as cenas.',
        date: 'Ontem',
        likes: 19,
        replies: []
      }
    ],
    'kurogane': [
      {
        id: 'c_seed_4',
        authorId: 'seed_ken',
        authorName: 'Matheus K.',
        authorInitial: 'M',
        stars: 5,
        text: 'Animação das lutas com a katana do Vazio está nível filme de cinema! Simuldub perfeito.',
        date: 'Há 3 horas',
        likes: 31,
        replies: []
      }
    ],
    'sombra-do-rio': [
      {
        id: 'c_seed_5',
        authorId: 'seed_bruno',
        authorName: 'Bruno V.',
        authorInitial: 'B',
        stars: 5,
        text: 'Cinema nacional de altíssimo nível! A cena na chuva no porto é insana.',
        date: 'Há 1 dia',
        likes: 15,
        replies: []
      }
    ]
  };

  const state = {
    comments: {},
    parental: {
      enabled: false,
      pin: '1234',
      maxAge: '14', // locks titles above this rating when enabled
      lockKids: true
    },
    referral: {
      code: '',
      invitedCount: 0,
      bonusDaysEarned: 0
    },
    reports: [],
    devices: [],
    shortIndex: 0,
    pendingPinSuccess: null,
    pendingReportItemId: null,
    selectedCommentStars: 5,
    callbacks: {}
  };

  const dom = {};

  function cacheDom() {
    // #1 Shorts
    dom.shortsFeed = document.getElementById('shorts-feed');
    dom.btnShortPrev = document.getElementById('btn-short-prev');
    dom.btnShortNext = document.getElementById('btn-short-next');

    // #5 Parental PIN Modal & Settings
    dom.pinModal = document.getElementById('pin-modal');
    dom.pinHeading = document.getElementById('pin-modal-heading');
    dom.pinSub = document.getElementById('pin-modal-sub');
    dom.pinBoxes = document.querySelectorAll('.pin-digit-box');
    dom.pinError = document.getElementById('pin-modal-error');
    dom.btnPinConfirm = document.getElementById('btn-pin-confirm');
    dom.btnClosePin = document.getElementById('btn-close-pin');
    dom.btnCancelPin = document.getElementById('btn-cancel-pin');

    dom.setParentalEnabled = document.getElementById('set-parental-enabled');
    dom.setParentalPin = document.getElementById('set-parental-pin');
    dom.setParentalAge = document.getElementById('set-parental-age');
    dom.setParentalKids = document.getElementById('set-parental-kids');
    dom.btnSaveParental = document.getElementById('btn-save-parental');
    dom.parentalBadge = document.getElementById('settings-parental-badge');

    // #6 Referral Modal
    dom.referralModal = document.getElementById('referral-modal');
    dom.btnCloseReferral = document.getElementById('btn-close-referral');
    dom.referralLinkInput = document.getElementById('referral-link-input');
    dom.referralCodeDisplay = document.getElementById('referral-code-display');
    dom.referralCountEl = document.getElementById('referral-invited-count');
    dom.referralDaysEl = document.getElementById('referral-bonus-days');
    dom.btnCopyReferral = document.getElementById('btn-copy-referral');
    dom.btnWhatsappReferral = document.getElementById('btn-whatsapp-referral');
    dom.btnSimReferral = document.getElementById('btn-sim-referral');

    // #7 Report Modal & Studio Queue
    dom.reportModal = document.getElementById('report-modal');
    dom.btnCloseReport = document.getElementById('btn-close-report');
    dom.reportTitleLabel = document.getElementById('report-movie-name');
    dom.reportReason = document.getElementById('report-reason');
    dom.reportDetails = document.getElementById('report-details');
    dom.formReport = document.getElementById('form-report-issue');
    dom.studioReportsList = document.getElementById('studio-reports-list');
    dom.studioReportsCount = document.getElementById('studio-reports-count');

    // #8 TV QR Pairing & Connected Devices Modal
    dom.tvModal = document.getElementById('tv-devices-modal');
    dom.btnCloseTv = document.getElementById('btn-close-tv');
    dom.tvQrCanvas = document.getElementById('tv-qr-canvas');
    dom.tvPairCode = document.getElementById('tv-pair-code');
    dom.tvInputCode = document.getElementById('tv-input-code');
    dom.btnPairTv = document.getElementById('btn-pair-tv');
    dom.tvDevicesList = document.getElementById('tv-devices-list');
    dom.tvLimitBadge = document.getElementById('tv-limit-badge');
  }

  /* ========================================================================
     STORAGE
     ======================================================================== */
  function loadAll() {
    try {
      const c = JSON.parse(localStorage.getItem(COMMENTS_KEY) || 'null');
      state.comments = c || JSON.parse(JSON.stringify(SEED_COMMENTS));
    } catch { state.comments = JSON.parse(JSON.stringify(SEED_COMMENTS)); }

    try {
      const p = JSON.parse(localStorage.getItem(PARENTAL_KEY) || 'null');
      if (p) state.parental = { ...state.parental, ...p };
    } catch {}

    try {
      const r = JSON.parse(localStorage.getItem(REFERRAL_KEY) || 'null');
      if (r && r.code) state.referral = { ...state.referral, ...r };
      else state.referral.code = `CINE-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    } catch {
      state.referral.code = 'CINE-VIP26';
    }

    try {
      const rep = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
      state.reports = Array.isArray(rep) ? rep : [];
    } catch { state.reports = []; }

    try {
      const dev = JSON.parse(localStorage.getItem(DEVICES_KEY) || 'null');
      if (Array.isArray(dev) && dev.length) {
        state.devices = dev;
      } else {
        state.devices = [
          { id: 'dev_this', name: 'Navegador Web (Este dispositivo)', type: 'desktop', location: 'Brasil · Sessão Atual', current: true, connectedAt: 'Agora' }
        ];
      }
    } catch {
      state.devices = [{ id: 'dev_this', name: 'Navegador Web (Este dispositivo)', type: 'desktop', location: 'Brasil · Sessão Atual', current: true, connectedAt: 'Agora' }];
    }
  }

  function saveComments() { try { localStorage.setItem(COMMENTS_KEY, JSON.stringify(state.comments)); } catch {} }
  function saveParental() { try { localStorage.setItem(PARENTAL_KEY, JSON.stringify(state.parental)); } catch {} }
  function saveReferral() { try { localStorage.setItem(REFERRAL_KEY, JSON.stringify(state.referral)); } catch {} }
  function saveReports() { try { localStorage.setItem(REPORTS_KEY, JSON.stringify(state.reports)); } catch {} }
  function saveDevices() { try { localStorage.setItem(DEVICES_KEY, JSON.stringify(state.devices)); } catch {} }

  function getActiveActor() {
    if (typeof state.callbacks.getActiveProfile === 'function') {
      return state.callbacks.getActiveProfile();
    }
    return { id: 'guest', name: 'Visitante', initial: 'V', isKids: false };
  }

  function syncBodyScroll() {
    const open =
      (dom.pinModal && !dom.pinModal.hidden) ||
      (dom.referralModal && !dom.referralModal.hidden) ||
      (dom.reportModal && !dom.reportModal.hidden) ||
      (dom.tvModal && !dom.tvModal.hidden) ||
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) ||
      (window.CineFluxStudio && window.CineFluxStudio.isModalOpen()) ||
      (window.CineFluxBilling && window.CineFluxBilling.isModalOpen()) ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', open);
  }

  /* ========================================================================
     #1 SHORTS / CORTES VERTICAIS 9:16 (TikTok / YouCine QuickMovie Style)
     ======================================================================== */
  function renderShorts(catalog) {
    if (!dom.shortsFeed) return;
    const list = (catalog || []).slice(0, 12);
    dom.shortsFeed.innerHTML = list.map((item, idx) => {
      const commentCount = (state.comments[item.id] || []).length;
      const saved = state.callbacks.isInMyList ? state.callbacks.isInMyList(item.id) : false;
      const liked = state.callbacks.isLiked ? state.callbacks.isLiked(item.id) : false;
      const typeLabel = item.type === 'anime' ? 'ANIME 4K' : item.type === 'series' ? 'SÉRIE 4K' : 'FILME 4K';
      const baseLikes = 120 + ((idx * 47) % 380) + (liked ? 1 : 0);

      return `
        <article class="short-slide" data-short-idx="${idx}">
          <div class="short-phone-frame">
            <img class="short-bg-media" src="${item.poster}" alt="${item.title}" loading="lazy">
            <div class="short-scrim"></div>

            <div class="short-top-bar">
              <span class="card-pill card-pill-new">${typeLabel}</span>
              <span class="tech-badge tech-dub">${item.country || 'Internacional'}</span>
              <span class="age-badge age-${item.rating}">${item.rating}</span>
            </div>

            <div class="short-right-rail">
              <button class="short-rail-btn ${liked ? 'active' : ''}" data-short-like="${item.id}" type="button" title="Curtir">
                <span class="short-rail-icon">❤️</span>
                <span>${baseLikes}</span>
              </button>
              <button class="short-rail-btn" data-detail-id="${item.id}" type="button" title="Ver comentários">
                <span class="short-rail-icon">💬</span>
                <span>${commentCount}</span>
              </button>
              <button class="short-rail-btn ${saved ? 'active' : ''}" data-short-list="${item.id}" type="button" title="Minha Lista">
                <span class="short-rail-icon">${saved ? '✓' : '+'}</span>
                <span>Lista</span>
              </button>
              <button class="short-rail-btn" data-share-id="${item.id}" type="button" title="Compartilhar link">
                <span class="short-rail-icon">🔗</span>
                <span>Enviar</span>
              </button>
            </div>

            <div class="short-bottom-info">
              <span class="short-tagline">${item.tagline || 'Prévia em destaque no CINEFLUX'}</span>
              <h2 class="short-title">${item.title}</h2>
              <p class="short-desc">${item.synopsis}</p>
              <div class="short-meta-line">
                <span class="star-score">★ ${item.score}</span>
                <span>·</span>
                <span>${item.year}</span>
                <span>·</span>
                <span>${item.genres.slice(0, 2).join(' · ')}</span>
              </div>
              <div class="short-cta-row">
                <button class="btn btn-white btn-sm" data-play-id="${item.id}" type="button">▶ Assistir Completo</button>
                <button class="btn btn-glass btn-sm" data-detail-id="${item.id}" type="button">ℹ Detalhes</button>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function scrollShortBy(dir) {
    if (!dom.shortsFeed) return;
    const h = dom.shortsFeed.clientHeight || 620;
    dom.shortsFeed.scrollBy({ top: dir * h, behavior: 'smooth' });
  }

  /* ========================================================================
     #3 COMMUNITY COMMENTS & RATINGS (Inside Detail Modal)
     ======================================================================== */
  function getCommunityStats(itemId) {
    const list = state.comments[itemId] || [];
    if (!list.length) return { count: 0, avg: null };
    const sum = list.reduce((acc, c) => acc + (Number(c.stars) || 5), 0);
    return { count: list.length, avg: (sum / list.length).toFixed(1) };
  }

  function renderCommentsHTML(item) {
    const list = state.comments[item.id] || [];
    const stats = getCommunityStats(item.id);
    const active = getActiveActor();

    return `
      <div class="modal-section" id="modal-comments-section">
        <div class="modal-section-head">
          <div>
            <h3>Avaliações & Comentários (${stats.count})</h3>
            ${stats.avg ? `<span class="community-avg">Nota da comunidade: ★ ${stats.avg} / 5.0</span>` : '<span class="community-avg">Seja o primeiro a avaliar este título!</span>'}
          </div>
        </div>

        <form class="comment-composer" data-comment-form="${item.id}">
          <div class="star-picker-row">
            <span>Sua nota como <strong>${active.name}</strong>:</span>
            <div class="star-picker" data-star-picker="${item.id}">
              ${[1, 2, 3, 4, 5].map((n) => `
                <button type="button" class="star-pick-btn ${n <= state.selectedCommentStars ? 'active' : ''}" data-pick-star="${n}" aria-label="${n} estrelas">★</button>
              `).join('')}
            </div>
          </div>
          <div class="comment-input-row">
            <input type="text" class="text-input comment-text-input" placeholder="Escreva o que achou de ${item.title}..." maxlength="280" required>
            <button type="submit" class="btn btn-primary btn-sm">Publicar</button>
          </div>
        </form>

        <div class="comments-list">
          ${list.length ? list.map((c) => {
            const isMine = c.authorId === active.id;
            const starsStr = '★'.repeat(c.stars || 5) + '☆'.repeat(5 - (c.stars || 5));
            return `
              <div class="comment-card" data-comment-id="${c.id}">
                <div class="comment-head">
                  <div class="comment-author-wrap">
                    <span class="comment-avatar">${c.authorInitial || c.authorName.charAt(0).toUpperCase()}</span>
                    <div>
                      <strong>${c.authorName}</strong>
                      <span class="comment-date">${c.date}</span>
                    </div>
                  </div>
                  <span class="comment-stars" aria-label="${c.stars} de 5 estrelas">${starsStr}</span>
                </div>
                <p class="comment-body">${escapeHtml(c.text)}</p>
                <div class="comment-actions">
                  <button type="button" class="comment-act-btn" data-like-comment="${item.id}|${c.id}">👍 Útil (${c.likes || 0})</button>
                  <button type="button" class="comment-act-btn" data-toggle-reply="${c.id}">💬 Responder</button>
                  ${isMine ? `<button type="button" class="comment-act-btn comment-del-btn" data-delete-comment="${item.id}|${c.id}">🗑 Apagar</button>` : ''}
                </div>

                <form class="reply-form" data-reply-form="${item.id}|${c.id}" hidden>
                  <input type="text" class="text-input reply-input" placeholder="Responder para ${c.authorName}..." maxlength="200">
                  <button type="submit" class="btn btn-glass btn-sm">Enviar</button>
                </form>

                ${(c.replies && c.replies.length) ? `
                  <div class="comment-replies">
                    ${c.replies.map((r) => `
                      <div class="reply-item">
                        <strong>${escapeHtml(r.authorName)}</strong> <span class="comment-date">${r.date}</span>
                        <p>${escapeHtml(r.text)}</p>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') : '<p class="comments-empty">Nenhum comentário ainda. Compartilhe sua opinião acima!</p>'}
        </div>
      </div>
    `;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindCommentsInsideModal(container, item) {
    const form = container.querySelector('[data-comment-form]');
    if (!form) return;

    container.querySelectorAll('[data-pick-star]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedCommentStars = parseInt(btn.dataset.pickStar, 10);
        container.querySelectorAll('[data-pick-star]').forEach((b) => {
          b.classList.toggle('active', parseInt(b.dataset.pickStar, 10) <= state.selectedCommentStars);
        });
      });
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('.comment-text-input');
      const text = input.value.trim();
      if (text.length < 2) return;
      const active = getActiveActor();
      if (!state.comments[item.id]) state.comments[item.id] = [];
      state.comments[item.id].unshift({
        id: `c_${Date.now()}`,
        authorId: active.id,
        authorName: active.name,
        authorInitial: active.initial || active.name.charAt(0).toUpperCase(),
        stars: state.selectedCommentStars,
        text,
        date: 'Agora mesmo',
        likes: 0,
        replies: []
      });
      saveComments();
      window.CineFluxToast?.('Avaliação publicada com sucesso!');
      state.callbacks.refreshDetailModal?.(item);
    });

    container.querySelectorAll('[data-like-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [itemId, cid] = btn.dataset.likeComment.split('|');
        const c = (state.comments[itemId] || []).find((x) => x.id === cid);
        if (!c) return;
        c.likes = (c.likes || 0) + 1;
        saveComments();
        state.callbacks.refreshDetailModal?.(item);
      });
    });

    container.querySelectorAll('[data-delete-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [itemId, cid] = btn.dataset.deleteComment.split('|');
        const active = getActiveActor();
        const c = (state.comments[itemId] || []).find((x) => x.id === cid);
        if (!c || c.authorId !== active.id) return;
        state.comments[itemId] = (state.comments[itemId] || []).filter((x) => x.id !== cid);
        saveComments();
        window.CineFluxToast?.('Seu comentário foi removido.');
        state.callbacks.refreshDetailModal?.(item);
      });
    });

    container.querySelectorAll('[data-toggle-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = btn.closest('.comment-card');
        const rForm = card && card.querySelector('.reply-form');
        if (rForm) {
          rForm.hidden = !rForm.hidden;
          if (!rForm.hidden) rForm.querySelector('.reply-input')?.focus();
        }
      });
    });

    container.querySelectorAll('[data-reply-form]').forEach((rForm) => {
      rForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const [itemId, cid] = rForm.dataset.replyForm.split('|');
        const input = rForm.querySelector('.reply-input');
        const text = input.value.trim();
        if (!text) return;
        const c = (state.comments[itemId] || []).find((x) => x.id === cid);
        if (!c) return;
        const active = getActiveActor();
        if (!c.replies) c.replies = [];
        c.replies.push({
          id: `r_${Date.now()}`,
          authorName: active.name,
          text,
          date: 'Agora'
        });
        saveComments();
        state.callbacks.refreshDetailModal?.(item);
      });
    });
  }

  /* ========================================================================
     #5 PARENTAL CONTROL WITH 4-DIGIT PIN
     ======================================================================== */
  const AGE_ORDER = { L: 0, '10': 10, '12': 12, '14': 14, '16': 16, '18': 18 };

  function isRatingRestricted(rating) {
    if (!state.parental.enabled) return false;
    const itemAge = AGE_ORDER[String(rating)] ?? 14;
    const limitAge = AGE_ORDER[String(state.parental.maxAge)] ?? 14;
    return itemAge > limitAge;
  }

  function requirePin(reasonText, onUnlocked) {
    if (!state.parental.enabled) {
      onUnlocked?.();
      return;
    }
    state.pendingPinSuccess = onUnlocked;
    dom.pinHeading.textContent = 'Controle Parental · PIN';
    dom.pinSub.textContent = reasonText || 'Digite o PIN de 4 dígitos para continuar.';
    dom.pinError.hidden = true;
    dom.pinBoxes.forEach((b) => { b.value = ''; });
    dom.pinModal.hidden = false;
    document.body.classList.add('no-scroll');
    setTimeout(() => dom.pinBoxes[0]?.focus(), 40);
  }

  function closePinModal() {
    state.pendingPinSuccess = null;
    if (dom.pinModal) dom.pinModal.hidden = true;
    syncBodyScroll();
  }

  function verifyPinEntry() {
    const code = [...dom.pinBoxes].map((b) => b.value.trim()).join('');
    if (code.length < 4) {
      dom.pinError.textContent = 'Digite os 4 dígitos do PIN.';
      dom.pinError.hidden = false;
      return;
    }
    if (code !== state.parental.pin) {
      dom.pinError.textContent = 'PIN incorreto. Tente novamente (padrão inicial: 1234).';
      dom.pinError.hidden = false;
      dom.pinBoxes.forEach((b) => { b.value = ''; });
      dom.pinBoxes[0]?.focus();
      return;
    }
    const cb = state.pendingPinSuccess;
    closePinModal();
    window.CineFluxToast?.('PIN confirmado!');
    cb?.();
  }

  function syncParentalSettingsUI() {
    if (!dom.setParentalEnabled) return;
    dom.setParentalEnabled.checked = state.parental.enabled;
    dom.setParentalPin.value = state.parental.pin;
    dom.setParentalAge.value = state.parental.maxAge;
    dom.setParentalKids.checked = state.parental.lockKids;
    if (dom.parentalBadge) {
      dom.parentalBadge.textContent = state.parental.enabled ? `Ativo (Bloqueia > ${state.parental.maxAge})` : 'Desativado';
      dom.parentalBadge.className = state.parental.enabled ? 'status-pill status-live' : 'status-pill status-local';
    }
  }

  function guardPlay(item, onAllowed) {
    if (isRatingRestricted(item.rating)) {
      requirePin(`"${item.title}" tem classificação ${item.rating} anos. Digite seu PIN de 4 dígitos para liberar.`, onAllowed);
      return;
    }
    onAllowed();
  }

  function guardLeaveKids(currentProfile, targetProfile, onAllowed) {
    if (state.parental.enabled && state.parental.lockKids && currentProfile?.isKids && !targetProfile?.isKids) {
      requirePin('Digite o PIN de 4 dígitos para sair do Modo Kids.', onAllowed);
      return;
    }
    onAllowed();
  }

  /* ========================================================================
     #6 REFERRAL ("INDIQUE E GANHE +3 DIAS GRÁTIS")
     ======================================================================== */
  function getReferralUrl() {
    const base = window.location.href.split('#')[0];
    return `${base}#convite=${state.referral.code}`;
  }

  function openReferralModal() {
    if (!dom.referralModal) cacheDom();
    dom.referralCodeDisplay.textContent = state.referral.code;
    dom.referralLinkInput.value = getReferralUrl();
    dom.referralCountEl.textContent = state.referral.invitedCount;
    dom.referralDaysEl.textContent = `+${state.referral.bonusDaysEarned} dias`;
    dom.referralModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeReferralModal() {
    if (dom.referralModal) dom.referralModal.hidden = true;
    syncBodyScroll();
  }

  /* ========================================================================
     #7 DEEP LINK SHARE (#filme=<id>) & ISSUE REPORTING + ADMIN QUEUE
     ======================================================================== */
  function shareTitle(item) {
    if (!item) return;
    const base = window.location.href.split('#')[0];
    const url = `${base}#filme=${encodeURIComponent(item.id)}`;
    const text = `Assista "${item.title}" em 4K UHD no CINEFLUX!`;

    if (navigator.share) {
      navigator.share({ title: item.title, text, url }).catch(() => {
        navigator.clipboard?.writeText(url).catch(() => {});
        window.CineFluxToast?.(`Link de "${item.title}" copiado!`);
      });
    } else {
      navigator.clipboard?.writeText(url).catch(() => {});
      window.CineFluxToast?.(`Link direto copiado: #filme=${item.id}`);
    }
  }

  function openReportModal(item) {
    if (!item) return;
    if (!dom.reportModal) cacheDom();
    state.pendingReportItemId = item.id;
    dom.reportTitleLabel.textContent = item.title;
    dom.formReport.reset();
    dom.reportModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeReportModal() {
    state.pendingReportItemId = null;
    if (dom.reportModal) dom.reportModal.hidden = true;
    syncBodyScroll();
  }

  function renderStudioReports() {
    const openCount = state.reports.filter((r) => !r.resolved).length;
    if (dom.studioReportsCount) {
      dom.studioReportsCount.textContent = openCount;
      dom.studioReportsCount.hidden = openCount === 0;
    }
    if (!dom.studioReportsList) return;
    if (!state.reports.length) {
      dom.studioReportsList.innerHTML = `
        <div class="empty-state" style="padding:36px 20px;">
          <div class="empty-icon">✅</div>
          <h3>Nenhum problema reportado</h3>
          <p>Quando algum usuário relatar link quebrado, áudio ou legenda no player, o aviso aparecerá aqui para você corrigir.</p>
        </div>
      `;
      return;
    }

    dom.studioReportsList.innerHTML = state.reports.map((rep) => `
      <div class="manage-item-row ${rep.resolved ? 'report-resolved' : ''}">
        <div class="manage-info">
          <div class="manage-title-line">
            <strong>${escapeHtml(rep.itemTitle)}</strong>
            <span class="tech-badge ${rep.resolved ? 'tech-dub' : 'tech-4k'}">${rep.resolved ? 'RESOLVIDO' : rep.reason}</span>
          </div>
          <p class="manage-meta">Por ${escapeHtml(rep.reporter)} · ${rep.date}${rep.details ? ` · "${escapeHtml(rep.details)}"` : ''}</p>
        </div>
        <div class="manage-actions">
          ${!rep.resolved ? `<button class="btn btn-glass btn-sm" data-resolve-report="${rep.id}" type="button">✓ Resolver</button>` : ''}
          <button class="btn btn-ghost-sm manage-del-btn" data-remove-report="${rep.id}" type="button">Apagar</button>
        </div>
      </div>
    `).join('');
  }

  /* ========================================================================
     #8 SMART TV QR CODE PAIRING & CONNECTED DEVICES
     ======================================================================== */
  function getScreenLimit() {
    const st = window.CineFluxBilling ? window.CineFluxBilling.getStatus() : null;
    if (st && st.mode === 'subscribed') {
      const pid = st.subscription.planId;
      if (pid === 'basic') return 1;
      if (pid === 'standard') return 2;
      return 4;
    }
    return 4; // 7-day trial allows up to 4 screens
  }

  function drawMiniQr(canvas, code) {
    if (!canvas) return;
    const size = 21;
    const scale = 6;
    const pad = 10;
    const dim = size * scale + pad * 2;
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, dim, dim);

    const finder = (gx, gy) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          if (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)) {
            ctx.fillStyle = '#090a0f';
            ctx.fillRect(pad + (gx + c) * scale, pad + (gy + r) * scale, scale, scale);
          }
        }
      }
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);

    let seed = 1337;
    for (let i = 0; i < code.length; i++) seed = Math.imul(seed ^ code.charCodeAt(i), 2654435761);
    ctx.fillStyle = '#090a0f';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const res = (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (res) continue;
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        if ((seed & 1) === 1) ctx.fillRect(pad + c * scale, pad + r * scale, scale, scale);
      }
    }
  }

  function openTvDevicesModal() {
    if (!dom.tvModal) cacheDom();
    const pairCode = `TV-${Math.random().toString(36).slice(2, 5).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    dom.tvPairCode.textContent = pairCode;
    drawMiniQr(dom.tvQrCanvas, pairCode);
    renderDevicesList();
    dom.tvModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeTvDevicesModal() {
    if (dom.tvModal) dom.tvModal.hidden = true;
    syncBodyScroll();
  }

  function renderDevicesList() {
    const limit = getScreenLimit();
    dom.tvLimitBadge.textContent = `${state.devices.length} de ${limit} ${limit === 1 ? 'tela' : 'telas'} em uso`;
    dom.tvDevicesList.innerHTML = state.devices.map((d) => {
      const icon = d.type === 'tv' ? '📺' : d.type === 'mobile' ? '📱' : '💻';
      return `
        <div class="device-row">
          <div class="device-left">
            <span class="device-icon">${icon}</span>
            <div>
              <strong>${escapeHtml(d.name)}</strong>
              <p>${escapeHtml(d.location)} · ${d.connectedAt}</p>
            </div>
          </div>
          ${d.current
            ? '<span class="tech-badge tech-dub">ESTE APARELHO</span>'
            : `<button type="button" class="btn btn-ghost-sm manage-del-btn" data-disconnect-dev="${d.id}">Desconectar</button>`
          }
        </div>
      `;
    }).join('');
  }

  /* ========================================================================
     BIND ALL FEATURE EVENTS
     ======================================================================== */
  function bindEvents() {
    // #1 Shorts controls
    dom.btnShortPrev?.addEventListener('click', () => scrollShortBy(-1));
    dom.btnShortNext?.addEventListener('click', () => scrollShortBy(1));

    // #5 Parental PIN boxes
    dom.pinBoxes.forEach((box, idx) => {
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '').slice(-1);
        if (box.value && idx < dom.pinBoxes.length - 1) dom.pinBoxes[idx + 1].focus();
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && idx > 0) dom.pinBoxes[idx - 1].focus();
        else if (e.key === 'Enter') verifyPinEntry();
      });
    });
    dom.btnPinConfirm?.addEventListener('click', verifyPinEntry);
    dom.btnClosePin?.addEventListener('click', closePinModal);
    dom.btnCancelPin?.addEventListener('click', closePinModal);
    dom.pinModal?.addEventListener('click', (e) => { if (e.target === dom.pinModal) closePinModal(); });

    dom.btnSaveParental?.addEventListener('click', () => {
      const pinVal = (dom.setParentalPin.value || '').replace(/\D/g, '');
      if (pinVal.length !== 4) {
        window.CineFluxToast?.('O PIN do Controle Parental precisa ter exatamente 4 números.');
        return;
      }
      state.parental.enabled = dom.setParentalEnabled.checked;
      state.parental.pin = pinVal;
      state.parental.maxAge = dom.setParentalAge.value;
      state.parental.lockKids = dom.setParentalKids.checked;
      saveParental();
      syncParentalSettingsUI();
      window.CineFluxToast?.(state.parental.enabled ? `Controle Parental ativado (PIN salvo)!` : 'Controle Parental desativado.');
    });

    // #6 Referral modal
    dom.btnCloseReferral?.addEventListener('click', closeReferralModal);
    dom.referralModal?.addEventListener('click', (e) => { if (e.target === dom.referralModal) closeReferralModal(); });
    dom.btnCopyReferral?.addEventListener('click', () => {
      navigator.clipboard?.writeText(dom.referralLinkInput.value).catch(() => {});
      window.CineFluxToast?.('Link de convite copiado! Envie para ganhar +3 dias grátis.');
    });
    dom.btnWhatsappReferral?.addEventListener('click', () => {
      const msg = encodeURIComponent(`Assista filmes, séries e animes em 4K grátis por 7 dias no CINEFLUX! Use meu convite: ${getReferralUrl()}`);
      window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
    });
    dom.btnSimReferral?.addEventListener('click', () => {
      state.referral.invitedCount += 1;
      state.referral.bonusDaysEarned += 3;
      saveReferral();
      window.CineFluxBilling?.addBonusDays(3);
      openReferralModal();
      window.CineFluxToast?.('🎉 Amigo cadastrado! +3 dias grátis adicionados à sua conta!');
    });

    // #7 Report modal & Studio reports queue
    dom.btnCloseReport?.addEventListener('click', closeReportModal);
    dom.reportModal?.addEventListener('click', (e) => { if (e.target === dom.reportModal) closeReportModal(); });
    dom.formReport?.addEventListener('submit', (e) => {
      e.preventDefault();
      const item = state.callbacks.findItem?.(state.pendingReportItemId);
      const active = getActiveActor();
      state.reports.unshift({
        id: `rep_${Date.now()}`,
        itemId: state.pendingReportItemId,
        itemTitle: item ? item.title : 'Título',
        reason: dom.reportReason.value,
        details: dom.reportDetails.value.trim(),
        reporter: active.name,
        date: new Date().toLocaleDateString('pt-BR'),
        resolved: false
      });
      saveReports();
      renderStudioReports();
      closeReportModal();
      window.CineFluxToast?.('Relato enviado ao Estúdio CINEFLUX! Obrigado por avisar.');
    });

    dom.studioReportsList?.addEventListener('click', (e) => {
      const resBtn = e.target.closest('[data-resolve-report]');
      const delBtn = e.target.closest('[data-remove-report]');
      if (resBtn) {
        const rep = state.reports.find((r) => r.id === resBtn.dataset.resolveReport);
        if (rep) rep.resolved = true;
        saveReports();
        renderStudioReports();
        window.CineFluxToast?.('Relato marcado como resolvido.');
      } else if (delBtn) {
        state.reports = state.reports.filter((r) => r.id !== delBtn.dataset.removeReport);
        saveReports();
        renderStudioReports();
      }
    });

    // #8 Smart TV QR Pairing & Devices
    dom.btnCloseTv?.addEventListener('click', closeTvDevicesModal);
    dom.tvModal?.addEventListener('click', (e) => { if (e.target === dom.tvModal) closeTvDevicesModal(); });
    dom.btnPairTv?.addEventListener('click', () => {
      const limit = getScreenLimit();
      if (state.devices.length >= limit) {
        window.CineFluxToast?.(`Limite de ${limit} telas do seu plano atingido. Desconecte um aparelho ou faça upgrade.`);
        return;
      }
      const typed = (dom.tvInputCode.value || '').trim().toUpperCase();
      const label = typed ? `Smart TV (${typed})` : `Smart TV 4K · Sala #${state.devices.length}`;
      state.devices.push({
        id: `dev_${Date.now()}`,
        name: label,
        type: 'tv',
        location: 'Pareada via QR / Código',
        current: false,
        connectedAt: 'Conectada agora'
      });
      dom.tvInputCode.value = '';
      saveDevices();
      renderDevicesList();
      window.CineFluxToast?.(`📺 ${label} conectada à sua conta!`);
    });

    dom.tvDevicesList?.addEventListener('click', (e) => {
      const disc = e.target.closest('[data-disconnect-dev]');
      if (!disc) return;
      state.devices = state.devices.filter((d) => d.id !== disc.dataset.disconnectDev);
      saveDevices();
      renderDevicesList();
      window.CineFluxToast?.('Dispositivo desconectado da conta.');
    });

    // Global triggers
    document.getElementById('btn-popover-referral')?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openReferralModal();
    });
    document.getElementById('btn-popover-tv')?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openTvDevicesModal();
    });
    document.getElementById('btn-billing-open-referral')?.addEventListener('click', () => {
      window.CineFluxBilling?.closeModal();
      openReferralModal();
    });
    document.getElementById('footer-open-referral')?.addEventListener('click', openReferralModal);
    document.getElementById('footer-open-tv')?.addEventListener('click', openTvDevicesModal);

    // Escape closes feature modals
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dom.pinModal && !dom.pinModal.hidden) closePinModal();
        else if (dom.reportModal && !dom.reportModal.hidden) closeReportModal();
        else if (dom.referralModal && !dom.referralModal.hidden) closeReferralModal();
        else if (dom.tvModal && !dom.tvModal.hidden) closeTvDevicesModal();
      }
    });
  }

  function handleUrlHash() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#filme=')) {
      const id = decodeURIComponent(hash.slice(7));
      const item = state.callbacks.findItem?.(id);
      if (item) {
        setTimeout(() => state.callbacks.openDetailModal?.(item), 180);
      }
    } else if (hash.startsWith('#convite=')) {
      const code = decodeURIComponent(hash.slice(9));
      setTimeout(() => {
        window.CineFluxToast?.(`Convite ${code} detectado! Você ganhou 7 dias grátis para explorar o CINEFLUX.`);
      }, 300);
    }
  }

  function init(callbacks = {}) {
    cacheDom();
    state.callbacks = callbacks;
    loadAll();
    bindEvents();
    syncParentalSettingsUI();
    renderStudioReports();
    handleUrlHash();
    window.addEventListener('hashchange', handleUrlHash);
  }

  function reloadFromStorage() {
    loadAll();
    syncParentalSettingsUI();
    renderStudioReports();
  }

  return {
    init,
    renderShorts,
    renderCommentsHTML,
    bindCommentsInsideModal,
    getCommunityStats,
    guardPlay,
    guardLeaveKids,
    shareTitle,
    openReportModal,
    openReferralModal,
    openTvDevicesModal,
    renderStudioReports,
    syncParentalSettingsUI,
    reloadFromStorage,
    isModalOpen: () => Boolean(
      (dom.pinModal && !dom.pinModal.hidden) ||
      (dom.referralModal && !dom.referralModal.hidden) ||
      (dom.reportModal && !dom.reportModal.hidden) ||
      (dom.tvModal && !dom.tvModal.hidden)
    )
  };
})();
