/**
 * CINEFLUX — Account Registration & Authentication Module
 * Supports signing up and signing in using either E-mail or Phone Number (with auto BR mask + DDI),
 * password strength meter, simulated 6-digit OTP verification, plan selection,
 * and a "Minha Conta" management panel persisted in localStorage.
 */
window.CineFluxAuth = (function () {
  const ACCOUNTS_KEY = 'cineflux_accounts_v1';
  const SESSION_KEY = 'cineflux_session_v1';

  const state = {
    accounts: [],
    currentUser: null,
    mode: 'register', // 'register' | 'login'
    regMethod: 'email', // 'email' | 'phone'
    loginMethod: 'email', // 'email' | 'phone'
    selectedPlan: 'premium-4k',
    pendingRegistration: null,
    otpCode: '',
    onAuthChange: null
  };

  const dom = {};

  function cacheDom() {
    dom.authModal = document.getElementById('auth-modal');
    dom.btnCloseAuth = document.getElementById('btn-close-auth');
    dom.authTabs = document.querySelectorAll('[data-auth-tab]');
    dom.panelRegister = document.getElementById('auth-panel-register');
    dom.panelLogin = document.getElementById('auth-panel-login');
    dom.panelOtp = document.getElementById('auth-panel-otp');

    // Register fields
    dom.regMethodBtns = document.querySelectorAll('[data-reg-method]');
    dom.regEmailGroup = document.getElementById('reg-email-group');
    dom.regPhoneGroup = document.getElementById('reg-phone-group');
    dom.regName = document.getElementById('reg-name');
    dom.regEmail = document.getElementById('reg-email');
    dom.regDdi = document.getElementById('reg-ddi');
    dom.regPhone = document.getElementById('reg-phone');
    dom.regPassword = document.getElementById('reg-password');
    dom.regTogglePass = document.getElementById('reg-toggle-pass');
    dom.strengthBar = document.getElementById('pass-strength-bar');
    dom.strengthLabel = document.getElementById('pass-strength-label');
    dom.planCards = document.querySelectorAll('[data-plan-choice]');
    dom.regTerms = document.getElementById('reg-terms');
    dom.regError = document.getElementById('reg-error');
    dom.formRegister = document.getElementById('form-register');

    // OTP fields
    dom.otpDestination = document.getElementById('otp-destination');
    dom.otpDemoCode = document.getElementById('otp-demo-code');
    dom.btnAutofillOtp = document.getElementById('btn-autofill-otp');
    dom.otpInputs = document.querySelectorAll('.otp-box');
    dom.otpError = document.getElementById('otp-error');
    dom.btnConfirmOtp = document.getElementById('btn-confirm-otp');
    dom.btnBackFromOtp = document.getElementById('btn-back-from-otp');
    dom.btnResendOtp = document.getElementById('btn-resend-otp');

    // Login fields
    dom.loginMethodBtns = document.querySelectorAll('[data-login-method]');
    dom.loginEmailGroup = document.getElementById('login-email-group');
    dom.loginPhoneGroup = document.getElementById('login-phone-group');
    dom.loginEmail = document.getElementById('login-email');
    dom.loginDdi = document.getElementById('login-ddi');
    dom.loginPhone = document.getElementById('login-phone');
    dom.loginPassword = document.getElementById('login-password');
    dom.loginTogglePass = document.getElementById('login-toggle-pass');
    dom.loginError = document.getElementById('login-error');
    dom.formLogin = document.getElementById('form-login');
    dom.btnSwitchToRegister = document.getElementById('btn-switch-to-register');
    dom.btnSwitchToLogin = document.getElementById('btn-switch-to-login');

    // Account modal
    dom.accountModal = document.getElementById('account-modal');
    dom.btnCloseAccount = document.getElementById('btn-close-account');
    dom.accountBody = document.getElementById('account-modal-body');

    // Navbar / Gate triggers
    dom.navGuestAuth = document.getElementById('nav-guest-auth');
    dom.navProfileWrap = document.getElementById('nav-profile-wrap');
    dom.btnNavAuth = document.getElementById('btn-nav-auth');
    dom.btnNavLogin = document.getElementById('btn-nav-login');
    dom.btnPopoverAccount = document.getElementById('btn-popover-account');
    dom.btnPopoverLogout = document.getElementById('btn-popover-logout');
  }

  /* ========================================================================
     STORAGE & VALIDATION HELPERS
     ======================================================================== */
  function loadAccounts() {
    try {
      state.accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
      const sessionId = localStorage.getItem(SESSION_KEY);
      if (sessionId) {
        state.currentUser = state.accounts.find((a) => a.id === sessionId) || null;
      }
    } catch (e) {
      state.accounts = [];
      state.currentUser = null;
    }
  }

  function saveAccounts() {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts));
      if (state.currentUser) {
        localStorage.setItem(SESSION_KEY, state.currentUser.id);
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {
      // ignore storage errors
    }
  }

  function normalizePhoneDigits(value) {
    return (value || '').replace(/\D/g, '');
  }

  function formatPhoneBR(value) {
    const digits = normalizePhoneDigits(value).slice(0, 11);
    if (digits.length <= 2) return digits ? `(${digits}` : '';
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((email || '').trim());
  }

  function isValidPhone(digits) {
    return digits.length >= 10 && digits.length <= 11;
  }

  function evalPasswordStrength(pass) {
    let score = 0;
    if (pass.length >= 6) score++;
    if (pass.length >= 9) score++;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score++;
    if (/\d/.test(pass) || /[^A-Za-z0-9]/.test(pass)) score++;
    if (score <= 1) return { level: 1, label: 'Fraca', color: '#ef4444', width: '28%' };
    if (score === 2) return { level: 2, label: 'Razoável', color: '#f59e0b', width: '56%' };
    if (score === 3) return { level: 3, label: 'Boa', color: '#22c55e', width: '80%' };
    return { level: 4, label: 'Muito Forte', color: '#a855f7', width: '100%' };
  }

  function generateOtp() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function simpleHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `cf_${(h >>> 0).toString(16)}`;
  }

  /* ========================================================================
     UI SWITCHING (Register / Login / OTP)
     ======================================================================== */
  function setMode(mode) {
    state.mode = mode;
    dom.regError.hidden = true;
    dom.loginError.hidden = true;
    dom.otpError.hidden = true;

    dom.authTabs.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.authTab === mode);
    });

    dom.panelRegister.hidden = mode !== 'register';
    dom.panelLogin.hidden = mode !== 'login';
    dom.panelOtp.hidden = mode !== 'otp';
  }

  function setRegMethod(method) {
    state.regMethod = method;
    dom.regError.hidden = true;
    dom.regMethodBtns.forEach((b) => b.classList.toggle('active', b.dataset.regMethod === method));
    dom.regEmailGroup.hidden = method !== 'email';
    dom.regPhoneGroup.hidden = method !== 'phone';
    if (method === 'email') dom.regEmail.focus();
    else dom.regPhone.focus();
  }

  function setLoginMethod(method) {
    state.loginMethod = method;
    dom.loginError.hidden = true;
    dom.loginMethodBtns.forEach((b) => b.classList.toggle('active', b.dataset.loginMethod === method));
    dom.loginEmailGroup.hidden = method !== 'email';
    dom.loginPhoneGroup.hidden = method !== 'phone';
    if (method === 'email') dom.loginEmail.focus();
    else dom.loginPhone.focus();
  }

  function openModal(mode = 'register', method = null) {
    if (!dom.authModal) cacheDom();
    setMode(mode);
    if (method === 'email' || method === 'phone') {
      if (mode === 'register') setRegMethod(method);
      if (mode === 'login') setLoginMethod(method);
    }
    dom.authModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeModal() {
    if (!dom.authModal) return;
    dom.authModal.hidden = true;
    syncBodyScroll();
  }

  function syncBodyScroll() {
    const anyOpen =
      (dom.authModal && !dom.authModal.hidden) ||
      (dom.accountModal && !dom.accountModal.hidden) ||
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  function showError(el, msg) {
    el.textContent = msg;
    el.hidden = false;
  }

  /* ========================================================================
     REGISTRATION & OTP VERIFICATION FLOW
     ======================================================================== */
  function handleRegisterSubmit(e) {
    e.preventDefault();
    dom.regError.hidden = true;

    const name = dom.regName.value.trim();
    const password = dom.regPassword.value;

    if (name.length < 2) {
      return showError(dom.regError, 'Digite seu nome completo (mínimo 2 letras).');
    }

    let email = '';
    let phone = '';
    let phoneFull = '';

    if (state.regMethod === 'email') {
      email = dom.regEmail.value.trim().toLowerCase();
      if (!isValidEmail(email)) {
        return showError(dom.regError, 'Digite um endereço de e-mail válido (ex: nome@email.com).');
      }
      if (state.accounts.some((a) => a.email && a.email === email)) {
        return showError(dom.regError, 'Este e-mail já está cadastrado. Clique em "Entrar" para acessar sua conta.');
      }
    } else {
      const digits = normalizePhoneDigits(dom.regPhone.value);
      if (!isValidPhone(digits)) {
        return showError(dom.regError, 'Digite um número de telefone válido com DDD (10 ou 11 dígitos).');
      }
      const ddi = dom.regDdi.value;
      phone = `${ddi}${digits}`;
      phoneFull = `${ddi} ${formatPhoneBR(digits)}`;
      if (state.accounts.some((a) => a.phone && a.phone === phone)) {
        return showError(dom.regError, 'Este número de telefone já possui conta. Clique em "Entrar" para acessar.');
      }
    }

    if (password.length < 6) {
      return showError(dom.regError, 'A senha precisa ter pelo menos 6 caracteres.');
    }
    if (!dom.regTerms.checked) {
      return showError(dom.regError, 'Aceite os Termos de Uso do CineFlux para continuar.');
    }

    // Prepare OTP verification step
    state.otpCode = generateOtp();
    state.pendingRegistration = {
      id: `user_${Date.now()}`,
      name,
      email,
      phone,
      phoneDisplay: phoneFull,
      primaryMethod: state.regMethod,
      passwordHash: simpleHash(password),
      plan: state.selectedPlan,
      verified: true,
      createdAt: new Date().toLocaleDateString('pt-BR')
    };

    dom.otpDestination.textContent = state.regMethod === 'email'
      ? `e-mail ${email}`
      : `SMS / WhatsApp ${phoneFull}`;
    dom.otpDemoCode.textContent = state.otpCode;
    dom.otpInputs.forEach((inp) => { inp.value = ''; });
    setMode('otp');
    dom.otpInputs[0]?.focus();
  }

  function handleConfirmOtp() {
    dom.otpError.hidden = true;
    const entered = [...dom.otpInputs].map((i) => i.value.trim()).join('');
    if (entered.length < 6) {
      return showError(dom.otpError, 'Digite os 6 dígitos do código de verificação.');
    }
    if (entered !== state.otpCode) {
      return showError(dom.otpError, 'Código incorreto. Verifique o código exibido acima e tente novamente.');
    }

    const newAccount = state.pendingRegistration;
    if (!newAccount) return;

    state.accounts.push(newAccount);
    state.currentUser = newAccount;
    state.pendingRegistration = null;
    saveAccounts();

    // Reset form
    dom.formRegister.reset();
    dom.strengthBar.style.width = '0%';
    dom.strengthLabel.textContent = '';

    closeModal();
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(newAccount, 'registered');
    if (window.CineFluxToast) {
      const via = newAccount.primaryMethod === 'email' ? 'E-mail' : 'Telefone';
      window.CineFluxToast(`Conta criada com sucesso via ${via}! Bem-vindo(a), ${newAccount.name}.`);
    }
  }

  /* ========================================================================
     LOGIN FLOW (E-mail or Phone)
     ======================================================================== */
  function handleLoginSubmit(e) {
    e.preventDefault();
    dom.loginError.hidden = true;

    const password = dom.loginPassword.value;
    if (!password) {
      return showError(dom.loginError, 'Digite sua senha.');
    }

    let found = null;
    if (state.loginMethod === 'email') {
      const email = dom.loginEmail.value.trim().toLowerCase();
      if (!isValidEmail(email)) {
        return showError(dom.loginError, 'Informe um e-mail válido.');
      }
      found = state.accounts.find((a) => a.email && a.email === email);
    } else {
      const digits = normalizePhoneDigits(dom.loginPhone.value);
      if (!isValidPhone(digits)) {
        return showError(dom.loginError, 'Informe seu telefone com DDD.');
      }
      const phone = `${dom.loginDdi.value}${digits}`;
      found = state.accounts.find((a) => a.phone && a.phone === phone);
    }

    if (!found) {
      return showError(dom.loginError, 'Conta não encontrada. Crie uma conta gratuitamente na aba "Criar Conta".');
    }
    if (found.passwordHash !== simpleHash(password)) {
      return showError(dom.loginError, 'Senha incorreta. Tente novamente.');
    }

    state.currentUser = found;
    saveAccounts();
    dom.formLogin.reset();
    closeModal();
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(found, 'login');
    if (window.CineFluxToast) window.CineFluxToast(`Bem-vindo(a) de volta, ${found.name}!`);
  }

  function logout() {
    const prevName = state.currentUser ? state.currentUser.name : '';
    state.currentUser = null;
    saveAccounts();
    closeAccountModal();
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(null, 'logout');
    if (window.CineFluxToast) window.CineFluxToast(`Você saiu da conta${prevName ? ` (${prevName})` : ''}.`);
  }

  /* ========================================================================
     ACCOUNT MANAGEMENT MODAL ("Minha Conta" — Link secondary Email/Phone)
     ======================================================================== */
  function openAccountModal() {
    if (!state.currentUser) {
      openModal('register', 'email');
      return;
    }
    renderAccountModal();
    dom.accountModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeAccountModal() {
    if (!dom.accountModal) return;
    dom.accountModal.hidden = true;
    syncBodyScroll();
  }

  function renderAccountModal() {
    const u = state.currentUser;
    if (!u) return;
    const planLabel = u.plan === 'premium-4k' ? 'Premium 4K UHD + Dolby Vision' : 'Padrão Full HD 1080p';
    const initial = u.name.trim().charAt(0).toUpperCase();

    dom.accountBody.innerHTML = `
      <span class="eyebrow-tag">CENTRAL DO ASSINANTE</span>
      <h2>Minha Conta CINEFLUX</h2>

      <div class="account-hero-card">
        <div class="account-avatar-lg">${initial}</div>
        <div class="account-hero-info">
          <div class="account-name-row">
            <strong>${u.name}</strong>
            <span class="status-pill status-live">✓ Verificada</span>
          </div>
          <span class="account-plan-text">${planLabel}</span>
          <span class="account-since">Membro desde ${u.createdAt}</span>
        </div>
      </div>

      <div class="settings-card">
        <h3>Credenciais de Acesso</h3>
        <div class="settings-row account-cred-row">
          <div>
            <strong>📧 E-mail</strong>
            <p>${u.email || 'Nenhum e-mail vinculado'}</p>
          </div>
          ${u.email
            ? '<span class="tech-badge tech-dub">CONECTADO</span>'
            : `<div class="inline-link-form">
                 <input id="link-email-input" type="email" class="text-input" placeholder="seu@email.com">
                 <button id="btn-link-email" class="btn btn-primary btn-sm" type="button">Vincular</button>
               </div>`
          }
        </div>
        <div class="settings-row account-cred-row">
          <div>
            <strong>📱 Telefone / WhatsApp</strong>
            <p>${u.phoneDisplay || 'Nenhum telefone vinculado'}</p>
          </div>
          ${u.phoneDisplay
            ? '<span class="tech-badge tech-dub">CONECTADO</span>'
            : `<div class="inline-link-form">
                 <input id="link-phone-input" type="tel" class="text-input" placeholder="(11) 99999-9999" maxlength="15">
                 <button id="btn-link-phone" class="btn btn-primary btn-sm" type="button">Vincular</button>
               </div>`
          }
        </div>
      </div>

      <div class="settings-card">
        <h3>Plano de Transmissão</h3>
        <div class="settings-row">
          <div>
            <strong>Plano Atual</strong>
            <p>Alterne a qualidade máxima da sua conta.</p>
          </div>
          <select id="account-plan-select" class="filter-select">
            <option value="premium-4k" ${u.plan === 'premium-4k' ? 'selected' : ''}>Premium 4K UHD (4 telas)</option>
            <option value="standard-hd" ${u.plan === 'standard-hd' ? 'selected' : ''}>Padrão Full HD (2 telas)</option>
          </select>
        </div>
      </div>

      <div class="account-footer-actions">
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button id="btn-account-tv" class="btn btn-glass btn-sm" type="button">📺 Smart TV & Telas</button>
          <button id="btn-account-referral" class="btn btn-glass btn-sm" type="button">🎁 Indique e Ganhe</button>
          <button id="btn-account-new" class="btn btn-ghost-sm" type="button">+ Outra Conta</button>
        </div>
        <button id="btn-account-logout" class="btn btn-primary btn-sm" type="button">Sair da Conta</button>
      </div>
    `;

    // Bind secondary Email/Phone linking
    const linkEmailBtn = document.getElementById('btn-link-email');
    if (linkEmailBtn) {
      linkEmailBtn.addEventListener('click', () => {
        const val = document.getElementById('link-email-input').value.trim().toLowerCase();
        if (!isValidEmail(val)) return window.CineFluxToast?.('Digite um e-mail válido.');
        if (state.accounts.some((a) => a.email === val && a.id !== u.id)) {
          return window.CineFluxToast?.('Este e-mail já está em uso em outra conta.');
        }
        u.email = val;
        saveAccounts();
        renderAccountModal();
        window.CineFluxToast?.('E-mail vinculado com sucesso! Agora você pode entrar por e-mail ou telefone.');
      });
    }

    const linkPhoneInput = document.getElementById('link-phone-input');
    if (linkPhoneInput) {
      linkPhoneInput.addEventListener('input', () => {
        linkPhoneInput.value = formatPhoneBR(linkPhoneInput.value);
      });
    }

    const linkPhoneBtn = document.getElementById('btn-link-phone');
    if (linkPhoneBtn) {
      linkPhoneBtn.addEventListener('click', () => {
        const digits = normalizePhoneDigits(linkPhoneInput.value);
        if (!isValidPhone(digits)) return window.CineFluxToast?.('Digite um telefone válido com DDD.');
        const fullKey = `+55${digits}`;
        if (state.accounts.some((a) => a.phone === fullKey && a.id !== u.id)) {
          return window.CineFluxToast?.('Este telefone já está em uso em outra conta.');
        }
        u.phone = fullKey;
        u.phoneDisplay = `+55 ${formatPhoneBR(digits)}`;
        saveAccounts();
        renderAccountModal();
        window.CineFluxToast?.('Telefone vinculado com sucesso! Agora você pode entrar por telefone ou e-mail.');
      });
    }

    document.getElementById('account-plan-select')?.addEventListener('change', (e) => {
      u.plan = e.target.value;
      saveAccounts();
      renderAccountModal();
      window.CineFluxToast?.('Plano atualizado com sucesso!');
    });

    document.getElementById('btn-account-logout')?.addEventListener('click', logout);
    document.getElementById('btn-account-tv')?.addEventListener('click', () => {
      closeAccountModal();
      window.CineFluxFeatures?.openTvDevicesModal();
    });
    document.getElementById('btn-account-referral')?.addEventListener('click', () => {
      closeAccountModal();
      window.CineFluxFeatures?.openReferralModal();
    });
    document.getElementById('btn-account-new')?.addEventListener('click', () => {
      closeAccountModal();
      openModal('register', 'email');
    });
  }

  /* ========================================================================
     SYNC NAVBAR & POPOVER TRIGGERS
     ======================================================================== */
  function syncAuthControls() {
    const loggedIn = !!state.currentUser;
    if (dom.navGuestAuth) dom.navGuestAuth.hidden = loggedIn;
    if (dom.navProfileWrap) dom.navProfileWrap.hidden = !loggedIn;
  }

  function bindEvents() {
    dom.btnCloseAuth.addEventListener('click', closeModal);
    dom.authModal.addEventListener('click', (e) => { if (e.target === dom.authModal) closeModal(); });

    dom.btnCloseAccount.addEventListener('click', closeAccountModal);
    dom.accountModal.addEventListener('click', (e) => { if (e.target === dom.accountModal) closeAccountModal(); });

    dom.authTabs.forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.authTab));
    });
    dom.btnSwitchToRegister.addEventListener('click', () => setMode('register'));
    dom.btnSwitchToLogin.addEventListener('click', () => setMode('login'));

    dom.regMethodBtns.forEach((btn) => {
      btn.addEventListener('click', () => setRegMethod(btn.dataset.regMethod));
    });
    dom.loginMethodBtns.forEach((btn) => {
      btn.addEventListener('click', () => setLoginMethod(btn.dataset.loginMethod));
    });

    // Phone auto-formatting mask
    [dom.regPhone, dom.loginPhone].forEach((input) => {
      input.addEventListener('input', () => {
        input.value = formatPhoneBR(input.value);
      });
    });

    // Show/hide password toggles
    const toggleEye = (input, btn) => {
      const isPass = input.type === 'password';
      input.type = isPass ? 'text' : 'password';
      btn.textContent = isPass ? 'Ocultar' : 'Mostrar';
    };
    dom.regTogglePass.addEventListener('click', () => toggleEye(dom.regPassword, dom.regTogglePass));
    dom.loginTogglePass.addEventListener('click', () => toggleEye(dom.loginPassword, dom.loginTogglePass));

    // Live password strength bar
    dom.regPassword.addEventListener('input', () => {
      const val = dom.regPassword.value;
      if (!val) {
        dom.strengthBar.style.width = '0%';
        dom.strengthLabel.textContent = '';
        return;
      }
      const res = evalPasswordStrength(val);
      dom.strengthBar.style.width = res.width;
      dom.strengthBar.style.background = res.color;
      dom.strengthLabel.textContent = `Força da senha: ${res.label}`;
      dom.strengthLabel.style.color = res.color;
    });

    // Plan selection cards
    dom.planCards.forEach((card) => {
      card.addEventListener('click', () => {
        state.selectedPlan = card.dataset.planChoice;
        dom.planCards.forEach((c) => c.classList.toggle('active', c === card));
      });
    });

    // Form submits
    dom.formRegister.addEventListener('submit', handleRegisterSubmit);
    dom.formLogin.addEventListener('submit', handleLoginSubmit);

    // OTP boxes smart navigation & paste
    dom.otpInputs.forEach((box, idx) => {
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '').slice(-1);
        if (box.value && idx < dom.otpInputs.length - 1) {
          dom.otpInputs[idx + 1].focus();
        }
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && idx > 0) {
          dom.otpInputs[idx - 1].focus();
        } else if (e.key === 'Enter') {
          handleConfirmOtp();
        }
      });
      box.addEventListener('paste', (e) => {
        const text = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
        if (text.length) {
          e.preventDefault();
          text.split('').forEach((ch, i) => {
            if (dom.otpInputs[i]) dom.otpInputs[i].value = ch;
          });
          dom.otpInputs[Math.min(text.length, 5)].focus();
        }
      });
    });

    dom.btnAutofillOtp.addEventListener('click', () => {
      state.otpCode.split('').forEach((ch, i) => {
        if (dom.otpInputs[i]) dom.otpInputs[i].value = ch;
      });
      dom.otpError.hidden = true;
    });
    dom.btnConfirmOtp.addEventListener('click', handleConfirmOtp);
    dom.btnBackFromOtp.addEventListener('click', () => setMode('register'));
    dom.btnResendOtp.addEventListener('click', () => {
      state.otpCode = generateOtp();
      dom.otpDemoCode.textContent = state.otpCode;
      window.CineFluxToast?.(`Novo código enviado: ${state.otpCode}`);
    });

    // Global entry triggers
    dom.btnNavAuth?.addEventListener('click', () => openModal('register', 'email'));
    dom.btnNavLogin?.addEventListener('click', () => openModal('login', 'email'));
    dom.btnPopoverAccount?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openAccountModal();
    });
    dom.btnPopoverLogout?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      logout();
    });
    document.getElementById('footer-open-auth')?.addEventListener('click', () => openModal('register', 'email'));

    // Escape key closes auth/account modals
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.authModal.hidden) closeModal();
        else if (!dom.accountModal.hidden) closeAccountModal();
      }
    });
  }

  function init(callbacks = {}) {
    cacheDom();
    state.onAuthChange = callbacks.onAuthChange;
    loadAccounts();
    bindEvents();
    syncAuthControls();
  }

  function reloadFromStorage() {
    loadAccounts();
    syncAuthControls();
  }

  return {
    init,
    openModal,
    openAccountModal,
    logout,
    reloadFromStorage,
    getCurrentUser: () => state.currentUser,
    isModalOpen: () => (dom.authModal && !dom.authModal.hidden) || (dom.accountModal && !dom.accountModal.hidden)
  };
})();
