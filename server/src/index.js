import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { scanLibrary, AUDIO_MIME } from './scan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Ports d'écoute : 6767 est la cible configurée dans le tunnel Cloudflare,
// 3300 reste le port historique utilisé par l'application Android en secours.
const PORTS = (process.env.PORTS || process.env.PORT || '6767,3300')
  .split(',')
  .map((value) => Number.parseInt(value.trim(), 10))
  .filter((value) => Number.isFinite(value) && value > 0);
// Vide = écoute sur toutes les interfaces en IPv4 *et* IPv6 (cloudflared
// résout « localhost » en ::1).
const HOST = process.env.HOST || '';
const WEB_DIR = path.resolve(process.env.WEB_DIR || path.join(ROOT, '..', 'web'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const MUSIC_DIRS = (process.env.MUSIC_DIRS || '/DATA/Media/Music')
  .split(':')
  .map((dir) => path.resolve(dir.trim()))
  .filter(Boolean);
const SCAN_INTERVAL_MS = Number(process.env.SCAN_INTERVAL_MS || 5 * 60 * 1000);
const COVERS_DIR = path.join(DATA_DIR, 'covers');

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

let library = { tracks: [], albums: [], artists: [], genres: [], stats: {}, generatedAt: null };
let trackIndex = new Map();
let scanning = false;
let lastScanAt = 0;
const gzipCache = new Map();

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
    /* pas de bibliothèque encore */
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
    library = next;
    rebuildIndex();
    gzipCache.clear();
    await persistLibrary();
    lastScanAt = Date.now();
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

function libraryPayload() {
  return JSON.stringify({
    generatedAt: library.generatedAt,
    lastScanAt,
    scanning,
    musicDirs: MUSIC_DIRS,
    stats: library.stats,
    genres: library.genres,
    tracks: library.tracks.map(publicTrack),
    albums: library.albums,
    artists: library.artists,
  });
}

function sendJson(res, status, body, headers = {}) {
  const buffer = Buffer.from(body, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(buffer);
}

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
    'Cache-Control': 'public, max-age=86400',
    'Access-Control-Allow-Origin': '*',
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
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': total });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

async function serveStatic(req, res, urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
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
    // Route inconnue : on renvoie la coquille de l'application (routing côté client).
    file = path.join(WEB_DIR, 'index.html');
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
  const headers = {
    'Content-Type': type,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };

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
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

const servers = [];

const requestHandler = async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  res.on('finish', () => {
    const ms = Date.now() - started;
    if (pathname.startsWith('/api') || pathname.startsWith('/stream') || ms > 500) {
      console.log(`${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
    }
  });

  try {
    if (pathname === '/health' || pathname === '/api/health') {
      sendJson(res, 200, JSON.stringify({
        ok: true,
        tracks: library.stats.tracks || 0,
        scanning,
        generatedAt: library.generatedAt,
        uptime: Math.round(process.uptime()),
      }));
      return;
    }

    if (pathname === '/api/library') {
      const body = libraryPayload();
      if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
        const buffer = zlib.gzipSync(Buffer.from(body, 'utf8'), { level: 6 });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Encoding': 'gzip',
          'Content-Length': buffer.length,
          'Cache-Control': 'no-store',
          Vary: 'Accept-Encoding',
        });
        res.end(buffer);
        return;
      }
      sendJson(res, 200, body);
      return;
    }

    if (pathname === '/api/rescan' && req.method === 'POST') {
      if (Date.now() - lastScanAt < 15000 && !scanning) {
        sendJson(res, 429, JSON.stringify({ ok: false, error: 'Scan trop récent' }));
        return;
      }
      runScan('manuel');
      sendJson(res, 202, JSON.stringify({ ok: true, started: true }));
      return;
    }

    if (pathname === '/api/track' && url.searchParams.get('id')) {
      const track = trackIndex.get(url.searchParams.get('id'));
      if (!track) {
        sendJson(res, 404, JSON.stringify({ error: 'Titre inconnu' }));
        return;
      }
      sendJson(res, 200, JSON.stringify(publicTrack(track)));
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
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Pas de pochette');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=604800',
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
    console.error('[http]', error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Erreur serveur');
  }
};

function listeningLogger(port) {
  return () => {
    console.log(`[onze-heure] http://${HOST || 'toutes interfaces'}:${port} — web=${WEB_DIR} musique=${MUSIC_DIRS.join(',')}`);
  };
}

async function boot() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const loaded = await loadLibrary();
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
    setTimeout(() => process.exit(0), 2000);
  });
}

boot().catch((error) => {
  console.error('[boot] échec:', error);
  process.exit(1);
});
