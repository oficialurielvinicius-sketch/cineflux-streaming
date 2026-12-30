/**
 * CINEFLUX SMART TV — 10-Foot Spatial D-Pad / Remote Control Navigation Engine
 * Works seamlessly on:
 * - Native Android TV / Google TV / TCL / Philco / Xiaomi / Fire TV APK (CINEFLUX-TV.apk)
 * - Samsung Smart TV (Tizen Browser) & LG Smart TV (webOS Browser) via /tv
 * - Keyboard Arrow Keys + Enter + Escape / Backspace on any TV or PC
 */
window.CineFluxTV = (function () {
  let focusedEl = null;
  let lastBackPress = 0;

  const FOCUSABLE_SELECTOR = [
    '.tv-nav-item',
    '.hero-actions .btn',
    '.hub-tile',
    '.poster-card',
    '.continue-card',
    '.episode-row',
    '.profile-card',
    '.modal-close-btn',
    '.auth-tab',
    '.method-btn',
    '.plan-card',
    '.text-input',
    '.text-area',
    '.filter-select',
    '.checkbox-row input',
    '.otp-box',
    '.btn',
    '.text-btn',
    '.search-chip',
    '.player-ctrl-btn',
    '.player-opt',
    '.player-mini-btn',
    '.player-back-btn'
  ].join(',');

  function isVisible(el) {
    if (!el || el.disabled || el.hidden) return false;
    if (el.closest('[hidden]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  }

  function getActiveScope() {
    // Highest priority: Video Player
    const player = document.getElementById('video-player-overlay');
    if (player && !player.hidden) return { kind: 'player', root: player };

    // Topmost open modals (in z-index priority order)
    const modalIds = [
      'tv-qr-login-modal',
      'confirm-delete-modal',
      'billing-modal',
      'auth-modal',
      'account-modal',
      'detail-modal',
      'search-overlay',
      'profile-gate',
      'create-profile-modal',
      'settings-modal',
      'admin-dashboard',
      'admin-login-modal'
    ];
    for (const id of modalIds) {
      const m = document.getElementById(id);
      if (m && !m.hidden) return { kind: 'modal', id, root: m };
    }

    return { kind: 'main', root: document.body };
  }

  function getFocusablesIn(root) {
    if (!root) return [];
    const list = [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter((el) => {
      if (!isVisible(el)) return false;
      // Avoid nested focusable buttons inside poster cards stealing card focus
      if (el.matches('.btn') && el.closest('.poster-card')) return false;
      return true;
    });
    return list;
  }

  function setFocus(el, { scroll = true, nativeFocus = false } = {}) {
    if (!el || !isVisible(el)) return false;
    if (focusedEl && focusedEl !== el) {
      focusedEl.classList.remove('tv-focused');
    }
    focusedEl = el;
    el.classList.add('tv-focused');

    const sidebar = document.getElementById('tv-sidebar');
    if (sidebar) {
      sidebar.classList.toggle('is-expanded', Boolean(el.closest('#tv-sidebar')));
    }

    if (nativeFocus || el.matches('input, textarea, select')) {
      try { el.focus({ preventScroll: true }); } catch {}
    } else if (document.activeElement && document.activeElement !== document.body && document.activeElement.matches('input, textarea, select')) {
      try { document.activeElement.blur(); } catch {}
    }

    if (scroll) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      } catch {
        try { el.scrollIntoView(false); } catch {}
      }
    }
    return true;
  }

  function ensureValidFocus() {
    const scope = getActiveScope();
    if (scope.kind === 'player') {
      document.body.classList.add('player-active');
      return scope;
    }
    document.body.classList.remove('player-active');

    if (focusedEl && isVisible(focusedEl) && scope.root.contains(focusedEl)) {
      return scope;
    }

    const candidates = getFocusablesIn(scope.root);
    if (!candidates.length) return scope;

    // Smart default focus per scope
    let preferred = null;
    if (scope.kind === 'main') {
      preferred =
        document.querySelector('.hero-actions .btn-white') ||
        document.querySelector('.hero-actions .btn-primary') ||
        document.querySelector('.poster-card') ||
        document.querySelector('.tv-nav-item.active') ||
        candidates[0];
    } else if (scope.id === 'auth-modal') {
      preferred = scope.root.querySelector('.auth-panel:not([hidden]) input, .auth-panel:not([hidden]) .btn-primary') || candidates[0];
    } else if (scope.id === 'detail-modal') {
      preferred = scope.root.querySelector('[data-play-id], .episode-row, .btn-white') || candidates[0];
    } else if (scope.id === 'search-overlay') {
      preferred = scope.root.querySelector('#search-input') || candidates[0];
    } else {
      preferred = candidates.find((c) => !c.classList.contains('modal-close-btn')) || candidates[0];
    }
    setFocus(preferred, { scroll: true, nativeFocus: preferred && preferred.matches('input') });
    return scope;
  }

  // Spatial 2D D-Pad candidate finder (like Android Leanback & Netflix TV!)
  function moveSpatial(dir) {
    const scope = ensureValidFocus();
    if (scope.kind === 'player') {
      handlePlayerRemote(dir);
      return;
    }

    const list = getFocusablesIn(scope.root);
    if (!list.length) return;
    if (!focusedEl || !list.includes(focusedEl)) {
      setFocus(list[0]);
      return;
    }

    // Special intuitive transition: Left from leftmost main content -> Left TV Sidebar!
    const inSidebar = Boolean(focusedEl.closest('#tv-sidebar'));
    const curRect = focusedEl.getBoundingClientRect();
    const cx = curRect.left + curRect.width / 2;
    const cy = curRect.top + curRect.height / 2;

    let best = null;
    let bestScore = Infinity;

    for (const cand of list) {
      if (cand === focusedEl) continue;
      // Keep sidebar navigation strictly vertical when going up/down inside sidebar
      if (inSidebar && (dir === 'up' || dir === 'down') && !cand.closest('#tv-sidebar')) continue;
      if (inSidebar && dir === 'right' && cand.closest('#tv-sidebar')) continue;

      const r = cand.getBoundingClientRect();
      const tx = r.left + r.width / 2;
      const ty = r.top + r.height / 2;
      const dx = tx - cx;
      const dy = ty - cy;

      let primary = 0;
      let ortho = 0;
      if (dir === 'right') {
        if (dx <= 10) continue;
        primary = dx;
        ortho = Math.abs(dy);
      } else if (dir === 'left') {
        if (dx >= -10) continue;
        primary = -dx;
        ortho = Math.abs(dy);
      } else if (dir === 'down') {
        if (dy <= 10) continue;
        primary = dy;
        ortho = Math.abs(dx);
      } else if (dir === 'up') {
        if (dy >= -10) continue;
        primary = -dy;
        ortho = Math.abs(dx);
      }

      // Favor staying inside the same horizontal row on left/right, and nearest column on up/down
      const orthoWeight = (dir === 'left' || dir === 'right') ? 3.2 : 1.9;
      const score = primary + ortho * orthoWeight;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) {
      setFocus(best, { scroll: true });
    } else if (!inSidebar && dir === 'left' && scope.kind === 'main') {
      const activeNav = document.querySelector('.tv-nav-item.active') || document.querySelector('.tv-nav-item');
      if (activeNav) setFocus(activeNav, { scroll: false });
    }
  }

  function handlePlayerRemote(action) {
    const video = document.getElementById('player-video');
    const playBtn = document.getElementById('btn-play-pause');
    const stage = document.getElementById('player-stage');
    const player = document.getElementById('video-player-overlay');
    const menuAudio = document.getElementById('menu-player-audio');
    const menuQuality = document.getElementById('menu-player-quality');
    const popoverOpen = Boolean((menuAudio && !menuAudio.hidden) || (menuQuality && !menuQuality.hidden));

    if (stage) {
      stage.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    }

    if (action === 'playpause') {
      if (playBtn) playBtn.click();
      else if (video) { if (video.paused) video.play().catch(() => {}); else video.pause(); }
      return;
    }
    if (action === 'play' && video) { video.play().catch(() => {}); return; }
    if (action === 'pause' && video) { video.pause(); return; }
    if (action === 'ff') {
      document.getElementById('btn-forward-10')?.click();
      return;
    }
    if (action === 'rw') {
      document.getElementById('btn-rewind-10')?.click();
      return;
    }

    // If a player popover (Audio/Subtitles or Quality) is open, navigate inside it cleanly!
    if (popoverOpen) {
      const popRoot = (menuAudio && !menuAudio.hidden) ? menuAudio : menuQuality;
      const items = [...popRoot.querySelectorAll('.player-opt, .player-mini-btn')].filter(isVisible);
      if (items.length) {
        const curIdx = items.indexOf(focusedEl);
        if (action === 'down' || action === 'right') {
          setFocus(items[(curIdx + 1 + items.length) % items.length], { scroll: false });
          return;
        }
        if (action === 'up' || action === 'left') {
          setFocus(items[(curIdx - 1 + items.length) % items.length], { scroll: false });
          return;
        }
      }
      return;
    }

    const hudButtons = [
      document.getElementById('btn-play-pause'),
      document.getElementById('btn-rewind-10'),
      document.getElementById('btn-forward-10'),
      document.getElementById('btn-player-sub-toggle'),
      document.getElementById('btn-player-audio'),
      document.getElementById('btn-player-episodes'),
      document.getElementById('btn-player-quality')
    ].filter((b) => b && isVisible(b));

    const backBtn = document.getElementById('btn-player-back');
    const isHudFocused = Boolean(focusedEl && player && player.contains(focusedEl) && (hudButtons.includes(focusedEl) || focusedEl === backBtn));

    // Pressing DOWN opens/focuses the bottom bar directly on "💬 Legenda: ON/OFF" for effortless 1-tap toggle!
    if (action === 'down') {
      const subToggle = document.getElementById('btn-player-sub-toggle');
      const target = (subToggle && isVisible(subToggle)) ? subToggle : hudButtons[0];
      if (target) setFocus(target, { scroll: false });
      return;
    }

    // Pressing UP moves from bottom HUD to Back button (or clears focus so Left/Right seek directly)
    if (action === 'up') {
      if (focusedEl && hudButtons.includes(focusedEl) && backBtn && isVisible(backBtn)) {
        setFocus(backBtn, { scroll: false });
      } else if (focusedEl) {
        focusedEl.classList.remove('tv-focused');
        focusedEl = null;
      } else if (backBtn && isVisible(backBtn)) {
        setFocus(backBtn, { scroll: false });
      }
      return;
    }

    // LEFT / RIGHT: navigate between HUD buttons if HUD is focused; otherwise seek -10s / +10s!
    if (action === 'right') {
      if (isHudFocused && hudButtons.includes(focusedEl)) {
        const idx = hudButtons.indexOf(focusedEl);
        setFocus(hudButtons[(idx + 1) % hudButtons.length], { scroll: false });
      } else {
        document.getElementById('btn-forward-10')?.click();
      }
      return;
    }
    if (action === 'left') {
      if (isHudFocused && hudButtons.includes(focusedEl)) {
        const idx = hudButtons.indexOf(focusedEl);
        setFocus(hudButtons[(idx - 1 + hudButtons.length) % hudButtons.length], { scroll: false });
      } else {
        document.getElementById('btn-rewind-10')?.click();
      }
      return;
    }

    if (action === 'ok') {
      if (playBtn) playBtn.click();
      else if (video) { if (video.paused) video.play().catch(() => {}); else video.pause(); }
    }
  }

  function activateFocused() {
    const scope = ensureValidFocus();
    if (scope.kind === 'player') {
      if (focusedEl && isVisible(focusedEl) && scope.root.contains(focusedEl) && focusedEl.matches('button')) {
        focusedEl.click();
      } else {
        handlePlayerRemote('ok');
      }
      return;
    }
    if (!focusedEl || !isVisible(focusedEl)) return;

    if (focusedEl.matches('input[type="checkbox"]')) {
      focusedEl.checked = !focusedEl.checked;
      focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (focusedEl.matches('input, textarea, select')) {
      focusedEl.focus();
      focusedEl.click();
      return;
    }
    focusedEl.click();
    setTimeout(() => ensureValidFocus(), 140);
  }

  function handleBack() {
    const scope = getActiveScope();

    if (scope.kind === 'player') {
      const menuAudio = document.getElementById('menu-player-audio');
      const menuQuality = document.getElementById('menu-player-quality');
      if (menuAudio && !menuAudio.hidden) { menuAudio.hidden = true; return true; }
      if (menuQuality && !menuQuality.hidden) { menuQuality.hidden = true; return true; }
      const backBtn = document.getElementById('btn-player-back');
      if (backBtn) backBtn.click();
      else window.CineFluxPlayer?.close?.();
      document.body.classList.remove('player-active');
      setTimeout(() => ensureValidFocus(), 160);
      return true;
    }

    if (scope.kind === 'modal') {
      const closeBtn = scope.root.querySelector('.modal-close-btn, #btn-close-search, #btn-close-profile-gate');
      if (closeBtn) closeBtn.click();
      else scope.root.hidden = true;
      setTimeout(() => ensureValidFocus(), 140);
      return true;
    }

    // Main view: if focus is in content, pull focus back to Left Sidebar first
    if (focusedEl && !focusedEl.closest('#tv-sidebar')) {
      const activeNav = document.querySelector('.tv-nav-item.active') || document.querySelector('.tv-nav-item');
      if (activeNav) {
        setFocus(activeNav, { scroll: false });
        return true;
      }
    }

    // Double-Back exit confirmation on Android TV APK
    const now = Date.now();
    if (now - lastBackPress < 2200) {
      if (window.CineFluxTvNative && typeof window.CineFluxTvNative.exitApp === 'function') {
        window.CineFluxTvNative.exitApp();
      }
      return false;
    }
    lastBackPress = now;
    window.CineFluxToast?.('Pressione VOLTAR novamente para sair do CINEFLUX TV');
    return true;
  }

  function onRemoteKey(keyName) {
    switch (String(keyName || '').toLowerCase()) {
      case 'up': moveSpatial('up'); break;
      case 'down': moveSpatial('down'); break;
      case 'left': moveSpatial('left'); break;
      case 'right': moveSpatial('right'); break;
      case 'ok':
      case 'enter': activateFocused(); break;
      case 'back': handleBack(); break;
      case 'playpause': handlePlayerRemote('playpause'); break;
      case 'play': handlePlayerRemote('play'); break;
      case 'pause': handlePlayerRemote('pause'); break;
      case 'ff': handlePlayerRemote('ff'); break;
      case 'rw': handlePlayerRemote('rw'); break;
    }
  }

  function bindGlobalKeys() {
    document.addEventListener('keydown', (e) => {
      const key = e.key;
      const code = e.keyCode || e.which || 0;
      const inTextInput =
        document.activeElement &&
        document.activeElement.matches('input:not([type="checkbox"]):not([type="radio"]), textarea');

      // Samsung Tizen Back (10009), LG webOS Back (461), BrowserBack, Escape
      if (key === 'Escape' || key === 'BrowserBack' || key === 'GoBack' || code === 10009 || code === 461) {
        e.preventDefault();
        e.stopPropagation();
        handleBack();
        return;
      }
      if (key === 'Backspace' && !inTextInput) {
        e.preventDefault();
        handleBack();
        return;
      }

      // Media remote buttons (Samsung/LG/Android TV)
      if (key === 'MediaPlayPause' || code === 179 || code === 10252) {
        e.preventDefault(); handlePlayerRemote('playpause'); return;
      }
      if (key === 'MediaPlay' || code === 415) {
        e.preventDefault(); handlePlayerRemote('play'); return;
      }
      if (key === 'MediaPause' || code === 19) {
        e.preventDefault(); handlePlayerRemote('pause'); return;
      }
      if (key === 'MediaFastForward' || code === 417) {
        e.preventDefault(); handlePlayerRemote('ff'); return;
      }
      if (key === 'MediaRewind' || code === 412) {
        e.preventDefault(); handlePlayerRemote('rw'); return;
      }

      // Allow Left/Right cursor editing inside text inputs, while Up/Down exits the input cleanly!
      if (inTextInput && (key === 'ArrowLeft' || key === 'ArrowRight')) return;

      if (key === 'ArrowUp') { e.preventDefault(); moveSpatial('up'); return; }
      if (key === 'ArrowDown') { e.preventDefault(); moveSpatial('down'); return; }
      if (key === 'ArrowLeft') { e.preventDefault(); moveSpatial('left'); return; }
      if (key === 'ArrowRight') { e.preventDefault(); moveSpatial('right'); return; }

      if (key === 'Enter') {
        if (inTextInput) {
          // Submit form or move down smoothly when pressing OK/Enter in a TV input
          const form = document.activeElement.closest('form');
          const inputs = form ? [...form.querySelectorAll('input:not([type="hidden"]):not([disabled])')].filter(isVisible) : [];
          const idx = inputs.indexOf(document.activeElement);
          if (idx >= 0 && idx < inputs.length - 1) {
            e.preventDefault();
            setFocus(inputs[idx + 1], { nativeFocus: true });
          }
          return;
        }
        e.preventDefault();
        activateFocused();
      }
    }, true);

    // Sync TV focus ring when using LG Magic Remote pointer or mouse
    document.addEventListener('mouseover', (e) => {
      const target = e.target.closest(FOCUSABLE_SELECTOR);
      if (target && isVisible(target) && !target.closest('#video-player-overlay')) {
        setFocus(target, { scroll: false });
      }
    }, { passive: true });
  }

  function syncSidebarAccountLabel() {
    const label = document.getElementById('tv-nav-account-label');
    const pill = document.getElementById('tv-trial-pill');
    const status = window.CineFluxBilling?.getStatus?.();
    const user = window.CineFluxAuth?.getCurrentUser?.();

    if (label) {
      if (!user) label.textContent = 'Entrar / CPF';
      else if (!user.cpfHash) label.textContent = 'Informar CPF';
      else label.textContent = user.name.split(' ')[0] || 'Minha Conta';
    }
    if (pill && status) {
      if (status.mode === 'subscribed') pill.textContent = '👑 VIP';
      else if (status.mode === 'trial') pill.textContent = `🎁 ${status.daysLeft}d`;
      else if (status.mode === 'expired') pill.textContent = '🔒 Mensal';
      else pill.textContent = '🎁 7d CPF';
    }
  }

  function initTvShell() {
    const splash = document.getElementById('tv-splash');
    if (splash) setTimeout(() => splash.classList.add('hide'), 520);

    // Left TV Sidebar actions
    document.querySelectorAll('.tv-nav-item[data-tv-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nav = btn.dataset.tvNav;
        document.querySelectorAll('.tv-nav-item[data-tv-nav]').forEach((b) => b.classList.toggle('active', b === btn));
        // Trigger the core app view switcher cleanly
        const mainBtn = document.querySelector(`.main-nav .nav-link[data-nav="${nav}"]`);
        if (mainBtn) mainBtn.click();
        setTimeout(() => {
          const first = document.querySelector('.hero-actions .btn-white, .browse-grid .poster-card, .poster-card');
          if (first) setFocus(first, { scroll: true });
        }, 160);
      });
    });

    document.getElementById('tv-btn-search')?.addEventListener('click', () => {
      document.getElementById('btn-open-search')?.click();
      setTimeout(() => {
        const inp = document.getElementById('search-input');
        if (inp) setFocus(inp, { nativeFocus: true });
      }, 120);
    });

    document.getElementById('tv-btn-qr')?.addEventListener('click', () => {
      window.CineFluxTvLogin?.openTvQrModal({ reason: 'manual' });
      setTimeout(() => ensureValidFocus(), 140);
    });

    document.getElementById('tv-btn-account')?.addEventListener('click', () => {
      const user = window.CineFluxAuth?.getCurrentUser?.();
      if (!user) {
        if (window.CineFluxTvLogin) {
          window.CineFluxTvLogin.openTvQrModal({ reason: 'manual' });
        } else {
          window.CineFluxAuth?.openModal('register', 'email');
        }
      } else if (!user.cpfHash) {
        window.CineFluxAuth?.openCpfLinkModal();
      } else {
        window.CineFluxAuth?.openAccountModal();
      }
      setTimeout(() => ensureValidFocus(), 140);
    });

    document.getElementById('tv-btn-billing')?.addEventListener('click', () => {
      window.CineFluxBilling?.openModal();
      setTimeout(() => ensureValidFocus(), 140);
    });

    document.getElementById('tv-btn-refresh')?.addEventListener('click', () => {
      window.CineFluxToast?.('🔄 Atualizando catálogo ao vivo...');
      window.location.reload();
    });

    // Keep TV focus valid whenever modals open/close or remote sync refreshes catalog
    const observer = new MutationObserver(() => {
      syncSidebarAccountLabel();
      const player = document.getElementById('video-player-overlay');
      document.body.classList.toggle('player-active', Boolean(player && !player.hidden));
    });
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['hidden'] });

    window.addEventListener('cineflux:remote-sync', () => {
      syncSidebarAccountLabel();
    });

    bindGlobalKeys();
    setTimeout(() => {
      syncSidebarAccountLabel();
      ensureValidFocus();
    }, 550);
  }

  document.addEventListener('DOMContentLoaded', initTvShell);

  return {
    onRemoteKey,
    handleBack,
    ensureValidFocus,
    syncSidebarAccountLabel
  };
})();
