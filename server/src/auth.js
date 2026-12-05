import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { generateSecret, verifyTotp, otpauthUrl } from './totp.js';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT = { N: 16384, r: 8, p: 1 };
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const THEME_PATTERN = /^#[0-9a-f]{6}$/;
const MIN_PASSWORD = 8;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password).normalize('NFKC'), salt, 64, SCRYPT);
  return {
    algo: 'scrypt',
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    salt: salt.toString('base64'),
    hash: hash.toString('base64'),
  };
}

export function verifyPassword(password, stored) {
  if (!stored || stored.algo !== 'scrypt') return false;
  try {
    const salt = Buffer.from(stored.salt, 'base64');
    const expected = Buffer.from(stored.hash, 'base64');
    const actual = crypto.scryptSync(String(password).normalize('NFKC'), salt, expected.length, {
      N: stored.N || SCRYPT.N,
      r: stored.r || SCRYPT.r,
      p: stored.p || SCRYPT.p,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function now() {
  return Date.now();
}

/** État effectif d'un compte (gère l'expiration d'une suspension temporaire). */
export function accountState(user, at = now()) {
  if (!user) return { blocked: true, code: 'unknown', reason: 'Compte introuvable' };
  if (user.status === 'banned') {
    return { blocked: true, code: 'banned', reason: 'Ce compte est désactivé définitivement.' };
  }
  if (user.status === 'suspended') {
    if (user.suspendedUntil && user.suspendedUntil <= at) {
      return { blocked: false, code: 'active', expired: true };
    }
    return {
      blocked: true,
      code: 'suspended',
      until: user.suspendedUntil || null,
      reason: user.suspendedUntil
        ? `Ce compte est suspendu jusqu’au ${new Date(user.suspendedUntil).toLocaleString('fr-FR')}.`
        : 'Ce compte est suspendu.',
    };
  }
  return { blocked: false, code: 'active' };
}

export class AuthError extends Error {
  constructor(message, status = 400, code = 'invalid') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class Auth {
  constructor({ dataDir }) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'auth.json');
    this.data = { version: 1, users: [], sessions: [] };
    this.attempts = new Map();
  }

  async load() {
    await fsp.mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await fsp.readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      };
    } catch {
      this.data = { version: 1, users: [], sessions: [] };
    }

    if (!this.data.users.length) {
      const username = process.env.ADMIN_USERNAME;
      const password = process.env.ADMIN_PASSWORD;
      if (username && password) {
        await this.createUser({
          name: process.env.ADMIN_NAME || username,
          username,
          password,
          role: 'admin',
        });
        console.log(`[auth] compte administrateur « ${username} » créé`);
      } else {
        console.warn(
          '[auth] aucun compte : lance `node server/scripts/create-admin.mjs <identifiant> <motdepasse> "<nom>"`',
        );
      }
    }

    await this.pruneSessions();
    return this;
  }

  async save() {
    const tmp = `${this.file}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    await fsp.rename(tmp, this.file);
    await fsp.chmod(this.file, 0o600).catch(() => {});
  }

  async pruneSessions() {
    const at = now();
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((session) => session.expiresAt > at);
    if (before !== this.data.sessions.length) await this.save();
  }

  /* ------------------------------------------------------------- comptes -- */

  users() {
    return this.data.users;
  }

  user(id) {
    return this.data.users.find((candidate) => candidate.id === id) || null;
  }

  byUsername(username) {
    const needle = String(username || '').trim().toLowerCase();
    return this.data.users.find((candidate) => candidate.username.toLowerCase() === needle) || null;
  }

  /** Titres choisis par le compte pour sa bibliothèque (vide par défaut). */
  async setLibrary(userId, ids) {
    const user = this.user(userId);
    if (!user) return [];
    const clean = [];
    for (const id of Array.isArray(ids) ? ids : []) {
      if (typeof id === 'string' && id && !clean.includes(id)) clean.push(id);
    }
    user.library = clean;
    user.updatedAt = now();
    await this.save();
    return clean;
  }

  /** Thème personnel : deux couleurs #rrggbb, ou null pour le thème d'origine. */
  async setTheme(userId, theme) {
    const user = this.user(userId);
    if (!user) throw new AuthError('Compte introuvable.', 404, 'not_found');

    if (theme === null) {
      user.theme = null;
    } else {
      const accent = String(theme?.accent || '').trim().toLowerCase();
      const background = String(theme?.background || '').trim().toLowerCase();
      if (!THEME_PATTERN.test(accent) || !THEME_PATTERN.test(background)) {
        throw new AuthError('Choisis deux couleurs valides.', 400, 'theme');
      }
      user.theme = { accent, background };
    }

    user.updatedAt = now();
    await this.save();
    return user.theme;
  }

  publicUser(user) {
    if (!user) return null;
    const state = accountState(user);
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      status: user.status || 'active',
      suspendedUntil: user.suspendedUntil || null,
      blocked: state.blocked,
      totpEnabled: Boolean(user.totp && user.totp.enabled),
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt || null,
      avatar: user.avatar || null,
      theme: user.theme || null,
    };
  }

  async createUser({ name, username, password, role = 'user' }) {
    const cleanName = String(name || '').trim();
    const cleanUsername = String(username || '').trim().toLowerCase();

    if (!cleanName || cleanName.length > 60) {
      throw new AuthError('Le nom doit contenir entre 1 et 60 caractères.', 400, 'name');
    }
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      throw new AuthError(
        'L’identifiant doit faire 3 à 32 caractères : lettres, chiffres, point, tiret ou souligné.',
        400,
        'username',
      );
    }
    if (this.byUsername(cleanUsername)) {
      throw new AuthError('Cet identifiant est déjà pris.', 409, 'username_taken');
    }
    if (String(password || '').length < MIN_PASSWORD) {
      throw new AuthError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`, 400, 'password');
    }

    const user = {
      id: `u_${crypto.randomBytes(8).toString('hex')}`,
      name: cleanName,
      username: cleanUsername,
      role: role === 'admin' ? 'admin' : 'user',
      status: 'active',
      suspendedUntil: null,
      password: hashPassword(password),
      totp: { enabled: false, secret: null, pending: null, lastStep: null },
      library: [],
      theme: null,
      createdAt: now(),
      lastLoginAt: null,
      updatedAt: now(),
    };

    this.data.users.push(user);
    await this.save();
    return user;
  }

  async updateUser(id, patch) {
    const user = this.user(id);
    if (!user) throw new AuthError('Compte introuvable.', 404, 'not_found');

    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name || name.length > 60) throw new AuthError('Nom invalide.', 400, 'name');
      user.name = name;
    }

    if (patch.role !== undefined) {
      const role = patch.role === 'admin' ? 'admin' : 'user';
      if (user.role === 'admin' && role !== 'admin' && this.adminCount() <= 1) {
        throw new AuthError('Il doit rester au moins un administrateur.', 409, 'last_admin');
      }
      user.role = role;
    }

    if (patch.status !== undefined) {
      const status = ['active', 'suspended', 'banned'].includes(patch.status) ? patch.status : 'active';
      user.status = status;
      if (status !== 'suspended') user.suspendedUntil = null;
      else if (patch.suspendedUntil !== undefined) {
        user.suspendedUntil = patch.suspendedUntil ? Number(patch.suspendedUntil) : null;
      }
      if (status !== 'active') {
        this.data.sessions = this.data.sessions.filter((session) => session.userId !== user.id);
      }
    }

    user.updatedAt = now();
    await this.save();
    return user;
  }

  async setPassword(id, password) {
    const user = this.user(id);
    if (!user) throw new AuthError('Compte introuvable.', 404, 'not_found');
    if (String(password || '').length < MIN_PASSWORD) {
      throw new AuthError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`, 400, 'password');
    }
    user.password = hashPassword(password);
    user.updatedAt = now();
    this.data.sessions = this.data.sessions.filter((session) => session.userId !== user.id);
    await this.save();
  }

  async deleteUser(id) {
    const user = this.user(id);
    if (!user) throw new AuthError('Compte introuvable.', 404, 'not_found');
    if (user.role === 'admin' && this.adminCount() <= 1) {
      throw new AuthError('Impossible de supprimer le dernier administrateur.', 409, 'last_admin');
    }
    this.data.users = this.data.users.filter((candidate) => candidate.id !== id);
    this.data.sessions = this.data.sessions.filter((session) => session.userId !== id);
    await this.save();
  }

  adminCount() {
    return this.data.users.filter((user) => user.role === 'admin').length;
  }

  /* ------------------------------------------------------------ connexion -- */

  rateKey(req, username) {
    const ip = (req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'inconnu').toString();
    return `${ip}|${String(username || '').toLowerCase()}`;
  }

  tooManyAttempts(key) {
    const entry = this.attempts.get(key);
    if (!entry) return false;
    if (entry.resetAt < now()) {
      this.attempts.delete(key);
      return false;
    }
    return entry.count >= 7;
  }

  registerFailure(key) {
    const entry = this.attempts.get(key);
    if (!entry || entry.resetAt < now()) {
      this.attempts.set(key, { count: 1, resetAt: now() + 10 * 60 * 1000 });
      return;
    }
    entry.count += 1;
  }

  clearFailures(key) {
    this.attempts.delete(key);
  }

  /** Vérifie identifiant + mot de passe, sans créer de session. */
  async checkCredentials(username, password) {
    const user = this.byUsername(username);
    if (!user) {
      // Coût constant pour ne pas révéler l'existence du compte.
      verifyPassword(password, hashPassword('mot-de-passe-factice'));
      throw new AuthError('Identifiant ou mot de passe incorrect.', 401, 'credentials');
    }

    if (!verifyPassword(password, user.password)) {
      throw new AuthError('Identifiant ou mot de passe incorrect.', 401, 'credentials');
    }

    const state = accountState(user);
    if (state.expired) {
      user.status = 'active';
      user.suspendedUntil = null;
      await this.save();
    } else if (state.blocked) {
      throw new AuthError(state.reason, 403, state.code);
    }

    return user;
  }

  needsTotp(user) {
    return Boolean(user.totp && user.totp.enabled && user.totp.secret);
  }

  checkTotp(user, code) {
    if (!this.needsTotp(user)) return true;
    const result = verifyTotp(user.totp.secret, code);
    if (!result.valid) throw new AuthError('Code de vérification invalide.', 401, 'totp');
    if (user.totp.lastStep && result.step <= user.totp.lastStep) {
      throw new AuthError('Ce code a déjà été utilisé, attends le suivant.', 401, 'totp_reused');
    }
    return result.step;
  }

  async createSession(user, req) {
    const token = crypto.randomBytes(32).toString('base64url');
    const session = {
      id: hashToken(token),
      userId: user.id,
      createdAt: now(),
      expiresAt: now() + SESSION_TTL_MS,
      ip: (req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '').toString(),
      agent: String(req.headers['user-agent'] || '').slice(0, 200),
    };
    this.data.sessions.push(session);
    this.data.sessions = this.data.sessions.slice(-500);
    user.lastLoginAt = now();
    await this.save();
    return { token, expiresAt: session.expiresAt };
  }

  sessionUser(token) {
    if (!token) return null;
    const id = hashToken(token);
    const session = this.data.sessions.find((candidate) => candidate.id === id);
    if (!session || session.expiresAt <= now()) return null;
    const user = this.user(session.userId);
    if (!user) return null;
    const state = accountState(user);
    if (state.blocked) return null;
    return { user, session };
  }

  async destroySession(token) {
    if (!token) return;
    const id = hashToken(token);
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((session) => session.id !== id);
    if (before !== this.data.sessions.length) await this.save();
  }

  async destroyUserSessions(userId) {
    this.data.sessions = this.data.sessions.filter((session) => session.userId !== userId);
    await this.save();
  }

  /* ---------------------------------------------------------------- 2FA --- */

  startTotp(user) {
    const secret = generateSecret();
    user.totp = { ...user.totp, pending: secret, enabled: false };
    return secret;
  }

  otpauth(user, secret) {
    return otpauthUrl({ secret, account: user.username, issuer: 'Onze Heure' });
  }

  async enableTotp(user, code) {
    if (!user.totp?.pending) throw new AuthError('Aucune configuration en cours.', 400, 'no_pending');
    const secret = user.totp.pending;
    const result = verifyTotp(secret, code);
    if (!result.valid) throw new AuthError('Code invalide, vérifie l’heure de ton téléphone.', 400, 'totp');
    user.totp = { enabled: true, secret, pending: null, lastStep: result.step };
    await this.save();
    return true;
  }

  async disableTotp(user) {
    user.totp = { enabled: false, secret: null, pending: null, lastStep: null };
    await this.save();
  }

  async saveUser(user) {
    user.updatedAt = now();
    await this.save();
  }
}
