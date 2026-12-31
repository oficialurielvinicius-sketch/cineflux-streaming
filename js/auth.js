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
    mode: 'register', // 'register' | 'login' | 'otp' | 'cpf'
    regMethod: 'cpf', // 'cpf' | 'email' | 'phone'
    loginMethod: 'cpf', // 'cpf' | 'email' | 'phone'
    selectedPlan: 'premium-4k',
    pendingRegistration: null,
    pendingOnSuccess: null,
    fromPlayGate: false,
    otpCode: '',
    onAuthChange: null
  };

  // Pure-JS FIPS 180-4 SHA-256 (exact match with server.js hashCpf!)
  function sha256Sync(str) {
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
    const bytes = new TextEncoder().encode(String(str));
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const W = new Uint32Array(64);
    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
        const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H = [
        (H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0,
        (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0
      ];
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  function normalizeCpfDigits(val) {
    return String(val || '').replace(/\D/g, '').slice(0, 11);
  }

  function formatCPF(val) {
    const d = normalizeCpfDigits(val);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  function isValidCPF(raw) {
    const cpf = normalizeCpfDigits(raw);
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += parseInt(cpf[i], 10) * (10 - i);
    let d1 = (sum * 10) % 11;
    if (d1 === 10) d1 = 0;
    if (d1 !== parseInt(cpf[9], 10)) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += parseInt(cpf[i], 10) * (11 - i);
    let d2 = (sum * 10) % 11;
    if (d2 === 10) d2 = 0;
    return d2 === parseInt(cpf[10], 10);
  }

  function maskCPF(raw) {
    const d = normalizeCpfDigits(raw);
    if (d.length !== 11) return '***.***.***-**';
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  }

  function hashCpfSync(raw) {
    const d = normalizeCpfDigits(raw);
    return sha256Sync(`cineflux:cpf:v1:${d}`);
  }

  function isServerOnline() {
    return (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
  }

  const dom = {};

  function cacheDom() {
    dom.authModal = document.getElementById('auth-modal');
    dom.btnCloseAuth = document.getElementById('btn-close-auth');
    dom.authGateBanner = document.getElementById('auth-gate-banner');
    dom.authTabs = document.querySelectorAll('[data-auth-tab]');
    dom.panelRegister = document.getElementById('auth-panel-register');
    dom.panelLogin = document.getElementById('auth-panel-login');
    dom.panelOtp = document.getElementById('auth-panel-otp');
    dom.panelCpf = document.getElementById('auth-panel-cpf');

    // Register fields
    dom.regMethodBtns = document.querySelectorAll('[data-reg-method]');
    dom.regEmailGroup = document.getElementById('reg-email-group');
    dom.regPhoneGroup = document.getElementById('reg-phone-group');
    dom.regName = document.getElementById('reg-name');
    dom.regCpf = document.getElementById('reg-cpf');
    dom.regEmail = document.getElementById('reg-email');

    // Legacy CPF link fields
    dom.formLinkCpf = document.getElementById('form-link-cpf');
    dom.linkCpfInput = document.getElementById('link-cpf-input');
    dom.linkCpfError = document.getElementById('link-cpf-error');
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
    dom.loginCpfGroup = document.getElementById('login-cpf-group');
    dom.loginEmailGroup = document.getElementById('login-email-group');
    dom.loginPhoneGroup = document.getElementById('login-phone-group');
    dom.loginCpf = document.getElementById('login-cpf');
    dom.loginEmail = document.getElementById('login-email');
    dom.loginDdi = document.getElementById('login-ddi');
    dom.loginPhone = document.getElementById('login-phone');
    dom.loginPassword = document.getElementById('login-password');
    dom.loginTogglePass = document.getElementById('login-toggle-pass');
    dom.loginError = document.getElementById('login-error');
    dom.formLogin = document.getElementById('form-login');
    dom.btnRegisterSubmit = document.getElementById('btn-register-submit');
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
    if (dom.linkCpfError) dom.linkCpfError.hidden = true;

    dom.authTabs.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.authTab === mode);
    });

    dom.panelRegister.hidden = mode !== 'register';
    dom.panelLogin.hidden = mode !== 'login';
    dom.panelOtp.hidden = mode !== 'otp';
    if (dom.panelCpf) dom.panelCpf.hidden = mode !== 'cpf';
  }

  function setRegMethod(method) {
    state.regMethod = (method === 'email' || method === 'phone') ? method : 'cpf';
    dom.regError.hidden = true;
    dom.regMethodBtns.forEach((b) => b.classList.toggle('active', b.dataset.regMethod === state.regMethod));
    if (dom.regEmailGroup) dom.regEmailGroup.hidden = state.regMethod !== 'email';
    if (dom.regPhoneGroup) dom.regPhoneGroup.hidden = state.regMethod !== 'phone';
    if (dom.btnRegisterSubmit) {
      dom.btnRegisterSubmit.textContent = state.regMethod === 'cpf'
        ? 'Criar Conta Só com CPF (7 Dias Grátis)'
        : 'Continuar e Verificar Conta';
    }
    if (state.regMethod === 'email') dom.regEmail?.focus();
    else if (state.regMethod === 'phone') dom.regPhone?.focus();
    else dom.regCpf?.focus();
  }

  function setLoginMethod(method) {
    state.loginMethod = (method === 'email' || method === 'phone') ? method : 'cpf';
    dom.loginError.hidden = true;
    dom.loginMethodBtns.forEach((b) => b.classList.toggle('active', b.dataset.loginMethod === state.loginMethod));
    if (dom.loginCpfGroup) dom.loginCpfGroup.hidden = state.loginMethod !== 'cpf';
    if (dom.loginEmailGroup) dom.loginEmailGroup.hidden = state.loginMethod !== 'email';
    if (dom.loginPhoneGroup) dom.loginPhoneGroup.hidden = state.loginMethod !== 'phone';
    if (state.loginMethod === 'email') dom.loginEmail?.focus();
    else if (state.loginMethod === 'phone') dom.loginPhone?.focus();
    else dom.loginCpf?.focus();
  }

  function openModal(mode = 'register', method = null, options = {}) {
    if (!dom.authModal) cacheDom();
    state.pendingOnSuccess = typeof options.onSuccess === 'function' ? options.onSuccess : null;
    state.fromPlayGate = Boolean(options.reason === 'play');
    if (dom.authGateBanner) {
      dom.authGateBanner.hidden = !state.fromPlayGate;
    }
    setMode(mode);
    const chosenMethod = (method === 'cpf' || method === 'email' || method === 'phone') ? method : 'cpf';
    if (mode === 'register') setRegMethod(chosenMethod);
    if (mode === 'login') setLoginMethod(chosenMethod);
    dom.authModal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function openCpfLinkModal(onSuccess) {
    if (!dom.authModal) cacheDom();
    state.pendingOnSuccess = typeof onSuccess === 'function' ? onSuccess : null;
    state.fromPlayGate = true;
    if (dom.authGateBanner) dom.authGateBanner.hidden = true;
    if (dom.linkCpfInput) dom.linkCpfInput.value = '';
    setMode('cpf');
    dom.authModal.hidden = false;
    document.body.classList.add('no-scroll');
    dom.linkCpfInput?.focus();
  }

  function closeModal(clearPending = true) {
    if (!dom.authModal) return;
    dom.authModal.hidden = true;
    if (clearPending) {
      state.pendingOnSuccess = null;
      state.fromPlayGate = false;
    }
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
  async function handleRegisterSubmit(e) {
    e.preventDefault();
    dom.regError.hidden = true;

    const name = dom.regName.value.trim();
    const cpfDigits = normalizeCpfDigits(dom.regCpf ? dom.regCpf.value : '');
    const password = dom.regPassword.value;

    if (name.length < 2) {
      return showError(dom.regError, 'Digite seu nome completo (mínimo 2 letras).');
    }

    if (!isValidCPF(cpfDigits)) {
      return showError(dom.regError, 'Digite um CPF válido (11 dígitos) para liberar seus 7 dias grátis.');
    }

    const cpfHash = hashCpfSync(cpfDigits);
    const cpfMasked = maskCPF(cpfDigits);

    // Block duplicate signup with the same CPF (strict 1 free 7-day trial per CPF!)
    if (state.accounts.some((a) => a.cpfHash && a.cpfHash === cpfHash)) {
      return showError(dom.regError, 'Este CPF já possui uma conta cadastrada (limite de 1 teste grátis de 7 dias por CPF). Clique em "Entrar" para acessar!');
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
    } else if (state.regMethod === 'phone') {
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

    // Server-side anti-fraud CPF check (prevents creating multiple accounts across browsers/devices with same CPF!)
    if (isServerOnline()) {
      try {
        const resp = await fetch('/api/cpf-trial/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cpf: cpfDigits })
        });
        const data = await resp.json();
        if (!resp.ok || !data.valid) {
          return showError(dom.regError, (data && data.error) || 'CPF inválido. Confira os dígitos.');
        }
        if (data.alreadyUsed) {
          return showError(dom.regError, `O CPF ${data.cpfMasked || cpfMasked} já utilizou o teste grátis de 7 dias em outra conta. Faça login na sua conta existente!`);
        }
      } catch {
        // Offline / transient network fallback continues with local hash enforcement
      }
    }

    // Prepare OTP verification step (raw cpfDigits stays strictly in memory until claimed, NEVER persisted!)
    state.otpCode = generateOtp();
    state.pendingRegistration = {
      id: `user_${Date.now()}`,
      name,
      cpfDigits,
      cpfHash,
      cpfMasked,
      email,
      phone,
      phoneDisplay: phoneFull,
      primaryMethod: state.regMethod,
      passwordHash: simpleHash(password),
      plan: state.selectedPlan,
      verified: true,
      createdAt: new Date().toLocaleDateString('pt-BR')
    };

    // Fast 1-step registration when signing up with CPF only (no email/SMS OTP needed!)
    if (state.regMethod === 'cpf') {
      await finalizePendingRegistration();
      return;
    }

    dom.otpDestination.textContent = state.regMethod === 'email'
      ? `e-mail ${email}`
      : `SMS / WhatsApp ${phoneFull}`;
    dom.otpDemoCode.textContent = state.otpCode;
    dom.otpInputs.forEach((inp) => { inp.value = ''; });
    setMode('otp');
    dom.otpInputs[0]?.focus();
  }

  async function claimCpfTrialOnServer(cpfDigits, cpfHash, cpfMasked, accountId) {
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    // Local fallback preserves any previously recorded trial for this CPF hash
    const existingLocal = window.CineFluxBilling?.getCpfTrialRecord?.(cpfHash);
    let result = existingLocal
      ? {
          alreadyClaimed: true,
          cpfHash,
          cpfMasked: existingLocal.cpfMasked || cpfMasked,
          trialStartedAt: existingLocal.trialStartedAt,
          trialExpiresAt: existingLocal.trialExpiresAt
        }
      : {
          alreadyClaimed: false,
          cpfHash,
          cpfMasked,
          trialStartedAt: now,
          trialExpiresAt: now + SEVEN_DAYS_MS
        };

    if (isServerOnline()) {
      try {
        const resp = await fetch('/api/cpf-trial/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cpf: cpfDigits, accountId })
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok) {
          result = {
            alreadyClaimed: Boolean(data.alreadyClaimed),
            cpfHash: data.cpfHash || cpfHash,
            cpfMasked: data.cpfMasked || cpfMasked,
            trialStartedAt: data.trialStartedAt,
            trialExpiresAt: data.trialExpiresAt
          };
        }
      } catch {}
    }

    window.CineFluxBilling?.registerCpfTrial?.(result.cpfHash, {
      cpfMasked: result.cpfMasked,
      trialStartedAt: result.trialStartedAt,
      trialExpiresAt: result.trialExpiresAt
    });
    return result;
  }

  async function finalizePendingRegistration() {
    const pending = state.pendingRegistration;
    if (!pending) return;

    const rawCpf = pending.cpfDigits;
    const trialInfo = await claimCpfTrialOnServer(rawCpf, pending.cpfHash, pending.cpfMasked, pending.id);

    const newAccount = { ...pending };
    delete newAccount.cpfDigits; // NEVER persist raw CPF in storage!
    newAccount.cpfHash = trialInfo.cpfHash;
    newAccount.cpfMasked = trialInfo.cpfMasked;
    newAccount.trialStartedAt = trialInfo.trialStartedAt;
    newAccount.trialExpiresAt = trialInfo.trialExpiresAt;

    state.accounts.push(newAccount);
    state.currentUser = newAccount;
    state.pendingRegistration = null;
    saveAccounts();

    // Reset form
    dom.formRegister.reset();
    dom.strengthBar.style.width = '0%';
    dom.strengthLabel.textContent = '';

    const onDone = state.pendingOnSuccess;
    const fromPlay = state.fromPlayGate;
    closeModal(true);
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(newAccount, 'registered', { fromPlayGate: fromPlay });
    if (window.CineFluxToast) {
      const daysLeft = Math.max(0, Math.ceil((trialInfo.trialExpiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
      window.CineFluxToast(
        daysLeft > 0
          ? `🎉 Conta criada! Você ganhou ${daysLeft} dias grátis neste CPF (${trialInfo.cpfMasked}).`
          : `Conta ativada! O teste gratuito deste CPF (${trialInfo.cpfMasked}) já havia encerrado.`
      );
    }
    if (typeof onDone === 'function') {
      setTimeout(() => onDone(), 60);
    }
  }

  async function handleConfirmOtp() {
    dom.otpError.hidden = true;
    const entered = [...dom.otpInputs].map((i) => i.value.trim()).join('');
    if (entered.length < 6) {
      return showError(dom.otpError, 'Digite os 6 dígitos do código de verificação.');
    }
    if (entered !== state.otpCode) {
      return showError(dom.otpError, 'Código incorreto. Verifique o código exibido acima e tente novamente.');
    }
    await finalizePendingRegistration();
  }

  async function syncCurrentUserTrialFromServer() {
    const u = state.currentUser;
    if (!u || !u.cpfHash || !isServerOnline()) return;
    try {
      const resp = await fetch('/api/cpf-trial/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpfHash: u.cpfHash })
      });
      const data = await resp.json();
      if (resp.ok && data && data.ok) {
        if (data.found) {
          u.trialStartedAt = data.trialStartedAt;
          u.trialExpiresAt = data.trialExpiresAt;
          if (data.cpfMasked) u.cpfMasked = data.cpfMasked;
          saveAccounts();
          window.CineFluxBilling?.registerCpfTrial?.(u.cpfHash, {
            cpfMasked: u.cpfMasked,
            trialStartedAt: u.trialStartedAt,
            trialExpiresAt: u.trialExpiresAt
          });
        }
        if (data.subscription && data.subscription.active) {
          window.CineFluxBilling?.syncServerSubscription?.(u.cpfHash, data.subscription);
        }
      }
    } catch {}
  }

  async function handleLinkCpfSubmit(e) {
    e.preventDefault();
    if (dom.linkCpfError) dom.linkCpfError.hidden = true;
    if (!state.currentUser) return;

    const cpfDigits = normalizeCpfDigits(dom.linkCpfInput ? dom.linkCpfInput.value : '');
    if (!isValidCPF(cpfDigits)) {
      return showError(dom.linkCpfError, 'Digite um CPF válido (11 dígitos).');
    }

    const cpfHash = hashCpfSync(cpfDigits);
    const cpfMasked = maskCPF(cpfDigits);
    if (state.accounts.some((a) => a.id !== state.currentUser.id && a.cpfHash === cpfHash)) {
      return showError(dom.linkCpfError, 'Este CPF já está vinculado a outra conta CINEFLUX.');
    }

    const trialInfo = await claimCpfTrialOnServer(cpfDigits, cpfHash, cpfMasked, state.currentUser.id);
    state.currentUser.cpfHash = trialInfo.cpfHash;
    state.currentUser.cpfMasked = trialInfo.cpfMasked;
    state.currentUser.trialStartedAt = trialInfo.trialStartedAt;
    state.currentUser.trialExpiresAt = trialInfo.trialExpiresAt;
    saveAccounts();

    const onDone = state.pendingOnSuccess;
    const fromPlay = state.fromPlayGate;
    closeModal(true);
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(state.currentUser, 'cpf-linked', { fromPlayGate: fromPlay });
    if (typeof onDone === 'function') {
      setTimeout(() => onDone(), 60);
    }
  }

  /* ========================================================================
     LOGIN FLOW (CPF, E-mail or Phone — with cross-device cloud refresh!)
     ======================================================================== */
  async function refreshAccountsFromServerOnce() {
    if (!isServerOnline()) return;
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      const data = await r.json();
      if (r.ok && data && data.data && typeof data.data.cineflux_accounts_v1 === 'string') {
        const remote = JSON.parse(data.data.cineflux_accounts_v1);
        if (Array.isArray(remote) && remote.length) {
          state.accounts = remote;
          localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(remote));
        }
      }
    } catch {}
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    dom.loginError.hidden = true;

    const password = dom.loginPassword.value;
    if (!password) {
      return showError(dom.loginError, 'Digite sua senha.');
    }

    const findMatchingAccount = () => {
      if (state.loginMethod === 'cpf') {
        const cpfDigits = normalizeCpfDigits(dom.loginCpf ? dom.loginCpf.value : '');
        if (!isValidCPF(cpfDigits)) return { err: 'Informe um CPF válido (11 dígitos).' };
        const cpfHash = hashCpfSync(cpfDigits);
        return { acc: state.accounts.find((a) => a.cpfHash && a.cpfHash === cpfHash) || null };
      }
      if (state.loginMethod === 'email') {
        const email = dom.loginEmail.value.trim().toLowerCase();
        if (!isValidEmail(email)) return { err: 'Informe um e-mail válido.' };
        return { acc: state.accounts.find((a) => a.email && a.email === email) || null };
      }
      const digits = normalizePhoneDigits(dom.loginPhone.value);
      if (!isValidPhone(digits)) return { err: 'Informe seu telefone com DDD.' };
      const phone = `${dom.loginDdi.value}${digits}`;
      return { acc: state.accounts.find((a) => a.phone && a.phone === phone) || null };
    };

    let lookup = findMatchingAccount();
    if (lookup.err) return showError(dom.loginError, lookup.err);
    if (!lookup.acc) {
      await refreshAccountsFromServerOnce();
      lookup = findMatchingAccount();
    }
    const found = lookup.acc;

    if (!found) {
      return showError(dom.loginError, 'Conta não encontrada. Crie uma conta gratuitamente na aba "Criar Conta".');
    }
    if (found.passwordHash !== simpleHash(password)) {
      return showError(dom.loginError, 'Senha incorreta. Tente novamente.');
    }

    state.currentUser = found;
    saveAccounts();
    await syncCurrentUserTrialFromServer();

    dom.formLogin.reset();
    const onDone = state.pendingOnSuccess;
    const fromPlay = state.fromPlayGate;
    closeModal(true);
    syncAuthControls();
    if (typeof state.onAuthChange === 'function') state.onAuthChange(found, 'login', { fromPlayGate: fromPlay });
    if (window.CineFluxToast) window.CineFluxToast(`Bem-vindo(a) de volta, ${found.name}!`);
    if (typeof onDone === 'function') {
      setTimeout(() => onDone(), 60);
    }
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
      openModal('register', 'cpf');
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
        <h3>Credenciais &amp; Teste Grátis por CPF</h3>
        <div class="settings-row account-cred-row">
          <div>
            <strong>🪪 CPF Vinculado (7 dias grátis)</strong>
            <p>${u.cpfMasked || 'Ainda não informado — informe para liberar o Play'}</p>
          </div>
          ${u.cpfHash
            ? '<span class="tech-badge tech-dub">VERIFICADO</span>'
            : '<button id="btn-account-link-cpf" class="btn btn-primary btn-sm" type="button">Informar CPF</button>'
          }
        </div>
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

    document.getElementById('btn-account-link-cpf')?.addEventListener('click', () => {
      closeAccountModal();
      openCpfLinkModal();
    });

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
      openModal('register', 'cpf');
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

    // Phone & CPF auto-formatting masks
    [dom.regPhone, dom.loginPhone].forEach((input) => {
      input.addEventListener('input', () => {
        input.value = formatPhoneBR(input.value);
      });
    });
    [dom.regCpf, dom.loginCpf, dom.linkCpfInput].forEach((input) => {
      if (!input) return;
      input.addEventListener('input', () => {
        input.value = formatCPF(input.value);
      });
    });
    dom.formLinkCpf?.addEventListener('submit', handleLinkCpfSubmit);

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

    // Global entry triggers (default to fastest CPF tab; Email & Phone 1 click away!)
    dom.btnNavAuth?.addEventListener('click', () => openModal('register', 'cpf'));
    dom.btnNavLogin?.addEventListener('click', () => openModal('login', 'cpf'));
    document.getElementById('btn-mobile-auth')?.addEventListener('click', () => {
      const dr = document.getElementById('mobile-drawer');
      if (dr) dr.hidden = true;
      if (state.currentUser) {
        if (!state.currentUser.cpfHash) openCpfLinkModal();
        else openAccountModal();
      } else {
        openModal('register', 'cpf');
      }
    });
    dom.btnPopoverAccount?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openAccountModal();
    });
    dom.btnPopoverLogout?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      logout();
    });
    document.getElementById('footer-open-auth')?.addEventListener('click', () => openModal('register', 'cpf'));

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
    if (state.currentUser && state.currentUser.cpfHash) {
      syncCurrentUserTrialFromServer();
    }
  }

  function reloadFromStorage() {
    loadAccounts();
    syncAuthControls();
  }

  return {
    init,
    openModal,
    openCpfLinkModal,
    openAccountModal,
    logout,
    reloadFromStorage,
    syncCurrentUserTrialFromServer,
    isValidCPF,
    formatCPF,
    maskCPF,
    hashCpfSync,
    getCurrentUser: () => state.currentUser,
    isModalOpen: () => (dom.authModal && !dom.authModal.hidden) || (dom.accountModal && !dom.accountModal.hidden)
  };
})();
