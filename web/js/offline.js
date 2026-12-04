/* Téléchargements hors ligne : le service worker sert ensuite /stream/<id>
   depuis le cache, même sans réseau. */

const MEDIA_CACHE = 'oh-media-v2';
const META_KEY = 'onzeheure.offline.v2';

const OFFLINE_KEY = (kind, id) => new Request(`/__offline/${kind}/${id}`);

function readMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* quota dépassé : le téléchargement reste dans le cache mais n'est plus listé */
  }
}

async function cachePut(kind, id, blob, type) {
  const cache = await caches.open(MEDIA_CACHE);
  await cache.put(OFFLINE_KEY(kind, id), new Response(blob, {
    headers: {
      'Content-Type': type,
      'Content-Length': String(blob.size),
      'Accept-Ranges': 'bytes',
    },
  }));
}

async function cacheDelete(kind, id) {
  const cache = await caches.open(MEDIA_CACHE);
  await cache.delete(OFFLINE_KEY(kind, id));
}

export const offline = {
  supported() {
    return typeof caches !== 'undefined' && 'serviceWorker' in navigator;
  },

  async register() {
    if (!this.supported()) return false;
    try {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      return true;
    } catch {
      return false;
    }
  },

  list() {
    const meta = readMeta();
    return Object.values(meta)
      .filter((entry) => entry && entry.id)
      .sort((a, b) => (b.at || 0) - (a.at || 0));
  },

  has(trackId) {
    return Boolean(readMeta()[trackId]);
  },

  totalBytes() {
    return this.list().reduce((sum, entry) => sum + (entry.size || 0), 0);
  },

  async download(track, onProgress) {
    if (!this.supported()) throw new Error('Le stockage hors ligne n’est pas disponible dans ce navigateur.');
    if (!track || !track.id) throw new Error('Titre inconnu.');

    const response = await fetch(`/stream/${track.id}`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error('Téléchargement impossible pour ce titre.');

    const type = response.headers.get('content-type') || 'audio/mpeg';
    const total = Number(response.headers.get('content-length')) || 0;
    let blob;

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        onProgress?.(total ? Math.min(1, received / total) : null);
      }
      blob = new Blob(chunks, { type });
    } else {
      blob = await response.blob();
      onProgress?.(1);
    }

    await cachePut('stream', track.id, blob, type);

    const coverId = track.coverTrackId || (track.hasCover ? track.id : null);
    if (coverId) {
      try {
        const coverResponse = await fetch(`/cover/${coverId}.jpg`, { credentials: 'same-origin' });
        if (coverResponse.ok) {
          const coverBlob = await coverResponse.blob();
          await cachePut('cover', coverId, coverBlob, coverResponse.headers.get('content-type') || 'image/jpeg');
        }
      } catch {
        /* la pochette n'est pas indispensable */
      }
    }

    const meta = readMeta();
    meta[track.id] = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      coverId: coverId || null,
      size: blob.size,
      at: Date.now(),
    };
    writeMeta(meta);
    onProgress?.(1);
    return meta[track.id];
  },

  async remove(trackId) {
    await cacheDelete('stream', trackId);
    const meta = readMeta();
    const entry = meta[trackId];
    if (entry && entry.coverId) await cacheDelete('cover', entry.coverId);
    delete meta[trackId];
    writeMeta(meta);
  },

  async clear() {
    const meta = readMeta();
    for (const entry of Object.values(meta)) {
      if (entry && entry.id) await cacheDelete('stream', entry.id);
      if (entry && entry.coverId) await cacheDelete('cover', entry.coverId);
    }
    writeMeta({});
  },
};

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} o`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} Ko`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}
