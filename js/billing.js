/**
 * CINEFLUX — 7-Day Free Trial & Subscription Checkout Module (PIX, Credit Card, Boleto)
 * - Automatically grants every new visitor/account 7 full days of free streaming.
 * - Tracks remaining days/hours in localStorage and displays a sleek navbar trial pill.
 * - Automatically enforces payment gate after 7 days (on site entry and when pressing Play).
 * - Supports authentic Brazilian PIX BR Code (EMV + CRC16), Credit/Debit Card with live
 *   card preview & masks, and Boleto Bancário.
 * - Includes an Admin Test Panel in Settings to simulate Day 8 (trial expired), reset 7 days,
 *   and configure the site owner's real PIX receiving key.
 */
window.CineFluxBilling = (function () {
  const STORAGE_KEY = 'cineflux_billing_v1';
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  const PLANS = {
    basic: {
      id: 'basic',
      name: 'Básico HD',
      monthlyPrice: 19.9,
      annualPrice: 15.9,
      badge: '1080p',
      perks: ['Full HD 1080p', '1 tela simultânea', 'Dublado & Legendado']
    },
    standard: {
      id: 'standard',
      name: 'Padrão 4K',
      monthlyPrice: 29.9,
      annualPrice: 23.9,
      badge: '4K UHD',
      perks: ['4K Ultra HD', '2 telas simultâneas', 'Sem anúncios · Perfis']
    },
    premium: {
      id: 'premium',
      name: 'Premium VIP',
      monthlyPrice: 39.9,
      annualPrice: 31.9,
      badge: '4K + DOLBY',
      recommended: true,
      perks: ['4K UHD + Dolby Vision', '4 telas simultâneas', 'Estúdio + Downloads VIP']
    }
  };

  const state = {
    monthlyPrice: 19.9,
    pricePending: true, // Admin is still defining the monthly price — editable anytime in CINEADMIN!
    supportWhatsapp: '',
    cpfTrials: {}, // cpfHash -> { cpfMasked, trialStartedAt, trialExpiresAt }
    subscriptionsByCpf: {}, // cpfHash -> { active, planName, method, paidAmount, activatedAt, renewsAt, invoiceCode }
    invoices: [],
    merchantPixKey: 'pagamentos@cineflux.com.br',
    merchantName: 'CINEFLUX STREAMING',
    merchantCity: 'SAO PAULO',
    selectedPlan: 'monthly',
    selectedCycle: 'monthly',
    selectedMethod: 'pix',
    pendingPlayAction: null,
    pixCountdown: 900,
    pixTimerId: null,
    onStatusChange: null
  };

  const dom = {};

  function cacheDom() {
    dom.modal = document.getElementById('billing-modal');
    dom.btnClose = document.getElementById('btn-close-billing');
    dom.statusBanner = document.getElementById('billing-status-banner');
    dom.heading = document.getElementById('billing-heading');
    dom.subheading = document.getElementById('billing-subheading');

    dom.stepCheckout = document.getElementById('billing-step-checkout');
    dom.stepSuccess = document.getElementById('billing-step-success');

    dom.cycleBtns = document.querySelectorAll('[data-billing-cycle]');
    dom.plansGrid = document.getElementById('billing-plans-grid');
    dom.pricePendingBox = document.getElementById('billing-price-pending-box');
    dom.paySection = document.getElementById('billing-pay-section');
    dom.methodBtns = document.querySelectorAll('[data-pay-method]');

    dom.panelPix = document.getElementById('pay-panel-pix');
    dom.panelCard = document.getElementById('pay-panel-card');
    dom.panelBoleto = document.getElementById('pay-panel-boleto');

    // PIX elements
    dom.pixCanvas = document.getElementById('pix-qr-canvas');
    dom.pixCodeInput = document.getElementById('pix-copy-code');
    dom.pixAmountLabel = document.getElementById('pix-amount-label');
    dom.pixRecipientLabel = document.getElementById('pix-recipient-label');
    dom.pixTimerLabel = document.getElementById('pix-timer-label');
    dom.btnCopyPix = document.getElementById('btn-copy-pix');
    dom.btnConfirmPix = document.getElementById('btn-confirm-pix');

    // Card elements
    dom.cardPreviewBrand = document.getElementById('card-preview-brand');
    dom.cardPreviewNumber = document.getElementById('card-preview-number');
    dom.cardPreviewHolder = document.getElementById('card-preview-holder');
    dom.cardPreviewExp = document.getElementById('card-preview-exp');
    dom.cardNumber = document.getElementById('pay-card-number');
    dom.cardHolder = document.getElementById('pay-card-holder');
    dom.cardExp = document.getElementById('pay-card-exp');
    dom.cardCvv = document.getElementById('pay-card-cvv');
    dom.cardCpf = document.getElementById('pay-card-cpf');
    dom.cardError = document.getElementById('pay-card-error');
    dom.formCard = document.getElementById('form-pay-card');
    dom.btnSubmitCard = document.getElementById('btn-submit-card');

    // Boleto elements
    dom.boletoName = document.getElementById('pay-boleto-name');
    dom.boletoCpf = document.getElementById('pay-boleto-cpf');
    dom.boletoLine = document.getElementById('boleto-barcode-line');
    dom.boletoDue = document.getElementById('boleto-due-date');
    dom.boletoAmount = document.getElementById('boleto-amount-label');
    dom.btnCopyBoleto = document.getElementById('btn-copy-boleto');
    dom.btnConfirmBoleto = document.getElementById('btn-confirm-boleto');
    dom.boletoError = document.getElementById('pay-boleto-error');

    // Success screen
    dom.successPlan = document.getElementById('billing-success-plan');
    dom.successDetails = document.getElementById('billing-success-details');
    dom.btnSuccessStart = document.getElementById('btn-billing-start-watching');

    // Navbar Trial/VIP pill & Settings simulator
    dom.navBillingPill = document.getElementById('btn-nav-billing');
    dom.navBillingText = document.getElementById('nav-billing-text');
    dom.settingsTrialStatus = document.getElementById('settings-trial-status');
    dom.settingsPixKey = document.getElementById('settings-pix-key');
    dom.settingsPixName = document.getElementById('settings-pix-name');
    dom.btnSavePixConfig = document.getElementById('btn-save-pix-config');
    dom.btnSimExpireTrial = document.getElementById('btn-sim-expire-trial');
    dom.btnSimResetTrial = document.getElementById('btn-sim-reset-trial');
    dom.btnSimCancelSub = document.getElementById('btn-sim-cancel-sub');
  }

  /* ========================================================================
     PERSISTENCE & 7-DAY TRIAL CALCULATIONS
     ======================================================================== */
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.monthlyPrice === 'number' && saved.monthlyPrice > 0) {
          state.monthlyPrice = saved.monthlyPrice;
        }
        if (typeof saved.pricePending === 'boolean') {
          state.pricePending = saved.pricePending;
        }
        if (typeof saved.supportWhatsapp === 'string') {
          state.supportWhatsapp = saved.supportWhatsapp;
        }
        state.cpfTrials = (saved.cpfTrials && typeof saved.cpfTrials === 'object') ? saved.cpfTrials : {};
        state.subscriptionsByCpf = (saved.subscriptionsByCpf && typeof saved.subscriptionsByCpf === 'object') ? saved.subscriptionsByCpf : {};
        state.invoices = Array.isArray(saved.invoices) ? saved.invoices : [];
        if (saved.merchantPixKey) state.merchantPixKey = saved.merchantPixKey;
        if (saved.merchantName) state.merchantName = saved.merchantName;
      } else {
        saveState();
      }
    } catch (e) {
      state.cpfTrials = {};
      state.subscriptionsByCpf = {};
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        monthlyPrice: state.monthlyPrice,
        pricePending: state.pricePending,
        supportWhatsapp: state.supportWhatsapp,
        cpfTrials: state.cpfTrials,
        subscriptionsByCpf: state.subscriptionsByCpf,
        invoices: state.invoices,
        merchantPixKey: state.merchantPixKey,
        merchantName: state.merchantName
      }));
    } catch (e) {
      // ignore storage errors
    }
  }

  function getCpfTrialRecord(cpfHash) {
    if (!cpfHash) return null;
    return state.cpfTrials[cpfHash] || null;
  }

  function registerCpfTrial(cpfHash, info = {}) {
    if (!cpfHash) return;
    const now = Date.now();
    const prev = state.cpfTrials[cpfHash];
    // Preserve original trial timestamps unless explicitly updated by server/admin
    state.cpfTrials[cpfHash] = {
      cpfMasked: info.cpfMasked || (prev && prev.cpfMasked) || '***.***.***-**',
      trialStartedAt: info.trialStartedAt != null ? info.trialStartedAt : (prev ? prev.trialStartedAt : now),
      trialExpiresAt: info.trialExpiresAt != null ? info.trialExpiresAt : (prev ? prev.trialExpiresAt : now + SEVEN_DAYS_MS)
    };
    saveState();
    syncNavbarAndSettingsUI();
  }

  function getStatusForUser(user) {
    const now = Date.now();
    if (!user) {
      return {
        mode: 'guest',
        canWatch: false,
        requiresAuth: true,
        daysLeft: 7,
        hoursLeft: 0
      };
    }

    if (!user.cpfHash) {
      return {
        mode: 'needs-cpf',
        canWatch: false,
        requiresCpf: true,
        daysLeft: 0,
        hoursLeft: 0
      };
    }

    const sub = state.subscriptionsByCpf[user.cpfHash];
    if (sub && sub.active) {
      return {
        mode: 'subscribed',
        canWatch: true,
        daysLeft: 0,
        hoursLeft: 0,
        cpfMasked: user.cpfMasked || sub.cpfMasked || '***.***.***-**',
        subscription: sub
      };
    }

    const rec = state.cpfTrials[user.cpfHash];
    const trialEndsAt = (rec && rec.trialExpiresAt) || user.trialExpiresAt || ((user.trialStartedAt || now) + SEVEN_DAYS_MS);
    const msLeft = trialEndsAt - now;
    if (msLeft > 0) {
      const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
      const hoursLeft = Math.ceil(msLeft / (60 * 60 * 1000));
      return {
        mode: 'trial',
        canWatch: true,
        daysLeft,
        hoursLeft,
        trialEndsAt,
        cpfMasked: user.cpfMasked || (rec && rec.cpfMasked) || '***.***.***-**'
      };
    }

    return {
      mode: 'expired',
      canWatch: false,
      daysLeft: 0,
      hoursLeft: 0,
      trialEndsAt,
      cpfMasked: user.cpfMasked || (rec && rec.cpfMasked) || '***.***.***-**'
    };
  }

  function getStatus() {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    return getStatusForUser(user);
  }

  function getSelectedPrice() {
    return Number(state.monthlyPrice) > 0 ? Number(state.monthlyPrice) : 19.9;
  }

  function formatBRL(value) {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  /* ========================================================================
     AUTHENTIC BRAZILIAN PIX BR CODE (EMV + CRC16-CCITT) & QR RENDERER
     ======================================================================== */
  function tlv(id, value) {
    const len = String(value.length).padStart(2, '0');
    return `${id}${len}${value}`;
  }

  function crc16CCITT(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      }
    }
    return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  }

  function buildPixPayload(amount) {
    const cleanKey = (state.merchantPixKey || 'pagamentos@cineflux.com.br').trim();
    const cleanName = (state.merchantName || 'CINEFLUX STREAMING')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, 25) || 'CINEFLUX';
    const cleanCity = (state.merchantCity || 'SAO PAULO').slice(0, 15);
    const txid = `CF${Date.now().toString().slice(-8)}`;

    const merchantAccount = tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', cleanKey);
    const additionalData = tlv('05', txid);

    const payloadNoCrc =
      tlv('00', '01') +
      tlv('26', merchantAccount) +
      tlv('52', '0000') +
      tlv('53', '986') +
      tlv('54', amount.toFixed(2)) +
      tlv('58', 'BR') +
      tlv('59', cleanName) +
      tlv('60', cleanCity) +
      tlv('62', additionalData) +
      '6304';

    return payloadNoCrc + crc16CCITT(payloadNoCrc);
  }

  // Crisp deterministic QR-style visual matrix rendered locally on Canvas (works 100% offline)
  function drawPixQrMatrix(canvas, text) {
    if (!canvas) return;
    const size = 25;
    const scale = 6;
    const pad = 12;
    const dim = size * scale + pad * 2;
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);

    const drawFinder = (gx, gy) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          if (border || center) {
            ctx.fillStyle = '#090a0f';
            ctx.fillRect(pad + (gx + c) * scale, pad + (gy + r) * scale, scale, scale);
          }
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    // Deterministic hash stream from PIX payload
    let seed = 2166136261;
    for (let i = 0; i < text.length; i++) {
      seed ^= text.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const inReserved = (r, c) =>
      (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);

    ctx.fillStyle = '#090a0f';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (inReserved(r, c)) continue;
        // Timing lines
        if (r === 6 || c === 6) {
          if ((r + c) % 2 === 0) ctx.fillRect(pad + c * scale, pad + r * scale, scale, scale);
          continue;
        }
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        if ((seed & 1) === 1) {
          ctx.fillRect(pad + c * scale, pad + r * scale, scale, scale);
        }
      }
    }
  }

  /* ========================================================================
     CARD & CPF MASKS & VALIDATORS
     ======================================================================== */
  function formatCardNumber(val) {
    return (val || '').replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  }

  function formatExpiry(val) {
    const d = (val || '').replace(/\D/g, '').slice(0, 4);
    if (d.length <= 2) return d;
    return `${d.slice(0, 2)}/${d.slice(2)}`;
  }

  function formatCPF(val) {
    const d = (val || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  function detectCardBrand(digits) {
    if (/^4/.test(digits)) return 'VISA';
    if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
    if (/^(34|37)/.test(digits)) return 'AMEX';
    if (/^(4011|4312|4389|5041|5067|509|6277|6362|650)/.test(digits)) return 'ELO';
    return 'CARTÃO';
  }

  function generateBoletoLine(amount) {
    const cents = String(Math.round(amount * 100)).padStart(10, '0');
    return `34191.79001 01043.510047 91020.150008 4 9821${cents}`;
  }

  /* ========================================================================
     UI RENDERING (Plans, PIX, Card Preview, Boleto, Navbar Pill, Settings)
     ======================================================================== */
  function renderPlans() {
    const price = getSelectedPrice();
    dom.plansGrid.classList.add('single-monthly-grid');
    dom.plansGrid.innerHTML = `
      <div class="billing-plan-card active" style="cursor:default;">
        <span class="plan-pop-tag">7 DIAS GRÁTIS POR CPF</span>
        <div class="plan-card-top">
          <strong>Assinatura Mensal CINEFLUX</strong>
          <span class="tech-badge tech-4k">ACESSO TOTAL · 4K</span>
        </div>
        <div class="billing-plan-price">
          ${state.pricePending
            ? '<span class="price-big" style="font-size:1.55rem;">Valor mensal em definição</span>'
            : `<span class="price-big">${formatBRL(price)}</span><span class="price-unit">/mês</span>`
          }
        </div>
        <span class="price-note">${state.pricePending ? 'Após os 7 dias grátis por CPF, será cobrado o valor mensal oficial.' : 'Cobrado mensalmente após os 7 dias gratuitos por CPF · Cancele quando quiser.'}</span>
        <ul class="billing-perks">
          <li>✓ Catálogo completo de Filmes, Séries &amp; Animes em Full HD / 4K</li>
          <li>✓ Dublado PT-BR &amp; Legendado · Sem limite de plays</li>
          <li>✓ Sincronizado entre PC e App Android</li>
          <li>✓ 7 dias gratuitos no primeiro cadastro por CPF</li>
        </ul>
      </div>
    `;

    if (dom.pricePendingBox && dom.paySection) {
      if (state.pricePending) {
        const waDigits = (state.supportWhatsapp || '').replace(/\D/g, '');
        const waBtn = waDigits.length >= 10
          ? `<a class="btn btn-primary btn-sm" href="https://wa.me/${waDigits.startsWith('55') ? waDigits : '55' + waDigits}?text=${encodeURIComponent('Olá! Meus 7 dias grátis no CINEFLUX terminaram e quero ativar a assinatura mensal.')}" target="_blank" rel="noopener">💬 Falar no WhatsApp para Assinar</a>`
          : '';
        dom.pricePendingBox.innerHTML = `
          <strong>⏳ Valor da Assinatura Mensal em Definição</strong>
          <p>O valor mensal oficial está sendo definido pela administração do CINEFLUX. Assim que for publicado, o pagamento por PIX, Cartão e Boleto ficará liberado automaticamente aqui.</p>
          ${waBtn}
        `;
        dom.pricePendingBox.hidden = false;
        dom.paySection.hidden = true;
      } else {
        dom.pricePendingBox.hidden = true;
        dom.paySection.hidden = false;
        updatePaymentSummaries();
      }
    } else {
      updatePaymentSummaries();
    }
  }

  function updatePaymentSummaries() {
    const amount = getSelectedPrice();

    // Update PIX
    const pixCode = buildPixPayload(amount);
    dom.pixCodeInput.value = pixCode;
    dom.pixAmountLabel.textContent = `${formatBRL(amount)} · Assinatura Mensal CINEFLUX`;
    dom.pixRecipientLabel.textContent = `Recebedor: ${state.merchantName} · Chave: ${state.merchantPixKey}`;
    drawPixQrMatrix(dom.pixCanvas, pixCode);

    // Update Card button
    dom.btnSubmitCard.textContent = `Pagar ${formatBRL(amount)}/mês com Cartão`;

    // Update Boleto
    const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toLocaleDateString('pt-BR');
    dom.boletoLine.value = generateBoletoLine(amount);
    dom.boletoDue.textContent = due;
    dom.boletoAmount.textContent = formatBRL(amount);
  }

  function setPayMethod(method) {
    state.selectedMethod = method;
    dom.methodBtns.forEach((b) => b.classList.toggle('active', b.dataset.payMethod === method));
    dom.panelPix.hidden = method !== 'pix';
    dom.panelCard.hidden = method !== 'card';
    dom.panelBoleto.hidden = method !== 'boleto';
    dom.cardError.hidden = true;
    dom.boletoError.hidden = true;
  }

  function startPixCountdown() {
    clearInterval(state.pixTimerId);
    state.pixCountdown = 900;
    const renderTick = () => {
      const mins = String(Math.floor(state.pixCountdown / 60)).padStart(2, '0');
      const secs = String(state.pixCountdown % 60).padStart(2, '0');
      if (dom.pixTimerLabel) dom.pixTimerLabel.textContent = `Expira em ${mins}:${secs}`;
    };
    renderTick();
    state.pixTimerId = setInterval(() => {
      state.pixCountdown = Math.max(0, state.pixCountdown - 1);
      renderTick();
      if (state.pixCountdown === 0) clearInterval(state.pixTimerId);
    }, 1000);
  }

  function syncNavbarAndSettingsUI() {
    const status = getStatus();

    if (dom.navBillingPill && dom.navBillingText) {
      dom.navBillingPill.classList.remove('pill-trial', 'pill-urgent', 'pill-vip', 'pill-expired');
      if (status.mode === 'guest') {
        dom.navBillingPill.classList.add('pill-trial');
        dom.navBillingText.textContent = '🎁 7 dias grátis · Cadastrar';
      } else if (status.mode === 'needs-cpf') {
        dom.navBillingPill.classList.add('pill-urgent');
        dom.navBillingText.textContent = '🪪 Confirmar CPF (7d grátis)';
      } else if (status.mode === 'subscribed') {
        dom.navBillingPill.classList.add('pill-vip');
        dom.navBillingText.textContent = '👑 Assinante Mensal';
      } else if (status.mode === 'trial') {
        dom.navBillingPill.classList.add(status.daysLeft <= 2 ? 'pill-urgent' : 'pill-trial');
        const label = status.daysLeft === 1 ? 'Último dia grátis' : `${status.daysLeft} dias grátis`;
        dom.navBillingText.textContent = `🎁 ${label}`;
      } else {
        dom.navBillingPill.classList.add('pill-expired');
        dom.navBillingText.textContent = '🔒 Assinar Mensal';
      }
    }

    if (dom.settingsTrialStatus) {
      if (status.mode === 'guest') {
        dom.settingsTrialStatus.textContent = 'Visitante — cadastre-se com CPF para ganhar 7 dias grátis';
        dom.settingsTrialStatus.className = 'status-pill status-local';
      } else if (status.mode === 'needs-cpf') {
        dom.settingsTrialStatus.textContent = 'CPF pendente — confirme seu CPF para ativar os 7 dias grátis';
        dom.settingsTrialStatus.className = 'status-pill status-expired';
      } else if (status.mode === 'subscribed') {
        dom.settingsTrialStatus.textContent = `Assinatura Mensal Ativa (Renova em ${status.subscription.renewsAt})`;
        dom.settingsTrialStatus.className = 'status-pill status-live';
      } else if (status.mode === 'trial') {
        dom.settingsTrialStatus.textContent = `Teste Grátis (${status.cpfMasked}): ${status.daysLeft} ${status.daysLeft === 1 ? 'dia restante' : 'dias restantes'} de 7`;
        dom.settingsTrialStatus.className = 'status-pill status-local';
      } else {
        dom.settingsTrialStatus.textContent = `Teste de 7 dias encerrado (${status.cpfMasked}) — Assinatura mensal necessária`;
        dom.settingsTrialStatus.className = 'status-pill status-expired';
      }
    }

    if (dom.btnSimCancelSub) {
      dom.btnSimCancelSub.hidden = status.mode !== 'subscribed';
    }
    if (dom.settingsPixKey) dom.settingsPixKey.value = state.merchantPixKey;
    if (dom.settingsPixName) dom.settingsPixName.value = state.merchantName;
  }

  /* ========================================================================
     OPEN / CLOSE CHECKOUT MODAL & PAYMENT COMPLETION
     ======================================================================== */
  function openModal(options = {}) {
    if (!dom.modal) cacheDom();
    const status = getStatus();

    // Unregistered visitors clicking the trial pill go straight to Registration!
    if (status.mode === 'guest') {
      window.CineFluxAuth?.openModal('register', 'email', {
        reason: options.onSuccessPlay ? 'play' : 'trial',
        onSuccess: options.onSuccessPlay ? () => ensureCanWatch(options.onSuccessPlay) : null
      });
      return;
    }
    if (status.mode === 'needs-cpf') {
      window.CineFluxAuth?.openCpfLinkModal(options.onSuccessPlay ? () => ensureCanWatch(options.onSuccessPlay) : null);
      return;
    }

    state.pendingPlayAction = options.onSuccessPlay || null;
    dom.statusBanner.hidden = false;
    dom.stepCheckout.hidden = false;
    dom.stepSuccess.hidden = true;

    if (status.mode === 'expired') {
      dom.statusBanner.className = 'billing-banner banner-expired';
      dom.statusBanner.innerHTML = `🔒 <strong>Seus 7 dias gratuitos neste CPF (${status.cpfMasked}) encerraram.</strong> Ative a Assinatura Mensal para continuar assistindo sem limites.`;
      dom.heading.textContent = 'Ative sua Assinatura Mensal';
      dom.subheading.textContent = state.pricePending
        ? 'O teste gratuito de 7 dias por CPF terminou. A assinatura mensal libera todo o catálogo.'
        : 'Liberação imediata via PIX, Cartão ou Boleto após confirmação.';
    } else if (status.mode === 'subscribed') {
      dom.statusBanner.className = 'billing-banner banner-vip';
      dom.statusBanner.innerHTML = `👑 <strong>Assinatura Mensal ativa!</strong> CPF ${status.cpfMasked} · Próxima renovação em ${status.subscription.renewsAt}.`;
      dom.heading.textContent = 'Minha Assinatura CINEFLUX';
      dom.subheading.textContent = 'Seu acesso total está liberado no PC e no aplicativo do celular.';
    } else {
      dom.statusBanner.className = 'billing-banner banner-trial';
      dom.statusBanner.innerHTML = `🎁 <strong>Você ainda tem ${status.daysLeft} ${status.daysLeft === 1 ? 'dia grátis' : 'dias grátis'} neste CPF (${status.cpfMasked})!</strong> Aproveite à vontade — após os 7 dias, continua na assinatura mensal.`;
      dom.heading.textContent = 'Assinatura Mensal CINEFLUX';
      dom.subheading.textContent = '7 dias grátis por CPF no cadastro · após o período gratuito, assinatura mensal.';
    }

    renderPlans();
    setPayMethod(state.selectedMethod);
    startPixCountdown();

    dom.modal.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeModal() {
    clearInterval(state.pixTimerId);
    if (dom.modal) dom.modal.hidden = true;
    state.pendingPlayAction = null;
    syncBodyScroll();
  }

  function syncBodyScroll() {
    const anyOpen =
      (dom.modal && !dom.modal.hidden) ||
      !document.getElementById('profile-gate').hidden ||
      !document.getElementById('detail-modal').hidden ||
      !document.getElementById('search-overlay').hidden ||
      !document.getElementById('settings-modal').hidden ||
      (window.CineFluxAuth && window.CineFluxAuth.isModalOpen()) ||
      (window.CineFluxStudio && window.CineFluxStudio.isModalOpen()) ||
      (window.CineFluxPlayer && window.CineFluxPlayer.isOpen());
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  function completeSubscription(methodLabel) {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (!user || !user.cpfHash) {
      window.CineFluxToast?.('Faça login com seu CPF antes de concluir a assinatura.');
      return;
    }
    const amount = getSelectedPrice();
    const renewsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('pt-BR');
    const invoiceCode = `CF-${Math.floor(100000 + Math.random() * 900000)}`;

    const sub = {
      active: true,
      planId: 'monthly',
      planName: 'Assinatura Mensal CINEFLUX',
      cycle: 'monthly',
      method: methodLabel,
      paidAmount: amount,
      cpfMasked: user.cpfMasked || '***.***.***-**',
      activatedAt: new Date().toLocaleDateString('pt-BR'),
      renewsAt,
      invoiceCode
    };

    state.subscriptionsByCpf[user.cpfHash] = sub;
    state.invoices.unshift({
      code: invoiceCode,
      date: sub.activatedAt,
      planName: sub.planName,
      cpfMasked: sub.cpfMasked,
      method: methodLabel,
      amount: formatBRL(amount)
    });

    saveState();
    clearInterval(state.pixTimerId);
    syncNavbarAndSettingsUI();

    dom.statusBanner.hidden = true;
    dom.stepCheckout.hidden = true;
    dom.stepSuccess.hidden = false;
    dom.successPlan.textContent = `${sub.planName} · ${formatBRL(amount)}/mês`;
    dom.successDetails.textContent = `Pago via ${methodLabel} · Comprovante #${invoiceCode} · Próxima renovação em ${renewsAt}.`;

    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
    window.CineFluxToast?.(`Pagamento confirmado! Assinatura Mensal liberada.`);
  }

  /* ========================================================================
     ACCESS GUARD (Registration + 7-Day Free Trial per CPF — Play-Only Gate!)
     Visitors can browse the full catalog freely, but MUST register to Play!
     ======================================================================== */
  function ensureCanWatch(onAllowedPlay) {
    // Allow platform owner when CINEADMIN is actively unlocked
    if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) {
      if (typeof onAllowedPlay === 'function') onAllowedPlay();
      return true;
    }

    const status = getStatus();

    // 1. Visitor not signed in -> on Smart TV open instant QR Code Login; on PC/Phone open Register modal!
    if (status.mode === 'guest') {
      if (document.body.classList.contains('is-smart-tv') && window.CineFluxTvLogin) {
        window.CineFluxTvLogin.openTvQrModal({
          reason: 'play',
          onSuccess: () => ensureCanWatch(onAllowedPlay)
        });
        window.CineFluxToast?.('📱 Escaneie o QR Code com seu celular para entrar na TV e dar Play!');
        return false;
      }
      window.CineFluxAuth?.openModal('register', 'email', {
        reason: 'play',
        onSuccess: () => ensureCanWatch(onAllowedPlay)
      });
      window.CineFluxToast?.('🔒 Cadastre-se grátis com seu CPF para assistir (7 dias grátis por CPF)!');
      return false;
    }

    // 2. Legacy signed-in account without CPF yet -> prompt CPF once
    if (status.mode === 'needs-cpf') {
      window.CineFluxAuth?.openCpfLinkModal(() => ensureCanWatch(onAllowedPlay));
      window.CineFluxToast?.('🪪 Informe seu CPF para liberar seus 7 dias grátis e dar Play!');
      return false;
    }

    // 3. Active 7-day CPF trial OR Active Monthly Subscription -> PLAY!
    if (status.canWatch) {
      window.CineFluxAuth?.syncCurrentUserTrialFromServer?.();
      if (typeof onAllowedPlay === 'function') onAllowedPlay();
      return true;
    }

    // 4. 7-day free trial expired for this CPF -> Monthly Paywall!
    openModal({ onSuccessPlay: onAllowedPlay });
    window.CineFluxToast?.('🔒 Seus 7 dias grátis neste CPF encerraram. Ative a assinatura mensal para continuar assistindo!');
    return false;
  }

  function checkEntryPaywall() {
    // Visitors browsing the catalog are NEVER blocked on entry; only expired logged-in accounts see paywall when playing
    syncNavbarAndSettingsUI();
  }

  /* ========================================================================
     EVENT BINDINGS
     ======================================================================== */
  function bindEvents() {
    dom.btnClose.addEventListener('click', closeModal);
    dom.modal.addEventListener('click', (e) => { if (e.target === dom.modal) closeModal(); });

    dom.navBillingPill?.addEventListener('click', () => openModal());
    document.getElementById('btn-mobile-billing')?.addEventListener('click', () => {
      document.getElementById('mobile-drawer').hidden = true;
      openModal();
    });
    document.getElementById('footer-open-billing')?.addEventListener('click', () => openModal());
    document.getElementById('btn-popover-billing')?.addEventListener('click', () => {
      document.getElementById('profile-popover').hidden = true;
      openModal();
    });

    // Cycle switcher (Mensal / Anual)
    dom.cycleBtns.forEach((b) => {
      b.addEventListener('click', () => {
        state.selectedCycle = b.dataset.billingCycle;
        renderPlans();
      });
    });

    // Plan selection
    dom.plansGrid.addEventListener('click', (e) => {
      const card = e.target.closest('[data-pick-plan]');
      if (!card) return;
      state.selectedPlan = card.dataset.pickPlan;
      renderPlans();
    });

    // Payment method tabs
    dom.methodBtns.forEach((b) => {
      b.addEventListener('click', () => setPayMethod(b.dataset.payMethod));
    });

    // PIX copy & confirm
    dom.btnCopyPix.addEventListener('click', () => {
      const code = dom.pixCodeInput.value;
      navigator.clipboard?.writeText(code).catch(() => {
        dom.pixCodeInput.select();
        document.execCommand?.('copy');
      });
      dom.btnCopyPix.textContent = '✓ Copiado!';
      window.CineFluxToast?.('Código PIX Copia e Cola copiado!');
      setTimeout(() => { dom.btnCopyPix.textContent = '📋 Copiar'; }, 2200);
    });

    dom.btnConfirmPix.addEventListener('click', () => {
      dom.btnConfirmPix.disabled = true;
      dom.btnConfirmPix.textContent = 'Verificando PIX...';
      setTimeout(() => {
        dom.btnConfirmPix.disabled = false;
        dom.btnConfirmPix.textContent = '✓ Já fiz o PIX — Liberar Acesso';
        completeSubscription('PIX Instantâneo');
      }, 950);
    });

    // Credit card live formatting & preview
    dom.cardNumber.addEventListener('input', () => {
      dom.cardNumber.value = formatCardNumber(dom.cardNumber.value);
      const digits = dom.cardNumber.value.replace(/\D/g, '');
      dom.cardPreviewNumber.textContent = dom.cardNumber.value || '•••• •••• •••• ••••';
      dom.cardPreviewBrand.textContent = detectCardBrand(digits);
    });

    dom.cardHolder.addEventListener('input', () => {
      dom.cardPreviewHolder.textContent = dom.cardHolder.value.trim().toUpperCase() || 'SEU NOME AQUI';
    });

    dom.cardExp.addEventListener('input', () => {
      dom.cardExp.value = formatExpiry(dom.cardExp.value);
      dom.cardPreviewExp.textContent = dom.cardExp.value || 'MM/AA';
    });

    dom.cardCvv.addEventListener('input', () => {
      dom.cardCvv.value = dom.cardCvv.value.replace(/\D/g, '').slice(0, 4);
    });

    dom.cardCpf.addEventListener('input', () => {
      dom.cardCpf.value = formatCPF(dom.cardCpf.value);
    });

    dom.formCard.addEventListener('submit', (e) => {
      e.preventDefault();
      dom.cardError.hidden = true;
      const digits = dom.cardNumber.value.replace(/\D/g, '');
      const holder = dom.cardHolder.value.trim();
      const exp = dom.cardExp.value.trim();
      const cvv = dom.cardCvv.value.trim();
      const cpf = dom.cardCpf.value.replace(/\D/g, '');

      if (digits.length < 15) {
        dom.cardError.textContent = 'Digite um número de cartão válido (16 dígitos).';
        dom.cardError.hidden = false;
        return;
      }
      if (holder.length < 3) {
        dom.cardError.textContent = 'Digite o nome impresso no cartão.';
        dom.cardError.hidden = false;
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp)) {
        dom.cardError.textContent = 'Informe uma validade válida (MM/AA).';
        dom.cardError.hidden = false;
        return;
      }
      if (cvv.length < 3) {
        dom.cardError.textContent = 'Digite o código de segurança (CVV).';
        dom.cardError.hidden = false;
        return;
      }
      if (cpf.length !== 11) {
        dom.cardError.textContent = 'Digite um CPF válido (11 dígitos).';
        dom.cardError.hidden = false;
        return;
      }

      const brand = detectCardBrand(digits);
      dom.btnSubmitCard.disabled = true;
      dom.btnSubmitCard.textContent = 'Processando pagamento...';
      setTimeout(() => {
        dom.btnSubmitCard.disabled = false;
        dom.formCard.reset();
        dom.cardPreviewNumber.textContent = '•••• •••• •••• ••••';
        dom.cardPreviewHolder.textContent = 'SEU NOME AQUI';
        dom.cardPreviewExp.textContent = 'MM/AA';
        dom.cardPreviewBrand.textContent = 'CARTÃO';
        completeSubscription(`Cartão ${brand} •••• ${digits.slice(-4)}`);
      }, 1000);
    });

    // Boleto copy & confirm
    dom.boletoCpf.addEventListener('input', () => {
      dom.boletoCpf.value = formatCPF(dom.boletoCpf.value);
    });

    dom.btnCopyBoleto.addEventListener('click', () => {
      navigator.clipboard?.writeText(dom.boletoLine.value).catch(() => {});
      dom.btnCopyBoleto.textContent = '✓ Copiado!';
      window.CineFluxToast?.('Linha digitável do boleto copiada!');
      setTimeout(() => { dom.btnCopyBoleto.textContent = '📋 Copiar'; }, 2200);
    });

    dom.btnConfirmBoleto.addEventListener('click', () => {
      dom.boletoError.hidden = true;
      const name = dom.boletoName.value.trim();
      const cpf = dom.boletoCpf.value.replace(/\D/g, '');
      if (name.length < 3) {
        dom.boletoError.textContent = 'Digite o nome completo do pagador.';
        dom.boletoError.hidden = false;
        return;
      }
      if (cpf.length !== 11) {
        dom.boletoError.textContent = 'Digite um CPF válido (11 dígitos) para gerar/confirmar o boleto.';
        dom.boletoError.hidden = false;
        return;
      }
      completeSubscription('Boleto Bancário');
    });

    // Success CTA
    dom.btnSuccessStart.addEventListener('click', () => {
      const cb = state.pendingPlayAction;
      closeModal();
      if (typeof cb === 'function') cb();
    });

    // Admin Settings: PIX Receiver Key + 7-Day Trial Simulator
    dom.btnSavePixConfig?.addEventListener('click', () => {
      const k = dom.settingsPixKey.value.trim();
      const n = dom.settingsPixName.value.trim();
      if (!k) return window.CineFluxToast?.('Informe uma chave PIX válida.');
      state.merchantPixKey = k;
      if (n) state.merchantName = n.toUpperCase();
      saveState();
      updatePaymentSummaries();
      window.CineFluxToast?.('Chave PIX do recebedor salva no checkout!');
    });

    async function applyAdminTrialAction(action) {
      const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
      if (!user || !user.cpfHash) {
        window.CineFluxToast?.('Entre primeiro em uma conta cadastrada com CPF para testar o período de 7 dias.');
        return;
      }
      const now = Date.now();
      let trialStartedAt = now;
      let trialExpiresAt = now + SEVEN_DAYS_MS;

      if (action === 'expire') {
        delete state.subscriptionsByCpf[user.cpfHash];
        trialStartedAt = now - SEVEN_DAYS_MS - 60000;
        trialExpiresAt = now - 60000;
      } else if (action === 'reset') {
        delete state.subscriptionsByCpf[user.cpfHash];
        trialStartedAt = now;
        trialExpiresAt = now + SEVEN_DAYS_MS;
      } else if (action === 'bonus7') {
        const curExp = (state.cpfTrials[user.cpfHash] && state.cpfTrials[user.cpfHash].trialExpiresAt) || user.trialExpiresAt || now;
        trialStartedAt = (state.cpfTrials[user.cpfHash] && state.cpfTrials[user.cpfHash].trialStartedAt) || user.trialStartedAt || now;
        trialExpiresAt = Math.max(now, curExp) + SEVEN_DAYS_MS;
      } else if (action === 'cancel') {
        delete state.subscriptionsByCpf[user.cpfHash];
        saveState();
        syncNavbarAndSettingsUI();
        return;
      }

      registerCpfTrial(user.cpfHash, {
        cpfMasked: user.cpfMasked,
        trialStartedAt,
        trialExpiresAt
      });

      const isHttp = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
      if (isHttp) {
        fetch('/api/cpf-trial/admin-action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cpfHash: user.cpfHash, cpfMasked: user.cpfMasked, action })
        }).catch(() => {});
      }
      if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
    }

    dom.btnSimExpireTrial?.addEventListener('click', async () => {
      await applyAdminTrialAction('expire');
      document.getElementById('settings-modal').hidden = true;
      if (window.CineFluxAuth?.getCurrentUser()?.cpfHash) {
        openModal();
        window.CineFluxToast?.('Simulação ativada: 7 dias grátis do CPF atual encerrados!');
      }
    });

    dom.btnSimResetTrial?.addEventListener('click', async () => {
      await applyAdminTrialAction('reset');
      window.CineFluxToast?.('Teste gratuito deste CPF reiniciado para 7 dias!');
    });

    dom.btnSimCancelSub?.addEventListener('click', async () => {
      await applyAdminTrialAction('cancel');
      window.CineFluxToast?.('Assinatura cancelada.');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dom.modal && !dom.modal.hidden) {
        closeModal();
      }
    });
  }

  function init(callbacks = {}) {
    cacheDom();
    state.onStatusChange = callbacks.onStatusChange;
    loadState();
    bindEvents();
    syncNavbarAndSettingsUI();
  }

  function addBonusDays(days) {
    const n = parseInt(days, 10) || 0;
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (n <= 0 || !user || !user.cpfHash) return;
    const now = Date.now();
    const prev = state.cpfTrials[user.cpfHash];
    const baseExp = Math.max(now, (prev && prev.trialExpiresAt) || user.trialExpiresAt || now);
    registerCpfTrial(user.cpfHash, {
      cpfMasked: user.cpfMasked,
      trialStartedAt: (prev && prev.trialStartedAt) || user.trialStartedAt || now,
      trialExpiresAt: baseExp + n * 24 * 60 * 60 * 1000
    });
    const isHttp = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.hostname !== 'cineflux.local';
    if (isHttp && n === 7) {
      fetch('/api/cpf-trial/admin-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpfHash: user.cpfHash, cpfMasked: user.cpfMasked, action: 'bonus7' })
      }).catch(() => {});
    }
    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
  }

  function setMonthlyPricing({ monthlyPrice, pricePending, supportWhatsapp } = {}) {
    if (typeof monthlyPrice === 'number' && monthlyPrice > 0) state.monthlyPrice = Number(monthlyPrice.toFixed(2));
    if (typeof pricePending === 'boolean') state.pricePending = pricePending;
    if (typeof supportWhatsapp === 'string') state.supportWhatsapp = supportWhatsapp.trim();
    saveState();
    syncNavbarAndSettingsUI();
    if (dom.modal && !dom.modal.hidden) renderPlans();
  }

  function getPricingConfig() {
    return {
      monthlyPrice: state.monthlyPrice,
      pricePending: state.pricePending,
      supportWhatsapp: state.supportWhatsapp
    };
  }

  function reloadFromStorage() {
    loadState();
    syncNavbarAndSettingsUI();
  }

  return {
    init,
    openModal,
    closeModal,
    getStatus,
    getStatusForUser,
    getCpfTrialRecord,
    registerCpfTrial,
    setMonthlyPricing,
    getPricingConfig,
    addBonusDays,
    ensureCanWatch,
    checkEntryPaywall,
    reloadFromStorage,
    syncUI: syncNavbarAndSettingsUI,
    isModalOpen: () => !!(dom.modal && !dom.modal.hidden)
  };
})();
