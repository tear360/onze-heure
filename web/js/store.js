const BASE_KEY = 'onzeheure.v2';

const defaults = () => ({
  likes: [],
  playlists: [],
  volume: 0.8,
  muted: false,
  shuffle: false,
  repeat: 'off',
  recent: [],
  searches: [],
});

let state = defaults();
let storageKey = `${BASE_KEY}.anon`;
const listeners = new Set();

function emit() {
  for (const listener of listeners) {
    try { listener(state); } catch (error) { console.error(error); }
  }
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    /* quota ou navigation privée */
  }
  emit();
}

export const store = {
  get state() { return state; },
  get key() { return storageKey; },

  /** Namespace par compte : deux utilisateurs du même navigateur ne partagent rien. */
  init(userId) {
    storageKey = `${BASE_KEY}.${userId || 'anon'}`;
    try {
      const raw = localStorage.getItem(storageKey);
      state = raw ? { ...defaults(), ...JSON.parse(raw) } : defaults();
    } catch {
      state = defaults();
    }
    emit();
    return state;
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /* ---------------------------------------------------------------- likes -- */
  isLiked(trackId) { return state.likes.includes(trackId); },

  toggleLike(trackId) {
    const index = state.likes.indexOf(trackId);
    if (index >= 0) state.likes.splice(index, 1);
    else state.likes.unshift(trackId);
    persist();
    return index < 0;
  },

  /* ------------------------------------------------------------ playlists -- */
  playlist(id) { return state.playlists.find((p) => p.id === id) || null; },

  createPlaylist(name, trackIds = []) {
    const playlist = {
      id: `pl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      name: String(name || 'Nouvelle playlist').slice(0, 60),
      trackIds: [...trackIds],
      createdAt: Date.now(),
    };
    state.playlists.unshift(playlist);
    persist();
    return playlist;
  },

  renamePlaylist(id, name) {
    const playlist = this.playlist(id);
    if (!playlist) return;
    playlist.name = String(name || '').slice(0, 60) || playlist.name;
    persist();
  },

  deletePlaylist(id) {
    const index = state.playlists.findIndex((p) => p.id === id);
    if (index >= 0) state.playlists.splice(index, 1);
    persist();
  },

  addToPlaylist(id, trackIds) {
    const playlist = this.playlist(id);
    if (!playlist) return 0;
    let added = 0;
    for (const trackId of [].concat(trackIds)) {
      if (!playlist.trackIds.includes(trackId)) {
        playlist.trackIds.push(trackId);
        added += 1;
      }
    }
    if (added) persist();
    return added;
  },

  removeFromPlaylist(id, trackId) {
    const playlist = this.playlist(id);
    if (!playlist) return;
    const index = playlist.trackIds.indexOf(trackId);
    if (index >= 0) playlist.trackIds.splice(index, 1);
    persist();
  },

  /* ------------------------------------------------------------- réglages -- */
  setVolume(value) {
    state.volume = Math.min(1, Math.max(0, value));
    if (state.volume > 0) state.muted = false;
    persist();
  },

  setMuted(value) {
    state.muted = Boolean(value);
    persist();
  },

  setShuffle(value) {
    state.shuffle = Boolean(value);
    persist();
  },

  setRepeat(value) {
    state.repeat = value;
    persist();
  },

  addRecent(trackId) {
    const index = state.recent.indexOf(trackId);
    if (index >= 0) state.recent.splice(index, 1);
    state.recent.unshift(trackId);
    state.recent = state.recent.slice(0, 40);
    persist();
  },

  addSearch(term) {
    const clean = String(term || '').trim();
    if (clean.length < 2) return;
    state.searches = [clean, ...state.searches.filter((s) => s !== clean)].slice(0, 8);
    persist();
  },
};
