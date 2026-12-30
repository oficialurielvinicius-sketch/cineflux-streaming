/**
 * CINEFLUX — Central Real-Time Sync Server (PC Site ↔ Mobile App)
 * Zero external dependencies! Runs on Node.js built-in http/fs/os.
 *
 * Features:
 * - Serves Desktop Web App (/) and Mobile PWA App (/app or /mobile.html)
 * - Listens on 0.0.0.0:3000 so phones on the same Wi-Fi connect directly
 * - Persists shared database in ./data/cineflux-db.json
 * - Real-time push sync across ALL connected PCs & Phones via SSE (/api/events)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'cineflux-db.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.apk': 'application/vnd.android.package-archive',
  '.woff2': 'font/woff2'
};

// Shared Platform Database (persisted to disk)
const PRIVATE_NEVER_SYNC_KEYS = new Set(['cineflux_private_upload_keys_v1']);
const UPLOADER_IDENTITY_FIELDS = [
  'ownerId', 'ownerName', 'author', 'authorName', 'addedBy', 'addedById',
  'addedByName', 'accountId', 'profileId', 'email', 'phone', 'uploader',
  'uploaderId', 'uploaderName', 'ip', 'deviceId', 'userAgent', 'createdAt'
];

function sanitizeSyncValue(key, rawValue) {
  if (key !== 'cineflux_custom_titles_v1' || typeof rawValue !== 'string') return rawValue;
  try {
    const arr = JSON.parse(rawValue);
    if (!Array.isArray(arr)) return rawValue;
    const scrubbed = arr.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const copy = { ...item, isAnonymous: true };
      for (const field of UPLOADER_IDENTITY_FIELDS) delete copy[field];
      return copy;
    });
    return JSON.stringify(scrubbed);
  } catch {
    return rawValue;
  }
}

let db = {
  version: 1,
  updatedAt: Date.now(),
  data: {}
};

function loadDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.data) {
        db = parsed;
        let scrubbed = false;
        for (const privKey of PRIVATE_NEVER_SYNC_KEYS) {
          if (db.data[privKey] !== undefined) { delete db.data[privKey]; scrubbed = true; }
        }
        if (typeof db.data.cineflux_custom_titles_v1 === 'string') {
          const cleanVal = sanitizeSyncValue('cineflux_custom_titles_v1', db.data.cineflux_custom_titles_v1);
          if (cleanVal !== db.data.cineflux_custom_titles_v1) {
            db.data.cineflux_custom_titles_v1 = cleanVal;
            scrubbed = true;
          }
        }
        if (scrubbed) saveDb();
      }
    }
  } catch (err) {
    console.error('[CINEFLUX DB] Failed to load db, starting fresh:', err.message);
  }
}

function saveDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[CINEFLUX DB] Failed to save db:', err.message);
  }
}

function getPublicOrigin(req) {
  if (process.env.RENDER_EXTERNAL_URL) {
    return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  return `http://${getLocalIPv4()}:${PORT}`;
}
function getLocalIPv4() {
  const nets = os.networkInterfaces();
  let fallback = 'localhost';
  for (const [name, list] of Object.entries(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (/wi-?fi|wlan|ethernet/i.test(name)) return net.address;
        fallback = net.address;
      }
    }
  }
  return fallback;
}

// Active SSE Clients (PCs & Mobile Phones)
const sseClients = new Map(); // clientId -> res

function broadcastSSE(payload, excludeClientId = null) {
  const frame = `data: ${JSON.stringify(payload)}\n\n`;
  for (const [cid, res] of sseClients.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    try {
      res.write(frame);
    } catch {
      sseClients.delete(cid);
    }
  }
}

// Keep-alive ping every 25s
setInterval(() => {
  for (const [cid, res] of sseClients.entries()) {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      sseClients.delete(cid);
    }
  }
}, 25000);

function sendJson(res, statusCode, obj) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req, maxBytes = 18 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

loadDb();

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  // 0. Health Check (Render / Railway uptime probe)
  if (pathname === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }

  // 1. Network Info API (auto-detects Render HTTPS origin in production OR Wi-Fi IP locally)
  if (pathname === '/api/network' && req.method === 'GET') {
    const ip = getLocalIPv4();
    const origin = getPublicOrigin(req);
    const apkFile = path.join(ROOT, 'downloads', 'CINEFLUX.apk');
    const hasApk = fs.existsSync(apkFile);
    const apkSizeMB = hasApk ? Number((fs.statSync(apkFile).size / (1024 * 1024)).toFixed(2)) : 0;
    return sendJson(res, 200, {
      ip,
      port: PORT,
      origin,
      isOnlineHttps: origin.startsWith('https://'),
      desktopUrl: `${origin}/`,
      mobileUrl: `${origin}/app`,
      installUrl: `${origin}/instalar`,
      apkAvailable: hasApk,
      apkSizeMB,
      apkUrl: hasApk ? `${origin}/download/CINEFLUX.apk` : null,
      connectedClients: sseClients.size,
      dbVersion: db.version
    });
  }

  // 1b. Direct Android APK Download Route (supports GET & HEAD for Android Download Manager)
  if (pathname === '/download/CINEFLUX.apk' && (req.method === 'GET' || req.method === 'HEAD')) {
    const apkFile = path.join(ROOT, 'downloads', 'CINEFLUX.apk');
    if (!fs.existsSync(apkFile)) {
      return sendJson(res, 404, { error: 'Arquivo CINEFLUX.apk ainda não compilado na pasta downloads/.' });
    }
    const stat = fs.statSync(apkFile);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="CINEFLUX.apk"',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(apkFile).pipe(res);
    return;
  }

  // 2. Get Full Shared State API
  if (pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, {
      version: db.version,
      updatedAt: db.updatedAt,
      connectedClients: sseClients.size,
      data: db.data
    });
  }

  // 3. Push Sync Key Update (PC <-> Mobile Instant Propagation, Zero-Log Anonymous Uploads)
  if (pathname === '/api/sync' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { clientId, key, value, label } = body;
      if (!key || typeof key !== 'string' || !key.startsWith('cineflux_') || PRIVATE_NEVER_SYNC_KEYS.has(key)) {
        return sendJson(res, 400, { error: 'Invalid sync key' });
      }

      const safeValue = (value === null || value === undefined) ? value : sanitizeSyncValue(key, value);

      if (safeValue === null || safeValue === undefined) {
        delete db.data[key];
      } else {
        db.data[key] = safeValue;
      }
      db.version += 1;
      db.updatedAt = Date.now();
      saveDb();

      // Push live update to every other connected PC / Mobile Phone immediately!
      // For published videos, never expose senderId to other clients for strict publisher anonymity.
      broadcastSSE({
        type: 'sync',
        key,
        value: safeValue,
        label: label || key,
        senderId: key === 'cineflux_custom_titles_v1' ? 'anonymous' : (clientId || 'unknown'),
        version: db.version,
        connectedClients: sseClients.size
      }, clientId);

      return sendJson(res, 200, { ok: true, version: db.version, connectedClients: sseClients.size });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 4. Bulk Seed Sync (when server db is brand new and client sends initial state)
  if (pathname === '/api/seed' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const incoming = body.data || {};
      let changed = false;
      for (const [k, v] of Object.entries(incoming)) {
        if (k.startsWith('cineflux_') && !PRIVATE_NEVER_SYNC_KEYS.has(k) && db.data[k] === undefined && v !== null && v !== undefined) {
          db.data[k] = sanitizeSyncValue(k, v);
          changed = true;
        }
      }
      if (changed) {
        db.version += 1;
        db.updatedAt = Date.now();
        saveDb();
      }
      return sendJson(res, 200, { ok: true, version: db.version, data: db.data });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5. Real-Time SSE Event Stream
  if (pathname === '/api/events' && req.method === 'GET') {
    const clientId = parsedUrl.searchParams.get('clientId') || `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(`retry: 3000\n\n`);
    sseClients.set(clientId, res);

    // Notify everyone of updated connected-devices count
    broadcastSSE({ type: 'presence', connectedClients: sseClients.size });

    req.on('close', () => {
      sseClients.delete(clientId);
      broadcastSSE({ type: 'presence', connectedClients: sseClients.size });
    });
    return;
  }

  // 6. Static Files + Clean Routes (/app -> mobile.html, /instalar -> instalar.html)
  let relPath = pathname;
  if (relPath === '/' || relPath === '') relPath = '/index.html';
  else if (relPath === '/app' || relPath === '/app/' || relPath === '/mobile') relPath = '/mobile.html';
  else if (relPath === '/instalar' || relPath === '/instalar/' || relPath === '/baixar') relPath = '/instalar.html';

  let filePath = path.join(ROOT, relPath);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      filePath = path.join(ROOT, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': contentType, 'Cache-Control': 'no-cache' };
    if (relPath === '/sw.js') headers['Service-Worker-Allowed'] = '/';
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIPv4();
  console.log('\n  =====================================================');
  console.log('   CINEFLUX — Servidor Coligado PC <-> Celular ATIVO!');
  console.log('  =====================================================');
  console.log(`   Site PC:      http://localhost:${PORT}`);
  console.log(`   App Celular:  http://${ip}:${PORT}/app`);
  console.log(`   Link Whats:   http://${ip}:${PORT}/instalar`);
  console.log(`   Banco Shared: ${DB_FILE}`);
  console.log('  =====================================================\n');
});
