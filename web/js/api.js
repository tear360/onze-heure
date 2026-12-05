export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Fetch JSON avec gestion centralisée de la session expirée. */
export async function apiFetch(path, { method = 'GET', body, raw, contentType } = {}) {
  const headers = { Accept: 'application/json' };
  let requestBody;
  if (raw !== undefined) {
    headers['Content-Type'] = contentType || 'application/octet-stream';
    requestBody = raw;
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers,
    body: requestBody,
  });

  const text = await response.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = null; }
  }

  // 401 sur l'écran de connexion = identifiants ou code refusé, pas une session perdue.
  if (response.status === 401 && !path.startsWith('/api/auth/login')) {
    if (!location.pathname.startsWith('/login')) location.assign('/login');
  }

  if (!response.ok) {
    throw new ApiError(payload?.error || `Erreur ${response.status}`, response.status, payload?.code);
  }

  return payload || {};
}

const LIBRARY_CACHE_KEY = 'onzeheure.library.v2';

export const Lib = {
  data: null,
  tracks: new Map(),
  albums: new Map(),
  artists: new Map(),
  libraryIds: new Set(),

  use(data) {
    this.data = data;
    this.tracks = new Map((data.tracks || []).map((track) => [track.id, track]));
    this.albums = new Map((data.albums || []).map((album) => [album.id, album]));
    this.artists = new Map((data.artists || []).map((artist) => [artist.id, artist]));
    this.libraryIds = new Set(Array.isArray(data.libraryIds) ? data.libraryIds : []);
    return data;
  },

  async load() {
    const data = await apiFetch('/api/library');
    this.use(data);
    try {
      localStorage.setItem(LIBRARY_CACHE_KEY, JSON.stringify(data));
    } catch {
      /* catalogue trop volumineux pour le stockage local */
    }
    return data;
  },

  /** Dernier catalogue connu, pour démarrer sans réseau. */
  loadFromCache() {
    try {
      const raw = localStorage.getItem(LIBRARY_CACHE_KEY);
      if (!raw) return null;
      return this.use(JSON.parse(raw));
    } catch {
      return null;
    }
  },

  async lyrics(trackId, refresh = false) {
    return apiFetch(`/api/lyrics/${encodeURIComponent(trackId)}${refresh ? '?refresh=1' : ''}`);
  },

  async findCover(trackId) {
    return apiFetch(`/api/track/${encodeURIComponent(trackId)}/cover`, { method: 'POST' });
  },

  track(id) { return this.tracks.get(id) || null; },
  album(id) { return this.albums.get(id) || null; },
  artist(id) { return this.artists.get(id) || null; },

  albumTracks(album) {
    if (!album) return [];
    return (album.trackIds || []).map((id) => this.track(id)).filter(Boolean);
  },

  artistTracks(artist) {
    if (!artist) return [];
    return (artist.trackIds || []).map((id) => this.track(id)).filter(Boolean);
  },

  allTracks() { return this.data?.tracks || []; },
  allAlbums() { return this.data?.albums || []; },
  allArtists() { return this.data?.artists || []; },

  /* --- bibliothèque personnelle (le catalogue complet reste servi à part) --- */

  inLibrary(trackId) { return this.libraryIds.has(trackId); },

  libraryTracks() { return this.allTracks().filter((track) => this.libraryIds.has(track.id)); },

  libraryAlbums() {
    return this.allAlbums().filter((album) => (album.trackIds || []).some((id) => this.libraryIds.has(id)));
  },

  libraryArtists() {
    return this.allArtists().filter((artist) => (artist.trackIds || []).some((id) => this.libraryIds.has(id)));
  },

  /** Ajoute (ou retire) des titres, un album ou un artiste à la bibliothèque du compte. */
  async setLibrary(target, add = true) {
    const body = typeof target === 'string' ? { trackId: target } : target;
    const data = await apiFetch(`/api/library/${add ? 'add' : 'remove'}`, { method: 'POST', body });
    this.libraryIds = new Set(Array.isArray(data.libraryIds) ? data.libraryIds : []);
    return this.libraryIds;
  },

  coverUrl(item) {
    if (!item || item.hasCover !== true) return null;
    const id = item.coverTrackId || item.id;
    if (!id) return null;
    // La version change quand la pochette est remplacée : pas d'image figée en cache.
    return `/cover/${id}.jpg${item.coverVersion ? `?v=${item.coverVersion}` : ''}`;
  },

  streamUrl(track) {
    return track ? `/stream/${track.id}` : null;
  },
};

export function searchLibrary(query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return { tracks: [], albums: [], artists: [] };
  const matches = (value) => String(value || '').toLowerCase().includes(needle);
  return {
    tracks: Lib.allTracks().filter((t) => matches(t.title) || matches(t.artist) || matches(t.album)),
    albums: Lib.allAlbums().filter((a) => matches(a.title) || matches(a.artist)),
    artists: Lib.allArtists().filter((a) => matches(a.name)),
  };
}
