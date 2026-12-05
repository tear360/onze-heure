import { apiFetch, ApiError } from './api.js';

const USER_CACHE_KEY = 'onzeheure.user.v1';

export const session = {
  user: null,

  set(user) {
    this.user = user || null;
    try {
      if (this.user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(this.user));
      else localStorage.removeItem(USER_CACHE_KEY);
    } catch {
      /* stockage indisponible */
    }
  },

  /** Restaure le dernier compte connu (démarrage hors ligne). */
  restore() {
    try {
      const raw = localStorage.getItem(USER_CACHE_KEY);
      if (!raw) return null;
      this.user = JSON.parse(raw);
      return this.user;
    } catch {
      return null;
    }
  },

  get isAdmin() { return this.user?.role === 'admin'; },
};

export const authApi = {
  me() { return apiFetch('/api/auth/me'); },

  async login(credentials) {
    const data = await apiFetch('/api/auth/login', { method: 'POST', body: credentials });
    if (data.user) session.set(data.user);
    return data;
  },

  async logout() {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    session.set(null);
  },

  async updateName(name) {
    const data = await apiFetch('/api/auth/name', { method: 'POST', body: { name } });
    session.set(data.user);
    return data.user;
  },

  async uploadAvatar(file) {
    const data = await apiFetch('/api/auth/avatar', {
      method: 'POST',
      raw: file,
      contentType: file.type || 'image/png',
    });
    session.set(data.user);
    return data.user;
  },

  async removeAvatar() {
    const data = await apiFetch('/api/auth/avatar', { method: 'DELETE' });
    session.set(data.user);
    return data.user;
  },

  /** Thème personnel ; `null` rétablit le thème d'origine. */
  async setTheme(theme) {
    const data = await apiFetch('/api/auth/theme', {
      method: 'POST',
      body: theme ? { accent: theme.accent, background: theme.background } : { reset: true },
    });
    session.set(data.user);
    return data.user;
  },

  changePassword(current, password) {
    return apiFetch('/api/auth/password', { method: 'POST', body: { current, password } });
  },

  startTotp(password) {
    return apiFetch('/api/auth/2fa/start', { method: 'POST', body: { password } });
  },

  async enableTotp(code) {
    const data = await apiFetch('/api/auth/2fa/enable', { method: 'POST', body: { code } });
    session.set(data.user);
    return data.user;
  },

  async disableTotp(password) {
    const data = await apiFetch('/api/auth/2fa/disable', { method: 'POST', body: { password } });
    session.set(data.user);
    return data.user;
  },
};

function uploadRequest(file, { album, artist } = {}, onProgress) {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({ name: file.name });
    if (album) params.set('album', album);
    if (artist) params.set('artist', artist);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin/upload?${params.toString()}`);
    xhr.setRequestHeader('Content-Type', file.type || 'audio/mpeg');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let payload = {};
      try { payload = JSON.parse(xhr.responseText || '{}'); } catch { payload = {}; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
      else reject(new ApiError(payload.error || `Erreur ${xhr.status}`, xhr.status, payload.code));
    };
    xhr.onerror = () => reject(new ApiError('Envoi impossible : vérifie ta connexion.', 0, 'network'));
    xhr.send(file);
  });
}

export const adminApi = {
  list() { return apiFetch('/api/admin/users'); },
  create(user) { return apiFetch('/api/admin/users', { method: 'POST', body: user }); },
  update(id, patch) { return apiFetch(`/api/admin/users/${id}`, { method: 'PATCH', body: patch }); },
  setPassword(id, password) { return apiFetch(`/api/admin/users/${id}/password`, { method: 'POST', body: { password } }); },
  remove(id) { return apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' }); },

  tracks() { return apiFetch('/api/admin/tracks'); },
  updateTrack(id, patch) { return apiFetch(`/api/admin/tracks/${id}`, { method: 'PATCH', body: patch }); },
  removeTrack(id, deleteFile = true) {
    return apiFetch(`/api/admin/tracks/${id}?file=${deleteFile ? '1' : '0'}`, { method: 'DELETE' });
  },
  uploadTrack(file, meta, onProgress) { return uploadRequest(file, meta, onProgress); },

  setLyrics(id, plain) {
    return apiFetch(`/api/admin/tracks/${id}/lyrics`, { method: 'POST', body: { plain } });
  },
  clearLyrics(id) { return apiFetch(`/api/admin/tracks/${id}/lyrics`, { method: 'DELETE' }); },

  albums() { return apiFetch('/api/admin/albums'); },
  updateAlbum(id, patch) { return apiFetch(`/api/admin/albums/${id}`, { method: 'PATCH', body: patch }); },
  removeAlbum(id, deleteFiles = true) {
    return apiFetch(`/api/admin/albums/${id}?files=${deleteFiles ? '1' : '0'}`, { method: 'DELETE' });
  },
};
