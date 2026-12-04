/* Onze Heure — service worker.
 *
 * 1. Audio et pochettes téléchargés : servis depuis le cache, y compris hors
 *    ligne. Les requêtes Range sont reconstruites à partir du fichier complet
 *    pour que la barre de progression et le déplacement restent utilisables.
 * 2. Coquille de l'application : mise en cache pour pouvoir rouvrir l'app sans
 *    réseau (la bibliothèque est alors relue depuis le stockage local).
 */

const MEDIA_CACHE = 'oh-media-v2';
const SHELL_CACHE = 'oh-shell-v2';

const OFFLINE_KEY = (kind, id) => `/__offline/${kind}/${id}`;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith('oh-') && name !== MEDIA_CACHE && name !== SHELL_CACHE)
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

async function cachedMedia(kind, id) {
  const cache = await caches.open(MEDIA_CACHE);
  return cache.match(OFFLINE_KEY(kind, id));
}

async function respondWithRange(request, cached) {
  const range = request.headers.get('range');
  const blob = await cached.blob();
  const type = cached.headers.get('Content-Type') || 'audio/mpeg';

  if (!range) {
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': type,
        'Content-Length': String(blob.size),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=86400',
      },
    });
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  }
  const size = blob.size;
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]) || 0;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isFinite(start) || start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const slice = blob.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    headers: {
      'Content-Type': type,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(slice.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=86400',
    },
  });
}

async function handleMedia(event) {
  const url = new URL(event.request.url);
  const kind = url.pathname.startsWith('/stream/') ? 'stream' : 'cover';
  const id = url.pathname.split('/').pop().replace(/\.jpg$/i, '');
  const cached = await cachedMedia(kind, id);
  if (!cached) return fetch(event.request);
  return respondWithRange(event.request, cached);
}

async function handleNavigation(event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(event.request);
    if (response.ok && response.type === 'basic') {
      cache.put('/__shell', response.clone());
    }
    return response;
  } catch {
    const shell = await cache.match('/__shell');
    if (shell) return shell;
    throw new Error('hors ligne');
  }
}

async function handleAsset(event) {
  const cache = await caches.open(SHELL_CACHE);
  const key = event.request.url;
  try {
    const response = await fetch(event.request);
    if (response.ok) cache.put(key, response.clone());
    return response;
  } catch {
    const cached = await cache.match(key);
    if (cached) return cached;
    throw new Error('hors ligne');
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/stream/') || url.pathname.startsWith('/cover/')) {
    event.respondWith(handleMedia(event));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event));
    return;
  }

  if (/\/(js|css|fonts|assets)\//.test(url.pathname) || /\.(css|js|svg|webmanifest|woff2)$/i.test(url.pathname)) {
    event.respondWith(handleAsset(event));
  }
});

/* Permet à la page de savoir ce qui est réellement en cache. */
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'offline-check' || !event.ports?.length) return;
  const port = event.ports[0];
  (async () => {
    const cache = await caches.open(MEDIA_CACHE);
    const keys = await cache.keys();
    port.postMessage({
      entries: keys
        .map((request) => request.url.split('/__offline/')[1] || '')
        .filter(Boolean),
    });
  })();
});
