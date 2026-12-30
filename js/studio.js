/**
 * CINEFLUX — Content Studio (Add, Edit, Delete, Import & Export Movies, Series, and Animes)
 * Supports local image upload (with automatic canvas compression), image URLs,
 * direct MP4/WebM links, YouTube links, local PC video files, and multi-episode builder.
 */
window.CineFluxStudio = (function () {
  const STORAGE_KEY = 'cineflux_custom_titles_v1';

  const GENRE_OPTIONS = [
    'Ação', 'Ficção Científica', 'Suspense', 'Terror', 'Drama',
    'Comédia', 'Fantasia', 'Aventura', 'Anime', 'Animação',
    'Crime', 'Mistério', 'Romance', 'Família'
  ];

  const HUB_OPTIONS = [
    { id: 'originals', label: 'Originais' },
    { id: 'scifi', label: 'Max Sci-Fi' },
    { id: 'thriller', label: 'Dark Noir' },
    { id: 'animes', label: 'Anime Zone' },
    { id: 'acao', label: 'Ação Extrema' },
    { id: 'nacional', label: 'Brasil Play' }
  ];

  const PRESET_COVERS = [
    { label: 'Sci-Fi', poster: 'assets/posters/horizonte-zero.jpg', backdrop: 'assets/backdrops/hero-horizonte-zero.jpg' },
    { label: 'Fantasia', poster: 'assets/posters/imperio-cinzas.jpg', backdrop: 'assets/backdrops/hero-imperio-cinzas.jpg' },
    { label: 'Ação Noir', poster: 'assets/posters/sombra-do-rio.jpg', backdrop: 'assets/backdrops/hero-sombra-do-rio.jpg' },
    { label: 'Anime', poster: 'assets/posters/kurogane.jpg', backdrop: 'assets/backdrops/hero-kurogane.jpg' },
    { label: 'Espaço', poster: 'assets/posters/eclipse-saturno.jpg', backdrop: 'assets/posters/eclipse-saturno.jpg' },
    { label: 'Terror', poster: 'assets/posters/casa-404.jpg', backdrop: 'assets/posters/casa-404.jpg' }
  ];

  // Runtime map for local PC video blob URLs (cannot survive full reload, valid for entire session)
  const sessionBlobUrls = {};

  const state = {
    customTitles: [],
    editingId: null,
    editingBaseItem: null,
    returnToAdminAfterClose: false,
    pendingDeleteId: null,
    activeTab: 'create', // 'create' | 'manage'
    selectedType: 'movie',
    selectedGenres: ['Ação'],
    selectedHubs: ['originals'],
    posterData: '',
    backdropData: '',
    localVideoBlobUrl: '',
    localVideoFileName: '',
    episodes: [],
    getCurrentOwner: null,
    onCatalogChange: null,
    onTitleDeleted: null
  };

  const dom = {};

  function cacheDom() {
    dom.modal = document.getElementById('studio-modal');
    dom.btnClose = document.getElementById('btn-close-studio');
    dom.tabs = document.querySelectorAll('[data-studio-tab]');
    dom.panelCreate = document.getElementById('studio-panel-create');
    dom.panelManage = document.getElementById('studio-panel-manage');
    dom.panelReports = document.getElementById('studio-panel-reports');
    dom.customCountBadge = document.getElementById('studio-custom-count');

    dom.form = document.getElementById('form-add-media');
    dom.formHeading = document.getElementById('studio-form-heading');
    dom.typeBtns = document.querySelectorAll('[data-media-type]');
    dom.title = document.getElementById('media-title');
    dom.year = document.getElementById('media-year');
    dom.score = document.getElementById('media-score');
    dom.rating = document.getElementById('media-rating');
    dom.quality = document.getElementById('media-quality');
    dom.duration = document.getElementById('media-duration');
    dom.country = document.getElementById('media-country');
    dom.director = document.getElementById('media-director');
    dom.cast = document.getElementById('media-cast');
    dom.synopsis = document.getElementById('media-synopsis');
    dom.audioDub = document.getElementById('media-audio-dub');
    dom.audioLeg = document.getElementById('media-audio-leg');
    dom.flagHero = document.getElementById('media-flag-hero');
    dom.flagNew = document.getElementById('media-flag-new');

    dom.genreChips = document.getElementById('studio-genre-chips');
    dom.hubChips = document.getElementById('studio-hub-chips');
    dom.presetCovers = document.getElementById('studio-preset-covers');

    dom.posterUrl = document.getElementById('media-poster-url');
    dom.posterFile = document.getElementById('media-poster-file');
    dom.backdropUrl = document.getElementById('media-backdrop-url');
    dom.backdropFile = document.getElementById('media-backdrop-file');

    dom.videoUrl = document.getElementById('media-video-url');
    dom.videoFile = document.getElementById('media-video-file');
    dom.videoFileHint = document.getElementById('media-video-file-hint');

    dom.episodesBlock = document.getElementById('studio-episodes-block');
    dom.episodesBuilderList = document.getElementById('studio-episodes-list');
    dom.btnAddEpRow = document.getElementById('btn-add-ep-row');

    dom.formError = document.getElementById('studio-form-error');
    dom.btnSubmit = document.getElementById('btn-submit-media');
    dom.btnCancelEdit = document.getElementById('btn-cancel-edit-media');

    dom.previewCard = document.getElementById('studio-live-preview');
    dom.manageList = document.getElementById('studio-manage-list');
    dom.btnExportJson = document.getElementById('btn-export-catalog');
    dom.importJsonInput = document.getElementById('input-import-catalog');

    // Confirm Delete Modal
    dom.confirmModal = document.getElementById('confirm-delete-modal');
    dom.confirmThumb = document.getElementById('confirm-delete-thumb');
    dom.confirmTitle = document.getElementById('confirm-delete-title');
    dom.confirmMeta = document.getElementById('confirm-delete-meta');
    dom.btnCancelDelete = document.getElementById('btn-cancel-delete');
    dom.btnConfirmDelete = document.getElementById('btn-confirm-delete');
    dom.btnCloseConfirm = document.getElementById('btn-close-confirm-delete');
  }

  function getActiveOwner() {
    if (typeof state.getCurrentOwner === 'function') {
      const o = state.getCurrentOwner();
      if (o && o.id) return o;
    }
    return { id: 'uriel', name: 'Uriel' };
  }

  function canManage(item) {
    if (!item) return false;
    if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) return true;
    if (!item.isCustom) return false;
    const active = getActiveOwner();
    return Boolean(item.ownerId && item.ownerId === active.id);
  }

  /* ========================================================================
     PERSISTENCE & IMAGE COMPRESSION
     ======================================================================== */
  function loadCustomTitles() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      state.customTitles = Array.isArray(raw)
        ? raw.map((item) => ({
            ...item,
            isCustom: true,
            ownerId: item.ownerId || 'uriel',
            ownerName: item.ownerName || 'Uriel'
          }))
        : [];
    } catch (e) {
      state.customTitles = [];
    }
  }

  function saveCustomTitles() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.customTitles));
    } catch (e) {
      window.CineFluxToast?.('Aviso: limite de armazenamento local atingido. Use links de imagem (URL) para economizar espaço.');
    }
  }

  function compressImageFile(file, maxW, maxH, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          const ratio = Math.min(maxW / width, maxH / height, 1);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ========================================================================
     UI HELPERS & LIVE CARD PREVIEW
     ======================================================================== */
  function getEffectivePoster() {
    return state.posterData || dom.posterUrl.value.trim() || PRESET_COVERS[0].poster;
  }

  function getEffectiveBackdrop() {
    return state.backdropData || dom.backdropUrl.value.trim() || getEffectivePoster();
  }

  function renderChips() {
    dom.genreChips.innerHTML = GENRE_OPTIONS.map((g) => `
      <button type="button" class="chip-btn ${state.selectedGenres.includes(g) ? 'active' : ''}" data-pick-genre="${g}">${g}</button>
    `).join('');

    dom.hubChips.innerHTML = HUB_OPTIONS.map((h) => `
      <button type="button" class="chip-btn ${state.selectedHubs.includes(h.id) ? 'active' : ''}" data-pick-hub="${h.id}">${h.label}</button>
    `).join('');

    dom.presetCovers.innerHTML = PRESET_COVERS.map((p, idx) => `
      <button type="button" class="preset-cover-btn" data-preset-cover="${idx}" title="Usar arte pronta: ${p.label}">
        <img src="${p.poster}" alt="${p.label}">
        <span>${p.label}</span>
      </button>
    `).join('');
  }

  function updateLivePreview() {
    const title = dom.title.value.trim() || 'Título do Filme';
    const year = dom.year.value || '2026';
    const score = parseFloat(dom.score.value) || 9.0;
    const rating = dom.rating.value || '14';
    const quality = dom.quality.value || '4K';
    const isNew = dom.flagNew.checked;
    const hasDub = dom.audioDub.checked;
    const typeText = state.selectedType === 'anime' ? 'Anime' : state.selectedType === 'series' ? 'Série' : 'Filme';
    const poster = getEffectivePoster();

    dom.previewCard.innerHTML = `
      <div class="poster-card preview-poster-card">
        <img class="poster-img" src="${poster}" alt="${title}">
        <div class="poster-top-badges">
          <div>${isNew ? '<span class="card-pill card-pill-new">NOVO</span>' : ''}</div>
          <div style="display:flex; gap:5px;">
            <span class="card-pill card-pill-4k">${quality}</span>
            ${hasDub ? '<span class="card-pill card-pill-dub">DUB</span>' : '<span class="card-pill card-pill-dub">LEG</span>'}
          </div>
        </div>
        <div class="poster-bottom-overlay">
          <h3 class="poster-title">${title}</h3>
          <div class="poster-sub-meta">
            <span class="star-score">★ ${score.toFixed(1)}</span>
            <span>·</span>
            <span>${year}</span>
            <span>·</span>
            <span>${typeText}</span>
            <span class="age-badge age-${rating}" style="margin-left:auto; height:18px; min-width:20px; font-size:0.65rem;">${rating}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderEpisodesBuilder() {
    const isEpisodic = state.selectedType === 'series' || state.selectedType === 'anime';
    dom.episodesBlock.hidden = !isEpisodic;
    if (!isEpisodic) return;

    if (!state.episodes.length) {
      state.episodes.push({
        number: 1,
        title: 'Episódio 1 — Piloto',
        duration: state.selectedType === 'anime' ? '24 min' : '48 min',
        videoUrl: '',
        synopsis: 'O início da história.'
      });
    }

    dom.episodesBuilderList.innerHTML = state.episodes.map((ep, idx) => `
      <div class="ep-builder-row" data-ep-idx="${idx}">
        <div class="ep-builder-head">
          <strong>Episódio ${idx + 1}</strong>
          ${state.episodes.length > 1 ? `<button type="button" class="text-btn ep-del-btn" data-del-ep="${idx}">Remover</button>` : ''}
        </div>
        <div class="studio-grid-2">
          <input type="text" class="text-input" data-ep-field="title" value="${ep.title.replace(/"/g, '&quot;')}" placeholder="Nome do episódio">
          <input type="text" class="text-input" data-ep-field="duration" value="${ep.duration.replace(/"/g, '&quot;')}" placeholder="Duração (ex: 48 min)">
        </div>
        <input type="url" class="text-input" data-ep-field="videoUrl" value="${(ep.videoUrl || '').replace(/"/g, '&quot;')}" placeholder="Link do vídeo MP4 ou YouTube (opcional)">
        <input type="text" class="text-input" data-ep-field="synopsis" value="${(ep.synopsis || '').replace(/"/g, '&quot;')}" placeholder="Sinopse curta do episódio">
      </div>
    `).join('');
  }

  function syncEpisodesFromInputs() {
    const rows = dom.episodesBuilderList.querySelectorAll('.ep-builder-row');
    state.episodes = [...rows].map((row, idx) => ({
      number: idx + 1,
      title: row.querySelector('[data-ep-field="title"]').value.trim() || `Episódio ${idx + 1}`,
      duration: row.querySelector('[data-ep-field="duration"]').value.trim() || '45 min',
      videoUrl: row.querySelector('[data-ep-field="videoUrl"]').value.trim(),
      synopsis: row.querySelector('[data-ep-field="synopsis"]').value.trim() || `Episódio ${idx + 1}.`
    }));
  }

  function setMediaType(type) {
    state.selectedType = type;
    dom.typeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mediaType === type));
    if (!dom.duration.value.trim() || dom.duration.value === '2h 05min' || dom.duration.value === '1 Temporada') {
      dom.duration.value = type === 'movie' ? '2h 05min' : '1 Temporada';
    }
    if (type === 'anime' && !state.selectedGenres.includes('Anime')) {
      state.selectedGenres.push('Anime');
      if (!state.selectedHubs.includes('animes')) state.selectedHubs.push('animes');
      renderChips();
    }
    renderEpisodesBuilder();
    updateLivePreview();
  }

  function setTab(tab) {
    state.activeTab = tab;
    dom.tabs.forEach((b) => b.classList.toggle('active', b.dataset.studioTab === tab));
    dom.panelCreate.hidden = tab !== 'create';
    dom.panelManage.hidden = tab !== 'manage';
    if (dom.panelReports) dom.panelReports.hidden = tab !== 'reports';
    if (tab === 'manage') renderManageList();
    if (tab === 'reports') window.CineFluxFeatures?.renderStudioReports();
  }

  function resetForm() {
    state.editingId = null;
    state.editingBaseItem = null;
    state.selectedType = 'movie';
    state.selectedGenres = ['Ação'];
    state.selectedHubs = ['originals'];
    state.posterData = '';
    state.backdropData = '';
    state.localVideoBlobUrl = '';
    state.localVideoFileName = '';
    state.episodes = [];

    dom.form.reset();
    dom.year.value = '2026';
    dom.score.value = '9.0';
    dom.rating.value = '14';
    dom.quality.value = '4K';
    dom.duration.value = '2h 05min';
    dom.audioDub.checked = true;
    dom.audioLeg.checked = true;
    dom.flagNew.checked = true;
    dom.flagHero.checked = false;
    dom.videoFileHint.textContent = '';
    dom.formError.hidden = true;
    dom.formHeading.textContent = 'Adicionar Filme, Série ou Anime';
    dom.btnSubmit.textContent = 'Publicar na Plataforma';
    dom.btnCancelEdit.hidden = true;

    setMediaType('movie');
    renderChips();
    updateLivePreview();
  }

  function populateFormForEdit(item, options = {}) {
    const isAdmin = Boolean(options.asAdmin || (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()));
    if (!isAdmin && !canManage(item)) {
      window.CineFluxToast?.(`Somente ${item.ownerName || 'o autor'} pode editar este título.`);
      return false;
    }
    state.editingId = item.id;
    state.editingBaseItem = item.isCustom ? null : item;
    state.selectedType = item.type;
    state.selectedGenres = [...(item.genres || ['Ação'])];
    state.selectedHubs = [...(item.hubs || ['originals'])];
    state.posterData = item.poster && item.poster.startsWith('data:') ? item.poster : '';
    state.backdropData = item.backdrop && item.backdrop.startsWith('data:') ? item.backdrop : '';
    state.localVideoBlobUrl = sessionBlobUrls[item.id] || '';
    state.localVideoFileName = '';
    state.episodes = item.seasons && item.seasons[0] ? item.seasons[0].episodes.map((e) => ({ ...e })) : [];

    dom.title.value = item.title || '';
    dom.year.value = item.year || 2026;
    dom.score.value = item.score || 8.8;
    dom.rating.value = item.rating || '14';
    dom.quality.value = item.quality || '4K';
    dom.duration.value = item.durationLabel || '2h 00min';
    if (dom.country) dom.country.value = item.country || 'Brasil';
    dom.director.value = item.director || '';
    dom.cast.value = (item.cast || []).join(', ');
    dom.synopsis.value = item.synopsis || '';
    dom.posterUrl.value = state.posterData ? '' : (item.poster || '');
    dom.backdropUrl.value = state.backdropData ? '' : (item.backdrop || '');
    dom.videoUrl.value = (item.videoUrl && !item.videoUrl.startsWith('blob:')) ? item.videoUrl : '';
    dom.audioDub.checked = (item.audio || []).includes('Dublado');
    dom.audioLeg.checked = (item.audio || []).includes('Legendado');
    dom.flagHero.checked = !!item.featured;
    dom.flagNew.checked = !!item.isNew;
    dom.formError.hidden = true;

    dom.formHeading.textContent = `Editar: ${item.title}`;
    dom.btnSubmit.textContent = 'Salvar Alterações';
    dom.btnCancelEdit.hidden = false;

    setMediaType(item.type);
    renderChips();
    updateLivePreview();
    setTab('create');
  }

  /* ========================================================================
     SUBMIT NEW OR EDITED TITLE
     ======================================================================== */
  function handleFormSubmit(e) {
    e.preventDefault();
    dom.formError.hidden = true;

    const title = dom.title.value.trim();
    if (title.length < 2) {
      dom.formError.textContent = 'Digite o nome do filme, série ou anime.';
      dom.formError.hidden = false;
      return;
    }

    const year = parseInt(dom.year.value, 10) || 2026;
    const score = Math.min(10, Math.max(1, parseFloat(dom.score.value) || 8.8));
    const rating = dom.rating.value || '14';
    const quality = dom.quality.value || '4K';
    const durationLabel = dom.duration.value.trim() || (state.selectedType === 'movie' ? '2h 00min' : '1 Temporada');
    const director = dom.director.value.trim() || 'Direção Independente';
    const cast = dom.cast.value.trim()
      ? dom.cast.value.split(',').map((s) => s.trim()).filter(Boolean)
      : ['Elenco Principal'];
    const synopsis = dom.synopsis.value.trim() || 'Título adicionado ao catálogo exclusivo do CINEFLUX em alta definição.';

    const audio = [];
    if (dom.audioDub.checked) audio.push('Dublado');
    if (dom.audioLeg.checked) audio.push('Legendado');
    if (!audio.length) audio.push('Dublado');

    const genres = state.selectedGenres.length ? [...state.selectedGenres] : ['Ação'];
    const hubs = state.selectedHubs.length ? [...state.selectedHubs] : ['originals'];

    const poster = getEffectivePoster();
    const backdrop = getEffectiveBackdrop();

    const defaultDemo = window.CINEFLUX_DATA.demoStreams[0];
    const enteredVideo = dom.videoUrl.value.trim();
    const effectiveVideo = state.localVideoBlobUrl || enteredVideo || defaultDemo;

    const isAdmin = Boolean(window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked());
    const existingItem = state.editingId ? state.customTitles.find((t) => t.id === state.editingId) : null;
    if (existingItem && !isAdmin && !canManage(existingItem)) {
      window.CineFluxToast?.(`Ação bloqueada: somente ${existingItem.ownerName || 'o autor'} pode alterar este título.`);
      return;
    }

    const activeOwner = getActiveOwner();
    const editingBase = state.editingBaseItem;
    const id = state.editingId || `custom-${Date.now()}`;
    if (state.localVideoBlobUrl) {
      sessionBlobUrls[id] = state.localVideoBlobUrl;
    }

    const badges = [quality === '4K' ? '4K UHD' : 'FULL HD'];
    if (audio.includes('Dublado') && audio.includes('Legendado')) badges.push('DUB / LEG');
    else if (audio.includes('Dublado')) badges.push('DUBLADO PT-BR');
    else badges.push('LEGENDADO');
    badges.push(editingBase ? 'EDITADO ADMIN' : 'ADICIONADO');

    const item = {
      id,
      isCustom: true,
      replacesBaseId: editingBase ? editingBase.id : (existingItem ? existingItem.replacesBaseId : null),
      ownerId: existingItem ? existingItem.ownerId : activeOwner.id,
      ownerName: existingItem ? existingItem.ownerName : (isAdmin ? 'Admin' : activeOwner.name),
      createdAt: existingItem ? existingItem.createdAt : new Date().toLocaleDateString('pt-BR'),
      title,
      country: (dom.country && dom.country.value) || 'Brasil',
      type: state.selectedType,
      year,
      rating,
      score: Number(score.toFixed(1)),
      match: Math.min(99, Math.max(85, Math.round(score * 10 + 3))),
      durationLabel,
      quality,
      badges,
      audio,
      genres,
      hubs,
      tagline: 'Adicionado ao seu catálogo CINEFLUX',
      synopsis,
      cast,
      director,
      poster,
      backdrop,
      accent: 'rgba(124, 58, 237, 0.28)',
      featured: dom.flagHero.checked,
      isNew: dom.flagNew.checked,
      topRank: null,
      videoUrl: state.localVideoBlobUrl ? defaultDemo : effectiveVideo,
      subtitles: window.CINEFLUX_DATA.defaultSubtitles
    };

    if (state.selectedType === 'series' || state.selectedType === 'anime') {
      syncEpisodesFromInputs();
      item.seasons = [
        {
          number: 1,
          episodes: state.episodes.map((ep, idx) => ({
            number: idx + 1,
            title: ep.title,
            duration: ep.duration,
            synopsis: ep.synopsis,
            thumb: backdrop,
            videoUrl: ep.videoUrl || (state.localVideoBlobUrl ? defaultDemo : effectiveVideo)
          }))
        }
      ];
    }

    if (state.editingId) {
      const idx = state.customTitles.findIndex((t) => t.id === state.editingId);
      if (idx >= 0) state.customTitles[idx] = item;
      else state.customTitles.unshift(item);
      window.CineFluxToast?.(`"${title}" atualizado com sucesso!`);
    } else {
      state.customTitles.unshift(item);
      window.CineFluxToast?.(`"${title}" publicado na plataforma CINEFLUX!`);
    }

    saveCustomTitles();
    updateCountBadge();
    notifyCatalogChange();
    resetForm();
    closeModal();
  }

  /* ========================================================================
     MANAGE CUSTOM TITLES LIST (Play / Edit / Delete / Export / Import)
     ======================================================================== */
  function renderManageList() {
    updateCountBadge();
    if (!state.customTitles.length) {
      dom.manageList.innerHTML = `
        <div class="empty-state" style="padding:36px 20px;">
          <div class="empty-icon">🎬</div>
          <h3>Nenhum título adicionado ainda</h3>
          <p>Use a aba "+ Novo Título" para cadastrar seus próprios filmes, séries ou animes com capa e vídeo.</p>
          <button class="btn btn-primary btn-sm" id="btn-empty-go-create" type="button">+ Adicionar Primeiro Filme</button>
        </div>
      `;
      document.getElementById('btn-empty-go-create')?.addEventListener('click', () => setTab('create'));
      return;
    }

    dom.manageList.innerHTML = state.customTitles.map((item) => {
      const typeLabel = item.type === 'anime' ? 'Anime' : item.type === 'series' ? 'Série' : 'Filme';
      const hasYt = (item.videoUrl || '').includes('youtu');
      const hasBlob = !!sessionBlobUrls[item.id];
      const srcBadge = hasBlob ? 'Arquivo Local' : hasYt ? 'YouTube' : 'Stream MP4';
      const isOwner = canManage(item);
      return `
        <div class="manage-item-row">
          <img class="manage-thumb" src="${item.poster}" alt="${item.title}">
          <div class="manage-info">
            <div class="manage-title-line">
              <strong>${item.title}</strong>
              <span class="tech-badge tech-violet">${typeLabel}</span>
              <span class="tech-badge">${srcBadge}</span>
              ${item.featured ? '<span class="tech-badge tech-4k">HERO</span>' : ''}
            </div>
            <p class="manage-meta">
              ${item.year} · ★ ${item.score} · ${item.durationLabel} ·
              <span class="owner-tag ${isOwner ? 'is-me' : ''}">Enviado por ${item.ownerName || 'Autor'}${isOwner ? ' (Você)' : ''}</span>
            </p>
          </div>
          <div class="manage-actions">
            <button class="btn btn-white btn-sm" data-studio-play="${item.id}" type="button">▶ Assistir</button>
            ${isOwner
              ? `<button class="btn btn-glass btn-sm" data-studio-edit="${item.id}" type="button">✏ Editar</button>
                 <button class="btn btn-ghost-sm manage-del-btn" data-studio-delete="${item.id}" type="button">🗑 Apagar</button>`
              : `<span class="owner-lock-pill" title="Somente ${item.ownerName || 'o autor'} pode apagar ou editar">🔒 Somente ${item.ownerName || 'o autor'}</span>`
            }
          </div>
        </div>
      `;
    }).join('');
  }

  function requestDelete(id) {
    if (!dom.confirmModal) cacheDom();
    const target = state.customTitles.find((t) => t.id === id);
    if (!target) return;
    if (!canManage(target)) {
      window.CineFluxToast?.(`Ação bloqueada: somente ${target.ownerName || 'quem enviou'} pode apagar "${target.title}".`);
      return;
    }

    state.pendingDeleteId = id;
    dom.confirmThumb.src = target.poster;
    dom.confirmThumb.alt = target.title;
    dom.confirmTitle.textContent = target.title;
    dom.confirmMeta.textContent = `Enviado por você (${target.ownerName}) · ${target.year} · ${target.durationLabel}`;
    dom.confirmModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeConfirmModal() {
    state.pendingDeleteId = null;
    if (dom.confirmModal) dom.confirmModal.hidden = true;
    const anyOpen =
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (dom.modal && !dom.modal.hidden) ||
      (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  function executeConfirmedDelete() {
    const id = state.pendingDeleteId;
    if (!id) return;
    const target = state.customTitles.find((t) => t.id === id);
    if (!target) {
      closeConfirmModal();
      return;
    }
    if (!canManage(target)) {
      closeConfirmModal();
      window.CineFluxToast?.(`Ação bloqueada: somente ${target.ownerName || 'quem enviou'} pode apagar este título.`);
      return;
    }

    state.customTitles = state.customTitles.filter((t) => t.id !== id);
    delete sessionBlobUrls[id];
    if (state.editingId === id) resetForm();

    saveCustomTitles();
    closeConfirmModal();
    updateCountBadge();
    if (!dom.panelManage.hidden) renderManageList();
    if (typeof state.onTitleDeleted === 'function') state.onTitleDeleted(id);
    notifyCatalogChange();
    window.CineFluxToast?.(`"${target.title}" foi apagado da plataforma.`);
  }

  function updateCountBadge() {
    if (!dom.customCountBadge) return;
    dom.customCountBadge.textContent = state.customTitles.length;
    dom.customCountBadge.hidden = state.customTitles.length === 0;
  }

  function getHydratedCustomTitles() {
    return state.customTitles.map((item) => {
      const blob = sessionBlobUrls[item.id];
      if (!blob) return item;
      return { ...item, videoUrl: blob };
    });
  }

  function notifyCatalogChange() {
    if (typeof state.onCatalogChange === 'function') {
      state.onCatalogChange(getHydratedCustomTitles());
    }
  }

  function openModal(tab = 'create') {
    if (!dom.modal) cacheDom();
    renderChips();
    updateLivePreview();
    updateCountBadge();
    setTab(tab);
    dom.modal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeModal() {
    if (!dom.modal) return;
    dom.modal.hidden = true;
    const goBackAdmin = state.returnToAdminAfterClose;
    state.returnToAdminAfterClose = false;
    if (goBackAdmin && window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) {
      window.CineFluxAdmin.openDashboard();
      return;
    }
    const anyOpen =
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  function bindEvents() {
    dom.btnClose.addEventListener('click', closeModal);
    dom.modal.addEventListener('click', (e) => { if (e.target === dom.modal) closeModal(); });

    dom.tabs.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.studioTab)));
    dom.typeBtns.forEach((b) => b.addEventListener('click', () => setMediaType(b.dataset.mediaType)));

    // Live preview updates
    [dom.title, dom.year, dom.score, dom.rating, dom.quality, dom.posterUrl, dom.flagNew, dom.audioDub, dom.audioLeg].forEach((el) => {
      el.addEventListener('input', updateLivePreview);
      el.addEventListener('change', updateLivePreview);
    });

    // Genre & Hub & Preset cover delegation
    dom.genreChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-genre]');
      if (!btn) return;
      const g = btn.dataset.pickGenre;
      const idx = state.selectedGenres.indexOf(g);
      if (idx >= 0) {
        if (state.selectedGenres.length > 1) state.selectedGenres.splice(idx, 1);
      } else if (state.selectedGenres.length < 4) {
        state.selectedGenres.push(g);
      }
      renderChips();
    });

    dom.hubChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-hub]');
      if (!btn) return;
      const h = btn.dataset.pickHub;
      const idx = state.selectedHubs.indexOf(h);
      if (idx >= 0) {
        if (state.selectedHubs.length > 1) state.selectedHubs.splice(idx, 1);
      } else {
        state.selectedHubs.push(h);
      }
      renderChips();
    });

    dom.presetCovers.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset-cover]');
      if (!btn) return;
      const preset = PRESET_COVERS[parseInt(btn.dataset.presetCover, 10)];
      if (!preset) return;
      state.posterData = '';
      state.backdropData = '';
      dom.posterUrl.value = preset.poster;
      dom.backdropUrl.value = preset.backdrop;
      updateLivePreview();
      window.CineFluxToast?.(`Arte pronta "${preset.label}" aplicada!`);
    });

    // Local image uploads with compression
    dom.posterFile.addEventListener('change', async () => {
      const file = dom.posterFile.files && dom.posterFile.files[0];
      if (!file) return;
      try {
        state.posterData = await compressImageFile(file, 460, 690, 0.82);
        dom.posterUrl.value = '';
        updateLivePreview();
        window.CineFluxToast?.('Capa vertical carregada!');
      } catch (err) {
        window.CineFluxToast?.('Não foi possível ler essa imagem.');
      }
    });

    dom.backdropFile.addEventListener('change', async () => {
      const file = dom.backdropFile.files && dom.backdropFile.files[0];
      if (!file) return;
      try {
        state.backdropData = await compressImageFile(file, 960, 540, 0.8);
        dom.backdropUrl.value = '';
        window.CineFluxToast?.('Banner widescreen carregado!');
      } catch (err) {
        window.CineFluxToast?.('Não foi possível ler o banner.');
      }
    });

    // Local PC video file attachment
    dom.videoFile.addEventListener('change', () => {
      const file = dom.videoFile.files && dom.videoFile.files[0];
      if (!file) return;
      state.localVideoBlobUrl = URL.createObjectURL(file);
      state.localVideoFileName = file.name;
      dom.videoFileHint.textContent = `✓ Vídeo selecionado: ${file.name} (pronto para tocar nesta sessão!)`;
    });

    // Episodes builder actions
    dom.btnAddEpRow.addEventListener('click', () => {
      syncEpisodesFromInputs();
      const nextNum = state.episodes.length + 1;
      state.episodes.push({
        number: nextNum,
        title: `Episódio ${nextNum}`,
        duration: state.selectedType === 'anime' ? '24 min' : '48 min',
        videoUrl: '',
        synopsis: `Continuação no episódio ${nextNum}.`
      });
      renderEpisodesBuilder();
    });

    dom.episodesBuilderList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-ep]');
      if (!del) return;
      syncEpisodesFromInputs();
      state.episodes.splice(parseInt(del.dataset.delEp, 10), 1);
      renderEpisodesBuilder();
    });

    dom.form.addEventListener('submit', handleFormSubmit);
    dom.btnCancelEdit.addEventListener('click', resetForm);

    // Manage list actions
    dom.manageList.addEventListener('click', (e) => {
      const playBtn = e.target.closest('[data-studio-play]');
      const editBtn = e.target.closest('[data-studio-edit]');
      const delBtn = e.target.closest('[data-studio-delete]');

      if (playBtn) {
        const id = playBtn.dataset.studioPlay;
        const item = getHydratedCustomTitles().find((t) => t.id === id);
        if (item) {
          const runPlay = () => {
            closeModal();
            window.CineFluxPlayer.open(item, { seasonNum: 1, episodeNum: 1 });
          };
          if (window.CineFluxBilling) window.CineFluxBilling.ensureCanWatch(runPlay);
          else runPlay();
        }
        return;
      }
      if (editBtn) {
        const item = state.customTitles.find((t) => t.id === editBtn.dataset.studioEdit);
        if (item) populateFormForEdit(item);
        return;
      }
      if (delBtn) {
        requestDelete(delBtn.dataset.studioDelete);
      }
    });

    // Confirm Delete Modal controls
    dom.btnCancelDelete.addEventListener('click', closeConfirmModal);
    dom.btnCloseConfirm.addEventListener('click', closeConfirmModal);
    dom.confirmModal.addEventListener('click', (e) => { if (e.target === dom.confirmModal) closeConfirmModal(); });
    dom.btnConfirmDelete.addEventListener('click', executeConfirmedDelete);

    // Export / Import JSON catalog backup
    dom.btnExportJson.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.customTitles, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cineflux-meu-catalogo.json';
      a.click();
      URL.revokeObjectURL(url);
      window.CineFluxToast?.('Catálogo exportado em JSON!');
    });

    dom.importJsonInput.addEventListener('change', () => {
      const file = dom.importJsonInput.files && dom.importJsonInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!Array.isArray(parsed)) throw new Error('Formato inválido');
          const valid = parsed.filter((x) => x && x.title && x.id);
          const existingIds = new Set(state.customTitles.map((x) => x.id));
          let added = 0;
          const activeOwner = getActiveOwner();
          valid.forEach((item) => {
            if (!existingIds.has(item.id)) {
              state.customTitles.unshift({
                ...item,
                isCustom: true,
                ownerId: item.ownerId || activeOwner.id,
                ownerName: item.ownerName || activeOwner.name
              });
              added++;
            }
          });
          saveCustomTitles();
          notifyCatalogChange();
          renderManageList();
          window.CineFluxToast?.(`${added} títulos importados com sucesso!`);
        } catch (err) {
          window.CineFluxToast?.('Arquivo JSON inválido.');
        }
        dom.importJsonInput.value = '';
      };
      reader.readAsText(file);
    });

    // Triggers across UI
    document.getElementById('btn-nav-add-media')?.addEventListener('click', () => openModal('create'));
    document.getElementById('btn-mobile-add-media')?.addEventListener('click', () => {
      document.getElementById('mobile-drawer').hidden = true;
      openModal('create');
    });
    document.getElementById('btn-popover-studio')?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openModal('create');
    });
    document.getElementById('btn-browse-add-media')?.addEventListener('click', () => openModal('create'));
    document.getElementById('footer-open-studio')?.addEventListener('click', () => openModal('create'));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dom.confirmModal && !dom.confirmModal.hidden) closeConfirmModal();
        else if (dom.modal && !dom.modal.hidden) closeModal();
      }
    });
  }

  function init(callbacks = {}) {
    cacheDom();
    state.getCurrentOwner = callbacks.getCurrentOwner;
    state.onCatalogChange = callbacks.onCatalogChange;
    state.onTitleDeleted = callbacks.onTitleDeleted;
    loadCustomTitles();
    bindEvents();
    resetForm();
    updateCountBadge();
  }

  function editById(id, options = {}) {
    if (!dom.modal) cacheDom();
    const isAdmin = Boolean(options.asAdmin || (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()));
    let item = state.customTitles.find((t) => t.id === id);
    if (!item && isAdmin && options.fallbackItem) {
      item = options.fallbackItem;
    }
    if (!item) {
      openModal('manage');
      return;
    }
    if (!isAdmin && !canManage(item)) {
      window.CineFluxToast?.(`Ação bloqueada: somente ${item.ownerName || 'o autor'} pode editar este título.`);
      return;
    }
    state.returnToAdminAfterClose = Boolean(options.returnToAdmin);
    populateFormForEdit(item, { asAdmin: isAdmin });
    dom.modal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function reloadFromStorage() {
    loadCustomTitles();
    updateCountBadge();
    notifyCatalogChange();
  }

  return {
    init,
    openModal,
    editById,
    requestDelete,
    canManage,
    reloadFromStorage,
    closeModal,
    getCustomTitles: getHydratedCustomTitles,
    isModalOpen: () => Boolean((dom.modal && !dom.modal.hidden) || (dom.confirmModal && !dom.confirmModal.hidden))
  };
})();
