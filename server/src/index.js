import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { scanLibrary, AUDIO_MIME, buildCollections, hashId, fold, AUDIO_EXT } from './scan.js';
import { Auth, AuthError, accountState, verifyPassword } from './auth.js';
import { Enrichment } from './enrich.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 6767 = cible configurée dans le tunnel Cloudflare ; 3300 = secours réseau local.
const PORTS = (process.env.PORTS || process.env.PORT || '6767,3300')
  .split(',')
  .map((value) => Number.parseInt(value.trim(), 10))
  .filter((value) => Number.isFinite(value) && value > 0);
// Vide = toutes les interfaces, IPv4 et IPv6 (cloudflared résout localhost en ::1).
const HOST = process.env.HOST || '';
const WEB_DIR = path.resolve(process.env.WEB_DIR || path.join(ROOT, '..', 'web'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const MUSIC_DIRS = (process.env.MUSIC_DIRS || '/DATA/Media/Music')
  .split(':')
  .map((dir) => path.resolve(dir.trim()))
  .filter(Boolean);
const SCAN_INTERVAL_MS = Number(process.env.SCAN_INTERVAL_MS || 5 * 60 * 1000);
const COVERS_DIR = path.join(DATA_DIR, 'covers');
const AVATARS_DIR = path.join(DATA_DIR, 'avatars');
const COOKIE_NAME = 'oh_session';

// Photos de profil : PNG, JPEG ou WebP, 3 Mo maximum.
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const AVATAR_TYPES = [
  { type: 'image/png', ext: '.png', test: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { type: 'image/jpeg', ext: '.jpg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: 'image/webp',
    ext: '.webp',
    test: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
];

/** Lit un corps binaire avec plafond de taille. */
async function readBinary(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AuthError('Image trop volumineuse (3 Mo maximum).', 413, 'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Fichier de photo existant pour un compte, quelle que soit son extension. */
async function avatarFile(id) {
  for (const kind of AVATAR_TYPES) {
    const file = path.join(AVATARS_DIR, `${id}${kind.ext}`);
    const info = await fsp.stat(file).catch(() => null);
    if (info && info.isFile() && info.size > 0) return { file, type: kind.type, size: info.size };
  }
  return null;
}

// Version des ressources front, dérivée de la date de modification la plus récente.
// Injectée dans les pages HTML pour que chaque déploiement contourne les caches
// (navigateur et Cloudflare) au lieu de servir d'anciens fichiers pendant des heures.
let ASSET_VERSION = 'dev';
let assetVersionAt = 0;

/** Recalcule la version au plus toutes les 3 s : un déploiement de fichiers web est
 *  pris en compte sans redémarrer le service. */
async function computeAssetVersion(force = false) {
  if (!force && Date.now() - assetVersionAt < 3000) return;
  assetVersionAt = Date.now();
  let newest = 0;
  async function walk(dir) {
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(js|css|html|svg|webmanifest)$/i.test(entry.name)) {
        const info = await fsp.stat(full).catch(() => null);
        if (info) newest = Math.max(newest, info.mtimeMs);
      }
    }
  }
  await walk(WEB_DIR);
  ASSET_VERSION = newest ? Math.round(newest).toString(36) : 'dev';
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const TEXT_TYPES = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.webmanifest', '.txt']);

const auth = new Auth({ dataDir: DATA_DIR });
// Pochettes manquantes et paroles (API publiques, cache sur disque).
const enrichment = new Enrichment({ dataDir: DATA_DIR, coversDir: COVERS_DIR });
let library = { tracks: [], albums: [], artists: [], genres: [], stats: {}, generatedAt: null };
let trackIndex = new Map();
let scanning = false;
let lastScanAt = 0;
const gzipCache = new Map();
// Pochettes en cours de récupération, pour éviter les requêtes en double.
const coverLookups = new Set();

// Corrections manuelles (titre, album, année…) appliquées après chaque scan :
// les tags du fichier ne sont jamais réécrits, mais le serveur s'en souvient.
const OVERRIDES_FILE = path.join(DATA_DIR, 'overrides.json');
let overrides = {};

async function loadOverrides() {
  try {
    const parsed = JSON.parse(await fsp.readFile(OVERRIDES_FILE, 'utf8'));
    overrides = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    overrides = {};
  }
}

async function persistOverrides() {
  const tmp = `${OVERRIDES_FILE}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(overrides), 'utf8');
  await fsp.rename(tmp, OVERRIDES_FILE);
}

function rememberOverride(track) {
  overrides[track.id] = {
    title: track.title,
    artist: track.artist,
    album: track.album,
    albumArtist: track.albumArtist,
    year: track.year,
    genre: track.genre,
    trackNo: track.trackNo,
    disc: track.disc,
  };
}

function applyOverrides(tracks) {
  for (const track of tracks) {
    const patch = overrides[track.id];
    if (!patch) continue;
    Object.assign(track, patch);
    track.albumArtist = track.albumArtist || track.artist;
    track.artistId = hashId(`artist:${fold(track.artist)}`);
    track.albumId = hashId(`album:${fold(track.albumArtist)}|${fold(track.album)}`);
  }
  return tracks;
}

/* ------------------------------------------------------------- bibliothèque -- */

function publicTrack({ file, ...rest }) {
  return rest;
}

function rebuildIndex() {
  trackIndex = new Map(library.tracks.map((track) => [track.id, track]));
}

async function loadLibrary() {
  try {
    const raw = await fsp.readFile(path.join(DATA_DIR, 'library.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.tracks)) {
      library = parsed;
      rebuildIndex();
      return true;
    }
  } catch {
    /* pas encore de bibliothèque */
  }
  return false;
}

async function persistLibrary() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const tmp = path.join(DATA_DIR, 'library.json.tmp');
  await fsp.writeFile(tmp, JSON.stringify(library), 'utf8');
  await fsp.rename(tmp, path.join(DATA_DIR, 'library.json'));
}

async function runScan(reason) {
  if (scanning) return;
  scanning = true;
  const started = Date.now();
  try {
    const next = await scanLibrary({
      musicDirs: MUSIC_DIRS,
      coversDir: COVERS_DIR,
      cacheFile: path.join(DATA_DIR, 'probe-cache.json'),
    });
    applyOverrides(next.tracks);
    library = buildCollections(next.tracks, {
      musicDirs: MUSIC_DIRS,
      extracted: next.stats ? next.stats.extractedCovers || 0 : 0,
    });
    rebuildIndex();
    enrichment.attachLibrary(library);
    enrichment.applyCovers();
    gzipCache.clear();
    await persistLibrary();
    lastScanAt = Date.now();
    // Complète les pochettes manquantes en arrière-plan, sans bloquer le scan.
    setTimeout(() => {
      enrichment.enrichMissing(8).catch((error) => console.warn('[enrich]', error.message));
    }, 5000);
    console.log(
      `[scan] ${reason}: ${next.stats.tracks} titres · ${next.stats.albums} albums · ` +
      `${next.stats.artists} artistes (${((Date.now() - started) / 1000).toFixed(1)}s)`,
    );
  } catch (error) {
    console.error('[scan] échec:', error.message);
  } finally {
    scanning = false;
  }
}

function libraryPayload(session) {
  const user = session && session.user;
  return JSON.stringify({
    generatedAt: library.generatedAt,
    lastScanAt,
    scanning,
    musicDirs: MUSIC_DIRS,
    stats: library.stats,
    genres: library.genres,
    // Le catalogue complet reste envoyé (recherche, suggestions) ; la
    // bibliothèque d'un compte n'est que la liste des titres qu'il a ajoutés.
    libraryIds: user && Array.isArray(user.library) ? user.library : [],
    tracks: library.tracks.map(publicTrack),
    albums: library.albums,
    artists: library.artists,
  });
}

/* ------------------------------------------------------------------ HTTP ---- */

function sendJson(res, status, payload, headers = {}) {
  const buffer = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(buffer);
}

function sendError(res, error) {
  if (error instanceof AuthError) {
    sendJson(res, error.status, { error: error.message, code: error.code });
    return;
  }
  console.error('[http]', error);
  sendJson(res, 500, { error: 'Erreur serveur' });
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    cookies[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

function sessionCookie(token, expiresAt, secure) {
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function clearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function isSecure(req) {
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

/** Refuse les mutations venues d'une autre origine (CSRF). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readJson(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AuthError('Requête trop volumineuse.', 413, 'too_large');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AuthError('Corps de requête invalide.', 400, 'bad_json');
  }
}

async function toQr(text) {
  try {
    const module = await import('qrcode');
    const lib = module.default || module;
    return await lib.toDataURL(text, {
      margin: 1,
      width: 220,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch (error) {
    console.warn('[2fa] génération du QR impossible :', error.message);
    return null;
  }
}

/* --------------------------------------------------------------- fichiers --- */

function serveRange(req, res, file, type) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Introuvable');
    return;
  }

  const total = stat.size;
  const range = req.headers.range;
  const baseHeaders = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
  };

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    let start = match[1] === '' ? null : Number.parseInt(match[1], 10);
    let end = match[2] === '' ? null : Number.parseInt(match[2], 10);
    if (start === null && end === null) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    if (start === null) {
      start = Math.max(0, total - end);
      end = total - 1;
    } else if (end === null || end >= total) {
      end = total - 1;
    }
    if (start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': total });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

async function serveStatic(req, res, urlPath, fallback = '/index.html') {
  await computeAssetVersion();
  let decoded = decodeURIComponent(urlPath.split('?')[0]);
  const versioned = /^\/a\/([A-Za-z0-9]+)(\/.*)$/.exec(decoded);
  const immutable = Boolean(versioned) && versioned[1] === ASSET_VERSION;
  if (versioned) decoded = versioned[2];
  let relative = decoded.replace(/^\/+/, '');
  if (relative === '' || relative.endsWith('/')) relative += 'index.html';
  let file = path.resolve(WEB_DIR, relative);
  if (!file.startsWith(WEB_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Interdit');
    return;
  }

  let stat = await fsp.stat(file).catch(() => null);
  if (!stat || stat.isDirectory()) {
    file = path.join(WEB_DIR, fallback);
    stat = await fsp.stat(file).catch(() => null);
    if (!stat) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Index introuvable');
      return;
    }
  }

  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`;
  // Le code de l'application doit toujours être revalidé : sinon un déploiement
  // reste invisible pendant des heures (cache navigateur + cache Cloudflare).
  const cacheControl = immutable
    ? 'public, max-age=31536000, immutable'
    : TEXT_TYPES.has(ext) ? 'no-cache' : 'public, max-age=604800';
  const headers = {
    'Content-Type': type,
    'Cache-Control': cacheControl,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };

  // Les pages HTML portent la version des ressources : pas d'ETag, elles changent
  // dès qu'un fichier du front est modifié.
  if (ext === '.html') {
    const raw = await fsp.readFile(file, 'utf8');
    const body = Buffer.from(raw.split('%%V%%').join(ASSET_VERSION), 'utf8');
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  const isText = TEXT_TYPES.has(ext);
  const acceptsGzip = String(req.headers['accept-encoding'] || '').includes('gzip');

  if (isText && acceptsGzip && stat.size < 3 * 1024 * 1024) {
    const cacheKey = `${file}:${stat.mtimeMs}`;
    let buffer = gzipCache.get(cacheKey);
    if (!buffer) {
      const raw = await fsp.readFile(file);
      buffer = zlib.gzipSync(raw, { level: 6 });
      if (gzipCache.size > 80) gzipCache.clear();
      gzipCache.set(cacheKey, buffer);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': buffer.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : buffer);
    return;
  }

  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

/* ------------------------------------------------------------------- routes - */

function isPublicPath(pathname) {
  if (pathname === '/login' || pathname === '/login.html') return true;
  if (pathname === '/favicon.svg' || pathname === '/health') return true;
  if (pathname === '/api/auth/login' || pathname === '/api/auth/me' || pathname === '/api/auth/logout') return true;
  // Ressources statiques : aucun secret, nécessaires à l'écran de connexion.
  if (pathname === '/sw.js') return true;
  return /^\/(css|js|assets|fonts)\//.test(pathname)
    || /^\/a\/[A-Za-z0-9]+\//.test(pathname)
    || /^\/[a-z0-9-]+\.(css|js|png|jpg|jpeg|svg|ico|webmanifest|woff2)$/i.test(pathname);
}

async function handleAuthRoutes(req, res, pathname) {
  if (!pathname.startsWith('/api/auth/')) return false;

  // Photo de profil : le corps est une image brute, lue avant tout parsing JSON.
  if (pathname === '/api/auth/avatar') {
    if (!req.session) throw new AuthError('Session expirée, reconnecte-toi.', 401, 'unauthenticated');
    const account = req.session.user;

    if (req.method === 'POST') {
      const buffer = await readBinary(req, MAX_AVATAR_BYTES);
      const kind = AVATAR_TYPES.find((candidate) => candidate.test(buffer));
      if (!kind) throw new AuthError('Choisis une image PNG, JPEG ou WebP.', 400, 'avatar_format');
      await fsp.mkdir(AVATARS_DIR, { recursive: true });
      const previous = await avatarFile(account.id);
      if (previous) await fsp.rm(previous.file, { force: true }).catch(() => {});
      await fsp.writeFile(path.join(AVATARS_DIR, `${account.id}${kind.ext}`), buffer);
      account.avatar = Date.now();
      account.avatarType = kind.type;
      await auth.saveUser(account);
      sendJson(res, 200, { user: auth.publicUser(account) });
      return true;
    }

    if (req.method === 'DELETE') {
      const previous = await avatarFile(account.id);
      if (previous) await fsp.rm(previous.file, { force: true }).catch(() => {});
      account.avatar = null;
      account.avatarType = null;
      await auth.saveUser(account);
      sendJson(res, 200, { user: auth.publicUser(account) });
      return true;
    }
  }

  // Le corps n'est lu qu'ici : les routes admin lisent le leur.
  const body = req.method === 'POST' ? await readJson(req) : {};

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    sendJson(res, 200, {
      authenticated: Boolean(req.session),
      user: req.session ? auth.publicUser(req.session.user) : null,
    });
    return true;
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const username = String(body.username || '').trim();
    const key = auth.rateKey(req, username);

    if (auth.tooManyAttempts(key)) {
      throw new AuthError('Trop de tentatives. Réessaie dans quelques minutes.', 429, 'rate_limited');
    }

    try {
      const user = await auth.checkCredentials(username, String(body.password || ''));

      if (auth.needsTotp(user) && !body.code) {
        sendJson(res, 200, { totpRequired: true });
        return true;
      }

      if (auth.needsTotp(user)) {
        const step = auth.checkTotp(user, body.code);
        user.totp.lastStep = step;
        await auth.saveUser(user);
      }

      const { token, expiresAt } = await auth.createSession(user, req);
      auth.clearFailures(key);
      res.setHeader('Set-Cookie', sessionCookie(token, expiresAt, isSecure(req)));
      sendJson(res, 200, { user: auth.publicUser(user) });
      return true;
    } catch (error) {
      auth.registerFailure(key);
      throw error;
    }
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    await auth.destroySession(req.cookies[COOKIE_NAME]);
    res.setHeader('Set-Cookie', clearCookie());
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (!req.session) {
    throw new AuthError('Session expirée, reconnecte-toi.', 401, 'unauthenticated');
  }

  const user = req.session.user;

  if (pathname === '/api/auth/name' && req.method === 'POST') {
    await auth.updateUser(user.id, { name: body.name });
    sendJson(res, 200, { user: auth.publicUser(auth.user(user.id)) });
    return true;
  }

  if (pathname === '/api/auth/theme' && req.method === 'POST') {
    const theme = body.reset
      ? await auth.setTheme(user.id, null)
      : await auth.setTheme(user.id, { accent: body.accent, background: body.background });
    sendJson(res, 200, { user: auth.publicUser(auth.user(user.id)), theme });
    return true;
  }

  if (pathname === '/api/auth/password' && req.method === 'POST') {
    if (!verifyPassword(String(body.current || ''), user.password)) {
      throw new AuthError('Mot de passe actuel incorrect.', 400, 'current_password');
    }
    await auth.setPassword(user.id, body.password);
    const { token, expiresAt } = await auth.createSession(user, req);
    res.setHeader('Set-Cookie', sessionCookie(token, expiresAt, isSecure(req)));
    sendJson(res, 200, { ok: true, sessionsCleared: true });
    return true;
  }

  if (pathname === '/api/auth/2fa/start' && req.method === 'POST') {
    if (!verifyPassword(String(body.password || ''), user.password)) {
      throw new AuthError('Mot de passe incorrect.', 400, 'current_password');
    }
    const secret = auth.startTotp(user);
    await auth.saveUser(user);
    const uri = auth.otpauth(user, secret);
    const qr = await toQr(uri);
    sendJson(res, 200, { secret, uri, qr });
    return true;
  }

  if (pathname === '/api/auth/2fa/enable' && req.method === 'POST') {
    await auth.enableTotp(user, body.code);
    sendJson(res, 200, { user: auth.publicUser(user) });
    return true;
  }

  if (pathname === '/api/auth/2fa/disable' && req.method === 'POST') {
    if (!verifyPassword(String(body.password || ''), user.password)) {
      throw new AuthError('Mot de passe incorrect.', 400, 'current_password');
    }
    await auth.disableTotp(user);
    sendJson(res, 200, { user: auth.publicUser(user) });
    return true;
  }

  return false;
}

/* ------------------------------------------------- gestion de la musique -- */

const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;
const TRACK_TEXT_FIELDS = ['title', 'artist', 'album', 'albumArtist', 'genre'];

function safeSegment(value, fallback) {
  const clean = String(value || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.slice(0, 120) || fallback;
}

/** Recalcule albums, artistes, genres et index après une modification manuelle. */
async function refreshLibrary() {
  library = buildCollections(library.tracks, { musicDirs: MUSIC_DIRS, extracted: 0 });
  rebuildIndex();
  enrichment.attachLibrary(library);
  enrichment.applyCovers();
  gzipCache.clear();
  await persistLibrary();
  await persistOverrides();
}

function musicFileOrThrow(track) {
  const resolved = path.resolve(track.file || '');
  const inside = MUSIC_DIRS.some((dir) => resolved === dir || resolved.startsWith(`${dir}${path.sep}`));
  if (!inside) throw new AuthError('Ce fichier sort de la bibliothèque musicale.', 400, 'outside');
  return resolved;
}

function applyTrackPatch(track, body) {
  for (const field of TRACK_TEXT_FIELDS) {
    if (body[field] === undefined) continue;
    const value = String(body[field] || '').trim().slice(0, 200);
    if (field === 'title' && !value) throw new AuthError('Le titre ne peut pas être vide.', 400, 'title');
    track[field] = value || (field === 'album' ? 'Sans album' : field === 'artist' || field === 'albumArtist' ? 'Artiste inconnu' : '');
  }
  if (body.trackNo !== undefined) track.trackNo = Math.max(0, Number.parseInt(body.trackNo, 10) || 0);
  if (body.disc !== undefined) track.disc = Math.max(1, Number.parseInt(body.disc, 10) || 1);
  if (body.year !== undefined) {
    const year = Number.parseInt(String(body.year).replace(/\D/g, ''), 10);
    track.year = Number.isFinite(year) && year > 1000 && year < 3000 ? year : 0;
  }
  if (!track.albumArtist) track.albumArtist = track.artist;
  track.artistId = hashId(`artist:${fold(track.artist)}`);
  track.albumId = hashId(`album:${fold(track.albumArtist)}|${fold(track.album)}`);
  rememberOverride(track);
}

/** Écrit le corps de la requête dans un fichier temporaire, avec plafond de taille. */
async function saveUpload(req, target) {
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.part`;
  const out = fs.createWriteStream(tmp);
  let size = 0;
  await new Promise((resolve, reject) => {
    const fail = (error) => {
      req.unpipe(out);
      out.destroy();
      fsp.rm(tmp, { force: true }).catch(() => {});
      reject(error);
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        fail(new AuthError('Fichier trop volumineux (512 Mo maximum).', 413, 'too_large'));
      }
    });
    req.on('error', fail);
    req.on('aborted', () => fail(new AuthError('Envoi interrompu.', 400, 'aborted')));
    out.on('error', fail);
    out.on('finish', () => resolve(size));
    req.pipe(out);
  });
  if (!size) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw new AuthError('Fichier vide.', 400, 'empty');
  }
  await fsp.rename(tmp, target);
  return size;
}

async function handleAdminRoutes(req, res, pathname) {
  if (!pathname.startsWith('/api/admin/')) return false;
  if (!req.session) throw new AuthError('Session expirée, reconnecte-toi.', 401, 'unauthenticated');

  const viewer = req.session.user;
  if (viewer.role !== 'admin') {
    throw new AuthError('Accès réservé aux administrateurs.', 403, 'forbidden');
  }

  /* --- titres --- */
  if (pathname === '/api/admin/tracks' && req.method === 'GET') {
    sendJson(res, 200, { tracks: library.tracks.map(publicTrack) });
    return true;
  }

  if (pathname === '/api/admin/upload' && req.method === 'POST') {
    const params = new URL(req.url || '/', 'http://localhost').searchParams;
    const rawName = path.basename(String(params.get('name') || 'titre.mp3'));
    const ext = path.extname(rawName).toLowerCase();
    if (!AUDIO_EXT.has(ext)) {
      throw new AuthError('Format audio non pris en charge.', 400, 'unsupported');
    }
    const baseName = safeSegment(path.basename(rawName, ext), 'titre');
    const musicDir = MUSIC_DIRS[0];
    if (!musicDir) throw new AuthError('Aucun dossier musical configuré.', 500, 'no_music_dir');
    const requestedAlbum = String(params.get('album') || '').trim();
    // Sans album explicite, le fichier va à la racine de la bibliothèque : pas de
    // dossier « Imports » qui deviendrait un faux album au scan suivant.
    const albumDir = requestedAlbum ? safeSegment(requestedAlbum, 'Sans album') : '';
    const folder = albumDir ? path.join(musicDir, albumDir) : musicDir;

    let target = path.join(folder, `${baseName}${ext}`);
    let counter = 2;
    while (fs.existsSync(target)) {
      target = path.join(folder, `${baseName} (${counter})${ext}`);
      counter += 1;
    }

    await saveUpload(req, target);
    await runScan('upload');
    const added = library.tracks.find((track) => path.resolve(track.file) === path.resolve(target));
    if (!added) throw new AuthError('Le fichier a été enregistré mais n’a pas pu être indexé.', 500, 'scan');

    const albumName = String(params.get('album') || '').trim();
    const artistName = String(params.get('artist') || '').trim();
    if (albumName || artistName) {
      applyTrackPatch(added, { ...(albumName ? { album: albumName } : {}), ...(artistName ? { artist: artistName, albumArtist: artistName } : {}) });
      await refreshLibrary();
    }
    const saved = library.tracks.find((track) => track.id === added.id) || added;
    // Un fichier importé depuis l'app entre directement dans la bibliothèque
    // de la personne qui l'a envoyé.
    const myLibrary = Array.isArray(viewer.library) ? viewer.library : [];
    if (!myLibrary.includes(saved.id)) {
      await auth.setLibrary(viewer.id, [saved.id, ...myLibrary]);
    }
    sendJson(res, 201, {
      track: publicTrack(saved),
      album: library.albums.find((album) => album.id === saved.albumId) || null,
    });
    return true;
  }

  /* --- paroles (saisie manuelle par un administrateur) --- */
  const adminLyricsMatch = /^\/api\/admin\/tracks\/([A-Za-z0-9_-]+)\/lyrics$/.exec(pathname);
  if (adminLyricsMatch) {
    const track = trackIndex.get(adminLyricsMatch[1]);
    if (!track) throw new AuthError('Titre introuvable.', 404, 'not_found');

    if (req.method === 'POST') {
      const body = await readJson(req);
      const plain = String(body.plain || '').trim();
      if (!plain) throw new AuthError('Les paroles ne peuvent pas être vides.', 400, 'lyrics');
      const result = await enrichment.setLyrics(track, { plain, synced: body.synced || '' });
      sendJson(res, 200, { lyrics: result });
      return true;
    }

    if (req.method === 'DELETE') {
      const result = await enrichment.clearLyrics(track);
      sendJson(res, 200, result);
      return true;
    }
  }

  const trackMatch = /^\/api\/admin\/tracks\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (trackMatch) {
    const track = trackIndex.get(trackMatch[1]);
    if (!track) throw new AuthError('Titre introuvable.', 404, 'not_found');

    if (req.method === 'PATCH') {
      applyTrackPatch(track, await readJson(req));
      await refreshLibrary();
      const saved = trackIndex.get(track.id) || track;
      sendJson(res, 200, {
        track: publicTrack(saved),
        album: library.albums.find((album) => album.id === saved.albumId) || null,
      });
      return true;
    }

    if (req.method === 'DELETE') {
      const file = musicFileOrThrow(track);
      const unlink = new URL(req.url || '/', 'http://localhost').searchParams.get('file') !== '0';
      delete overrides[track.id];
      if (unlink) await fsp.rm(file, { force: true });
      if (unlink) await runScan('suppression');
      else {
        library.tracks = library.tracks.filter((candidate) => candidate.id !== track.id);
        await refreshLibrary();
      }
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  /* --- albums --- */
  if (pathname === '/api/admin/albums' && req.method === 'GET') {
    sendJson(res, 200, { albums: library.albums });
    return true;
  }

  const albumMatch = /^\/api\/admin\/albums\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (albumMatch) {
    const album = library.albums.find((candidate) => candidate.id === albumMatch[1]);
    if (!album) throw new AuthError('Album introuvable.', 404, 'not_found');
    const tracks = album.trackIds.map((id) => trackIndex.get(id)).filter(Boolean);

    if (req.method === 'PATCH') {
      const body = await readJson(req);
      const title = body.title !== undefined ? String(body.title).trim().slice(0, 200) : null;
      if (title !== null && !title) throw new AuthError('Le nom de l’album ne peut pas être vide.', 400, 'title');
      for (const track of tracks) {
        const patch = {};
        if (title !== null) patch.album = title;
        if (body.artist !== undefined) {
          patch.albumArtist = String(body.artist).trim() || 'Artiste inconnu';
          patch.artist = patch.albumArtist;
        }
        if (body.year !== undefined) patch.year = body.year;
        if (body.genre !== undefined) patch.genre = body.genre;
        applyTrackPatch(track, patch);
      }
      await refreshLibrary();
      const saved = library.albums.find((candidate) => candidate.id === album.id)
        || library.albums.find((candidate) => candidate.trackIds.some((id) => album.trackIds.includes(id)))
        || null;
      sendJson(res, 200, { album: saved, updated: tracks.length });
      return true;
    }

    if (req.method === 'DELETE') {
      const removeFiles = new URL(req.url || '/', 'http://localhost').searchParams.get('files') !== '0';
      let removed = 0;
      for (const track of tracks) {
        delete overrides[track.id];
        if (removeFiles) {
          await fsp.rm(musicFileOrThrow(track), { force: true }).catch(() => {});
        }
        removed += 1;
      }
      await persistOverrides();
      if (removeFiles) await runScan('album supprimé');
      else {
        const ids = new Set(tracks.map((track) => track.id));
        library.tracks = library.tracks.filter((track) => !ids.has(track.id));
        await refreshLibrary();
      }
      sendJson(res, 200, { ok: true, removed });
      return true;
    }
  }

  /* --- comptes --- */
  if (pathname === '/api/admin/users' && req.method === 'GET') {
    sendJson(res, 200, { users: auth.users().map((user) => auth.publicUser(user)) });
    return true;
  }

  if (pathname === '/api/admin/users' && req.method === 'POST') {
    const body = await readJson(req);
    const user = await auth.createUser({
      name: body.name,
      username: body.username,
      password: body.password,
      role: body.role,
    });
    sendJson(res, 201, { user: auth.publicUser(user) });
    return true;
  }

  const match = /^\/api\/admin\/users\/([A-Za-z0-9_-]+)(\/password)?$/.exec(pathname);
  if (match) {
    const targetId = match[1];
    const isPassword = Boolean(match[2]);
    const target = auth.user(targetId);
    if (!target) throw new AuthError('Compte introuvable.', 404, 'not_found');

    if (isPassword && req.method === 'POST') {
      const body = await readJson(req);
      await auth.setPassword(target.id, body.password);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'PATCH') {
      const body = await readJson(req);
      if (target.id === viewer.id && (body.status !== undefined || body.role !== undefined)) {
        throw new AuthError('Tu ne peux pas modifier ton propre statut ou rôle.', 409, 'self');
      }
      const user = await auth.updateUser(target.id, body);
      sendJson(res, 200, { user: auth.publicUser(user) });
      return true;
    }

    if (req.method === 'DELETE') {
      if (target.id === viewer.id) {
        throw new AuthError('Tu ne peux pas supprimer ton propre compte.', 409, 'self');
      }
      await auth.deleteUser(target.id);
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  return false;
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (await handleAuthRoutes(req, res, pathname)) return true;
  if (await handleAdminRoutes(req, res, pathname)) return true;

  // Tout le reste est privé : bibliothèque, scan, métadonnées.
  if (!req.session) throw new AuthError('Authentification requise.', 401, 'unauthenticated');

  const avatarMatch = /^\/api\/avatar\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (avatarMatch && req.method === 'GET') {
    const owner = auth.user(avatarMatch[1]);
    const file = owner && owner.avatar ? await avatarFile(owner.id) : null;
    if (!file) throw new AuthError('Aucune photo de profil.', 404, 'not_found');
    res.writeHead(200, {
      'Content-Type': file.type,
      'Content-Length': file.size,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    const stream = fs.createReadStream(file.file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return true;
  }

  if (pathname === '/api/library' && req.method === 'GET') {
    const payload = libraryPayload(req.session);
    if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
      const buffer = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 6 });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Encoding': 'gzip',
        'Content-Length': buffer.length,
        'Cache-Control': 'no-store',
        Vary: 'Accept-Encoding',
      });
      res.end(buffer);
      return true;
    }
    sendJson(res, 200, JSON.parse(payload));
    return true;
  }

  if ((pathname === '/api/library/add' || pathname === '/api/library/remove') && req.method === 'POST') {
    const body = await readJson(req);
    const user = req.session.user;
    const ids = [];
    if (body.trackId) ids.push(String(body.trackId));
    if (Array.isArray(body.trackIds)) ids.push(...body.trackIds.map(String));
    if (body.albumId) {
      const album = library.albums.find((candidate) => candidate.id === String(body.albumId));
      if (!album) throw new AuthError('Album introuvable.', 404, 'not_found');
      ids.push(...(album.trackIds || []));
    }
    if (body.artistId) {
      const artist = library.artists.find((candidate) => candidate.id === String(body.artistId));
      if (!artist) throw new AuthError('Artiste introuvable.', 404, 'not_found');
      ids.push(...(artist.trackIds || []));
    }
    const known = ids.filter((id) => trackIndex.has(id));
    if (!known.length) throw new AuthError('Titre introuvable.', 404, 'not_found');
    const current = Array.isArray(user.library) ? user.library : [];
    const next = pathname.endsWith('/add')
      ? [...known, ...current.filter((id) => !known.includes(id))]
      : current.filter((id) => !known.includes(id));
    const saved = await auth.setLibrary(user.id, next);
    sendJson(res, 200, { libraryIds: saved });
    return true;
  }

  const lyricsMatch = /^\/api\/lyrics\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (lyricsMatch && req.method === 'GET') {
    const track = trackIndex.get(lyricsMatch[1]);
    if (!track) throw new AuthError('Titre introuvable.', 404, 'not_found');
    const refresh = new URL(req.url || '/', 'http://localhost').searchParams.get('refresh') === '1';
    const result = await enrichment.lyrics(track, { refresh });
    sendJson(res, 200, result);
    return true;
  }

  const coverMatch = /^\/api\/track\/([A-Za-z0-9_-]+)\/cover$/.exec(pathname);
  if (coverMatch && req.method === 'POST') {
    const track = trackIndex.get(coverMatch[1]);
    if (!track) throw new AuthError('Titre introuvable.', 404, 'not_found');
    const result = await enrichment.ensureCover(track);
    if (!result.ok) {
      throw new AuthError('Aucune pochette trouvée en ligne pour ce titre.', 404, 'not_found');
    }
    await persistLibrary();
    sendJson(res, 200, { ok: true, source: result.source || 'online' });
    return true;
  }

  if (pathname === '/api/enrich' && req.method === 'POST') {
    if (req.session.user.role !== 'admin') {
      throw new AuthError('Accès réservé aux administrateurs.', 403, 'forbidden');
    }
    const count = await enrichment.enrichMissing(25);
    sendJson(res, 200, { ok: true, covers: count });
    return true;
  }

  if (pathname === '/api/rescan' && req.method === 'POST') {
    if (req.session.user.role !== 'admin') {
      throw new AuthError('Accès réservé aux administrateurs.', 403, 'forbidden');
    }
    if (Date.now() - lastScanAt < 15000 && !scanning) {
      throw new AuthError('Scan trop récent.', 429, 'too_soon');
    }
    runScan('manuel');
    sendJson(res, 202, { ok: true, started: true });
    return true;
  }

  return false;
}

const servers = [];

const requestHandler = async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');

  res.on('finish', () => {
    const ms = Date.now() - started;
    if (pathname.startsWith('/api') || ms > 500) {
      console.log(`${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
    }
  });

  try {
    req.cookies = parseCookies(req.headers.cookie);
    const session = auth.sessionUser(req.cookies[COOKIE_NAME]);
    req.session = session;

    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) {
      throw new AuthError('Origine non autorisée.', 403, 'csrf');
    }

    if (pathname === '/health') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, url);
      if (!handled) {
        if (!session) throw new AuthError('Authentification requise.', 401, 'unauthenticated');
        sendJson(res, 404, { error: 'Route inconnue' });
      }
      return;
    }

    if (!session) {
      if (isPublicPath(pathname)) {
        if (pathname === '/login') {
          await serveStatic(req, res, '/login.html');
          return;
        }
        // Une ressource publique absente ne doit pas servir l'application.
        await serveStatic(req, res, pathname, '/login.html');
        return;
      }
      const target = url.pathname + url.search;
      res.writeHead(302, { Location: `/login?next=${encodeURIComponent(target)}`, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    if (pathname === '/login' || pathname === '/login.html') {
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    if (pathname.startsWith('/stream/')) {
      const id = pathname.slice('/stream/'.length).replace(/\.[a-z0-9]+$/i, '');
      const track = trackIndex.get(id);
      if (!track) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Titre inconnu');
        return;
      }
      serveRange(req, res, track.file, AUDIO_MIME[track.ext] || 'audio/mpeg');
      return;
    }

    if (pathname.startsWith('/cover/')) {
      const id = pathname.slice('/cover/'.length).replace(/\.[a-z0-9]+$/i, '');
      const cover = path.join(COVERS_DIR, `${id}.jpg`);
      if (!cover.startsWith(COVERS_DIR) || !fs.existsSync(cover)) {
        // Pochette absente : on lance une récupération en arrière-plan pour que
        // les nouvelles tentatives du client (web et app) la trouvent.
        const track = trackIndex.get(id);
        if (track && !coverLookups.has(id)) {
          coverLookups.add(id);
          enrichment.ensureCover(track)
            .catch((error) => console.warn('[cover] récupération :', error.message))
            .finally(() => coverLookups.delete(id));
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Pas de pochette');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=604800',
        'Content-Length': fs.statSync(cover).size,
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(cover).pipe(res);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    sendError(res, error);
  }
};

function listeningLogger(port) {
  return () => {
    console.log(`[onze-heure] http://${HOST || 'toutes interfaces'}:${port} — web=${WEB_DIR} musique=${MUSIC_DIRS.join(',')}`);
  };
}

async function boot() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await computeAssetVersion(true);
  await auth.load();
  await loadOverrides();

  await enrichment.load();

  const loaded = await loadLibrary();
  if (loaded) {
    enrichment.attachLibrary(library);
    const patched = enrichment.applyCovers();
    if (patched > 0) console.log(`[enrich] ${patched} pochette(s) appliquée(s)`);
  }
  if (!loaded) {
    console.log('[boot] aucune bibliothèque, scan initial…');
    await runScan('démarrage');
  } else {
    console.log(`[boot] bibliothèque chargée: ${library.stats.tracks || 0} titres`);
    runScan('rafraîchissement');
  }

  for (const dir of MUSIC_DIRS) {
    try {
      const watcher = fs.watch(dir, { recursive: true }, () => {
        clearTimeout(watcher.timer);
        watcher.timer = setTimeout(() => runScan('surveillance dossier'), 5000);
      });
      watcher.on('error', () => {});
      console.log(`[watch] ${dir}`);
    } catch (error) {
      console.log(`[watch] ${dir} ignoré (${error.code || error.message})`);
    }
  }

  setInterval(() => runScan('intervalle'), SCAN_INTERVAL_MS);

  for (const port of PORTS) {
    const instance = http.createServer(requestHandler);
    instance.on('error', (error) => console.error(`[listen:${port}] ${error.code || error.message}`));
    if (HOST) instance.listen(port, HOST, listeningLogger(port));
    else instance.listen(port, listeningLogger(port));
    servers.push(instance);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n[onze-heure] ${signal} → arrêt`);
    for (const instance of servers) instance.close();
    setTimeout(() => process.exit(0), 300);
  });
}

boot().catch((error) => {
  console.error('[boot] échec:', error);
  process.exit(1);
});
