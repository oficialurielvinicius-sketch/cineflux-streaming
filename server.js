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
const crypto = require('crypto');
const { Readable } = require('stream');
const { spawn, execFileSync } = require('child_process');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const MEDIA_DIR = path.join(ROOT, 'media');
const DB_FILE = path.join(DATA_DIR, 'cineflux-db.json');

// Locate FFmpeg binary (bundled ffmpeg-static preferred, system PATH fallback)
let FFMPEG_BIN = null;
try {
  const staticPath = require('ffmpeg-static');
  if (staticPath && fs.existsSync(staticPath)) {
    try { fs.chmodSync(staticPath, 0o755); } catch {}
    FFMPEG_BIN = staticPath;
  }
} catch {}
if (!FFMPEG_BIN) {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    FFMPEG_BIN = 'ffmpeg';
  } catch {}
}

if (!fs.existsSync(MEDIA_DIR)) {
  try { fs.mkdirSync(MEDIA_DIR, { recursive: true }); } catch {}
}

// Automatic Subtitle Lookup (OpenSubtitles v3 public CDN — zero API key, prioritizes PT-BR "pob" first!)
async function lookupAutoSubtitles({ imdbId = '', title = '', type = 'movie', season = 1, episode = 1 } = {}) {
  let resolvedId = String(imdbId || '').trim();
  let mediaType = type === 'series' || type === 'anime' ? 'series' : 'movie';

  if (!/^tt\d{5,10}$/.test(resolvedId) && title) {
    try {
      const results = await searchImdbTitles(title);
      if (results && results.length) {
        const best = results.find((r) => (mediaType === 'series' ? r.type !== 'movie' : r.type === 'movie')) || results[0];
        if (best && best.imdbId) {
          resolvedId = best.imdbId;
          if (best.type === 'series' || best.type === 'anime') mediaType = 'series';
        }
      }
    } catch {}
  }

  if (!/^tt\d{5,10}$/.test(resolvedId)) {
    return { ok: false, imdbId: '', ptTracks: [], enTracks: [], error: 'Título sem correspondência no IMDb.' };
  }

  const cacheKey = `autosub:${mediaType}:${resolvedId}:${season}:${episode}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const subId = mediaType === 'series' ? `${resolvedId}:${Number(season) || 1}:${Number(episode) || 1}` : resolvedId;
  const apiUrl = `https://opensubtitles-v3.strem.io/subtitles/${mediaType}/${encodeURIComponent(subId)}.json`;
  const data = await fetchJsonWithTimeout(apiUrl, 7000);
  const list = (data && Array.isArray(data.subtitles)) ? data.subtitles : [];

  const isAllowedSubUrl = (u) => typeof u === 'string' && /^https:\/\/[a-z0-9.-]*strem\.io\//i.test(u);

  // Strictly prioritize Brazilian Portuguese (pob / pt-br) BEFORE European Portuguese (por)!
  const pob = list.filter((s) => /^(pob|pt-br|pb)$/i.test(String(s.lang || '')) && isAllowedSubUrl(s.url));
  const por = list.filter((s) => /^(por|pt|pt-pt)$/i.test(String(s.lang || '')) && isAllowedSubUrl(s.url));
  const eng = list.filter((s) => /^(eng|en)$/i.test(String(s.lang || '')) && isAllowedSubUrl(s.url));

  const ptRaw = [...pob, ...por].slice(0, 4);
  const enRaw = eng.slice(0, 3);

  const ptTracks = ptRaw.map((s, i) => ({
    label: /^(pob|pt-br|pb)$/i.test(String(s.lang || '')) ? `Português (BR) #${i + 1}` : `Português #${i + 1}`,
    lang: 'pt-BR',
    url: `/api/proxy-subtitle?url=${encodeURIComponent(s.url)}`
  }));
  const enTracks = enRaw.map((s, i) => ({
    label: `Inglês #${i + 1}`,
    lang: 'en-US',
    url: `/api/proxy-subtitle?url=${encodeURIComponent(s.url)}`
  }));

  const result = {
    ok: ptTracks.length > 0 || enTracks.length > 0,
    imdbId: resolvedId,
    mediaType,
    ptTracks,
    enTracks
  };
  cacheSet(cacheKey, result);
  return result;
}

// Active Smart TV QR Code Login Sessions: token -> { token, shortCode, status, payload, expiresAt }
const tvLoginSessions = new Map();
const tvLoginByCode = new Map();

function pruneTvLoginSessions() {
  const now = Date.now();
  for (const [tok, sess] of tvLoginSessions.entries()) {
    if (sess.expiresAt <= now) {
      tvLoginSessions.delete(tok);
      tvLoginByCode.delete(sess.shortCode);
    }
  }
}

function generateTvShortCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

function decodeSubtitleBuffer(buf) {
  if (!buf || !buf.length) return '';
  // Strip UTF-8 BOM if present
  let b = buf;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    return b.subarray(3).toString('utf8');
  }
  const utf8 = b.toString('utf8');
  // If invalid UTF-8 replacement chars appear, decode as Windows-1252 / Latin-1 (common in PT-BR .srt files!)
  if (utf8.includes('\uFFFD')) {
    return b.toString('latin1');
  }
  return utf8;
}

function convertSrtToVtt(rawText) {
  let txt = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!txt) return { vtt: 'WEBVTT\n\n', cueCount: 0 };
  // Convert SRT timestamp commas (00:01:23,456) to WebVTT dots (00:01:23.456)
  txt = txt.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2 --> $3.$4');
  // Strip ASS alignment tags like {\an8}
  txt = txt.replace(/\{\\an\d+\}/g, '');
  if (!/^WEBVTT\b/i.test(txt)) {
    txt = `WEBVTT\n\n${txt}\n`;
  }
  const cueCount = (txt.match(/\d{1,2}:\d{2}(?::\d{2})?\.\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?\.\d{3}/g) || []).length;
  return { vtt: txt, cueCount };
}

async function uploadTextToCloudS3(textContent, objectKey, contentType = 'text/vtt; charset=utf-8') {
  const https = require('https');
  const buf = Buffer.from(textContent, 'utf8');
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const signed = buildS3SigV4Headers('PUT', objectKey, {
    'content-type': contentType
  }, hash);
  await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.canonicalUri,
      method: 'PUT',
      headers: {
        ...signed.headers,
        'Content-Length': buf.length
      }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve();
        else reject(new Error(`Subtitle S3 PUT failed (${res.statusCode}): ${body.slice(0, 120)}`));
      });
    });
    req.on('error', reject);
    req.end(buf);
  });
}

function streamCloudSubtitle(req, res, objectKey) {
  if (!/^sub-[a-f0-9]+\.vtt$/.test(objectKey)) {
    res.writeHead(400);
    res.end('Invalid subtitle key');
    return;
  }
  const localPath = path.join(MEDIA_DIR, objectKey);
  if (fs.existsSync(localPath)) {
    res.writeHead(200, {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(localPath).pipe(res);
    return;
  }
  if (!isCloudS3Enabled()) {
    res.writeHead(404);
    res.end('Subtitle not found');
    return;
  }
  const https = require('https');
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const signed = buildS3SigV4Headers('GET', objectKey, {}, emptySha);
  const upReq = https.request({
    hostname: signed.ep.hostname,
    port: signed.ep.port || 443,
    path: signed.canonicalUri,
    method: 'GET',
    headers: signed.headers
  }, (upRes) => {
    res.writeHead(upRes.statusCode || 200, {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*'
    });
    upRes.pipe(res);
  });
  upReq.on('error', () => {
    if (!res.headersSent) { res.writeHead(502); res.end('Subtitle error'); }
  });
  upReq.end();
}

function readRawBufferBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('Arquivo de legenda maior que 4 MB.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Active MP4 conversion jobs: jobId -> status object
const transcodeJobs = new Map();

// Active Google Drive live-remux FFmpeg processes keyed by session id (prevents leaks on seek/close)
const activeRemuxProcs = new Map();

function gdriveDirectUrl(fileId) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
}

async function proxyGdriveRawHttp(req, res, fileId, contentType = 'video/mp4') {
  const driveUrl = gdriveDirectUrl(fileId);
  const upCtrl = new AbortController();
  req.on('close', () => upCtrl.abort());
  try {
    const upHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
    };
    if (req.headers.range) upHeaders.Range = req.headers.range;
    const upstream = await fetch(driveUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: upHeaders,
      redirect: 'follow',
      signal: upCtrl.signal
    });
    const upCt = String(upstream.headers.get('content-type') || '').toLowerCase();
    if (upstream.status >= 400 || upCt.includes('text/html')) {
      imdbCache.delete(`gdrive:${fileId}`);
      res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Google Drive indisponível ou limite de cota excedido para este arquivo.');
      return;
    }
    const outHeaders = {
      'Content-Type': contentType,
      'Content-Disposition': 'inline',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    };
    const cr = upstream.headers.get('content-range');
    const cl = upstream.headers.get('content-length');
    if (cr) outHeaders['Content-Range'] = cr;
    if (cl) outHeaders['Content-Length'] = cl;
    res.writeHead(upstream.status === 206 ? 206 : 200, outHeaders);
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }
    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', () => { try { res.end(); } catch {} });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.writeHead(502);
      res.end('Upstream stream error');
    }
  }
}

async function probeGdriveFile(fileId) {
  const id = String(fileId || '').trim();
  if (!/^[A-Za-z0-9_-]{15,80}$/.test(id)) return { ok: false, error: 'ID do Google Drive inválido.' };
  const cacheKey = `gdrive:${id}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const url = gdriveDirectUrl(id);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  let headRes;
  try {
    // Check full-file availability first (respects Google Drive public sharing & quota policies cleanly)
    headRes = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        Range: 'bytes=0-',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
      },
      redirect: 'follow'
    });
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: 'Não foi possível conectar ao Google Drive.' };
  }
  clearTimeout(timer);

  const ct = String(headRes.headers.get('content-type') || '').toLowerCase();
  if (headRes.status >= 400 || ct.includes('text/html')) {
    let sample = '';
    try { sample = (await headRes.text()).slice(0, 800); } catch {}
    const isQuota = /quota exceeded|cota|too many users/i.test(sample);
    return {
      ok: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? 'O Google Drive bloqueou este vídeo por limite de cota pública (arquivo muito grande ou muitos acessos). Use um MP4 menor ou hospede em Cloudflare R2 (10 GB grátis sem limite de plays).'
        : 'Google Drive bloqueou o acesso. Verifique se o compartilhamento está em "Qualquer pessoa com o link".'
    };
  }

  const cr = String(headRes.headers.get('content-range') || '');
  const sizeMatch = cr.match(/\/(\d+)$/);
  const totalSize = sizeMatch ? Number(sizeMatch[1]) : Number(headRes.headers.get('content-length') || 0);
  const cd = String(headRes.headers.get('content-disposition') || '');
  const fnMatch = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)/i);
  const filename = fnMatch ? decodeURIComponent(fnMatch[1].trim()) : '';

  // Read only first 64 bytes for container detection, then close upstream cleanly
  let magicBuf = Buffer.alloc(0);
  try {
    const rdr = headRes.body.getReader();
    const { value } = await rdr.read();
    if (value) magicBuf = Buffer.from(value).subarray(0, 64);
    await rdr.cancel();
  } catch {}
  const magicHex = magicBuf.subarray(0, 16).toString('hex');
  const magicAscii = magicBuf.subarray(0, 16).toString('ascii');

  let container = 'other';
  if (magicAscii.includes('ftyp') || /\.(mp4|m4v|mov)$/i.test(filename)) container = 'mp4';
  else if (magicHex.startsWith('1a45dfa3') || /\.(mkv|webm)$/i.test(filename)) {
    container = /\.webm$/i.test(filename) ? 'webm' : 'mkv';
  } else if (/\.avi$/i.test(filename)) container = 'avi';

  // Quick FFmpeg header probe (~1s) to inspect exact codecs, total duration & dual-audio tracks
  let durationSec = 0;
  let videoCodec = 'unknown';
  let audioCodec = 'unknown';
  const audioTracks = [];

  if (FFMPEG_BIN && container !== 'mp4' && container !== 'webm') {
    try {
      await new Promise((resolve) => {
        const p = spawn(FFMPEG_BIN, ['-hide_banner', '-i', url], { windowsHide: true });
        let stderr = '';
        const killT = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} resolve(); }, 9000);
        p.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
        p.on('close', () => {
          clearTimeout(killT);
          const dm = stderr.match(/Duration:\s*(\d+:\d+:\d+(?:\.\d+)?)/);
          if (dm) durationSec = Math.round(parseFfmpegSeconds(dm[1]));
          const vm = stderr.match(/Stream #\d+:\d+[^:]*:\s*Video:\s*([a-z0-9_]+)/i);
          if (vm) videoCodec = vm[1].toLowerCase();
          const audioLines = stderr.match(/Stream #\d+:\d+(?:\(([a-z]{2,3})\))?[^:]*:\s*Audio:\s*([a-z0-9_]+)/gi) || [];
          audioLines.forEach((line, idx) => {
            const am = line.match(/Stream #\d+:\d+(?:\(([a-z]{2,3})\))?[^:]*:\s*Audio:\s*([a-z0-9_]+)/i);
            if (am) {
              const lang = (am[1] || 'und').toLowerCase();
              const codec = (am[2] || 'unknown').toLowerCase();
              if (idx === 0) audioCodec = codec;
              audioTracks.push({ audioIdx: idx, lang, codec });
            }
          });
          resolve();
        });
        p.on('error', () => { clearTimeout(killT); resolve(); });
      });
    } catch {}
  }

  const isDirectSafe =
    (container === 'mp4' || container === 'webm') &&
    (videoCodec === 'h264' || videoCodec === 'vp9' || videoCodec === 'vp8' || videoCodec === 'unknown') &&
    (audioCodec === 'aac' || audioCodec === 'mp3' || audioCodec === 'opus' || audioCodec === 'vorbis' || audioCodec === 'unknown');

  const info = {
    ok: true,
    id,
    filename,
    totalSize,
    container,
    videoCodec,
    audioCodec,
    durationSec,
    audioTracks,
    mode: isDirectSafe ? 'direct' : (FFMPEG_BIN ? 'remux' : 'direct')
  };
  cacheSet(cacheKey, info);
  return info;
}

const S3_CONFIG = {
  endpoint: (process.env.S3_ENDPOINT || process.env.R2_ENDPOINT || process.env.B2_ENDPOINT || '').replace(/\/+$/, ''),
  bucket: (process.env.S3_BUCKET || process.env.R2_BUCKET || process.env.B2_BUCKET || '').trim(),
  accessKeyId: (process.env.S3_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || process.env.B2_KEY_ID || '').trim(),
  secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || process.env.B2_APP_KEY || '').trim(),
  publicUrl: (process.env.S3_PUBLIC_URL || process.env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
  region: (process.env.S3_REGION || process.env.R2_REGION || process.env.B2_REGION || '').trim()
};

function getS3Region() {
  if (S3_CONFIG.region) return S3_CONFIG.region;
  const m = S3_CONFIG.endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  if (m && m[1]) return m[1];
  return 'auto';
}

function isCloudS3Enabled() {
  // Works with BOTH Public Buckets (R2) AND 100% Free Private Buckets (Backblaze B2 — NO credit card needed!)
  return Boolean(S3_CONFIG.endpoint && S3_CONFIG.bucket && S3_CONFIG.accessKeyId && S3_CONFIG.secretAccessKey);
}

function encodeS3Segment(seg) {
  return encodeURIComponent(String(seg || '')).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildS3SigV4Headers(method, objectKey, extraHeaders = {}, payloadHash = 'UNSIGNED-PAYLOAD', queryString = '') {
  const ep = new URL(S3_CONFIG.endpoint.startsWith('http') ? S3_CONFIG.endpoint : `https://${S3_CONFIG.endpoint}`);
  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const canonicalUri = cleanKey
    ? `/${encodeS3Segment(S3_CONFIG.bucket)}/${cleanKey.split('/').map(encodeS3Segment).join('/')}`
    : `/${encodeS3Segment(S3_CONFIG.bucket)}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = getS3Region();

  const merged = {
    host: ep.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined && v !== null && v !== '') merged[k.toLowerCase()] = String(v);
  }
  const sortedKeys = Object.keys(merged).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${merged[k].trim()}\n`).join('');
  const signedHeaders = sortedKeys.join(';');
  const canonicalRequest = `${method}\n${canonicalUri}\n${queryString}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const hashHex = (v) => crypto.createHash('sha256').update(v).digest('hex');
  const hmac = (k, v) => crypto.createHmac('sha256', k).update(v).digest();

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${hashHex(canonicalRequest)}`;
  const kDate = hmac(`AWS4${S3_CONFIG.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    ep,
    canonicalUri,
    requestPath: queryString ? `${canonicalUri}?${queryString}` : canonicalUri,
    headers: {
      ...merged,
      Authorization: `AWS4-HMAC-SHA256 Credential=${S3_CONFIG.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    }
  };
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

// List videos already stored in the private Backblaze B2 / S3 / R2 bucket (1-click picker in Studio!)
async function listCloudS3Videos() {
  if (!isCloudS3Enabled()) return { ok: false, files: [], totalBytes: 0, bucket: '' };
  const https = require('https');
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const signed = buildS3SigV4Headers('GET', '', {}, emptySha, 'list-type=2');

  const xml = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.requestPath,
      method: 'GET',
      headers: signed.headers
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(body);
        else reject(new Error(`S3 ListObjects falhou (${res.statusCode})`));
      });
    });
    req.on('error', reject);
    req.end();
  });

  const files = [];
  let totalBytes = 0;
  const blocks = xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || [];
  for (const b of blocks) {
    const km = b.match(/<Key>([\s\S]*?)<\/Key>/);
    const sm = b.match(/<Size>(\d+)<\/Size>/);
    const lm = b.match(/<LastModified>([\s\S]*?)<\/LastModified>/);
    if (!km) continue;
    const key = decodeXmlEntities(km[1].trim());
    const size = sm ? Number(sm[1]) : 0;
    totalBytes += size;
    if (!/\.(mp4|m4v|webm|mov|m3u8|mkv)$/i.test(key)) continue;
    files.push({
      key,
      size,
      sizeMB: Number((size / (1024 * 1024)).toFixed(1)),
      lastModified: lm ? lm[1].trim() : '',
      playUrl: S3_CONFIG.publicUrl ? `${S3_CONFIG.publicUrl}/${key}` : `/api/cloud-video?key=${encodeURIComponent(key)}`
    });
  }
  files.sort((a, b) => String(b.lastModified).localeCompare(String(a.lastModified)));
  return {
    ok: true,
    bucket: 'Nuvem Privada',
    files,
    totalBytes,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(1))
  };
}

// Generate AWS SigV4 Query-String Presigned PUT URL for Direct Browser -> Backblaze B2/S3/R2 Upload (up to 5 GB, zero Render disk/timeout!)
function createPresignedS3PutUrl(objectKey, expiresSec = 3600) {
  const ep = new URL(S3_CONFIG.endpoint.startsWith('http') ? S3_CONFIG.endpoint : `https://${S3_CONFIG.endpoint}`);
  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const canonicalUri = `/${encodeS3Segment(S3_CONFIG.bucket)}/${cleanKey.split('/').map(encodeS3Segment).join('/')}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = getS3Region();
  const scope = `${dateStamp}/${region}/s3/aws4_request`;

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${S3_CONFIG.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSec)],
    ['X-Amz-SignedHeaders', 'host']
  ];
  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeS3Segment(k)}=${encodeS3Segment(v)}`)
    .join('&');

  const canonicalHeaders = `host:${ep.host}\n`;
  const signedHeaders = 'host';
  const canonicalRequest = `PUT\n${canonicalUri}\n${canonicalQueryString}\n${canonicalHeaders}\n${signedHeaders}\nUNSIGNED-PAYLOAD`;

  const hashHex = (v) => crypto.createHash('sha256').update(v).digest('hex');
  const hmac = (k, v) => crypto.createHmac('sha256', k).update(v).digest();
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${hashHex(canonicalRequest)}`;
  const kDate = hmac(`AWS4${S3_CONFIG.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return `https://${ep.host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

// S3 / Backblaze B2 Multipart Upload Helpers (10 MB chunks — zero timeout, auto-retry, supports up to 10 GB!)
async function initCloudMultipartUpload(objectKey, contentType = 'video/mp4') {
  const https = require('https');
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const signed = buildS3SigV4Headers('POST', objectKey, {
    'content-disposition': 'inline',
    'content-type': contentType
  }, emptySha, 'uploads=');

  const xml = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.requestPath,
      method: 'POST',
      headers: signed.headers
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(body);
        else reject(new Error(`B2 Multipart Init falhou (${res.statusCode}): ${body.slice(0, 180)}`));
      });
    });
    req.on('error', reject);
    req.end();
  });

  const m = xml.match(/<UploadId>([\s\S]*?)<\/UploadId>/);
  if (!m || !m[1]) throw new Error('Backblaze B2 não retornou UploadId.');
  return decodeXmlEntities(m[1].trim());
}

async function uploadCloudMultipartChunk(objectKey, uploadId, partNumber, buf) {
  const https = require('https');
  const payloadHash = crypto.createHash('sha256').update(buf).digest('hex');
  const qs = `partNumber=${encodeS3Segment(String(partNumber))}&uploadId=${encodeS3Segment(uploadId)}`;
  const signed = buildS3SigV4Headers('PUT', objectKey, {}, payloadHash, qs);

  return await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.requestPath,
      method: 'PUT',
      headers: {
        ...signed.headers,
        'Content-Length': buf.length
      }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const rawEtag = String(res.headers.etag || '').trim();
          const cleanEtag = rawEtag.replace(/^"+|"+$/g, '');
          resolve(cleanEtag);
        } else {
          reject(new Error(`B2 UploadPart #${partNumber} falhou (${res.statusCode}): ${body.slice(0, 180)}`));
        }
      });
    });
    req.on('error', reject);
    req.end(buf);
  });
}

async function completeCloudMultipartUpload(objectKey, uploadId, parts) {
  const https = require('https');
  const sorted = [...parts].sort((a, b) => Number(a.partNumber) - Number(b.partNumber));
  const xmlParts = sorted.map((p) => {
    const cleanEtag = String(p.etag || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return `<Part><PartNumber>${Number(p.partNumber)}</PartNumber><ETag>"${cleanEtag}"</ETag></Part>`;
  }).join('');
  const bodyXml = `<CompleteMultipartUpload>${xmlParts}</CompleteMultipartUpload>`;
  const buf = Buffer.from(bodyXml, 'utf8');
  const payloadHash = crypto.createHash('sha256').update(buf).digest('hex');
  const qs = `uploadId=${encodeS3Segment(uploadId)}`;
  const signed = buildS3SigV4Headers('POST', objectKey, {
    'content-type': 'application/xml'
  }, payloadHash, qs);

  await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.requestPath,
      method: 'POST',
      headers: {
        ...signed.headers,
        'Content-Length': buf.length
      }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300 && !body.includes('<Error>')) resolve();
        else reject(new Error(`B2 CompleteMultipart falhou (${res.statusCode}): ${body.slice(0, 200)}`));
      });
    });
    req.on('error', reject);
    req.end(buf);
  });

  return S3_CONFIG.publicUrl
    ? `${S3_CONFIG.publicUrl}/${objectKey}`
    : `/api/cloud-video?key=${encodeURIComponent(objectKey)}`;
}

async function abortCloudMultipartUpload(objectKey, uploadId) {
  if (!isCloudS3Enabled() || !objectKey || !uploadId) return;
  const https = require('https');
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const qs = `uploadId=${encodeS3Segment(uploadId)}`;
  const signed = buildS3SigV4Headers('DELETE', objectKey, {}, emptySha, qs);
  await new Promise((resolve) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.requestPath,
      method: 'DELETE',
      headers: signed.headers
    }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.end();
  });
}

// Delete an object from private Backblaze B2 / S3 / R2 bucket when a movie is deleted
async function deleteCloudS3Video(objectKey) {
  if (!isCloudS3Enabled() || !objectKey) return false;
  const https = require('https');
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const signed = buildS3SigV4Headers('DELETE', objectKey, {}, emptySha);
  await new Promise((resolve) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.canonicalUri,
      method: 'DELETE',
      headers: signed.headers
    }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.end();
  });
  return true;
}

// Zero-dependency AWS SigV4 streaming PUT uploader (Cloudflare R2, Backblaze B2 Private/Public & AWS S3!)
async function uploadFileToCloudS3(localFilePath, objectKey, contentType = 'video/mp4') {
  const https = require('https');
  const stat = fs.statSync(localFilePath);
  const signed = buildS3SigV4Headers('PUT', objectKey, {
    'content-disposition': 'inline',
    'content-type': contentType
  }, 'UNSIGNED-PAYLOAD');

  await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: signed.ep.hostname,
      port: signed.ep.port || 443,
      path: signed.canonicalUri,
      method: 'PUT',
      headers: {
        ...signed.headers,
        'Content-Length': stat.size
      }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve();
        else reject(new Error(`Cloud S3/B2/R2 PUT falhou (${res.statusCode}): ${body.slice(0, 200)}`));
      });
    });
    req.on('error', reject);
    fs.createReadStream(localFilePath).pipe(req);
  });

  if (S3_CONFIG.publicUrl) {
    return `${S3_CONFIG.publicUrl}/${objectKey}`;
  }
  return `/api/cloud-video?key=${encodeURIComponent(objectKey)}`;
}

// Signed HTTP 206 streaming proxy for PRIVATE Backblaze B2 / S3 / R2 buckets (100% Play-Only, zero public download link!)
function streamPrivateCloudVideo(req, res, objectKey) {
  if (!isCloudS3Enabled()) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Armazenamento em nuvem S3/B2/R2 não configurado.');
    return;
  }
  const https = require('https');
  const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const extra = {};
  if (req.headers.range) extra.range = req.headers.range;
  const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const signed = buildS3SigV4Headers(method, objectKey, extra, emptySha);

  const upReq = https.request({
    hostname: signed.ep.hostname,
    port: signed.ep.port || 443,
    path: signed.canonicalUri,
    method,
    headers: signed.headers
  }, (upRes) => {
    const outHeaders = {
      'Content-Type': upRes.headers['content-type'] || 'video/mp4',
      'Content-Disposition': 'inline',
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
      'Access-Control-Allow-Origin': '*'
    };
    if (upRes.headers['content-range']) outHeaders['Content-Range'] = upRes.headers['content-range'];
    if (upRes.headers['content-length']) outHeaders['Content-Length'] = upRes.headers['content-length'];
    res.writeHead(upRes.statusCode || 200, outHeaders);
    if (method === 'HEAD') {
      upRes.resume();
      res.end();
      return;
    }
    upRes.pipe(res);
  });

  req.on('close', () => { try { upReq.destroy(); } catch {} });
  upReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502);
      res.end('Erro ao conectar ao servidor de vídeo na nuvem.');
    }
  });
  upReq.end();
}

function getMediaStorageStats() {
  let count = 0;
  let totalBytes = 0;
  try {
    if (fs.existsSync(MEDIA_DIR)) {
      for (const f of fs.readdirSync(MEDIA_DIR)) {
        if (f.endsWith('.mp4') && !f.startsWith('tmp_')) {
          const st = fs.statSync(path.join(MEDIA_DIR, f));
          if (st.isFile()) {
            count += 1;
            totalBytes += st.size;
          }
        }
      }
    }
  } catch {}
  return {
    ffmpegAvailable: Boolean(FFMPEG_BIN),
    cloudS3Permanent: isCloudS3Enabled(),
    storageMode: isCloudS3Enabled()
      ? 'cloud-r2-permanent'
      : (process.env.RENDER_EXTERNAL_URL ? 'render-cloud-temp' : 'local-pc-disk'),
    mediaFolder: isCloudS3Enabled()
      ? 'Nuvem Privada (Servidor Seguro)'
      : (process.env.RENDER_EXTERNAL_URL ? 'Nuvem Segura (/media)' : 'Servidor Local'),
    storedVideosCount: count,
    storedVideosMB: Number((totalBytes / (1024 * 1024)).toFixed(2))
  };
}

function parseFfmpegSeconds(timeStr) {
  const m = String(timeStr || '').match(/(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function startMp4TranscodeJob(tmpPath, origSize, preset = '720p') {
  const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
  const outName = `vid-${crypto.randomBytes(8).toString('hex')}.mp4`;
  const outPath = path.join(MEDIA_DIR, outName);
  const mediaUrl = `/media/${outName}`;

  const job = {
    jobId,
    status: 'converting',
    progress: 2,
    preset,
    originalSize: origSize,
    finalSize: 0,
    savedPercent: 0,
    mediaUrl: '',
    converted: false,
    error: ''
  };
  transcodeJobs.set(jobId, job);

  // Auto-expire finished job metadata after 30 min
  const scheduleCleanup = () => setTimeout(() => transcodeJobs.delete(jobId), 30 * 60 * 1000);

  // Fallback if FFmpeg is not available on this host
  if (!FFMPEG_BIN) {
    try {
      fs.renameSync(tmpPath, outPath);
      const finalSize = fs.statSync(outPath).size;
      job.status = 'done';
      job.progress = 100;
      job.finalSize = finalSize;
      job.savedPercent = 0;
      job.mediaUrl = mediaUrl;
      job.converted = false;
      scheduleCleanup();
    } catch (err) {
      job.status = 'error';
      job.error = err.message;
      try { fs.unlinkSync(tmpPath); } catch {}
      scheduleCleanup();
    }
    return job;
  }

  // Fast Direct Pass-Through for already-converted MP4s (strips metadata + faststart in ~2s, zero CPU bottleneck!)
  const isDirectPass = preset === 'direct';

  // Pick high-clarity streaming MP4 (H.264 + AAC + faststart + strip ALL personal metadata!)
  const profiles = {
    '480p': { scale: "scale='min(854,iw)':-2", crf: '25', ab: '128k' },
    '720p': { scale: "scale='min(1280,iw)':-2", crf: '22', ab: '160k' },
    '1080p': { scale: "scale='min(1920,iw)':-2", crf: '21', ab: '192k' }
  };
  const cfg = profiles[preset] || profiles['720p'];

  const args = isDirectPass
    ? [
        '-y',
        '-i', tmpPath,
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-map_metadata', '-1', // Strip ALL camera/GPS/OS/author metadata for extreme anonymity!
        '-c', 'copy',
        '-movflags', '+faststart', // Instant seek/streaming start on mobile & web
        outPath
      ]
    : [
        '-y',
        '-i', tmpPath,
        '-map_metadata', '-1', // Strip ALL camera/GPS/OS/author metadata for extreme anonymity!
        '-vf', cfg.scale,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', cfg.crf,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', cfg.ab,
        '-ac', '2',
        '-movflags', '+faststart', // Instant seek/streaming start on mobile & web
        outPath
      ];

  const proc = spawn(FFMPEG_BIN, args, { windowsHide: true });
  let totalSec = 0;
  let errTail = '';

  proc.stderr.on('data', (chunk) => {
    const line = chunk.toString('utf8');
    errTail = (errTail + line).slice(-1200);
    if (!totalSec) {
      const dm = line.match(/Duration:\s*(\d+:\d+:\d+(?:\.\d+)?)/);
      if (dm) totalSec = parseFfmpegSeconds(dm[1]);
    }
    const tm = line.match(/time=(\d+:\d+:\d+(?:\.\d+)?)/);
    if (tm && totalSec > 0) {
      const cur = parseFfmpegSeconds(tm[1]);
      job.progress = Math.min(99, Math.max(5, Math.round((cur / totalSec) * 100)));
    }
  });

  proc.on('error', (err) => {
    job.status = 'error';
    job.error = `Falha ao iniciar conversor FFmpeg: ${err.message}`;
    try { fs.unlinkSync(tmpPath); } catch {}
    try { fs.unlinkSync(outPath); } catch {}
    scheduleCleanup();
  });

  proc.on('close', async (code) => {
    try { fs.unlinkSync(tmpPath); } catch {}
    if (code === 0 && fs.existsSync(outPath)) {
      const finalSize = fs.statSync(outPath).size;
      const savedPct = origSize > 0 ? Math.round((1 - finalSize / origSize) * 100) : 0;
      let finalMediaUrl = mediaUrl;

      // If Cloudflare R2 / Backblaze B2 permanent cloud storage is configured, upload MP4 straight to permanent CDN!
      if (isCloudS3Enabled()) {
        try {
          job.progress = 99;
          finalMediaUrl = await uploadFileToCloudS3(outPath, outName, 'video/mp4');
          try { fs.unlinkSync(outPath); } catch {}
        } catch (upErr) {
          console.error('[CINEFLUX S3/R2] Upload failed, keeping local /media:', upErr.message);
        }
      }

      job.status = 'done';
      job.progress = 100;
      job.finalSize = finalSize;
      job.savedPercent = savedPct;
      job.mediaUrl = finalMediaUrl;
      job.converted = true;
    } else {
      try { fs.unlinkSync(outPath); } catch {}
      job.status = 'error';
      job.error = 'Não foi possível converter esse arquivo de vídeo para MP4.';
    }
    scheduleCleanup();
  });

  return job;
}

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
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
  '.woff2': 'font/woff2'
};

// Shared Platform Database (persisted to disk + Backblaze B2; NEVER sync admin vault/audit or private keys publicly!)
const PRIVATE_NEVER_SYNC_KEYS = new Set([
  'cineflux_private_upload_keys_v1',
  'cineflux_admin_vault_v1',
  'cineflux_admin_audit_v1'
]);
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

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_PREPAID_PLANS = {
  '30d': { id: '30d', name: '1 Mês (30 Dias)', shortName: 'Mensal', days: 30, price: 11.90 },
  '90d': { id: '90d', name: 'Trimestral (90 Dias)', shortName: 'Trimestral', days: 90, price: 29.90 },
  '180d': { id: '180d', name: 'Semestral (6 Meses)', shortName: 'Semestral', days: 180, price: 54.90 },
  '365d': { id: '365d', name: 'Anual (12 Meses)', shortName: 'Anual', days: 365, price: 99.90 }
};

const CAKTO_OFFERS = {
  '30d': { offerId: 'stzish6', checkoutUrl: 'https://pay.cakto.com.br/stzish6_1594769' },
  '90d': { offerId: 'fpfzdg4', checkoutUrl: 'https://pay.cakto.com.br/fpfzdg4' },
  '180d': { offerId: '4dva2zn', checkoutUrl: 'https://pay.cakto.com.br/4dva2zn' },
  '365d': { offerId: 'vzr6sb9', checkoutUrl: 'https://pay.cakto.com.br/vzr6sb9' }
};

const CAKTO_OFFER_ID_TO_PLAN = {
  stzish6: '30d',
  fpfzdg4: '90d',
  '4dva2zn': '180d',
  vzr6sb9: '365d'
};

function getCaktoWebhookSecret() {
  return String(process.env.CAKTO_WEBHOOK_SECRET || '').trim();
}

function getMpAccessToken() {
  return String(process.env.MP_ACCESS_TOKEN || process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
}

function getAbacatePayKey() {
  const k = String(process.env.ABACATEPAY_API_KEY || '').trim();
  if (!k) return '';
  if (k.startsWith('abc_dev_') && process.env.ABACATEPAY_ALLOW_DEV !== 'true') return '';
  return k;
}

function getActivePixGateway() {
  if (getCaktoWebhookSecret()) return 'cakto';
  if (getAbacatePayKey()) return 'abacatepay';
  if (getMpAccessToken()) return 'mercadopago';
  return 'none';
}

function findCpfHashByCustomerContact(email, phone) {
  try {
    if (typeof db.data.cineflux_accounts_v1 !== 'string') return '';
    const accounts = JSON.parse(db.data.cineflux_accounts_v1);
    if (!Array.isArray(accounts)) return '';
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhoneDigits = String(phone || '').replace(/\D/g, '').slice(-10);
    for (const acc of accounts) {
      if (!acc || !acc.cpfHash) continue;
      if (cleanEmail && acc.email && String(acc.email).trim().toLowerCase() === cleanEmail) {
        return acc.cpfHash;
      }
      if (cleanPhoneDigits.length >= 10 && acc.phone) {
        const accDigits = String(acc.phone).replace(/\D/g, '').slice(-10);
        if (accDigits === cleanPhoneDigits) return acc.cpfHash;
      }
    }
  } catch {}
  return '';
}

function resolvePlanFromCaktoPayload(dataObj) {
  const plans = getEffectivePrepaidPlans();
  const offerId = String((dataObj && dataObj.offer && dataObj.offer.id) || '').trim().toLowerCase();
  if (offerId && CAKTO_OFFER_ID_TO_PLAN[offerId]) {
    return plans[CAKTO_OFFER_ID_TO_PLAN[offerId]];
  }
  const offerName = String((dataObj && dataObj.offer && dataObj.offer.name) || '').toLowerCase();
  if (/365|1\s*ano|anual|12\s*mes/i.test(offerName)) return plans['365d'];
  if (/180|6\s*mes|semestral/i.test(offerName)) return plans['180d'];
  if (/90|3\s*mes|trimestral/i.test(offerName)) return plans['90d'];
  const amt = Number((dataObj && (dataObj.baseAmount || dataObj.amount || (dataObj.offer && dataObj.offer.price))) || 0);
  if (amt >= 85) return plans['365d'];
  if (amt >= 45) return plans['180d'];
  if (amt >= 22) return plans['90d'];
  return plans['30d'];
}

async function fetchAbacatePixStatus(chargeId) {
  const apiKey = getAbacatePayKey();
  const id = String(chargeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!apiKey || !id) return null;
  const endpoints = [
    `https://api.abacatepay.com/v2/transparents/check?id=${encodeURIComponent(id)}`,
    `https://api.abacatepay.com/v1/pixQrCode/check?id=${encodeURIComponent(id)}`
  ];
  for (const url of endpoints) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch(url, {
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
      });
      if (!r.ok) continue;
      const json = await r.json().catch(() => null);
      const rawStatus = String((json && json.data && json.data.status) || '').toUpperCase();
      if (rawStatus) {
        return {
          rawStatus,
          status: (rawStatus === 'PAID' || rawStatus === 'APPROVED' || rawStatus === 'COMPLETED') ? 'approved' : rawStatus.toLowerCase(),
          data: json.data
        };
      }
    } catch {
      // try fallback endpoint
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function getEffectivePrepaidPlans() {
  const out = {};
  for (const [k, v] of Object.entries(DEFAULT_PREPAID_PLANS)) {
    out[k] = { ...v };
  }
  try {
    if (typeof db.data.cineflux_billing_v1 === 'string') {
      const parsed = JSON.parse(db.data.cineflux_billing_v1);
      if (parsed && Number(parsed.pricingSchemaVersion || 0) >= 3 && parsed.planPrices && typeof parsed.planPrices === 'object') {
        for (const id of Object.keys(out)) {
          const customPrice = Number(parsed.planPrices[id]);
          if (Number.isFinite(customPrice) && customPrice >= 1) {
            out[id].price = Number(customPrice.toFixed(2));
          }
        }
      }
    }
  } catch {}
  return out;
}

function formatBrlServer(val) {
  return `R$ ${Number(val || 0).toFixed(2).replace('.', ',')}`;
}

function generateRechargeCode(planId) {
  const tagMap = { '30d': '30D', '90d': '90D', '180d': '6M', '365d': '1A' };
  const tag = tagMap[planId] || 'VIP';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `CF-${tag}-${suffix}`;
}

function activateCpfSubscriptionOnServer({ cpfHash, cpfMasked, planId, planName, days, paidAmount, method, invoiceCode, mpPaymentId }) {
  if (!cpfHash) return null;
  if (!db.subscriptions || typeof db.subscriptions !== 'object') db.subscriptions = {};
  const now = Date.now();
  const prev = db.subscriptions[cpfHash];
  const baseTime = (prev && prev.expiresAt && prev.expiresAt > now) ? prev.expiresAt : now;
  const safeDays = Math.max(1, Number(days) || 30);
  const expiresAt = baseTime + safeDays * DAY_MS;
  const fmtDate = (ts) => new Date(ts).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const invCode = invoiceCode || `CF-${crypto.randomInt(100000, 999999)}`;

  const sub = {
    active: true,
    planId: planId || '30d',
    planName: planName || '1 Mês (30 Dias)',
    days: safeDays,
    cycle: 'prepaid',
    method: method || 'PIX Mercado Pago',
    paidAmount: Number(paidAmount || 0),
    cpfMasked: cpfMasked || (prev && prev.cpfMasked) || '***.***.***-**',
    activatedAt: fmtDate(now),
    expiresAt,
    renewsAt: fmtDate(expiresAt),
    invoiceCode: invCode,
    mpPaymentId: mpPaymentId || ''
  };
  db.subscriptions[cpfHash] = sub;

  // Mirror immediately into shared cineflux_billing_v1 so PC, Mobile & Smart TV unlock live via SSE!
  let billingObj = {};
  try {
    if (typeof db.data.cineflux_billing_v1 === 'string') {
      billingObj = JSON.parse(db.data.cineflux_billing_v1) || {};
    }
  } catch { billingObj = {}; }
  if (!billingObj.subscriptionsByCpf || typeof billingObj.subscriptionsByCpf !== 'object') {
    billingObj.subscriptionsByCpf = {};
  }
  if (!Array.isArray(billingObj.invoices)) billingObj.invoices = [];
  billingObj.subscriptionsByCpf[cpfHash] = sub;
  if (!billingObj.invoices.some((i) => i && i.code === invCode)) {
    billingObj.invoices.unshift({
      code: invCode,
      date: sub.activatedAt,
      planName: sub.planName,
      cpfMasked: sub.cpfMasked,
      method: sub.method,
      amount: formatBrlServer(sub.paidAmount)
    });
    billingObj.invoices = billingObj.invoices.slice(0, 200);
  }
  db.data.cineflux_billing_v1 = JSON.stringify(billingObj);
  db.version += 1;
  db.updatedAt = now;
  saveDb();

  broadcastSSE({
    type: 'sync',
    key: 'cineflux_billing_v1',
    value: db.data.cineflux_billing_v1,
    label: 'Assinatura VIP liberada',
    senderId: 'server-billing',
    version: db.version,
    connectedClients: sseClients.size
  });

  return sub;
}

async function fetchMpPaymentById(paymentId) {
  const token = getMpAccessToken();
  const id = String(paymentId || '').replace(/[^\d]/g, '');
  if (!token || !id) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, {
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      }
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCpfDigits(val) {
  return String(val || '').replace(/\D/g, '').slice(0, 11);
}

// Official Receita Federal Mod-11 Brazilian CPF Validator
function isValidBrazilianCpf(raw) {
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

function hashCpf(raw) {
  const digits = normalizeCpfDigits(raw);
  return crypto.createHash('sha256').update(`cineflux:cpf:v1:${digits}`).digest('hex');
}

function maskCpf(raw) {
  const d = normalizeCpfDigits(raw);
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

let db = {
  version: 1,
  updatedAt: Date.now(),
  data: {},
  cpfTrials: {},
  subscriptions: {},
  mpPayments: {},
  rechargeCodes: {}
};

function loadDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.data) {
        db = parsed;
        if (!db.cpfTrials || typeof db.cpfTrials !== 'object') db.cpfTrials = {};
        if (!db.subscriptions || typeof db.subscriptions !== 'object') db.subscriptions = {};
        if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
        if (!db.rechargeCodes || typeof db.rechargeCodes !== 'object') db.rechargeCodes = {};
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

const CLOUD_DB_KEY = '_system/cineflux-db.json';
let cloudDbSaveTimer = null;

function isNonEmptyJsonArray(val) {
  if (typeof val !== 'string') return false;
  try {
    const p = JSON.parse(val);
    return Array.isArray(p) && p.length > 0;
  } catch {
    return false;
  }
}

async function saveDbToCloudB2Now() {
  if (!isCloudS3Enabled()) return;
  try {
    const https = require('https');
    const payloadBuf = Buffer.from(JSON.stringify(db), 'utf8');
    const payloadHash = crypto.createHash('sha256').update(payloadBuf).digest('hex');
    const signed = buildS3SigV4Headers('PUT', CLOUD_DB_KEY, {
      'content-type': 'application/json; charset=utf-8'
    }, payloadHash);

    await new Promise((resolve) => {
      const req = https.request({
        hostname: signed.ep.hostname,
        port: signed.ep.port || 443,
        path: signed.canonicalUri,
        method: 'PUT',
        headers: {
          ...signed.headers,
          'Content-Length': payloadBuf.length
        }
      }, (res) => {
        res.resume();
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            console.log(`[CINEFLUX Cloud DB] Saved v${db.version} to Backblaze B2 (${payloadBuf.length} bytes)`);
          } else {
            console.error(`[CINEFLUX Cloud DB] Save failed HTTP ${res.statusCode}`);
          }
          resolve();
        });
      });
      req.on('error', (err) => {
        console.error('[CINEFLUX Cloud DB] Save error:', err.message);
        resolve();
      });
      req.end(payloadBuf);
    });
  } catch (err) {
    console.error('[CINEFLUX Cloud DB] Unexpected save error:', err.message);
  }
}

function scheduleCloudDbSave() {
  if (!isCloudS3Enabled()) return;
  clearTimeout(cloudDbSaveTimer);
  cloudDbSaveTimer = setTimeout(() => { saveDbToCloudB2Now(); }, 350);
}

async function loadDbFromCloudB2() {
  if (!isCloudS3Enabled()) return false;
  try {
    const https = require('https');
    const emptySha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const signed = buildS3SigV4Headers('GET', CLOUD_DB_KEY, {}, emptySha);
    const body = await new Promise((resolve) => {
      const req = https.request({
        hostname: signed.ep.hostname,
        port: signed.ep.port || 443,
        path: signed.canonicalUri,
        method: 'GET',
        headers: signed.headers
      }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          res.on('end', () => resolve(null));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      });
      req.on('error', () => resolve(null));
      req.end();
    });
    if (!body) return false;
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && parsed.data) {
      db = parsed;
      if (!db.cpfTrials || typeof db.cpfTrials !== 'object') db.cpfTrials = {};
      if (!db.subscriptions || typeof db.subscriptions !== 'object') db.subscriptions = {};
      if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
      if (!db.rechargeCodes || typeof db.rechargeCodes !== 'object') db.rechargeCodes = {};
      saveDbLocalOnly();
      console.log(`[CINEFLUX Cloud DB] Restored v${db.version} from Backblaze B2 (${Object.keys(db.data).length} keys, ${Object.keys(db.cpfTrials).length} CPFs)`);
      return true;
    }
  } catch (err) {
    console.error('[CINEFLUX Cloud DB] Load failed:', err.message);
  }
  return false;
}

function saveDbLocalOnly() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[CINEFLUX DB] Failed to save db:', err.message);
  }
}

function saveDb() {
  saveDbLocalOnly();
  scheduleCloudDbSave();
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

// ============================================================================
// IMDb LIVE METADATA & PT-BR SYNOPSIS ENGINE (Zero API Key, Zero CORS)
// ============================================================================
const imdbCache = new Map(); // cacheKey -> { expiresAt, value }
const IMDB_CACHE_TTL = 30 * 60 * 1000;

function cacheGet(key) {
  const hit = imdbCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    imdbCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (imdbCache.size > 250) {
    const firstKey = imdbCache.keys().next().value;
    if (firstKey) imdbCache.delete(firstKey);
  }
  imdbCache.set(key, { expiresAt: Date.now() + IMDB_CACHE_TTL, value });
}

async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/json'
      }
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function translateToPtBr(text) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt-BR&dt=t&q=${encodeURIComponent(clean)}`;
    const data = await fetchJsonWithTimeout(url, 4000);
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const joined = data[0].map((part) => (Array.isArray(part) ? part[0] : '')).join('').trim();
      if (joined) return joined;
    }
  } catch {}
  return clean;
}

const GENRE_MAP_PT = {
  action: 'Ação',
  'sci-fi': 'Ficção Científica',
  'science fiction': 'Ficção Científica',
  thriller: 'Suspense',
  horror: 'Terror',
  drama: 'Drama',
  comedy: 'Comédia',
  fantasy: 'Fantasia',
  adventure: 'Aventura',
  animation: 'Animação',
  anime: 'Anime',
  crime: 'Crime',
  mystery: 'Mistério',
  romance: 'Romance',
  family: 'Família',
  war: 'Ação',
  history: 'Drama',
  biography: 'Drama',
  documentary: 'Drama'
};

function mapGenresPt(rawGenres, isAnime) {
  const out = [];
  if (isAnime) out.push('Anime');
  (Array.isArray(rawGenres) ? rawGenres : []).forEach((g) => {
    const mapped = GENRE_MAP_PT[String(g || '').trim().toLowerCase()];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  });
  return out.length ? out.slice(0, 4) : ['Ação'];
}

function mapCountryPt(rawCountry) {
  const c = String(rawCountry || '').toLowerCase();
  if (!c) return 'Internacional';
  if (c.includes('brazil') || c.includes('brasil')) return 'Brasil';
  if (c.includes('japan') || c.includes('japão')) return 'Japão';
  if (c.includes('south korea') || c.includes('korea') || c.includes('coreia')) return 'Coreia do Sul';
  if (c.includes('united states') || c.includes('usa') || c.includes('eua')) return 'EUA';
  if (c.includes('united kingdom') || c.includes('uk') || c.includes('britain')) return 'Reino Unido';
  if (/france|germany|spain|italy|portugal|sweden|norway|denmark|poland|netherlands|belgium/.test(c)) return 'Europa';
  return 'Internacional';
}

function formatRuntimePt(runtimeStr, mediaType, videos) {
  if (mediaType === 'series' || mediaType === 'anime') {
    if (Array.isArray(videos) && videos.length) {
      const seasons = new Set(videos.map((v) => v.season).filter((s) => Number(s) > 0));
      const count = seasons.size || 1;
      return count === 1 ? '1 Temporada' : `${count} Temporadas`;
    }
    return '1 Temporada';
  }
  const mins = parseInt(String(runtimeStr || '').replace(/[^\d]/g, ''), 10);
  if (mins && mins > 0) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${String(m).padStart(2, '0')}min`;
    if (h > 0) return `${h}h`;
    return `${m} min`;
  }
  return '2h 00min';
}

async function fetchCinemeta(imdbId, preferredType = 'movie') {
  const firstType = preferredType === 'series' ? 'series' : 'movie';
  const altType = firstType === 'movie' ? 'series' : 'movie';
  let res = await fetchJsonWithTimeout(`https://v3-cinemeta.strem.io/meta/${firstType}/${encodeURIComponent(imdbId)}.json`, 4500);
  if (res && res.meta) return res.meta;
  res = await fetchJsonWithTimeout(`https://v3-cinemeta.strem.io/meta/${altType}/${encodeURIComponent(imdbId)}.json`, 4500);
  return (res && res.meta) || null;
}

async function searchImdbTitles(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // 1. Primary: Official IMDb Suggestion API (supports PT-BR & international titles!)
  const sugUrl = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`;
  const sug = await fetchJsonWithTimeout(sugUrl, 5000);
  const candidates = [];
  const seen = new Set();

  if (sug && Array.isArray(sug.d)) {
    for (const item of sug.d) {
      if (!item || !item.id || !String(item.id).startsWith('tt')) continue;
      if (seen.has(item.id)) continue;
      const qid = String(item.qid || item.q || '').toLowerCase();
      if (qid === 'videoGame' || qid === 'podcastseries') continue;
      seen.add(item.id);
      const isSeries = /tv|series|mini/i.test(qid);
      candidates.push({
        imdbId: item.id,
        title: item.l || '',
        year: Number(item.y) || null,
        rawType: isSeries ? 'series' : 'movie',
        poster: (item.i && item.i.imageUrl) || `https://images.metahub.space/poster/medium/${item.id}/img`,
        stars: item.s || ''
      });
      if (candidates.length >= 6) break;
    }
  }

  // 2. Fallback: Cinemeta Catalog Search if IMDb suggestion returned nothing
  if (!candidates.length) {
    const [cmMovies, cmSeries] = await Promise.all([
      fetchJsonWithTimeout(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`, 4500),
      fetchJsonWithTimeout(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`, 4500)
    ]);
    const combined = [
      ...((cmMovies && cmMovies.metas) || []),
      ...((cmSeries && cmSeries.metas) || [])
    ];
    for (const m of combined) {
      const id = m.imdb_id || m.id;
      if (!id || !String(id).startsWith('tt') || seen.has(id)) continue;
      seen.add(id);
      const yr = parseInt(String(m.releaseInfo || m.year || '').slice(0, 4), 10) || null;
      candidates.push({
        imdbId: id,
        title: m.name || '',
        year: yr,
        rawType: m.type === 'series' ? 'series' : 'movie',
        poster: m.poster || `https://images.metahub.space/poster/medium/${id}/img`,
        stars: ''
      });
      if (candidates.length >= 6) break;
    }
  }

  // 3. Enrich top matches in parallel with live IMDb rating from Cinemeta (~20ms CDN)
  const enriched = await Promise.all(
    candidates.map(async (c) => {
      const meta = await fetchCinemeta(c.imdbId, c.rawType);
      const ratingNum = meta && meta.imdbRating ? parseFloat(meta.imdbRating) : null;
      const genresRaw = (meta && (meta.genre || meta.genres)) || [];
      const countryRaw = (meta && meta.country) || '';
      const isAnime =
        genresRaw.some((g) => /animation|anime/i.test(g)) &&
        /japan|south korea|korea/i.test(countryRaw);
      const type = isAnime ? 'anime' : ((meta && meta.type === 'series') || c.rawType === 'series' ? 'series' : 'movie');
      const yearNum = c.year || parseInt(String((meta && (meta.year || meta.releaseInfo)) || '').slice(0, 4), 10) || 2026;
      return {
        imdbId: c.imdbId,
        title: (meta && meta.name) || c.title,
        year: yearNum,
        type,
        imdbRating: Number.isFinite(ratingNum) ? Number(ratingNum.toFixed(1)) : null,
        poster: (meta && meta.poster) || c.poster,
        backdrop: (meta && meta.background) || `https://images.metahub.space/background/medium/${c.imdbId}/img`,
        stars: c.stars || ((meta && Array.isArray(meta.cast)) ? meta.cast.slice(0, 3).join(', ') : '')
      };
    })
  );

  cacheSet(cacheKey, enriched);
  return enriched;
}

async function getImdbFullMeta(imdbId, preferredType = 'movie') {
  const id = String(imdbId || '').trim();
  if (!/^tt\d{5,10}$/.test(id)) return null;
  const cacheKey = `meta:${id}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const meta = await fetchCinemeta(id, preferredType);
  if (!meta) return null;

  const genresRaw = meta.genre || meta.genres || [];
  const countryRaw = meta.country || '';
  const isAnime =
    genresRaw.some((g) => /animation|anime/i.test(g)) &&
    /japan|south korea|korea/i.test(countryRaw);
  const mediaType = isAnime ? 'anime' : (meta.type === 'series' ? 'series' : 'movie');
  const ratingNum = parseFloat(meta.imdbRating);
  const yearNum = parseInt(String(meta.year || meta.releaseInfo || '').slice(0, 4), 10) || 2026;
  const rawDesc = String(meta.description || '').trim();
  const synopsisPt = rawDesc ? await translateToPtBr(rawDesc) : '';

  const result = {
    imdbId: id,
    imdbUrl: `https://www.imdb.com/title/${id}/`,
    imdbRating: Number.isFinite(ratingNum) ? Number(ratingNum.toFixed(1)) : null,
    title: meta.name || '',
    year: yearNum,
    type: mediaType,
    durationLabel: formatRuntimePt(meta.runtime, mediaType, meta.videos),
    genres: mapGenresPt(genresRaw, isAnime),
    country: mapCountryPt(countryRaw),
    director: Array.isArray(meta.director) ? meta.director.filter(Boolean).join(', ') : (meta.director || ''),
    cast: Array.isArray(meta.cast) ? meta.cast.filter(Boolean).slice(0, 6) : [],
    synopsis: synopsisPt || rawDesc,
    awards: meta.awards || '',
    poster: (meta.poster || `https://images.metahub.space/poster/medium/${id}/img`).replace('/poster/small/', '/poster/medium/'),
    backdrop: meta.background || `https://images.metahub.space/background/medium/${id}/img`
  };

  cacheSet(cacheKey, result);
  return result;
}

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
    const tvApkFile = path.join(ROOT, 'downloads', 'CINEFLUX-TV.apk');
    const hasTvApk = fs.existsSync(tvApkFile);
    const tvApkSizeMB = hasTvApk ? Number((fs.statSync(tvApkFile).size / (1024 * 1024)).toFixed(2)) : 0;
    return sendJson(res, 200, {
      port: PORT,
      origin,
      isOnlineHttps: origin.startsWith('https://'),
      desktopUrl: `${origin}/`,
      mobileUrl: `${origin}/app`,
      tvUrl: `${origin}/tv`,
      installUrl: `${origin}/instalar`,
      apkAvailable: hasApk,
      apkSizeMB,
      apkUrl: hasApk ? `${origin}/download/CINEFLUX.apk` : null,
      tvApkAvailable: hasTvApk,
      tvApkSizeMB,
      tvApkUrl: hasTvApk ? `${origin}/download/CINEFLUX-TV.apk` : null,
      tvBoxApkUrl: hasTvApk ? `${origin}/download/CINEFLUX-TVBOX.apk` : null,
      latestApkVersion: '2.2.0',
      latestTvApkVersion: '2.0.0',
      latestApkNotes: '🪪 Cadastro com CPF (7 dias grátis por CPF) · 📱 Layout 100% responsivo no celular · ☁️ Nuvem Privada Backblaze B2 · 📺 Tela horizontal automática',
      videoServer: getMediaStorageStats(),
      cloudDbPermanent: isCloudS3Enabled(),
      caktoConfigured: Boolean(getCaktoWebhookSecret()),
      mpConfigured: Boolean(getMpAccessToken()),
      abacateConfigured: Boolean(getAbacatePayKey()),
      activePixGateway: getActivePixGateway(),
      prepaidPlans: getEffectivePrepaidPlans(),
      connectedClients: sseClients.size,
      dbVersion: db.version
    });
  }

  // 1e. Automatic PIX Payment Creation + Polling + Webhooks (Cakto Pay / AbacatePay v2 / Mercado Pago!)
  if (pathname === '/api/pay/pix/create' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 32 * 1024);
      const plans = getEffectivePrepaidPlans();
      const planId = plans[body.planId] ? body.planId : '30d';
      const plan = plans[planId];
      const cpfHash = String(body.cpfHash || '').trim();
      const cpfMasked = String(body.cpfMasked || '***.***.***-**').slice(0, 20);

      if (!cpfHash || !/^[a-f0-9]{64}$/.test(cpfHash)) {
        return sendJson(res, 400, { ok: false, error: 'Entre com sua conta e CPF antes de gerar o PIX.' });
      }

      // PRIORITY 1: Cakto Pay (Shows Cakto Pay on buyer's bank — NEVER exposes owner's personal name!)
      if (getCaktoWebhookSecret() && CAKTO_OFFERS[plan.id]) {
        const offer = CAKTO_OFFERS[plan.id];
        const params = new URLSearchParams();
        params.set('sck', cpfHash);
        const cleanName = String(body.name || '').trim().slice(0, 80);
        if (cleanName) params.set('name', cleanName);
        const rawEmail = String(body.email || '').trim();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
          params.set('email', rawEmail);
          params.set('confirmEmail', rawEmail);
        }
        const cleanPhone = String(body.phone || '').replace(/\D/g, '');
        if (cleanPhone.length >= 10) params.set('phone', cleanPhone);
        const checkoutUrl = `${offer.checkoutUrl}?${params.toString()}`;
        return sendJson(res, 200, {
          ok: true,
          mode: 'cakto',
          provider: 'cakto',
          providerLabel: 'Cakto Pay',
          mpConfigured: true,
          paymentId: `cakto_pending_${cpfHash.slice(0, 12)}`,
          status: 'pending',
          plan,
          amount: plan.price,
          checkoutUrl,
          offerId: offer.offerId
        });
      }

      // PRIORITY 2: AbacatePay v2 Transparent PIX (shows AbacatePay on bank screen, never personal name!)
      const abacateKey = getAbacatePayKey();
      if (abacateKey) {
        const amountCents = Math.round(Number(plan.price) * 100);
        const extRef = `${cpfHash}:${plan.id}:${Date.now()}`;
        const tryCreateAbacate = async (url, payloadObj) => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 12000);
          try {
            const r = await fetch(url, {
              method: 'POST',
              signal: ctrl.signal,
              headers: {
                Authorization: `Bearer ${abacateKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json'
              },
              body: JSON.stringify(payloadObj)
            });
            const j = await r.json().catch(() => ({}));
            return { ok: r.ok, status: r.status, json: j };
          } finally {
            clearTimeout(timer);
          }
        };

        let abRes = await tryCreateAbacate('https://api.abacatepay.com/v2/transparents/create', {
          method: 'PIX',
          data: {
            amount: amountCents,
            expiresIn: 1800,
            description: `CINEFLUX - ${plan.name}`,
            externalId: extRef,
            metadata: { cpfHash, planId: plan.id }
          }
        });
        if (!abRes.ok || !abRes.json || !abRes.json.data || !abRes.json.data.id) {
          abRes = await tryCreateAbacate('https://api.abacatepay.com/v1/pixQrCode/create', {
            amount: amountCents,
            expiresIn: 1800,
            description: `CINEFLUX - ${plan.name}`,
            metadata: { cpfHash, planId: plan.id, externalId: extRef }
          });
        }
        const abData = abRes && abRes.json && abRes.json.data;
        if (abRes.ok && abData && abData.id && abData.brCode) {
          const paymentId = String(abData.id);
          const qrCodeBase64 = String(abData.brCodeBase64 || '').replace(/^data:image\/\w+;base64,/, '');
          if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
          db.mpPayments[paymentId] = {
            paymentId,
            provider: 'abacatepay',
            cpfHash,
            cpfMasked,
            planId: plan.id,
            planName: plan.name,
            days: plan.days,
            amount: plan.price,
            status: 'pending',
            activated: false,
            createdAt: Date.now()
          };
          saveDb();
          return sendJson(res, 200, {
            ok: true,
            mode: 'abacatepay',
            provider: 'abacatepay',
            providerLabel: 'AbacatePay',
            mpConfigured: true,
            paymentId,
            status: 'pending',
            plan,
            amount: plan.price,
            qrCode: abData.brCode,
            qrCodeBase64
          });
        }
        // If AbacatePay fails and Mercado Pago is NOT configured, return clear error; else fall back cleanly to Mercado Pago!
        if (!getMpAccessToken()) {
          const errMsg = (abRes.json && (abRes.json.error || abRes.json.message)) || 'Erro ao gerar PIX na AbacatePay.';
          return sendJson(res, 502, { ok: false, error: String(errMsg) });
        }
      }

      // PRIORITY 2: Official Mercado Pago PIX API
      const token = getMpAccessToken();
      if (!token) {
        return sendJson(res, 200, {
          ok: true,
          mode: 'direct-pix',
          mpConfigured: false,
          plan,
          amount: plan.price
        });
      }

      const origin = getPublicOrigin(req);
      const rawEmail = String(body.email || '').trim();
      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : `assinante_${cpfHash.slice(0, 10)}@cineflux.app`;
      const firstName = String(body.name || 'Assinante').trim().split(/\s+/)[0].slice(0, 40) || 'Assinante';
      const extRef = `${cpfHash}:${plan.id}:${Date.now()}`;
      const mpPayload = {
        transaction_amount: Number(plan.price.toFixed(2)),
        description: `CINEFLUX - ${plan.name}`,
        payment_method_id: 'pix',
        external_reference: extRef,
        date_of_expiration: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        payer: {
          email: validEmail,
          first_name: firstName
        }
      };
      if (origin.startsWith('https://')) {
        mpPayload.notification_url = `${origin}/api/pay/mp-webhook`;
      }

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      let mpRes;
      try {
        mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': crypto.randomUUID()
          },
          body: JSON.stringify(mpPayload)
        });
      } finally {
        clearTimeout(timer);
      }

      const mpData = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok || !mpData || !mpData.id) {
        const mpMsg = (mpData && (mpData.message || (Array.isArray(mpData.cause) && mpData.cause[0] && mpData.cause[0].description))) || 'Erro ao gerar PIX no Mercado Pago.';
        return sendJson(res, 502, { ok: false, mpConfigured: true, error: mpMsg });
      }

      const txData = (mpData.point_of_interaction && mpData.point_of_interaction.transaction_data) || {};
      const paymentId = String(mpData.id);
      if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
      db.mpPayments[paymentId] = {
        paymentId,
        cpfHash,
        cpfMasked,
        planId: plan.id,
        planName: plan.name,
        days: plan.days,
        amount: plan.price,
        status: mpData.status || 'pending',
        activated: false,
        createdAt: Date.now()
      };
      saveDb();

      return sendJson(res, 200, {
        ok: true,
        mode: 'mercadopago',
        provider: 'mercadopago',
        providerLabel: 'Mercado Pago',
        mpConfigured: true,
        paymentId,
        status: mpData.status || 'pending',
        plan,
        amount: plan.price,
        qrCode: txData.qr_code || '',
        qrCodeBase64: txData.qr_code_base64 || '',
        ticketUrl: txData.ticket_url || ''
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/pay/pix/status' && req.method === 'GET') {
    const paymentId = String(parsedUrl.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!paymentId) return sendJson(res, 400, { ok: false, error: 'ID de pagamento inválido.' });
    const rec = db.mpPayments && db.mpPayments[paymentId];
    if (rec && rec.activated) {
      return sendJson(res, 200, {
        ok: true,
        paymentId,
        status: 'approved',
        activated: true,
        subscription: (db.subscriptions && db.subscriptions[rec.cpfHash]) || null
      });
    }
    const isAbacate = (rec && rec.provider === 'abacatepay') || paymentId.startsWith('pix_');
    const live = isAbacate ? await fetchAbacatePixStatus(paymentId) : await fetchMpPaymentById(paymentId);
    const liveStatus = (live && live.status) || (rec && rec.status) || 'pending';
    if (liveStatus === 'approved' && rec && !rec.activated) {
      rec.status = 'approved';
      rec.activated = true;
      rec.approvedAt = Date.now();
      const sub = activateCpfSubscriptionOnServer({
        cpfHash: rec.cpfHash,
        cpfMasked: rec.cpfMasked,
        planId: rec.planId,
        planName: rec.planName,
        days: rec.days,
        paidAmount: rec.amount,
        method: isAbacate ? 'PIX AbacatePay' : 'PIX Mercado Pago',
        invoiceCode: `${isAbacate ? 'AB' : 'MP'}-${paymentId.slice(-6).toUpperCase()}`,
        mpPaymentId: paymentId
      });
      return sendJson(res, 200, { ok: true, paymentId, status: 'approved', activated: true, subscription: sub });
    }
    if (rec && live && live.status) {
      rec.status = live.status;
    }
    return sendJson(res, 200, { ok: true, paymentId, status: liveStatus, activated: false });
  }

  if (pathname === '/api/pay/cakto-webhook' && (req.method === 'POST' || req.method === 'GET')) {
    try {
      if (req.method === 'GET') return sendJson(res, 200, { ok: true, service: 'cakto-webhook' });
      const body = await readJsonBody(req, 128 * 1024).catch(() => ({}));
      const expectedSecret = getCaktoWebhookSecret();
      const incomingSecret = String(body.secret || req.headers['x-cakto-secret'] || '').trim();
      if (expectedSecret && incomingSecret !== expectedSecret) {
        return sendJson(res, 401, { ok: false, error: 'Invalid Cakto webhook secret' });
      }
      const ev = String(body.event || '').toLowerCase();
      const dataObj = body.data || {};
      const status = String(dataObj.status || '').toLowerCase();
      const isApproved = ev === 'purchase_approved' || status === 'paid' || status === 'approved';
      if (!isApproved) {
        return sendJson(res, 200, { ok: true, ignored: true, event: ev });
      }

      const orderId = String(dataObj.id || dataObj.refId || crypto.randomBytes(6).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');
      const dedupeKey = `cakto_${orderId}`;
      if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
      if (db.mpPayments[dedupeKey] && db.mpPayments[dedupeKey].activated) {
        return sendJson(res, 200, { ok: true, duplicate: true });
      }

      // Triple-redundant user matching: 1) sck (exact cpfHash passed from checkout), 2) customer CPF docNumber, 3) email/phone lookup!
      let targetCpfHash = '';
      let targetCpfMasked = '***.***.***-**';
      const sckVal = String(dataObj.sck || '').trim().toLowerCase();
      if (/^[a-f0-9]{64}$/.test(sckVal)) {
        targetCpfHash = sckVal;
        if (db.cpfTrials && db.cpfTrials[targetCpfHash] && db.cpfTrials[targetCpfHash].cpfMasked) {
          targetCpfMasked = db.cpfTrials[targetCpfHash].cpfMasked;
        }
      }
      const cust = dataObj.customer || {};
      const rawDoc = normalizeCpfDigits(cust.docNumber || cust.document || '');
      if (isValidBrazilianCpf(rawDoc)) {
        targetCpfMasked = maskCpf(rawDoc);
        if (!targetCpfHash) targetCpfHash = hashCpf(rawDoc);
      }
      if (!targetCpfHash) {
        targetCpfHash = findCpfHashByCustomerContact(cust.email, cust.phone);
        if (targetCpfHash && db.cpfTrials && db.cpfTrials[targetCpfHash] && db.cpfTrials[targetCpfHash].cpfMasked) {
          targetCpfMasked = db.cpfTrials[targetCpfHash].cpfMasked;
        }
      }

      if (!targetCpfHash) {
        console.warn('[CINEFLUX Cakto] Approved order without matching CINEFLUX CPF:', orderId);
        return sendJson(res, 200, { ok: true, matched: false });
      }

      const plan = resolvePlanFromCaktoPayload(dataObj);
      const paidVal = Number(dataObj.baseAmount || (dataObj.offer && dataObj.offer.price) || dataObj.amount || plan.price);
      const payMethod = String(dataObj.paymentMethod || 'pix').toLowerCase() === 'pix' ? 'PIX Cakto Pay' : `Cakto (${dataObj.paymentMethod || 'Online'})`;

      db.mpPayments[dedupeKey] = {
        paymentId: orderId,
        provider: 'cakto',
        cpfHash: targetCpfHash,
        cpfMasked: targetCpfMasked,
        planId: plan.id,
        planName: plan.name,
        days: plan.days,
        amount: paidVal,
        status: 'approved',
        activated: true,
        approvedAt: Date.now(),
        createdAt: Date.now()
      };

      const sub = activateCpfSubscriptionOnServer({
        cpfHash: targetCpfHash,
        cpfMasked: targetCpfMasked,
        planId: plan.id,
        planName: plan.name,
        days: plan.days,
        paidAmount: paidVal,
        method: payMethod,
        invoiceCode: `CK-${orderId.slice(-6).toUpperCase()}`,
        mpPaymentId: orderId
      });

      console.log(`[CINEFLUX Cakto] Unlocked ${plan.name} for CPF ${targetCpfMasked} (order ${orderId})`);
      return sendJson(res, 200, { ok: true, matched: true, planId: plan.id, renewsAt: sub && sub.renewsAt });
    } catch (err) {
      console.error('[CINEFLUX Cakto] Webhook error:', err.message);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/pay/abacate-webhook' && (req.method === 'POST' || req.method === 'GET')) {
    try {
      const body = req.method === 'POST' ? await readJsonBody(req, 64 * 1024).catch(() => ({})) : {};
      const expectedSecret = String(process.env.ABACATEPAY_WEBHOOK_SECRET || '').trim();
      if (expectedSecret) {
        const qSec = String(parsedUrl.searchParams.get('webhookSecret') || req.headers['x-webhook-secret'] || '').trim();
        if (qSec && qSec !== expectedSecret) {
          return sendJson(res, 401, { ok: false, error: 'Invalid webhook secret' });
        }
      }
      const ev = String(body.event || '').toLowerCase();
      const dataObj = body.data || {};
      const txObj = dataObj.transparent || dataObj.pixQrCode || dataObj.billing || dataObj;
      const chargeId = String((txObj && txObj.id) || dataObj.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const isPaidEvent = ev === 'transparent.completed' || ev === 'billing.paid' || ev === 'checkout.completed' || String((txObj && txObj.status) || '').toUpperCase() === 'PAID';
      if (chargeId && getAbacatePayKey() && isPaidEvent) {
        const live = await fetchAbacatePixStatus(chargeId);
        if (live && live.status === 'approved') {
          if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
          let rec = db.mpPayments[chargeId];
          const meta = (txObj && txObj.metadata) || {};
          if (!rec && meta.cpfHash && /^[a-f0-9]{64}$/.test(meta.cpfHash)) {
            const plans = getEffectivePrepaidPlans();
            const p = plans[meta.planId] || plans['30d'];
            rec = {
              paymentId: chargeId,
              provider: 'abacatepay',
              cpfHash: meta.cpfHash,
              cpfMasked: (db.cpfTrials && db.cpfTrials[meta.cpfHash] && db.cpfTrials[meta.cpfHash].cpfMasked) || '***.***.***-**',
              planId: p.id,
              planName: p.name,
              days: p.days,
              amount: p.price,
              status: 'pending',
              activated: false,
              createdAt: Date.now()
            };
            db.mpPayments[chargeId] = rec;
          }
          if (rec && !rec.activated) {
            rec.status = 'approved';
            rec.activated = true;
            rec.approvedAt = Date.now();
            activateCpfSubscriptionOnServer({
              cpfHash: rec.cpfHash,
              cpfMasked: rec.cpfMasked,
              planId: rec.planId,
              planName: rec.planName,
              days: rec.days,
              paidAmount: rec.amount,
              method: 'PIX AbacatePay',
              invoiceCode: `AB-${chargeId.slice(-6).toUpperCase()}`,
              mpPaymentId: chargeId
            });
          }
        }
      }
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/pay/mp-webhook' && (req.method === 'POST' || req.method === 'GET')) {
    try {
      let body = {};
      if (req.method === 'POST') {
        body = await readJsonBody(req, 64 * 1024).catch(() => ({}));
      }
      const rawId =
        (body && body.data && body.data.id) ||
        parsedUrl.searchParams.get('data.id') ||
        parsedUrl.searchParams.get('id') ||
        (body && body.resource && String(body.resource).split('/').pop()) ||
        '';
      const paymentId = String(rawId || '').replace(/[^\d]/g, '');
      if (paymentId && getMpAccessToken()) {
        const mp = await fetchMpPaymentById(paymentId);
        if (mp && mp.status === 'approved') {
          if (!db.mpPayments || typeof db.mpPayments !== 'object') db.mpPayments = {};
          let rec = db.mpPayments[paymentId];
          if (!rec && mp.external_reference) {
            const parts = String(mp.external_reference).split(':');
            const extCpfHash = parts[0] || '';
            const extPlanId = parts[1] || '30d';
            const plans = getEffectivePrepaidPlans();
            const p = plans[extPlanId] || plans['30d'];
            if (/^[a-f0-9]{64}$/.test(extCpfHash)) {
              rec = {
                paymentId,
                cpfHash: extCpfHash,
                cpfMasked: (db.cpfTrials && db.cpfTrials[extCpfHash] && db.cpfTrials[extCpfHash].cpfMasked) || '***.***.***-**',
                planId: p.id,
                planName: p.name,
                days: p.days,
                amount: Number(mp.transaction_amount || p.price),
                status: 'pending',
                activated: false,
                createdAt: Date.now()
              };
              db.mpPayments[paymentId] = rec;
            }
          }
          if (rec && !rec.activated) {
            rec.status = 'approved';
            rec.activated = true;
            rec.approvedAt = Date.now();
            activateCpfSubscriptionOnServer({
              cpfHash: rec.cpfHash,
              cpfMasked: rec.cpfMasked,
              planId: rec.planId,
              planName: rec.planName,
              days: rec.days,
              paidAmount: Number(mp.transaction_amount || rec.amount),
              method: 'PIX Mercado Pago',
              invoiceCode: `MP-${paymentId.slice(-6)}`,
              mpPaymentId: paymentId
            });
          }
        }
      }
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 200, { ok: true });
    }
  }

  // 1f. YouCine-Style Prepaid Recharge Codes (Create in CINEADMIN -> Redeem on PC, Mobile & Smart TV!)
  if (pathname === '/api/recharge/create' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const plans = getEffectivePrepaidPlans();
      const planId = plans[body.planId] ? body.planId : '30d';
      const plan = plans[planId];
      const count = Math.min(10, Math.max(1, parseInt(body.count, 10) || 1));
      const note = String(body.note || '').trim().slice(0, 60);
      if (!db.rechargeCodes || typeof db.rechargeCodes !== 'object') db.rechargeCodes = {};

      const created = [];
      for (let i = 0; i < count; i++) {
        let code = generateRechargeCode(plan.id);
        while (db.rechargeCodes[code]) code = generateRechargeCode(plan.id);
        const rec = {
          code,
          planId: plan.id,
          planName: plan.name,
          days: plan.days,
          price: plan.price,
          note,
          status: 'active',
          createdAt: Date.now(),
          redeemedAt: 0,
          redeemedByCpfMasked: ''
        };
        db.rechargeCodes[code] = rec;
        created.push(rec);
      }
      saveDb();
      return sendJson(res, 200, { ok: true, codes: created });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/recharge/list' && req.method === 'GET') {
    const all = Object.values(db.rechargeCodes || {});
    all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return sendJson(res, 200, { ok: true, codes: all.slice(0, 120) });
  }

  if (pathname === '/api/recharge/delete' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 8 * 1024);
      const code = String(body.code || '').trim().toUpperCase();
      if (db.rechargeCodes && db.rechargeCodes[code]) {
        delete db.rechargeCodes[code];
        saveDb();
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/recharge/redeem' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const code = String(body.code || '').trim().toUpperCase();
      const cpfHash = String(body.cpfHash || '').trim();
      const cpfMasked = String(body.cpfMasked || '***.***.***-**').slice(0, 20);
      if (!code || code.length < 6) {
        return sendJson(res, 400, { ok: false, error: 'Digite um código de recarga válido (ex: CF-30D-XXXXXX).' });
      }
      if (!cpfHash || !/^[a-f0-9]{64}$/.test(cpfHash)) {
        return sendJson(res, 400, { ok: false, error: 'Entre com sua conta e CPF para resgatar o código.' });
      }
      const rec = db.rechargeCodes && db.rechargeCodes[code];
      if (!rec) {
        return sendJson(res, 404, { ok: false, error: 'Código de recarga não encontrado. Confira as letras e números.' });
      }
      if (rec.status !== 'active') {
        return sendJson(res, 409, { ok: false, error: 'Este código de recarga já foi utilizado anteriormente.' });
      }

      rec.status = 'used';
      rec.redeemedAt = Date.now();
      rec.redeemedByCpfHash = cpfHash;
      rec.redeemedByCpfMasked = cpfMasked;

      const sub = activateCpfSubscriptionOnServer({
        cpfHash,
        cpfMasked,
        planId: rec.planId,
        planName: rec.planName,
        days: rec.days,
        paidAmount: rec.price,
        method: 'Código de Recarga',
        invoiceCode: rec.code
      });

      return sendJson(res, 200, {
        ok: true,
        code: rec.code,
        planName: rec.planName,
        days: rec.days,
        subscription: sub
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 1d. Smart TV QR Code Login API (Scan on Phone -> Instant Login on TV!)
  if (pathname === '/api/tv-login/create' && req.method === 'POST') {
    pruneTvLoginSessions();
    const token = crypto.randomBytes(16).toString('hex');
    const shortCode = generateTvShortCode();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes
    const origin = getPublicOrigin(req);
    const approveUrl = `${origin}/app?tvlogin=${token}`;
    const sess = { token, shortCode, status: 'pending', payload: null, expiresAt };
    tvLoginSessions.set(token, sess);
    tvLoginByCode.set(shortCode.replace('-', ''), token);
    return sendJson(res, 200, {
      ok: true,
      token,
      shortCode,
      approveUrl,
      expiresInSec: 300
    });
  }

  if (pathname === '/api/tv-login/poll' && req.method === 'GET') {
    pruneTvLoginSessions();
    const token = String(parsedUrl.searchParams.get('token') || '').trim();
    const sess = tvLoginSessions.get(token);
    if (!sess) {
      return sendJson(res, 200, { ok: true, status: 'expired' });
    }
    if (sess.status === 'approved' && sess.payload) {
      const payload = sess.payload;
      // Single-use token: delete immediately once delivered to the TV!
      tvLoginSessions.delete(token);
      tvLoginByCode.delete(sess.shortCode.replace('-', ''));
      return sendJson(res, 200, { ok: true, status: 'approved', payload });
    }
    return sendJson(res, 200, { ok: true, status: 'pending' });
  }

  if (pathname === '/api/tv-login/approve' && req.method === 'POST') {
    try {
      pruneTvLoginSessions();
      const body = await readJsonBody(req, 64 * 1024);
      let token = String(body.token || '').trim();
      if (!token && body.shortCode) {
        const cleanCode = String(body.shortCode).toUpperCase().replace(/[^A-Z0-9]/g, '');
        token = tvLoginByCode.get(cleanCode) || '';
      }
      const sess = tvLoginSessions.get(token);
      if (!sess || sess.expiresAt <= Date.now()) {
        return sendJson(res, 404, { ok: false, error: 'QR Code ou código expirado. Gere um novo na TV.' });
      }
      if (!body.account || !body.account.id) {
        return sendJson(res, 400, { ok: false, error: 'Conta inválida para pareamento.' });
      }
      sess.status = 'approved';
      sess.payload = {
        account: body.account,
        cpfTrial: body.cpfTrial || null,
        subscription: body.subscription || null
      };
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 1c. Per-CPF 7-Day Free Trial Anti-Abuse API (1 free 7-day trial per valid Brazilian CPF!)
  if (pathname === '/api/cpf-trial/check' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const digits = normalizeCpfDigits(body.cpf);
      if (!isValidBrazilianCpf(digits)) {
        return sendJson(res, 400, { ok: false, valid: false, error: 'CPF inválido. Confira os 11 dígitos.' });
      }
      const cpfHash = hashCpf(digits);
      const cpfMasked = maskCpf(digits);
      const existing = db.cpfTrials && db.cpfTrials[cpfHash];
      const now = Date.now();
      if (existing) {
        const msLeft = (existing.trialExpiresAt || 0) - now;
        return sendJson(res, 200, {
          ok: true,
          valid: true,
          alreadyUsed: true,
          cpfHash,
          cpfMasked: existing.cpfMasked || cpfMasked,
          accountId: existing.accountId || '',
          trialStartedAt: existing.trialStartedAt,
          trialExpiresAt: existing.trialExpiresAt,
          expired: msLeft <= 0,
          daysLeft: msLeft > 0 ? Math.ceil(msLeft / (24 * 60 * 60 * 1000)) : 0,
          serverNow: now
        });
      }
      return sendJson(res, 200, {
        ok: true,
        valid: true,
        alreadyUsed: false,
        cpfHash,
        cpfMasked,
        serverNow: now
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cpf-trial/claim' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const digits = normalizeCpfDigits(body.cpf);
      if (!isValidBrazilianCpf(digits)) {
        return sendJson(res, 400, { ok: false, error: 'CPF inválido. Confira os 11 dígitos.' });
      }
      const cpfHash = hashCpf(digits);
      const cpfMasked = maskCpf(digits);
      if (!db.cpfTrials) db.cpfTrials = {};
      const now = Date.now();
      const existing = db.cpfTrials[cpfHash];
      if (existing) {
        // NEVER reset or grant a second 7-day trial for the same CPF!
        const msLeft = (existing.trialExpiresAt || 0) - now;
        return sendJson(res, 200, {
          ok: true,
          alreadyClaimed: true,
          cpfHash,
          cpfMasked: existing.cpfMasked || cpfMasked,
          trialStartedAt: existing.trialStartedAt,
          trialExpiresAt: existing.trialExpiresAt,
          expired: msLeft <= 0,
          daysLeft: msLeft > 0 ? Math.ceil(msLeft / (24 * 60 * 60 * 1000)) : 0,
          serverNow: now
        });
      }
      const record = {
        cpfHash,
        cpfMasked,
        accountId: String(body.accountId || '').slice(0, 64),
        trialStartedAt: now,
        trialExpiresAt: now + SEVEN_DAYS_MS,
        createdAt: now
      };
      db.cpfTrials[cpfHash] = record;
      saveDb();
      return sendJson(res, 200, {
        ok: true,
        alreadyClaimed: false,
        cpfHash,
        cpfMasked,
        trialStartedAt: record.trialStartedAt,
        trialExpiresAt: record.trialExpiresAt,
        expired: false,
        daysLeft: 7,
        serverNow: now
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cpf-trial/status' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      let cpfHash = String(body.cpfHash || '').trim();
      if (!cpfHash && body.cpf) {
        const digits = normalizeCpfDigits(body.cpf);
        if (isValidBrazilianCpf(digits)) cpfHash = hashCpf(digits);
      }
      if (!cpfHash || !/^[a-f0-9]{64}$/.test(cpfHash)) {
        return sendJson(res, 400, { ok: false, error: 'CPF hash inválido.' });
      }
      const now = Date.now();
      const rec = db.cpfTrials && db.cpfTrials[cpfHash];
      const sub = db.subscriptions && db.subscriptions[cpfHash];
      const activeSub = (sub && sub.active && (!sub.expiresAt || sub.expiresAt > now)) ? sub : null;
      if (!rec) {
        return sendJson(res, 200, { ok: true, found: false, cpfHash, subscription: activeSub, serverNow: now });
      }
      const msLeft = (rec.trialExpiresAt || 0) - now;
      return sendJson(res, 200, {
        ok: true,
        found: true,
        cpfHash,
        cpfMasked: rec.cpfMasked || '***.***.***-**',
        trialStartedAt: rec.trialStartedAt,
        trialExpiresAt: rec.trialExpiresAt,
        expired: msLeft <= 0,
        daysLeft: msLeft > 0 ? Math.ceil(msLeft / (24 * 60 * 60 * 1000)) : 0,
        subscription: activeSub,
        serverNow: now
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cpf-trial/admin-action' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const cpfHash = String(body.cpfHash || '').trim();
      const action = String(body.action || '').trim();
      if (!cpfHash || !/^[a-f0-9]{64}$/.test(cpfHash)) {
        return sendJson(res, 400, { ok: false, error: 'CPF hash inválido.' });
      }
      if (!db.cpfTrials) db.cpfTrials = {};
      const now = Date.now();
      const rec = db.cpfTrials[cpfHash] || {
        cpfHash,
        cpfMasked: String(body.cpfMasked || '***.***.***-**'),
        accountId: '',
        trialStartedAt: now,
        trialExpiresAt: now + SEVEN_DAYS_MS,
        createdAt: now
      };
      if (action === 'expire') {
        rec.trialStartedAt = now - SEVEN_DAYS_MS - 60000;
        rec.trialExpiresAt = now - 60000;
      } else if (action === 'reset') {
        rec.trialStartedAt = now;
        rec.trialExpiresAt = now + SEVEN_DAYS_MS;
      } else if (action === 'bonus7') {
        const base = Math.max(now, rec.trialExpiresAt || now);
        rec.trialExpiresAt = base + SEVEN_DAYS_MS;
      }
      db.cpfTrials[cpfHash] = rec;
      saveDb();
      const msLeft = rec.trialExpiresAt - now;
      return sendJson(res, 200, {
        ok: true,
        cpfHash,
        trialStartedAt: rec.trialStartedAt,
        trialExpiresAt: rec.trialExpiresAt,
        expired: msLeft <= 0,
        daysLeft: msLeft > 0 ? Math.ceil(msLeft / (24 * 60 * 60 * 1000)) : 0,
        serverNow: now
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 1b2. Direct Smart TV & TV Box APK Download Routes (Pendrive USB / MXQ / TX3 / X96 / Mi Box / TCL / Fire TV!)
  if ((pathname === '/download/CINEFLUX-TV.apk' || pathname === '/download/CINEFLUX-TVBOX.apk') && (req.method === 'GET' || req.method === 'HEAD')) {
    const isTvBox = pathname === '/download/CINEFLUX-TVBOX.apk';
    const preferredFile = path.join(ROOT, 'downloads', isTvBox ? 'CINEFLUX-TVBOX.apk' : 'CINEFLUX-TV.apk');
    const fallbackFile = path.join(ROOT, 'downloads', 'CINEFLUX-TV.apk');
    const tvApkFile = fs.existsSync(preferredFile) ? preferredFile : fallbackFile;
    if (!fs.existsSync(tvApkFile)) {
      return sendJson(res, 404, { error: 'Arquivo CINEFLUX-TVBOX.apk ainda não compilado na pasta downloads/.' });
    }
    const stat = fs.statSync(tvApkFile);
    const outName = isTvBox ? 'CINEFLUX-TVBOX.apk' : 'CINEFLUX-TV.apk';
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${outName}"`,
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(tvApkFile).pipe(res);
    return;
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
      const clientId = body.clientId || 'seed';
      let changed = false;
      const seededKeys = [];
      for (const [k, v] of Object.entries(incoming)) {
        if (!k.startsWith('cineflux_') || PRIVATE_NEVER_SYNC_KEYS.has(k) || v === null || v === undefined) continue;
        const isProtectedArray = k === 'cineflux_custom_titles_v1' || k === 'cineflux_accounts_v1';
        const serverEmptyArr = isProtectedArray && !isNonEmptyJsonArray(db.data[k]);
        const incomingHasItems = isProtectedArray && isNonEmptyJsonArray(v);
        // Never seed empty [] over empty; DO accept real movies/accounts if server started fresh!
        if (isProtectedArray && !incomingHasItems) continue;
        if (db.data[k] === undefined || (serverEmptyArr && incomingHasItems)) {
          db.data[k] = sanitizeSyncValue(k, v);
          seededKeys.push(k);
          changed = true;
        }
      }
      if (changed) {
        db.version += 1;
        db.updatedAt = Date.now();
        saveDb();
        // Broadcast restored keys live to every connected TV, Phone & PC immediately!
        for (const sk of seededKeys) {
          broadcastSSE({
            type: 'sync',
            key: sk,
            value: db.data[sk],
            label: sk === 'cineflux_custom_titles_v1' ? 'Catálogo sincronizado' : 'Dados sincronizados',
            senderId: sk === 'cineflux_custom_titles_v1' ? 'anonymous' : clientId,
            version: db.version,
            connectedClients: sseClients.size
          }, clientId);
        }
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

  // 5b. IMDb Auto-Complete Search API (real IMDb ratings, zero API key!)
  if (pathname === '/api/imdb/search' && req.method === 'GET') {
    const q = parsedUrl.searchParams.get('q') || '';
    try {
      const results = await searchImdbTitles(q);
      return sendJson(res, 200, { ok: true, query: q, results });
    } catch (err) {
      return sendJson(res, 200, { ok: false, query: q, results: [], error: err.message });
    }
  }

  // 5c. IMDb Full Metadata + PT-BR Synopsis API
  if (pathname === '/api/imdb/meta' && req.method === 'GET') {
    const id = parsedUrl.searchParams.get('id') || '';
    const type = parsedUrl.searchParams.get('type') || 'movie';
    try {
      const meta = await getImdbFullMeta(id, type);
      if (!meta) return sendJson(res, 404, { ok: false, error: 'Título não encontrado no IMDb' });
      return sendJson(res, 200, { ok: true, meta });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // 5d0-mp. Reliable S3/Backblaze B2 Chunked Multipart Upload (10 MB chunks — zero timeout, auto-retry, up to 10 GB!)
  if (pathname === '/api/cloud-multipart/init' && req.method === 'POST') {
    if (!isCloudS3Enabled()) {
      return sendJson(res, 503, { ok: false, error: 'Nuvem Backblaze B2 não configurada.' });
    }
    try {
      const body = await readJsonBody(req, 32 * 1024);
      const rawExt = String(body.ext || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'mp4';
      const allowedExt = ['mp4', 'm4v', 'webm', 'mov'].includes(rawExt) ? rawExt : 'mp4';
      const contentType = allowedExt === 'webm' ? 'video/webm' : 'video/mp4';
      const key = `vid-${crypto.randomBytes(8).toString('hex')}.${allowedExt}`;
      const uploadId = await initCloudMultipartUpload(key, contentType);
      return sendJson(res, 200, { ok: true, key, uploadId, chunkSize: 10 * 1024 * 1024 });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cloud-multipart/part' && req.method === 'POST') {
    if (!isCloudS3Enabled()) {
      return sendJson(res, 503, { ok: false, error: 'Nuvem Backblaze B2 não configurada.' });
    }
    try {
      const key = String(parsedUrl.searchParams.get('key') || '').trim();
      const uploadId = String(parsedUrl.searchParams.get('uploadId') || '').trim();
      const partNumber = parseInt(parsedUrl.searchParams.get('partNumber') || '0', 10);
      if (!/^vid-[a-f0-9]+\.(mp4|m4v|webm|mov)$/.test(key) || !uploadId || partNumber < 1 || partNumber > 10000) {
        return sendJson(res, 400, { ok: false, error: 'Parâmetros de parte inválidos.' });
      }
      const chunkBuf = await readRawBufferBody(req, 25 * 1024 * 1024);
      if (!chunkBuf.length) {
        return sendJson(res, 400, { ok: false, error: 'Parte de vídeo vazia.' });
      }
      const etag = await uploadCloudMultipartChunk(key, uploadId, partNumber, chunkBuf);
      return sendJson(res, 200, { ok: true, partNumber, etag, bytes: chunkBuf.length });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cloud-multipart/complete' && req.method === 'POST') {
    if (!isCloudS3Enabled()) {
      return sendJson(res, 503, { ok: false, error: 'Nuvem Backblaze B2 não configurada.' });
    }
    try {
      const body = await readJsonBody(req, 256 * 1024);
      const key = String(body.key || '').trim();
      const uploadId = String(body.uploadId || '').trim();
      const parts = Array.isArray(body.parts) ? body.parts : [];
      if (!/^vid-[a-f0-9]+\.(mp4|m4v|webm|mov)$/.test(key) || !uploadId || !parts.length) {
        return sendJson(res, 400, { ok: false, error: 'Dados incompletos para finalizar upload.' });
      }
      const mediaUrl = await completeCloudMultipartUpload(key, uploadId, parts);
      return sendJson(res, 200, { ok: true, key, mediaUrl });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/cloud-multipart/abort' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16 * 1024);
      const key = String(body.key || '').trim();
      const uploadId = String(body.uploadId || '').trim();
      if (/^vid-[a-f0-9]+\.(mp4|m4v|webm|mov)$/.test(key) && uploadId) {
        await abortCloudMultipartUpload(key, uploadId);
      }
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 200, { ok: false });
    }
  }

  // 5d0. Direct Browser -> Backblaze B2 / S3 Presigned PUT Upload URL (up to 5 GB, zero Render disk/timeout!)
  if (pathname === '/api/cloud-presign' && req.method === 'POST') {
    if (!isCloudS3Enabled()) {
      return sendJson(res, 503, { ok: false, error: 'Nuvem S3/Backblaze B2 não configurada.' });
    }
    try {
      const body = await readJsonBody(req, 32 * 1024);
      const rawExt = String(body.ext || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'mp4';
      const allowedExt = ['mp4', 'm4v', 'webm', 'mov'].includes(rawExt) ? rawExt : 'mp4';
      const size = Number(body.size || 0);
      const maxDirectBytes = 5000 * 1024 * 1024; // Backblaze B2 / S3 single PUT limit: 5 GB
      if (size > maxDirectBytes) {
        return sendJson(res, 413, { ok: false, error: 'Arquivo maior que 5 GB. Converta em MP4 Full HD 1080p com CONVERTER-PARA-MP4-LEVE.bat (~1 a 2 GB).' });
      }
      const key = `vid-${crypto.randomBytes(8).toString('hex')}.${allowedExt}`;
      const uploadUrl = createPresignedS3PutUrl(key, 3600);
      const playUrl = S3_CONFIG.publicUrl
        ? `${S3_CONFIG.publicUrl}/${key}`
        : `/api/cloud-video?key=${encodeURIComponent(key)}`;
      return sendJson(res, 200, {
        ok: true,
        key,
        uploadUrl,
        playUrl,
        bucket: 'Nuvem Privada',
        maxBytes: maxDirectBytes
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // 5d. Video Upload + Automatic Lightweight MP4 Conversion (H.264 + AAC + faststart + Zero Metadata)
  if (pathname === '/api/upload-video' && req.method === 'POST') {
    const preset = parsedUrl.searchParams.get('preset') || '720p';
    const rawExt = String(parsedUrl.searchParams.get('ext') || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'mp4';
    const maxVideoBytes = 5000 * 1024 * 1024; // up to 5 GB!
    const contentLength = Number(req.headers['content-length'] || 0);

    // Zero-Disk Streaming Pass-Through directly into Backblaze B2 when preset === 'direct' & Content-Length is known!
    if (preset === 'direct' && isCloudS3Enabled() && contentLength > 1024 && contentLength <= maxVideoBytes) {
      const https = require('https');
      const allowedExt = ['mp4', 'm4v', 'webm', 'mov'].includes(rawExt) ? rawExt : 'mp4';
      const outName = `vid-${crypto.randomBytes(8).toString('hex')}.${allowedExt}`;
      const contentType = allowedExt === 'webm' ? 'video/webm' : 'video/mp4';
      const signed = buildS3SigV4Headers('PUT', outName, {
        'content-disposition': 'inline',
        'content-type': contentType
      }, 'UNSIGNED-PAYLOAD');

      const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
      const upReq = https.request({
        hostname: signed.ep.hostname,
        port: signed.ep.port || 443,
        path: signed.canonicalUri,
        method: 'PUT',
        headers: {
          ...signed.headers,
          'Content-Length': contentLength
        }
      }, (upRes) => {
        let upBody = '';
        upRes.on('data', (c) => { upBody += c.toString('utf8'); });
        upRes.on('end', () => {
          if (upRes.statusCode >= 200 && upRes.statusCode < 300) {
            const mediaUrl = S3_CONFIG.publicUrl
              ? `${S3_CONFIG.publicUrl}/${outName}`
              : `/api/cloud-video?key=${encodeURIComponent(outName)}`;
            transcodeJobs.set(jobId, {
              jobId,
              status: 'done',
              progress: 100,
              preset: 'direct',
              originalSize: contentLength,
              finalSize: contentLength,
              savedPercent: 0,
              mediaUrl,
              converted: false,
              error: ''
            });
            setTimeout(() => transcodeJobs.delete(jobId), 30 * 60 * 1000);
            sendJson(res, 200, { ok: true, jobId, originalSize: contentLength, ffmpegAvailable: Boolean(FFMPEG_BIN), directMediaUrl: mediaUrl });
          } else {
            sendJson(res, 502, { ok: false, error: `Falha ao salvar na nuvem Backblaze B2 (${upRes.statusCode}): ${upBody.slice(0, 160)}` });
          }
        });
      });
      upReq.on('error', (err) => {
        if (!res.headersSent) sendJson(res, 502, { ok: false, error: `Erro de conexão com a nuvem: ${err.message}` });
      });
      req.on('aborted', () => { try { upReq.destroy(); } catch {} });
      req.pipe(upReq);
      return;
    }

    const tmpPath = path.join(MEDIA_DIR, `tmp_${crypto.randomBytes(8).toString('hex')}.${rawExt}`);

    try {
      if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
      const ws = fs.createWriteStream(tmpPath);
      let received = 0;
      let aborted = false;

      req.on('data', (chunk) => {
        if (aborted) return;
        received += chunk.length;
        if (received > maxVideoBytes) {
          aborted = true;
          ws.destroy();
          try { fs.unlinkSync(tmpPath); } catch {}
          sendJson(res, 413, { ok: false, error: 'Arquivo excede o limite de 5 GB por vídeo.' });
          req.destroy();
          return;
        }
        if (!ws.write(chunk)) {
          req.pause();
          ws.once('drain', () => req.resume());
        }
      });

      req.on('end', () => {
        if (aborted) return;
        ws.end(() => {
          if (received < 1024) {
            try { fs.unlinkSync(tmpPath); } catch {}
            return sendJson(res, 400, { ok: false, error: 'Arquivo de vídeo vazio ou inválido.' });
          }
          const job = startMp4TranscodeJob(tmpPath, received, preset);
          return sendJson(res, 200, {
            ok: true,
            jobId: job.jobId,
            originalSize: received,
            ffmpegAvailable: Boolean(FFMPEG_BIN)
          });
        });
      });

      req.on('error', () => {
        aborted = true;
        ws.destroy();
        try { fs.unlinkSync(tmpPath); } catch {}
      });
    } catch (err) {
      try { fs.unlinkSync(tmpPath); } catch {}
      return sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // 5e. Poll MP4 Conversion Job Status
  if (pathname === '/api/upload-status' && req.method === 'GET') {
    const id = parsedUrl.searchParams.get('id') || '';
    const job = transcodeJobs.get(id);
    if (!job) return sendJson(res, 404, { ok: false, error: 'Conversão não encontrada ou expirada.' });
    return sendJson(res, 200, { ok: true, job });
  }

  // 5d-sub. Upload Subtitle (.SRT or .VTT) -> Auto-converts PT-BR encoding & SRT to WebVTT -> Saves permanently in Backblaze B2!
  if (pathname === '/api/upload-subtitle' && req.method === 'POST') {
    try {
      const buf = await readRawBufferBody(req, 4 * 1024 * 1024);
      const rawText = decodeSubtitleBuffer(buf);
      const { vtt, cueCount } = convertSrtToVtt(rawText);
      if (cueCount === 0) {
        return sendJson(res, 400, { ok: false, error: 'Nenhuma fala com tempo válida encontrada. Envie um arquivo .SRT ou .VTT válido.' });
      }
      const key = `sub-${crypto.randomBytes(8).toString('hex')}.vtt`;
      if (isCloudS3Enabled()) {
        await uploadTextToCloudS3(vtt, key, 'text/vtt; charset=utf-8');
      } else {
        if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
        fs.writeFileSync(path.join(MEDIA_DIR, key), vtt, 'utf8');
      }
      return sendJson(res, 200, {
        ok: true,
        key,
        cueCount,
        subtitleUrl: `/api/cloud-subtitle?key=${encodeURIComponent(key)}`
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // 5d-sub3. Automatic Subtitle Discovery by IMDb ID or Movie/Series Title (zero API key, PT-BR prioritized!)
  if (pathname === '/api/auto-subtitles' && req.method === 'GET') {
    const imdbId = parsedUrl.searchParams.get('imdbId') || '';
    const title = parsedUrl.searchParams.get('title') || '';
    const type = parsedUrl.searchParams.get('type') || 'movie';
    const season = Number(parsedUrl.searchParams.get('season') || 1);
    const episode = Number(parsedUrl.searchParams.get('episode') || 1);
    try {
      const found = await lookupAutoSubtitles({ imdbId, title, type, season, episode });
      return sendJson(res, 200, found);
    } catch (err) {
      return sendJson(res, 200, { ok: false, ptTracks: [], enTracks: [], error: err.message });
    }
  }

  // 5d-sub4. Clean CORS-free SRT->WebVTT Proxy for Stremio OpenSubtitles CDN (strictly scoped to *.strem.io!)
  if (pathname === '/api/proxy-subtitle' && req.method === 'GET') {
    const targetUrl = String(parsedUrl.searchParams.get('url') || '').trim();
    if (!/^https:\/\/[a-z0-9.-]*strem\.io\//i.test(targetUrl)) {
      res.writeHead(400);
      res.end('Invalid subtitle source');
      return;
    }
    const cacheKey = `subvtt:${targetUrl}`;
    const cachedVtt = cacheGet(cacheKey);
    if (cachedVtt) {
      res.writeHead(200, {
        'Content-Type': 'text/vtt; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(cachedVtt);
      return;
    }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 9000);
      const up = await fetch(targetUrl, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CineFlux/2.0)' }
      });
      clearTimeout(t);
      if (!up.ok) {
        res.writeHead(404);
        res.end('Subtitle unavailable');
        return;
      }
      const arrBuf = await up.arrayBuffer();
      const rawText = decodeSubtitleBuffer(Buffer.from(arrBuf));
      const { vtt } = convertSrtToVtt(rawText);
      cacheSet(cacheKey, vtt);
      res.writeHead(200, {
        'Content-Type': 'text/vtt; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(vtt);
    } catch {
      res.writeHead(502);
      res.end('Subtitle fetch error');
    }
    return;
  }

  // 5d-sub2. Serve Permanent Cloud Subtitle (.vtt)
  if (pathname === '/api/cloud-subtitle' && (req.method === 'GET' || req.method === 'HEAD')) {
    const key = String(parsedUrl.searchParams.get('key') || '').trim();
    streamCloudSubtitle(req, res, key);
    return;
  }

  // 5f. Delete Uploaded MP4 Media File when Movie is Deleted (frees local disk AND Backblaze B2 space!)
  if (pathname === '/api/delete-media' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 32 * 1024);
      const mUrl = String(body.mediaUrl || '').trim();
      const localMatch = mUrl.match(/^\/media\/(vid-[a-f0-9]+\.mp4)$/);
      if (localMatch) {
        const target = path.join(MEDIA_DIR, localMatch[1]);
        if (fs.existsSync(target)) fs.unlinkSync(target);
      }
      const cloudMatch = mUrl.match(/^\/api\/cloud-(?:video|subtitle)\?key=(.+)$/);
      if (cloudMatch) {
        const key = decodeURIComponent(cloudMatch[1]);
        if (key && !key.includes('..')) {
          const localSub = path.join(MEDIA_DIR, path.basename(key));
          if (key.startsWith('sub-') && fs.existsSync(localSub)) {
            try { fs.unlinkSync(localSub); } catch {}
          }
          if (isCloudS3Enabled()) {
            await deleteCloudS3Video(key);
          }
        }
      }
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 200, { ok: false });
    }
  }

  // 5f2. List Videos in Private Backblaze B2 / S3 Cloud Bucket (for 1-click picker in Studio)
  if (pathname === '/api/cloud-files' && req.method === 'GET') {
    try {
      const listing = await listCloudS3Videos();
      return sendJson(res, 200, listing);
    } catch (err) {
      return sendJson(res, 500, { ok: false, files: [], error: err.message });
    }
  }

  // 5g. HTTP 206 Byte-Range Video Streaming Server (/media/vid-xxxx.mp4)
  if (pathname.startsWith('/media/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const fname = path.basename(pathname);
    if (!/^vid-[a-f0-9]+\.mp4$/.test(fname)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const videoPath = path.join(MEDIA_DIR, fname);
    if (!fs.existsSync(videoPath)) {
      res.writeHead(404);
      res.end('Video not found');
      return;
    }
    const stat = fs.statSync(videoPath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? Math.min(parseInt(parts[1], 10), total - 1) : total - 1;
      if (Number.isNaN(start) || start >= total || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'video/mp4',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(videoPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Content-Length': total,
        'Content-Type': 'video/mp4',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(videoPath).pipe(res);
    }
    return;
  }

  // 5h. Google Drive Video Probe (detects MP4 direct vs MKV/Dual-Audio live-remux, duration & tracks)
  if (pathname === '/api/gdrive-info' && req.method === 'GET') {
    const id = parsedUrl.searchParams.get('id') || '';
    try {
      const info = await probeGdriveFile(id);
      return sendJson(res, info.ok ? 200 : 400, info);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // 5i. Google Drive Direct Play Proxy (HTTP 206 for MP4 + Zero-Wait Live-Remux for MKV/EAC3 — ZERO Download Prompt!)
  if (pathname === '/api/gdrive-stream' && (req.method === 'GET' || req.method === 'HEAD')) {
    const id = String(parsedUrl.searchParams.get('id') || '').trim();
    if (!/^[A-Za-z0-9_-]{15,80}$/.test(id)) {
      res.writeHead(400);
      res.end('Invalid Google Drive file id');
      return;
    }

    const reqMode = parsedUrl.searchParams.get('mode') || '';
    const seekSec = Math.max(0, Math.floor(Number(parsedUrl.searchParams.get('t') || 0)));
    const langPref = String(parsedUrl.searchParams.get('lang') || 'pt-BR').toLowerCase();
    const compat = String(parsedUrl.searchParams.get('compat') || '').toLowerCase();
    const sid = String(parsedUrl.searchParams.get('sid') || '').slice(0, 40);

    const info = await probeGdriveFile(id);
    if (!info.ok) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(info.error || 'Google Drive access denied');
      return;
    }

    const effectiveMode = (reqMode === 'remux' || compat === 'h264' || info.mode === 'remux') && FFMPEG_BIN ? 'remux' : 'direct';

    // MODE A: Direct HTTP 206 Byte-Range Pass-Through (0% CPU for .MP4 / .WEBM!)
    if (effectiveMode === 'direct') {
      await proxyGdriveRawHttp(req, res, id, info.container === 'webm' ? 'video/webm' : 'video/mp4');
      return;
    }

    // MODE B: Instant Zero-Wait FFmpeg Live-Remux via Loopback HTTP (MKV / HEVC / EAC3 5.1 -> Fragmented MP4 AAC Stereo!)
    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Disposition': 'inline',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      });
      res.end();
      return;
    }

    // Kill any previous remux for this same playback session (instant seek/audio switch without leaks)
    if (sid && activeRemuxProcs.has(sid)) {
      try { activeRemuxProcs.get(sid).kill('SIGKILL'); } catch {}
      activeRemuxProcs.delete(sid);
    }

    // Pick single exact audio track index matching user preference (Português vs Inglês vs Espanhol)
    let audioIdx = 0;
    if (Array.isArray(info.audioTracks) && info.audioTracks.length) {
      const wantLangs = langPref.startsWith('en') ? ['eng', 'en'] : langPref.startsWith('es') ? ['spa', 'es'] : ['por', 'pt', 'pob'];
      const match = info.audioTracks.find((t) => wantLangs.includes(t.lang));
      audioIdx = match ? match.audioIdx : 0;
    }

    const driveUrl = gdriveDirectUrl(id);
    const ffArgs = ['-hide_banner', '-loglevel', 'error'];
    if (seekSec > 0) ffArgs.push('-ss', String(seekSec));
    ffArgs.push(
      '-i', driveUrl,
      '-map', '0:v:0',
      '-map', `0:a:${audioIdx}?`
    );

    if (compat === 'h264') {
      // Universal compatibility mode for older browsers without hardware HEVC decoding
      ffArgs.push(
        '-vf', "scale='min(1280,iw)':-2",
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '27',
        '-pix_fmt', 'yuv420p'
      );
    } else {
      // Zero-CPU copy of original video stream!
      ffArgs.push('-c:v', 'copy');
      if (info.videoCodec === 'hevc') {
        ffArgs.push('-tag:v', 'hvc1');
      }
    }

    ffArgs.push(
      '-c:a', 'aac',
      '-b:a', '160k',
      '-ac', '2',
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    );

    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'inline',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    });

    const proc = spawn(FFMPEG_BIN, ffArgs, { windowsHide: true });
    if (sid) activeRemuxProcs.set(sid, proc);

    const cleanup = () => {
      if (sid && activeRemuxProcs.get(sid) === proc) activeRemuxProcs.delete(sid);
      try { proc.kill('SIGKILL'); } catch {}
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
    proc.on('error', () => { cleanup(); try { res.end(); } catch {} });
    proc.stdout.pipe(res);
    proc.on('close', () => {
      if (sid && activeRemuxProcs.get(sid) === proc) activeRemuxProcs.delete(sid);
      try { res.end(); } catch {}
    });
    return;
  }

  // 5j. Private Cloud S3 / Backblaze B2 / R2 Signed HTTP 206 Video Streaming (100% Free Private Bucket, Play-Only!)
  if (pathname === '/api/cloud-video' && (req.method === 'GET' || req.method === 'HEAD')) {
    const key = String(parsedUrl.searchParams.get('key') || '').trim();
    if (!key || key.includes('..') || key.length > 300) {
      res.writeHead(400);
      res.end('Invalid key');
      return;
    }
    streamPrivateCloudVideo(req, res, key);
    return;
  }

  // 6. Static Files + Clean Routes (/app -> mobile.html, /tv -> tv.html, /instalar -> instalar.html)
  let relPath = pathname;
  if (relPath === '/' || relPath === '') relPath = '/index.html';
  else if (relPath === '/app' || relPath === '/app/' || relPath === '/mobile') relPath = '/mobile.html';
  else if (relPath === '/tv' || relPath === '/tv/' || relPath === '/smarttv') relPath = '/tv.html';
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
    const isDynamicAsset = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': isDynamicAsset ? 'no-store, no-cache, must-revalidate, max-age=0' : 'public, max-age=86400',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Permissions-Policy': 'geolocation=(), camera=(), microphone=()'
    };
    if (isDynamicAsset) {
      headers.Pragma = 'no-cache';
      headers.Expires = '0';
    }
    if (relPath === '/sw.js') headers['Service-Worker-Allowed'] = '/';
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
});

// Disable Node 18/20/22 default 5-minute requestTimeout so large video uploads NEVER snap mid-transfer!
server.requestTimeout = 0;
server.timeout = 0;
server.keepAliveTimeout = 65000;

(async function startCineFluxServer() {
  await loadDbFromCloudB2();
  server.listen(PORT, '0.0.0.0', () => {
    const ip = getLocalIPv4();
    console.log('\n  =====================================================');
    console.log('   CINEFLUX — Servidor Coligado PC <-> Celular <-> TV!');
    console.log('  =====================================================');
    console.log(`   Site PC:      http://localhost:${PORT}`);
    console.log(`   App Celular:  http://${ip}:${PORT}/app`);
    console.log(`   App Smart TV: http://${ip}:${PORT}/tv`);
    console.log(`   Link Whats:   http://${ip}:${PORT}/instalar`);
    console.log(`   Banco Shared: ${isCloudS3Enabled() ? `Backblaze B2 Permanente (${S3_CONFIG.bucket})` : DB_FILE}`);
    console.log(`   Vídeos MP4:   ${MEDIA_DIR} (FFmpeg: ${FFMPEG_BIN ? 'ATIVO' : 'OFFLINE'})`);
    console.log('  =====================================================\n');
  });
})();
