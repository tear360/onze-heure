import { apiFetch } from './api.js';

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

export const adminApi = {
  list() { return apiFetch('/api/admin/users'); },
  create(user) { return apiFetch('/api/admin/users', { method: 'POST', body: user }); },
  update(id, patch) { return apiFetch(`/api/admin/users/${id}`, { method: 'PATCH', body: patch }); },
  setPassword(id, password) { return apiFetch(`/api/admin/users/${id}/password`, { method: 'POST', body: { password } }); },
  remove(id) { return apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' }); },
};
