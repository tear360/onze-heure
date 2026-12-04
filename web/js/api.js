export const Lib = {
  data: null,
  tracks: new Map(),
  albums: new Map(),
  artists: new Map(),
  loadedAt: 0,

  async load() {
    const response = await fetch('/api/library', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Bibliothèque indisponible (${response.status})`);
    const data = await response.json();
    this.data = data;
    this.tracks = new Map((data.tracks || []).map((track) => [track.id, track]));
    this.albums = new Map((data.albums || []).map((album) => [album.id, album]));
    this.artists = new Map((data.artists || []).map((artist) => [artist.id, artist]));
    this.loadedAt = Date.now();
    return data;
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

  newest(limit = 14) {
    return [...this.allTracks()].sort((a, b) => b.addedAt - a.addedAt).slice(0, limit);
  },

  /* Couverture : pochettes extraites des fichiers, sinon dégradé calculé côté client. */
  coverUrl(item) {
    if (!item) return null;
    if (item.hasCover === false) return null;
    const id = item.coverTrackId || item.id;
    return id ? `/cover/${id}.jpg` : null;
  },

  streamUrl(track) {
    return track ? `/stream/${track.id}` : null;
  },
};

export function searchLibrary(query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return { tracks: [], albums: [], artists: [], genres: [] };
  const matches = (value) => String(value || '').toLowerCase().includes(needle);
  return {
    tracks: Lib.allTracks().filter((t) => matches(t.title) || matches(t.artist) || matches(t.album)).slice(0, 60),
    albums: (Lib.data?.albums || []).filter((a) => matches(a.title) || matches(a.artist)).slice(0, 24),
    artists: (Lib.data?.artists || []).filter((a) => matches(a.name)).slice(0, 24),
    genres: (Lib.data?.genres || []).filter((g) => matches(g.name)).slice(0, 8),
  };
}
