/**
 * CINEFLUX — Smart TV QR Code Login (Scan with Phone Camera -> Instant TV Login!)
 * - TV Side: generates 1-time 5-min session (/api/tv-login/create), renders scannable QR Code
 *   + short code, polls every 2s, and logs the user's account + CPF 7-day trial/subscription
 *   onto the TV automatically (even starting the movie they pressed Play on!).
 * - Phone/Web Side: detects ?tvlogin=<token> when scanning the TV QR Code, prompts user to
 *   sign in on phone if needed, and sends 1-tap approval (/api/tv-login/approve) to log the TV in!
 */
window.CineFluxTvLogin = (function () {
  let activePollTimer = null;
  let activeCountdownTimer = null;
  let pendingTvOnSuccess = null;

  function isHttpOnline() {
    return (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      window.location.hostname !== 'cineflux.local' &&
      window.location.hostname !== 'cineflux-tv.local';
  }

  function stopPolling() {
    clearInterval(activePollTimer);
    clearInterval(activeCountdownTimer);
    activePollTimer = null;
    activeCountdownTimer = null;
  }

  function ensureModalElement() {
    let el = document.getElementById('tv-qr-login-modal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tv-qr-login-modal';
    el.className = 'modal-backdrop auth-modal-backdrop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Entrar na Smart TV por QR Code');
    el.hidden = true;
    document.body.appendChild(el);
    return el;
  }

  function closeQrModal() {
    stopPolling();
    pendingTvOnSuccess = null;
    const el = document.getElementById('tv-qr-login-modal');
    if (el) el.hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function applyApprovedAccountOnTv(payload) {
    if (!payload || !payload.account) return false;
    const acc = payload.account;
    try {
      const accounts = JSON.parse(localStorage.getItem('cineflux_accounts_v1') || '[]');
      const idx = accounts.findIndex((a) =>
        (acc.id && a.id === acc.id) ||
        (acc.cpfHash && a.cpfHash === acc.cpfHash) ||
        (acc.email && a.email === acc.email) ||
        (acc.phone && a.phone === acc.phone)
      );
      if (idx >= 0) {
        accounts[idx] = { ...accounts[idx], ...acc };
      } else {
        accounts.push(acc);
      }
      localStorage.setItem('cineflux_accounts_v1', JSON.stringify(accounts));
      localStorage.setItem('cineflux_session_v1', acc.id);

      // Sync CPF trial & subscription onto the TV immediately
      if (acc.cpfHash && payload.cpfTrial && window.CineFluxBilling?.registerCpfTrial) {
        window.CineFluxBilling.registerCpfTrial(acc.cpfHash, payload.cpfTrial);
      }
      if (acc.cpfHash && payload.subscription) {
        try {
          const b = JSON.parse(localStorage.getItem('cineflux_billing_v1') || '{}');
          if (!b.subscriptionsByCpf) b.subscriptionsByCpf = {};
          b.subscriptionsByCpf[acc.cpfHash] = payload.subscription;
          localStorage.setItem('cineflux_billing_v1', JSON.stringify(b));
        } catch {}
      }

      window.CineFluxAuth?.reloadFromStorage?.();
      window.CineFluxBilling?.reloadFromStorage?.();
      window.CineFluxTV?.syncSidebarAccountLabel?.();
      return true;
    } catch {
      return false;
    }
  }

  async function openTvQrModal(options = {}) {
    stopPolling();
    pendingTvOnSuccess = typeof options.onSuccess === 'function' ? options.onSuccess : null;
    const modal = ensureModalElement();
    modal.hidden = false;
    document.body.classList.add('no-scroll');

    if (!isHttpOnline()) {
      modal.innerHTML = `
        <div class="modal-shell modal-shell-auth tv-qr-shell">
          <button class="modal-close-btn" type="button" data-close-tv-qr="1">✕</button>
          <div class="tv-qr-body">
            <span class="eyebrow-tag">SMART TV · QR CODE</span>
            <h2>Sem conexão com o servidor</h2>
            <p class="auth-sub">Conecte a TV à internet para usar o login por QR Code ou entre manualmente com E-mail/CPF.</p>
            <button class="btn btn-primary" type="button" data-fallback-manual="1">⌨️ Entrar digitando na TV</button>
          </div>
        </div>
      `;
      bindQrModalButtons(modal);
      return;
    }

    modal.innerHTML = `
      <div class="modal-shell modal-shell-auth tv-qr-shell">
        <button class="modal-close-btn" type="button" data-close-tv-qr="1">✕</button>
        <div class="tv-qr-body">
          <span class="eyebrow-tag">SMART TV · LOGIN RÁPIDO</span>
          <h2>Gerando QR Code...</h2>
          <p class="auth-sub">Conectando com segurança para parear seu celular com esta TV.</p>
        </div>
      </div>
    `;
    bindQrModalButtons(modal);

    try {
      const resp = await fetch('/api/tv-login/create', { method: 'POST', cache: 'no-store' });
      const data = await resp.json();
      if (!resp.ok || !data || !data.ok) throw new Error('Falha ao gerar QR Code');

      const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&color=08090f&bgcolor=ffffff&data=${encodeURIComponent(data.approveUrl)}`;
      let secondsLeft = data.expiresInSec || 300;

      modal.innerHTML = `
        <div class="modal-shell modal-shell-auth tv-qr-shell">
          <button class="modal-close-btn" type="button" data-close-tv-qr="1" aria-label="Fechar">✕</button>
          <div class="tv-qr-body">
            <span class="eyebrow-tag">📱 LOGIN RÁPIDO NA SMART TV</span>
            <h2 class="tv-qr-heading">Escaneie o QR Code com o Celular</h2>
            <p class="auth-sub">
              ${options.reason === 'play'
                ? '<strong>Cadastre-se ou entre no celular (7 dias grátis por CPF)</strong> e sua conta entra na TV automaticamente para dar Play!'
                : 'Aponte a câmera do seu celular para o QR Code abaixo e toque em <strong>Conectar na TV</strong> — sem precisar digitar no controle!'}
            </p>

            <div class="tv-qr-grid">
              <div class="tv-qr-frame">
                <img src="${qrImgUrl}" alt="QR Code Login CINEFLUX TV" width="210" height="210" loading="eager">
                <span id="tv-qr-countdown" class="tv-qr-timer">Expira em 05:00</span>
              </div>
              <div class="tv-qr-steps">
                <ol>
                  <li>Abra a <strong>câmera do celular</strong> e aponte para o QR Code ao lado.</li>
                  <li>Toque no link que aparecer na tela do celular.</li>
                  <li>Confirme em <strong>"✅ Logar na TV Agora"</strong> (ou crie sua conta com CPF no celular).</li>
                </ol>
                <div class="tv-qr-code-box">
                  <span>Ou acesse no celular: <b>${window.location.host}/app</b> e digite o código:</span>
                  <strong class="tv-qr-short-code">${data.shortCode}</strong>
                </div>
                <div id="tv-qr-live-status" class="tv-qr-live-status">● Aguardando confirmação no celular...</div>
              </div>
            </div>

            <div class="tv-qr-actions">
              <button class="btn btn-glass btn-sm" type="button" data-refresh-tv-qr="1">🔄 Novo QR Code</button>
              <button class="btn btn-ghost-sm" type="button" data-fallback-manual="1">⌨️ Digitar E-mail / CPF na TV</button>
            </div>
          </div>
        </div>
      `;
      bindQrModalButtons(modal, options);
      setTimeout(() => window.CineFluxTV?.ensureValidFocus?.(), 100);

      activeCountdownTimer = setInterval(() => {
        secondsLeft = Math.max(0, secondsLeft - 1);
        const cdEl = document.getElementById('tv-qr-countdown');
        if (cdEl) {
          const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
          const s = String(secondsLeft % 60).padStart(2, '0');
          cdEl.textContent = secondsLeft > 0 ? `Expira em ${m}:${s}` : 'QR Code expirado';
        }
        if (secondsLeft === 0) {
          stopPolling();
          const stEl = document.getElementById('tv-qr-live-status');
          if (stEl) stEl.textContent = '⚠ QR Code expirou — clique em "Novo QR Code".';
        }
      }, 1000);

      activePollTimer = setInterval(async () => {
        try {
          const pr = await fetch(`/api/tv-login/poll?token=${encodeURIComponent(data.token)}`, { cache: 'no-store' });
          const pj = await pr.json();
          if (pj && pj.status === 'approved' && pj.payload) {
            stopPolling();
            const ok = applyApprovedAccountOnTv(pj.payload);
            const onDone = pendingTvOnSuccess;
            closeQrModal();
            if (ok) {
              const name = (pj.payload.account && pj.payload.account.name) || 'Assinante';
              window.CineFluxToast?.(`📺 Conta conectada na TV: ${name}!`);
              if (typeof onDone === 'function') {
                setTimeout(() => onDone(), 150);
              }
            }
          } else if (pj && pj.status === 'expired') {
            stopPolling();
            const stEl = document.getElementById('tv-qr-live-status');
            if (stEl) stEl.textContent = '⚠ QR Code expirou — clique em "Novo QR Code".';
          }
        } catch {}
      }, 2000);
    } catch {
      modal.innerHTML = `
        <div class="modal-shell modal-shell-auth tv-qr-shell">
          <button class="modal-close-btn" type="button" data-close-tv-qr="1">✕</button>
          <div class="tv-qr-body">
            <span class="eyebrow-tag">SMART TV · QR CODE</span>
            <h2>Não foi possível gerar o QR Code agora</h2>
            <p class="auth-sub">Você pode tentar novamente ou fazer login digitando seu E-mail/Telefone e CPF.</p>
            <div class="tv-qr-actions">
              <button class="btn btn-primary btn-sm" type="button" data-refresh-tv-qr="1">🔄 Tentar Novamente</button>
              <button class="btn btn-glass btn-sm" type="button" data-fallback-manual="1">⌨️ Entrar digitando na TV</button>
            </div>
          </div>
        </div>
      `;
      bindQrModalButtons(modal, options);
    }
  }

  function bindQrModalButtons(modal, options = {}) {
    modal.querySelector('[data-close-tv-qr]')?.addEventListener('click', closeQrModal);
    modal.querySelector('[data-refresh-tv-qr]')?.addEventListener('click', () => openTvQrModal(options));
    modal.querySelector('[data-fallback-manual]')?.addEventListener('click', () => {
      const cb = pendingTvOnSuccess;
      closeQrModal();
      window.CineFluxAuth?.openModal('register', 'email', {
        reason: options.reason || 'manual',
        onSuccess: cb
      });
    });
  }

  /* ========================================================================
     PHONE / WEB SIDE — APPROVE TV QR CODE LOGIN IN 1 TAP!
     ======================================================================== */
  async function approveTvToken(tokenOrCode, isShortCode = false) {
    const user = window.CineFluxAuth?.getCurrentUser?.();
    if (!user) return { ok: false, error: 'Faça login no celular primeiro.' };

    let cpfTrial = null;
    let subscription = null;
    if (user.cpfHash) {
      cpfTrial = window.CineFluxBilling?.getCpfTrialRecord?.(user.cpfHash) || {
        cpfMasked: user.cpfMasked,
        trialStartedAt: user.trialStartedAt,
        trialExpiresAt: user.trialExpiresAt
      };
      try {
        const b = JSON.parse(localStorage.getItem('cineflux_billing_v1') || '{}');
        if (b.subscriptionsByCpf && b.subscriptionsByCpf[user.cpfHash]) {
          subscription = b.subscriptionsByCpf[user.cpfHash];
        }
      } catch {}
    }

    const body = isShortCode
      ? { shortCode: String(tokenOrCode || '').trim().toUpperCase(), account: user, cpfTrial, subscription }
      : { token: String(tokenOrCode || '').trim(), account: user, cpfTrial, subscription };

    const resp = await fetch('/api/tv-login/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return await resp.json();
  }

  function openPhoneApproveDialog(token) {
    const modal = ensureModalElement();
    const user = window.CineFluxAuth?.getCurrentUser?.();

    const renderDialog = () => {
      const curUser = window.CineFluxAuth?.getCurrentUser?.();
      modal.hidden = false;
      document.body.classList.add('no-scroll');

      if (!curUser) {
        modal.innerHTML = `
          <div class="modal-shell modal-shell-auth tv-qr-shell">
            <button class="modal-close-btn" type="button" data-close-phone-approve="1">✕</button>
            <div class="tv-qr-body">
              <span class="eyebrow-tag">📺 CONECTAR À SMART TV</span>
              <h2 class="tv-qr-heading">Entre ou Cadastre-se no Celular Primeiro</h2>
              <p class="auth-sub">Para enviar sua conta para a TV, faça login ou crie sua conta grátis com <strong>CPF (7 dias grátis)</strong> aqui no celular — assim que entrar, conectamos a TV na hora!</p>
              <div class="tv-qr-actions" style="flex-direction:column; width:100%;">
                <button class="btn btn-primary" type="button" data-phone-login-first="login" style="width:100%;">🔑 Já tenho conta — Entrar</button>
                <button class="btn btn-glass" type="button" data-phone-login-first="register" style="width:100%;">🎁 Criar Conta Grátis (7 dias por CPF)</button>
              </div>
            </div>
          </div>
        `;
        modal.querySelector('[data-close-phone-approve]')?.addEventListener('click', closeQrModal);
        modal.querySelectorAll('[data-phone-login-first]').forEach((btn) => {
          btn.addEventListener('click', () => {
            modal.hidden = true;
            window.CineFluxAuth?.openModal(btn.dataset.phoneLoginFirst, 'email', {
              reason: 'tv',
              onSuccess: () => openPhoneApproveDialog(token)
            });
          });
        });
        return;
      }

      if (!curUser.cpfHash) {
        modal.innerHTML = `
          <div class="modal-shell modal-shell-auth tv-qr-shell">
            <button class="modal-close-btn" type="button" data-close-phone-approve="1">✕</button>
            <div class="tv-qr-body">
              <span class="eyebrow-tag">📺 CONECTAR À SMART TV</span>
              <h2 class="tv-qr-heading">Confirme seu CPF antes de enviar para a TV</h2>
              <p class="auth-sub">Sua conta <strong>${curUser.name}</strong> ainda não vinculou o CPF para os 7 dias grátis.</p>
              <button class="btn btn-primary" type="button" data-phone-cpf-first="1" style="width:100%;">🪪 Informar CPF e Conectar na TV</button>
            </div>
          </div>
        `;
        modal.querySelector('[data-close-phone-approve]')?.addEventListener('click', closeQrModal);
        modal.querySelector('[data-phone-cpf-first]')?.addEventListener('click', () => {
          modal.hidden = true;
          window.CineFluxAuth?.openCpfLinkModal(() => openPhoneApproveDialog(token));
        });
        return;
      }

      modal.innerHTML = `
        <div class="modal-shell modal-shell-auth tv-qr-shell">
          <button class="modal-close-btn" type="button" data-close-phone-approve="1">✕</button>
          <div class="tv-qr-body">
            <span class="eyebrow-tag">📺 PAREAMENTO SMART TV</span>
            <h2 class="tv-qr-heading">Conectar esta conta na TV?</h2>
            <div class="tv-approve-account-card">
              <strong>👤 ${curUser.name}</strong>
              <span>${curUser.email || curUser.phoneDisplay || 'Conta Verificada'} · CPF ${curUser.cpfMasked || 'Verificado'}</span>
            </div>
            <p class="auth-sub">Ao confirmar, sua conta e seus 7 dias grátis / assinatura serão liberados instantaneamente na Smart TV.</p>
            <div id="tv-approve-err" class="form-error" hidden></div>
            <div class="tv-qr-actions" style="flex-direction:column; width:100%;">
              <button id="btn-confirm-tv-qr" class="btn btn-primary" type="button" style="width:100%;">✅ Sim, Logar na TV Agora</button>
              <button class="btn btn-ghost-sm" type="button" data-close-phone-approve="1" style="width:100%;">Cancelar</button>
            </div>
          </div>
        </div>
      `;

      modal.querySelectorAll('[data-close-phone-approve]').forEach((b) => b.addEventListener('click', closeQrModal));
      modal.querySelector('#btn-confirm-tv-qr')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const errEl = modal.querySelector('#tv-approve-err');
        btn.disabled = true;
        btn.textContent = 'Conectando sua conta na TV...';
        try {
          const res = await approveTvToken(token, false);
          if (!res || !res.ok) {
            btn.disabled = false;
            btn.textContent = '✅ Sim, Logar na TV Agora';
            if (errEl) {
              errEl.textContent = (res && res.error) || 'QR Code expirado. Gere um novo na TV e escaneie novamente.';
              errEl.hidden = false;
            }
            return;
          }
          // Clean ?tvlogin= from URL bar
          try { window.history.replaceState(null, '', window.location.pathname); } catch {}
          modal.innerHTML = `
            <div class="modal-shell modal-shell-auth tv-qr-shell">
              <button class="modal-close-btn" type="button" data-close-phone-approve="1">✕</button>
              <div class="tv-qr-body">
                <div style="font-size:3rem; line-height:1;">📺✅</div>
                <h2 class="tv-qr-heading">TV Conectada com Sucesso!</h2>
                <p class="auth-sub">Sua conta <strong>${curUser.name}</strong> já foi enviada para a Smart TV! Olhe para a tela da TV e bom filme! 🍿</p>
                <button class="btn btn-primary" type="button" data-close-phone-approve="1" style="width:100%;">Pronto</button>
              </div>
            </div>
          `;
          modal.querySelectorAll('[data-close-phone-approve]').forEach((b) => b.addEventListener('click', closeQrModal));
          window.CineFluxToast?.('📺 Conta enviada para a Smart TV!');
        } catch {
          btn.disabled = false;
          btn.textContent = '✅ Sim, Logar na TV Agora';
          if (errEl) {
            errEl.textContent = 'Erro de conexão. Tente novamente.';
            errEl.hidden = false;
          }
        }
      });
    };

    renderDialog();
  }

  function checkIncomingTvLoginParam() {
    if (document.body.classList.contains('is-smart-tv')) return;
    try {
      const params = new URLSearchParams(window.location.search || '');
      const token = (params.get('tvlogin') || '').trim();
      if (token && /^[a-f0-9]{16,64}$/i.test(token)) {
        setTimeout(() => openPhoneApproveDialog(token), 420);
      }
    } catch {}
  }

  document.addEventListener('DOMContentLoaded', checkIncomingTvLoginParam);

  return {
    openTvQrModal,
    closeQrModal,
    approveTvToken,
    isOpen: () => {
      const el = document.getElementById('tv-qr-login-modal');
      return Boolean(el && !el.hidden);
    }
  };
})();
