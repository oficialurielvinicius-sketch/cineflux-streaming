/**
 * CINEFLUX — Full Custom Streaming Video Player Engine (Netflix × YouCine Hybrid)
 * Supports real HD HTML5 video streams + seamless cinematic Canvas fallback when offline,
 * live synced PT-BR/EN subtitles, Skip Intro, Audio/Quality/Speed menus, Episodes drawer,
 * Next Episode countdown, keyboard shortcuts, and automatic watch-progress saving.
 */
window.CineFluxPlayer = (function () {
  const dom = {};
  let state = {
    isOpen: false,
    item: null,
    seasonNum: 1,
    episodeNum: 1,
    isYoutubeMode: false,
    isFallbackMode: false,
    fallbackPlaying: false,
    fallbackTime: 0,
    fallbackDuration: 120,
    fallbackRaf: null,
    fallbackLastTs: 0,
    fallbackImg: null,
    audioLang: 'pt-BR',
    subLang: 'pt-BR',
    subSize: 'md', // 'sm' | 'md' | 'lg'
    subOffset: 0,
    loadedCues: { 'pt-BR': [], 'en-US': [] },
    autoSubTracks: { 'pt-BR': [], 'en-US': [] },
    autoSubIdx: { 'pt-BR': 0, 'en-US': 0 },
    quality: '4K',
    speed: 1,
    idleTimer: null,
    nextDismissed: false,
    isLandscapeForced: false,
    activeGdriveId: '',
    hlsInstance: null,
    gdriveRemux: null, // { id, durationSec, offsetSec, compat, sid, seekTimer, hevcCheckTimer }
    onProgressSave: null,
    onClose: null
  };

  function isMobileDevice() {
    return Boolean(
      window.CineFluxNative ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (window.matchMedia && window.matchMedia('(max-width: 920px)').matches && 'ontouchstart' in window)
    );
  }

  function updateRotateButtonsUI() {
    const label = state.isLandscapeForced ? '📱 Vertical' : '🔄 Horizontal';
    if (dom.btnRotateScreen) dom.btnRotateScreen.textContent = label;
    if (dom.btnRotateTop) dom.btnRotateTop.textContent = state.isLandscapeForced ? '📱 Vertical' : '🔄 Girar';
  }

  async function enterLandscapeMode(fromUserGesture = false) {
    state.isLandscapeForced = true;
    updateRotateButtonsUI();

    // 1. Native Android APK v2.1.0+ bridge (instant hardware sensor landscape + immersive fullscreen)
    if (window.CineFluxNative && typeof window.CineFluxNative.setOrientation === 'function') {
      try {
        window.CineFluxNative.setOrientation('landscape');
        dom.overlay?.classList.remove('force-landscape-css');
        return;
      } catch {}
    }

    // 2. Standard Fullscreen + Screen Orientation API (works on Mobile Chrome, PWA & triggers APK v2.0.0 WebChromeClient.onShowCustomView!)
    let hardwareLocked = false;
    try {
      if (!document.fullscreenElement && dom.stage && dom.stage.requestFullscreen) {
        await dom.stage.requestFullscreen();
      }
    } catch {}

    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
        hardwareLocked = true;
      }
    } catch {}

    // 3. Universal CSS 90° Cinema Fallback if user explicitly tapped Rotate and OS/WebView refused hardware lock
    if (!hardwareLocked && fromUserGesture && window.innerHeight > window.innerWidth) {
      setTimeout(() => {
        if (state.isOpen && state.isLandscapeForced && window.innerHeight > window.innerWidth) {
          dom.overlay?.classList.add('force-landscape-css');
        }
      }, 280);
    }
  }

  function exitLandscapeMode(keepOpen = false) {
    state.isLandscapeForced = false;
    updateRotateButtonsUI();
    dom.overlay?.classList.remove('force-landscape-css');

    if (window.CineFluxNative && typeof window.CineFluxNative.setOrientation === 'function') {
      try {
        window.CineFluxNative.setOrientation(keepOpen ? 'portrait' : 'auto');
      } catch {}
    }
    try {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch {}
    if (!keepOpen && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function toggleLandscapeRotation() {
    if (state.isLandscapeForced) {
      exitLandscapeMode(true);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      window.CineFluxToast?.('📱 Tela na vertical');
    } else {
      enterLandscapeMode(true);
      window.CineFluxToast?.('📺 Tela deitada na horizontal');
    }
    resetIdleTimer();
  }

  function cacheDom() {
    dom.overlay = document.getElementById('video-player-overlay');
    dom.stage = document.getElementById('player-stage');
    dom.video = document.getElementById('player-video');
    dom.canvas = document.getElementById('player-fallback-canvas');
    dom.ytFrameWrap = document.getElementById('player-youtube-wrap');
    dom.hudBottom = document.querySelector('.player-hud-bottom');
    dom.subtitleBox = document.getElementById('player-subtitle-box');
    dom.loader = document.getElementById('player-loader');
    dom.feedback = document.getElementById('player-center-feedback');
    dom.btnSkipIntro = document.getElementById('btn-skip-intro');
    dom.nextCard = document.getElementById('player-next-card');
    dom.nextEpTitle = document.getElementById('next-ep-title');
    dom.btnPlayNextNow = document.getElementById('btn-play-next-now');
    dom.btnCancelNext = document.getElementById('btn-cancel-next');

    dom.btnBack = document.getElementById('btn-player-back');
    dom.titleMain = document.getElementById('player-title-main');
    dom.titleSub = document.getElementById('player-title-sub');
    dom.qualityBadge = document.getElementById('player-quality-badge');
    dom.audioBadge = document.getElementById('player-audio-badge');
    dom.btnRotateTop = document.getElementById('btn-player-rotate-top');
    dom.btnReport = document.getElementById('btn-player-report');

    dom.progressWrap = document.getElementById('player-progress-wrap');
    dom.hoverTime = document.getElementById('player-hover-time');
    dom.progressBuffered = document.getElementById('player-progress-buffered');
    dom.progressFill = document.getElementById('player-progress-fill');

    dom.btnPlayPause = document.getElementById('btn-play-pause');
    dom.iconPlay = document.getElementById('icon-play');
    dom.iconPause = document.getElementById('icon-pause');
    dom.btnRewind = document.getElementById('btn-rewind-10');
    dom.btnForward = document.getElementById('btn-forward-10');
    dom.btnMute = document.getElementById('btn-mute');
    dom.iconVolOn = document.getElementById('icon-vol-on');
    dom.iconVolOff = document.getElementById('icon-vol-off');
    dom.volSlider = document.getElementById('player-volume-slider');
    dom.timeCurrent = document.getElementById('player-time-current');
    dom.timeTotal = document.getElementById('player-time-total');

    dom.btnNextEp = document.getElementById('btn-player-next-ep');
    dom.btnEpisodes = document.getElementById('btn-player-episodes');
    dom.btnSubToggle = document.getElementById('btn-player-sub-toggle');
    dom.btnAudioMenu = document.getElementById('btn-player-audio');
    dom.menuAudio = document.getElementById('menu-player-audio');
    dom.btnQualityMenu = document.getElementById('btn-player-quality');
    dom.menuQuality = document.getElementById('menu-player-quality');
    dom.labelQuality = document.getElementById('label-current-quality');
    dom.labelSpeed = document.getElementById('label-current-speed');
    dom.btnRotateScreen = document.getElementById('btn-rotate-screen');
    dom.btnFullscreen = document.getElementById('btn-fullscreen');

    dom.epDrawer = document.getElementById('player-episodes-drawer');
    dom.drawerTitle = document.getElementById('drawer-series-title');
    dom.drawerList = document.getElementById('drawer-episodes-list');
    dom.btnCloseEpDrawer = document.getElementById('btn-close-ep-drawer');
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const s = Math.floor(sec);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
  }

  function getCurrentTime() {
    if (state.isFallbackMode) return state.fallbackTime;
    if (state.gdriveRemux) return state.gdriveRemux.offsetSec + (dom.video.currentTime || 0);
    return dom.video.currentTime || 0;
  }

  function getDuration() {
    if (state.isFallbackMode) return state.fallbackDuration;
    if (state.gdriveRemux && state.gdriveRemux.durationSec > 0) return state.gdriveRemux.durationSec;
    return Number.isFinite(dom.video.duration) && dom.video.duration > 0 ? dom.video.duration : 120;
  }

  function isPlaying() {
    return state.isFallbackMode ? state.fallbackPlaying : !dom.video.paused;
  }

  function flashCenter(symbol) {
    dom.feedback.textContent = symbol;
    dom.feedback.classList.remove('flash');
    void dom.feedback.offsetWidth;
    dom.feedback.classList.add('flash');
  }

  function resetIdleTimer() {
    dom.stage.classList.remove('controls-hidden');
    clearTimeout(state.idleTimer);
    if (isPlaying() && dom.menuAudio.hidden && dom.menuQuality.hidden && dom.epDrawer.hidden) {
      state.idleTimer = setTimeout(() => {
        if (state.isOpen && isPlaying()) {
          dom.stage.classList.add('controls-hidden');
        }
      }, 3200);
    }
  }

  function updatePlayIcons() {
    const playing = isPlaying();
    dom.iconPlay.hidden = playing;
    dom.iconPause.hidden = !playing;
  }

  function parseTimeSec(ts) {
    const clean = String(ts || '').trim().replace(',', '.');
    const parts = clean.split(':');
    if (parts.length === 3) {
      return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + parseFloat(parts[2]);
    }
    if (parts.length === 2) {
      return Number(parts[0]) * 60 + parseFloat(parts[1]);
    }
    return 0;
  }

  function sanitizeSubHtml(raw) {
    const escaped = String(raw || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    // Allow only safe italic / bold subtitle formatting
    return escaped
      .replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>')
      .replace(/\{\\an\d+\}/g, '')
      .replace(/\n/g, '<br>');
  }

  function parseSubtitleText(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const blocks = text.split(/\n{2,}/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) continue;
      let tsIdx = lines.findIndex((l) => l.includes('-->'));
      if (tsIdx < 0) continue;
      const m = lines[tsIdx].match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})/);
      if (!m) continue;
      const start = parseTimeSec(m[1]);
      const end = parseTimeSec(m[2]);
      const body = lines.slice(tsIdx + 1).join('\n').trim();
      if (body && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        cues.push({ start, end, html: sanitizeSubHtml(body) });
      }
    }
    return cues;
  }

  async function fetchAndDecodeSubtitle(url) {
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) return [];
    const buf = await resp.arrayBuffer();
    let txt = new TextDecoder('utf-8').decode(buf);
    if (txt.includes('\uFFFD')) {
      try { txt = new TextDecoder('windows-1252').decode(buf); } catch {}
    }
    return parseSubtitleText(txt);
  }

  function loadSubPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem('cineflux_sub_prefs_v1') || '{}');
      if (p.subSize && ['sm', 'md', 'lg'].includes(p.subSize)) state.subSize = p.subSize;
      if (typeof p.subOffset === 'number' && Number.isFinite(p.subOffset)) state.subOffset = p.subOffset;
      if (p.subLang && ['pt-BR', 'en-US', 'off'].includes(p.subLang)) state.subLang = p.subLang;
    } catch {}
  }

  function saveSubPrefs() {
    try {
      localStorage.setItem('cineflux_sub_prefs_v1', JSON.stringify({
        subSize: state.subSize,
        subOffset: state.subOffset,
        subLang: state.subLang
      }));
    } catch {}
  }

  function syncSubToggleButton() {
    if (!dom.btnSubToggle) return;
    const isOn = state.subLang !== 'off';
    dom.btnSubToggle.classList.toggle('is-on', isOn);
    dom.btnSubToggle.textContent = isOn ? '💬 Legenda: ON' : '💬 Legenda: OFF';
  }

  function toggleSubtitlesOnOff() {
    if (state.subLang === 'off') {
      state.subLang = state.lastActiveSubLang || 'pt-BR';
    } else {
      state.lastActiveSubLang = state.subLang;
      state.subLang = 'off';
    }
    saveSubPrefs();
    applyPreferencesUI();
    refreshSubTrackButtons();
    updateSubtitle(getCurrentTime());
    window.CineFluxToast?.(state.subLang === 'off' ? '💬 Legendas desativadas' : '💬 Legendas ativadas');
  }

  function applySubtitleBoxStyle() {
    if (!dom.subtitleBox) return;
    dom.subtitleBox.classList.remove('sub-sm', 'sub-md', 'sub-lg');
    dom.subtitleBox.classList.add(`sub-${state.subSize || 'md'}`);
    const offEl = document.getElementById('player-sub-offset-val');
    if (offEl) offEl.textContent = `${state.subOffset >= 0 ? '+' : ''}${state.subOffset.toFixed(1)}s`;
    dom.menuAudio?.querySelectorAll('[data-sub-size]').forEach((b) => {
      b.classList.toggle('active', b.dataset.subSize === state.subSize);
    });
  }

  function refreshSubTrackButtons() {
    const ptBtn = dom.menuAudio?.querySelector('[data-sub="pt-BR"]');
    const enBtn = dom.menuAudio?.querySelector('[data-sub="en-US"]');
    const ptCount = state.loadedCues['pt-BR'].length;
    const enCount = state.loadedCues['en-US'].length;
    const ptAutoLen = (state.autoSubTracks['pt-BR'] || []).length;
    if (ptBtn) {
      ptBtn.textContent = ptCount
        ? (ptAutoLen ? `Português (BR) ✨ ✓` : 'Português (BR) ✓')
        : 'Português (BR)';
    }
    if (enBtn) {
      enBtn.textContent = enCount ? 'Inglês ✓' : 'Inglês';
    }
    const altBtn = document.getElementById('btn-player-sub-alt');
    if (altBtn) {
      const curList = state.autoSubTracks[state.subLang] || [];
      if (curList.length > 1) {
        const curIdx = (state.autoSubIdx[state.subLang] || 0) + 1;
        altBtn.hidden = false;
        altBtn.textContent = `🔄 Trocar legenda (${curIdx}/${curList.length})`;
      } else {
        altBtn.hidden = true;
      }
    }
  }

  async function loadSubtitlesForMedia(item, episode) {
    state.loadedCues = { 'pt-BR': [], 'en-US': [] };
    state.autoSubTracks = { 'pt-BR': [], 'en-US': [] };
    state.autoSubIdx = { 'pt-BR': 0, 'en-US': 0 };

    const urls = {
      'pt-BR': (episode && episode.subtitleUrls && episode.subtitleUrls['pt-BR']) || (item && item.subtitleUrls && item.subtitleUrls['pt-BR']) || '',
      'en-US': (episode && episode.subtitleUrls && episode.subtitleUrls['en-US']) || (item && item.subtitleUrls && item.subtitleUrls['en-US']) || ''
    };

    await Promise.all(['pt-BR', 'en-US'].map(async (lang) => {
      if (!urls[lang]) return;
      try {
        state.loadedCues[lang] = await fetchAndDecodeSubtitle(urls[lang]);
      } catch {
        state.loadedCues[lang] = [];
      }
    }));

    // AUTOMATIC SUBTITLES: if movie/episode has no manual subtitle file yet, fetch synced PT-BR & EN subtitles automatically!
    const isHttpOrigin = (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      window.location.hostname !== 'cineflux.local' &&
      window.location.hostname !== 'cineflux-tv.local';

    if (isHttpOrigin && item && (!state.loadedCues['pt-BR'].length || !state.loadedCues['en-US'].length)) {
      try {
        const qs = new URLSearchParams({
          imdbId: item.imdbId || '',
          title: item.title || '',
          type: item.type || 'movie',
          season: String(state.seasonNum || 1),
          episode: String(state.episodeNum || 1)
        });
        const resp = await fetch(`/api/auto-subtitles?${qs.toString()}`, { cache: 'no-store' });
        const auto = await resp.json();
        if (auto && auto.ok && state.isOpen && state.item && state.item.id === item.id) {
          if (!state.loadedCues['pt-BR'].length && Array.isArray(auto.ptTracks) && auto.ptTracks.length) {
            state.autoSubTracks['pt-BR'] = auto.ptTracks;
            state.loadedCues['pt-BR'] = await fetchAndDecodeSubtitle(auto.ptTracks[0].url);
          }
          if (!state.loadedCues['en-US'].length && Array.isArray(auto.enTracks) && auto.enTracks.length) {
            state.autoSubTracks['en-US'] = auto.enTracks;
            state.loadedCues['en-US'] = await fetchAndDecodeSubtitle(auto.enTracks[0].url);
          }
        }
      } catch {}
    }

    refreshSubTrackButtons();
    updateSubtitle(getCurrentTime());
  }

  function updateSubtitle(currentTime) {
    if (state.subLang === 'off' || !state.item) {
      dom.subtitleBox.innerHTML = '';
      return;
    }
    const t = currentTime + (state.subOffset || 0);
    const loaded = state.loadedCues && state.loadedCues[state.subLang];
    if (loaded && loaded.length) {
      const matches = loaded.filter((c) => t >= c.start && t <= c.end);
      dom.subtitleBox.innerHTML = matches.length ? matches.map((m) => m.html).join('<br>') : '';
      return;
    }
    const cues = (state.item.subtitles && state.item.subtitles[state.subLang]) ||
      (window.CINEFLUX_DATA.defaultSubtitles[state.subLang]) || [];
    const match = cues.find((c) => t >= c.start && t <= c.end);
    dom.subtitleBox.textContent = match ? match.text : '';
  }

  function getNextEpisode() {
    if (!state.item || !state.item.seasons || !state.item.seasons.length) return null;
    const season = state.item.seasons.find((s) => s.number === state.seasonNum) || state.item.seasons[0];
    const nextInSeason = season.episodes.find((e) => e.number === state.episodeNum + 1);
    if (nextInSeason) return { seasonNum: season.number, episode: nextInSeason };
    const nextSeason = state.item.seasons.find((s) => s.number === season.number + 1);
    if (nextSeason && nextSeason.episodes.length) {
      return { seasonNum: nextSeason.number, episode: nextSeason.episodes[0] };
    }
    return null;
  }

  function updateTimelineUI() {
    const cur = getCurrentTime();
    const dur = getDuration();
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    dom.progressFill.style.width = `${pct}%`;
    dom.timeCurrent.textContent = formatTime(cur);
    dom.timeTotal.textContent = formatTime(dur);

    if (!state.isFallbackMode && dom.video.buffered && dom.video.buffered.length > 0 && dur > 0) {
      const bufEnd = dom.video.buffered.end(dom.video.buffered.length - 1);
      dom.progressBuffered.style.width = `${Math.min(100, (bufEnd / dur) * 100)}%`;
    } else if (state.isFallbackMode) {
      dom.progressBuffered.style.width = `${Math.min(100, pct + 18)}%`;
    }

    // Netflix-style "Pular Intro" window (between 4s and 20s)
    dom.btnSkipIntro.hidden = !(cur >= 4 && cur <= 20);

    // Live synchronized subtitles
    updateSubtitle(cur);

    // Next episode prompt near the end for series/animes
    const next = getNextEpisode();
    if (next && !state.nextDismissed && dur > 30 && cur >= dur - 14) {
      dom.nextEpTitle.textContent = `T${next.seasonNum}:E${String(next.episode.number).padStart(2, '0')} — ${next.episode.title}`;
      dom.nextCard.hidden = false;
    } else {
      dom.nextCard.hidden = true;
    }
  }

  function persistProgress() {
    if (!state.item || typeof state.onProgressSave !== 'function') return;
    const cur = getCurrentTime();
    const dur = getDuration();
    if (dur <= 0) return;
    const pct = Math.min(98, Math.max(4, Math.round((cur / dur) * 100)));
    state.onProgressSave({
      id: state.item.id,
      time: cur,
      duration: dur,
      percent: pct,
      seasonNum: state.seasonNum,
      episodeNum: state.episodeNum,
      updatedAt: Date.now()
    });
  }

  /* ------------------------------------------------------------------
     CINEMATIC CANVAS FALLBACK (Guarantees smooth playback even offline)
     ------------------------------------------------------------------ */
  function startFallbackEngine(resumeTime) {
    state.isFallbackMode = true;
    dom.video.hidden = true;
    dom.canvas.hidden = false;
    dom.loader.hidden = true;
    state.fallbackDuration = 140;
    state.fallbackTime = Math.min(resumeTime || 0, state.fallbackDuration - 5);
    state.fallbackPlaying = true;
    state.fallbackLastTs = performance.now();

    const img = new Image();
    img.src = state.item.backdrop || state.item.poster;
    state.fallbackImg = img;

    updatePlayIcons();
    cancelAnimationFrame(state.fallbackRaf);
    renderFallbackFrame(performance.now());
  }

  function renderFallbackFrame(ts) {
    if (!state.isOpen || !state.isFallbackMode) return;
    const dt = Math.min(0.1, (ts - state.fallbackLastTs) / 1000);
    state.fallbackLastTs = ts;

    if (state.fallbackPlaying) {
      state.fallbackTime += dt * state.speed;
      if (state.fallbackTime >= state.fallbackDuration) {
        state.fallbackTime = state.fallbackDuration;
        state.fallbackPlaying = false;
        updatePlayIcons();
      }
    }

    const canvas = dom.canvas;
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, w, h);

    // Slow theatrical Ken Burns camera drift on movie backdrop
    if (state.fallbackImg && state.fallbackImg.complete && state.fallbackImg.naturalWidth > 0) {
      const t = state.fallbackTime;
      const zoom = 1.04 + Math.sin(t * 0.14) * 0.04;
      const panX = Math.sin(t * 0.11) * 24;
      const panY = Math.cos(t * 0.09) * 14;
      const scale = Math.max(w / state.fallbackImg.naturalWidth, h / state.fallbackImg.naturalHeight) * zoom;
      const dw = state.fallbackImg.naturalWidth * scale;
      const dh = state.fallbackImg.naturalHeight * scale;
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(state.fallbackImg, (w - dw) / 2 + panX, (h - dh) / 2 + panY, dw, dh);
      ctx.restore();
    }

    // Subtle cinema letterbox + ambient color vignette
    const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.18, w / 2, h / 2, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(4,5,10,0.84)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle cinema letterbox bars
    const barH = Math.max(36, h * 0.065);
    ctx.fillStyle = 'rgba(0,0,0,0.88)';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // Subtle preview tag ONLY when HUD is hidden so it never overlaps top title
    if (dom.stage.classList.contains('controls-hidden')) {
      ctx.save();
      ctx.font = '600 11px "Outfit", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.textAlign = 'center';
      ctx.fillText('PRÉVIA CINEMATOGRÁFICA · ADICIONE UM LINK MP4 OU YOUTUBE NO ESTÚDIO', w / 2, h - barH / 2 + 4);
      ctx.restore();
    }

    updateTimelineUI();
    state.fallbackRaf = requestAnimationFrame(renderFallbackFrame);
  }

  function togglePlay() {
    if (state.isFallbackMode) {
      state.fallbackPlaying = !state.fallbackPlaying;
      if (state.fallbackTime >= state.fallbackDuration) state.fallbackTime = 0;
      state.fallbackLastTs = performance.now();
      updatePlayIcons();
      flashCenter(state.fallbackPlaying ? '▶' : '⏸');
      resetIdleTimer();
      return;
    }

    if (dom.video.paused) {
      dom.video.play().catch(() => startFallbackEngine(getCurrentTime()));
      flashCenter('▶');
    } else {
      dom.video.pause();
      flashCenter('⏸');
    }
    updatePlayIcons();
    resetIdleTimer();
  }

  function buildGdriveRemuxSrc(remux) {
    const lang = state.audioLang || 'pt-BR';
    const compatPart = remux.compat ? `&compat=${encodeURIComponent(remux.compat)}` : '';
    return `/api/gdrive-stream?id=${encodeURIComponent(remux.id)}&mode=remux&t=${Math.floor(remux.offsetSec || 0)}&lang=${encodeURIComponent(lang)}${compatPart}&sid=${encodeURIComponent(remux.sid)}&_=${Date.now()}`;
  }

  function reloadGdriveRemuxAt(seconds, compatOverride = null) {
    if (!state.gdriveRemux) return;
    clearTimeout(state.gdriveRemux.hevcCheckTimer);
    state.gdriveRemux.offsetSec = Math.max(0, Math.floor(seconds));
    if (compatOverride !== null) state.gdriveRemux.compat = compatOverride;
    dom.loader.hidden = false;
    dom.video.src = buildGdriveRemuxSrc(state.gdriveRemux);
    dom.video.playbackRate = state.speed;
    dom.video.load();
    dom.video.play().then(() => {
      dom.loader.hidden = true;
      updatePlayIcons();
      resetIdleTimer();
    }).catch(() => {});
  }

  function seekTo(seconds) {
    const dur = getDuration();
    const clamped = Math.max(0, Math.min(dur, seconds));
    if (state.isFallbackMode) {
      state.fallbackTime = clamped;
    } else if (state.gdriveRemux) {
      clearTimeout(state.gdriveRemux.seekTimer);
      state.gdriveRemux.offsetSec = clamped;
      state.gdriveRemux.seekTimer = setTimeout(() => {
        reloadGdriveRemuxAt(clamped);
      }, 220);
    } else {
      dom.video.currentTime = clamped;
    }
    updateTimelineUI();
    persistProgress();
  }

  function seekRelative(delta) {
    seekTo(getCurrentTime() + delta);
    flashCenter(delta > 0 ? '+10s' : '-10s');
    resetIdleTimer();
  }

  function renderEpisodesDrawer() {
    if (!state.item || !state.item.seasons || !state.item.seasons.length) {
      dom.btnEpisodes.hidden = true;
      dom.btnNextEp.hidden = true;
      return;
    }
    dom.btnEpisodes.hidden = false;
    dom.btnNextEp.hidden = !getNextEpisode();
    dom.drawerTitle.textContent = `${state.item.title} · Temp. ${state.seasonNum}`;

    const season = state.item.seasons.find((s) => s.number === state.seasonNum) || state.item.seasons[0];
    dom.drawerList.innerHTML = season.episodes.map((ep) => {
      const active = ep.number === state.episodeNum;
      return `
        <button class="drawer-ep-btn ${active ? 'active' : ''}" data-ep-num="${ep.number}" type="button">
          <div class="ep-head">
            <span class="ep-title">E${String(ep.number).padStart(2, '0')} · ${ep.title}</span>
            <span class="ep-dur">${ep.duration}</span>
          </div>
          <p class="ep-synopsis">${ep.synopsis}</p>
        </button>
      `;
    }).join('');
  }

  function closePopovers() {
    dom.menuAudio.hidden = true;
    dom.menuQuality.hidden = true;
  }

  function applyPreferencesUI() {
    const audioLabels = { 'pt-BR': 'DUB PT-BR', 'en-US': 'ORIG EN', 'es-ES': 'ESP' };
    dom.audioBadge.textContent = audioLabels[state.audioLang] || 'DUB PT-BR';
    dom.qualityBadge.textContent = state.quality === '4K' ? '4K UHD' : state.quality;
    dom.labelQuality.textContent = state.quality;
    dom.labelSpeed.textContent = `${state.speed}x`;

    dom.menuAudio.querySelectorAll('[data-audio]').forEach((b) => {
      b.classList.toggle('active', b.dataset.audio === state.audioLang);
    });
    dom.menuAudio.querySelectorAll('[data-sub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.sub === state.subLang);
    });
    syncSubToggleButton();
    dom.menuQuality.querySelectorAll('[data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === state.quality);
    });
    dom.menuQuality.querySelectorAll('[data-speed]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.speed) === state.speed);
    });
  }

  function extractYoutubeId(url) {
    if (!url) return null;
    const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return match ? match[1] : null;
  }

  function extractGoogleDriveId(url) {
    if (!url || !/drive\.google\.com|docs\.google\.com/i.test(url)) return null;
    const patterns = [
      /\/file\/d\/([A-Za-z0-9_-]{15,})/,
      /[?&]id=([A-Za-z0-9_-]{15,})/,
      /\/d\/([A-Za-z0-9_-]{15,})/
    ];
    for (const rx of patterns) {
      const m = url.match(rx);
      if (m && m[1]) return m[1];
    }
    return null;
  }

  function extractUniversalEmbedUrl(url) {
    if (!url) return null;
    const raw = String(url).trim();
    // Accept pasted <iframe src="..."> HTML directly
    const iframeMatch = raw.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch && iframeMatch[1]) return iframeMatch[1];
    // Vimeo URL -> embed
    const vimeo = raw.match(/vimeo\.com\/(?:video\/)?(\d{6,})/);
    if (vimeo && vimeo[1]) return `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1`;
    // Recognized embed player URLs (Bunny Stream, OK.ru, Streamwish, Filemoon, Dood, MixDrop, Vidoza, Rumble)
    if (/iframe\.mediadelivery\.net|player\.vimeo\.com|ok\.ru\/videoembed|\/embed\/|\/e\/[A-Za-z0-9_-]{6,}/i.test(raw) && !/\.(mp4|webm|m3u8|mkv)(\?|$)/i.test(raw)) {
      return raw;
    }
    return null;
  }

  function destroyHls() {
    if (state.hlsInstance) {
      try { state.hlsInstance.destroy(); } catch {}
      state.hlsInstance = null;
    }
  }

  function openEmbedIframe(embedUrl, title, badgeLabel = '', hideDrivePopout = false) {
    if (!dom.ytFrameWrap) return false;
    destroyHls();
    state.isYoutubeMode = true;
    state.isFallbackMode = false;
    if (state.gdriveRemux) {
      clearTimeout(state.gdriveRemux.seekTimer);
      clearTimeout(state.gdriveRemux.hevcCheckTimer);
      state.gdriveRemux = null;
    }
    dom.video.pause();
    dom.video.removeAttribute('src');
    dom.video.hidden = true;
    dom.canvas.hidden = true;
    dom.loader.hidden = true;
    dom.hudBottom.hidden = true;
    dom.ytFrameWrap.hidden = false;
    if (badgeLabel && dom.audioBadge) dom.audioBadge.textContent = badgeLabel;
    const safeTitle = String(title || 'Vídeo').replace(/"/g, '&quot;');
    const shield = hideDrivePopout ? '<div class="gdrive-popout-shield" aria-hidden="true"></div>' : '';
    dom.ytFrameWrap.innerHTML = `<iframe src="${embedUrl}" title="${safeTitle}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>${shield}`;
    dom.stage.classList.remove('controls-hidden');
    return true;
  }

  function fallbackToGoogleDriveOfficialPlayer(gdriveId, reasonToast = '') {
    if (!gdriveId || !state.isOpen) return false;
    if (reasonToast) window.CineFluxToast?.(reasonToast);
    return openEmbedIframe(
      `https://drive.google.com/file/d/${encodeURIComponent(gdriveId)}/preview`,
      state.item ? state.item.title : 'Vídeo',
      '☁ GOOGLE DRIVE',
      true
    );
  }

  function open(item, options = {}) {
    if (!dom.overlay) cacheDom();
    state.item = item;
    state.seasonNum = options.seasonNum || 1;
    state.episodeNum = options.episodeNum || 1;
    state.audioLang = options.audioLang || state.audioLang;
    state.subLang = options.subLang || state.subLang;
    state.quality = options.quality || state.quality;
    state.nextDismissed = false;
    state.isOpen = true;
    state.isFallbackMode = false;
    state.isYoutubeMode = false;
    state.activeGdriveId = '';
    if (state.gdriveRemux) {
      clearTimeout(state.gdriveRemux.seekTimer);
      clearTimeout(state.gdriveRemux.hevcCheckTimer);
      state.gdriveRemux = null;
    }

    const episode = item.seasons
      ? (item.seasons.find((s) => s.number === state.seasonNum) || item.seasons[0]).episodes.find((e) => e.number === state.episodeNum)
      : null;

    dom.titleMain.textContent = item.title;
    dom.titleSub.textContent = episode
      ? `Temporada ${state.seasonNum} · Episódio ${episode.number}: ${episode.title}`
      : `${item.year} · ${item.durationLabel} · ${item.genres.join(' · ')}`;

    loadSubPrefs();
    applyPreferencesUI();
    applySubtitleBoxStyle();
    renderEpisodesDrawer();
    closePopovers();
    dom.epDrawer.hidden = true;
    dom.nextCard.hidden = true;
    dom.btnSkipIntro.hidden = true;
    dom.subtitleBox.innerHTML = '';
    loadSubtitlesForMedia(item, episode);

    dom.overlay.hidden = false;
    document.body.classList.add('no-scroll');

    // Automatically rotate to horizontal cinema mode on mobile phones & Android APK!
    if (isMobileDevice()) {
      enterLandscapeMode(false);
    } else {
      state.isLandscapeForced = false;
      updateRotateButtonsUI();
    }

    let streamUrl = (episode && episode.videoUrl) || item.videoUrl;
    // Allow shorthand b2://<filename.mp4> or cloud://<filename.mp4> for private Backblaze B2 / S3 buckets!
    if (/^(?:b2|cloud):\/\//i.test(String(streamUrl || ''))) {
      const key = String(streamUrl).replace(/^(?:b2|cloud):\/\//i, '').replace(/^\/+/, '');
      streamUrl = `/api/cloud-video?key=${encodeURIComponent(key)}`;
    }
    const ytId = extractYoutubeId(streamUrl);
    const gdriveId = extractGoogleDriveId(streamUrl);
    const universalEmbed = (!ytId && !gdriveId) ? extractUniversalEmbedUrl(streamUrl) : null;
    state.activeGdriveId = gdriveId || '';

    if (ytId && dom.ytFrameWrap) {
      openEmbedIframe(`https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`, item.title, 'YOUTUBE');
      return;
    }

    if (universalEmbed && dom.ytFrameWrap) {
      openEmbedIframe(universalEmbed, item.title, 'STREAM EMBED');
      return;
    }

    if (dom.ytFrameWrap) {
      dom.ytFrameWrap.hidden = true;
      dom.ytFrameWrap.innerHTML = '';
    }
    dom.hudBottom.hidden = false;
    dom.canvas.hidden = true;
    dom.video.hidden = false;
    dom.loader.hidden = false;
    const loaderSpan = dom.loader.querySelector('span');
    if (loaderSpan) loaderSpan.textContent = gdriveId ? 'Iniciando reprodução direta da nuvem...' : 'Carregando stream em 4K UHD...';

    const startTime = options.startTime || 0;
    const isHttpOrigin = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';

    // Google Drive Streaming: tries native CINEFLUX player first; if Google Drive hits direct-download quota, switches seamlessly to Google's official streaming player!
    if (gdriveId) {
      if (!isHttpOrigin) {
        fallbackToGoogleDriveOfficialPlayer(gdriveId);
        return;
      }
      dom.audioBadge.textContent = '☁ GOOGLE DRIVE';
      const sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      fetch(`/api/gdrive-info?id=${encodeURIComponent(gdriveId)}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((info) => {
          if (!state.isOpen) return;
          if (!info || !info.ok) {
            if (info && info.quotaExceeded) {
              fallbackToGoogleDriveOfficialPlayer(gdriveId, '☁ Google Drive atingiu limite direto — abrindo no player oficial da nuvem!');
              return;
            }
            fallbackToGoogleDriveOfficialPlayer(gdriveId, (info && info.error) || 'Abrindo no player oficial do Google Drive...');
            return;
          }

          if (info.mode === 'remux') {
            const canHevc = Boolean(
              dom.video.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') ||
              dom.video.canPlayType('video/mp4; codecs="hev1.1.6.L93.B0"')
            );
            const needCompat = info.videoCodec === 'hevc' && !canHevc ? 'h264' : '';
            state.gdriveRemux = {
              id: gdriveId,
              durationSec: info.durationSec || 3600,
              offsetSec: Math.max(0, Math.floor(startTime)),
              compat: needCompat,
              sid,
              seekTimer: null,
              hevcCheckTimer: null
            };
            startVideoElement(buildGdriveRemuxSrc(state.gdriveRemux), 0, 18000, true);
          } else {
            // Instant zero-CPU direct HTTP 206 Byte-Range stream for MP4 / WebM!
            startVideoElement(`/api/gdrive-stream?id=${encodeURIComponent(gdriveId)}&mode=direct`, startTime, 10000, false);
          }
        })
        .catch(() => {
          if (!state.isOpen) return;
          fallbackToGoogleDriveOfficialPlayer(gdriveId, 'Abrindo no player oficial do Google Drive...');
        });
      resetIdleTimer();
      return;
    }

    startVideoElement(streamUrl, startTime, 6500, false);
    resetIdleTimer();
  }

  function startVideoElement(srcUrl, seekStart, timeoutMs, isRemux) {
    destroyHls();
    dom.video.playbackRate = state.speed;
    dom.video.volume = parseFloat(dom.volSlider.value) || 0.85;

    const isHlsUrl = /\.m3u8(\?|$)/i.test(String(srcUrl || ''));
    let settled = false;
    const fallbackTimeout = setTimeout(() => {
      if (!settled && state.isOpen) {
        settled = true;
        if (isRemux && state.gdriveRemux && !state.gdriveRemux.compat) {
          window.CineFluxToast?.('Otimizando vídeo para este navegador...');
          reloadGdriveRemuxAt(state.gdriveRemux.offsetSec, 'h264');
          return;
        }
        if (state.activeGdriveId) {
          fallbackToGoogleDriveOfficialPlayer(state.activeGdriveId, '☁ Abrindo no player oficial do Google Drive...');
          return;
        }
        startFallbackEngine(seekStart);
      }
    }, timeoutMs || 6500);

    dom.video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      clearTimeout(fallbackTimeout);
      dom.loader.hidden = true;
      if (!isRemux && seekStart > 2 && seekStart < (dom.video.duration || 120) - 8) {
        dom.video.currentTime = seekStart;
      }
      dom.video.play().then(() => {
        updatePlayIcons();
        resetIdleTimer();
        // Auto-detect missing hardware HEVC video decoding (audio plays but videoWidth===0) -> switch seamlessly to H.264!
        if (isRemux && state.gdriveRemux && !state.gdriveRemux.compat) {
          clearTimeout(state.gdriveRemux.hevcCheckTimer);
          state.gdriveRemux.hevcCheckTimer = setTimeout(() => {
            if (state.isOpen && state.gdriveRemux && !state.gdriveRemux.compat && dom.video.videoWidth === 0) {
              window.CineFluxToast?.('Ajustando codec de vídeo para H.264 compatível...');
              reloadGdriveRemuxAt(getCurrentTime(), 'h264');
            }
          }, 2600);
        }
      }).catch(() => {
        dom.loader.hidden = true;
        updatePlayIcons();
      });
    };

    dom.video.onerror = () => {
      if (settled) {
        // Mid-playback quota/network error on Google Drive -> switch seamlessly to official Drive streaming player!
        if (state.isOpen && state.activeGdriveId && !state.isYoutubeMode) {
          fallbackToGoogleDriveOfficialPlayer(state.activeGdriveId, '☁ Google Drive limitou o stream direto — continuando no player oficial da nuvem!');
        }
        return;
      }
      settled = true;
      clearTimeout(fallbackTimeout);
      if (isRemux && state.gdriveRemux && !state.gdriveRemux.compat) {
        window.CineFluxToast?.('Convertendo ao vivo para H.264 compatível...');
        reloadGdriveRemuxAt(state.gdriveRemux.offsetSec, 'h264');
        return;
      }
      if (state.activeGdriveId) {
        fallbackToGoogleDriveOfficialPlayer(state.activeGdriveId, '☁ Google Drive atingiu limite direto — abrindo no player oficial da nuvem!');
        return;
      }
      startFallbackEngine(seekStart);
    };

    if (isHlsUrl && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
      state.hlsInstance = hls;
      hls.loadSource(srcUrl);
      hls.attachMedia(dom.video);
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data && data.fatal && !settled) {
          settled = true;
          clearTimeout(fallbackTimeout);
          destroyHls();
          startFallbackEngine(seekStart);
        }
      });
    } else {
      dom.video.src = srcUrl;
      dom.video.load();
    }
  }

  function close() {
    if (!state.isOpen) return;
    if (!state.isYoutubeMode) persistProgress();
    state.isOpen = false;
    state.isYoutubeMode = false;
    state.fallbackPlaying = false;
    destroyHls();
    if (state.gdriveRemux) {
      clearTimeout(state.gdriveRemux.seekTimer);
      clearTimeout(state.gdriveRemux.hevcCheckTimer);
      state.gdriveRemux = null;
    }
    cancelAnimationFrame(state.fallbackRaf);
    clearTimeout(state.idleTimer);

    if (dom.ytFrameWrap) {
      dom.ytFrameWrap.innerHTML = '';
      dom.ytFrameWrap.hidden = true;
    }
    if (dom.hudBottom) dom.hudBottom.hidden = false;

    dom.video.pause();
    dom.video.removeAttribute('src');
    dom.video.load();

    exitLandscapeMode(false);

    dom.overlay.hidden = true;
    document.body.classList.remove('no-scroll');
    if (typeof state.onClose === 'function') state.onClose();
  }

  function init(callbacks = {}) {
    cacheDom();
    state.onProgressSave = callbacks.onProgressSave;
    state.onClose = callbacks.onClose;

    dom.btnBack.addEventListener('click', close);
    dom.btnRotateTop?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLandscapeRotation();
    });
    dom.btnRotateScreen?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLandscapeRotation();
    });
    dom.btnReport?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.item && window.CineFluxFeatures) {
        if (!state.isFallbackMode && !state.isYoutubeMode) dom.video.pause();
        window.CineFluxFeatures.openReportModal(state.item);
      }
    });
    dom.btnPlayPause.addEventListener('click', togglePlay);
    dom.btnRewind.addEventListener('click', () => seekRelative(-10));
    dom.btnForward.addEventListener('click', () => seekRelative(10));

    // Click on video/canvas stage to toggle play
    const onStageClick = (e) => {
      if (e.target === dom.video || e.target === dom.canvas) {
        closePopovers();
        dom.epDrawer.hidden = true;
        togglePlay();
      }
    };
    dom.stage.addEventListener('click', onStageClick);
    dom.stage.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.stage.addEventListener('mousemove', resetIdleTimer);

    // Video events
    dom.video.addEventListener('timeupdate', () => {
      updateTimelineUI();
      if (Math.floor(dom.video.currentTime) % 5 === 0) persistProgress();
    });
    dom.video.addEventListener('play', updatePlayIcons);
    dom.video.addEventListener('pause', () => {
      updatePlayIcons();
      persistProgress();
      resetIdleTimer();
    });
    dom.video.addEventListener('waiting', () => { dom.loader.hidden = false; });
    dom.video.addEventListener('playing', () => { dom.loader.hidden = true; });
    dom.video.addEventListener('ended', () => {
      const next = getNextEpisode();
      if (next) {
        open(state.item, { seasonNum: next.seasonNum, episodeNum: next.episode.number });
      }
    });

    // Skip Intro
    dom.btnSkipIntro.addEventListener('click', () => {
      seekTo(22);
      dom.btnSkipIntro.hidden = true;
      flashCenter('⏭');
    });

    // Next Episode buttons
    const playNext = () => {
      const next = getNextEpisode();
      if (next) {
        persistProgress();
        open(state.item, { seasonNum: next.seasonNum, episodeNum: next.episode.number });
      }
    };
    dom.btnPlayNextNow.addEventListener('click', playNext);
    dom.btnNextEp.addEventListener('click', playNext);
    dom.btnCancelNext.addEventListener('click', () => {
      state.nextDismissed = true;
      dom.nextCard.hidden = true;
    });

    // Timeline scrubbing + hover preview
    let dragging = false;
    const calcTimeFromClientX = (clientX) => {
      const rect = dom.progressWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { ratio, sec: ratio * getDuration() };
    };

    dom.progressWrap.addEventListener('mousemove', (e) => {
      const { ratio, sec } = calcTimeFromClientX(e.clientX);
      dom.hoverTime.hidden = false;
      dom.hoverTime.style.left = `${ratio * 100}%`;
      dom.hoverTime.textContent = formatTime(sec);
      if (dragging) seekTo(sec);
    });
    dom.progressWrap.addEventListener('mouseleave', () => {
      dom.hoverTime.hidden = true;
    });
    dom.progressWrap.addEventListener('mousedown', (e) => {
      dragging = true;
      const { sec } = calcTimeFromClientX(e.clientX);
      seekTo(sec);
    });
    window.addEventListener('mouseup', () => { dragging = false; });

    // Touch timeline scrubbing for mobile phones in horizontal/vertical playback
    dom.progressWrap.addEventListener('touchstart', (e) => {
      if (!e.touches || !e.touches[0]) return;
      dragging = true;
      const { sec } = calcTimeFromClientX(e.touches[0].clientX);
      seekTo(sec);
      resetIdleTimer();
    }, { passive: true });
    dom.progressWrap.addEventListener('touchmove', (e) => {
      if (!dragging || !e.touches || !e.touches[0]) return;
      const { sec } = calcTimeFromClientX(e.touches[0].clientX);
      seekTo(sec);
    }, { passive: true });
    window.addEventListener('touchend', () => { dragging = false; });

    // Volume & Mute
    const syncMuteUI = () => {
      const muted = dom.video.muted || dom.video.volume === 0;
      dom.iconVolOn.hidden = muted;
      dom.iconVolOff.hidden = !muted;
    };
    dom.btnMute.addEventListener('click', () => {
      dom.video.muted = !dom.video.muted;
      syncMuteUI();
    });
    dom.volSlider.addEventListener('input', () => {
      const v = parseFloat(dom.volSlider.value);
      dom.video.volume = v;
      dom.video.muted = v === 0;
      syncMuteUI();
    });

    // Direct 1-Click Subtitle ON/OFF button on the main Player bar!
    dom.btnSubToggle?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSubtitlesOnOff();
      resetIdleTimer();
    });

    // Audio & Subtitles popover
    dom.btnAudioMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.menuQuality.hidden = true;
      dom.menuAudio.hidden = !dom.menuAudio.hidden;
    });
    dom.menuAudio.addEventListener('click', (e) => {
      const audioBtn = e.target.closest('[data-audio]');
      const subBtn = e.target.closest('[data-sub]');
      const sizeBtn = e.target.closest('[data-sub-size]');
      const offBtn = e.target.closest('[data-sub-offset]');
      if (audioBtn) {
        state.audioLang = audioBtn.dataset.audio;
        applyPreferencesUI();
        if (state.gdriveRemux) {
          reloadGdriveRemuxAt(getCurrentTime());
        }
        if (window.CineFluxToast) window.CineFluxToast(`Áudio alterado para ${audioBtn.textContent}`);
      }
      if (subBtn) {
        state.subLang = subBtn.dataset.sub;
        if (state.subLang !== 'off') state.lastActiveSubLang = state.subLang;
        saveSubPrefs();
        applyPreferencesUI();
        refreshSubTrackButtons();
        updateSubtitle(getCurrentTime());
        if (window.CineFluxToast) window.CineFluxToast(`Legendas: ${subBtn.textContent}`);
      }
      if (e.target.closest('#btn-player-sub-alt')) {
        const list = state.autoSubTracks[state.subLang] || [];
        if (list.length > 1) {
          const nextIdx = ((state.autoSubIdx[state.subLang] || 0) + 1) % list.length;
          state.autoSubIdx[state.subLang] = nextIdx;
          const track = list[nextIdx];
          window.CineFluxToast?.(`🔄 Carregando legenda alternativa (${nextIdx + 1}/${list.length})...`);
          fetchAndDecodeSubtitle(track.url).then((cues) => {
            state.loadedCues[state.subLang] = cues;
            refreshSubTrackButtons();
            updateSubtitle(getCurrentTime());
            window.CineFluxToast?.(`💬 ${track.label} ativada (${cues.length} falas)!`);
          }).catch(() => {});
        }
      }
      if (sizeBtn) {
        state.subSize = sizeBtn.dataset.subSize;
        saveSubPrefs();
        applySubtitleBoxStyle();
        window.CineFluxToast?.(`Tamanho da legenda: ${sizeBtn.textContent}`);
      }
      if (offBtn) {
        const delta = parseFloat(offBtn.dataset.subOffset);
        state.subOffset = delta === 0 ? 0 : Number((state.subOffset + delta).toFixed(1));
        saveSubPrefs();
        applySubtitleBoxStyle();
        updateSubtitle(getCurrentTime());
      }
    });

    // Load local .SRT / .VTT directly inside the player on the fly!
    document.getElementById('player-local-sub-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        let txt = new TextDecoder('utf-8').decode(buf);
        if (txt.includes('\uFFFD')) {
          try { txt = new TextDecoder('windows-1252').decode(buf); } catch {}
        }
        const cues = parseSubtitleText(txt);
        if (!cues.length) {
          window.CineFluxToast?.('⚠ Nenhuma legenda válida encontrada nesse arquivo.');
          return;
        }
        state.loadedCues['pt-BR'] = cues;
        state.subLang = 'pt-BR';
        const ptBtn = dom.menuAudio?.querySelector('[data-sub="pt-BR"]');
        if (ptBtn) ptBtn.textContent = 'Português (BR) ✓';
        applyPreferencesUI();
        updateSubtitle(getCurrentTime());
        window.CineFluxToast?.(`💬 Legenda "${file.name}" ativada (${cues.length} falas)!`);
      } catch {
        window.CineFluxToast?.('⚠ Erro ao ler arquivo de legenda.');
      }
      e.target.value = '';
    });

    // Quality & Speed popover
    dom.btnQualityMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.menuAudio.hidden = true;
      dom.menuQuality.hidden = !dom.menuQuality.hidden;
    });
    dom.menuQuality.addEventListener('click', (e) => {
      const qBtn = e.target.closest('[data-quality]');
      const sBtn = e.target.closest('[data-speed]');
      if (qBtn) {
        state.quality = qBtn.dataset.quality;
        applyPreferencesUI();
        if (window.CineFluxToast) window.CineFluxToast(`Qualidade definida para ${qBtn.textContent}`);
      }
      if (sBtn) {
        state.speed = parseFloat(sBtn.dataset.speed);
        dom.video.playbackRate = state.speed;
        applyPreferencesUI();
        if (window.CineFluxToast) window.CineFluxToast(`Velocidade: ${state.speed}x`);
      }
    });

    // Episodes Drawer
    dom.btnEpisodes.addEventListener('click', (e) => {
      e.stopPropagation();
      closePopovers();
      dom.epDrawer.hidden = !dom.epDrawer.hidden;
    });
    dom.btnCloseEpDrawer.addEventListener('click', () => { dom.epDrawer.hidden = true; });
    dom.drawerList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ep-num]');
      if (!btn) return;
      const epNum = parseInt(btn.dataset.epNum, 10);
      open(state.item, { seasonNum: state.seasonNum, episodeNum: epNum });
    });

    // Fullscreen (also engages horizontal landscape on mobile!)
    dom.btnFullscreen.addEventListener('click', () => {
      if (isMobileDevice()) {
        toggleLandscapeRotation();
        return;
      }
      if (!document.fullscreenElement) {
        dom.stage.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // If hardware rotation succeeds natively, remove CSS fallback rotation automatically
    window.addEventListener('resize', () => {
      if (state.isOpen && window.innerWidth > window.innerHeight && dom.overlay?.classList.contains('force-landscape-css')) {
        dom.overlay.classList.remove('force-landscape-css');
      }
    });

    // Keyboard shortcuts while player is active (also blocks Ctrl+S save/download shortcut)
    document.addEventListener('keydown', (e) => {
      if (!state.isOpen) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        window.CineFluxToast?.('🔒 Download desativado nesta plataforma — apenas reprodução online.');
        return;
      }
      if (e.key === 'Escape') {
        close();
        return;
      }
      if (state.isYoutubeMode) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekRelative(10);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekRelative(-10);
      } else if (e.key === 'm' || e.key === 'M') {
        dom.video.muted = !dom.video.muted;
        syncMuteUI();
      } else if (e.key === 'c' || e.key === 'C') {
        toggleSubtitlesOnOff();
      } else if (e.key === 'f' || e.key === 'F') {
        dom.btnFullscreen.click();
      } else if (e.key === 'Escape') {
        close();
      }
    });
  }

  return { init, open, close, isOpen: () => state.isOpen };
})();
