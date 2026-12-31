/**
 * CINEFLUX — Owner-Only Admin Command Center (`js/admin.js`)
 * Access via:
 *  - Secret keyboard shortcut: Ctrl + Shift + A
 *  - Secret 5x rapid click on the CINEFLUX logo
 *  - URL hash: #admin
 *  - Discreet lock icon in the footer
 *
 * Security:
 *  - First-time Owner Setup lets ONLY the owner define Master Admin Login + Master Password
 *  - Stored using SHA-256 hash (Web Crypto API with deterministic fallback for file://)
 *  - Brute-force lockout (30s after 3 failed attempts) + Access Audit Log
 *  - Optional "Admin-Only Upload Mode" hides public "+ Adicionar" buttons for visitors
 */
window.CineFluxAdmin = (function () {
  const ADMIN_VAULT_KEY = 'cineflux_admin_vault_v1';
  const ADMIN_CONFIG_KEY = 'cineflux_admin_config_v1';
  const ADMIN_LOG_KEY = 'cineflux_admin_audit_v1';
  const ADMIN_SESSION_KEY = 'cineflux_admin_session_v1';

  const state = {
    vault: null, // { ownerName, adminLogin, passwordHash, createdAt }
    config: {
      adminOnlyUpload: false,
      requireMobileInstall: false,
      appUpdateAlert: {
        active: false,
        version: '2.1.0',
        message: '📺 Tela horizontal automática · ⭐ Nota IMDb e sinopse automática · 🎬 Conversor MP4 leve · 🕶️ Anonimato extremo',
        mandatory: false,
        issuedAt: 0
      },
      hiddenIds: [],
      deletedIds: [],
      overrides: {} // { [id]: { featured?: boolean, isNew?: boolean } }
    },
    auditLog: [],
    isUnlocked: false,
    failedAttempts: 0,
    lockedUntil: 0,
    activeTab: 'overview',
    catalogSearch: '',
    logoClicks: 0,
    logoClickTimer: null,
    callbacks: {}
  };

  const dom = {};

  function cacheDom() {
    // Login / First-Time Setup Modal
    dom.loginModal = document.getElementById('admin-login-modal');
    dom.btnCloseLogin = document.getElementById('btn-close-admin-login');
    dom.setupPanel = document.getElementById('admin-setup-panel');
    dom.authPanel = document.getElementById('admin-auth-panel');

    dom.formSetup = document.getElementById('form-admin-setup');
    dom.setupOwner = document.getElementById('admin-setup-owner');
    dom.setupLogin = document.getElementById('admin-setup-login');
    dom.setupPass = document.getElementById('admin-setup-pass');
    dom.setupPass2 = document.getElementById('admin-setup-pass2');
    dom.setupError = document.getElementById('admin-setup-error');

    dom.formAuth = document.getElementById('form-admin-auth');
    dom.authLogin = document.getElementById('admin-auth-login');
    dom.authPass = document.getElementById('admin-auth-pass');
    dom.authError = document.getElementById('admin-auth-error');
    dom.authOwnerHint = document.getElementById('admin-auth-owner-hint');

    // Full-Screen Admin Dashboard
    dom.dashboard = document.getElementById('admin-dashboard');
    dom.ownerBadge = document.getElementById('admin-owner-badge');
    dom.navBtns = document.querySelectorAll('[data-admin-tab]');
    dom.content = document.getElementById('admin-main-content');
    dom.btnLockExit = document.getElementById('btn-admin-lock-exit');
    dom.btnBrowseAsAdmin = document.getElementById('btn-admin-browse-site');
    dom.btnQuickAdd = document.getElementById('btn-admin-quick-add');

    // Floating Admin Active Bar (when browsing storefront as unlocked Admin)
    dom.adminBar = document.getElementById('admin-active-bar');
    dom.btnBarOpenPanel = document.getElementById('btn-bar-open-admin');
    dom.btnBarLock = document.getElementById('btn-bar-lock-admin');
  }

  /* ========================================================================
     CRYPTO HASHING (SHA-256 with safe fallback for file://)
     ======================================================================== */
  async function hashSecret(str) {
    const salted = `CINEFLUX_OWNER_SALT_2026::${str}`;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const bytes = new TextEncoder().encode(salted);
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch {}
    }
    // Deterministic 64-bit fallback if running under non-secure file:// context
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < salted.length; i++) {
      const ch = salted.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
  }

  /* ========================================================================
     STORAGE & AUDIT LOG
     ======================================================================== */
  function loadStorage() {
    try {
      state.vault = JSON.parse(localStorage.getItem(ADMIN_VAULT_KEY) || 'null');
    } catch { state.vault = null; }

    try {
      const cfg = JSON.parse(localStorage.getItem(ADMIN_CONFIG_KEY) || 'null');
      if (cfg) {
        state.config = {
          adminOnlyUpload: Boolean(cfg.adminOnlyUpload),
          requireMobileInstall: Boolean(cfg.requireMobileInstall),
          appUpdateAlert: cfg.appUpdateAlert || state.config.appUpdateAlert,
          hiddenIds: Array.isArray(cfg.hiddenIds) ? cfg.hiddenIds : [],
          deletedIds: Array.isArray(cfg.deletedIds) ? cfg.deletedIds : [],
          overrides: cfg.overrides || {}
        };
      }
    } catch {}

    try {
      const logs = JSON.parse(localStorage.getItem(ADMIN_LOG_KEY) || '[]');
      state.auditLog = Array.isArray(logs) ? logs : [];
    } catch { state.auditLog = []; }
  }

  function saveVault() { try { localStorage.setItem(ADMIN_VAULT_KEY, JSON.stringify(state.vault)); } catch {} }
  function saveConfig() { try { localStorage.setItem(ADMIN_CONFIG_KEY, JSON.stringify(state.config)); } catch {} }
  function saveLog() { try { localStorage.setItem(ADMIN_LOG_KEY, JSON.stringify(state.auditLog.slice(0, 40))); } catch {} }

  function recordAudit(action, ok = true) {
    state.auditLog.unshift({
      time: new Date().toLocaleString('pt-BR'),
      action,
      ok
    });
    saveLog();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ========================================================================
     PUBLIC UPLOAD VISIBILITY CONTROL ("Somente Admin pode postar")
     ======================================================================== */
  function applyAdminOnlyUploadUI() {
    const restricted = Boolean(state.config.adminOnlyUpload);
    ['btn-nav-add-media', 'btn-mobile-add-media', 'btn-popover-studio', 'btn-browse-add-media', 'footer-open-studio'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = restricted;
    });
  }

  /* ========================================================================
     OPEN / CLOSE OWNER VAULT GATE & DASHBOARD
     ======================================================================== */
  function openEntryGate() {
    if (!dom.loginModal) cacheDom();
    if (state.isUnlocked) {
      openDashboard();
      return;
    }

    const hasVault = Boolean(state.vault && state.vault.passwordHash);
    dom.setupPanel.hidden = hasVault;
    dom.authPanel.hidden = !hasVault;
    dom.setupError.hidden = true;
    dom.authError.hidden = true;

    if (hasVault) {
      dom.formAuth.reset();
      dom.authLogin.value = state.vault.adminLogin || '';
      dom.authOwnerHint.textContent = `Acesso exclusivo do proprietário: ${state.vault.ownerName}`;
      setTimeout(() => dom.authPass.focus(), 40);
    } else {
      dom.formSetup.reset();
      dom.setupOwner.value = 'Administrador';
      dom.setupLogin.value = 'admin@cineflux.com';
      setTimeout(() => dom.setupPass.focus(), 40);
    }

    dom.loginModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeLoginModal() {
    if (dom.loginModal) dom.loginModal.hidden = true;
    syncBodyScroll();
  }

  function saveAdminSession(mode) {
    try {
      if (!state.isUnlocked) {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      } else {
        sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({
          unlocked: true,
          mode: mode || (dom.dashboard && !dom.dashboard.hidden ? 'dashboard' : 'browse'),
          tab: state.activeTab || 'overview'
        }));
      }
    } catch {}
  }

  function openDashboard() {
    if (!state.isUnlocked) {
      openEntryGate();
      return;
    }
    dom.loginModal.hidden = true;
    if (dom.adminBar) dom.adminBar.hidden = true;
    dom.ownerBadge.textContent = `👑 ${state.vault ? state.vault.ownerName : 'Administrador'}`;
    dom.dashboard.hidden = false;
    document.body.classList.add('no-scroll');
    saveAdminSession('dashboard');
    setTab(state.activeTab || 'overview');
  }

  function browseSiteAsAdmin() {
    if (!state.isUnlocked) return;
    if (dom.dashboard) dom.dashboard.hidden = true;
    if (dom.adminBar) dom.adminBar.hidden = false;
    saveAdminSession('browse');
    syncBodyScroll();
    state.callbacks.onAdminCatalogMutated?.();
    window.CineFluxToast?.('👑 Modo Administrador ativo na vitrine — você pode deletar qualquer filme!');
  }

  function lockAndCloseDashboard() {
    state.isUnlocked = false;
    saveAdminSession(null);
    if (dom.dashboard) dom.dashboard.hidden = true;
    if (dom.adminBar) dom.adminBar.hidden = true;
    if (window.location.hash === '#admin') {
      try { window.history.replaceState(null, '', '#inicio'); } catch {}
    }
    recordAudit('Sessão do Painel Admin trancada manualmente', true);
    syncBodyScroll();
    state.callbacks.onAdminCatalogMutated?.();
    window.CineFluxToast?.('🔒 Painel Administrativo trancado.');
  }

  function deleteAnyTitleByAdmin(id, titleHint = '') {
    if (!state.isUnlocked) {
      window.CineFluxToast?.('Ação restrita: desbloqueie o Painel Administrativo primeiro.');
      return false;
    }
    const rawCatalog = state.callbacks.getAllRawCatalog ? state.callbacks.getAllRawCatalog() : [];
    const target = rawCatalog.find((x) => x.id === id);
    const label = titleHint || (target ? target.title : id);

    // If it's a custom user-posted title, permanently delete from custom titles storage (+ free uploaded MP4 & Backblaze B2!)
    let wasCustom = Boolean(target && target.isCustom);
    const mediaUrlsToDelete = new Set();
    const collectMedia = (obj) => {
      if (!obj) return;
      if (obj.videoUrl && (String(obj.videoUrl).startsWith('/media/vid-') || String(obj.videoUrl).startsWith('/api/cloud-video?key='))) {
        mediaUrlsToDelete.add(obj.videoUrl);
      }
      if (Array.isArray(obj.seasons)) {
        obj.seasons.forEach((s) => (s.episodes || []).forEach((ep) => {
          if (ep && ep.videoUrl && (String(ep.videoUrl).startsWith('/media/vid-') || String(ep.videoUrl).startsWith('/api/cloud-video?key='))) {
            mediaUrlsToDelete.add(ep.videoUrl);
          }
        }));
      }
    };
    collectMedia(target);
    try {
      const custom = JSON.parse(localStorage.getItem('cineflux_custom_titles_v1') || '[]');
      const foundCustom = custom.find((x) => x.id === id);
      if (foundCustom) {
        wasCustom = true;
        collectMedia(foundCustom);
        localStorage.setItem('cineflux_custom_titles_v1', JSON.stringify(custom.filter((x) => x.id !== id)));
      }
    } catch {}
    mediaUrlsToDelete.forEach((mediaUrl) => {
      fetch('/api/delete-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mediaUrl })
      }).catch(() => {});
    });

    // If base/TMDB title (or an Admin-edited override of a base title), also add to deletedIds so it stays deleted
    const isBaseCatalogItem = Boolean(
      (target && target.replacesBaseId) ||
      (window.CINEFLUX_DATA && Array.isArray(window.CINEFLUX_DATA.catalog) && window.CINEFLUX_DATA.catalog.some((x) => x.id === id))
    );
    if ((!wasCustom || isBaseCatalogItem) && !state.config.deletedIds.includes(id)) {
      state.config.deletedIds.push(id);
      state.config.hiddenIds = state.config.hiddenIds.filter((x) => x !== id);
      saveConfig();
    }

    recordAudit(`Deletou "${label}" via controle total do Administrador`, true);
    state.callbacks.onAdminTitleDeleted?.(id);
    if (wasCustom) {
      state.callbacks.onAdminForceReloadCustom?.();
    } else {
      state.callbacks.onAdminCatalogMutated?.();
    }
    window.CineFluxToast?.(`🗑 "${label}" deletado da plataforma pelo Administrador.`);
    return true;
  }

  function restoreDeletedBaseTitle(id) {
    if (!state.isUnlocked) return;
    state.config.deletedIds = state.config.deletedIds.filter((x) => x !== id);
    saveConfig();
    recordAudit(`Restaurou título (${id}) da lixeira do Admin`, true);
    state.callbacks.onAdminCatalogMutated?.();
    window.CineFluxToast?.('♻ Título restaurado para o catálogo!');
  }

  function syncBodyScroll() {
    const anyOpen =
      (dom.loginModal && !dom.loginModal.hidden) ||
      (dom.dashboard && !dom.dashboard.hidden) ||
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) ||
      (window.CineFluxStudio && window.CineFluxStudio.isModalOpen()) ||
      (window.CineFluxBilling && window.CineFluxBilling.isModalOpen()) ||
      (window.CineFluxFeatures && window.CineFluxFeatures.isModalOpen()) ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  /* ========================================================================
     READ LIVE PLATFORM METRICS FROM ALL MODULES
     ======================================================================== */
  function readPlatformSnapshot() {
    let accounts = [];
    try { accounts = JSON.parse(localStorage.getItem('cineflux_accounts_v1') || '[]'); } catch {}

    let billing = {};
    try { billing = JSON.parse(localStorage.getItem('cineflux_billing_v1') || '{}'); } catch {}

    let reports = [];
    try { reports = JSON.parse(localStorage.getItem('cineflux_reports_v1') || '[]'); } catch {}

    let commentsObj = {};
    try { commentsObj = JSON.parse(localStorage.getItem('cineflux_comments_v1') || '{}'); } catch {}

    let customTitles = [];
    try { customTitles = JSON.parse(localStorage.getItem('cineflux_custom_titles_v1') || '[]'); } catch {}

    const fullCatalog = state.callbacks.getAllRawCatalog ? state.callbacks.getAllRawCatalog() : [];
    const allComments = [];
    Object.entries(commentsObj).forEach(([itemId, arr]) => {
      (arr || []).forEach((c) => allComments.push({ ...c, itemId }));
    });

    const invoices = Array.isArray(billing.invoices) ? billing.invoices : [];
    const activeSub = billing.subscription && billing.subscription.active ? billing.subscription : null;
    const estRevenue = invoices.reduce((sum, inv) => {
      const n = parseFloat(String(inv.amount || '0').replace(/[^\d,]/g, '').replace(',', '.')) || 0;
      return sum + n;
    }, 0);

    return {
      accounts,
      billing,
      invoices,
      activeSub,
      estRevenue,
      reports,
      openReports: reports.filter((r) => !r.resolved),
      commentsObj,
      allComments,
      customTitles,
      fullCatalog
    };
  }

  /* ========================================================================
     DASHBOARD TAB RENDERERS (6 FULL MANAGEMENT TABS)
     ======================================================================== */
  function setTab(tab) {
    state.activeTab = tab;
    dom.navBtns.forEach((b) => b.classList.toggle('active', b.dataset.adminTab === tab));
    saveAdminSession('dashboard');
    renderActiveTab();
  }

  function renderActiveTab() {
    if (!dom.content) return;
    const snap = readPlatformSnapshot();
    if (state.activeTab === 'overview') renderOverviewTab(snap);
    else if (state.activeTab === 'catalog') renderCatalogTab(snap);
    else if (state.activeTab === 'accounts') renderAccountsTab(snap);
    else if (state.activeTab === 'finance') renderFinanceTab(snap);
    else if (state.activeTab === 'moderation') renderModerationTab(snap);
    else if (state.activeTab === 'security') renderSecurityTab(snap);
  }

  function renderOverviewTab(snap) {
    const revStr = snap.estRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const billingStatus = window.CineFluxBilling ? window.CineFluxBilling.getStatus() : { mode: 'trial', daysLeft: 7 };
    const statusLabel = billingStatus.mode === 'subscribed'
      ? `VIP Ativo (${billingStatus.subscription.planName})`
      : billingStatus.mode === 'trial'
        ? `Trial (${billingStatus.daysLeft}d)`
        : 'Expirado';

    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">PAINEL DO PROPRIETÁRIO</span>
          <h2>Visão Geral da Plataforma</h2>
        </div>
        <div class="admin-head-actions">
          <button class="btn btn-primary btn-sm" data-adm-action="open-studio" type="button">+ Publicar Filme / Série</button>
          <button class="btn btn-glass btn-sm" data-adm-action="export-all" type="button">⬇ Backup Total (.JSON)</button>
        </div>
      </div>

      <div class="admin-kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Títulos no Catálogo</span>
          <strong class="kpi-value">${snap.fullCatalog.filter((x) => !state.config.deletedIds.includes(x.id)).length}</strong>
          <span class="kpi-sub">${snap.customTitles.length} adicionados · ${state.config.hiddenIds.length} ocultos · ${state.config.deletedIds.length} lixeira</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Contas Cadastradas</span>
          <strong class="kpi-value">${snap.accounts.length}</strong>
          <span class="kpi-sub">E-mail & Telefone verificados</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Receita Registrada</span>
          <strong class="kpi-value" style="color:#86efac;">${revStr}</strong>
          <span class="kpi-sub">${snap.invoices.length} pagamentos · ${statusLabel}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Relatos Pendentes</span>
          <strong class="kpi-value" style="color:${snap.openReports.length ? '#fca5a5' : '#86efac'};">${snap.openReports.length}</strong>
          <span class="kpi-sub">${snap.allComments.length} comentários publicados</span>
        </div>
      </div>

      <div class="admin-two-col">
        <div class="settings-card">
          <h3>Controles Rápidos do Dono</h3>
          <label class="checkbox-row">
            <input id="adm-quick-only-upload" type="checkbox" ${state.config.adminOnlyUpload ? 'checked' : ''}>
            <span><strong>Modo Plataforma Fechada:</strong> somente você (no Painel Admin) pode postar novos filmes (oculta o botão "+ Adicionar" dos visitantes).</span>
          </label>
          <label class="checkbox-row">
            <input id="adm-quick-require-install" type="checkbox" ${state.config.requireMobileInstall ? 'checked' : ''}>
            <span><strong>📲 Exigir App Instalado no Celular:</strong> bloqueia assistir pelo navegador do celular até a pessoa instalar o App CINEFLUX na tela inicial.</span>
          </label>
          <div class="tmdb-actions-row">
            <button class="btn btn-glass btn-sm" data-adm-jump="catalog" type="button">🎬 Gerenciar Catálogo</button>
            <button class="btn btn-glass btn-sm" data-adm-jump="finance" type="button">💰 Configurar PIX & Planos</button>
            <button class="btn btn-glass btn-sm" data-adm-jump="moderation" type="button">⚠ Moderar Relatos (${snap.openReports.length})</button>
          </div>

          <hr style="border:none; border-top:1px solid rgba(255,255,255,0.08); margin:12px 0;">
          <h4 style="font-size:0.86rem; margin:0 0 8px; color:#fde68a;">📢 Emitir Alerta de Atualização no App Celular</h4>
          <p class="settings-hint" style="margin-bottom:8px;">Quem estiver com o App antigo (v2.0.0) já recebe o aviso automático para atualizar para v2.1.0. Use abaixo para disparar um alerta manual em tempo real para <strong>todos</strong> os celulares conectados:</p>
          <div class="form-field" style="margin-bottom:8px;">
            <input id="adm-update-msg" type="text" class="text-input" value="${escapeHtml((state.config.appUpdateAlert && state.config.appUpdateAlert.message) || '📺 Tela horizontal automática · ⭐ Nota IMDb & Sinopse · 🎬 MP4 leve')}" placeholder="Novidades desta atualização...">
          </div>
          <label class="checkbox-row" style="margin-bottom:8px;">
            <input id="adm-update-mandatory" type="checkbox" ${(state.config.appUpdateAlert && state.config.appUpdateAlert.mandatory) ? 'checked' : ''}>
            <span>Exigir atualização obrigatória (oculta o botão "Depois" no alerta)</span>
          </label>
          <div class="tmdb-actions-row">
            <button id="btn-adm-emit-update" class="btn btn-primary btn-sm" type="button">📢 Emitir Alerta de Atualização Agora</button>
            ${(state.config.appUpdateAlert && state.config.appUpdateAlert.active) ? '<button id="btn-adm-clear-update" class="btn btn-ghost-sm" type="button">✕ Desativar Alerta</button>' : ''}
          </div>
        </div>

        <div class="settings-card">
          <h3>Últimos Acessos ao Painel</h3>
          <div id="adm-video-server-card" class="studio-server-info-strip" style="margin-top:0; margin-bottom:10px;">
            📡 Carregando status do Servidor de Vídeos &amp; Conversor MP4...
          </div>
          <div class="audit-mini-list">
            ${state.auditLog.slice(0, 5).map((log) => `
              <div class="audit-row">
                <span class="audit-dot ${log.ok ? 'ok' : 'fail'}"></span>
                <span>${escapeHtml(log.action)}</span>
                <small>${log.time}</small>
              </div>
            `).join('') || '<p class="settings-hint">Nenhum evento registrado.</p>'}
          </div>
        </div>
      </div>
    `;

    document.getElementById('adm-quick-only-upload')?.addEventListener('change', (e) => {
      state.config.adminOnlyUpload = e.target.checked;
      saveConfig();
      applyAdminOnlyUploadUI();
      recordAudit(e.target.checked ? 'Ativou Modo Somente Admin Posta Filmes' : 'Liberou postagem pública de filmes');
      window.CineFluxToast?.(e.target.checked ? '🔒 Botão "+ Adicionar" ocultado dos visitantes.' : 'Botão "+ Adicionar" visível na navbar.');
    });

    document.getElementById('adm-quick-require-install')?.addEventListener('change', (e) => {
      state.config.requireMobileInstall = e.target.checked;
      saveConfig();
      recordAudit(e.target.checked ? 'Ativou instalação obrigatória do App no celular' : 'Deixou instalação do App opcional');
      window.CineFluxToast?.(e.target.checked ? '📲 Celulares agora precisam instalar o App para assistir.' : 'Instalação no celular definida como opcional.');
    });

    document.getElementById('btn-adm-emit-update')?.addEventListener('click', () => {
      const msg = (document.getElementById('adm-update-msg')?.value || '').trim() || 'Nova versão CINEFLUX v2.1.0 disponível com tela horizontal automática e IMDb!';
      const mandatory = Boolean(document.getElementById('adm-update-mandatory')?.checked);
      state.config.appUpdateAlert = {
        active: true,
        version: '2.1.0',
        message: msg,
        mandatory,
        issuedAt: Date.now()
      };
      saveConfig();
      recordAudit(`Emitiu alerta de atualização v2.1.0${mandatory ? ' (obrigatório)' : ''}`);
      window.CineFluxToast?.('📢 Alerta de atualização enviado em tempo real para todos os celulares!');
      renderActiveTab();
    });

    document.getElementById('btn-adm-clear-update')?.addEventListener('click', () => {
      state.config.appUpdateAlert = {
        ...(state.config.appUpdateAlert || {}),
        active: false
      };
      saveConfig();
      recordAudit('Desativou alerta manual de atualização do App');
      window.CineFluxToast?.('Alerta manual de atualização desativado.');
      renderActiveTab();
    });

    // Populate live Video Server & FFmpeg MP4 Converter status card
    const vsCard = document.getElementById('adm-video-server-card');
    if (vsCard && window.location.protocol.startsWith('http') && window.location.hostname !== 'cineflux.local') {
      fetch('/api/network', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((net) => {
        if (!net || !net.videoServer) return;
        const vs = net.videoServer;
        const ff = vs.ffmpegAvailable ? '🟢 Conversor MP4 H.264 Ativo' : '🟡 Sem FFmpeg';
        const hostDesc = vs.storageMode === 'render-cloud-temp'
          ? 'Nuvem Render (/media · disco temporário no plano grátis)'
          : `Seu PC Local (${vs.mediaFolder})`;
        vsCard.innerHTML = `📡 <strong>${ff}</strong><br>Servidor de Vídeos: <strong>${escapeHtml(hostDesc)}</strong> · ${vs.storedVideosCount} MP4 salvos (${vs.storedVideosMB} MB)`;
      }).catch(() => {});
    }
  }

  function renderCatalogTab(snap) {
    const q = state.catalogSearch.trim().toLowerCase();
    const activeItems = snap.fullCatalog.filter((item) => !state.config.deletedIds.includes(item.id));
    const deletedBaseItems = snap.fullCatalog.filter((item) => state.config.deletedIds.includes(item.id));
    const list = activeItems.filter((item) => !q || item.title.toLowerCase().includes(q) || (item.genres || []).join(' ').toLowerCase().includes(q));

    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">SUPER ADMIN · CONTROLE TOTAL DO CATÁLOGO</span>
          <h2>Gerenciar & Deletar Filmes, Séries & Animes (${list.length})</h2>
        </div>
        <div class="admin-head-actions">
          <input id="adm-catalog-search" type="search" class="text-input" value="${escapeHtml(state.catalogSearch)}" placeholder="Filtrar título..." style="width:210px; height:36px;">
          <button class="btn btn-primary btn-sm" data-adm-action="open-studio" type="button">+ Novo Título</button>
        </div>
      </div>

      <div class="admin-table-list">
        ${list.map((item) => {
          const isHidden = state.config.hiddenIds.includes(item.id);
          const ov = state.config.overrides[item.id] || {};
          const isHero = ov.featured !== undefined ? ov.featured : !!item.featured;
          const isNew = ov.isNew !== undefined ? ov.isNew : !!item.isNew;
          return `
            <div class="manage-item-row ${isHidden ? 'report-resolved' : ''}">
              <img class="manage-thumb" src="${item.poster}" alt="${escapeHtml(item.title)}">
              <div class="manage-info">
                <div class="manage-title-line">
                  <strong>${escapeHtml(item.title)}</strong>
                  <span class="tech-badge tech-violet">${item.type}</span>
                  ${item.isCustom ? '<span class="tech-badge tech-dub">🕶️ Publicação Anônima</span>' : '<span class="tech-badge">Catálogo Base</span>'}
                  ${isHidden ? '<span class="tech-badge tech-4k">OCULTO</span>' : ''}
                </div>
                <p class="manage-meta">${item.year} · ★ ${item.score} · ${item.country || 'Intl'} · ${(item.genres || []).join(', ')}</p>
              </div>
              <div class="manage-actions">
                <button class="btn btn-glass btn-sm" data-adm-edit-any="${item.id}" type="button" title="Editar filme ou série">✏ Editar</button>
                <button class="btn ${isHero ? 'btn-primary' : 'btn-ghost-sm'} btn-sm" data-adm-toggle-hero="${item.id}" type="button" title="Destacar no Banner Principal">★ Hero</button>
                <button class="btn ${isNew ? 'btn-glass' : 'btn-ghost-sm'} btn-sm" data-adm-toggle-new="${item.id}" type="button">NOVO</button>
                <button class="btn btn-ghost-sm" data-adm-toggle-hide="${item.id}" type="button">${isHidden ? '👁 Mostrar' : '🙈 Ocultar'}</button>
                <button class="btn btn-danger-glass btn-sm" data-adm-delete-any="${item.id}" data-adm-title="${escapeHtml(item.title)}" type="button">🗑 Deletar</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${deletedBaseItems.length ? `
        <div class="settings-card" style="margin-top:8px;">
          <div class="settings-card-head">
            <h3>🗑 Lixeira do Catálogo Base (${deletedBaseItems.length})</h3>
            <button class="btn btn-ghost-sm" data-adm-restore-all="1" type="button">♻ Restaurar Todos</button>
          </div>
          <div class="admin-table-list">
            ${deletedBaseItems.map((item) => `
              <div class="manage-item-row report-resolved">
                <img class="manage-thumb" src="${item.poster}" alt="${escapeHtml(item.title)}">
                <div class="manage-info">
                  <div class="manage-title-line">
                    <strong>${escapeHtml(item.title)}</strong>
                    <span class="tech-badge tech-4k">DELETADO</span>
                  </div>
                  <p class="manage-meta">${item.year} · ${item.type} · Removido do site público</p>
                </div>
                <button class="btn btn-glass btn-sm" data-adm-restore-id="${item.id}" type="button">♻ Restaurar</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;

    const searchInp = document.getElementById('adm-catalog-search');
    searchInp?.addEventListener('input', () => {
      state.catalogSearch = searchInp.value;
      renderCatalogTab(readPlatformSnapshot());
      const newInp = document.getElementById('adm-catalog-search');
      if (newInp) { newInp.focus(); newInp.setSelectionRange(newInp.value.length, newInp.value.length); }
    });
  }

  function renderAccountsTab(snap) {
    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">USUÁRIOS REGISTRADOS</span>
          <h2>Contas & Assinantes (${snap.accounts.length})</h2>
        </div>
      </div>

      <div class="admin-table-list">
        ${snap.accounts.length ? snap.accounts.map((acc) => {
          const st = window.CineFluxBilling?.getStatusForUser?.(acc);
          const trialPill = st && st.mode === 'subscribed'
            ? '<span class="status-pill status-live">👑 Assinante Mensal</span>'
            : st && st.mode === 'trial'
              ? `<span class="tech-badge tech-dub">🎁 ${st.daysLeft}d grátis</span>`
              : st && st.mode === 'expired'
                ? '<span class="tech-badge tech-4k">🔒 Trial Expirado</span>'
                : '<span class="tech-badge">🪪 Sem CPF</span>';
          return `
          <div class="manage-item-row">
            <div class="account-avatar-lg" style="width:46px; height:46px; font-size:1.2rem; border-radius:12px;">${escapeHtml((acc.name || 'U').charAt(0).toUpperCase())}</div>
            <div class="manage-info">
              <div class="manage-title-line">
                <strong>${escapeHtml(acc.name)}</strong>
                ${trialPill}
                <span class="tech-badge">${acc.cpfMasked ? `🪪 ${escapeHtml(acc.cpfMasked)}` : 'CPF pendente'}</span>
              </div>
              <p class="manage-meta">
                ${acc.email ? `📧 ${escapeHtml(acc.email)}` : 'Sem e-mail'} ·
                ${acc.phoneDisplay ? `📱 ${escapeHtml(acc.phoneDisplay)}` : 'Sem telefone'} ·
                Desde ${acc.createdAt || 'Hoje'}
              </p>
            </div>
            <div class="manage-actions">
              <button class="btn btn-glass btn-sm" data-adm-toggle-plan="${acc.id}" type="button">Trocar Plano</button>
              <button class="btn btn-ghost-sm manage-del-btn" data-adm-del-account="${acc.id}" type="button">Remover</button>
            </div>
          </div>
          `;
        }).join('') : `
          <div class="empty-state" style="padding:40px 20px;">
            <div class="empty-icon">👥</div>
            <h3>Nenhuma conta de cliente cadastrada ainda</h3>
            <p>Quando visitantes se cadastrarem usando E-mail ou Telefone, todas as contas aparecerão listadas aqui para você gerenciar.</p>
          </div>
        `}
      </div>
    `;
  }

  function renderFinanceTab(snap) {
    const pricing = window.CineFluxBilling?.getPricingConfig?.() || {
      planPrices: { '30d': 9.90, '90d': 28.00, '180d': 53.00, '365d': 95.00 },
      supportWhatsapp: snap.billing.supportWhatsapp || '',
      merchantPixKey: snap.billing.merchantPixKey || '',
      merchantName: snap.billing.merchantName || 'CINEFLUX STREAMING'
    };
    const prices = pricing.planPrices || { '30d': 9.90, '90d': 28.00, '180d': 53.00, '365d': 95.00 };
    const cpfCount = Object.keys(snap.billing.cpfTrials || {}).length;
    const activeVipCount = Object.values(snap.billing.subscriptionsByCpf || {}).filter((s) => s && s.active && (!s.expiresAt || s.expiresAt > Date.now())).length;

    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">FINANCEIRO &amp; RECEBIMENTOS</span>
          <h2>Planos Pré-Pagos, PIX Mercado Pago &amp; Códigos (${activeVipCount} VIPs · ${cpfCount} CPFs)</h2>
        </div>
      </div>

      <div id="adm-mp-status-card" class="studio-server-info-strip" style="margin-top:0; margin-bottom:16px;">
        ⚡ Verificando conexão do PIX Automático (Mercado Pago)...
      </div>

      <div class="settings-card" style="margin-bottom:16px;">
        <h3>💰 Valores dos 4 Planos Pré-Pagos (Após 7 Dias Grátis por CPF)</h3>
        <p class="settings-hint">Os clientes podem pagar com PIX de <strong>qualquer banco</strong> (Nubank, Itaú, Bradesco, Caixa, Inter, Mercado Pago...). Editar aqui atualiza o site, o App Celular, a Smart TV e o valor cobrado no Mercado Pago na hora:</p>
        <div class="studio-grid-4" style="margin-top:10px;">
          <div class="form-field">
            <label for="adm-price-30d">1 Mês · 30 Dias (R$)</label>
            <input id="adm-price-30d" type="number" step="0.10" min="1" class="text-input" value="${Number(prices['30d'] || 9.90).toFixed(2)}">
          </div>
          <div class="form-field">
            <label for="adm-price-90d">90 Dias · 3 Meses (R$)</label>
            <input id="adm-price-90d" type="number" step="0.10" min="1" class="text-input" value="${Number(prices['90d'] || 28.00).toFixed(2)}">
          </div>
          <div class="form-field">
            <label for="adm-price-180d">6 Meses · 180 Dias (R$)</label>
            <input id="adm-price-180d" type="number" step="0.10" min="1" class="text-input" value="${Number(prices['180d'] || 53.00).toFixed(2)}">
          </div>
          <div class="form-field">
            <label for="adm-price-365d">1 Ano · 365 Dias (R$)</label>
            <input id="adm-price-365d" type="number" step="0.10" min="1" class="text-input" value="${Number(prices['365d'] || 95.00).toFixed(2)}">
          </div>
        </div>
        <div class="studio-grid-2" style="margin-top:8px;">
          <div class="form-field">
            <label for="adm-support-whats">WhatsApp de Suporte / Comprovantes (opcional)</label>
            <input id="adm-support-whats" type="tel" class="text-input" value="${escapeHtml(pricing.supportWhatsapp || '')}" placeholder="Ex: (11) 99999-9999">
          </div>
          <div class="form-field">
            <label for="adm-pix-key">Chave PIX Direta (backup se Mercado Pago não conectado)</label>
            <input id="adm-pix-key" type="text" class="text-input" value="${escapeHtml(pricing.merchantPixKey || '')}" placeholder="Chave aleatória, e-mail ou telefone">
          </div>
        </div>
        <div class="form-field" style="margin-top:8px;">
          <label for="adm-pix-name">Nome exibido no recebedor PIX</label>
          <input id="adm-pix-name" type="text" class="text-input" value="${escapeHtml(pricing.merchantName || 'CINEFLUX STREAMING')}">
        </div>
        <div class="tmdb-actions-row">
          <button id="btn-adm-save-prepaid" class="btn btn-primary btn-sm" type="button">💾 Salvar Planos &amp; Dados PIX</button>
          <button class="btn btn-glass btn-sm" data-adm-action="sim-expire" type="button">⏩ Testar Tela de Pagamento</button>
          <button class="btn btn-ghost-sm" data-adm-action="sim-reset" type="button">🔄 Resetar Trial (7 Dias)</button>
          <button class="btn btn-ghost-sm" data-adm-action="grant-7d" type="button">🎁 +7 Dias Grátis</button>
        </div>
      </div>

      <div class="settings-card" style="margin-bottom:16px;">
        <div class="settings-card-head">
          <h3>🎟️ Gerador de Códigos de Recarga (Estilo YouCine)</h3>
          <span class="tech-badge tech-dub">USO ÚNICO · LIBERA NA HORA</span>
        </div>
        <p class="settings-hint">Gere códigos pré-pagos para vender no WhatsApp ou para revendedores. Quando o cliente digitar o código no site, celular ou Smart TV, o VIP ativa imediatamente e o código é queimado.</p>
        <div class="studio-grid-4" style="margin-top:10px;">
          <div class="form-field" style="grid-column: span 2;">
            <label for="adm-rc-plan">Plano do Código</label>
            <select id="adm-rc-plan" class="filter-select">
              <option value="30d">1 Mês (30 Dias) — R$ ${Number(prices['30d'] || 9.90).toFixed(2).replace('.', ',')}</option>
              <option value="90d">90 Dias (3 Meses) — R$ ${Number(prices['90d'] || 28.00).toFixed(2).replace('.', ',')}</option>
              <option value="180d">6 Meses (180 Dias) — R$ ${Number(prices['180d'] || 53.00).toFixed(2).replace('.', ',')}</option>
              <option value="365d">1 Ano (365 Dias) — R$ ${Number(prices['365d'] || 95.00).toFixed(2).replace('.', ',')}</option>
            </select>
          </div>
          <div class="form-field">
            <label for="adm-rc-qty">Quantidade</label>
            <select id="adm-rc-qty" class="filter-select">
              <option value="1" selected>1 código</option>
              <option value="3">3 códigos</option>
              <option value="5">5 códigos</option>
              <option value="10">10 códigos</option>
            </select>
          </div>
          <div class="form-field">
            <label for="adm-rc-note">Cliente / Obs (opcional)</label>
            <input id="adm-rc-note" type="text" class="text-input" placeholder="Ex: João PIX" maxlength="50">
          </div>
        </div>
        <div class="tmdb-actions-row">
          <button id="btn-adm-create-rc" class="btn btn-primary btn-sm" type="button">🎟️ + Gerar Código de Recarga</button>
          <button id="btn-adm-refresh-rc" class="btn btn-ghost-sm" type="button">🔄 Atualizar Lista</button>
        </div>
        <div id="adm-rc-list" class="admin-table-list" style="margin-top:12px;">
          <p class="settings-hint">Carregando códigos de recarga...</p>
        </div>
      </div>

      <div class="settings-card">
        <h3>Histórico de Pagamentos / Faturas (${snap.invoices.length})</h3>
        <div class="admin-table-list">
          ${snap.invoices.length ? snap.invoices.map((inv) => `
            <div class="manage-item-row">
              <div class="manage-info">
                <div class="manage-title-line">
                  <strong>#${escapeHtml(inv.code)} · ${escapeHtml(inv.planName)}</strong>
                  <span class="status-pill status-live">PAGO</span>
                </div>
                <p class="manage-meta">${escapeHtml(inv.method)} · ${inv.cpfMasked ? `CPF ${escapeHtml(inv.cpfMasked)} · ` : ''}Data: ${inv.date}</p>
              </div>
              <strong style="font-family:var(--font-display); font-size:1.1rem; color:#86efac;">${escapeHtml(inv.amount)}</strong>
            </div>
          `).join('') : '<p class="settings-hint">Nenhum pagamento registrado ainda.</p>'}
        </div>
      </div>
    `;

    // Check live Mercado Pago status from server
    const mpCard = document.getElementById('adm-mp-status-card');
    const isHttp = window.location.protocol.startsWith('http') && window.location.hostname !== 'cineflux.local';
    if (mpCard && isHttp) {
      fetch('/api/network', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((net) => {
        if (!net) return;
        if (net.mpConfigured) {
          mpCard.innerHTML = '🟢 <strong>PIX Automático Mercado Pago ATIVO!</strong> Clientes pagam de qualquer banco (Nubank, Itaú, Bradesco, Caixa, Inter...), o dinheiro cai na sua conta <strong>Mercado Pago</strong> e a plataforma libera PC + Celular + Smart TV sozinha em ~3 segundos!';
        } else {
          mpCard.innerHTML = '🟡 <strong>PIX Automático aguardando conexão com o Mercado Pago (MP_ACCESS_TOKEN no Render).</strong> Assim que conectar sua conta Mercado Pago, a liberação fica 100% automática. Enquanto isso, seus 4 planos + Códigos de Recarga abaixo já funcionam normalmente!';
        }
      }).catch(() => {});
    }

    // Save 4 Prepaid Prices + WhatsApp + Fallback PIX Key
    document.getElementById('btn-adm-save-prepaid')?.addEventListener('click', () => {
      const parseVal = (id, def) => {
        const v = parseFloat(String(document.getElementById(id)?.value || def).replace(',', '.'));
        return (Number.isFinite(v) && v >= 1) ? Number(v.toFixed(2)) : def;
      };
      const planPrices = {
        '30d': parseVal('adm-price-30d', 9.90),
        '90d': parseVal('adm-price-90d', 28.00),
        '180d': parseVal('adm-price-180d', 53.00),
        '365d': parseVal('adm-price-365d', 95.00)
      };
      const supportWhatsapp = (document.getElementById('adm-support-whats')?.value || '').trim();
      const merchantPixKey = (document.getElementById('adm-pix-key')?.value || '').trim();
      const merchantName = (document.getElementById('adm-pix-name')?.value || 'CINEFLUX STREAMING').trim();

      window.CineFluxBilling?.setPrepaidPricing({
        planPrices,
        supportWhatsapp,
        merchantPixKey,
        merchantName
      });
      recordAudit(`Atualizou planos pré-pagos: 30d R$${planPrices['30d']} / 90d R$${planPrices['90d']} / 6m R$${planPrices['180d']} / 1a R$${planPrices['365d']}`);
      window.CineFluxToast?.('✅ Os 4 planos pré-pagos e dados PIX foram salvos em toda a plataforma!');
      renderFinanceTab(readPlatformSnapshot());
    });

    // Load & render Recharge Codes from server
    async function loadRechargeCodesList() {
      const listEl = document.getElementById('adm-rc-list');
      if (!listEl) return;
      if (!isHttp) {
        listEl.innerHTML = '<p class="settings-hint">Conecte-se ao servidor online para gerar códigos de recarga.</p>';
        return;
      }
      try {
        const r = await fetch('/api/recharge/list', { cache: 'no-store' });
        const data = await r.json();
        const codes = (data && Array.isArray(data.codes)) ? data.codes : [];
        if (!codes.length) {
          listEl.innerHTML = '<p class="settings-hint">Nenhum código de recarga gerado ainda. Escolha o plano acima e clique em "+ Gerar Código de Recarga".</p>';
          return;
        }
        listEl.innerHTML = codes.map((c) => {
          const isActive = c.status === 'active';
          const created = c.createdAt ? new Date(c.createdAt).toLocaleDateString('pt-BR') : '';
          const priceTxt = `R$ ${Number(c.price || 0).toFixed(2).replace('.', ',')}`;
          const waText = `🎟️ Seu Código de Recarga CINEFLUX (${c.planName}):\n\n*${c.code}*\n\nComo ativar:\n1. Abra o CINEFLUX (site, app celular ou Smart TV)\n2. Clique em Renovar / Assinar -> aba "Código de Recarga"\n3. Digite *${c.code}* e clique em Ativar!\n\nAproveite! 🎬`;
          return `
            <div class="manage-item-row ${isActive ? '' : 'report-resolved'}">
              <div class="manage-info">
                <div class="manage-title-line">
                  <span class="admin-recharge-chip">${escapeHtml(c.code)}</span>
                  <span class="status-pill ${isActive ? 'status-live' : 'status-local'}">${isActive ? 'DISPONÍVEL' : 'USADO'}</span>
                  <span class="tech-badge tech-violet">${escapeHtml(c.planName)} · ${priceTxt}</span>
                </div>
                <p class="manage-meta">
                  Criado em ${created}${c.note ? ` · Obs: ${escapeHtml(c.note)}` : ''}${!isActive && c.redeemedByCpfMasked ? ` · Ativado por CPF ${escapeHtml(c.redeemedByCpfMasked)}` : ''}
                </p>
              </div>
              <div class="manage-actions">
                ${isActive ? `<button class="btn btn-glass btn-sm" data-rc-copy="${escapeHtml(c.code)}" type="button">📋 Copiar</button>` : ''}
                ${isActive ? `<a class="btn btn-primary btn-sm" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener">💬 Whats</a>` : ''}
                ${isActive ? `<button class="btn btn-ghost-sm manage-del-btn" data-rc-del="${escapeHtml(c.code)}" type="button">🗑</button>` : ''}
              </div>
            </div>
          `;
        }).join('');

        listEl.querySelectorAll('[data-rc-copy]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const code = btn.dataset.rcCopy;
            navigator.clipboard?.writeText(code).catch(() => {});
            btn.textContent = '✓ Copiado!';
            window.CineFluxToast?.(`Código ${code} copiado!`);
            setTimeout(() => { btn.textContent = '📋 Copiar'; }, 2000);
          });
        });

        listEl.querySelectorAll('[data-rc-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const code = btn.dataset.rcDel;
            await fetch('/api/recharge/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code })
            }).catch(() => {});
            window.CineFluxToast?.(`Código ${code} removido.`);
            loadRechargeCodesList();
          });
        });
      } catch {
        listEl.innerHTML = '<p class="settings-hint">Erro ao carregar códigos de recarga.</p>';
      }
    }

    document.getElementById('btn-adm-create-rc')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-adm-create-rc');
      const planId = document.getElementById('adm-rc-plan')?.value || '30d';
      const count = parseInt(document.getElementById('adm-rc-qty')?.value || '1', 10);
      const note = (document.getElementById('adm-rc-note')?.value || '').trim();
      btn.disabled = true;
      btn.textContent = 'Gerando...';
      try {
        const resp = await fetch('/api/recharge/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ planId, count, note })
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok && data.codes && data.codes.length) {
          const first = data.codes[0].code;
          navigator.clipboard?.writeText(data.codes.map((c) => c.code).join('\n')).catch(() => {});
          recordAudit(`Gerou ${data.codes.length} código(s) de recarga (${planId})`);
          window.CineFluxToast?.(data.codes.length === 1
            ? `🎟️ Código ${first} gerado e copiado!`
            : `🎟️ ${data.codes.length} códigos gerados e copiados!`);
          const noteEl = document.getElementById('adm-rc-note');
          if (noteEl) noteEl.value = '';
          loadRechargeCodesList();
        } else {
          window.CineFluxToast?.((data && data.error) || 'Não foi possível gerar o código.');
        }
      } catch {
        window.CineFluxToast?.('Erro de conexão ao gerar código.');
      } finally {
        btn.disabled = false;
        btn.textContent = '🎟️ + Gerar Código de Recarga';
      }
    });

    document.getElementById('btn-adm-refresh-rc')?.addEventListener('click', loadRechargeCodesList);
    loadRechargeCodesList();
  }

  function renderModerationTab(snap) {
    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">MODERAÇÃO & QUALIDADE</span>
          <h2>Relatos de Erro (${snap.openReports.length} abertos) & Comentários (${snap.allComments.length})</h2>
        </div>
      </div>

      <div class="settings-card" style="margin-bottom:16px;">
        <h3>⚠ Relatos de Vídeos / Links Quebrados</h3>
        <div class="admin-table-list">
          ${snap.reports.length ? snap.reports.map((rep) => `
            <div class="manage-item-row ${rep.resolved ? 'report-resolved' : ''}">
              <div class="manage-info">
                <div class="manage-title-line">
                  <strong>${escapeHtml(rep.itemTitle)}</strong>
                  <span class="tech-badge ${rep.resolved ? 'tech-dub' : 'tech-4k'}">${rep.resolved ? 'RESOLVIDO' : escapeHtml(rep.reason)}</span>
                </div>
                <p class="manage-meta">Reportado por ${escapeHtml(rep.reporter)} em ${rep.date}${rep.details ? ` · "${escapeHtml(rep.details)}"` : ''}</p>
              </div>
              <div class="manage-actions">
                ${!rep.resolved ? `<button class="btn btn-glass btn-sm" data-adm-resolve-rep="${rep.id}" type="button">✓ Resolver</button>` : ''}
                <button class="btn btn-ghost-sm manage-del-btn" data-adm-del-rep="${rep.id}" type="button">Apagar</button>
              </div>
            </div>
          `).join('') : '<p class="settings-hint">Nenhum relato pendente. Tudo funcionando liso!</p>'}
        </div>
      </div>

      <div class="settings-card">
        <h3>💬 Moderação de Comentários da Comunidade</h3>
        <div class="admin-table-list">
          ${snap.allComments.length ? snap.allComments.map((c) => `
            <div class="manage-item-row">
              <div class="manage-info">
                <div class="manage-title-line">
                  <strong>${escapeHtml(c.authorName)}</strong>
                  <span class="star-score">★ ${c.stars || 5}</span>
                  <span class="tech-badge">${escapeHtml(c.itemId)}</span>
                </div>
                <p class="manage-meta">"${escapeHtml(c.text)}" · ${c.date}</p>
              </div>
              <button class="btn btn-ghost-sm manage-del-btn" data-adm-del-comment="${c.itemId}|${c.id}" type="button">🗑 Remover</button>
            </div>
          `).join('') : '<p class="settings-hint">Nenhum comentário publicado.</p>'}
        </div>
      </div>
    `;
  }

  function renderSecurityTab() {
    dom.content.innerHTML = `
      <div class="admin-section-head">
        <div>
          <span class="eyebrow-tag">COFRE DO PROPRIETÁRIO</span>
          <h2>Segurança, Senha Mestra & Backup</h2>
        </div>
      </div>

      <div class="admin-two-col">
        <div class="settings-card">
          <h3>Alterar Credenciais do Dono</h3>
          <form id="form-adm-change-creds" class="auth-form" style="margin-top:0;">
            <div class="form-field">
              <label for="adm-upd-owner">Seu Nome (Proprietário)</label>
              <input id="adm-upd-owner" type="text" class="text-input" value="${escapeHtml(state.vault?.ownerName || 'Administrador')}">
            </div>
            <div class="form-field">
              <label for="adm-upd-login">Login / E-mail de Admin</label>
              <input id="adm-upd-login" type="text" class="text-input" value="${escapeHtml(state.vault?.adminLogin || '')}">
            </div>
            <div class="form-field">
              <label for="adm-upd-pass">Nova Senha Mestra (mín. 6 caracteres)</label>
              <input id="adm-upd-pass" type="password" class="text-input" placeholder="Deixe vazio para manter a atual">
            </div>
            <button class="btn btn-primary btn-sm" type="submit">Atualizar Cofre do Dono</button>
          </form>
        </div>

        <div class="settings-card">
          <h3>Backup Completo & Atalhos Secretos</h3>
          <p class="settings-hint">
            Somente você acessa este painel usando sua senha mestra (protegida com hash <strong>SHA-256</strong>). Atalhos rápidos:<br>
            • Teclado: <strong>Ctrl + Shift + A</strong><br>
            • Toque secreto: <strong>5 cliques no logo CINEFLUX</strong><br>
            • Link direto: <strong>#admin</strong>
          </p>
          <div class="tmdb-actions-row">
            <button class="btn btn-glass btn-sm" data-adm-action="export-all" type="button">⬇ Exportar Backup Completo</button>
            <label class="btn btn-ghost-sm" style="cursor:pointer;">
              ⬆ Restaurar Backup (.JSON)
              <input id="adm-import-backup" type="file" accept=".json,application/json" hidden>
            </label>
          </div>
          <div style="margin-top:8px;">
            <h4 style="font-size:0.84rem; margin-bottom:8px;">Log de Auditoria</h4>
            <div class="audit-mini-list">
              ${state.auditLog.slice(0, 8).map((log) => `
                <div class="audit-row">
                  <span class="audit-dot ${log.ok ? 'ok' : 'fail'}"></span>
                  <span>${escapeHtml(log.action)}</span>
                  <small>${log.time}</small>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('form-adm-change-creds')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const owner = document.getElementById('adm-upd-owner').value.trim();
      const login = document.getElementById('adm-upd-login').value.trim().toLowerCase();
      const pass = document.getElementById('adm-upd-pass').value;
      if (owner.length < 2 || login.length < 3) {
        return window.CineFluxToast?.('Preencha nome e login válidos.');
      }
      if (pass && pass.length < 6) {
        return window.CineFluxToast?.('A nova senha mestra precisa ter no mínimo 6 caracteres.');
      }
      state.vault.ownerName = owner;
      state.vault.adminLogin = login;
      if (pass) state.vault.passwordHash = await hashSecret(pass);
      saveVault();
      dom.ownerBadge.textContent = `👑 ${owner}`;
      recordAudit('Credenciais mestras do proprietário atualizadas', true);
      window.CineFluxToast?.('🔐 Credenciais do Painel Admin atualizadas!');
      renderSecurityTab();
    });

    document.getElementById('adm-import-backup')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== 'object' || !parsed.cinefluxBackup) throw new Error();
          Object.entries(parsed.data || {}).forEach(([k, v]) => {
            if (k.startsWith('cineflux_') && k !== ADMIN_VAULT_KEY) {
              localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
            }
          });
          window.CineFluxToast?.('Backup restaurado! Recarregando plataforma...');
          setTimeout(() => window.location.reload(), 900);
        } catch {
          window.CineFluxToast?.('Arquivo de backup inválido.');
        }
      };
      reader.readAsText(file);
    });
  }

  function exportFullPlatformBackup() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('cineflux_') && k !== ADMIN_VAULT_KEY && k !== 'cineflux_private_upload_keys_v1') {
        data[k] = localStorage.getItem(k);
      }
    }
    const payload = { cinefluxBackup: true, exportedAt: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cineflux-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit('Exportou backup completo da plataforma');
    window.CineFluxToast?.('Backup completo baixado em .JSON!');
  }

  /* ========================================================================
     EVENT BINDINGS
     ======================================================================== */
  function bindEvents() {
    dom.btnCloseLogin.addEventListener('click', closeLoginModal);
    dom.loginModal.addEventListener('click', (e) => { if (e.target === dom.loginModal) closeLoginModal(); });

    // First-Time Owner Vault Setup
    dom.formSetup.addEventListener('submit', async (e) => {
      e.preventDefault();
      dom.setupError.hidden = true;
      const ownerName = dom.setupOwner.value.trim();
      const adminLogin = dom.setupLogin.value.trim().toLowerCase();
      const pass = dom.setupPass.value;
      const pass2 = dom.setupPass2.value;

      if (ownerName.length < 2) {
        dom.setupError.textContent = 'Informe seu nome de proprietário.';
        dom.setupError.hidden = false;
        return;
      }
      if (adminLogin.length < 3) {
        dom.setupError.textContent = 'Crie um login ou e-mail de administrador válido.';
        dom.setupError.hidden = false;
        return;
      }
      if (pass.length < 6) {
        dom.setupError.textContent = 'A senha mestra deve ter no mínimo 6 caracteres.';
        dom.setupError.hidden = false;
        return;
      }
      if (pass !== pass2) {
        dom.setupError.textContent = 'As duas senhas não conferem.';
        dom.setupError.hidden = false;
        return;
      }

      const passwordHash = await hashSecret(pass);
      state.vault = {
        ownerName,
        adminLogin,
        passwordHash,
        createdAt: new Date().toLocaleDateString('pt-BR')
      };
      saveVault();
      state.isUnlocked = true;
      recordAudit(`Cofre Admin configurado por ${ownerName}`, true);
      window.CineFluxToast?.(`🔐 Cofre configurado! Bem-vindo ao Painel Admin, ${ownerName}.`);
      openDashboard();
    });

    // Subsequent Owner Login with Brute-Force Protection
    dom.formAuth.addEventListener('submit', async (e) => {
      e.preventDefault();
      dom.authError.hidden = true;

      const now = Date.now();
      if (now < state.lockedUntil) {
        const secs = Math.ceil((state.lockedUntil - now) / 1000);
        dom.authError.textContent = `Acesso bloqueado por segurança. Aguarde ${secs}s.`;
        dom.authError.hidden = false;
        return;
      }

      const login = dom.authLogin.value.trim().toLowerCase();
      const pass = dom.authPass.value;
      const enteredHash = await hashSecret(pass);

      if (!state.vault || login !== state.vault.adminLogin || enteredHash !== state.vault.passwordHash) {
        state.failedAttempts += 1;
        recordAudit(`Tentativa de acesso negada (${login || 'vazio'})`, false);
        if (state.failedAttempts >= 3) {
          state.lockedUntil = Date.now() + 30000;
          state.failedAttempts = 0;
          dom.authError.textContent = '3 tentativas incorretas! Cofre travado por 30 segundos.';
        } else {
          dom.authError.textContent = `Credenciais incorretas (${3 - state.failedAttempts} tentativas restantes).`;
        }
        dom.authError.hidden = false;
        return;
      }

      state.failedAttempts = 0;
      state.isUnlocked = true;
      recordAudit(`Login autorizado (${state.vault.ownerName})`, true);
      openDashboard();
    });

    // Dashboard sidebar tabs & top buttons
    dom.navBtns.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.adminTab)));
    dom.btnLockExit.addEventListener('click', lockAndCloseDashboard);
    dom.btnBrowseAsAdmin?.addEventListener('click', browseSiteAsAdmin);
    dom.btnBarOpenPanel?.addEventListener('click', openDashboard);
    dom.btnBarLock?.addEventListener('click', lockAndCloseDashboard);
    dom.btnQuickAdd.addEventListener('click', () => {
      dom.dashboard.hidden = true;
      window.CineFluxStudio?.openModal('create');
    });

    // Dashboard Action Delegation
    dom.content.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-adm-jump]');
      if (jump) return setTab(jump.dataset.admJump);

      const act = e.target.closest('[data-adm-action]');
      if (act) {
        const a = act.dataset.admAction;
        if (a === 'open-studio') {
          dom.dashboard.hidden = true;
          window.CineFluxStudio?.openModal('create');
        } else if (a === 'export-all') {
          exportFullPlatformBackup();
        } else if (a === 'sim-expire') {
          dom.dashboard.hidden = true;
          document.getElementById('btn-sim-expire-trial')?.click();
        } else if (a === 'sim-reset') {
          document.getElementById('btn-sim-reset-trial')?.click();
          renderActiveTab();
        } else if (a === 'grant-7d') {
          window.CineFluxBilling?.addBonusDays(7);
          recordAudit('Concedeu +7 dias grátis pelo Painel Admin');
          window.CineFluxToast?.('🎁 +7 dias grátis concedidos!');
          renderActiveTab();
        }
        return;
      }

      // Catalog Super-Admin Actions
      const editAny = e.target.closest('[data-adm-edit-any]');
      if (editAny) {
        const id = editAny.dataset.admEditAny;
        const item = readPlatformSnapshot().fullCatalog.find((x) => x.id === id);
        if (item && window.CineFluxStudio) {
          dom.dashboard.hidden = true;
          window.CineFluxStudio.editById(id, {
            asAdmin: true,
            fallbackItem: item,
            returnToAdmin: true
          });
        }
        return;
      }

      const togHero = e.target.closest('[data-adm-toggle-hero]');
      if (togHero) {
        const id = togHero.dataset.admToggleHero;
        const item = readPlatformSnapshot().fullCatalog.find((x) => x.id === id);
        if (!item) return;
        const cur = state.config.overrides[id]?.featured ?? !!item.featured;
        state.config.overrides[id] = { ...(state.config.overrides[id] || {}), featured: !cur };
        saveConfig();
        state.callbacks.onAdminCatalogMutated?.();
        renderActiveTab();
        return;
      }

      const togNew = e.target.closest('[data-adm-toggle-new]');
      if (togNew) {
        const id = togNew.dataset.admToggleNew;
        const item = readPlatformSnapshot().fullCatalog.find((x) => x.id === id);
        if (!item) return;
        const cur = state.config.overrides[id]?.isNew ?? !!item.isNew;
        state.config.overrides[id] = { ...(state.config.overrides[id] || {}), isNew: !cur };
        saveConfig();
        state.callbacks.onAdminCatalogMutated?.();
        renderActiveTab();
        return;
      }

      const togHide = e.target.closest('[data-adm-toggle-hide]');
      if (togHide) {
        const id = togHide.dataset.admToggleHide;
        const idx = state.config.hiddenIds.indexOf(id);
        if (idx >= 0) state.config.hiddenIds.splice(idx, 1);
        else state.config.hiddenIds.push(id);
        saveConfig();
        state.callbacks.onAdminCatalogMutated?.();
        renderActiveTab();
        return;
      }

      const delAny = e.target.closest('[data-adm-delete-any]');
      if (delAny) {
        const id = delAny.dataset.admDeleteAny;
        const title = delAny.dataset.admTitle || '';
        deleteAnyTitleByAdmin(id, title);
        renderActiveTab();
        return;
      }

      const restoreOne = e.target.closest('[data-adm-restore-id]');
      if (restoreOne) {
        restoreDeletedBaseTitle(restoreOne.dataset.admRestoreId);
        renderActiveTab();
        return;
      }

      if (e.target.closest('[data-adm-restore-all]')) {
        state.config.deletedIds = [];
        saveConfig();
        recordAudit('Restaurou todos os títulos da lixeira do Admin');
        state.callbacks.onAdminCatalogMutated?.();
        window.CineFluxToast?.('♻ Todos os títulos do catálogo base foram restaurados!');
        renderActiveTab();
        return;
      }

      // Accounts Actions
      const togPlan = e.target.closest('[data-adm-toggle-plan]');
      if (togPlan) {
        const aid = togPlan.dataset.admTogglePlan;
        const accounts = readPlatformSnapshot().accounts;
        const acc = accounts.find((a) => a.id === aid);
        if (acc) {
          acc.plan = acc.plan === 'premium-4k' ? 'standard-hd' : 'premium-4k';
          localStorage.setItem('cineflux_accounts_v1', JSON.stringify(accounts));
          window.CineFluxToast?.(`Plano de ${acc.name} alterado para ${acc.plan === 'premium-4k' ? 'Premium 4K' : 'Padrão HD'}.`);
          renderActiveTab();
        }
        return;
      }

      const delAcc = e.target.closest('[data-adm-del-account]');
      if (delAcc) {
        const aid = delAcc.dataset.admDelAccount;
        const accounts = readPlatformSnapshot().accounts.filter((a) => a.id !== aid);
        localStorage.setItem('cineflux_accounts_v1', JSON.stringify(accounts));
        if (localStorage.getItem('cineflux_session_v1') === aid) localStorage.removeItem('cineflux_session_v1');
        recordAudit(`Removeu conta de usuário (${aid})`);
        window.CineFluxToast?.('Conta removida pelo Administrador.');
        renderActiveTab();
        return;
      }

      // Moderation Actions
      const resRep = e.target.closest('[data-adm-resolve-rep]');
      if (resRep) {
        const rid = resRep.dataset.admResolveRep;
        const reports = readPlatformSnapshot().reports;
        const r = reports.find((x) => x.id === rid);
        if (r) r.resolved = true;
        localStorage.setItem('cineflux_reports_v1', JSON.stringify(reports));
        window.CineFluxFeatures?.renderStudioReports();
        renderActiveTab();
        return;
      }

      const delRep = e.target.closest('[data-adm-del-rep]');
      if (delRep) {
        const rid = delRep.dataset.admDelRep;
        const reports = readPlatformSnapshot().reports.filter((x) => x.id !== rid);
        localStorage.setItem('cineflux_reports_v1', JSON.stringify(reports));
        window.CineFluxFeatures?.renderStudioReports();
        renderActiveTab();
        return;
      }

      const delCom = e.target.closest('[data-adm-del-comment]');
      if (delCom) {
        const [itemId, cid] = delCom.dataset.admDelComment.split('|');
        const cObj = readPlatformSnapshot().commentsObj;
        if (cObj[itemId]) {
          cObj[itemId] = cObj[itemId].filter((x) => x.id !== cid);
          localStorage.setItem('cineflux_comments_v1', JSON.stringify(cObj));
          recordAudit(`Moderou e apagou comentário em ${itemId}`);
          window.CineFluxToast?.('Comentário removido pela moderação.');
          renderActiveTab();
        }
      }
    });

    // Secret Entry Triggers:
    // 1. Ctrl + Shift + A
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        openEntryGate();
      } else if (e.key === 'Escape') {
        if (dom.loginModal && !dom.loginModal.hidden) closeLoginModal();
        else if (dom.dashboard && !dom.dashboard.hidden) lockAndCloseDashboard();
      }
    });

    // 2. Secret 5x rapid click/tap on top logo (works on BOTH Desktop Navbar & Mobile App Topbar — zero visible Admin buttons!)
    document.querySelectorAll('.navbar .brand-lockup, .mobile-topbar .brand-lockup').forEach((logoEl) => {
      logoEl.addEventListener('click', () => {
        state.logoClicks += 1;
        clearTimeout(state.logoClickTimer);
        if (state.logoClicks >= 5) {
          state.logoClicks = 0;
          openEntryGate();
        } else {
          state.logoClickTimer = setTimeout(() => { state.logoClicks = 0; }, 1500);
        }
      });
    });

    // 3. URL hash #admin
    const checkHash = () => {
      if (window.location.hash === '#admin') {
        openEntryGate();
      }
    };
    window.addEventListener('hashchange', checkHash);
    setTimeout(checkHash, 200);
  }

  function applyCatalogOverrides(items) {
    return (items || [])
      .filter((item) => !state.config.deletedIds.includes(item.id) && !state.config.hiddenIds.includes(item.id))
      .map((item) => {
        const ov = state.config.overrides[item.id];
        return ov ? { ...item, ...ov } : item;
      });
  }

  function init(callbacks = {}) {
    cacheDom();
    state.callbacks = callbacks;
    loadStorage();
    bindEvents();
    applyAdminOnlyUploadUI();

    // Keep Admin Dashboard / Admin Browse Mode open on the SAME tab if owner presses F5!
    try {
      const sess = JSON.parse(sessionStorage.getItem(ADMIN_SESSION_KEY) || 'null');
      if (sess && sess.unlocked && state.vault && state.vault.passwordHash) {
        state.isUnlocked = true;
        state.activeTab = sess.tab || 'overview';
        if (sess.mode === 'dashboard') {
          openDashboard();
        } else if (sess.mode === 'browse') {
          if (dom.adminBar) dom.adminBar.hidden = false;
        }
      }
    } catch {}
  }

  function reloadFromStorage() {
    loadStorage();
    applyAdminOnlyUploadUI();
    if (state.isUnlocked && dom.dashboard && !dom.dashboard.hidden) {
      renderActiveTab();
    }
  }

  return {
    init,
    openEntryGate,
    openDashboard,
    deleteAnyTitleByAdmin,
    applyCatalogOverrides,
    reloadFromStorage,
    isAdminUnlocked: () => Boolean(state.isUnlocked),
    isAdminOnlyUpload: () => Boolean(state.config.adminOnlyUpload),
    isMobileInstallRequired: () => Boolean(state.config.requireMobileInstall),
    getAppUpdateAlert: () => state.config.appUpdateAlert || null,
    isOpen: () => Boolean((dom.loginModal && !dom.loginModal.hidden) || (dom.dashboard && !dom.dashboard.hidden))
  };
})();
