/**
 * CINEFLUX — Core Application Controller (Netflix × HBO Max × YouCine)
 * Handles Profiles (with Kids mode), Auto-Rotating Hero Showcase, Studio Hubs,
 * Dynamic Carousels + Top 10 Brasil, Continue Watching, Multi-Filter Browse Catalog,
 * Instant Live Search, Rich Detail Modal with Seasons/Episodes, Settings & Optional TMDB.
 */
(function () {
  const STORAGE_KEY = 'cineflux_state_v1';

  const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, #e50914 0%, #9333ea 100%)',
    'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
    'linear-gradient(135deg, #0ea5e9 0%, #10b981 100%)',
    'linear-gradient(135deg, #f59e0b 0%, #ec4899 100%)',
    'linear-gradient(135deg, #ef4444 0%, #f97316 100%)',
    'linear-gradient(135deg, #14b8a6 0%, #6366f1 100%)'
  ];

  const appState = {
    catalog: [...window.CINEFLUX_DATA.catalog],
    tmdbItems: [],
    isTmdbLive: false,
    tmdbApiKey: '',
    activeProfileId: 'guest',
    accountProfiles: {}, // { [userId]: [ { id, name, initial, tag, gradient, isKids, isPrimary } ] }
    selectedNewColor: AVATAR_GRADIENTS[1],
    activeView: 'inicio', // inicio | shorts | filmes | series | animes | bombando | minha-lista | hub:<id> | person:<name>
    activeRankTab: 'all', // all | movie | series | anime | rated
    browseFilters: {
      genre: 'all',
      country: 'all',
      year: 'all',
      audio: 'all',
      quality: 'all',
      sort: 'trending'
    },
    activeHubId: null,
    heroIndex: 0,
    heroTimer: null,
    heroPaused: false,
    modalItemId: null,
    modalSeason: 1,
    prefs: {
      audio: 'pt-BR',
      subtitle: 'pt-BR',
      quality: '4K'
    },
    // Per-profile data
    myLists: {
      guest: []
    },
    likes: {},
    history: {
      guest: {}
    },
    notifRead: false
  };

  const dom = {};

  function cacheDom() {
    dom.ambientGlow = document.getElementById('ambient-glow');
    dom.profileGate = document.getElementById('profile-gate');
    dom.profileGrid = document.getElementById('profile-grid');
    dom.btnCloseProfileGate = document.getElementById('btn-close-profile-gate');

    dom.createProfileModal = document.getElementById('create-profile-modal');
    dom.formCreateProfile = document.getElementById('form-create-profile');
    dom.newProfileAvatarPreview = document.getElementById('new-profile-avatar-preview');
    dom.newProfileName = document.getElementById('new-profile-name');
    dom.newProfileColors = document.getElementById('new-profile-colors');
    dom.newProfileKids = document.getElementById('new-profile-kids');
    dom.newProfileError = document.getElementById('new-profile-error');
    dom.btnCloseCreateProfile = document.getElementById('btn-close-create-profile');
    dom.btnCancelCreateProfile = document.getElementById('btn-cancel-create-profile');
    dom.btnPopoverAddProfile = document.getElementById('btn-popover-add-profile');

    dom.navbar = document.getElementById('navbar');
    dom.navLinks = document.querySelectorAll('.nav-link');
    dom.mobileNavLinks = document.querySelectorAll('.mobile-nav-link');
    dom.navListCount = document.getElementById('nav-list-count');
    dom.navProfileAvatar = document.getElementById('nav-profile-avatar');
    dom.navProfileName = document.getElementById('nav-profile-name');
    dom.kidsBadgePill = document.getElementById('kids-badge-pill');

    dom.btnMobileMenu = document.getElementById('btn-mobile-menu');
    dom.mobileDrawer = document.getElementById('mobile-drawer');
    dom.btnCloseMobileMenu = document.getElementById('btn-close-mobile-menu');

    dom.btnOpenSearch = document.getElementById('btn-open-search');
    dom.searchOverlay = document.getElementById('search-overlay');
    dom.searchInput = document.getElementById('search-input');
    dom.btnClearSearch = document.getElementById('btn-clear-search');
    dom.btnCloseSearch = document.getElementById('btn-close-search');
    dom.searchChips = document.getElementById('search-chips');
    dom.searchStatus = document.getElementById('search-status');
    dom.searchResults = document.getElementById('search-results');

    dom.btnNotifications = document.getElementById('btn-notifications');
    dom.notifDot = document.getElementById('notif-dot');
    dom.notificationsPopover = document.getElementById('notifications-popover');
    dom.notificationsList = document.getElementById('notifications-list');
    dom.btnMarkRead = document.getElementById('btn-mark-read');

    dom.btnProfileMenu = document.getElementById('btn-profile-menu');
    dom.profilePopover = document.getElementById('profile-popover');
    dom.profileSwitcherList = document.getElementById('profile-switcher-list');
    dom.btnOpenProfileGate = document.getElementById('btn-open-profile-gate');

    dom.viewHome = document.getElementById('view-home');
    dom.viewShorts = document.getElementById('view-shorts');
    dom.viewBrowse = document.getElementById('view-browse');
    dom.rankingTabs = document.getElementById('ranking-tabs');

    dom.heroSection = document.getElementById('hero-section');
    dom.heroSlides = document.getElementById('hero-slides');
    dom.heroContent = document.getElementById('hero-content');
    dom.heroIndicators = document.getElementById('hero-indicators');
    dom.heroPrev = document.getElementById('hero-prev');
    dom.heroNext = document.getElementById('hero-next');

    dom.hubsGrid = document.getElementById('hubs-grid');
    dom.homeRows = document.getElementById('home-rows');

    dom.browseEyebrow = document.getElementById('browse-eyebrow');
    dom.browseTitle = document.getElementById('browse-title');
    dom.browseSubtitle = document.getElementById('browse-subtitle');
    dom.browseFilters = document.getElementById('browse-filters');
    dom.filterGenre = document.getElementById('filter-genre');
    dom.filterCountry = document.getElementById('filter-country');
    dom.filterYear = document.getElementById('filter-year');
    dom.filterAudio = document.getElementById('filter-audio');
    dom.filterQuality = document.getElementById('filter-quality');
    dom.filterSort = document.getElementById('filter-sort');
    dom.btnResetFilters = document.getElementById('btn-reset-filters');
    dom.browseCount = document.getElementById('browse-count');
    dom.browseGrid = document.getElementById('browse-grid');
    dom.browseEmpty = document.getElementById('browse-empty');
    dom.emptyTitle = document.getElementById('empty-title');
    dom.emptyDesc = document.getElementById('empty-desc');
    dom.btnEmptyAction = document.getElementById('btn-empty-action');

    dom.detailModal = document.getElementById('detail-modal');
    dom.detailModalBody = document.getElementById('detail-modal-body');
    dom.btnCloseModal = document.getElementById('btn-close-modal');

    dom.settingsModal = document.getElementById('settings-modal');
    dom.btnOpenSettings = document.getElementById('btn-open-settings');
    dom.btnOpenSettings2 = document.getElementById('btn-open-settings-2');
    dom.btnCloseSettings = document.getElementById('btn-close-settings');
    dom.prefAudio = document.getElementById('pref-audio');
    dom.prefSubtitle = document.getElementById('pref-subtitle');
    dom.prefQuality = document.getElementById('pref-quality');
    dom.tmdbStatusBadge = document.getElementById('tmdb-status-badge');
    dom.tmdbInput = document.getElementById('tmdb-api-key-input');
    dom.btnConnectTmdb = document.getElementById('btn-connect-tmdb');
    dom.btnDisconnectTmdb = document.getElementById('btn-disconnect-tmdb');
    dom.btnResetProgress = document.getElementById('btn-reset-progress');

    dom.toastContainer = document.getElementById('toast-container');
  }

  /* ========================================================================
     PERSISTENCE & TOAST FEEDBACK
     ======================================================================== */
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved) return;
      if (saved.activeProfileId) appState.activeProfileId = saved.activeProfileId;
      if (saved.activeView) appState.activeView = saved.activeView;
      if (saved.activeRankTab) appState.activeRankTab = saved.activeRankTab;
      if (saved.browseFilters) appState.browseFilters = { ...appState.browseFilters, ...saved.browseFilters };
      if (saved.accountProfiles) appState.accountProfiles = saved.accountProfiles;
      if (saved.myLists) appState.myLists = { ...appState.myLists, ...saved.myLists };
      if (saved.likes) appState.likes = saved.likes;
      if (saved.history) appState.history = { ...appState.history, ...saved.history };
      if (saved.prefs) appState.prefs = { ...appState.prefs, ...saved.prefs };
      if (saved.tmdbApiKey) appState.tmdbApiKey = saved.tmdbApiKey;
      if (typeof saved.notifRead === 'boolean') appState.notifRead = saved.notifRead;
    } catch (e) {
      // Ignore storage errors
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeProfileId: appState.activeProfileId,
        activeView: appState.activeView,
        activeRankTab: appState.activeRankTab,
        browseFilters: appState.browseFilters,
        accountProfiles: appState.accountProfiles,
        myLists: appState.myLists,
        likes: appState.likes,
        history: appState.history,
        prefs: appState.prefs,
        tmdbApiKey: appState.tmdbApiKey,
        notifRead: appState.notifRead
      }));
    } catch (e) {
      // Ignore quota errors
    }
  }

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 240ms ease, transform 240ms ease';
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }
  window.CineFluxToast = showToast;

  /* ========================================================================
     CATALOG HELPERS (Kids Profile Safe Filtering)
     ======================================================================== */
  function ensurePrimaryProfile(user) {
    if (!user) return [];
    if (!appState.accountProfiles[user.id] || !appState.accountProfiles[user.id].length) {
      const firstName = user.name.trim().split(/\s+/)[0] || user.name;
      appState.accountProfiles[user.id] = [
        {
          id: user.id,
          name: firstName,
          initial: firstName.charAt(0).toUpperCase(),
          tag: 'Principal',
          gradient: AVATAR_GRADIENTS[0],
          isKids: false,
          isPrimary: true
        }
      ];
      saveState();
    }
    return appState.accountProfiles[user.id];
  }

  function getAllProfiles() {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user) {
      return [
        {
          id: 'guest',
          name: 'Visitante',
          initial: 'V',
          tag: 'Acesso Livre',
          gradient: AVATAR_GRADIENTS[0],
          isKids: false,
          isPrimary: true
        }
      ];
    }
    return ensurePrimaryProfile(user);
  }

  function getActiveProfile() {
    const all = getAllProfiles();
    return all.find((p) => p.id === appState.activeProfileId) || all[0];
  }

  function getVisibleCatalog() {
    const profile = getActiveProfile();
    if (profile.isKids) {
      return appState.catalog.filter((item) => item.rating === 'L' || item.rating === '10');
    }
    return appState.catalog;
  }

  function findItem(id) {
    return appState.catalog.find((i) => i.id === id) || null;
  }

  function getProfileList() {
    const pid = appState.activeProfileId;
    if (!appState.myLists[pid]) appState.myLists[pid] = [];
    return appState.myLists[pid];
  }

  function isInMyList(id) {
    return getProfileList().includes(id);
  }

  function toggleMyList(id) {
    const list = getProfileList();
    const idx = list.indexOf(id);
    const item = findItem(id);
    if (idx >= 0) {
      list.splice(idx, 1);
      showToast(`Removido de Minha Lista: ${item ? item.title : ''}`);
    } else {
      list.unshift(id);
      showToast(`Adicionado à Minha Lista: ${item ? item.title : ''}`);
    }
    saveState();
    syncListIndicators();
    if (appState.activeView === 'minha-lista') renderBrowseView();
    if (appState.activeView === 'inicio') renderHomeRows();
    if (appState.modalItemId === id) renderDetailModal(item);
    renderHeroContent();
  }

  function toggleLike(id) {
    const key = `${appState.activeProfileId}:${id}`;
    appState.likes[key] = !appState.likes[key];
    const item = findItem(id);
    showToast(appState.likes[key] ? `Você curtiu ${item ? item.title : 'este título'}!` : 'Curtida removida');
    saveState();
    if (appState.activeView === 'inicio') renderHomeRows();
    if (appState.activeView !== 'inicio') renderBrowseView();
    if (appState.modalItemId === id) renderDetailModal(item);
  }

  function isLiked(id) {
    return !!appState.likes[`${appState.activeProfileId}:${id}`];
  }

  function getProfileHistory() {
    const pid = appState.activeProfileId;
    if (!appState.history[pid]) appState.history[pid] = {};
    return appState.history[pid];
  }

  function syncListIndicators() {
    const count = getProfileList().filter((id) => getVisibleCatalog().some((i) => i.id === id)).length;
    dom.navListCount.textContent = count;
    dom.navListCount.hidden = count === 0;
  }

  /* ========================================================================
     PROFILES UI (Starts with 1 Profile + "+ Adicionar Perfil" only after login)
     ======================================================================== */
  function renderProfiles() {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    const profiles = getAllProfiles();
    const canAddMore = Boolean(user && profiles.length < 5);

    dom.profileGrid.innerHTML =
      profiles.map((p) => `
        <div class="profile-card-wrap">
          ${!p.isPrimary ? `<button class="profile-remove-pill" data-delete-profile="${p.id}" type="button" title="Remover perfil">✕</button>` : ''}
          <button class="profile-card" data-select-profile="${p.id}" type="button">
            <div class="profile-avatar-box" style="background: ${p.gradient}">${p.initial}</div>
            <span class="profile-card-name">${p.name}</span>
            <span class="profile-card-tag">${p.tag}</span>
          </button>
        </div>
      `).join('') +
      (canAddMore ? `
        <div class="profile-card-wrap">
          <button class="profile-card" data-open-create-profile="1" type="button">
            <div class="profile-avatar-box profile-add-box">+</div>
            <span class="profile-card-name">Adicionar Perfil</span>
            <span class="profile-card-tag">Novo perfil</span>
          </button>
        </div>
      ` : '');

    dom.profileSwitcherList.innerHTML = profiles.map((p) => `
      <button class="switcher-item ${p.id === getActiveProfile().id ? 'active' : ''}" data-select-profile="${p.id}" type="button">
        <span class="profile-chip-avatar" style="background: ${p.gradient}; width:26px; height:26px; font-size:0.75rem">${p.initial}</span>
        <span>${p.name}</span>
        ${p.isKids ? '<span class="badge-kids-sm" style="margin-left:auto">KIDS</span>' : ''}
      </button>
    `).join('');

    const active = getActiveProfile();
    dom.navProfileAvatar.textContent = active.initial;
    dom.navProfileAvatar.style.background = active.gradient;
    dom.navProfileName.textContent = active.name;
    dom.kidsBadgePill.hidden = !active.isKids;
    if (dom.btnPopoverAddProfile) dom.btnPopoverAddProfile.hidden = !canAddMore;
    syncListIndicators();
  }

  function openProfileGate() {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user) {
      window.CineFluxAuth?.openModal('register', 'cpf');
      showToast('Crie ou entre na sua conta para gerenciar perfis.');
      return;
    }
    renderProfiles();
    dom.profileGate.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeProfileGate() {
    dom.profileGate.hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function openCreateProfileModal() {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user) {
      window.CineFluxAuth?.openModal('register', 'cpf');
      return;
    }
    const list = ensurePrimaryProfile(user);
    if (list.length >= 5) {
      showToast('Limite de 5 perfis por conta atingido.');
      return;
    }
    appState.selectedNewColor = AVATAR_GRADIENTS[list.length % AVATAR_GRADIENTS.length];
    dom.formCreateProfile.reset();
    dom.newProfileError.hidden = true;
    renderNewProfileColors();
    syncNewProfilePreview();
    dom.createProfileModal.hidden = false;
    document.body.classList.add('no-scroll');
    setTimeout(() => dom.newProfileName.focus(), 40);
  }

  function closeCreateProfileModal() {
    dom.createProfileModal.hidden = true;
    if (dom.profileGate.hidden) {
      document.body.classList.remove('no-scroll');
    }
  }

  function renderNewProfileColors() {
    dom.newProfileColors.innerHTML = AVATAR_GRADIENTS.map((grad, idx) => `
      <button type="button" class="color-swatch-btn ${grad === appState.selectedNewColor ? 'active' : ''}"
              data-pick-color="${idx}" style="background:${grad}" aria-label="Cor ${idx + 1}"></button>
    `).join('');
  }

  function syncNewProfilePreview() {
    const name = dom.newProfileName.value.trim();
    const isKids = dom.newProfileKids.checked;
    dom.newProfileAvatarPreview.style.background = appState.selectedNewColor;
    dom.newProfileAvatarPreview.textContent = isKids ? '★' : (name ? name.charAt(0).toUpperCase() : 'N');
  }

  function handleCreateProfileSubmit(e) {
    e.preventDefault();
    dom.newProfileError.hidden = true;
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user) return;

    const name = dom.newProfileName.value.trim();
    if (name.length < 2) {
      dom.newProfileError.textContent = 'Digite um nome com pelo menos 2 letras.';
      dom.newProfileError.hidden = false;
      return;
    }

    const isKids = dom.newProfileKids.checked;
    const profiles = ensurePrimaryProfile(user);
    const newProf = {
      id: `prof_${Date.now()}`,
      name,
      initial: isKids ? '★' : name.charAt(0).toUpperCase(),
      tag: isKids ? 'Kids · Até 10 anos' : 'Perfil da Conta',
      gradient: appState.selectedNewColor,
      isKids,
      isPrimary: false
    };

    profiles.push(newProf);
    appState.myLists[newProf.id] = [];
    appState.history[newProf.id] = {};
    saveState();
    closeCreateProfileModal();
    renderProfiles();
    showToast(`Perfil "${name}" criado! Clique nele para assistir.`);
  }

  function deleteExtraProfile(profileId) {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user) return;
    const profiles = ensurePrimaryProfile(user);
    const target = profiles.find((p) => p.id === profileId);
    if (!target || target.isPrimary) return;

    appState.accountProfiles[user.id] = profiles.filter((p) => p.id !== profileId);
    if (appState.activeProfileId === profileId) {
      appState.activeProfileId = appState.accountProfiles[user.id][0].id;
    }
    saveState();
    renderProfiles();
    renderCurrentView();
    showToast(`Perfil "${target.name}" removido.`);
  }

  function selectProfile(profileId, closeGate = true) {
    const current = getActiveProfile();
    const target = getAllProfiles().find((p) => p.id === profileId) || current;

    const applySwitch = () => {
      appState.activeProfileId = profileId;
      saveState();
      renderProfiles();
      if (closeGate) {
        dom.profileGate.hidden = true;
        document.body.classList.remove('no-scroll');
      }
      dom.profilePopover.hidden = true;
      appState.heroIndex = 0;
      renderCurrentView();
      const prof = getActiveProfile();
      showToast(prof.isKids ? 'Modo Kids ativado — apenas títulos Livre e 10 anos' : `Perfil ativo: ${prof.name}`);
      if (closeGate && window.CineFluxBilling) {
        window.CineFluxBilling.checkEntryPaywall();
      }
    };

    if (window.CineFluxFeatures) {
      window.CineFluxFeatures.guardLeaveKids(current, target, applySwitch);
    } else {
      applySwitch();
    }
  }

  /* ========================================================================
     HERO SHOWCASE (Auto-Rotating Full-Bleed Cinema Spotlight)
     ======================================================================== */
  function getHeroItems() {
    const visible = getVisibleCatalog();
    const featured = visible.filter((i) => i.featured);
    return featured.length ? featured : visible.slice(0, 4);
  }

  function renderHero() {
    const items = getHeroItems();
    if (!items.length) {
      clearInterval(appState.heroTimer);
      document.documentElement.style.setProperty('--ambient-color', 'rgba(124, 58, 237, 0.24)');
      dom.heroSlides.innerHTML = `<div class="hero-slide active" style="background: radial-gradient(ellipse 80% 60% at 70% 25%, rgba(124,58,237,0.34), transparent 65%), radial-gradient(ellipse 65% 55% at 20% 80%, rgba(229,9,20,0.28), transparent 65%), #07080d;"></div>`;
      dom.heroIndicators.innerHTML = '';
      if (dom.heroPrev) dom.heroPrev.hidden = true;
      if (dom.heroNext) dom.heroNext.hidden = true;
      dom.heroContent.innerHTML = `
        <div class="hero-kicker" style="margin-top:18px;">
          <span class="hero-origin-pill"><span class="hero-origin-dot"></span>PLATAFORMA CINEFLUX · CATÁLOGO PRÓPRIO</span>
        </div>
        <h1 class="hero-title">Seu Cinema Pronto para Começar</h1>
        <div class="hero-meta-row">
          <span class="imdb-badge-gold">IMDb ★ Automático</span>
          <span class="tech-badge tech-4k">☁ GOOGLE DRIVE</span>
          <span class="tech-badge tech-violet">MP4 LEVE H.264</span>
          <span class="tech-badge tech-dub">🕶️ 100% ANÔNIMO</span>
        </div>
        <p class="hero-synopsis">Todos os títulos de demonstração foram removidos. Adicione agora seus filmes, séries e animes com link do Google Drive, MP4 leve ou YouTube — a nota do IMDb e a sinopse em português são preenchidas automaticamente.</p>
        <div class="hero-actions">
          <button class="btn btn-primary" id="btn-hero-add-first" type="button">+ Publicar Primeiro Filme / Série</button>
        </div>
      `;
      document.getElementById('btn-hero-add-first')?.addEventListener('click', () => window.CineFluxStudio?.openModal('create'));
      return;
    }
    if (dom.heroPrev) dom.heroPrev.hidden = items.length <= 1;
    if (dom.heroNext) dom.heroNext.hidden = items.length <= 1;
    if (appState.heroIndex >= items.length) appState.heroIndex = 0;

    dom.heroSlides.innerHTML = items.map((item, idx) => `
      <div class="hero-slide ${idx === appState.heroIndex ? 'active' : ''}"
           style="background-image: url('${item.backdrop || item.poster}')"></div>
    `).join('');

    dom.heroIndicators.innerHTML = items.map((_, idx) => `
      <button class="hero-indicator-btn ${idx === appState.heroIndex ? 'active' : ''}"
              data-hero-idx="${idx}" type="button" aria-label="Destaque ${idx + 1}">
        <span class="hero-indicator-fill"></span>
      </button>
    `).join('');

    renderHeroContent();
    restartHeroTimer();
  }

  function renderHeroContent() {
    const items = getHeroItems();
    const item = items[appState.heroIndex];
    if (!item) return;

    // Update Max-style dynamic top ambient cinema color
    document.documentElement.style.setProperty('--ambient-color', item.accent || 'rgba(124, 58, 237, 0.24)');

    const saved = isInMyList(item.id);
    const typeLabel = item.type === 'anime' ? 'ANIME ORIGINAL' : item.type === 'series' ? 'SÉRIE ORIGINAL CINEFLUX' : 'FILME EXCLUSIVO 4K';

    dom.heroContent.innerHTML = `
      <div class="hero-kicker">
        <span class="hero-origin-pill"><span class="hero-origin-dot"></span>${typeLabel}</span>
        ${item.topRank ? `<span class="hero-rank-label">🔥 Top #${item.topRank} no Brasil Hoje</span>` : ''}
      </div>
      <h1 class="hero-title">${item.title}</h1>
      <div class="hero-meta-row">
        <span class="match-score">${item.match}% relevante</span>
        ${item.imdbRating
          ? `<span class="imdb-badge-gold">IMDb ★ ${Number(item.imdbRating).toFixed(1)}</span>`
          : `<span class="star-score">★ ${item.score}</span>`}
        <span>${item.year}</span>
        <span class="age-badge age-${item.rating}">${item.rating}</span>
        <span>${item.durationLabel}</span>
        <span class="tech-badge tech-4k">${item.quality === '4K' ? '4K UHD' : 'FULL HD'}</span>
        <span class="tech-badge tech-violet">DOLBY VISION</span>
        <span class="tech-badge tech-dub">DUB · LEG</span>
      </div>
      <p class="hero-synopsis">${item.synopsis}</p>
      <div class="hero-actions">
        <button class="btn btn-white" data-play-id="${item.id}" type="button">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          Assistir Agora
        </button>
        <button class="btn btn-glass" data-detail-id="${item.id}" type="button">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          Mais Informações
        </button>
        <button class="btn btn-glass ${saved ? 'is-saved' : ''}" data-list-id="${item.id}" type="button">
          ${saved ? '✓ Na Minha Lista' : '+ Minha Lista'}
        </button>
      </div>
    `;
  }

  function goToHeroSlide(index) {
    const items = getHeroItems();
    if (!items.length) return;
    appState.heroIndex = (index + items.length) % items.length;

    dom.heroSlides.querySelectorAll('.hero-slide').forEach((el, idx) => {
      el.classList.toggle('active', idx === appState.heroIndex);
    });
    dom.heroIndicators.querySelectorAll('.hero-indicator-btn').forEach((btn, idx) => {
      btn.classList.toggle('active', idx === appState.heroIndex);
    });
    renderHeroContent();
    restartHeroTimer();
  }

  function restartHeroTimer() {
    clearInterval(appState.heroTimer);
    if (getHeroItems().length <= 1) return;
    appState.heroTimer = setInterval(() => {
      if (!appState.heroPaused && appState.activeView === 'inicio' && dom.detailModal.hidden && !window.CineFluxPlayer.isOpen()) {
        goToHeroSlide(appState.heroIndex + 1);
      }
    }, 7500);
  }

  /* ========================================================================
     HBO MAX-STYLE STUDIO HUBS
     ======================================================================== */
  function renderHubs() {
    dom.hubsGrid.innerHTML = window.CINEFLUX_DATA.hubs.map((hub) => `
      <button class="hub-tile" data-open-hub="${hub.id}" type="button"
              style="--hub-glow:${hub.glow}; --hub-glow-soft:${hub.glowSoft}; --hub-border:${hub.border};">
        <span class="hub-tile-name">${hub.name}</span>
        <span class="hub-tile-sub">${hub.sub}</span>
      </button>
    `).join('');
  }

  /* ========================================================================
     POSTER CARD & TOP 10 & CONTINUE WATCHING TEMPLATES
     ======================================================================== */
  function renderPosterCardHTML(item) {
    const saved = isInMyList(item.id);
    const liked = isLiked(item.id);
    const isAdminUnlocked = Boolean(window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked());
    const isOwner = Boolean(item.isCustom && window.CineFluxStudio && window.CineFluxStudio.canManage(item));
    const typeText = item.type === 'anime' ? 'Anime' : item.type === 'series' ? 'Série' : 'Filme';

    return `
      <article class="poster-card" data-detail-id="${item.id}" tabindex="0" aria-label="${item.title}">
        <img class="poster-img" src="${item.poster}" alt="${item.title}" loading="lazy">
        <div class="poster-top-badges">
          <div style="display:flex; gap:5px; align-items:center;">
            ${item.isNew ? '<span class="card-pill card-pill-new">NOVO</span>' : ''}
            ${item.imdbRating ? `<span class="imdb-card-pill">IMDb ${Number(item.imdbRating).toFixed(1)}</span>` : ''}
          </div>
          <div style="display:flex; gap:5px;">
            <span class="card-pill card-pill-4k">${item.quality}</span>
            <span class="card-pill card-pill-dub">DUB</span>
          </div>
        </div>
        <div class="poster-bottom-overlay">
          <h3 class="poster-title">${item.title}</h3>
          <div class="poster-sub-meta">
            <span class="star-score">★ ${item.score}</span>
            <span>·</span>
            <span>${item.year}</span>
            <span>·</span>
            <span class="poster-type-txt">${typeText}</span>
            <span class="age-badge age-${item.rating} poster-age-pill">${item.rating}</span>
          </div>
          <div class="poster-hover-actions">
            <button class="card-action-btn play-primary" data-play-id="${item.id}" type="button" title="Assistir agora" aria-label="Assistir ${item.title}">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            </button>
            <button class="card-action-btn ${saved ? 'is-active' : ''}" data-list-id="${item.id}" type="button" title="${saved ? 'Remover da lista' : 'Adicionar à Minha Lista'}" aria-label="Minha Lista">
              ${saved
                ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
                : '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
              }
            </button>
            <button class="card-action-btn ${liked ? 'is-active' : ''}" data-like-id="${item.id}" type="button" title="Curtir" aria-label="Curtir">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="${liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
            </button>
            ${isAdminUnlocked
              ? `<button class="card-action-btn delete-action" data-admin-delete-id="${item.id}" type="button" title="Deletar filme (Administrador)" aria-label="Deletar ${item.title}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>`
              : isOwner
                ? `<button class="card-action-btn delete-action" data-delete-custom-id="${item.id}" type="button" title="Apagar sua publicação anônima" aria-label="Apagar ${item.title}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>`
                : ''
            }
            <button class="card-action-btn push-right" data-detail-id="${item.id}" type="button" title="Mais informações" aria-label="Detalhes">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderTop10ItemHTML(item, rank) {
    const viewBoxW = rank >= 10 ? 132 : 98;
    return `
      <div class="top10-item">
        <svg class="top10-rank-svg" viewBox="0 0 ${viewBoxW} 190" aria-hidden="true">
          <defs>
            <linearGradient id="rankGrad-${rank}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.88"/>
              <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.35"/>
            </linearGradient>
          </defs>
          <text x="50%" y="162" text-anchor="middle"
                font-family="Outfit, sans-serif" font-weight="900" font-size="${rank >= 10 ? 140 : 172}"
                fill="#07080d" stroke="url(#rankGrad-${rank})" stroke-width="5" letter-spacing="-8">${rank}</text>
        </svg>
        ${renderPosterCardHTML(item)}
      </div>
    `;
  }

  function renderContinueCardHTML(entry, item) {
    const remainingMin = Math.max(4, Math.round(((100 - entry.percent) / 100) * (item.type === 'movie' ? 124 : 48)));
    const epTag = item.seasons ? `T${entry.seasonNum || 1}:E${String(entry.episodeNum || 1).padStart(2, '0')} · ` : '';
    return `
      <article class="continue-card" data-play-id="${item.id}" data-resume-time="${entry.time}" data-season="${entry.seasonNum || 1}" data-episode="${entry.episodeNum || 1}">
        <div class="continue-thumb-wrap">
          <img class="continue-thumb" src="${item.backdrop || item.poster}" alt="${item.title}" loading="lazy">
          <div class="continue-play-orb">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          </div>
          <div class="continue-progress-bar">
            <div class="continue-progress-fill" style="width:${entry.percent}%"></div>
          </div>
        </div>
        <div class="continue-info">
          <div>
            <h3 class="continue-title">${item.title}</h3>
            <div class="continue-sub">${epTag}Restam ${remainingMin} min · ${entry.percent}%</div>
          </div>
          <button class="continue-remove-btn" data-remove-history="${item.id}" type="button" title="Remover do histórico" aria-label="Remover de Continuar Assistindo">✕</button>
        </div>
      </article>
    `;
  }

  function buildCarouselRowHTML({ title, pill, seeAllNav, itemsHTML, rowId }) {
    return `
      <section class="content-row" id="row-${rowId}">
        <div class="row-header">
          <div class="row-title-wrap">
            <h2 class="row-title">${title}</h2>
            ${pill ? `<span class="row-pill">${pill}</span>` : ''}
          </div>
          ${seeAllNav ? `<button class="row-see-all" data-nav="${seeAllNav}" type="button">Ver tudo →</button>` : ''}
        </div>
        <div class="carousel-shell">
          <button class="carousel-arrow carousel-arrow-left" data-scroll-row="${rowId}" data-dir="-1" type="button" aria-label="Rolar para a esquerda">
            <span>‹</span>
          </button>
          <div class="carousel-track" data-track="${rowId}">
            ${itemsHTML}
          </div>
          <button class="carousel-arrow carousel-arrow-right" data-scroll-row="${rowId}" data-dir="1" type="button" aria-label="Rolar para a direita">
            <span>›</span>
          </button>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     HOME ROWS RENDERER
     ======================================================================== */
  function getAllRawCatalog() {
    const custom = window.CineFluxStudio ? window.CineFluxStudio.getCustomTitles() : [];
    const customIds = new Set(custom.map((c) => c.id));
    const base = [...appState.tmdbItems, ...window.CINEFLUX_DATA.catalog].filter((item) => !customIds.has(item.id));
    return [...custom, ...base];
  }

  function rebuildCatalog() {
    const raw = getAllRawCatalog();
    appState.catalog = window.CineFluxAdmin ? window.CineFluxAdmin.applyCatalogOverrides(raw) : raw;
  }

  function renderHomeRows() {
    const visible = getVisibleCatalog();
    const sections = [];

    // 0. Adicionados por Você (if user added custom movies/series/animes!)
    const customItems = visible.filter((i) => i.isCustom);
    if (customItems.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'custom-added',
        title: 'Adicionados à Plataforma',
        pill: 'SEU CATÁLOGO',
        itemsHTML: customItems.map(renderPosterCardHTML).join('')
      }));
    }

    // 1. Continuar Assistindo (Dynamic per profile!)
    const histObj = getProfileHistory();
    const histEntries = Object.values(histObj)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map((entry) => ({ entry, item: visible.find((i) => i.id === entry.id) }))
      .filter((x) => !!x.item);

    if (histEntries.length) {
      const prof = getActiveProfile();
      sections.push(buildCarouselRowHTML({
        rowId: 'continue',
        title: prof.id === 'guest' ? 'Continuar Assistindo' : `Continuar Assistindo como ${prof.name}`,
        pill: 'EM ANDAMENTO',
        itemsHTML: histEntries.map(({ entry, item }) => renderContinueCardHTML(entry, item)).join('')
      }));
    }

    // 2. Top 10 no Brasil Hoje (Netflix Signature!)
    const top10 = [...visible]
      .sort((a, b) => (a.topRank || 99) - (b.topRank || 99) || b.score - a.score)
      .slice(0, 10);

    if (top10.length >= 3) {
      sections.push(buildCarouselRowHTML({
        rowId: 'top10',
        title: 'Top 10 no Brasil Hoje',
        pill: 'EM ALTA',
        seeAllNav: 'bombando',
        itemsHTML: top10.map((item, idx) => renderTop10ItemHTML(item, idx + 1)).join('')
      }));
    }

    // 3. Lançamentos em 4K UHD
    const releases = visible.filter((i) => i.isNew || i.year >= 2026);
    if (releases.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'lancamentos',
        title: 'Lançamentos em 4K UHD',
        pill: 'NOVIDADES',
        seeAllNav: 'bombando',
        itemsHTML: releases.map(renderPosterCardHTML).join('')
      }));
    }

    // 4. Minha Lista (if populated)
    const myListItems = getProfileList().map((id) => visible.find((i) => i.id === id)).filter(Boolean);
    if (myListItems.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'minha-lista',
        title: 'Minha Lista',
        seeAllNav: 'minha-lista',
        itemsHTML: myListItems.map(renderPosterCardHTML).join('')
      }));
    }

    // 5. Séries Para Maratonar
    const series = visible.filter((i) => i.type === 'series');
    if (series.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'series',
        title: 'Séries Originais Para Maratonar',
        seeAllNav: 'series',
        itemsHTML: series.map(renderPosterCardHTML).join('')
      }));
    }

    // 6. Animes em Destaque (YouCine Favorite)
    const animes = visible.filter((i) => i.type === 'anime');
    if (animes.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'animes',
        title: 'Animes Dublados & Legendados',
        pill: 'SIMULDUB',
        seeAllNav: 'animes',
        itemsHTML: animes.map(renderPosterCardHTML).join('')
      }));
    }

    // 7. Filmes de Ação & Sci-Fi
    const actionScifi = visible.filter((i) =>
      i.genres.some((g) => g.includes('Ação') || g.includes('Ficção') || g.includes('Cyberpunk'))
    );
    if (actionScifi.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'acao-scifi',
        title: 'Ação, Ficção Científica & Adrenalina',
        seeAllNav: 'filmes',
        itemsHTML: actionScifi.map(renderPosterCardHTML).join('')
      }));
    }

    // 8. Suspense, Terror & Mistério
    const thrillers = visible.filter((i) =>
      i.genres.some((g) => g.includes('Terror') || g.includes('Suspense') || g.includes('Mistério'))
    );
    if (thrillers.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'suspense',
        title: 'Suspense, Terror & Mistério',
        itemsHTML: thrillers.map(renderPosterCardHTML).join('')
      }));
    }

    // 9. Cinema Nacional & Família
    const brasilAndFamily = visible.filter((i) =>
      i.hubs.includes('nacional') || i.genres.includes('Família') || i.genres.includes('Animação')
    );
    if (brasilAndFamily.length) {
      sections.push(buildCarouselRowHTML({
        rowId: 'nacional',
        title: 'Cinema Nacional & Para Toda a Família',
        itemsHTML: brasilAndFamily.map(renderPosterCardHTML).join('')
      }));
    }

    if (!sections.length) {
      dom.homeRows.innerHTML = `
        <section class="content-row">
          <div class="empty-state" style="padding:48px 24px;">
            <div class="empty-icon">🍿</div>
            <h3>Seu catálogo está limpo e pronto!</h3>
            <p>Clique em <strong>+ Adicionar</strong> para subir o primeiro filme, série ou anime. Cole o link do seu <strong>Google Drive</strong> ou envie um arquivo para converter em MP4 leve.</p>
            <button class="btn btn-primary btn-sm" id="btn-home-empty-add" type="button">+ Adicionar Primeiro Título</button>
          </div>
        </section>
      `;
      document.getElementById('btn-home-empty-add')?.addEventListener('click', () => window.CineFluxStudio?.openModal('create'));
      return;
    }

    dom.homeRows.innerHTML = sections.join('');
  }

  /* ========================================================================
     BROWSE / CATALOG / HUB / MY LIST VIEW (YouCine Multi-Filter Grid)
     ======================================================================== */
  function populateFilterOptions(baseItems) {
    const genres = new Set();
    const countries = new Set();
    const years = new Set();
    baseItems.forEach((item) => {
      item.genres.forEach((g) => genres.add(g));
      if (item.country) countries.add(item.country);
      years.add(item.year);
    });

    const curGenre = dom.filterGenre.value || 'all';
    const curCountry = dom.filterCountry ? (dom.filterCountry.value || 'all') : 'all';
    const curYear = dom.filterYear.value || 'all';

    dom.filterGenre.innerHTML = `<option value="all">Todos os Gêneros</option>` +
      [...genres].sort().map((g) => `<option value="${g}">${g}</option>`).join('');
    if (dom.filterCountry) {
      dom.filterCountry.innerHTML = `<option value="all">Todos os Países</option>` +
        [...countries].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((c) => `<option value="${c}">${c}</option>`).join('');
    }
    dom.filterYear.innerHTML = `<option value="all">Todos os Anos</option>` +
      [...years].sort((a, b) => b - a).map((y) => `<option value="${y}">${y}</option>`).join('');

    if ([...genres].includes(curGenre)) dom.filterGenre.value = curGenre;
    if (dom.filterCountry && [...countries].includes(curCountry)) dom.filterCountry.value = curCountry;
    if ([...years].map(String).includes(curYear)) dom.filterYear.value = curYear;
  }

  function getBrowseConfig() {
    const visible = getVisibleCatalog();
    const view = appState.activeView;

    if (view === 'filmes') {
      return {
        eyebrow: 'CATÁLOGO EM 4K',
        title: 'Filmes',
        subtitle: 'Sucessos do cinema em 4K Ultra HD, áudio dublado PT-BR e legendas sincronizadas.',
        items: visible.filter((i) => i.type === 'movie')
      };
    }
    if (view === 'series') {
      return {
        eyebrow: 'MARATONA SEM LIMITES',
        title: 'Séries Exclusivas',
        subtitle: 'Produções originais completas com todas as temporadas disponíveis.',
        items: visible.filter((i) => i.type === 'series')
      };
    }
    if (view === 'animes') {
      return {
        eyebrow: 'ANIME ZONE · SIMULDUB',
        title: 'Animes',
        subtitle: 'Os maiores sucessos japoneses dublados e legendados em altíssima definição.',
        items: visible.filter((i) => i.type === 'anime')
      };
    }
    if (view === 'bombando') {
      let ranked = [...visible];
      if (appState.activeRankTab === 'movie') ranked = ranked.filter((i) => i.type === 'movie');
      else if (appState.activeRankTab === 'series') ranked = ranked.filter((i) => i.type === 'series');
      else if (appState.activeRankTab === 'anime') ranked = ranked.filter((i) => i.type === 'anime');

      if (appState.activeRankTab === 'rated') {
        ranked.sort((a, b) => b.score - a.score);
      } else {
        ranked.sort((a, b) => (a.topRank || 99) - (b.topRank || 99) || b.score - a.score);
      }

      return {
        eyebrow: 'RANKINGS OFICIAIS CINEFLUX',
        title: 'Top & Rankings',
        subtitle: 'Os títulos mais assistidos e bem avaliados por categoria no Brasil.',
        items: ranked,
        isRanking: true
      };
    }
    if (view.startsWith('person:')) {
      const personName = view.slice(7);
      const q = personName.toLowerCase();
      return {
        eyebrow: 'COLEÇÃO · ARTISTA / DIREÇÃO',
        title: personName,
        subtitle: `Filmes, séries e animes com participação ou direção de ${personName}.`,
        items: visible.filter((i) =>
          (i.director || '').toLowerCase().includes(q) ||
          (i.cast || []).some((c) => c.toLowerCase().includes(q))
        )
      };
    }
    if (view === 'minha-lista') {
      const ids = getProfileList();
      return {
        eyebrow: `PERFIL: ${getActiveProfile().name.toUpperCase()}`,
        title: 'Minha Lista',
        subtitle: 'Seus filmes, séries e animes salvos para assistir quando quiser.',
        items: ids.map((id) => visible.find((i) => i.id === id)).filter(Boolean)
      };
    }
    if (view.startsWith('hub:')) {
      const hubId = view.slice(4);
      const hub = window.CINEFLUX_DATA.hubs.find((h) => h.id === hubId);
      return {
        eyebrow: 'HUB DE UNIVERSO',
        title: hub ? hub.name : 'Coleção Especial',
        subtitle: hub ? `${hub.sub} — curadoria selecionada em 4K UHD.` : '',
        items: visible.filter((i) => i.hubs.includes(hubId))
      };
    }

    return { eyebrow: 'CATÁLOGO', title: 'Explorar', subtitle: '', items: visible };
  }

  function renderBrowseView(resetFilterDropdowns = false) {
    const cfg = getBrowseConfig();
    dom.browseEyebrow.textContent = cfg.eyebrow;
    dom.browseTitle.textContent = cfg.title;
    dom.browseSubtitle.textContent = cfg.subtitle;

    if (dom.rankingTabs) {
      dom.rankingTabs.hidden = !cfg.isRanking;
      dom.rankingTabs.querySelectorAll('[data-rank-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.rankTab === appState.activeRankTab);
      });
    }

    if (resetFilterDropdowns) {
      appState.browseFilters = {
        genre: 'all',
        country: 'all',
        year: 'all',
        audio: 'all',
        quality: 'all',
        sort: cfg.isRanking && appState.activeRankTab === 'rated' ? 'rating' : 'trending'
      };
      dom.filterGenre.value = 'all';
      if (dom.filterCountry) dom.filterCountry.value = 'all';
      dom.filterYear.value = 'all';
      dom.filterAudio.value = 'all';
      dom.filterQuality.value = 'all';
      dom.filterSort.value = appState.browseFilters.sort;
    }
    populateFilterOptions(cfg.items);

    // Restore persisted dropdown values when staying on the page after F5 reload
    if (!resetFilterDropdowns && appState.browseFilters) {
      const f = appState.browseFilters;
      if ([...dom.filterGenre.options].some((o) => o.value === f.genre)) dom.filterGenre.value = f.genre;
      if (dom.filterCountry && [...dom.filterCountry.options].some((o) => o.value === f.country)) dom.filterCountry.value = f.country;
      if ([...dom.filterYear.options].some((o) => o.value === f.year)) dom.filterYear.value = f.year;
      if (f.audio) dom.filterAudio.value = f.audio;
      if (f.quality) dom.filterQuality.value = f.quality;
      if (f.sort) dom.filterSort.value = f.sort;
    }

    const gVal = dom.filterGenre.value;
    const cVal = dom.filterCountry ? dom.filterCountry.value : 'all';
    const yVal = dom.filterYear.value;
    const aVal = dom.filterAudio.value;
    const qVal = dom.filterQuality.value;
    const sVal = dom.filterSort.value;
    appState.browseFilters = { genre: gVal, country: cVal, year: yVal, audio: aVal, quality: qVal, sort: sVal };
    saveState();

    let filtered = [...cfg.items];
    if (gVal && gVal !== 'all') filtered = filtered.filter((i) => i.genres.includes(gVal));
    if (cVal && cVal !== 'all') filtered = filtered.filter((i) => (i.country || '') === cVal);
    if (yVal && yVal !== 'all') filtered = filtered.filter((i) => String(i.year) === yVal);
    if (aVal && aVal !== 'all') filtered = filtered.filter((i) => i.audio.includes(aVal));
    if (qVal && qVal !== 'all') filtered = filtered.filter((i) => i.quality === qVal);

    if (sVal === 'rating') filtered.sort((a, b) => b.score - a.score);
    else if (sVal === 'newest') filtered.sort((a, b) => b.year - a.year || b.score - a.score);
    else if (sVal === 'az') filtered.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    else filtered.sort((a, b) => (a.topRank || 99) - (b.topRank || 99) || b.score - a.score);

    dom.browseCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'título encontrado' : 'títulos encontrados'}`;

    if (!filtered.length) {
      dom.browseGrid.innerHTML = '';
      dom.browseEmpty.hidden = false;
      dom.emptyTitle.textContent = appState.activeView === 'minha-lista'
        ? 'Sua lista ainda está vazia'
        : 'Nenhum título corresponde aos filtros';
      dom.emptyDesc.textContent = appState.activeView === 'minha-lista'
        ? 'Clique no botão "+ Minha Lista" em qualquer filme, série ou anime para guardar aqui.'
        : 'Experimente limpar os filtros para explorar todo o catálogo.';
      return;
    }

    dom.browseEmpty.hidden = true;
    if (cfg.isRanking) {
      dom.browseGrid.innerHTML = filtered.map((item, idx) => `
        <div class="ranked-card-wrap">
          <span class="rank-medal rank-medal-${idx < 3 ? idx + 1 : 'other'}">#${idx + 1}</span>
          ${renderPosterCardHTML(item)}
        </div>
      `).join('');
    } else {
      dom.browseGrid.innerHTML = filtered.map(renderPosterCardHTML).join('');
    }
  }

  /* ========================================================================
     NAVIGATION CONTROLLER (Persisted in localStorage + URL hash across F5)
     ======================================================================== */
  function syncNavHighlight(view) {
    dom.navLinks.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === view);
    });
    dom.mobileNavLinks.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === view);
    });
  }

  function navigateTo(view, options = {}) {
    const changedView = appState.activeView !== view;
    appState.activeView = view;
    dom.mobileDrawer.hidden = true;
    syncNavHighlight(view);
    saveState();

    // Reflect current page cleanly in URL hash without breaking deep links like #admin
    if (!options.skipHashUpdate) {
      const nextHash = view === 'inicio' ? '#inicio' : `#tela=${encodeURIComponent(view)}`;
      try { window.history.replaceState(null, '', nextHash); } catch {}
    }

    renderCurrentView(options.resetFilters !== undefined ? options.resetFilters : changedView);
    if (!options.skipScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderCurrentView(resetFilters = false) {
    if (appState.activeView === 'inicio') {
      dom.viewHome.hidden = false;
      if (dom.viewShorts) dom.viewShorts.hidden = true;
      dom.viewBrowse.hidden = true;
      renderHero();
      renderHubs();
      renderHomeRows();
    } else if (appState.activeView === 'shorts') {
      dom.viewHome.hidden = true;
      if (dom.viewShorts) dom.viewShorts.hidden = false;
      dom.viewBrowse.hidden = true;
      window.CineFluxFeatures?.renderShorts(getVisibleCatalog());
    } else {
      dom.viewHome.hidden = true;
      if (dom.viewShorts) dom.viewShorts.hidden = true;
      dom.viewBrowse.hidden = false;
      renderBrowseView(resetFilters);
    }
  }

  /* ========================================================================
     INSTANT LIVE SEARCH OVERLAY
     ======================================================================== */
  function openSearch() {
    dom.searchOverlay.hidden = false;
    document.body.classList.add('no-scroll');
    renderSearchChips();
    performSearch(dom.searchInput.value);
    setTimeout(() => dom.searchInput.focus(), 40);
  }

  function closeSearch() {
    dom.searchOverlay.hidden = true;
    if (dom.detailModal.hidden && dom.settingsModal.hidden && !window.CineFluxPlayer.isOpen()) {
      document.body.classList.remove('no-scroll');
    }
  }

  function renderSearchChips() {
    const tags = ['4K', 'Anime', 'Ficção Científica', 'Ação', 'Terror', 'Fantasia Épica', 'Cinema Nacional', 'Família'];
    dom.searchChips.innerHTML = tags.map((tag) => `
      <button class="chip-btn" data-search-chip="${tag}" type="button">${tag}</button>
    `).join('');
  }

  function performSearch(query) {
    const q = (query || '').trim().toLowerCase();
    dom.btnClearSearch.hidden = !q;
    const visible = getVisibleCatalog();

    let matches;
    if (!q) {
      matches = [...visible].sort((a, b) => b.score - a.score);
      dom.searchStatus.textContent = `Sugestões em destaque (${matches.length} títulos disponíveis)`;
    } else {
      matches = visible.filter((item) => {
        const hay = [
          item.title,
          item.originalTitle || '',
          item.synopsis,
          item.director,
          String(item.year),
          item.quality,
          item.type === 'anime' ? 'anime' : item.type === 'series' ? 'serie séries' : 'filme filmes',
          ...item.genres,
          ...item.cast,
          ...item.badges,
          ...(item.hubs.includes('nacional') ? ['cinema nacional brasil brasileiro'] : [])
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
      dom.searchStatus.textContent = matches.length
        ? `${matches.length} ${matches.length === 1 ? 'resultado' : 'resultados'} para "${query.trim()}"`
        : `Nenhum resultado encontrado para "${query.trim()}"`;
    }

    dom.searchResults.innerHTML = matches.map(renderPosterCardHTML).join('');
  }

  /* ========================================================================
     RICH TITLE DETAIL MODAL (Netflix + Max Hybrid)
     ======================================================================== */
  function openDetailModal(item) {
    if (!item) return;
    appState.modalItemId = item.id;
    appState.modalSeason = 1;
    renderDetailModal(item);
    dom.detailModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeDetailModal() {
    appState.modalItemId = null;
    dom.detailModal.hidden = true;
    if (dom.searchOverlay.hidden && dom.settingsModal.hidden && !window.CineFluxPlayer.isOpen()) {
      document.body.classList.remove('no-scroll');
    }
  }

  function renderDetailModal(item) {
    if (!item) return;
    const saved = isInMyList(item.id);
    const liked = isLiked(item.id);
    const isAdminUnlocked = Boolean(window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked());
    const isOwner = Boolean(item.isCustom && window.CineFluxStudio && window.CineFluxStudio.canManage(item));
    const visible = getVisibleCatalog();

    const similar = visible
      .filter((other) => other.id !== item.id && other.genres.some((g) => item.genres.includes(g)))
      .slice(0, 5);

    let episodesHTML = '';
    if (item.seasons && item.seasons.length) {
      const season = item.seasons.find((s) => s.number === appState.modalSeason) || item.seasons[0];
      episodesHTML = `
        <div class="modal-section">
          <div class="modal-section-head">
            <h3>Episódios</h3>
            <select id="modal-season-select" class="filter-select" style="min-width:170px;">
              ${item.seasons.map((s) => `<option value="${s.number}" ${s.number === season.number ? 'selected' : ''}>Temporada ${s.number} (${s.episodes.length} eps)</option>`).join('')}
            </select>
          </div>
          <div class="episodes-list">
            ${season.episodes.map((ep) => `
              <button class="episode-row" data-play-id="${item.id}" data-season="${season.number}" data-episode="${ep.number}" type="button">
                <span class="ep-num">${ep.number}</span>
                <div class="ep-thumb-wrap">
                  <img src="${ep.thumb || item.backdrop || item.poster}" alt="${ep.title}" loading="lazy">
                  <div class="ep-play-mini">▶</div>
                </div>
                <div>
                  <div class="ep-head">
                    <span class="ep-title">${ep.title}</span>
                    <span class="ep-dur">${ep.duration}</span>
                  </div>
                  <p class="ep-synopsis">${ep.synopsis}</p>
                </div>
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    dom.detailModalBody.innerHTML = `
      <div class="modal-hero" style="background-image:url('${item.backdrop || item.poster}')">
        <div class="modal-hero-content">
          <span class="eyebrow-tag" style="margin-bottom:8px;">${item.tagline || 'CINEFLUX 4K UHD'}</span>
          <h2 id="modal-title" class="modal-hero-title">${item.title}</h2>
          <div class="modal-hero-actions">
            <button class="btn btn-white" data-play-id="${item.id}" data-season="${appState.modalSeason}" data-episode="1" type="button">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              Assistir
            </button>
            <button class="btn btn-glass ${saved ? 'is-saved' : ''}" data-list-id="${item.id}" type="button">
              ${saved ? '✓ Na Lista' : '+ Minha Lista'}
            </button>
            <button class="btn btn-glass ${liked ? 'is-saved' : ''}" data-like-id="${item.id}" type="button">
              👍 ${liked ? 'Curtido' : 'Curtir'}
            </button>
            <button class="btn btn-glass" data-share-id="${item.id}" type="button" title="Copiar link direto deste título">
              🔗 Compartilhar
            </button>
            <button class="btn btn-glass" data-report-id="${item.id}" type="button" title="Reportar erro de vídeo, áudio ou legenda">
              ⚠ Reportar
            </button>
            ${isAdminUnlocked
              ? `<button class="btn btn-glass" data-edit-custom-id="${item.id}" type="button">✏ Editar (Admin)</button>
                 <button class="btn btn-danger-glass" data-admin-delete-id="${item.id}" type="button">🗑 Deletar (Admin)</button>`
              : isOwner
                ? `<button class="btn btn-glass" data-edit-custom-id="${item.id}" type="button">✏ Editar</button>
                   <button class="btn btn-danger-glass" data-delete-custom-id="${item.id}" type="button">🗑 Apagar Filme</button>`
                : item.isCustom
                  ? `<span class="owner-lock-pill" title="Identidade de quem publicou protegida por anonimato extremo">🕶️ Publicação Anônima</span>`
                  : ''
            }
          </div>
        </div>
      </div>

      <div class="modal-content-grid">
        <div>
          <div class="modal-meta-strip">
            <span class="match-score">${item.match}% relevante</span>
            ${item.imdbId && item.imdbRating
              ? `<a class="imdb-badge-gold" href="https://www.imdb.com/title/${encodeURIComponent(item.imdbId)}/" target="_blank" rel="noopener" title="Abrir ficha oficial no IMDb">IMDb ★ ${Number(item.imdbRating).toFixed(1)} ↗</a>`
              : item.imdbRating
                ? `<span class="imdb-badge-gold">IMDb ★ ${Number(item.imdbRating).toFixed(1)}</span>`
                : `<span class="star-score">★ ${item.score}</span>`}
            <span>${item.year}</span>
            <span class="age-badge age-${item.rating}">${item.rating}</span>
            <span>${item.durationLabel}</span>
            ${item.badges.map((b) => `<span class="tech-badge ${b.includes('4K') ? 'tech-4k' : 'tech-violet'}">${b}</span>`).join('')}
          </div>
          <p class="modal-synopsis">${item.synopsis}</p>
        </div>

        <div class="modal-specs">
          ${item.isCustom ? `<div><span class="spec-label">Privacidade: </span><span class="spec-value">🕶️ Publicação 100% Anônima</span></div>` : ''}
          <div><span class="spec-label">País / Origem: </span><span class="spec-value">${item.country || 'Internacional'}</span></div>
          <div><span class="spec-label">Elenco: </span><span class="spec-value">${item.cast.map((c) => `<button type="button" class="person-link-btn" data-open-person="${c.replace(/"/g, '&quot;')}">${c}</button>`).join(', ')}</span></div>
          <div><span class="spec-label">Direção: </span><span class="spec-value"><button type="button" class="person-link-btn" data-open-person="${(item.director || '').replace(/"/g, '&quot;')}">${item.director}</button></span></div>
          <div><span class="spec-label">Gêneros: </span><span class="spec-value">${item.genres.join(', ')}</span></div>
          <div><span class="spec-label">Áudio: </span><span class="spec-value">Português (Dublado), Original, Espanhol</span></div>
          <div><span class="spec-label">Legendas: </span><span class="spec-value">Português (BR), Inglês</span></div>
        </div>
      </div>

      ${episodesHTML}

      ${window.CineFluxFeatures ? window.CineFluxFeatures.renderCommentsHTML(item) : ''}

      ${similar.length ? `
        <div class="modal-section">
          <div class="modal-section-head">
            <h3>Títulos Semelhantes</h3>
          </div>
          <div class="similar-grid">
            ${similar.map(renderPosterCardHTML).join('')}
          </div>
        </div>
      ` : ''}
    `;

    const seasonSelect = document.getElementById('modal-season-select');
    if (seasonSelect) {
      seasonSelect.addEventListener('change', () => {
        appState.modalSeason = parseInt(seasonSelect.value, 10);
        renderDetailModal(item);
      });
    }

    if (window.CineFluxFeatures) {
      window.CineFluxFeatures.bindCommentsInsideModal(dom.detailModalBody, item);
    }
  }

  /* ========================================================================
     NOTIFICATIONS & SETTINGS / OPTIONAL LIVE TMDB
     ======================================================================== */
  function renderNotifications() {
    const latest = getVisibleCatalog().slice(0, 4);
    dom.notifDot.hidden = appState.notifRead || latest.length === 0;
    if (!latest.length) {
      dom.notificationsList.innerHTML = `<p class="settings-hint" style="padding:14px;">Nenhuma novidade ainda. Os novos filmes e séries que você publicar aparecerão aqui!</p>`;
      return;
    }
    dom.notificationsList.innerHTML = latest.map((item) => `
      <button class="notif-item" data-detail-id="${item.id}" type="button">
        <img class="notif-thumb" src="${item.poster}" alt="${item.title}">
        <div class="notif-body">
          <span class="notif-tag">${item.type === 'anime' ? 'NOVO ANIME' : item.type === 'series' ? 'NOVA SÉRIE' : 'NOVO FILME'}</span>
          <span class="notif-title">${item.title}</span>
          <span class="notif-desc">${item.year} · ${item.imdbRating ? `IMDb ★ ${item.imdbRating}` : `★ ${item.score}`} · ${item.quality}</span>
        </div>
      </button>
    `).join('');
  }

  function syncSettingsUI() {
    dom.prefAudio.value = appState.prefs.audio;
    dom.prefSubtitle.value = appState.prefs.subtitle;
    dom.prefQuality.value = appState.prefs.quality;
    dom.tmdbInput.value = appState.tmdbApiKey || '';

    if (appState.isTmdbLive) {
      dom.tmdbStatusBadge.textContent = `TMDB Ao Vivo (${appState.catalog.length} títulos)`;
      dom.tmdbStatusBadge.className = 'status-pill status-live';
      dom.btnDisconnectTmdb.hidden = false;
    } else {
      dom.tmdbStatusBadge.textContent = `Catálogo Curado Local (${appState.catalog.length} títulos)`;
      dom.tmdbStatusBadge.className = 'status-pill status-local';
      dom.btnDisconnectTmdb.hidden = true;
    }
  }

  async function connectTMDB(apiKey, silent = false) {
    try {
      dom.btnConnectTmdb.disabled = true;
      dom.btnConnectTmdb.textContent = 'Conectando...';
      const liveItems = await window.CineFluxTMDB.fetchCatalog(apiKey);
      appState.tmdbItems = liveItems;
      rebuildCatalog();
      appState.isTmdbLive = true;
      appState.tmdbApiKey = apiKey.trim();
      saveState();
      syncSettingsUI();
      appState.heroIndex = 0;
      renderCurrentView(true);
      if (!silent) showToast(`TMDB conectado! ${liveItems.length} lançamentos reais carregados.`);
    } catch (err) {
      if (!silent) showToast(`Erro TMDB: ${err.message}`);
    } finally {
      dom.btnConnectTmdb.disabled = false;
      dom.btnConnectTmdb.textContent = 'Conectar';
    }
  }

  /* ========================================================================
     LAUNCH STREAMING PLAYER
     ======================================================================== */
  function playTitle(itemId, options = {}) {
    const item = findItem(itemId);
    if (!item) return;

    const launchPlayer = () => {
      closeDetailModal();
      closeSearch();

      const hist = getProfileHistory()[itemId];
      const startTime = options.startTime != null ? options.startTime : (hist && !options.explicitEp ? hist.time : 0);
      const seasonNum = options.seasonNum || (hist ? hist.seasonNum : 1) || 1;
      const episodeNum = options.episodeNum || (hist ? hist.episodeNum : 1) || 1;

      window.CineFluxPlayer.open(item, {
        seasonNum,
        episodeNum,
        startTime,
        audioLang: appState.prefs.audio,
        subLang: appState.prefs.subtitle,
        quality: appState.prefs.quality
      });
    };

    const proceedAfterBilling = () => {
      if (window.CineFluxFeatures) {
        window.CineFluxFeatures.guardPlay(item, launchPlayer);
      } else {
        launchPlayer();
      }
    };

    if (window.CineFluxBilling) {
      window.CineFluxBilling.ensureCanWatch(proceedAfterBilling);
    } else {
      proceedAfterBilling();
    }
  }

  /* ========================================================================
     GLOBAL EVENT DELEGATION & BOOTSTRAP
     ======================================================================== */
  function bindEvents() {
    // Navbar scroll frosted glass effect
    window.addEventListener('scroll', () => {
      dom.navbar.classList.toggle('scrolled', window.scrollY > 24);
    }, { passive: true });

    // Close Profile Gate button & Create Profile controls
    dom.btnCloseProfileGate?.addEventListener('click', closeProfileGate);
    dom.btnPopoverAddProfile?.addEventListener('click', () => {
      dom.profilePopover.hidden = true;
      openCreateProfileModal();
    });
    dom.btnCloseCreateProfile?.addEventListener('click', closeCreateProfileModal);
    dom.btnCancelCreateProfile?.addEventListener('click', closeCreateProfileModal);
    dom.createProfileModal?.addEventListener('click', (e) => {
      if (e.target === dom.createProfileModal) closeCreateProfileModal();
    });
    dom.newProfileName?.addEventListener('input', syncNewProfilePreview);
    dom.newProfileKids?.addEventListener('change', syncNewProfilePreview);
    dom.newProfileColors?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-color]');
      if (!btn) return;
      appState.selectedNewColor = AVATAR_GRADIENTS[parseInt(btn.dataset.pickColor, 10)] || AVATAR_GRADIENTS[0];
      renderNewProfileColors();
      syncNewProfilePreview();
    });
    dom.formCreateProfile?.addEventListener('submit', handleCreateProfileSubmit);

    // Hero Controls
    dom.heroPrev.addEventListener('click', () => goToHeroSlide(appState.heroIndex - 1));
    dom.heroNext.addEventListener('click', () => goToHeroSlide(appState.heroIndex + 1));
    dom.heroSection.addEventListener('mouseenter', () => { appState.heroPaused = true; });
    dom.heroSection.addEventListener('mouseleave', () => { appState.heroPaused = false; });

    // Mobile Drawer
    dom.btnMobileMenu.addEventListener('click', () => { dom.mobileDrawer.hidden = false; });
    dom.btnCloseMobileMenu.addEventListener('click', () => { dom.mobileDrawer.hidden = true; });
    dom.mobileDrawer.querySelector('.mobile-drawer-backdrop').addEventListener('click', () => { dom.mobileDrawer.hidden = true; });

    // Search
    dom.btnOpenSearch.addEventListener('click', openSearch);
    dom.btnCloseSearch.addEventListener('click', closeSearch);
    dom.btnClearSearch.addEventListener('click', () => {
      dom.searchInput.value = '';
      performSearch('');
      dom.searchInput.focus();
    });
    dom.searchInput.addEventListener('input', (e) => performSearch(e.target.value));

    // Notifications Popover
    dom.btnNotifications.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.profilePopover.hidden = true;
      dom.notificationsPopover.hidden = !dom.notificationsPopover.hidden;
    });
    dom.btnMarkRead.addEventListener('click', () => {
      appState.notifRead = true;
      saveState();
      renderNotifications();
      showToast('Todas as notificações marcadas como lidas.');
    });

    // Profile Popover
    dom.btnProfileMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.notificationsPopover.hidden = true;
      dom.profilePopover.hidden = !dom.profilePopover.hidden;
    });
    dom.btnOpenProfileGate.addEventListener('click', () => {
      dom.profilePopover.hidden = true;
      openProfileGate();
    });

    // Settings Modal
    const openSettings = () => {
      dom.profilePopover.hidden = true;
      syncSettingsUI();
      window.CineFluxBilling?.syncUI();
      window.CineFluxFeatures?.syncParentalSettingsUI();
      dom.settingsModal.hidden = false;
      document.body.classList.add('no-scroll');
    };
    const closeSettings = () => {
      dom.settingsModal.hidden = true;
      if (dom.detailModal.hidden && dom.searchOverlay.hidden && !window.CineFluxPlayer.isOpen()) {
        document.body.classList.remove('no-scroll');
      }
    };
    dom.btnOpenSettings.addEventListener('click', openSettings);
    dom.btnOpenSettings2.addEventListener('click', openSettings);
    document.getElementById('footer-open-settings')?.addEventListener('click', openSettings);
    document.getElementById('footer-open-profiles')?.addEventListener('click', openProfileGate);
    dom.btnCloseSettings.addEventListener('click', closeSettings);
    dom.settingsModal.addEventListener('click', (e) => { if (e.target === dom.settingsModal) closeSettings(); });

    dom.prefAudio.addEventListener('change', () => {
      appState.prefs.audio = dom.prefAudio.value;
      saveState();
      showToast('Preferência de áudio salva.');
    });
    dom.prefSubtitle.addEventListener('change', () => {
      appState.prefs.subtitle = dom.prefSubtitle.value;
      saveState();
      showToast('Preferência de legendas salva.');
    });
    dom.prefQuality.addEventListener('change', () => {
      appState.prefs.quality = dom.prefQuality.value;
      saveState();
      showToast('Qualidade padrão atualizada.');
    });

    dom.btnConnectTmdb.addEventListener('click', () => {
      const key = dom.tmdbInput.value.trim();
      if (!key) {
        showToast('Cole uma chave API v3 válida do TMDB primeiro.');
        return;
      }
      connectTMDB(key);
    });
    dom.btnDisconnectTmdb.addEventListener('click', () => {
      appState.tmdbItems = [];
      rebuildCatalog();
      appState.isTmdbLive = false;
      appState.tmdbApiKey = '';
      saveState();
      syncSettingsUI();
      appState.heroIndex = 0;
      renderCurrentView(true);
      showToast('Catálogo local exclusivo restaurado.');
    });
    dom.btnResetProgress.addEventListener('click', () => {
      appState.history[appState.activeProfileId] = {};
      saveState();
      renderHomeRows();
      showToast('Histórico "Continuar Assistindo" limpo.');
    });

    // Detail Modal Close
    dom.btnCloseModal.addEventListener('click', closeDetailModal);
    dom.detailModal.addEventListener('click', (e) => { if (e.target === dom.detailModal) closeDetailModal(); });

    // Browse Filters & Ranking Sub-Tabs
    [dom.filterGenre, dom.filterCountry, dom.filterYear, dom.filterAudio, dom.filterQuality, dom.filterSort].filter(Boolean).forEach((sel) => {
      sel.addEventListener('change', () => {
        appState.browseFilters = {
          genre: dom.filterGenre.value,
          country: dom.filterCountry ? dom.filterCountry.value : 'all',
          year: dom.filterYear.value,
          audio: dom.filterAudio.value,
          quality: dom.filterQuality.value,
          sort: dom.filterSort.value
        };
        saveState();
        renderBrowseView(false);
      });
    });
    dom.rankingTabs?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rank-tab]');
      if (!btn) return;
      appState.activeRankTab = btn.dataset.rankTab;
      saveState();
      renderBrowseView(false);
    });
    dom.btnResetFilters.addEventListener('click', () => renderBrowseView(true));
    dom.btnEmptyAction.addEventListener('click', () => navigateTo('inicio'));

    // Global Click Delegation
    document.addEventListener('click', (e) => {
      // Close top dropdowns on outside click
      if (!e.target.closest('.nav-dropdown-wrap')) {
        dom.notificationsPopover.hidden = true;
        dom.profilePopover.hidden = true;
      }

      // Open Create Profile Modal ("+ Adicionar Perfil")
      if (e.target.closest('[data-open-create-profile]')) {
        openCreateProfileModal();
        return;
      }

      // Delete Extra Profile
      const delProfBtn = e.target.closest('[data-delete-profile]');
      if (delProfBtn) {
        e.stopPropagation();
        deleteExtraProfile(delProfBtn.dataset.deleteProfile);
        return;
      }

      // Profile select
      const profBtn = e.target.closest('[data-select-profile]');
      if (profBtn) {
        selectProfile(profBtn.dataset.selectProfile, true);
        return;
      }

      // Remove Continue Watching item
      const remHist = e.target.closest('[data-remove-history]');
      if (remHist) {
        e.stopPropagation();
        const id = remHist.dataset.removeHistory;
        delete getProfileHistory()[id];
        saveState();
        renderHomeRows();
        showToast('Removido de Continuar Assistindo');
        return;
      }

      // Toggle My List
      const listBtn = e.target.closest('[data-list-id]');
      if (listBtn) {
        e.stopPropagation();
        toggleMyList(listBtn.dataset.listId);
        return;
      }

      // Toggle Like
      const likeBtn = e.target.closest('[data-like-id]');
      if (likeBtn) {
        e.stopPropagation();
        toggleLike(likeBtn.dataset.likeId);
        return;
      }

      // Play Video
      const playEl = e.target.closest('[data-play-id]');
      if (playEl) {
        e.stopPropagation();
        const seasonNum = playEl.dataset.season ? parseInt(playEl.dataset.season, 10) : undefined;
        const episodeNum = playEl.dataset.episode ? parseInt(playEl.dataset.episode, 10) : undefined;
        const startTime = playEl.dataset.resumeTime ? parseFloat(playEl.dataset.resumeTime) : undefined;
        playTitle(playEl.dataset.playId, {
          seasonNum,
          episodeNum,
          startTime,
          explicitEp: !!playEl.dataset.episode
        });
        return;
      }

      // Share Deep Link (#filme=<id>)
      const shareEl = e.target.closest('[data-share-id]');
      if (shareEl) {
        e.stopPropagation();
        const item = findItem(shareEl.dataset.shareId);
        if (item) window.CineFluxFeatures?.shareTitle(item);
        return;
      }

      // Report Issue (#7)
      const reportEl = e.target.closest('[data-report-id]');
      if (reportEl) {
        e.stopPropagation();
        const item = findItem(reportEl.dataset.reportId);
        if (item) window.CineFluxFeatures?.openReportModal(item);
        return;
      }

      // Clickable Cast / Director Topic (#9)
      const personEl = e.target.closest('[data-open-person]');
      if (personEl) {
        e.stopPropagation();
        closeDetailModal();
        navigateTo(`person:${personEl.dataset.openPerson}`);
        return;
      }

      // Shorts quick Like / List (#1)
      const shortLike = e.target.closest('[data-short-like]');
      if (shortLike) {
        e.stopPropagation();
        toggleLike(shortLike.dataset.shortLike);
        if (appState.activeView === 'shorts') window.CineFluxFeatures?.renderShorts(getVisibleCatalog());
        return;
      }
      const shortList = e.target.closest('[data-short-list]');
      if (shortList) {
        e.stopPropagation();
        toggleMyList(shortList.dataset.shortList);
        if (appState.activeView === 'shorts') window.CineFluxFeatures?.renderShorts(getVisibleCatalog());
        return;
      }

      // Super Admin Delete ANY Title from Storefront (when Admin Mode is unlocked)
      const adminDelBtn = e.target.closest('[data-admin-delete-id]');
      if (adminDelBtn) {
        e.stopPropagation();
        const id = adminDelBtn.dataset.adminDeleteId;
        const item = findItem(id);
        if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) {
          window.CineFluxAdmin.deleteAnyTitleByAdmin(id, item ? item.title : '');
        }
        return;
      }

      // Delete Custom Title (Author-only check inside Studio)
      const deleteCustomBtn = e.target.closest('[data-delete-custom-id]');
      if (deleteCustomBtn) {
        e.stopPropagation();
        if (window.CineFluxStudio) {
          window.CineFluxStudio.requestDelete(deleteCustomBtn.dataset.deleteCustomId);
        }
        return;
      }

      // Edit Title from Detail Modal (Author or Unlocked Admin for ANY movie/series!)
      const editCustomBtn = e.target.closest('[data-edit-custom-id]');
      if (editCustomBtn) {
        e.stopPropagation();
        const item = findItem(editCustomBtn.dataset.editCustomId);
        if (item && window.CineFluxStudio) {
          const isAdmin = Boolean(window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked());
          closeDetailModal();
          window.CineFluxStudio.editById(item.id, { asAdmin: isAdmin, fallbackItem: item });
        }
        return;
      }

      // Open Detail Modal
      const detailEl = e.target.closest('[data-detail-id]');
      if (detailEl) {
        e.stopPropagation();
        dom.notificationsPopover.hidden = true;
        const item = findItem(detailEl.dataset.detailId);
        if (item) openDetailModal(item);
        return;
      }

      // Open Studio Hub
      const hubBtn = e.target.closest('[data-open-hub]');
      if (hubBtn) {
        navigateTo(`hub:${hubBtn.dataset.openHub}`);
        return;
      }

      // Navigation Links
      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        e.preventDefault();
        navigateTo(navBtn.dataset.nav);
        return;
      }

      // Hero Indicator
      const heroInd = e.target.closest('[data-hero-idx]');
      if (heroInd) {
        goToHeroSlide(parseInt(heroInd.dataset.heroIdx, 10));
        return;
      }

      // Carousel Scroll Arrows
      const arrow = e.target.closest('[data-scroll-row]');
      if (arrow) {
        const track = document.querySelector(`[data-track="${arrow.dataset.scrollRow}"]`);
        if (track) {
          const dir = parseInt(arrow.dataset.dir, 10);
          track.scrollBy({ left: dir * Math.max(320, track.clientWidth * 0.78), behavior: 'smooth' });
        }
        return;
      }

      // Search Quick Chips
      const chip = e.target.closest('[data-search-chip]');
      if (chip) {
        dom.searchInput.value = chip.dataset.searchChip;
        performSearch(chip.dataset.searchChip);
        return;
      }
    });

    // Mobile App Connect QR Modal
    const mobileModal = document.getElementById('mobile-app-modal');
    const openMobileModal = async () => {
      if (!mobileModal) return;
      const urlInput = document.getElementById('mobile-app-url-input');
      const qrImg = document.getElementById('mobile-app-qr-img');
      const net = await window.CineFluxSync?.refreshNetworkInfo();
      const installUrl = (net && net.installUrl) || `${window.location.origin}/instalar`;
      if (urlInput) urlInput.value = installUrl;
      const apkBtn = document.getElementById('btn-modal-download-apk');
      if (apkBtn) {
        apkBtn.hidden = !(net && net.apkAvailable);
        if (net && net.apkAvailable) {
          apkBtn.href = net.apkUrl || '/download/CINEFLUX.apk';
          apkBtn.textContent = `⬇ Baixar APK Android (${net.apkSizeMB} MB)`;
        }
      }
      if (qrImg) {
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=${encodeURIComponent(installUrl)}`;
      }
      mobileModal.hidden = false;
      document.body.classList.add('no-scroll');
    };
    const closeMobileModal = () => {
      if (!mobileModal) return;
      mobileModal.hidden = true;
      document.body.classList.remove('no-scroll');
    };
    document.getElementById('btn-open-mobile-app')?.addEventListener('click', openMobileModal);
    document.getElementById('footer-open-mobile-app')?.addEventListener('click', openMobileModal);
    document.getElementById('btn-close-mobile-app')?.addEventListener('click', closeMobileModal);
    mobileModal?.addEventListener('click', (e) => { if (e.target === mobileModal) closeMobileModal(); });
    document.getElementById('btn-copy-mobile-url')?.addEventListener('click', () => {
      const val = document.getElementById('mobile-app-url-input')?.value || '';
      navigator.clipboard?.writeText(val).catch(() => {});
      showToast('Link de instalação copiado! Cole no WhatsApp.');
    });
    document.getElementById('btn-share-app-whatsapp')?.addEventListener('click', () => {
      const val = document.getElementById('mobile-app-url-input')?.value || `${window.location.origin}/instalar`;
      const msg = encodeURIComponent(`🎬 Instale o aplicativo oficial *CINEFLUX* (Filmes, Séries & Animes em 4K com 7 dias grátis!):\n\n📲 Baixar e instalar: ${val}`);
      window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
    });

    // Live Real-Time Remote Sync Handler (100% silent & selective — zero screen flicker, zero loops!)
    window.addEventListener('cineflux:remote-sync', (ev) => {
      const key = (ev.detail && ev.detail.key) || '*';
      const isCatalogChange = key === '*' || key === 'cineflux_custom_titles_v1' || key === 'cineflux_admin_config_v1';

      if (key === '*' || key === 'cineflux_state_v1') loadState();
      if (key === '*' || key === 'cineflux_accounts_v1') window.CineFluxAuth?.reloadFromStorage?.();
      if (key === '*' || key === 'cineflux_billing_v1') window.CineFluxBilling?.reloadFromStorage?.();
      if (key === '*' || key === 'cineflux_comments_v1' || key === 'cineflux_reports_v1' || key === 'cineflux_parental_v1' || key === 'cineflux_devices_v1' || key === 'cineflux_referral_v1') {
        window.CineFluxFeatures?.reloadFromStorage?.();
      }
      if (key === '*' || key === 'cineflux_admin_config_v1') window.CineFluxAdmin?.reloadFromStorage?.();

      if (isCatalogChange) {
        if (key === 'cineflux_custom_titles_v1' || key === '*') {
          window.CineFluxStudio?.reloadFromStorage?.();
        }
        rebuildCatalog();
        if (!window.CineFluxPlayer || !window.CineFluxPlayer.isOpen()) {
          renderCurrentView(false);
          if (appState.modalItemId) {
            const refreshed = findItem(appState.modalItemId);
            if (refreshed) renderDetailModal(refreshed);
            else closeDetailModal();
          }
        }
      } else if (key === 'cineflux_state_v1') {
        renderProfiles();
      }
    });

    // Global Keyboard Shortcuts ('/' for Search, 'Escape' to close overlays)
    document.addEventListener('keydown', (e) => {
      if (window.CineFluxPlayer.isOpen()) return;
      if (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) return;
      if (window.CineFluxStudio && window.CineFluxStudio.isModalOpen()) return;
      if (window.CineFluxBilling && window.CineFluxBilling.isModalOpen()) return;
      if (window.CineFluxFeatures && window.CineFluxFeatures.isModalOpen()) return;
      if (window.CineFluxAdmin && window.CineFluxAdmin.isOpen()) return;
      const tag = document.activeElement && document.activeElement.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === '/' && !isTyping && dom.profileGate.hidden) {
        e.preventDefault();
        openSearch();
      } else if (e.key === 'Escape') {
        if (dom.createProfileModal && !dom.createProfileModal.hidden) closeCreateProfileModal();
        else if (!dom.profileGate.hidden) closeProfileGate();
        else if (!dom.searchOverlay.hidden) closeSearch();
        else if (!dom.detailModal.hidden) closeDetailModal();
        else if (!dom.settingsModal.hidden) closeSettings();
      }
    });
  }

  function init() {
    cacheDom();
    loadState();

    if (window.CineFluxAuth) {
      window.CineFluxAuth.init({
        onAuthChange(user, reason, meta = {}) {
          if (user) {
            const profiles = ensurePrimaryProfile(user);
            appState.activeProfileId = profiles[0].id;
            if (!appState.myLists[profiles[0].id]) {
              appState.myLists[profiles[0].id] = [];
            }
            if (!appState.history[profiles[0].id]) {
              appState.history[profiles[0].id] = {};
            }
            saveState();
            renderProfiles();
            window.CineFluxBilling?.syncUI();
            // When triggered from a Play button, skip profile gate so the movie starts right away!
            if (!meta || !meta.fromPlayGate) {
              dom.profileGate.hidden = false;
              document.body.classList.add('no-scroll');
            }
            renderCurrentView(true);
          } else if (reason === 'logout') {
            appState.activeProfileId = 'guest';
            saveState();
            renderProfiles();
            window.CineFluxBilling?.syncUI();
            dom.profileGate.hidden = true;
            document.body.classList.remove('no-scroll');
            renderCurrentView(true);
          }
        }
      });

      const loggedUser = window.CineFluxAuth.getCurrentUser();
      if (loggedUser) {
        const profiles = ensurePrimaryProfile(loggedUser);
        if (!profiles.some((p) => p.id === appState.activeProfileId)) {
          appState.activeProfileId = profiles[0].id;
        }
      } else {
        appState.activeProfileId = 'guest';
      }
    }

    if (window.CineFluxStudio) {
      window.CineFluxStudio.init({
        getCurrentOwner() {
          const prof = getActiveProfile();
          return { id: prof.id, name: prof.name };
        },
        onTitleDeleted(deletedId) {
          Object.keys(appState.myLists).forEach((pid) => {
            appState.myLists[pid] = (appState.myLists[pid] || []).filter((x) => x !== deletedId);
          });
          Object.keys(appState.history).forEach((pid) => {
            if (appState.history[pid]) delete appState.history[pid][deletedId];
          });
          saveState();
          syncListIndicators();
          if (appState.modalItemId === deletedId) closeDetailModal();
        },
        onCatalogChange() {
          rebuildCatalog();
          appState.heroIndex = 0;
          renderNotifications();
          renderCurrentView(false);
        }
      });
      rebuildCatalog();
    }

    if (window.CineFluxBilling) {
      window.CineFluxBilling.init({
        onStatusChange() {
          syncSettingsUI();
        }
      });
    }

    if (window.CineFluxFeatures) {
      window.CineFluxFeatures.init({
        getActiveProfile: () => getActiveProfile(),
        findItem: (id) => findItem(id),
        isInMyList: (id) => isInMyList(id),
        isLiked: (id) => isLiked(id),
        openDetailModal: (item) => openDetailModal(item),
        refreshDetailModal: (item) => {
          if (appState.modalItemId === item.id) renderDetailModal(item);
        }
      });
    }

    if (window.CineFluxAdmin) {
      window.CineFluxAdmin.init({
        getAllRawCatalog,
        onAdminTitleDeleted(deletedId) {
          Object.keys(appState.myLists).forEach((pid) => {
            appState.myLists[pid] = (appState.myLists[pid] || []).filter((x) => x !== deletedId);
          });
          Object.keys(appState.history).forEach((pid) => {
            if (appState.history[pid]) delete appState.history[pid][deletedId];
          });
          saveState();
          syncListIndicators();
          if (appState.modalItemId === deletedId) closeDetailModal();
        },
        onAdminCatalogMutated() {
          rebuildCatalog();
          renderNotifications();
          renderCurrentView(false);
        },
        onAdminForceReloadCustom() {
          window.CineFluxStudio?.reloadFromStorage();
          rebuildCatalog();
          renderCurrentView(false);
        }
      });
      rebuildCatalog();
    }

    renderProfiles();
    renderNotifications();
    syncSettingsUI();

    window.CineFluxPlayer.init({
      onProgressSave(entry) {
        const hist = getProfileHistory();
        hist[entry.id] = entry;
        saveState();
      },
      onClose() {
        if (appState.activeView === 'inicio') renderHomeRows();
      }
    });

    bindEvents();

    // Restore exact page from URL hash (#tela=...) or last visited page in localStorage on F5!
    const currentHash = window.location.hash || '';
    if (currentHash.startsWith('#tela=')) {
      const hashView = decodeURIComponent(currentHash.slice(6));
      if (hashView) appState.activeView = hashView;
    } else if (currentHash === '#inicio') {
      appState.activeView = 'inicio';
    }
    syncNavHighlight(appState.activeView);
    renderCurrentView(false);

    // Do NOT show the profile gate before the user signs up / logs in!
    dom.profileGate.hidden = true;
    if (!window.CineFluxAdmin || !window.CineFluxAdmin.isOpen()) {
      document.body.classList.remove('no-scroll');
    }

    // If the 7-day free trial already expired, prompt payment right on entry
    if (window.CineFluxBilling) {
      window.CineFluxBilling.checkEntryPaywall();
    }

    // Auto-reconnect TMDB if user previously saved a key
    if (appState.tmdbApiKey) {
      connectTMDB(appState.tmdbApiKey, true);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
