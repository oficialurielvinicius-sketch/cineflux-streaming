/**
 * CINEFLUX — 7-Day Free Trial per CPF + 4 Prepaid Plans + Mercado Pago Automatic PIX + Recharge Codes
 * - Visitors browse the entire catalog freely; pressing Play requires registration with CPF (7 free days per CPF).
 * - After 7 free days, users choose one of 4 prepaid plans:
 *     • 1 Mês (30 dias)   — R$ 9,90
 *     • 90 Dias (3 meses) — R$ 28,00
 *     • 6 Meses (180 d)   — R$ 53,00
 *     • 1 Ano (365 dias)  — R$ 95,00
 * - Supports Official Mercado Pago PIX API (auto-unlock via Webhook + 3s polling across PC, Phone & Smart TV)
 *   AND YouCine-style single-use Recharge Codes (CF-30D-XXXXXX) created in CINEADMIN.
 */
window.CineFluxBilling = (function () {
  const STORAGE_KEY = 'cineflux_billing_v1';
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const PRICING_SCHEMA_VERSION = 3;

  const BASE_PLANS = [
    {
      id: '30d',
      name: 'Mensal (30 Dias)',
      shortName: 'Mensal',
      days: 30,
      defaultPrice: 11.90,
      fullPrice: 11.90,
      badge: '30 DIAS',
      tag: '',
      tagGold: false
    },
    {
      id: '90d',
      name: 'Trimestral (90 Dias)',
      shortName: 'Trimestral',
      days: 90,
      defaultPrice: 29.90,
      fullPrice: 35.70,
      badge: '3 MESES',
      tag: 'ECONOMIZE 16%',
      tagGold: false
    },
    {
      id: '180d',
      name: 'Semestral (6 Meses)',
      shortName: 'Semestral',
      days: 180,
      defaultPrice: 54.90,
      fullPrice: 71.40,
      badge: '6 MESES',
      tag: 'ECONOMIZE 23%',
      tagGold: false
    },
    {
      id: '365d',
      name: 'Anual (12 Meses)',
      shortName: 'Anual',
      days: 365,
      defaultPrice: 99.90,
      fullPrice: 142.80,
      badge: '12 MESES',
      tag: 'MAIS ESCOLHIDO · -30%',
      tagGold: true
    }
  ];

  const state = {
    pricingSchemaVersion: PRICING_SCHEMA_VERSION,
    planPrices: {
      '30d': 11.90,
      '90d': 29.90,
      '180d': 54.90,
      '365d': 99.90
    },
    monthlyPrice: 11.90,
    pricePending: false,
    supportWhatsapp: '',
    cpfTrials: {}, // cpfHash -> { cpfMasked, trialStartedAt, trialExpiresAt }
    subscriptionsByCpf: {}, // cpfHash -> { active, planId, planName, days, method, paidAmount, activatedAt, expiresAt, renewsAt, invoiceCode }
    invoices: [],
    merchantPixKey: '',
    merchantName: 'CINEFLUX STREAMING',
    merchantCity: 'SAO PAULO',
    selectedPlan: '365d',
    selectedMethod: 'pix',
    pendingPlayAction: null,
    pixCountdown: 1800,
    pixTimerId: null,
    mpPollTimerId: null,
    activeMpPaymentId: '',
    activeCheckoutUrl: '',
    activePixMode: 'direct-pix',
    pixRequestSeq: 0,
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

    dom.plansGrid = document.getElementById('billing-plans-grid');
    dom.pricePendingBox = document.getElementById('billing-price-pending-box');
    dom.paySection = document.getElementById('billing-pay-section');
    dom.methodBtns = document.querySelectorAll('[data-pay-method]');

    dom.panelPix = document.getElementById('pay-panel-pix');
    dom.panelCode = document.getElementById('pay-panel-code');

    // PIX elements
    dom.pixGrid = dom.panelPix ? dom.panelPix.querySelector('.pix-grid') : null;
    dom.pixQrImg = document.getElementById('pix-qr-img');
    dom.pixCanvas = document.getElementById('pix-qr-canvas');
    dom.pixCodeInput = document.getElementById('pix-copy-code');
    dom.pixAmountLabel = document.getElementById('pix-amount-label');
    dom.pixRecipientLabel = document.getElementById('pix-recipient-label');
    dom.pixTimerLabel = document.getElementById('pix-timer-label');
    dom.pixLiveStatus = document.getElementById('pix-live-status');
    dom.pixLiveStatusText = document.getElementById('pix-live-status-text');
    dom.pixStepsText = document.getElementById('pix-steps-text');
    dom.btnCopyPix = document.getElementById('btn-copy-pix');
    dom.btnCheckPix = document.getElementById('btn-check-pix');

    // Recharge Code elements
    dom.formRedeemCode = document.getElementById('form-redeem-code');
    dom.inputRechargeCode = document.getElementById('input-recharge-code');
    dom.btnRedeemCode = document.getElementById('btn-redeem-code');
    dom.rechargeCodeError = document.getElementById('recharge-code-error');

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

  function isServerOnline() {
    return (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      window.location.hostname !== 'cineflux.local';
  }

  function getPlansList() {
    return BASE_PLANS.map((p) => ({
      ...p,
      price: Number(state.planPrices[p.id]) >= 1 ? Number(state.planPrices[p.id]) : p.defaultPrice
    }));
  }

  function getSelectedPlanObj() {
    const list = getPlansList();
    return list.find((p) => p.id === state.selectedPlan) || list[0];
  }

  function formatBRL(value) {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  /* ========================================================================
     PERSISTENCE & 7-DAY TRIAL / PREPAID VIP CALCULATIONS
     ======================================================================== */
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const isV2 = Number(saved.pricingSchemaVersion || 0) >= PRICING_SCHEMA_VERSION;
        if (isV2 && saved.planPrices && typeof saved.planPrices === 'object') {
          for (const p of BASE_PLANS) {
            const v = Number(saved.planPrices[p.id]);
            state.planPrices[p.id] = (Number.isFinite(v) && v >= 1) ? Number(v.toFixed(2)) : p.defaultPrice;
          }
          state.pricePending = Boolean(saved.pricePending);
        } else {
          // Automatic clean migration to v3 official 4 prepaid plans (11.90 / 29.90 / 54.90 / 99.90)!
          state.planPrices = { '30d': 11.90, '90d': 29.90, '180d': 54.90, '365d': 99.90 };
          state.pricePending = false;
        }
        state.monthlyPrice = state.planPrices['30d'];
        if (typeof saved.supportWhatsapp === 'string') {
          state.supportWhatsapp = saved.supportWhatsapp;
        }
        state.cpfTrials = (saved.cpfTrials && typeof saved.cpfTrials === 'object') ? saved.cpfTrials : {};
        state.subscriptionsByCpf = (saved.subscriptionsByCpf && typeof saved.subscriptionsByCpf === 'object') ? saved.subscriptionsByCpf : {};
        state.invoices = Array.isArray(saved.invoices) ? saved.invoices : [];
        if (typeof saved.merchantPixKey === 'string') state.merchantPixKey = saved.merchantPixKey;
        if (saved.merchantName) state.merchantName = saved.merchantName;
        if (!isV2) saveState();
      } else {
        saveState();
      }
    } catch {
      state.cpfTrials = {};
      state.subscriptionsByCpf = {};
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        pricingSchemaVersion: PRICING_SCHEMA_VERSION,
        planPrices: state.planPrices,
        monthlyPrice: state.planPrices['30d'],
        pricePending: state.pricePending,
        supportWhatsapp: state.supportWhatsapp,
        cpfTrials: state.cpfTrials,
        subscriptionsByCpf: state.subscriptionsByCpf,
        invoices: state.invoices,
        merchantPixKey: state.merchantPixKey,
        merchantName: state.merchantName
      }));
    } catch {}
  }

  function getCpfTrialRecord(cpfHash) {
    if (!cpfHash) return null;
    return state.cpfTrials[cpfHash] || null;
  }

  function registerCpfTrial(cpfHash, info = {}) {
    if (!cpfHash) return;
    const now = Date.now();
    const prev = state.cpfTrials[cpfHash];
    state.cpfTrials[cpfHash] = {
      cpfMasked: info.cpfMasked || (prev && prev.cpfMasked) || '***.***.***-**',
      trialStartedAt: info.trialStartedAt != null ? info.trialStartedAt : (prev ? prev.trialStartedAt : now),
      trialExpiresAt: info.trialExpiresAt != null ? info.trialExpiresAt : (prev ? prev.trialExpiresAt : now + SEVEN_DAYS_MS)
    };
    saveState();
    syncNavbarAndSettingsUI();
  }

  function syncServerSubscription(cpfHash, sub) {
    if (!cpfHash || !sub || !sub.active) return;
    state.subscriptionsByCpf[cpfHash] = sub;
    saveState();
    syncNavbarAndSettingsUI();
    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
  }

  function getStatusForUser(user) {
    const now = Date.now();
    if (!user) {
      return { mode: 'guest', canWatch: false, requiresAuth: true, daysLeft: 7, hoursLeft: 0 };
    }
    if (!user.cpfHash) {
      return { mode: 'needs-cpf', canWatch: false, requiresCpf: true, daysLeft: 0, hoursLeft: 0 };
    }

    const sub = state.subscriptionsByCpf[user.cpfHash];
    if (sub && sub.active && (!sub.expiresAt || sub.expiresAt > now)) {
      const vipMsLeft = sub.expiresAt ? Math.max(0, sub.expiresAt - now) : (30 * DAY_MS);
      const vipDaysLeft = Math.max(1, Math.ceil(vipMsLeft / DAY_MS));
      return {
        mode: 'subscribed',
        canWatch: true,
        daysLeft: vipDaysLeft,
        hoursLeft: Math.ceil(vipMsLeft / (60 * 60 * 1000)),
        cpfMasked: user.cpfMasked || sub.cpfMasked || '***.***.***-**',
        subscription: sub
      };
    }

    const rec = state.cpfTrials[user.cpfHash];
    const trialEndsAt = (rec && rec.trialExpiresAt) || user.trialExpiresAt || ((user.trialStartedAt || now) + SEVEN_DAYS_MS);
    const msLeft = trialEndsAt - now;
    if (msLeft > 0) {
      return {
        mode: 'trial',
        canWatch: true,
        daysLeft: Math.ceil(msLeft / DAY_MS),
        hoursLeft: Math.ceil(msLeft / (60 * 60 * 1000)),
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

  /* ========================================================================
     BRAZILIAN PIX EMV BR CODE (FALLBACK BEFORE MP_ACCESS_TOKEN IS CONNECTED)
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
      tlv('54', Number(amount).toFixed(2)) +
      tlv('58', 'BR') +
      tlv('59', cleanName) +
      tlv('60', cleanCity) +
      tlv('62', additionalData) +
      '6304';

    return payloadNoCrc + crc16CCITT(payloadNoCrc);
  }

  function drawFallbackCanvasQr(canvas, text) {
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
        if (r === 6 || c === 6) {
          if ((r + c) % 2 === 0) ctx.fillRect(pad + c * scale, pad + r * scale, scale, scale);
          continue;
        }
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        if ((seed & 1) === 1) ctx.fillRect(pad + c * scale, pad + r * scale, scale, scale);
      }
    }
  }

  /* ========================================================================
     UI RENDERING: 4 PREPAID PLAN CARDS + LIVE MERCADO PAGO PIX
     ======================================================================== */
  function renderPlans() {
    const plans = getPlansList();
    dom.plansGrid.classList.remove('single-monthly-grid');
    dom.plansGrid.classList.add('prepaid-4-grid');

    dom.plansGrid.innerHTML = plans.map((p) => {
      const isSelected = p.id === state.selectedPlan;
      const months = p.days === 365 ? 12 : Math.max(1, Math.round(p.days / 30));
      const perMonth = p.price / months;
      const perMonthTxt = months > 1 ? `Equivale a ${formatBRL(perMonth)}/mês` : 'Acesso pré-pago · 30 dias';
      const strikeHtml = (p.fullPrice && p.fullPrice > p.price)
        ? `<span class="price-unit" style="text-decoration:line-through; opacity:0.65;">${formatBRL(p.fullPrice)}</span>`
        : '';
      return `
        <button class="billing-plan-card ${isSelected ? 'active' : ''}" data-pick-plan="${p.id}" type="button">
          ${p.tag ? `<span class="plan-pop-tag ${p.tagGold ? 'tag-gold' : ''}">${p.tag}</span>` : ''}
          <div class="plan-card-top">
            <strong>${p.shortName}</strong>
            <span class="tech-badge tech-4k">${p.badge}</span>
          </div>
          <div class="billing-plan-price">
            ${strikeHtml}
            <span class="price-big">${formatBRL(p.price)}</span>
          </div>
          <span class="plan-per-month">${perMonthTxt}</span>
          <ul class="billing-perks">
            <li>✓ Filmes, Séries &amp; Animes 4K</li>
            <li>✓ PC + Celular + Smart TV</li>
            <li>✓ Liberação automática em segundos</li>
          </ul>
        </button>
      `;
    }).join('');

    if (dom.pricePendingBox) dom.pricePendingBox.hidden = true;
    if (dom.paySection) dom.paySection.hidden = false;
  }

  function stopMpPolling() {
    clearInterval(state.mpPollTimerId);
    state.mpPollTimerId = null;
  }

  function showQrImageOrCanvas(imgSrc, fallbackCode) {
    if (dom.pixQrImg && imgSrc) {
      dom.pixQrImg.onerror = () => {
        dom.pixQrImg.hidden = true;
        if (dom.pixCanvas) {
          dom.pixCanvas.hidden = false;
          drawFallbackCanvasQr(dom.pixCanvas, fallbackCode);
        }
      };
      dom.pixQrImg.onload = () => {
        dom.pixQrImg.hidden = false;
        if (dom.pixCanvas) dom.pixCanvas.hidden = true;
      };
      dom.pixQrImg.src = imgSrc;
    } else if (dom.pixCanvas) {
      if (dom.pixQrImg) dom.pixQrImg.hidden = true;
      dom.pixCanvas.hidden = false;
      drawFallbackCanvasQr(dom.pixCanvas, fallbackCode);
    }
  }

  function renderDirectPixFallback(plan) {
    state.activePixMode = 'pending-mp';
    state.activeMpPaymentId = '';
    stopMpPolling();
    if (dom.pixGrid) dom.pixGrid.classList.remove('pix-grid-no-qr', 'pix-grid-cakto');

    const amount = plan.price;
    if (dom.pixCodeInput) dom.pixCodeInput.value = 'Aguardando conexão do Mercado Pago (MP_ACCESS_TOKEN)...';
    if (dom.pixAmountLabel) dom.pixAmountLabel.textContent = `${formatBRL(amount)} · ${plan.name}`;
    if (dom.pixRecipientLabel) {
      dom.pixRecipientLabel.textContent = 'Pague de qualquer banco · Liberação 100% automática via Mercado Pago';
    }
    if (dom.pixLiveStatus && dom.pixLiveStatusText) {
      dom.pixLiveStatus.classList.add('status-warn');
      dom.pixLiveStatusText.textContent = 'Falta conectar o Token do Mercado Pago no Render para gerar o PIX automático';
    }
    if (dom.pixStepsText) {
      dom.pixStepsText.innerHTML = 'Assim que a conta <strong>Mercado Pago</strong> estiver conectada no servidor, o QR Code oficial aparecerá aqui e o acesso será liberado <strong>automaticamente em ~3 segundos</strong> após o pagamento — sem precisar enviar comprovante.';
    }
    if (dom.btnCheckPix) {
      dom.btnCheckPix.textContent = '🔄 Recarregar PIX Automático';
      dom.btnCheckPix.disabled = false;
    }

    showQrImageOrCanvas('', `CINEFLUX:${plan.id}:${amount.toFixed(2)}`);
    startPixCountdown(1800);
  }

  async function requestPixChargeForSelectedPlan() {
    const plan = getSelectedPlanObj();
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    const seq = ++state.pixRequestSeq;

    stopMpPolling();
    state.activeMpPaymentId = '';
    state.activeCheckoutUrl = '';

    if (dom.pixAmountLabel) dom.pixAmountLabel.textContent = `${formatBRL(plan.price)} · ${plan.name}`;
    if (dom.pixLiveStatus && dom.pixLiveStatusText) {
      dom.pixLiveStatus.classList.remove('status-warn');
      dom.pixLiveStatusText.textContent = 'Preparando pagamento PIX seguro...';
    }
    if (dom.pixCodeInput) dom.pixCodeInput.value = 'Preparando pagamento...';

    if (!isServerOnline() || !user || !user.cpfHash) {
      renderDirectPixFallback(plan);
      return;
    }

    try {
      const resp = await fetch('/api/pay/pix/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          cpfHash: user.cpfHash,
          cpfMasked: user.cpfMasked || '***.***.***-**',
          email: user.email || '',
          phone: user.phone || '',
          name: user.name || 'Assinante'
        })
      });
      const data = await resp.json().catch(() => null);
      if (seq !== state.pixRequestSeq) return; // User switched plan while request was in flight

      // MODE 1: Cakto Pay (Official Cakto Pay checkout — NEVER exposes owner personal name!)
      if (resp.ok && data && data.ok && data.mode === 'cakto' && data.checkoutUrl) {
        state.activePixMode = 'cakto';
        state.activeCheckoutUrl = data.checkoutUrl;
        const isTv = document.body.classList.contains('is-smart-tv');
        const isPhoneApp = document.body.classList.contains('is-mobile-app') || window.innerWidth <= 760;

        // Keep QR visible on PC & Smart TV with unmistakable "USE A CÂMERA DO CELULAR" warning!
        // Hide copy-code box always in Cakto mode (so nobody pastes a URL into bank PIX Copia e Cola),
        // and hide QR only on phone screens where user taps the red button directly.
        if (dom.pixGrid) {
          dom.pixGrid.classList.add('pix-grid-cakto');
          dom.pixGrid.classList.toggle('pix-grid-no-qr', isPhoneApp && !isTv);
        }

        if (dom.pixCodeInput) dom.pixCodeInput.value = data.checkoutUrl;
        if (dom.pixAmountLabel) dom.pixAmountLabel.textContent = `${formatBRL(data.amount)} · ${data.plan.name}`;
        if (dom.pixRecipientLabel) {
          dom.pixRecipientLabel.textContent = '🔒 Pagamento Seguro via Cakto Pay · PIX (qualquer banco) ou Cartão';
        }
        if (dom.pixLiveStatus && dom.pixLiveStatusText) {
          dom.pixLiveStatus.classList.remove('status-warn');
          dom.pixLiveStatusText.textContent = 'Liberação automática em segundos assim que o PIX aprovar!';
        }
        if (dom.pixStepsText) {
          dom.pixStepsText.innerHTML = isTv
            ? '📷 <strong>Aponte a CÂMERA normal do celular</strong> (não o leitor PIX do banco!) para o QR Code ao lado para abrir o checkout da <strong>Cakto Pay</strong> no celular. Lá você gera o PIX oficial — assim que pagar, a TV libera sozinha!'
            : (isPhoneApp
                ? 'Clique no botão abaixo para abrir a tela oficial da <strong>Cakto Pay</strong> e gerar seu <strong>QR Code PIX / Copia e Cola</strong>. Assim que aprovar, seu acesso libera <strong>automaticamente</strong> no Celular, PC e Smart TV!'
                : '📷 <strong>Pelo celular:</strong> escaneie o QR Code ao lado com a <strong>CÂMERA normal do celular</strong> (não o app do banco!) — ou clique no botão abaixo para abrir a <strong>Cakto Pay</strong> e gerar seu PIX oficial. Liberação <strong>automática</strong>!');
        }
        if (dom.btnCheckPix) {
          dom.btnCheckPix.textContent = isTv
            ? '🔄 Já paguei no celular — Verificar agora'
            : `⚡ Gerar PIX Agora — ${formatBRL(data.amount)} (Cakto Pay)`;
          dom.btnCheckPix.disabled = false;
        }
        if (dom.pixTimerLabel) {
          dom.pixTimerLabel.innerHTML = '📷 Escaneie com a <strong>CÂMERA</strong> do celular<span class="pix-qr-warn-sub">Não use o leitor PIX do banco</span>';
        }

        if (!isPhoneApp || isTv) {
          const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=210x210&margin=6&data=${encodeURIComponent(data.checkoutUrl)}`;
          showQrImageOrCanvas(qrImgUrl, data.checkoutUrl);
        }
        startCaktoStatusPolling(user.cpfHash);
        return;
      }

      // MODE 2: Direct QR PIX (AbacatePay v2 / Mercado Pago)
      if (resp.ok && data && data.ok && (data.mode === 'mercadopago' || data.mode === 'abacatepay') && data.qrCode) {
        if (dom.pixGrid) dom.pixGrid.classList.remove('pix-grid-no-qr', 'pix-grid-cakto');
        if (dom.btnCopyPix) dom.btnCopyPix.textContent = '📋 Copiar';
        state.activePixMode = 'mercadopago';
        state.activeMpPaymentId = data.paymentId;
        const providerName = data.providerLabel || (data.mode === 'abacatepay' ? 'AbacatePay' : 'Mercado Pago');

        if (dom.pixCodeInput) dom.pixCodeInput.value = data.qrCode;
        if (dom.pixAmountLabel) dom.pixAmountLabel.textContent = `${formatBRL(data.amount)} · ${data.plan.name}`;
        if (dom.pixRecipientLabel) {
          dom.pixRecipientLabel.textContent = `Pague de qualquer banco · Recebimento Oficial via ${providerName}`;
        }
        if (dom.pixLiveStatus && dom.pixLiveStatusText) {
          dom.pixLiveStatus.classList.remove('status-warn');
          dom.pixLiveStatusText.textContent = 'Aguardando confirmação automática do PIX (~3s após pagar)...';
        }
        if (dom.pixStepsText) {
          dom.pixStepsText.innerHTML = 'Abra o app de <strong>qualquer banco</strong> (Nubank, Itaú, Bradesco, Caixa, Inter, PicPay, Mercado Pago...), escaneie o QR Code ou use o <strong>PIX Copia e Cola</strong>. A liberação no PC, Celular e Smart TV acontece <strong>automaticamente</strong>!';
        }
        if (dom.btnCheckPix) {
          dom.btnCheckPix.textContent = '🔄 Já paguei — Verificar agora';
          dom.btnCheckPix.disabled = false;
        }

        const base64Src = data.qrCodeBase64
          ? `data:image/png;base64,${data.qrCodeBase64}`
          : `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(data.qrCode)}`;
        showQrImageOrCanvas(base64Src, data.qrCode);
        startPixCountdown(1800);
        startMpPolling(data.paymentId);
        return;
      }
    } catch {}

    if (seq === state.pixRequestSeq) {
      renderDirectPixFallback(plan);
    }
  }

  async function pollMpPaymentOnce(paymentId, manualClick = false) {
    if (!paymentId) return false;
    try {
      const r = await fetch(`/api/pay/pix/status?id=${encodeURIComponent(paymentId)}`, { cache: 'no-store' });
      const data = await r.json().catch(() => null);
      if (r.ok && data && data.ok && data.status === 'approved' && data.subscription) {
        stopMpPolling();
        applyApprovedSubscription(data.subscription);
        return true;
      }
      if (manualClick) {
        window.CineFluxToast?.('⏳ Pagamento ainda aguardando confirmação do banco. Assim que compensar, libera na hora!');
      }
    } catch {
      if (manualClick) window.CineFluxToast?.('Não foi possível verificar agora. Tente novamente em alguns segundos.');
    }
    return false;
  }

  async function pollCaktoUnlockOnce(cpfHash, manualClick = false) {
    if (!cpfHash) return false;
    try {
      const r = await fetch('/api/cpf-trial/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpfHash })
      });
      const data = await r.json().catch(() => null);
      if (r.ok && data && data.ok && data.subscription && data.subscription.active) {
        const prevSub = state.subscriptionsByCpf[cpfHash];
        const prevExp = (prevSub && prevSub.expiresAt) || 0;
        if (!prevSub || !prevSub.active || (data.subscription.expiresAt || 0) > prevExp) {
          stopMpPolling();
          applyApprovedSubscription(data.subscription);
          return true;
        }
      }
      if (manualClick) {
        window.CineFluxToast?.('⏳ Ainda aguardando confirmação do PIX na Cakto Pay. Assim que compensar, libera automaticamente!');
      }
    } catch {
      if (manualClick) window.CineFluxToast?.('Não foi possível verificar agora. Tente novamente em alguns segundos.');
    }
    return false;
  }

  function startCaktoStatusPolling(cpfHash) {
    stopMpPolling();
    clearInterval(state.pixTimerId);
    state.mpPollTimerId = setInterval(() => {
      if (!dom.modal || dom.modal.hidden || state.activePixMode !== 'cakto') {
        stopMpPolling();
        return;
      }
      pollCaktoUnlockOnce(cpfHash, false);
    }, 3500);
  }

  function startMpPolling(paymentId) {
    stopMpPolling();
    state.mpPollTimerId = setInterval(() => {
      if (!dom.modal || dom.modal.hidden || state.activeMpPaymentId !== paymentId) {
        stopMpPolling();
        return;
      }
      pollMpPaymentOnce(paymentId, false);
    }, 3500);
  }

  function applyApprovedSubscription(sub) {
    const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
    if (user && user.cpfHash && sub) {
      state.subscriptionsByCpf[user.cpfHash] = sub;
      if (sub.invoiceCode && !state.invoices.some((i) => i && i.code === sub.invoiceCode)) {
        state.invoices.unshift({
          code: sub.invoiceCode,
          date: sub.activatedAt || new Date().toLocaleDateString('pt-BR'),
          planName: sub.planName,
          cpfMasked: sub.cpfMasked || user.cpfMasked || '***.***.***-**',
          method: sub.method || 'PIX Mercado Pago',
          amount: formatBRL(sub.paidAmount || 0)
        });
      }
      saveState();
    }

    clearInterval(state.pixTimerId);
    stopMpPolling();
    syncNavbarAndSettingsUI();

    if (dom.modal && !dom.modal.hidden) {
      dom.statusBanner.hidden = true;
      dom.stepCheckout.hidden = true;
      dom.stepSuccess.hidden = false;
      dom.successPlan.textContent = `${sub.planName} · ${formatBRL(sub.paidAmount || 0)}`;
      dom.successDetails.textContent = `Ativado via ${sub.method} · Comprovante #${sub.invoiceCode} · Válido até ${sub.renewsAt} no PC, Celular e Smart TV!`;
    }

    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
    window.CineFluxToast?.(`👑 Acesso VIP liberado até ${sub.renewsAt}!`);
  }

  function setPayMethod(method) {
    state.selectedMethod = method === 'code' ? 'code' : 'pix';
    dom.methodBtns.forEach((b) => b.classList.toggle('active', b.dataset.payMethod === state.selectedMethod));
    if (dom.panelPix) dom.panelPix.hidden = state.selectedMethod !== 'pix';
    if (dom.panelCode) dom.panelCode.hidden = state.selectedMethod !== 'code';
    if (dom.rechargeCodeError) dom.rechargeCodeError.hidden = true;
    if (state.selectedMethod === 'code' && dom.inputRechargeCode) {
      setTimeout(() => dom.inputRechargeCode.focus(), 40);
    }
  }

  function startPixCountdown(seconds = 1800) {
    clearInterval(state.pixTimerId);
    state.pixCountdown = seconds;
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
        dom.navBillingText.textContent = `👑 VIP · ${status.daysLeft}d`;
      } else if (status.mode === 'trial') {
        dom.navBillingPill.classList.add(status.daysLeft <= 2 ? 'pill-urgent' : 'pill-trial');
        const label = status.daysLeft === 1 ? 'Último dia grátis' : `${status.daysLeft} dias grátis`;
        dom.navBillingText.textContent = `🎁 ${label}`;
      } else {
        dom.navBillingPill.classList.add('pill-expired');
        dom.navBillingText.textContent = '🔒 Renovar PIX';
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
        dom.settingsTrialStatus.textContent = `VIP Ativo (${status.subscription.planName} · válido até ${status.subscription.renewsAt})`;
        dom.settingsTrialStatus.className = 'status-pill status-live';
      } else if (status.mode === 'trial') {
        dom.settingsTrialStatus.textContent = `Teste Grátis (${status.cpfMasked}): ${status.daysLeft} ${status.daysLeft === 1 ? 'dia restante' : 'dias restantes'} de 7`;
        dom.settingsTrialStatus.className = 'status-pill status-local';
      } else {
        dom.settingsTrialStatus.textContent = `Teste de 7 dias encerrado (${status.cpfMasked}) — Escolha um pacote pré-pago`;
        dom.settingsTrialStatus.className = 'status-pill status-expired';
      }
    }

    if (dom.btnSimCancelSub) dom.btnSimCancelSub.hidden = status.mode !== 'subscribed';
    if (dom.settingsPixKey) dom.settingsPixKey.value = state.merchantPixKey;
    if (dom.settingsPixName) dom.settingsPixName.value = state.merchantName;
  }

  /* ========================================================================
     OPEN / CLOSE CHECKOUT MODAL & ACCESS GUARD
     ======================================================================== */
  function openModal(options = {}) {
    if (!dom.modal) cacheDom();
    const status = getStatus();

    if (status.mode === 'guest') {
      window.CineFluxAuth?.openModal('register', 'cpf', {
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
      dom.statusBanner.innerHTML = `🔒 <strong>Seus 7 dias gratuitos neste CPF (${status.cpfMasked}) encerraram.</strong> Escolha um pacote pré-pago via PIX ou Código de Recarga para liberar na hora!`;
      dom.heading.textContent = 'Escolha seu Plano Pré-Pago';
      dom.subheading.textContent = 'Pague via PIX de qualquer banco (aprovação automática) ou use um Código de Recarga.';
    } else if (status.mode === 'subscribed') {
      dom.statusBanner.className = 'billing-banner banner-vip';
      dom.statusBanner.innerHTML = `👑 <strong>Acesso VIP ativo (${status.daysLeft} dias restantes)!</strong> CPF ${status.cpfMasked} · Válido até ${status.subscription.renewsAt}. Comprar outro pacote soma mais dias!`;
      dom.heading.textContent = 'Minha Assinatura & Recarga VIP';
      dom.subheading.textContent = 'Seu acesso está liberado no PC, Celular e Smart TV. Você pode somar mais dias quando quiser.';
    } else {
      dom.statusBanner.className = 'billing-banner banner-trial';
      dom.statusBanner.innerHTML = `🎁 <strong>Você ainda tem ${status.daysLeft} ${status.daysLeft === 1 ? 'dia grátis' : 'dias grátis'} neste CPF (${status.cpfMasked})!</strong> Já pode garantir seu pacote pré-pago abaixo quando quiser.`;
      dom.heading.textContent = 'Planos Pré-Pagos CINEFLUX';
      dom.subheading.textContent = 'Sem fidelidade e sem cobrança surpresa · PIX de qualquer banco ou Código de Recarga.';
    }

    renderPlans();
    setPayMethod(options.method || state.selectedMethod);

    dom.modal.hidden = false;
    document.body.classList.add('no-scroll');
    requestPixChargeForSelectedPlan();
  }

  function closeModal() {
    clearInterval(state.pixTimerId);
    stopMpPolling();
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

  function ensureCanWatch(onAllowedPlay) {
    if (window.CineFluxAdmin && window.CineFluxAdmin.isAdminUnlocked()) {
      if (typeof onAllowedPlay === 'function') onAllowedPlay();
      return true;
    }

    const status = getStatus();

    if (status.mode === 'guest') {
      if (document.body.classList.contains('is-smart-tv') && window.CineFluxTvLogin) {
        window.CineFluxTvLogin.openTvQrModal({
          reason: 'play',
          onSuccess: () => ensureCanWatch(onAllowedPlay)
        });
        window.CineFluxToast?.('📱 Escaneie o QR Code com seu celular para entrar na TV e dar Play!');
        return false;
      }
      window.CineFluxAuth?.openModal('register', 'cpf', {
        reason: 'play',
        onSuccess: () => ensureCanWatch(onAllowedPlay)
      });
      window.CineFluxToast?.('🔒 Cadastre-se grátis com seu CPF para assistir (7 dias grátis por CPF)!');
      return false;
    }

    if (status.mode === 'needs-cpf') {
      window.CineFluxAuth?.openCpfLinkModal(() => ensureCanWatch(onAllowedPlay));
      window.CineFluxToast?.('🪪 Informe seu CPF para liberar seus 7 dias grátis e dar Play!');
      return false;
    }

    if (status.canWatch) {
      window.CineFluxAuth?.syncCurrentUserTrialFromServer?.();
      if (typeof onAllowedPlay === 'function') onAllowedPlay();
      return true;
    }

    openModal({ onSuccessPlay: onAllowedPlay });
    window.CineFluxToast?.('🔒 Seus 7 dias grátis neste CPF encerraram. Escolha seu pacote pré-pago para continuar assistindo!');
    return false;
  }

  function checkEntryPaywall() {
    syncNavbarAndSettingsUI();
  }

  /* ========================================================================
     EVENT BINDINGS
     ======================================================================== */
  function bindEvents() {
    dom.btnClose?.addEventListener('click', closeModal);
    dom.modal?.addEventListener('click', (e) => { if (e.target === dom.modal) closeModal(); });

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

    // Plan selection (4 Prepaid Cards)
    dom.plansGrid?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-pick-plan]');
      if (!card) return;
      const nextId = card.dataset.pickPlan;
      if (nextId === state.selectedPlan) return;
      state.selectedPlan = nextId;
      renderPlans();
      requestPixChargeForSelectedPlan();
    });

    // Payment method tabs (PIX / Recharge Code)
    dom.methodBtns.forEach((b) => {
      b.addEventListener('click', () => setPayMethod(b.dataset.payMethod));
    });

    // PIX / Checkout Link copy
    dom.btnCopyPix?.addEventListener('click', () => {
      const code = dom.pixCodeInput.value;
      if (!code || code.startsWith('Gerando') || code.startsWith('Preparando')) return;
      navigator.clipboard?.writeText(code).catch(() => {
        dom.pixCodeInput.select();
        document.execCommand?.('copy');
      });
      dom.btnCopyPix.textContent = '✓ Copiado!';
      window.CineFluxToast?.(state.activePixMode === 'cakto'
        ? 'Link do checkout Cakto Pay copiado!'
        : 'Código PIX Copia e Cola copiado! Abra o app do seu banco.');
      setTimeout(() => {
        dom.btnCopyPix.textContent = state.activePixMode === 'cakto' ? '📋 Copiar Link' : '📋 Copiar';
      }, 2200);
    });

    // Open Cakto Pay checkout OR check MP/Abacate PIX live
    dom.btnCheckPix?.addEventListener('click', async () => {
      if (state.activePixMode === 'cakto' && state.activeCheckoutUrl) {
        const isTv = document.body.classList.contains('is-smart-tv');
        const user = window.CineFluxAuth?.getCurrentUser?.();
        if (isTv) {
          dom.btnCheckPix.disabled = true;
          dom.btnCheckPix.textContent = 'Verificando pagamento...';
          if (user && user.cpfHash) await pollCaktoUnlockOnce(user.cpfHash, true);
          dom.btnCheckPix.disabled = false;
          dom.btnCheckPix.textContent = '🔄 Já paguei no celular — Verificar agora';
        } else if (window.CineFluxNative) {
          // Inside native Android APK WebView, navigate cleanly so checkout never gets blocked by WebView popup settings!
          window.location.href = state.activeCheckoutUrl;
        } else {
          const opened = window.open(state.activeCheckoutUrl, '_blank', 'noopener');
          if (!opened) window.location.href = state.activeCheckoutUrl;
          window.CineFluxToast?.('⚡ Checkout Cakto Pay aberto! Clique em "Gerar PIX" lá — assim que pagar, o CINEFLUX libera sozinho.');
        }
      } else if (state.activePixMode === 'mercadopago' && state.activeMpPaymentId) {
        dom.btnCheckPix.disabled = true;
        dom.btnCheckPix.textContent = 'Verificando pagamento...';
        await pollMpPaymentOnce(state.activeMpPaymentId, true);
        if (dom.btnCheckPix) {
          dom.btnCheckPix.disabled = false;
          dom.btnCheckPix.textContent = '🔄 Já paguei — Verificar agora';
        }
      } else {
        requestPixChargeForSelectedPlan();
      }
    });

    // Recharge Code Redemption (YouCine style — works on PC, Phone & Smart TV!)
    dom.formRedeemCode?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (dom.rechargeCodeError) dom.rechargeCodeError.hidden = true;
      const code = (dom.inputRechargeCode?.value || '').trim().toUpperCase();
      const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;

      if (!code || code.length < 6) {
        if (dom.rechargeCodeError) {
          dom.rechargeCodeError.textContent = 'Digite o código de recarga completo (ex: CF-30D-8K4M2P).';
          dom.rechargeCodeError.hidden = false;
        }
        return;
      }
      if (!user || !user.cpfHash) {
        window.CineFluxToast?.('Faça login com seu CPF antes de ativar um código.');
        return;
      }

      dom.btnRedeemCode.disabled = true;
      dom.btnRedeemCode.textContent = 'Validando...';
      try {
        const resp = await fetch('/api/recharge/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            cpfHash: user.cpfHash,
            cpfMasked: user.cpfMasked || '***.***.***-**'
          })
        });
        const data = await resp.json().catch(() => null);
        if (resp.ok && data && data.ok && data.subscription) {
          dom.inputRechargeCode.value = '';
          applyApprovedSubscription(data.subscription);
        } else {
          if (dom.rechargeCodeError) {
            dom.rechargeCodeError.textContent = (data && data.error) || 'Código inválido ou já utilizado.';
            dom.rechargeCodeError.hidden = false;
          }
        }
      } catch {
        if (dom.rechargeCodeError) {
          dom.rechargeCodeError.textContent = 'Sem conexão com o servidor para validar o código. Tente novamente.';
          dom.rechargeCodeError.hidden = false;
        }
      } finally {
        dom.btnRedeemCode.disabled = false;
        dom.btnRedeemCode.textContent = '✓ Ativar Código';
      }
    });

    // Success CTA
    dom.btnSuccessStart?.addEventListener('click', () => {
      const cb = state.pendingPlayAction;
      closeModal();
      if (typeof cb === 'function') cb();
    });

    // Settings PIX Receiver Key + Admin Trial Simulator
    dom.btnSavePixConfig?.addEventListener('click', () => {
      const k = dom.settingsPixKey.value.trim();
      const n = dom.settingsPixName.value.trim();
      state.merchantPixKey = k;
      if (n) state.merchantName = n.toUpperCase();
      saveState();
      if (dom.modal && !dom.modal.hidden) requestPixChargeForSelectedPlan();
      window.CineFluxToast?.('Dados PIX salvos!');
    });

    async function applyAdminTrialAction(action) {
      const user = window.CineFluxAuth ? window.CineFluxAuth.getCurrentUser() : null;
      if (!user || !user.cpfHash) {
        window.CineFluxToast?.('Entre primeiro em uma conta cadastrada com CPF para testar.');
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

      if (isServerOnline()) {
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
      trialExpiresAt: baseExp + n * DAY_MS
    });
    if (isServerOnline() && n === 7) {
      fetch('/api/cpf-trial/admin-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpfHash: user.cpfHash, cpfMasked: user.cpfMasked, action: 'bonus7' })
      }).catch(() => {});
    }
    if (typeof state.onStatusChange === 'function') state.onStatusChange(getStatus());
  }

  function setPrepaidPricing({ planPrices, supportWhatsapp, merchantPixKey, merchantName } = {}) {
    if (planPrices && typeof planPrices === 'object') {
      for (const p of BASE_PLANS) {
        const val = Number(planPrices[p.id]);
        if (Number.isFinite(val) && val >= 1) {
          state.planPrices[p.id] = Number(val.toFixed(2));
        }
      }
      state.monthlyPrice = state.planPrices['30d'];
    }
    state.pricePending = false;
    if (typeof supportWhatsapp === 'string') state.supportWhatsapp = supportWhatsapp.trim();
    if (typeof merchantPixKey === 'string') state.merchantPixKey = merchantPixKey.trim();
    if (typeof merchantName === 'string' && merchantName.trim()) state.merchantName = merchantName.trim().toUpperCase();
    saveState();
    syncNavbarAndSettingsUI();
    if (dom.modal && !dom.modal.hidden) {
      renderPlans();
      requestPixChargeForSelectedPlan();
    }
  }

  function setMonthlyPricing({ monthlyPrice, pricePending, supportWhatsapp } = {}) {
    if (typeof monthlyPrice === 'number' && monthlyPrice > 0) {
      state.planPrices['30d'] = Number(monthlyPrice.toFixed(2));
      state.monthlyPrice = state.planPrices['30d'];
    }
    if (typeof pricePending === 'boolean') state.pricePending = pricePending;
    if (typeof supportWhatsapp === 'string') state.supportWhatsapp = supportWhatsapp.trim();
    saveState();
    syncNavbarAndSettingsUI();
    if (dom.modal && !dom.modal.hidden) renderPlans();
  }

  function getPricingConfig() {
    return {
      planPrices: { ...state.planPrices },
      monthlyPrice: state.planPrices['30d'],
      pricePending: state.pricePending,
      supportWhatsapp: state.supportWhatsapp,
      merchantPixKey: state.merchantPixKey,
      merchantName: state.merchantName
    };
  }

  function reloadFromStorage() {
    const prevStatus = getStatus();
    loadState();
    syncNavbarAndSettingsUI();
    const nextStatus = getStatus();
    // If VIP just arrived via live SSE while the checkout modal is open, celebrate immediately!
    if (dom.modal && !dom.modal.hidden && prevStatus.mode !== 'subscribed' && nextStatus.mode === 'subscribed' && nextStatus.subscription) {
      applyApprovedSubscription(nextStatus.subscription);
    }
  }

  return {
    init,
    openModal,
    closeModal,
    getStatus,
    getStatusForUser,
    getCpfTrialRecord,
    registerCpfTrial,
    syncServerSubscription,
    getPlans: getPlansList,
    setPrepaidPricing,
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
