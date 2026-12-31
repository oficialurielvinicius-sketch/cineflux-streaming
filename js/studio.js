/**
 * CINEFLUX — Content Studio (Add, Edit, Delete, Import & Export Movies, Series, and Animes)
 * Supports local image upload (with automatic canvas compression), image URLs,
 * direct MP4/WebM links, YouTube links, local PC video files, and multi-episode builder.
 */
window.CineFluxStudio = (function () {
  const STORAGE_KEY = 'cineflux_custom_titles_v1';
  // Strictly device-local secret ownership tokens (NEVER synced to server, NEVER shared, NEVER exported)
  const PRIVATE_KEYS_STORAGE = 'cineflux_private_upload_keys_v1';
  const STRIP_IDENTITY_FIELDS = [
    'ownerId', 'ownerName', 'author', 'authorName', 'addedBy', 'addedById',
    'addedByName', 'accountId', 'profileId', 'email', 'phone', 'uploader',
    'uploaderId', 'uploaderName', 'ip', 'deviceId', 'userAgent', 'createdAt'
  ];

  // Synchronous FIPS 180-4 SHA-256 for zero-knowledge anonymous ownership verification
  function sha256Sync(str) {
    const utf8 = unescape(encodeURIComponent(String(str)));
    const words = [];
    for (let i = 0; i < utf8.length; i++) {
      words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
    }
    const bitLen = utf8.length * 8;
    words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
    words[((bitLen + 64 >> 9) << 4) + 15] = bitLen;

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const rrot = (n, x) => (x >>> n) | (x << (32 - n));
    const W = new Array(64);

    for (let i = 0; i < words.length; i += 16) {
      let [a, b, c, d, e, f, g, h] = H;
      for (let j = 0; j < 64; j++) {
        if (j < 16) W[j] = words[i + j] | 0;
        else {
          const s0 = rrot(7, W[j - 15]) ^ rrot(18, W[j - 15]) ^ (W[j - 15] >>> 3);
          const s1 = rrot(17, W[j - 2]) ^ rrot(19, W[j - 2]) ^ (W[j - 2] >>> 10);
          W[j] = (W[j - 16] + s0 + W[j - 7] + s1) | 0;
        }
        const S1 = rrot(6, e) ^ rrot(11, e) ^ rrot(25, e);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[j] + W[j]) | 0;
        const S0 = rrot(2, a) ^ rrot(13, a) ^ rrot(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function generateRandomSecret() {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint8Array(32);
      window.crypto.getRandomValues(buf);
      return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return sha256Sync(`${Math.random()}::${Date.now()}::${Math.random()}`);
  }

  function computeAnonHash(titleId, secret) {
    return sha256Sync(`CINEFLUX_ANON_V1::${titleId}::${secret}`);
  }

  function loadPrivateKeys() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PRIVATE_KEYS_STORAGE) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function savePrivateKeys(map) {
    try {
      localStorage.setItem(PRIVATE_KEYS_STORAGE, JSON.stringify(map));
    } catch {}
  }

  function registerLocalSecretFor(titleId) {
    const keys = loadPrivateKeys();
    const secret = generateRandomSecret();
    keys[titleId] = secret;
    savePrivateKeys(keys);
    return computeAnonHash(titleId, secret);
  }

  function removeLocalSecretFor(titleId) {
    const keys = loadPrivateKeys();
    if (keys[titleId]) {
      delete keys[titleId];
      savePrivateKeys(keys);
    }
  }

  function hasLocalOwnership(item) {
    if (!item || !item.id || !item.anonKeyHash) return false;
    const keys = loadPrivateKeys();
    const secret = keys[item.id];
    if (!secret) return false;
    return computeAnonHash(item.id, secret) === item.anonKeyHash;
  }

  function stripIdentityFields(item) {
    const clean = { ...item, isCustom: true, isAnonymous: true };
    STRIP_IDENTITY_FIELDS.forEach((f) => { delete clean[f]; });
    return clean;
  }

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
    imdbId: '',
    imdbRating: null,
    imdbOriginalTitle: '',
    imdbSearchTimer: null,
    imdbSearchSeq: 0,
    imdbResults: [],
    userEditedSynopsis: false,
    isUploading: false,
    activeUploadXhr: null,
    activeMultipart: null,
    activePollTimer: null,
    uploadDoneWhileHidden: false,
    uploadFileName: '',
    uploadPct: 0,
    uploadStatusLabel: '',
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
    dom.btnImdbLookup = document.getElementById('btn-imdb-lookup');
    dom.imdbBar = document.getElementById('studio-imdb-bar');
    dom.imdbDropdown = document.getElementById('studio-imdb-dropdown');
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
    dom.legalBox = document.getElementById('studio-legal-box');
    dom.legalTerms = document.getElementById('media-legal-terms');

    dom.genreChips = document.getElementById('studio-genre-chips');
    dom.hubChips = document.getElementById('studio-hub-chips');
    dom.presetCovers = document.getElementById('studio-preset-covers');

    dom.posterUrl = document.getElementById('media-poster-url');
    dom.posterFile = document.getElementById('media-poster-file');
    dom.backdropUrl = document.getElementById('media-backdrop-url');
    dom.backdropFile = document.getElementById('media-backdrop-file');

    dom.videoUrl = document.getElementById('media-video-url');
    dom.videoFile = document.getElementById('media-video-file');
    dom.mp4Preset = document.getElementById('media-mp4-preset');
    dom.btnPickCloudVideo = document.getElementById('btn-pick-cloud-video');
    dom.cloudPicker = document.getElementById('studio-cloud-picker');
    dom.transcodeBox = document.getElementById('studio-transcode-box');
    dom.transcodeLabel = document.getElementById('studio-transcode-label');
    dom.transcodePct = document.getElementById('studio-transcode-pct');
    dom.transcodeFill = document.getElementById('studio-transcode-fill');
    dom.videoFileHint = document.getElementById('media-video-file-hint');
    dom.videoServerInfo = document.getElementById('studio-video-server-info');
    dom.subPt = document.getElementById('media-sub-pt');
    dom.subEn = document.getElementById('media-sub-en');
    dom.subPtFile = document.getElementById('media-sub-pt-file');
    dom.subEnFile = document.getElementById('media-sub-en-file');
    dom.subHint = document.getElementById('media-sub-hint');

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
    return { id: 'guest', name: 'Anônimo' };
  }

  function canManage(item) {
    if (!item) return false;
    if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) return true;
    if (!item.isCustom) return false;
    return hasLocalOwnership(item);
  }

  /* ========================================================================
     PERSISTENCE & IMAGE COMPRESSION (Zero-Knowledge Anonymous Scrubbing)
     ======================================================================== */
  function loadCustomTitles() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      const active = getActiveOwner();
      let needsCleanSave = false;

      state.customTitles = Array.isArray(raw)
        ? raw.map((item) => {
            let hadLegacyIdentity = STRIP_IDENTITY_FIELDS.some((f) => item[f] !== undefined);
            let anonKeyHash = item.anonKeyHash || '';

            // Seamless one-time migration: if legacy item belonged to this profile, issue a private local secret and wipe all identity fields
            if (!anonKeyHash && item.ownerId && item.ownerId === active.id) {
              anonKeyHash = registerLocalSecretFor(item.id);
              needsCleanSave = true;
            }
            if (hadLegacyIdentity || !item.isAnonymous) needsCleanSave = true;

            const clean = stripIdentityFields(item);
            if (anonKeyHash) clean.anonKeyHash = anonKeyHash;
            return clean;
          })
        : [];

      if (needsCleanSave) {
        saveCustomTitles();
      }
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
          <div style="display:flex; gap:5px; align-items:center;">
            ${isNew ? '<span class="card-pill card-pill-new">NOVO</span>' : ''}
            ${state.imdbRating ? `<span class="imdb-card-pill">IMDb ${Number(state.imdbRating).toFixed(1)}</span>` : ''}
          </div>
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

  /* ========================================================================
     AUTOMATIC IMDb RATING + PT-BR SYNOPSIS LOOKUP ENGINE
     ======================================================================== */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hideImdbDropdown() {
    if (dom.imdbDropdown) dom.imdbDropdown.hidden = true;
  }

  function renderImdbStatusBar(mode, meta = null) {
    if (!dom.imdbBar) return;
    if (mode === 'idle') {
      dom.imdbBar.hidden = true;
      dom.imdbBar.innerHTML = '';
      return;
    }
    dom.imdbBar.hidden = false;
    if (mode === 'loading') {
      dom.imdbBar.innerHTML = `<span class="imdb-status-loading">🔍 Buscando nota do IMDb e sinopse em português...</span>`;
      return;
    }
    if (mode === 'not-found') {
      dom.imdbBar.innerHTML = `<span class="imdb-status-muted">Nenhum resultado exato no IMDb — você pode preencher manualmente.</span>`;
      return;
    }
    if (mode === 'matched' && meta) {
      const ratingText = meta.imdbRating ? Number(meta.imdbRating).toFixed(1) : 'N/A';
      const typedNow = (dom.title.value || '').trim().toLowerCase();
      const origDiff = meta.title && meta.title.toLowerCase() !== typedNow;
      dom.imdbBar.innerHTML = `
        <span class="imdb-badge-gold">IMDb ★ ${ratingText}</span>
        <span class="imdb-matched-meta">${escapeHtml(meta.title || '')}${meta.year ? ` (${meta.year})` : ''} · Sinopse e dados preenchidos</span>
        ${origDiff ? `<button type="button" class="text-btn imdb-use-orig-btn" data-use-imdb-title="${escapeHtml(meta.title)}">Usar "${escapeHtml(meta.title)}"</button>` : ''}
        ${meta.imdbId ? `<a class="imdb-ext-link" href="https://www.imdb.com/title/${encodeURIComponent(meta.imdbId)}/" target="_blank" rel="noopener">IMDb ↗</a>` : ''}
      `;
    }
  }

  function renderImdbDropdown(results) {
    if (!dom.imdbDropdown) return;
    state.imdbResults = results || [];
    if (!state.imdbResults.length) {
      dom.imdbDropdown.hidden = true;
      dom.imdbDropdown.innerHTML = '';
      return;
    }
    dom.imdbDropdown.innerHTML = `
      <div class="imdb-drop-head">
        <span>Resultados reais do IMDb (clique para trocar)</span>
        <button type="button" class="imdb-drop-close" data-close-imdb-drop="1" aria-label="Fechar sugestões">✕</button>
      </div>
      ${state.imdbResults.map((r) => {
        const tLabel = r.type === 'anime' ? 'Anime' : r.type === 'series' ? 'Série' : 'Filme';
        const active = r.imdbId === state.imdbId ? 'is-selected' : '';
        return `
          <button type="button" class="imdb-sug-item ${active}" data-pick-imdb-id="${escapeHtml(r.imdbId)}" data-pick-imdb-type="${escapeHtml(r.type)}">
            <img class="imdb-sug-thumb" src="${escapeHtml(r.poster || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
            <div class="imdb-sug-info">
              <strong>${escapeHtml(r.title)}</strong>
              <span>${r.year || ''} · ${tLabel}${r.stars ? ` · ${escapeHtml(r.stars)}` : ''}</span>
            </div>
            ${r.imdbRating ? `<span class="imdb-badge-gold">IMDb ★ ${Number(r.imdbRating).toFixed(1)}</span>` : '<span class="tech-badge">IMDb</span>'}
          </button>
        `;
      }).join('')}
    `;
    dom.imdbDropdown.hidden = false;
  }

  async function fetchImdbSearchResults(query) {
    const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const isOfflineVirtual = window.location.hostname === 'cineflux.local';
    if (isHttp && !isOfflineVirtual) {
      try {
        const r = await fetch(`/api/imdb/search?q=${encodeURIComponent(query)}`, { cache: 'no-store' });
        if (r.ok) {
          const json = await r.json();
          if (json && Array.isArray(json.results)) return json.results;
        }
      } catch {}
    }
    // Direct browser CORS fallback via Cinemeta CDN
    try {
      const [mRes, sRes] = await Promise.all([
        fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(query)}.json`).then((r) => r.ok ? r.json() : null).catch(() => null),
        fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(query)}.json`).then((r) => r.ok ? r.json() : null).catch(() => null)
      ]);
      const raw = [...((mRes && mRes.metas) || []), ...((sRes && sRes.metas) || [])].slice(0, 5);
      return raw.map((m) => ({
        imdbId: m.imdb_id || m.id,
        title: m.name,
        year: parseInt(String(m.releaseInfo || '').slice(0, 4), 10) || 2026,
        type: m.type === 'series' ? 'series' : 'movie',
        imdbRating: m.imdbRating ? parseFloat(m.imdbRating) : null,
        poster: m.poster || '',
        backdrop: m.background || '',
        stars: ''
      }));
    } catch {
      return [];
    }
  }

  async function fetchImdbMeta(imdbId, type) {
    const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const isOfflineVirtual = window.location.hostname === 'cineflux.local';
    if (isHttp && !isOfflineVirtual) {
      try {
        const r = await fetch(`/api/imdb/meta?id=${encodeURIComponent(imdbId)}&type=${encodeURIComponent(type === 'movie' ? 'movie' : 'series')}`, { cache: 'no-store' });
        if (r.ok) {
          const json = await r.json();
          if (json && json.meta) return json.meta;
        }
      } catch {}
    }
    // Direct Cinemeta browser fallback
    try {
      const t = type === 'movie' ? 'movie' : 'series';
      const res = await fetch(`https://v3-cinemeta.strem.io/meta/${t}/${encodeURIComponent(imdbId)}.json`).then((r) => r.ok ? r.json() : null);
      const m = res && res.meta;
      if (!m) return null;
      return {
        imdbId,
        imdbRating: m.imdbRating ? parseFloat(m.imdbRating) : null,
        title: m.name || '',
        year: parseInt(String(m.year || m.releaseInfo || '').slice(0, 4), 10) || 2026,
        type: m.type === 'series' ? 'series' : 'movie',
        durationLabel: m.runtime || (m.type === 'series' ? '1 Temporada' : '2h 00min'),
        genres: ['Ação'],
        country: 'Internacional',
        director: Array.isArray(m.director) ? m.director.join(', ') : (m.director || ''),
        cast: Array.isArray(m.cast) ? m.cast.slice(0, 6) : [],
        synopsis: m.description || '',
        poster: m.poster || '',
        backdrop: m.background || ''
      };
    } catch {
      return null;
    }
  }

  function applyImdbMetaToForm(meta, options = {}) {
    if (!meta) return;
    state.imdbId = meta.imdbId || '';
    state.imdbRating = meta.imdbRating || null;
    state.imdbOriginalTitle = meta.title || '';

    if (options.replaceTitle && meta.title) {
      dom.title.value = meta.title;
    }
    if (meta.imdbRating) {
      dom.score.value = Number(meta.imdbRating).toFixed(1);
    }
    if (meta.year) {
      dom.year.value = meta.year;
    }
    if (meta.synopsis && (options.forceOverwrite || !state.userEditedSynopsis || !dom.synopsis.value.trim())) {
      dom.synopsis.value = meta.synopsis;
      state.userEditedSynopsis = false;
    }
    if (meta.durationLabel) {
      dom.duration.value = meta.durationLabel;
    }
    if (meta.country && dom.country && [...dom.country.options].some((o) => o.value === meta.country)) {
      dom.country.value = meta.country;
    }
    if (meta.director) {
      dom.director.value = meta.director;
    }
    if (Array.isArray(meta.cast) && meta.cast.length) {
      dom.cast.value = meta.cast.join(', ');
    }
    if (Array.isArray(meta.genres) && meta.genres.length) {
      const validGenres = meta.genres.filter((g) => GENRE_OPTIONS.includes(g));
      if (validGenres.length) state.selectedGenres = validGenres.slice(0, 4);
    }
    if (meta.type && ['movie', 'series', 'anime'].includes(meta.type)) {
      state.selectedType = meta.type;
      dom.typeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mediaType === meta.type));
      if (meta.type === 'anime' && !state.selectedHubs.includes('animes')) {
        state.selectedHubs.push('animes');
      }
      renderEpisodesBuilder();
    }
    // Auto-fill official poster & backdrop if user has not uploaded custom local images
    if (!state.posterData && meta.poster) {
      dom.posterUrl.value = meta.poster;
    }
    if (!state.backdropData && meta.backdrop) {
      dom.backdropUrl.value = meta.backdrop;
    }

    renderChips();
    updateLivePreview();
    renderImdbStatusBar('matched', meta);
  }

  async function triggerImdbLookup(query, options = {}) {
    const q = String(query || '').trim();
    if (q.length < 2) {
      renderImdbStatusBar('idle');
      hideImdbDropdown();
      return;
    }
    const seq = ++state.imdbSearchSeq;
    renderImdbStatusBar('loading');
    const results = await fetchImdbSearchResults(q);
    if (seq !== state.imdbSearchSeq) return; // stale request

    if (!results.length) {
      renderImdbStatusBar('not-found');
      hideImdbDropdown();
      return;
    }

    renderImdbDropdown(results);

    // Automatically pull IMDb rating + PT-BR synopsis for the #1 best match!
    const top = results[0];
    if (options.autoFillTop !== false && top && top.imdbId) {
      const meta = await fetchImdbMeta(top.imdbId, top.type);
      if (seq !== state.imdbSearchSeq) return;
      if (meta) {
        applyImdbMetaToForm(meta, { forceOverwrite: Boolean(options.forceOverwrite), replaceTitle: false });
        // Re-highlight selected item in dropdown
        dom.imdbDropdown?.querySelectorAll('[data-pick-imdb-id]').forEach((el) => {
          el.classList.toggle('is-selected', el.dataset.pickImdbId === meta.imdbId);
        });
      }
    }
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
        <div class="ep-url-row">
          <input type="text" class="text-input" data-ep-field="videoUrl" value="${(ep.videoUrl || '').replace(/"/g, '&quot;')}" placeholder="Link da Nuvem Backblaze B2, b2://arquivo.mp4 ou MP4 direto">
          <button type="button" class="btn btn-glass btn-sm ep-cloud-pick-btn" data-pick-ep-cloud="${idx}" title="Escolher vídeo já enviado na Backblaze B2">☁️ Nuvem</button>
        </div>
        <div class="ep-url-row">
          <input type="text" class="text-input" data-ep-field="subtitlePt" value="${((ep.subtitleUrls && ep.subtitleUrls['pt-BR']) || ep.subtitlePt || '').replace(/"/g, '&quot;')}" placeholder="💬 Legenda PT-BR do episódio (.SRT / .VTT — opcional)">
          <label class="btn btn-glass btn-sm ep-cloud-pick-btn" style="cursor:pointer;" title="Enviar arquivo .SRT ou .VTT deste episódio">
            💬 .SRT
            <input type="file" accept=".srt,.vtt,text/vtt,text/plain" data-ep-sub-file="${idx}" hidden>
          </label>
        </div>
        <input type="text" class="text-input" data-ep-field="synopsis" value="${(ep.synopsis || '').replace(/"/g, '&quot;')}" placeholder="Sinopse curta do episódio">
      </div>
    `).join('');
  }

  function syncEpisodesFromInputs() {
    const rows = dom.episodesBuilderList.querySelectorAll('.ep-builder-row');
    state.episodes = [...rows].map((row, idx) => {
      const subPt = (row.querySelector('[data-ep-field="subtitlePt"]')?.value || '').trim();
      return {
        number: idx + 1,
        title: row.querySelector('[data-ep-field="title"]').value.trim() || `Episódio ${idx + 1}`,
        duration: row.querySelector('[data-ep-field="duration"]').value.trim() || '45 min',
        videoUrl: row.querySelector('[data-ep-field="videoUrl"]').value.trim(),
        subtitlePt: subPt,
        subtitleUrls: subPt ? { 'pt-BR': subPt } : {},
        synopsis: row.querySelector('[data-ep-field="synopsis"]').value.trim() || `Episódio ${idx + 1}.`
      };
    });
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
    state.imdbId = '';
    state.imdbRating = null;
    state.imdbOriginalTitle = '';
    state.imdbResults = [];
    state.userEditedSynopsis = false;
    clearTimeout(state.imdbSearchTimer);
    renderImdbStatusBar('idle');
    hideImdbDropdown();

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
    if (dom.legalTerms) dom.legalTerms.checked = false;
    if (dom.legalBox) dom.legalBox.classList.remove('is-error');
    dom.videoFileHint.textContent = '';
    if (dom.subPt) dom.subPt.value = '';
    if (dom.subEn) dom.subEn.value = '';
    if (dom.subHint) dom.subHint.textContent = '';
    if (dom.cloudPicker) dom.cloudPicker.hidden = true;
    if (dom.transcodeBox) dom.transcodeBox.hidden = true;
    if (dom.transcodeFill) dom.transcodeFill.style.width = '0%';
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
      window.CineFluxToast?.('Ação bloqueada: publicação protegida por anonimato.');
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
    state.imdbId = item.imdbId || '';
    state.imdbRating = item.imdbRating || null;
    state.imdbOriginalTitle = item.title || '';
    state.userEditedSynopsis = Boolean(item.synopsis);
    hideImdbDropdown();
    if (state.imdbId || state.imdbRating) {
      renderImdbStatusBar('matched', { imdbId: state.imdbId, imdbRating: state.imdbRating || item.score, title: item.title, year: item.year });
    } else {
      renderImdbStatusBar('idle');
    }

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
    if (dom.subPt) dom.subPt.value = (item.subtitleUrls && item.subtitleUrls['pt-BR']) || '';
    if (dom.subEn) dom.subEn.value = (item.subtitleUrls && item.subtitleUrls['en-US']) || '';
    if (dom.subHint) dom.subHint.textContent = '';
    dom.audioDub.checked = (item.audio || []).includes('Dublado');
    dom.audioLeg.checked = (item.audio || []).includes('Legendado');
    dom.flagHero.checked = !!item.featured;
    dom.flagNew.checked = !!item.isNew;
    if (dom.legalTerms) dom.legalTerms.checked = false;
    if (dom.legalBox) dom.legalBox.classList.remove('is-error');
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

    if (dom.legalTerms && !dom.legalTerms.checked) {
      dom.formError.textContent = 'Obrigatório: marque a caixa do Termo de Responsabilidade e Direitos Autorais para publicar este conteúdo.';
      dom.formError.hidden = false;
      if (dom.legalBox) {
        dom.legalBox.classList.add('is-error');
        dom.legalBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      dom.legalTerms.focus();
      return;
    }
    if (dom.legalBox) dom.legalBox.classList.remove('is-error');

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
      window.CineFluxToast?.('Ação bloqueada: publicação protegida por anonimato.');
      return;
    }

    const editingBase = state.editingBaseItem;
    const id = state.editingId || `anon-${generateRandomSecret().slice(0, 14)}`;
    if (state.localVideoBlobUrl) {
      sessionBlobUrls[id] = state.localVideoBlobUrl;
    }

    // Preserve existing anonymous hash when editing, or generate a brand-new independent 256-bit local token for new uploads
    const anonKeyHash = (existingItem && existingItem.anonKeyHash)
      ? existingItem.anonKeyHash
      : registerLocalSecretFor(id);

    const badges = [quality === '4K' ? '4K UHD' : 'FULL HD'];
    if (audio.includes('Dublado') && audio.includes('Legendado')) badges.push('DUB / LEG');
    else if (audio.includes('Dublado')) badges.push('DUBLADO PT-BR');
    else badges.push('LEGENDADO');
    badges.push(editingBase ? 'CATÁLOGO ATUALIZADO' : 'ANÔNIMO');

    // ZERO identity fields saved (no name, no profileId, no accountId, no email, no phone, no IP, no exact timestamp)
    const item = {
      id,
      isCustom: true,
      isAnonymous: true,
      termsAccepted: true,
      anonKeyHash,
      imdbId: state.imdbId || (existingItem ? existingItem.imdbId : '') || '',
      imdbRating: state.imdbRating || (existingItem ? existingItem.imdbRating : null) || null,
      replacesBaseId: editingBase ? editingBase.id : (existingItem ? existingItem.replacesBaseId : null),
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
      tagline: 'Disponível no catálogo CINEFLUX',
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
      subtitleUrls: {
        'pt-BR': (dom.subPt ? dom.subPt.value.trim() : ''),
        'en-US': (dom.subEn ? dom.subEn.value.trim() : '')
      },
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
            videoUrl: ep.videoUrl || (state.localVideoBlobUrl ? defaultDemo : effectiveVideo),
            subtitleUrls: ep.subtitlePt ? { 'pt-BR': ep.subtitlePt } : {}
          }))
        }
      ];
    }

    if (state.editingId) {
      const idx = state.customTitles.findIndex((t) => t.id === state.editingId);
      if (idx >= 0) state.customTitles[idx] = item;
      else state.customTitles.unshift(item);
      window.CineFluxToast?.(`"${title}" atualizado (privacidade anônima mantida)!`);
    } else {
      state.customTitles.unshift(item);
      window.CineFluxToast?.(`🕶️ "${title}" publicado de forma 100% anônima!`);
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
      const hasDrive = /drive\.google\.com|docs\.google\.com/i.test(item.videoUrl || '');
      const hasHls = /\.m3u8(\?|$)/i.test(item.videoUrl || '');
      const hasBlob = !!sessionBlobUrls[item.id];
      const srcBadge = hasHls ? '📡 HLS Stream' : hasDrive ? '☁ Google Drive' : hasBlob ? 'Arquivo Local' : hasYt ? 'YouTube' : 'Stream MP4';
      const isOwner = canManage(item);
      const isLocalKeyHolder = hasLocalOwnership(item);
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
              <span class="owner-tag ${isLocalKeyHolder ? 'is-me' : ''}">🕶️ Publicação Anônima${isLocalKeyHolder ? ' · Chave local ativa' : ''}</span>
            </p>
          </div>
          <div class="manage-actions">
            <button class="btn btn-white btn-sm" data-studio-play="${item.id}" type="button">▶ Assistir</button>
            ${isOwner
              ? `<button class="btn btn-glass btn-sm" data-studio-edit="${item.id}" type="button">✏ Editar</button>
                 <button class="btn btn-ghost-sm manage-del-btn" data-studio-delete="${item.id}" type="button">🗑 Apagar</button>`
              : `<span class="owner-lock-pill" title="Identidade oculta por privacidade. Somente o aparelho que publicou ou o Admin pode alterar.">🔒 Identidade Oculta</span>`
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
      window.CineFluxToast?.('Ação bloqueada: somente o aparelho que publicou ou o Admin pode apagar este título.');
      return;
    }

    state.pendingDeleteId = id;
    dom.confirmThumb.src = target.poster;
    dom.confirmThumb.alt = target.title;
    dom.confirmTitle.textContent = target.title;
    dom.confirmMeta.textContent = `🕶️ Publicação 100% Anônima · ${target.year} · ${target.durationLabel}`;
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
      window.CineFluxToast?.('Ação bloqueada: publicação protegida por anonimato.');
      return;
    }

    state.customTitles = state.customTitles.filter((t) => t.id !== id);
    removeLocalSecretFor(id);
    delete sessionBlobUrls[id];
    const deleteMediaUrls = new Set();
    if (target.videoUrl && (String(target.videoUrl).startsWith('/media/vid-') || String(target.videoUrl).startsWith('/api/cloud-video?key='))) {
      deleteMediaUrls.add(target.videoUrl);
    }
    if (target.subtitleUrls) {
      Object.values(target.subtitleUrls).forEach((su) => {
        if (su && String(su).startsWith('/api/cloud-subtitle?key=')) deleteMediaUrls.add(su);
      });
    }
    if (Array.isArray(target.seasons)) {
      target.seasons.forEach((s) => {
        (s.episodes || []).forEach((ep) => {
          if (ep && ep.videoUrl && (String(ep.videoUrl).startsWith('/media/vid-') || String(ep.videoUrl).startsWith('/api/cloud-video?key='))) {
            deleteMediaUrls.add(ep.videoUrl);
          }
          if (ep && ep.subtitleUrls) {
            Object.values(ep.subtitleUrls).forEach((su) => {
              if (su && String(su).startsWith('/api/cloud-subtitle?key=')) deleteMediaUrls.add(su);
            });
          }
        });
      });
    }
    deleteMediaUrls.forEach((mUrl) => {
      fetch('/api/delete-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mediaUrl: mUrl })
      }).catch(() => {});
    });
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

  async function refreshVideoServerInfo() {
    if (!dom.videoServerInfo) return;
    const isHttp = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
    if (!isHttp) {
      dom.videoServerInfo.innerHTML = '📡 <strong>Modo Offline:</strong> abra pelo servidor ou link online para converter vídeos em MP4 leve automaticamente.';
      return;
    }
    try {
      const r = await fetch('/api/network', { cache: 'no-store' });
      if (!r.ok) return;
      const net = await r.json();
      const vs = net.videoServer || {};
      const ffBadge = vs.ffmpegAvailable ? '🟢 Conversor MP4 H.264 Ativo' : '🟡 Upload Direto';
      const where = vs.storageMode === 'cloud-r2-permanent'
        ? `${vs.mediaFolder} · até 5 GB por vídeo · 100% Apenas Play · sem cota!`
        : vs.storageMode === 'render-cloud-temp'
          ? 'Nuvem Render (/media · temporário) · 💡 Para Play imediato sem botão Download: Cloudflare R2 / Backblaze B2 / Bunny (.mp4 ou .m3u8)'
          : `Servidor Local no PC (${vs.storedVideosCount || 0} vídeos · ${vs.storedVideosMB || 0} MB) · 100% Apenas Play!`;
      dom.videoServerInfo.innerHTML = `📡 <strong>${ffBadge}</strong> · <span>${where}</span>`;
    } catch {}
  }

  function ensureFloatingUploadDock() {
    let dock = document.getElementById('studio-floating-upload');
    if (dock) return dock;
    dock = document.createElement('div');
    dock.id = 'studio-floating-upload';
    dock.className = 'studio-floating-upload';
    dock.hidden = true;
    dock.innerHTML = `
      <div class="sfu-top">
        <span id="sfu-label" class="sfu-label">☁️ Enviando vídeo...</span>
        <strong id="sfu-pct" class="sfu-pct">0%</strong>
      </div>
      <div class="sfu-track"><div id="sfu-fill" class="sfu-fill"></div></div>
      <div class="sfu-actions">
        <button id="sfu-open-btn" type="button" class="btn btn-primary btn-sm">🎬 Abrir Estúdio</button>
      </div>
    `;
    document.body.appendChild(dock);
    dock.querySelector('#sfu-open-btn')?.addEventListener('click', () => {
      dock.hidden = true;
      state.uploadDoneWhileHidden = false;
      openModal('create');
    });
    return dock;
  }

  function updateFloatingUploadDock() {
    const dock = ensureFloatingUploadDock();
    const isModalClosed = !dom.modal || dom.modal.hidden;
    const shouldShow = isModalClosed && (state.isUploading || state.uploadDoneWhileHidden);
    dock.hidden = !shouldShow;
    if (!shouldShow) return;
    dock.classList.toggle('is-done', !state.isUploading && state.uploadDoneWhileHidden);
    const lbl = dock.querySelector('#sfu-label');
    const pct = dock.querySelector('#sfu-pct');
    const fill = dock.querySelector('#sfu-fill');
    const btn = dock.querySelector('#sfu-open-btn');
    if (lbl) lbl.textContent = state.uploadStatusLabel || `☁️ Enviando ${state.uploadFileName}...`;
    if (pct) pct.textContent = `${state.uploadPct}%`;
    if (fill) fill.style.width = `${state.uploadPct}%`;
    if (btn) btn.textContent = state.isUploading ? '🎬 Voltar ao Estúdio' : '✅ Finalizar e Publicar';
  }

  function setUploadState(active, { pct, label, fileName, done } = {}) {
    state.isUploading = Boolean(active);
    if (typeof fileName === 'string') state.uploadFileName = fileName;
    if (typeof pct === 'number') state.uploadPct = Math.max(0, Math.min(100, Math.round(pct)));
    if (typeof label === 'string') state.uploadStatusLabel = label;

    if (dom.btnSubmit) dom.btnSubmit.disabled = state.isUploading;

    if (done) {
      state.isUploading = false;
      state.activeUploadXhr = null;
      if (state.activePollTimer) { clearInterval(state.activePollTimer); state.activePollTimer = null; }
      state.uploadPct = 100;
      const isModalClosed = !dom.modal || dom.modal.hidden;
      state.uploadDoneWhileHidden = isModalClosed;
    } else if (!active) {
      state.activeUploadXhr = null;
      if (state.activePollTimer) { clearInterval(state.activePollTimer); state.activePollTimer = null; }
      state.uploadDoneWhileHidden = false;
    }

    updateFloatingUploadDock();
  }

  function cancelActiveUpload() {
    if (state.activeMultipart) {
      const mp = state.activeMultipart;
      mp.cancelled = true;
      state.activeMultipart = null;
      if (mp.key && mp.uploadId) {
        fetch('/api/cloud-multipart/abort', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: mp.key, uploadId: mp.uploadId })
        }).catch(() => {});
      }
    }
    if (state.activeUploadXhr) {
      try { state.activeUploadXhr.abort(); } catch {}
    }
    if (state.activePollTimer) {
      clearInterval(state.activePollTimer);
      state.activePollTimer = null;
    }
    setUploadState(false, { pct: 0, label: '' });
    if (dom.transcodeBox) dom.transcodeBox.hidden = true;
    if (dom.videoFile) dom.videoFile.value = '';
    if (dom.videoFileHint) dom.videoFileHint.textContent = 'Envio cancelado. Você pode escolher outro vídeo quando quiser.';
    window.CineFluxToast?.('Envio de vídeo cancelado.');
  }

  function openModal(tab = 'create') {
    if (!dom.modal) cacheDom();
    renderChips();
    updateLivePreview();
    updateCountBadge();
    refreshVideoServerInfo();
    setTab(tab);
    dom.modal.hidden = false;
    state.uploadDoneWhileHidden = false;
    updateFloatingUploadDock();
    document.body.classList.add('no-scroll');
  }

  function closeModal(force = false) {
    if (!dom.modal) return;
    if (state.isUploading && !force) {
      // Minimize Studio WITHOUT stopping the active video upload!
      dom.modal.hidden = true;
      updateFloatingUploadDock();
      window.CineFluxToast?.(`☁️ Envio continua em segundo plano (${state.uploadPct}%)! Clique na barra no canto inferior direito para voltar.`);
    } else {
      dom.modal.hidden = true;
      updateFloatingUploadDock();
    }
    const goBackAdmin = state.returnToAdminAfterClose;
    state.returnToAdminAfterClose = false;
    if (goBackAdmin && !state.isUploading && window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) {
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
    dom.btnClose.addEventListener('click', () => closeModal(false));
    // NEVER close Studio when clicking outside on the dark backdrop (prevents accidental upload/form loss!)
    dom.modal.addEventListener('click', (e) => {
      if (e.target === dom.modal) {
        if (state.isUploading) {
          window.CineFluxToast?.(`⏳ Envio em andamento (${state.uploadPct}%) — use o "✕" para minimizar em segundo plano sem perder o upload.`);
        } else {
          window.CineFluxToast?.('💡 Use o botão "✕" no topo para fechar o Estúdio (proteção contra clique acidental).');
        }
      }
    });

    // Warn before closing/reloading browser tab while a video is actively uploading!
    window.addEventListener('beforeunload', (e) => {
      if (state.isUploading) {
        e.preventDefault();
        e.returnValue = 'Há um filme sendo enviado para a nuvem. Sair agora vai cancelar o envio.';
        return e.returnValue;
      }
    });

    dom.tabs.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.studioTab)));
    dom.typeBtns.forEach((b) => b.addEventListener('click', () => setMediaType(b.dataset.mediaType)));

    // Live preview updates
    [dom.title, dom.year, dom.score, dom.rating, dom.quality, dom.posterUrl, dom.flagNew, dom.audioDub, dom.audioLeg].forEach((el) => {
      el.addEventListener('input', updateLivePreview);
      el.addEventListener('change', updateLivePreview);
    });

    // Track if user manually edits synopsis so auto-fill never clobbers custom text
    dom.synopsis.addEventListener('input', () => {
      state.userEditedSynopsis = dom.synopsis.value.trim().length > 0;
    });

    // Automatic IMDb Rating + PT-BR Synopsis Lookup while typing title!
    dom.title.addEventListener('input', () => {
      clearTimeout(state.imdbSearchTimer);
      const q = dom.title.value.trim();
      if (q.length < 3) {
        renderImdbStatusBar('idle');
        hideImdbDropdown();
        return;
      }
      // Don't auto-overwrite while editing an existing title unless user clicks "🔍 IMDb"
      if (state.editingId) return;
      state.imdbSearchTimer = setTimeout(() => {
        triggerImdbLookup(q, { autoFillTop: true, forceOverwrite: false });
      }, 550);
    });

    dom.btnImdbLookup?.addEventListener('click', () => {
      const q = dom.title.value.trim();
      if (q.length < 2) {
        window.CineFluxToast?.('Digite o nome do filme ou série primeiro.');
        dom.title.focus();
        return;
      }
      clearTimeout(state.imdbSearchTimer);
      triggerImdbLookup(q, { autoFillTop: true, forceOverwrite: true });
    });

    dom.imdbBar?.addEventListener('click', (e) => {
      const useBtn = e.target.closest('[data-use-imdb-title]');
      if (useBtn) {
        dom.title.value = useBtn.dataset.useImdbTitle;
        updateLivePreview();
        useBtn.remove();
      }
    });

    dom.imdbDropdown?.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close-imdb-drop]')) {
        hideImdbDropdown();
        return;
      }
      const btn = e.target.closest('[data-pick-imdb-id]');
      if (!btn) return;
      const imdbId = btn.dataset.pickImdbId;
      const type = btn.dataset.pickImdbType || 'movie';
      hideImdbDropdown();
      renderImdbStatusBar('loading');
      const meta = await fetchImdbMeta(imdbId, type);
      if (meta) {
        // Keep Portuguese title if user typed something longer/different, else update if partial
        const typed = dom.title.value.trim();
        const isPartial = typed.length < 4 || meta.title.toLowerCase().startsWith(typed.toLowerCase());
        applyImdbMetaToForm(meta, { forceOverwrite: true, replaceTitle: isPartial });
        window.CineFluxToast?.(`⭐ IMDb ${meta.imdbRating || ''} + sinopse carregados!`);
      } else {
        renderImdbStatusBar('not-found');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.studio-title-field-wrap')) {
        hideImdbDropdown();
      }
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

    // Live Google Drive link detector on Video URL input
    dom.videoUrl?.addEventListener('input', () => {
      const val = dom.videoUrl.value.trim();
      if (/drive\.google\.com|docs\.google\.com/i.test(val)) {
        const m = val.match(/\/file\/d\/([A-Za-z0-9_-]{15,})|[?&]id=([A-Za-z0-9_-]{15,})|\/d\/([A-Za-z0-9_-]{15,})/);
        if (m) {
          dom.videoFileHint.textContent = '⚠ Google Drive detectado: vídeos recém-enviados no Drive levam ~10–15 min para liberar o Play (antes disso o próprio Google mostra "processando/download"). Para APENAS PLAY imediato, prefira Cloudflare R2 / Backblaze B2 / Bunny Stream (.mp4 ou .m3u8).';
        } else {
          dom.videoFileHint.textContent = '⚠ Link do Google Drive incompleto — clique em Compartilhar → Copiar link do arquivo de vídeo.';
        }
      } else if (dom.videoFileHint.textContent.includes('Google Drive')) {
        dom.videoFileHint.textContent = '';
      }
    });

    // One-Click Private Cloud Video Picker (Backblaze B2 Bucket) — works for Movies AND Series Episodes!
    let cloudPickerTargetEpIdx = null;
    async function openCloudVideoPicker(epIdx = null) {
      if (!dom.cloudPicker) return;
      cloudPickerTargetEpIdx = epIdx;
      dom.cloudPicker.hidden = false;
      dom.cloudPicker.innerHTML = '<div class="cloud-picker-loading">☁️ Carregando vídeos do seu servidor privado Backblaze B2...</div>';
      try {
        const r = await fetch('/api/cloud-files', { cache: 'no-store' });
        const data = await r.json();
        if (!data || !data.ok) {
          dom.cloudPicker.innerHTML = '<div class="cloud-picker-empty">⚠ Servidor de nuvem Backblaze B2 não encontrado.</div>';
          return;
        }
        const usedGB = (data.totalBytes / 1e9).toFixed(2);
        const capGB = 140;
        const usedPct = Math.min(100, Math.round(((data.totalBytes / 1e9) / capGB) * 100));
        const targetLabel = epIdx === null ? 'Filme / Principal' : `Episódio ${epIdx + 1}`;
        const listHtml = data.files.length
          ? data.files.map((f) => `
              <button type="button" class="cloud-file-row" data-pick-cloud-url="${f.playUrl.replace(/"/g, '&quot;')}" data-pick-cloud-name="${f.key.replace(/"/g, '&quot;')}">
                <span class="cloud-file-name">🎬 ${f.key}</span>
                <span class="cloud-file-meta">${f.sizeMB} MB · ▶ Selecionar</span>
              </button>
            `).join('')
          : `<div class="cloud-picker-empty">Nenhum vídeo MP4 ainda na pasta <strong>${data.bucket}</strong>.<br>Suba um MP4 pelo botão <strong>🎥 Enviar vídeo</strong> acima ou arraste direto na sua conta Backblaze B2 e clique em <strong>🔄 Atualizar</strong>.</div>`;

        dom.cloudPicker.innerHTML = `
          <div class="cloud-picker-head">
            <div>
              <strong>☁️ Nuvem Privada: ${data.bucket}</strong>
              <span>Selecionando para: <b>${targetLabel}</b> · ${usedGB} GB / ${capGB} GB (${usedPct}%)</span>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-glass btn-sm" data-refresh-cloud-picker="1">🔄 Atualizar</button>
              <button type="button" class="btn btn-ghost-sm" data-close-cloud-picker="1">✕</button>
            </div>
          </div>
          <div class="cloud-picker-list">${listHtml}</div>
        `;
        if (epIdx !== null) {
          dom.cloudPicker.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch {
        dom.cloudPicker.innerHTML = '<div class="cloud-picker-empty">⚠ Não foi possível listar os vídeos da nuvem agora.</div>';
      }
    }

    dom.btnPickCloudVideo?.addEventListener('click', () => {
      if (dom.cloudPicker && !dom.cloudPicker.hidden && cloudPickerTargetEpIdx === null) {
        dom.cloudPicker.hidden = true;
      } else {
        openCloudVideoPicker(null);
      }
    });

    dom.cloudPicker?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-cloud-picker]')) {
        dom.cloudPicker.hidden = true;
        return;
      }
      if (e.target.closest('[data-refresh-cloud-picker]')) {
        openCloudVideoPicker(cloudPickerTargetEpIdx);
        return;
      }
      const pick = e.target.closest('[data-pick-cloud-url]');
      if (!pick) return;
      const playUrl = pick.dataset.pickCloudUrl;
      const fname = pick.dataset.pickCloudName;
      if (cloudPickerTargetEpIdx !== null) {
        const row = dom.episodesBuilderList.querySelector(`.ep-builder-row[data-ep-idx="${cloudPickerTargetEpIdx}"]`);
        const input = row && row.querySelector('[data-ep-field="videoUrl"]');
        if (input) {
          input.value = playUrl;
          syncEpisodesFromInputs();
          window.CineFluxToast?.(`☁️ Episódio ${cloudPickerTargetEpIdx + 1} conectado a "${fname}" (100% Apenas Play)!`);
        }
      } else {
        dom.videoUrl.value = playUrl;
        dom.videoFileHint.innerHTML = `✅ Conectado à Nuvem Privada Backblaze B2: <strong>${fname}</strong> · 100% Apenas Play (Download bloqueado)!`;
        window.CineFluxToast?.(`☁️ Vídeo "${fname}" selecionado (100% Apenas Play)!`);
      }
      dom.cloudPicker.hidden = true;
    });

    // Video File Upload: Direct Browser -> Backblaze B2 up to 5 GB (zero Render timeout!) OR Server MP4 Conversion
    const fmtMB = (bytes) => {
      const mb = bytes / (1024 * 1024);
      return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
    };
    const fmtEta = (sec) => {
      if (!Number.isFinite(sec) || sec <= 0) return '';
      const s = Math.round(sec);
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${m}m ${String(r).padStart(2, '0')}s`;
    };

    dom.videoFile.addEventListener('change', async () => {
      const file = dom.videoFile.files && dom.videoFile.files[0];
      if (!file) return;

      const isHttp = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
      if (!isHttp) {
        state.localVideoBlobUrl = URL.createObjectURL(file);
        state.localVideoFileName = file.name;
        dom.videoFileHint.textContent = `✓ Prévia local: ${file.name} (abra pelo servidor para hospedar!)`;
        return;
      }

      const preset = (dom.mp4Preset && dom.mp4Preset.value) || 'direct';
      const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
      const maxDirectBytes = 10000 * 1024 * 1024; // 10 GB via Multipart!

      if (file.size > maxDirectBytes) {
        dom.videoFileHint.innerHTML = `⚠ Arquivo muito grande (${fmtMB(file.size)} — limite 10 GB por vídeo). Passe antes no <strong>CONVERTER-PARA-MP4-LEVE.bat</strong> no PC para ficar em ~1 a 2 GB Full HD 1080p!`;
        dom.videoFile.value = '';
        return;
      }

      if (preset === 'direct' && !['mp4', 'm4v', 'webm', 'mov'].includes(ext)) {
        dom.videoFileHint.innerHTML = `⚠ Arquivo <strong>.${ext.toUpperCase()}</strong> não toca direto no navegador! Converta antes no <strong>CONVERTER-PARA-MP4-LEVE.bat</strong> no PC (fica em MP4 Full HD rapidinho!) ou mude o seletor acima para <strong>Converter p/ MP4 Leve 720p</strong>.`;
        dom.videoFile.value = '';
        return;
      }

      state.localVideoBlobUrl = '';
      state.localVideoFileName = file.name;
      dom.videoFileHint.textContent = '';
      if (dom.transcodeBox) {
        dom.transcodeBox.hidden = false;
        if (!dom.transcodeBox.querySelector('#btn-cancel-active-upload')) {
          const cancelBtn = document.createElement('button');
          cancelBtn.id = 'btn-cancel-active-upload';
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn btn-ghost-sm studio-cancel-upload-btn';
          cancelBtn.textContent = '✕ Cancelar envio';
          cancelBtn.addEventListener('click', cancelActiveUpload);
          dom.transcodeBox.appendChild(cancelBtn);
        }
        const cb = dom.transcodeBox.querySelector('#btn-cancel-active-upload');
        if (cb) cb.hidden = false;
      }
      const initLabel = `☁️ Preparando envio de ${file.name} (${fmtMB(file.size)})...`;
      if (dom.transcodeLabel) dom.transcodeLabel.textContent = initLabel;
      if (dom.transcodePct) dom.transcodePct.textContent = '0%';
      if (dom.transcodeFill) dom.transcodeFill.style.width = '0%';
      setUploadState(true, { pct: 0, label: initLabel, fileName: file.name });

      const hideCancelBtn = () => {
        const cb = dom.transcodeBox?.querySelector('#btn-cancel-active-upload');
        if (cb) cb.hidden = true;
      };

      const uploadViaServerFallback = () => {
        const startedAt = Date.now();
        const startLbl = `⬆ Enviando ${file.name} (${fmtMB(file.size)}) para a Nuvem...`;
        if (dom.transcodeLabel) dom.transcodeLabel.textContent = startLbl;
        setUploadState(true, { pct: 0, label: startLbl, fileName: file.name });
        const xhr = new XMLHttpRequest();
        state.activeUploadXhr = xhr;
        xhr.open('POST', `/api/upload-video?preset=${encodeURIComponent(preset)}&ext=${encodeURIComponent(ext)}`);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.upload.onprogress = (ev) => {
          if (!ev.lengthComputable) return;
          const pct = Math.round((ev.loaded / ev.total) * 100);
          const elapsedSec = Math.max(0.5, (Date.now() - startedAt) / 1000);
          const bps = ev.loaded / elapsedSec;
          const eta = bps > 0 ? fmtEta((ev.total - ev.loaded) / bps) : '';
          const speedMBs = (bps / (1024 * 1024)).toFixed(1);
          const progressLbl = `⬆ Enviando ${fmtMB(ev.loaded)} / ${fmtMB(ev.total)} (${speedMBs} MB/s${eta ? ` · falta ${eta}` : ''})`;
          if (dom.transcodePct) dom.transcodePct.textContent = `${pct}%`;
          if (dom.transcodeFill) dom.transcodeFill.style.width = `${pct}%`;
          if (dom.transcodeLabel) dom.transcodeLabel.textContent = progressLbl;
          setUploadState(true, { pct, label: progressLbl });
        };

        xhr.onabort = () => {
          hideCancelBtn();
          setUploadState(false);
        };

        xhr.onerror = () => {
          hideCancelBtn();
          setUploadState(false);
          if (dom.videoFile) dom.videoFile.value = '';
          if (dom.transcodeBox) dom.transcodeBox.hidden = true;
          dom.videoFileHint.textContent = `⚠ Falha de conexão durante o envio (${file.name}). Tente novamente!`;
        };

        xhr.onload = () => {
          let res = null;
          try { res = JSON.parse(xhr.responseText); } catch {}
          if (xhr.status !== 200 || !res || !res.ok || !res.jobId) {
            hideCancelBtn();
            setUploadState(false);
            if (dom.videoFile) dom.videoFile.value = '';
            if (dom.transcodeBox) dom.transcodeBox.hidden = true;
            dom.videoFileHint.textContent = `⚠ ${(res && res.error) || `Erro ao enviar vídeo (HTTP ${xhr.status}).`}`;
            return;
          }

          if (res.directMediaUrl) {
            hideCancelBtn();
            if (dom.videoFile) dom.videoFile.value = '';
            dom.videoUrl.value = res.directMediaUrl;
            const doneLbl = '✅ Vídeo salvo na Nuvem Permanente (100% Apenas Play)!';
            if (dom.transcodePct) dom.transcodePct.textContent = '100%';
            if (dom.transcodeFill) dom.transcodeFill.style.width = '100%';
            if (dom.transcodeLabel) dom.transcodeLabel.textContent = doneLbl;
            dom.videoFileHint.innerHTML = `✅ Salvo na <strong>Nuvem Privada Backblaze B2</strong> (${fmtMB(file.size)}) · 100% Apenas Play (Download bloqueado)!`;
            setUploadState(false, { pct: 100, label: `✅ ${file.name} pronto para publicar!`, done: true });
            refreshVideoServerInfo();
            window.CineFluxToast?.('☁️ Vídeo salvo na sua Nuvem Backblaze B2 (100% Apenas Play)!');
            return;
          }

          const convLbl = preset === 'direct'
            ? '☁️ Salvando na Nuvem Privada Backblaze B2...'
            : res.ffmpegAvailable
              ? `⚙️ Convertendo para MP4 leve (${preset} H.264 · sem metadados) e salvando na Nuvem...`
              : '⏳ Salvando vídeo no servidor...';
          if (dom.transcodeLabel) dom.transcodeLabel.textContent = convLbl;
          if (dom.transcodePct) dom.transcodePct.textContent = '5%';
          if (dom.transcodeFill) dom.transcodeFill.style.width = '5%';
          setUploadState(true, { pct: 5, label: convLbl });

          const poll = setInterval(async () => {
            try {
              const sr = await fetch(`/api/upload-status?id=${encodeURIComponent(res.jobId)}`, { cache: 'no-store' });
              const sj = await sr.json();
              if (!sr.ok || !sj || !sj.job) throw new Error('Status perdido');
              const job = sj.job;
              if (dom.transcodePct) dom.transcodePct.textContent = `${job.progress}%`;
              if (dom.transcodeFill) dom.transcodeFill.style.width = `${job.progress}%`;
              setUploadState(true, { pct: job.progress, label: convLbl });

              if (job.status === 'done') {
                clearInterval(poll);
                state.activePollTimer = null;
                hideCancelBtn();
                dom.videoUrl.value = job.mediaUrl;
                const savedText = job.savedPercent > 0
                  ? ` (-${job.savedPercent}% mais leve!)`
                  : ' (otimizado p/ streaming)';
                const isCloudPrivate = String(job.mediaUrl || '').startsWith('/api/cloud-video');
                dom.videoFileHint.innerHTML = isCloudPrivate
                  ? `✅ Salvo na <strong>Nuvem Privada Backblaze B2</strong> (${fmtMB(job.finalSize)}) · 100% Apenas Play (Download bloqueado)!`
                  : job.converted
                    ? `✅ MP4 leve pronto: <strong>${fmtMB(job.originalSize)} → ${fmtMB(job.finalSize)}${savedText}</strong> · Link preenchido!`
                    : `✅ Vídeo salvo (${fmtMB(job.finalSize)}) · Link preenchido!`;
                if (dom.transcodeLabel) dom.transcodeLabel.textContent = isCloudPrivate ? '✅ Vídeo salvo na Nuvem Permanente (100% Apenas Play)!' : '✅ Conversão para MP4 concluída!';
                setUploadState(false, { pct: 100, label: `✅ ${file.name} pronto para publicar!`, done: true });
                refreshVideoServerInfo();
                window.CineFluxToast?.(isCloudPrivate ? '☁️ Vídeo salvo na sua Nuvem Backblaze B2 (100% Apenas Play)!' : '🎬 Vídeo convertido para MP4 leve e salvo no servidor!');
              } else if (job.status === 'error') {
                clearInterval(poll);
                state.activePollTimer = null;
                hideCancelBtn();
                setUploadState(false);
                if (dom.transcodeBox) dom.transcodeBox.hidden = true;
                dom.videoFileHint.textContent = `⚠ ${job.error || 'Falha na conversão para MP4.'}`;
              }
            } catch {
              clearInterval(poll);
              state.activePollTimer = null;
              hideCancelBtn();
              setUploadState(false);
              if (dom.transcodeBox) dom.transcodeBox.hidden = true;
              dom.videoFileHint.textContent = '⚠ Conexão perdida durante a conversão.';
            }
          }, 900);
          state.activePollTimer = poll;
        };

        xhr.send(file);
      };

      // ULTRA-RELIABLE PATH: 10 MB S3/Backblaze B2 Multipart Chunks with automatic 4x retry per chunk!
      // Eliminates ALL 5-minute timeouts, proxy drops, CORS 403s, and Wi-Fi blips for movies up to 10 GB!
      if (preset === 'direct' && file.size > 10 * 1024 * 1024) {
        const uploadSinglePart = (key, uploadId, partNumber, blob, onPartProgress) => new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          state.activeUploadXhr = xhr;
          xhr.open('POST', `/api/cloud-multipart/part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`);
          xhr.setRequestHeader('Content-Type', 'application/octet-stream');
          xhr.timeout = 180000; // 3 min per 10 MB part
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && typeof onPartProgress === 'function') onPartProgress(ev.loaded);
          };
          xhr.onabort = () => reject(new Error('ABORTED'));
          xhr.onerror = () => reject(new Error('Falha de rede ao enviar parte'));
          xhr.ontimeout = () => reject(new Error('Tempo esgotado na parte'));
          xhr.onload = () => {
            let j = null;
            try { j = JSON.parse(xhr.responseText); } catch {}
            if (xhr.status === 200 && j && j.ok && j.etag) resolve(j);
            else reject(new Error((j && j.error) || `HTTP ${xhr.status}`));
          };
          xhr.send(blob);
        });

        let mpCtx = null;
        try {
          const initRes = await fetch('/api/cloud-multipart/init', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ext })
          });
          const initData = await initRes.json().catch(() => null);
          if (!initRes.ok || !initData || !initData.ok || !initData.uploadId) {
            throw new Error((initData && initData.error) || `Falha ao iniciar upload na nuvem (HTTP ${initRes.status}).`);
          }

          const { key, uploadId } = initData;
          const chunkSize = initData.chunkSize || (10 * 1024 * 1024);
          const totalParts = Math.ceil(file.size / chunkSize);
          mpCtx = { key, uploadId, cancelled: false };
          state.activeMultipart = mpCtx;

          const parts = [];
          const startedAt = Date.now();
          let uploadedBaseBytes = 0;

          for (let partNum = 1; partNum <= totalParts; partNum++) {
            if (mpCtx.cancelled) return;
            const start = (partNum - 1) * chunkSize;
            const end = Math.min(file.size, start + chunkSize);
            const blob = file.slice(start, end);

            let partRes = null;
            let lastErr = null;
            for (let attempt = 1; attempt <= 4; attempt++) {
              if (mpCtx.cancelled) return;
              try {
                partRes = await uploadSinglePart(key, uploadId, partNum, blob, (loadedInPart) => {
                  const totalLoaded = Math.min(file.size, uploadedBaseBytes + loadedInPart);
                  const pct = Math.min(99, Math.round((totalLoaded / file.size) * 100));
                  const elapsedSec = Math.max(0.5, (Date.now() - startedAt) / 1000);
                  const bps = totalLoaded / elapsedSec;
                  const eta = bps > 0 ? fmtEta((file.size - totalLoaded) / bps) : '';
                  const speedMBs = (bps / (1024 * 1024)).toFixed(1);
                  const progressLbl = `☁️ Parte ${partNum}/${totalParts} · ${fmtMB(totalLoaded)} / ${fmtMB(file.size)} (${speedMBs} MB/s${eta ? ` · falta ${eta}` : ''})`;
                  if (dom.transcodePct) dom.transcodePct.textContent = `${pct}%`;
                  if (dom.transcodeFill) dom.transcodeFill.style.width = `${pct}%`;
                  if (dom.transcodeLabel) dom.transcodeLabel.textContent = progressLbl;
                  setUploadState(true, { pct, label: progressLbl });
                });
                break;
              } catch (err) {
                if (err.message === 'ABORTED' || mpCtx.cancelled) return;
                lastErr = err;
                if (attempt < 4) {
                  const retryLbl = `🔄 Reconectando parte ${partNum}/${totalParts} (tentativa ${attempt + 1}/4)...`;
                  if (dom.transcodeLabel) dom.transcodeLabel.textContent = retryLbl;
                  setUploadState(true, { label: retryLbl });
                  await new Promise((r) => setTimeout(r, attempt * 1800));
                }
              }
            }

            if (!partRes) {
              throw lastErr || new Error(`Falha na parte ${partNum}/${totalParts}.`);
            }
            parts.push({ partNumber: partNum, etag: partRes.etag });
            uploadedBaseBytes += blob.size;
          }

          if (mpCtx.cancelled) return;
          const finLbl = '☁️ Finalizando arquivo na Nuvem Permanente...';
          if (dom.transcodeLabel) dom.transcodeLabel.textContent = finLbl;
          if (dom.transcodePct) dom.transcodePct.textContent = '99%';
          if (dom.transcodeFill) dom.transcodeFill.style.width = '99%';
          setUploadState(true, { pct: 99, label: finLbl });

          const compRes = await fetch('/api/cloud-multipart/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, uploadId, parts })
          });
          const compData = await compRes.json().catch(() => null);
          if (!compRes.ok || !compData || !compData.ok || !compData.mediaUrl) {
            throw new Error((compData && compData.error) || 'Erro ao concluir gravação na nuvem.');
          }

          state.activeMultipart = null;
          hideCancelBtn();
          if (dom.videoFile) dom.videoFile.value = '';
          dom.videoUrl.value = compData.mediaUrl;
          if (dom.transcodePct) dom.transcodePct.textContent = '100%';
          if (dom.transcodeFill) dom.transcodeFill.style.width = '100%';
          if (dom.transcodeLabel) dom.transcodeLabel.textContent = '✅ Salvo na Nuvem Permanente (100% Apenas Play)!';
          dom.videoFileHint.innerHTML = `✅ Enviado em partes para <strong>Nuvem Privada</strong> (${fmtMB(file.size)}) · 100% Apenas Play (Download bloqueado)!`;
          setUploadState(false, { pct: 100, label: `✅ ${file.name} pronto para publicar!`, done: true });
          refreshVideoServerInfo();
          window.CineFluxToast?.('☁️ Vídeo salvo na Nuvem Permanente (100% Apenas Play)!');
          return;
        } catch (err) {
          if (mpCtx && !mpCtx.cancelled && mpCtx.key && mpCtx.uploadId) {
            fetch('/api/cloud-multipart/abort', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ key: mpCtx.key, uploadId: mpCtx.uploadId })
            }).catch(() => {});
          }
          state.activeMultipart = null;
          if (mpCtx && mpCtx.cancelled) return;
          hideCancelBtn();
          setUploadState(false);
          if (dom.videoFile) dom.videoFile.value = '';
          if (dom.transcodeBox) dom.transcodeBox.hidden = true;
          dom.videoFileHint.textContent = `⚠ Erro ao enviar vídeo (${file.name}): ${err.message || 'Falha de conexão'}. Tente novamente!`;
          window.CineFluxToast?.(`⚠ Erro no envio: ${err.message || 'verifique sua conexão'}`);
          return;
        }
      }

      uploadViaServerFallback();
    });

    // Subtitle Upload (.SRT / .VTT -> auto UTF-8/PT-BR WebVTT saved permanently in Cloud!)
    async function uploadSubtitleToCloud(file, targetInput, label) {
      if (!file) return;
      const isHttp = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
      if (!isHttp) {
        window.CineFluxToast?.('Abra pelo link online para enviar arquivos de legenda.');
        return;
      }
      if (dom.subHint) dom.subHint.textContent = `⏳ Enviando e convertendo legenda ${label} (${file.name})...`;
      try {
        const resp = await fetch('/api/upload-subtitle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file
        });
        const data = await resp.json();
        if (!resp.ok || !data || !data.ok) {
          if (dom.subHint) dom.subHint.textContent = `⚠ ${(data && data.error) || 'Arquivo de legenda inválido.'}`;
          return;
        }
        if (targetInput) targetInput.value = data.subtitleUrl;
        if (dom.audioLeg) dom.audioLeg.checked = true;
        if (dom.subHint) dom.subHint.innerHTML = `✅ Legenda <strong>${label}</strong> salva na nuvem (${data.cueCount} falas sincronizadas)!`;
        window.CineFluxToast?.(`💬 Legenda ${label} carregada (${data.cueCount} falas)!`);
      } catch {
        if (dom.subHint) dom.subHint.textContent = '⚠ Falha ao enviar legenda. Tente novamente.';
      }
    }

    document.getElementById('btn-auto-find-subs')?.addEventListener('click', async () => {
      const q = (dom.title.value || '').trim();
      if (!q && !state.imdbId) {
        window.CineFluxToast?.('Digite o nome do filme ou série primeiro.');
        dom.title.focus();
        return;
      }
      if (dom.subHint) dom.subHint.textContent = '✨ Buscando legendas PT-BR e Inglês automáticas...';
      try {
        const qs = new URLSearchParams({
          imdbId: state.imdbId || '',
          title: q,
          type: state.selectedType || 'movie',
          season: '1',
          episode: '1'
        });
        const resp = await fetch(`/api/auto-subtitles?${qs.toString()}`, { cache: 'no-store' });
        const data = await resp.json();
        if (!data || !data.ok) {
          if (dom.subHint) dom.subHint.textContent = '⚠ Nenhuma legenda automática encontrada para esse título — você pode enviar um .SRT manualmente.';
          return;
        }
        if (data.ptTracks && data.ptTracks[0] && dom.subPt) dom.subPt.value = data.ptTracks[0].url;
        if (data.enTracks && data.enTracks[0] && dom.subEn) dom.subEn.value = data.enTracks[0].url;
        if (dom.audioLeg) dom.audioLeg.checked = true;
        if (dom.subHint) {
          dom.subHint.innerHTML = `✅ Legendas automáticas encontradas: <strong>${(data.ptTracks || []).length} PT-BR</strong> e <strong>${(data.enTracks || []).length} Inglês</strong>!`;
        }
        window.CineFluxToast?.('✨ Legendas PT-BR & EN preenchidas automaticamente!');
      } catch {
        if (dom.subHint) dom.subHint.textContent = '⚠ Erro ao buscar legendas automáticas.';
      }
    });

    dom.subPtFile?.addEventListener('change', () => {
      const f = dom.subPtFile.files && dom.subPtFile.files[0];
      if (f) uploadSubtitleToCloud(f, dom.subPt, 'PT-BR');
      dom.subPtFile.value = '';
    });
    dom.subEnFile?.addEventListener('change', () => {
      const f = dom.subEnFile.files && dom.subEnFile.files[0];
      if (f) uploadSubtitleToCloud(f, dom.subEn, 'Inglês');
      dom.subEnFile.value = '';
    });

    dom.episodesBuilderList.addEventListener('change', (e) => {
      const subInp = e.target.closest('[data-ep-sub-file]');
      if (!subInp) return;
      const f = subInp.files && subInp.files[0];
      const idx = parseInt(subInp.dataset.epSubFile, 10);
      const row = dom.episodesBuilderList.querySelector(`.ep-builder-row[data-ep-idx="${idx}"]`);
      const textInp = row && row.querySelector('[data-ep-field="subtitlePt"]');
      if (f && textInp) {
        uploadSubtitleToCloud(f, textInp, `Episódio ${idx + 1} PT-BR`).then(() => syncEpisodesFromInputs());
      }
      subInp.value = '';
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
      const cloudBtn = e.target.closest('[data-pick-ep-cloud]');
      if (cloudBtn) {
        openCloudVideoPicker(parseInt(cloudBtn.dataset.pickEpCloud, 10));
        return;
      }
      const del = e.target.closest('[data-del-ep]');
      if (!del) return;
      syncEpisodesFromInputs();
      state.episodes.splice(parseInt(del.dataset.delEp, 10), 1);
      renderEpisodesBuilder();
    });

    dom.form.addEventListener('submit', handleFormSubmit);
    dom.btnCancelEdit.addEventListener('click', resetForm);
    dom.legalTerms?.addEventListener('change', () => {
      if (dom.legalTerms.checked) {
        dom.legalBox?.classList.remove('is-error');
        if (dom.formError && dom.formError.textContent.includes('Termo de Responsabilidade')) {
          dom.formError.hidden = true;
        }
      }
    });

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

    // Export / Import JSON catalog backup (strictly scrubbed of all identity & key fields)
    dom.btnExportJson.addEventListener('click', () => {
      const anonymizedExport = state.customTitles.map((t) => {
        const clean = stripIdentityFields(t);
        delete clean.anonKeyHash;
        return clean;
      });
      const blob = new Blob([JSON.stringify(anonymizedExport, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cineflux-catalogo-anonimo.json';
      a.click();
      URL.revokeObjectURL(url);
      window.CineFluxToast?.('Catálogo anônimo exportado em JSON!');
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
          valid.forEach((item) => {
            if (!existingIds.has(item.id)) {
              const clean = stripIdentityFields(item);
              clean.anonKeyHash = registerLocalSecretFor(clean.id);
              state.customTitles.unshift(clean);
              added++;
            }
          });
          saveCustomTitles();
          notifyCatalogChange();
          renderManageList();
          window.CineFluxToast?.(`${added} títulos importados de forma 100% anônima!`);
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
        else if (dom.modal && !dom.modal.hidden) {
          if (state.isUploading) {
            window.CineFluxToast?.(`⏳ Envio em andamento (${state.uploadPct}%) — use o "✕" para minimizar em segundo plano.`);
          } else {
            closeModal(false);
          }
        }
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
      window.CineFluxToast?.('Ação bloqueada: publicação protegida por anonimato.');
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
