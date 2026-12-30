/**
 * CINEFLUX — Mobile App Shell & Mandatory/Guided Phone Installation Controller
 * Handles PWA WebAPK native install prompt, Android APK download detection,
 * iOS Safari guided installation steps, bottom tabs, and Account Sheet.
 */
(function () {
  let deferredInstallPrompt = null;

  function isRunningStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.navigator.standalone === true ||
      /CineFluxAndroidApp/i.test(navigator.userAgent || '')
    );
  }

  function getInstalledApkVersion() {
    const m = String(navigator.userAgent || '').match(/CineFluxAndroidApp\/([\d.]+)/i);
    return m ? m[1] : null;
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da < db) return -1;
      if (da > db) return 1;
    }
    return 0;
  }

  async function checkAppUpdateAlert(forceFromRemote = false) {
    const installedVer = getInstalledApkVersion();
    const adminAlert = window.CineFluxAdmin && typeof window.CineFluxAdmin.getAppUpdateAlert === 'function'
      ? window.CineFluxAdmin.getAppUpdateAlert()
      : null;

    let net = null;
    try {
      net = await window.CineFluxSync?.refreshNetworkInfo();
    } catch {}

    const latestVer = (net && net.latestApkVersion) || (adminAlert && adminAlert.version) || '2.1.0';
    const isOutdatedApk = Boolean(installedVer && compareVersions(installedVer, latestVer) < 0);
    const hasManualBroadcast = Boolean(adminAlert && adminAlert.active && (!installedVer || compareVersions(installedVer, latestVer) <= 0));

    if (!isOutdatedApk && !hasManualBroadcast) return;

    const alertSig = `${latestVer}_${(adminAlert && adminAlert.issuedAt) || 0}`;
    const mandatory = Boolean(adminAlert && adminAlert.active && adminAlert.mandatory);
    if (!mandatory && !forceFromRemote && sessionStorage.getItem('cineflux_update_dismissed') === alertSig) {
      return;
    }

    const apkUrl = (net && net.apkUrl) || `${window.location.origin}/download/CINEFLUX.apk`;
    const installPageUrl = (net && net.installUrl) || `${window.location.origin}/instalar`;
    const sizeText = (net && net.apkSizeMB) ? ` (${net.apkSizeMB} MB)` : '';
    const notes = (adminAlert && adminAlert.active && adminAlert.message) ||
      (net && net.latestApkNotes) ||
      '📺 Tela horizontal automática · ⭐ Nota IMDb & sinopse automática · 🎬 Conversor MP4 leve · 🕶️ Anonimato extremo';

    let overlay = document.getElementById('cineflux-update-alert-modal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'cineflux-update-alert-modal';
      overlay.className = 'mobile-update-backdrop';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      document.body.appendChild(overlay);
    }

    const isLegacyV20 = installedVer && compareVersions(installedVer, '2.1.0') < 0;
    const versionBadge = installedVer
      ? `Sua versão: v${installedVer} → Nova: v${latestVer}`
      : `Nova versão disponível: v${latestVer}`;
    const whatsUpdateUrl = `https://wa.me/?text=${encodeURIComponent(`🚀 Atualizar CINEFLUX para v${latestVer}:\n${installPageUrl}`)}`;

    overlay.innerHTML = `
      <div class="mobile-update-card">
        <span class="update-spark-badge">🚀 ATUALIZAÇÃO DISPONÍVEL</span>
        <h2 class="update-card-title">Atualize o App CINEFLUX</h2>
        <span class="update-ver-pill">${versionBadge}</span>
        <p class="update-card-notes">${String(notes).replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
        <p class="update-safe-tip">✅ Não precisa desinstalar — instale por cima para atualizar mantendo seus filmes e sua conta salvos.</p>
        ${isLegacyV20 ? `
          <div class="update-legacy-box">
            <strong>Como atualizar da v2.0.0 para v${latestVer}:</strong>
            <p>A versão antiga (v2.0.0) bloqueia download direto aqui dentro. Abra o link abaixo no <strong>Google Chrome</strong> do celular (a partir da v2.1.0 o download direto funciona com 1 toque!):</p>
            <input id="update-link-readonly" type="text" class="text-input" value="${installPageUrl}" readonly style="font-size:0.78rem; text-align:center;">
          </div>
        ` : ''}
        <div class="update-card-actions">
          ${isLegacyV20
            ? `<button id="btn-update-copy-link" type="button" class="btn btn-primary" style="width:100%;">📋 Copiar Link e Abrir no Chrome</button>
               <a id="btn-update-whats-self" href="${whatsUpdateUrl}" class="btn btn-glass btn-sm" style="width:100%;">💬 Enviar Link p/ Mim no WhatsApp</a>`
            : `<a id="btn-update-download-apk" href="${apkUrl}" class="btn btn-primary" style="width:100%;">⬇ Baixar Atualização v${latestVer}${sizeText}</a>
               <button id="btn-update-copy-link" type="button" class="btn btn-glass btn-sm" style="width:100%;">📋 Copiar Link (Abrir no Chrome)</button>`
          }
          ${!mandatory ? '<button id="btn-update-later" type="button" class="btn btn-ghost-sm" style="width:100%;">Lembrar depois</button>' : ''}
        </div>
      </div>
    `;
    overlay.hidden = false;

    const copyLinkReliably = (text) => {
      try {
        const inp = overlay.querySelector('#update-link-readonly');
        if (inp) {
          inp.focus();
          inp.select();
          inp.setSelectionRange(0, text.length);
          document.execCommand('copy');
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
      } catch {}
      navigator.clipboard?.writeText(text).catch(() => {});
    };

    overlay.querySelector('#btn-update-copy-link')?.addEventListener('click', () => {
      copyLinkReliably(installPageUrl);
      const btn = overlay.querySelector('#btn-update-copy-link');
      if (btn) btn.textContent = '✅ Link Copiado! Abra o Chrome e cole';
      window.CineFluxToast?.('✅ Link copiado! Abra o Google Chrome do celular e cole na barra de endereço.');
    });
    overlay.querySelector('#btn-update-later')?.addEventListener('click', () => {
      sessionStorage.setItem('cineflux_update_dismissed', alertSig);
      overlay.hidden = true;
    });
  }

  function detectOS() {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'desktop';
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('/sw.js?v=20260430').then((reg) => {
        try { reg.update(); } catch {}
      }).catch(() => {});
      let refreshed = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshed) return;
        refreshed = true;
        if (!sessionStorage.getItem('cineflux_sw_reloaded_v20260430')) {
          sessionStorage.setItem('cineflux_sw_reloaded_v20260430', '1');
          window.location.reload();
        }
      });
    }
  }

  function hideSplash() {
    const splash = document.getElementById('mobile-splash');
    if (splash) {
      setTimeout(() => splash.classList.add('hide'), 420);
    }
  }

  function syncBottomNavActive() {
    const hash = window.location.hash || '';
    let cur = 'inicio';
    if (hash.startsWith('#tela=')) cur = decodeURIComponent(hash.slice(6));
    else {
      try {
        const s = JSON.parse(localStorage.getItem('cineflux_state_v1') || '{}');
        if (s.activeView) cur = s.activeView;
      } catch {}
    }

    document.querySelectorAll('.bottom-tab-btn[data-nav]').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === cur);
    });
    document.querySelectorAll('.mobile-cat-chip[data-nav]').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === cur);
    });

    const catBar = document.getElementById('mobile-cat-bar');
    if (catBar) catBar.hidden = cur === 'shorts';
  }

  async function setupInstallGate() {
    const gate = document.getElementById('mobile-install-gate');
    const btnPrimaryInstall = document.getElementById('btn-gate-install-pwa');
    const btnApkDownload = document.getElementById('btn-gate-download-apk');
    const btnContinueWeb = document.getElementById('btn-gate-continue-web');
    const stepsBox = document.getElementById('install-os-steps');
    const requiredNote = document.getElementById('install-required-note');
    const os = detectOS();

    if (!gate) return;

    // If already launched from the installed phone icon / native Android APK, never show install gate!
    if (isRunningStandalone()) {
      gate.hidden = true;
      return;
    }

    // Check if an actual compiled CINEFLUX.apk is available on the server
    const net = await window.CineFluxSync?.refreshNetworkInfo();
    if (net && net.apkAvailable && net.apkUrl && btnApkDownload) {
      btnApkDownload.href = net.apkUrl;
      btnApkDownload.textContent = `⬇ Baixar & Instalar APK Android (${net.apkSizeMB} MB)`;
      btnApkDownload.hidden = false;
    }

    // Tailor visual install instructions for iPhone vs Android
    if (stepsBox) {
      if (os === 'ios') {
        stepsBox.innerHTML = `
          <strong>Como instalar no iPhone (Safari):</strong>
          <ol>
            <li>Toque no ícone <strong>Compartilhar (↑)</strong> na barra inferior do Safari.</li>
            <li>Role e toque em <strong>"Adicionar à Tela de Início"</strong>.</li>
            <li>Toque em <strong>Adicionar</strong> e abra o ícone <strong>CINEFLUX</strong> na sua tela!</li>
          </ol>
        `;
      } else {
        stepsBox.innerHTML = `
          <strong>Como instalar no Android (Chrome):</strong>
          <ol>
            <li>Toque no botão <strong>"📲 Instalar Aplicativo Agora"</strong> acima (ou nos 3 pontinhos <strong>⋮</strong> do Chrome).</li>
            <li>Selecione <strong>"Instalar aplicativo"</strong> ou <strong>"Adicionar à tela inicial"</strong>.</li>
            <li>Confirme em <strong>Instalar</strong> — o ícone <strong>CINEFLUX</strong> aparecerá junto aos seus apps!</li>
          </ol>
        `;
      }
    }

    const isRequiredByAdmin = Boolean(window.CineFluxAdmin && window.CineFluxAdmin.isMobileInstallRequired());
    const alreadyDismissed = sessionStorage.getItem('cineflux_install_dismissed') === '1';

    if (isRequiredByAdmin && os !== 'desktop') {
      if (btnContinueWeb) btnContinueWeb.hidden = true;
      if (requiredNote) requiredNote.hidden = false;
      gate.hidden = false;
      document.body.classList.add('no-scroll');
    } else if (os !== 'desktop' && !alreadyDismissed) {
      // On phones, present the sleek Install App screen immediately!
      if (btnContinueWeb) btnContinueWeb.hidden = false;
      if (requiredNote) requiredNote.hidden = true;
      gate.hidden = false;
      document.body.classList.add('no-scroll');
    }

    btnPrimaryInstall?.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          gate.hidden = true;
          document.body.classList.remove('no-scroll');
          window.CineFluxToast?.('🎉 CINEFLUX instalado no seu celular!');
        }
      } else if (stepsBox) {
        stepsBox.hidden = false;
        stepsBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        window.CineFluxToast?.('Siga os 3 passos abaixo para adicionar o app CINEFLUX à sua tela inicial!');
      }
    });

    btnContinueWeb?.addEventListener('click', () => {
      sessionStorage.setItem('cineflux_install_dismissed', '1');
      gate.hidden = true;
      document.body.classList.remove('no-scroll');
    });

    document.getElementById('btn-gate-share-whats')?.addEventListener('click', async () => {
      const n = await window.CineFluxSync?.refreshNetworkInfo();
      const link = (n && n.installUrl) || `${window.location.origin}/instalar`;
      const msg = encodeURIComponent(`🎬 Instale o aplicativo oficial *CINEFLUX* (Filmes, Séries & Animes em 4K com 7 dias grátis!):\n\n📲 Baixar e instalar: ${link}`);
      window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
    });

    // Also allow opening the Install App screen anytime from the top button or Account Sheet
    const reopenInstallGate = () => {
      if (stepsBox) stepsBox.hidden = false;
      if (btnContinueWeb) btnContinueWeb.hidden = false;
      gate.hidden = false;
      document.body.classList.add('no-scroll');
    };
    document.getElementById('btn-pwa-install')?.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
      } else {
        reopenInstallGate();
      }
    });
    document.getElementById('sheet-btn-install')?.addEventListener('click', () => {
      const sheet = document.getElementById('mobile-account-sheet');
      if (sheet) sheet.hidden = true;
      reopenInstallGate();
    });
  }

  function initMobileShell() {
    registerServiceWorker();
    hideSplash();

    const sheet = document.getElementById('mobile-account-sheet');
    const btnOpenSheet = document.getElementById('btn-tab-account');
    const btnCloseSheet = document.getElementById('btn-close-sheet');
    const btnInstallTop = document.getElementById('btn-pwa-install');
    const sheetPostBtn = document.getElementById('btn-tab-post');

    // Always show the sleek "⬇ Instalar" pill when running in a browser (not yet installed)
    if (btnInstallTop && !isRunningStandalone()) {
      btnInstallTop.hidden = false;
    }

    const closeSheet = () => {
      if (sheet) sheet.hidden = true;
    };

    btnOpenSheet?.addEventListener('click', () => {
      if (sheet) {
        const cpfTile = document.getElementById('sheet-btn-cpf');
        const user = window.CineFluxAuth?.getCurrentUser();
        if (cpfTile) {
          if (user && !user.cpfHash) {
            cpfTile.hidden = false;
            cpfTile.innerHTML = '<strong>🪪 Informar CPF (7 Dias Grátis)</strong><span>Vincule seu CPF agora para liberar o Play</span>';
          } else if (!user) {
            cpfTile.hidden = false;
            cpfTile.innerHTML = '<strong>🎁 Cadastrar com CPF (7 Dias Grátis)</strong><span>Crie sua conta para dar Play nos filmes</span>';
          } else {
            cpfTile.hidden = true;
          }
        }
        sheet.hidden = false;
      }
    });
    btnCloseSheet?.addEventListener('click', closeSheet);
    sheet?.addEventListener('click', (e) => {
      if (e.target === sheet) closeSheet();
    });

    document.getElementById('sheet-btn-cpf')?.addEventListener('click', () => {
      closeSheet();
      const user = window.CineFluxAuth?.getCurrentUser();
      if (user && !user.cpfHash) {
        window.CineFluxAuth?.openCpfLinkModal();
      } else {
        window.CineFluxAuth?.openModal('register', 'email');
      }
    });

    // Bottom Tab: Postar Filme (respects Admin-Only Upload mode!)
    sheetPostBtn?.addEventListener('click', () => {
      if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminOnlyUpload() && !window.CineFluxAdmin.isAdminUnlocked()) {
        window.CineFluxToast?.('🔒 Somente o Administrador pode publicar filmes no momento.');
        return;
      }
      window.CineFluxStudio?.openModal('create');
    });

    // Sheet shortcuts
    document.getElementById('sheet-btn-auth')?.addEventListener('click', () => {
      closeSheet();
      const user = window.CineFluxAuth?.getCurrentUser();
      if (user) window.CineFluxAuth.openAccountModal();
      else window.CineFluxAuth?.openModal('register', 'email');
    });
    document.getElementById('sheet-btn-profiles')?.addEventListener('click', () => {
      closeSheet();
      document.getElementById('footer-open-profiles')?.click();
    });
    document.getElementById('sheet-btn-billing')?.addEventListener('click', () => {
      closeSheet();
      window.CineFluxBilling?.openModal();
    });
    document.getElementById('sheet-btn-referral')?.addEventListener('click', () => {
      closeSheet();
      window.CineFluxFeatures?.openReferralModal();
    });
    document.getElementById('sheet-btn-tv')?.addEventListener('click', () => {
      closeSheet();
      window.CineFluxFeatures?.openTvDevicesModal();
    });
    document.getElementById('sheet-btn-settings')?.addEventListener('click', () => {
      closeSheet();
      document.getElementById('btn-open-settings')?.click();
    });
    document.getElementById('sheet-btn-admin')?.addEventListener('click', () => {
      closeSheet();
      window.CineFluxAdmin?.openEntryGate();
    });
    document.getElementById('sheet-btn-desktop')?.addEventListener('click', () => {
      if (window.CineFluxNative && typeof window.CineFluxNative.configureServer === 'function') {
        closeSheet();
        window.CineFluxNative.configureServer();
      } else {
        window.location.href = '/';
      }
    });

    // When running inside our native CINEFLUX.apk, adapt the tile label to "Servidor Sync"
    if (window.CineFluxNative && typeof window.CineFluxNative.configureServer === 'function') {
      const desktopTile = document.getElementById('sheet-btn-desktop');
      if (desktopTile) {
        desktopTile.innerHTML = '<strong>📡 Servidor Coligado</strong><span>Configurar Wi-Fi / Online</span>';
      }
      const installTile = document.getElementById('sheet-btn-install');
      if (installTile) installTile.hidden = true;
    }

    // Capture Chrome/Android Native WebAPK Install Event
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (btnInstallTop) btnInstallTop.hidden = false;
    });

    window.addEventListener('appinstalled', () => {
      const gate = document.getElementById('mobile-install-gate');
      if (gate) gate.hidden = true;
      if (btnInstallTop) btnInstallTop.hidden = true;
      document.body.classList.remove('no-scroll');
      window.CineFluxToast?.('🎉 Aplicativo CINEFLUX instalado na tela inicial!');
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-nav]')) {
        setTimeout(syncBottomNavActive, 30);
      }
    });
    window.addEventListener('hashchange', syncBottomNavActive);
    window.addEventListener('cineflux:remote-sync', (ev) => {
      if (ev.detail && (ev.detail.key === 'cineflux_admin_config_v1' || ev.detail.key === '*')) {
        setTimeout(() => checkAppUpdateAlert(true), 250);
      }
    });
    setTimeout(syncBottomNavActive, 120);
    setTimeout(setupInstallGate, 520);
    setTimeout(() => checkAppUpdateAlert(false), 900);
  }

  document.addEventListener('DOMContentLoaded', initMobileShell);
})();
