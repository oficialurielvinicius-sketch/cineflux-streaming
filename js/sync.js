/**
 * CINEFLUX — Real-Time Bidirectional Sync Client (PC Site ↔ Mobile App)
 * Transparently syncs shared platform data through /api/sync and /api/events (SSE).
 * Posting/deleting a movie, commenting, creating accounts/profiles, updating PIX,
 * or changing Admin settings on Mobile instantly reflects on PC (and vice versa)
 * WITHOUT resetting the other device's active page/tab!
 */
(function () {
  const IS_VIRTUAL_OFFLINE = window.location.hostname === 'cineflux.local' || window.location.hostname === 'cineflux-tv.local';
  const IS_HTTP = !IS_VIRTUAL_OFFLINE && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
  const CLIENT_ID = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const SYNC_KEYS = new Set([
    'cineflux_custom_titles_v1',
    'cineflux_accounts_v1',
    'cineflux_comments_v1',
    'cineflux_reports_v1',
    'cineflux_admin_config_v1',
    'cineflux_billing_v1',
    'cineflux_parental_v1',
    'cineflux_devices_v1',
    'cineflux_referral_v1',
    'cineflux_state_v1'
  ]);

  const KEY_LABELS = {
    cineflux_custom_titles_v1: 'Catálogo de filmes atualizado',
    cineflux_accounts_v1: 'Contas sincronizadas',
    cineflux_comments_v1: 'Novos comentários sincronizados',
    cineflux_reports_v1: 'Relatos atualizados',
    cineflux_admin_config_v1: 'Alteração do Administrador aplicada',
    cineflux_billing_v1: 'Assinatura / PIX atualizado',
    cineflux_parental_v1: 'Controle Parental atualizado',
    cineflux_state_v1: 'Perfis e Minha Lista sincronizados'
  };

  let isApplyingRemote = false;
  let connectedClients = 1;
  let isOnline = false;
  let eventSource = null;
  let networkInfo = null;
  const pushTimers = {};

  // Preserve original Storage.prototype.setItem
  const rawSetItem = Storage.prototype.setItem;

  // Smart merge for cineflux_state_v1 so device A's activeView never hijacks device B's current page!
  function mergeSharedAppState(remoteRawStr) {
    try {
      const remoteObj = JSON.parse(remoteRawStr || '{}');
      const localObj = JSON.parse(localStorage.getItem('cineflux_state_v1') || '{}');
      const merged = {
        ...remoteObj,
        activeView: localObj.activeView || remoteObj.activeView || 'inicio',
        activeRankTab: localObj.activeRankTab || remoteObj.activeRankTab || 'all',
        browseFilters: localObj.browseFilters || remoteObj.browseFilters,
        activeProfileId: localObj.activeProfileId || remoteObj.activeProfileId
      };
      return JSON.stringify(merged);
    } catch {
      return remoteRawStr;
    }
  }

  const STRIP_UPLOAD_IDENTITY_FIELDS = [
    'ownerId', 'ownerName', 'author', 'authorName', 'addedBy', 'addedById',
    'addedByName', 'accountId', 'profileId', 'email', 'phone', 'uploader',
    'uploaderId', 'uploaderName', 'ip', 'deviceId', 'userAgent', 'createdAt'
  ];

  function scrubAnonymousTitles(valStr) {
    try {
      const arr = JSON.parse(valStr || '[]');
      if (!Array.isArray(arr)) return valStr;
      const cleaned = arr.map((item) => {
        if (!item || typeof item !== 'object') return item;
        const copy = { ...item, isAnonymous: true };
        STRIP_UPLOAD_IDENTITY_FIELDS.forEach((f) => { delete copy[f]; });
        return copy;
      });
      return JSON.stringify(cleaned);
    } catch {
      return valStr;
    }
  }

  function stripDeviceLocalFields(key, valStr) {
    if (key === 'cineflux_custom_titles_v1') {
      return scrubAnonymousTitles(valStr);
    }
    if (key !== 'cineflux_state_v1') return valStr;
    try {
      const obj = JSON.parse(valStr || '{}');
      const copy = { ...obj };
      delete copy.activeView;
      delete copy.activeRankTab;
      delete copy.browseFilters;
      return JSON.stringify(copy);
    } catch {
      return valStr;
    }
  }

  const lastSyncedValues = {};

  function pushKeyToServer(key, rawValue) {
    if (!IS_HTTP || !SYNC_KEYS.has(key)) return;
    clearTimeout(pushTimers[key]);
    pushTimers[key] = setTimeout(() => {
      const sanitized = stripDeviceLocalFields(key, String(rawValue));
      // Anti-loop guard: never re-push the exact same value already in sync with server!
      if (lastSyncedValues[key] === sanitized) return;
      lastSyncedValues[key] = sanitized;
      fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: CLIENT_ID,
          key,
          value: sanitized,
          label: KEY_LABELS[key] || 'Dados sincronizados'
        })
      }).then((r) => r.ok ? r.json() : null).then((res) => {
        if (res && typeof res.connectedClients === 'number') {
          connectedClients = res.connectedClients;
          updateSyncIndicators();
        }
      }).catch(() => {});
    }, 450);
  }

  // Intercept localStorage writes transparently
  Storage.prototype.setItem = function (key, value) {
    rawSetItem.call(this, key, value);
    if (this === window.localStorage && !isApplyingRemote && SYNC_KEYS.has(key)) {
      pushKeyToServer(key, value);
    }
  };

  function applyRemoteKey(key, value, notify = true, label = '', forceNotify = false) {
    if (!SYNC_KEYS.has(key) || value === undefined || value === null) return;
    const rawStr = key === 'cineflux_custom_titles_v1' ? scrubAnonymousTitles(String(value)) : String(value);
    const finalStr = key === 'cineflux_state_v1' ? mergeSharedAppState(rawStr) : rawStr;
    const prevStr = localStorage.getItem(key);

    // Record incoming value so reloading modules NEVER bounce it back to server (zero ping-pong loops!)
    lastSyncedValues[key] = stripDeviceLocalFields(key, finalStr);

    if (prevStr === finalStr && !forceNotify) {
      return;
    }

    isApplyingRemote = true;
    try {
      if (prevStr !== finalStr) {
        rawSetItem.call(window.localStorage, key, finalStr);
      }
      if (notify) {
        window.dispatchEvent(new CustomEvent('cineflux:remote-sync', {
          detail: { key, label: label || KEY_LABELS[key] || 'Plataforma sincronizada' }
        }));
      }
    } finally {
      isApplyingRemote = false;
    }
  }

  function updateSyncIndicators() {
    document.querySelectorAll('[data-sync-indicator]').forEach((el) => {
      el.classList.toggle('is-online', isOnline);
      el.classList.toggle('is-offline', !isOnline);
      const countText = connectedClients > 1 ? ` · ${connectedClients} conectados` : '';
      el.textContent = isOnline ? `● Sincronizado${countText}` : '● Modo Local';
    });
    const modalCount = document.getElementById('mobile-connect-clients');
    if (modalCount) {
      modalCount.textContent = isOnline
        ? `🟢 ${connectedClients} ${connectedClients === 1 ? 'aparelho conectado' : 'aparelhos conectados'} em tempo real`
        : '🟡 Servidor local offline (abra via abrir-site.bat)';
    }
  }

  async function initialSync() {
    if (!IS_HTTP) {
      isOnline = false;
      updateSyncIndicators();
      return;
    }

    try {
      const [stateRes, netRes] = await Promise.all([
        fetch('/api/state', { cache: 'no-store' }),
        fetch('/api/network', { cache: 'no-store' })
      ]);

      if (netRes.ok) networkInfo = await netRes.json();

      if (stateRes.ok) {
        const json = await stateRes.json();
        isOnline = true;
        connectedClients = Math.max(1, json.connectedClients || 1);
        const serverData = json.data || {};
        let appliedAny = false;

        const hasJsonItems = (str) => {
          if (typeof str !== 'string') return false;
          try { const a = JSON.parse(str); return Array.isArray(a) && a.length > 0; } catch { return false; }
        };

        // Apply existing server state onto this device (NEVER let an empty server [] wipe real local titles/accounts!)
        for (const [k, v] of Object.entries(serverData)) {
          if (SYNC_KEYS.has(k) && v !== undefined && v !== null) {
            const before = localStorage.getItem(k);
            if ((k === 'cineflux_custom_titles_v1' || k === 'cineflux_accounts_v1') && !hasJsonItems(v) && hasJsonItems(before)) {
              continue; // Keep local movies/accounts and seed them UP to server below!
            }
            applyRemoteKey(k, v, false);
            if (localStorage.getItem(k) !== before) appliedAny = true;
          }
        }

        // Seed any local keys that server didn't have yet (or had empty [] while this device has real movies!)
        const toSeed = {};
        let hasSeed = false;
        SYNC_KEYS.forEach((k) => {
          const localVal = localStorage.getItem(k);
          if (localVal === null) return;
          const isProtectedArr = k === 'cineflux_custom_titles_v1' || k === 'cineflux_accounts_v1';
          if (isProtectedArr) {
            if (hasJsonItems(localVal) && !hasJsonItems(serverData[k])) {
              toSeed[k] = stripDeviceLocalFields(k, localVal);
              hasSeed = true;
            }
          } else if (serverData[k] === undefined) {
            toSeed[k] = stripDeviceLocalFields(k, localVal);
            hasSeed = true;
          }
        });

        if (hasSeed) {
          fetch('/api/seed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId: CLIENT_ID, data: toSeed })
          }).catch(() => {});
        }

        if (appliedAny) {
          window.dispatchEvent(new CustomEvent('cineflux:remote-sync', {
            detail: { key: '*', label: 'Catálogo sincronizado com o servidor' }
          }));
        }
      }
    } catch {
      isOnline = false;
    }

    updateSyncIndicators();
    connectSSE();
  }

  function connectSSE() {
    if (!IS_HTTP || typeof EventSource === 'undefined') return;
    if (eventSource) {
      try { eventSource.close(); } catch {}
    }
    try {
      eventSource = new EventSource(`/api/events?clientId=${encodeURIComponent(CLIENT_ID)}`);
      eventSource.onopen = () => {
        isOnline = true;
        updateSyncIndicators();
      };
      eventSource.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (typeof msg.connectedClients === 'number') {
            connectedClients = msg.connectedClients;
            updateSyncIndicators();
          }
          if (msg.type === 'sync' && msg.senderId !== CLIENT_ID) {
            applyRemoteKey(msg.key, msg.value, true, msg.label, true);
          }
        } catch {}
      };
      eventSource.onerror = () => {
        isOnline = false;
        updateSyncIndicators();
      };
    } catch {}
  }

  window.CineFluxSync = {
    getClientId: () => CLIENT_ID,
    isOnline: () => isOnline,
    getConnectedClients: () => connectedClients,
    getNetworkInfo: () => networkInfo,
    refreshNetworkInfo: async () => {
      if (!IS_HTTP) return null;
      try {
        const r = await fetch('/api/network', { cache: 'no-store' });
        if (r.ok) {
          networkInfo = await r.json();
          connectedClients = networkInfo.connectedClients || connectedClients;
          updateSyncIndicators();
          return networkInfo;
        }
      } catch {}
      return networkInfo;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialSync);
  } else {
    initialSync();
  }
})();
