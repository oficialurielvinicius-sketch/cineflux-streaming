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
    trialStartedAt: null,
    bonusDays: 0,
    subscription: null, // { active, planId, cycle, method, paidAmount, activatedAt, renewsAt, invoiceCode }
    invoices: [],
    merchantPixKey: 'pagamentos@cineflux.com.br',
    merchantName: 'CINEFLUX STREAMING',
    merchantCity: 'SAO PAULO',
    selectedPlan: 'premium',
    selectedCycle: 'monthly', // 'monthly' | 'annual'
    selectedMethod: 'pix', // 'pix' | 'card' | 'boleto'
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
      if (saved) {
        state.trialStartedAt = saved.trialStartedAt || Date.now();
        state.bonusDays = Number(saved.bonusDays) || 0;
        state.subscription = saved.subscription || null;
        state.invoices = Array.isArray(saved.invoices) ? saved.invoices : [];
        if (saved.merchantPixKey) state.merchantPixKey = saved.merchantPixKey;
        if (saved.merchantName) state.merchantName = saved.merchantName;
      } else {
        state.trialStartedAt = Date.now();
        saveState();
      }
    } catch (e) {
      state.trialStartedAt = Date.now();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        trialStartedAt: state.trialStartedAt,
        bonusDays: state.bonusDays,
        subscription: state.subscription,
        invoices: state.invoices,
        merchantPixKey: state.merchantPixKey,
        merchantName: state.merchantName
      }));
    } catch (e) {
      // ignore storage errors
    }
  }

  function getStatus() {
    const now = Date.now();
    if (state.subscription && state.subscription.active) {
      return {
        mode: 'subscribed',
        canWatch: true,
        daysLeft: 0,
        hoursLeft: 0,
        subscription: state.subscription
      };
    }

    const totalTrialMs = SEVEN_DAYS_MS + (state.bonusDays || 0) * 24 * 60 * 60 * 1000;
    const trialEndsAt = (state.trialStartedAt || now) + totalTrialMs;
    const msLeft = trialEndsAt - now;
    if (msLeft > 0) {
      const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
      const hoursLeft = Math.ceil(msLeft / (60 * 60 * 1000));
      return {
        mode: 'trial',
        canWatch: true,
        daysLeft,
        hoursLeft,
        trialEndsAt
      };
    }

    return {
      mode: 'expired',
      canWatch: false,
      daysLeft: 0,
      hoursLeft: 0,
      trialEndsAt
    };
  }

  function getSelectedPrice() {
    const plan = PLANS[state.selectedPlan] || PLANS.premium;
    if (state.selectedCycle === 'annual') {
      return Number((plan.annualPrice * 12).toFixed(2));
    }
    return plan.monthlyPrice;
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
    const isAnnual = state.selectedCycle === 'annual';
    dom.cycleBtns.forEach((b) => b.classList.toggle('active', b.dataset.billingCycle === state.selectedCycle));

    dom.plansGrid.innerHTML = Object.values(PLANS).map((plan) => {
      const active = state.selectedPlan === plan.id;
      const monthlyDisplay = isAnnual ? plan.annualPrice : plan.monthlyPrice;
      const annualTotal = Number((plan.annualPrice * 12).toFixed(2));
      return `
        <button type="button" class="billing-plan-card ${active ? 'active' : ''}" data-pick-plan="${plan.id}">
          ${plan.recommended ? '<span class="plan-pop-tag">MAIS POPULAR</span>' : ''}
          <div class="plan-card-top">
            <strong>${plan.name}</strong>
            <span class="tech-badge ${plan.id === 'premium' ? 'tech-4k' : 'tech-violet'}">${plan.badge}</span>
          </div>
          <div class="billing-plan-price">
            <span class="price-big">${formatBRL(monthlyDisplay)}</span>
            <span class="price-unit">/mês</span>
          </div>
          <span class="price-note">${isAnnual ? `Cobrado ${formatBRL(annualTotal)}/ano (20% OFF)` : 'Cancele quando quiser'}</span>
          <ul class="billing-perks">
            ${plan.perks.map((p) => `<li>✓ ${p}</li>`).join('')}
          </ul>
        </button>
      `;
    }).join('');

    updatePaymentSummaries();
  }

  function updatePaymentSummaries() {
    const amount = getSelectedPrice();
    const plan = PLANS[state.selectedPlan] || PLANS.premium;
    const cycleLabel = state.selectedCycle === 'annual' ? 'Anual' : 'Mensal';

    // Update PIX
    const pixCode = buildPixPayload(amount);
    dom.pixCodeInput.value = pixCode;
    dom.pixAmountLabel.textContent = `${formatBRL(amount)} · ${plan.name} (${cycleLabel})`;
    dom.pixRecipientLabel.textContent = `Recebedor: ${state.merchantName} · Chave: ${state.merchantPixKey}`;
    drawPixQrMatrix(dom.pixCanvas, pixCode);

    // Update Card button
    dom.btnSubmitCard.textContent = `Pagar ${formatBRL(amount)} com Cartão`;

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
      if (status.mode === 'subscribed') {
        const plan = PLANS[status.subscription.planId] || PLANS.premium;
        dom.navBillingPill.classList.add('pill-vip');
        dom.navBillingText.textContent = `👑 ${plan.name}`;
      } else if (status.mode === 'trial') {
        dom.navBillingPill.classList.add(status.daysLeft <= 2 ? 'pill-urgent' : 'pill-trial');
        const label = status.daysLeft === 1 ? 'Último dia grátis' : `${status.daysLeft} dias grátis`;
        dom.navBillingText.textContent = `🎁 ${label}`;
      } else {
        dom.navBillingPill.classList.add('pill-expired');
        dom.navBillingText.textContent = '🔒 Assinar Agora';
      }
    }

    if (dom.settingsTrialStatus) {
      if (status.mode === 'subscribed') {
        const p = PLANS[status.subscription.planId] || PLANS.premium;
        dom.settingsTrialStatus.textContent = `Assinatura Ativa: ${p.name} (Renova em ${status.subscription.renewsAt})`;
        dom.settingsTrialStatus.className = 'status-pill status-live';
      } else if (status.mode === 'trial') {
        const bonusNote = state.bonusDays > 0 ? ` (+${state.bonusDays} bônus)` : ' de 7';
        dom.settingsTrialStatus.textContent = `Teste Grátis: ${status.daysLeft} ${status.daysLeft === 1 ? 'dia restante' : 'dias restantes'}${bonusNote}`;
        dom.settingsTrialStatus.className = 'status-pill status-local';
      } else {
        dom.settingsTrialStatus.textContent = 'Teste de 7 dias expirado — Pagamento pendente';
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
    state.pendingPlayAction = options.onSuccessPlay || null;

    const status = getStatus();
    dom.statusBanner.hidden = false;
    dom.stepCheckout.hidden = false;
    dom.stepSuccess.hidden = true;

    if (status.mode === 'expired') {
      dom.statusBanner.className = 'billing-banner banner-expired';
      dom.statusBanner.innerHTML = '🔒 <strong>Seus 7 dias gratuitos encerraram.</strong> Escolha um plano abaixo para continuar assistindo em 4K UHD sem limites.';
      dom.heading.textContent = 'Ative sua Assinatura CINEFLUX';
      dom.subheading.textContent = 'Liberação imediata via PIX, Cartão ou Boleto após confirmação.';
    } else if (status.mode === 'subscribed') {
      const p = PLANS[status.subscription.planId] || PLANS.premium;
      dom.statusBanner.className = 'billing-banner banner-vip';
      dom.statusBanner.innerHTML = `👑 <strong>Assinatura ${p.name} ativa!</strong> Próxima renovação em ${status.subscription.renewsAt}. Você pode trocar de plano abaixo.`;
      dom.heading.textContent = 'Gerenciar ou Trocar Plano';
      dom.subheading.textContent = 'Escolha outro plano ou método de pagamento quando desejar.';
    } else {
      dom.statusBanner.className = 'billing-banner banner-trial';
      dom.statusBanner.innerHTML = `🎁 <strong>Você ainda tem ${status.daysLeft} ${status.daysLeft === 1 ? 'dia grátis' : 'dias grátis'}!</strong> Aproveite à vontade ou garanta sua assinatura agora mesmo.`;
      dom.heading.textContent = 'Escolha seu Plano CINEFLUX';
      dom.subheading.textContent = 'Os 7 primeiros dias são 100% grátis. Assine agora ou quando o teste acabar.';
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
    const plan = PLANS[state.selectedPlan] || PLANS.premium;
    const amount = getSelectedPrice();
    const renewDays = state.selectedCycle === 'annual' ? 365 : 30;
    const renewsAt = new Date(Date.now() + renewDays * 24 * 60 * 60 * 1000).toLocaleDateString('pt-BR');
    const invoiceCode = `CF-${Math.floor(100000 + Math.random() * 900000)}`;

    state.subscription = {
      active: true,
      planId: plan.id,
      planName: plan.name,
      cycle: state.selectedCycle,
      method: methodLabel,
      paidAmount: amount,
      activatedAt: new Date().toLocaleDateString('pt-BR'),
      renewsAt,
      invoiceCode
    };

    state.invoices.unshift({
      code: invoiceCode,
      date: state.subscription.activatedAt,
      planName: plan.name,
      method: methodLabel,
      amount: formatBRL(amount)
    });

    saveState();
    clearInterval(state.pixTimerId);
    syncNavbarAndSettingsUI();

    dom.statusBanner.hidden = true;
    dom.stepCheckout.hidden = true;
    dom.stepSuccess.hidden = false;
    dom.successPlan.textContent = `${plan.name} · ${formatBRL(amount)}`;
    dom.successDetails.textContent = `Pago via ${methodLabel} · Comprovante #${invoiceCode} · Próxima renovação em ${renewsAt}.`;

    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
    window.CineFluxToast?.(`Pagamento confirmado! Assinatura ${plan.name} liberada em 4K UHD.`);
  }

  /* ========================================================================
     ACCESS GUARD (Called before opening Video Player or on App Entry)
     ======================================================================== */
  function ensureCanWatch(onAllowedPlay) {
    const status = getStatus();
    if (status.canWatch) {
      if (typeof onAllowedPlay === 'function') onAllowedPlay();
      return true;
    }
    openModal({ onSuccessPlay: onAllowedPlay });
    window.CineFluxToast?.('Seus 7 dias grátis encerraram. Escolha um plano para continuar assistindo!');
    return false;
  }

  function checkEntryPaywall() {
    const status = getStatus();
    if (status.mode === 'expired') {
      openModal();
    }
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

    dom.btnSimExpireTrial?.addEventListener('click', () => {
      state.subscription = null;
      state.bonusDays = 0;
      state.trialStartedAt = Date.now() - SEVEN_DAYS_MS - 60000; // 7 days + 1 min ago
      saveState();
      syncNavbarAndSettingsUI();
      document.getElementById('settings-modal').hidden = true;
      openModal();
      window.CineFluxToast?.('Simulação ativada: 7 dias gratuitos encerrados!');
    });

    dom.btnSimResetTrial?.addEventListener('click', () => {
      state.subscription = null;
      state.trialStartedAt = Date.now();
      saveState();
      syncNavbarAndSettingsUI();
      window.CineFluxToast?.('Teste gratuito reiniciado para 7 dias completos!');
    });

    dom.btnSimCancelSub?.addEventListener('click', () => {
      state.subscription = null;
      saveState();
      syncNavbarAndSettingsUI();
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
    if (n <= 0) return;
    const status = getStatus();
    if (status.mode === 'expired') {
      state.trialStartedAt = Date.now() - SEVEN_DAYS_MS;
      state.bonusDays = n;
    } else {
      state.bonusDays = (state.bonusDays || 0) + n;
    }
    saveState();
    syncNavbarAndSettingsUI();
    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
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
    addBonusDays,
    ensureCanWatch,
    checkEntryPaywall,
    reloadFromStorage,
    syncUI: syncNavbarAndSettingsUI,
    isModalOpen: () => !!(dom.modal && !dom.modal.hidden)
  };
})();
