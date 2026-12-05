import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Enrichissement du catalogue : pochettes manquantes et paroles.
 *
 * Sources publiques, sans clé d'API :
 *  - Deezer (api.deezer.com) puis iTunes (itunes.apple.com) pour les pochettes ;
 *  - LRCLIB (lrclib.net) puis lyrics.ovh pour les paroles.
 *
 * Les images téléchargées rejoignent le dossier des pochettes, donc la route
 * /cover/<id>.jpg existante les sert sans changement côté client. Les paroles
 * sont mises en cache sur disque et ne sont demandées qu'une fois.
 */

const USER_AGENT = 'OnzeHeure/1.2 (serveur musical auto-heberge)';
const TIMEOUT_MS = 9000;
// Un échec n'est pas définitif : on retente au bout d'une heure (et à la demande
// via ?refresh=1) au lieu de bloquer le titre pendant une semaine.
const RETRY_NOT_FOUND_MS = 60 * 60 * 1000;

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s-\s(?:remaster(?:ed)?|live|radio edit|single version|album version).*$/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function similarity(a, b) {
  const left = fold(a);
  const right = fold(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) return 0.82;
  const leftTokens = new Set(left.split(' '));
  const rightTokens = new Set(right.split(' '));
  let common = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) common += 1;
  return common / Math.max(leftTokens.size, rightTokens.size);
}

function artistMatches(candidate, track) {
  const score = similarity(candidate, track.artist);
  if (score >= 0.6) return score;
  const albumArtist = similarity(candidate, track.albumArtist);
  return Math.max(score, albumArtist);
}

export class Enrichment {
  constructor({ dataDir, coversDir }) {
    this.dataDir = dataDir;
    this.coversDir = coversDir;
    this.stateFile = path.join(dataDir, 'enrichment.json');
    this.lyricsDir = path.join(dataDir, 'lyrics');
    this.state = { covers: {}, lyrics: {} };
    this.library = null;
    this.busy = false;
  }

  attachLibrary(library) {
    this.library = library;
  }

  async load() {
    await fsp.mkdir(this.lyricsDir, { recursive: true });
    try {
      const raw = await fsp.readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.state.covers = parsed.covers || {};
        this.state.lyrics = parsed.lyrics || {};
      }
    } catch {
      /* premier démarrage */
    }
  }

  async save() {
    try {
      await fsp.mkdir(this.dataDir, { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(this.state), 'utf8');
      await fsp.rename(tmp, this.stateFile);
    } catch (error) {
      console.warn('[enrich] sauvegarde impossible :', error.message);
    }
  }

  track(id) {
    if (!this.library) return null;
    return this.library.tracks.find((track) => track.id === id) || null;
  }

  coverPath(id) {
    return path.join(this.coversDir, `${id}.jpg`);
  }

  /** Applique les pochettes déjà téléchargées au catalogue en mémoire. */
  applyCovers() {
    if (!this.library) return 0;
    let changed = 0;
    for (const track of this.library.tracks) {
      if (track.hasCover) continue;
      const entry = this.state.covers[track.id];
      if (!entry) continue;
      if (!fs.existsSync(this.coverPath(track.id))) continue;
      track.hasCover = true;
      track.coverTrackId = track.id;
      changed += 1;
    }
    if (!changed) return 0;

    const byId = new Map(this.library.tracks.map((track) => [track.id, track]));
    for (const album of this.library.albums || []) {
      const first = (album.trackIds || []).find((id) => byId.get(id)?.hasCover);
      if (first) {
        album.hasCover = true;
        album.coverTrackId = first;
        album.coverVersion = byId.get(first)?.coverVersion || album.coverVersion || 0;
      }
    }
    for (const artist of this.library.artists || []) {
      const first = (artist.trackIds || []).find((id) => byId.get(id)?.hasCover);
      if (first) {
        artist.hasCover = true;
        artist.coverTrackId = first;
      }
    }
    return changed;
  }

  /* ------------------------------------------------------------- réseau ---- */

  async fetchJson(url) {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  async downloadImage(url, target) {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS * 2),
    });
    if (!response.ok) return false;
    const type = String(response.headers.get('content-type') || '');
    if (!type.startsWith('image/')) return false;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 2048) return false;
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    await fsp.writeFile(tmp, buffer);
    await fsp.rename(tmp, target);
    return true;
  }

  /* ------------------------------------------------------------ pochettes -- */

  async coverFromDeezer(track) {
    const query = encodeURIComponent(`${track.title} ${track.artist}`);
    const data = await this.fetchJson(`https://api.deezer.com/search?q=${query}&limit=10`);
    const items = Array.isArray(data?.data) ? data.data : [];
    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const titleScore = similarity(item.title, track.title);
      const artistScore = artistMatches(item.artist?.name, track);
      if (titleScore < 0.6 || artistScore < 0.5) continue;
      let score = titleScore + artistScore;
      const duration = Number(item.duration) || 0;
      if (duration > 0 && track.duration > 0) {
        const delta = Math.abs(duration - track.duration);
        if (delta <= 3) score += 0.6;
        else if (delta <= 10) score += 0.2;
        else score -= 0.4;
      }
      if (score > bestScore) {
        bestScore = score;
        const album = item.album || {};
        best = {
          url: album.cover_xl || album.cover_big || album.cover_medium || null,
          source: 'deezer',
          label: album.title || '',
        };
      }
    }
    return bestScore >= 1.2 ? best : null;
  }

  async coverFromItunes(track) {
    const term = encodeURIComponent(`${track.artist} ${track.title}`);
    const data = await this.fetchJson(`https://itunes.apple.com/search?term=${term}&entity=song&limit=10`);
    const items = Array.isArray(data?.results) ? data.results : [];
    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const titleScore = similarity(item.trackName, track.title);
      const artistScore = artistMatches(item.artistName, track);
      if (titleScore < 0.6 || artistScore < 0.5) continue;
      let score = titleScore + artistScore;
      const duration = Number(item.trackTimeMillis) / 1000;
      if (duration > 0 && track.duration > 0) {
        const delta = Math.abs(duration - track.duration);
        if (delta <= 3) score += 0.6;
        else if (delta <= 10) score += 0.2;
        else score -= 0.4;
      }
      if (score > bestScore && item.artworkUrl100) {
        bestScore = score;
        best = {
          url: String(item.artworkUrl100).replace(/100x100bb/g, '600x600bb'),
          source: 'itunes',
          label: item.collectionName || '',
        };
      }
    }
    return bestScore >= 1.2 ? best : null;
  }

  /**
   * Cherche et enregistre une pochette pour un titre.
   * @returns {Promise<{ok: boolean, source?: string, reason?: string}>}
   */
  async ensureCover(track) {
    if (!track) return { ok: false, reason: 'track_not_found' };
    if (track.hasCover && fs.existsSync(this.coverPath(track.id))) {
      return { ok: true, source: 'local', cached: true };
    }

    const providers = [this.coverFromDeezer.bind(this), this.coverFromItunes.bind(this)];
    for (const provider of providers) {
      let candidate = null;
      try {
        candidate = await provider(track);
      } catch (error) {
        console.warn(`[enrich] ${track.title} : ${error.message}`);
      }
      if (!candidate || !candidate.url) continue;
      try {
        const saved = await this.downloadImage(candidate.url, this.coverPath(track.id));
        if (!saved) continue;
        this.state.covers[track.id] = {
          source: candidate.source,
          album: candidate.label,
          at: Date.now(),
        };
        track.hasCover = true;
        track.coverTrackId = track.id;
        // Nouvelle version : le navigateur et l'app ne servent plus l'ancienne image.
        track.coverVersion = Date.now();
        this.applyCovers();
        await this.save();
        return { ok: true, source: candidate.source };
      } catch (error) {
        console.warn(`[enrich] image ${track.title} : ${error.message}`);
      }
    }
    return { ok: false, reason: 'not_found' };
  }

  /* -------------------------------------------------------------- paroles -- */

  async lyricsFromLrclib(track) {
    const params = new URLSearchParams({
      artist_name: track.artist,
      track_name: track.title,
    });
    if (track.album) params.set('album_name', track.album);
    if (track.duration > 0) params.set('duration', String(Math.round(track.duration)));

    let record = await this.fetchJson(`https://lrclib.net/api/get?${params.toString()}`);
    if (!record || (!record.plainLyrics && !record.syncedLyrics && !record.instrumental)) {
      const search = await this.fetchJson(
        `https://lrclib.net/api/search?${new URLSearchParams({
          track_name: track.title,
          artist_name: track.artist,
        }).toString()}`,
      );
      if (Array.isArray(search)) {
        let best = null;
        let bestScore = 0;
        for (const item of search) {
          if (!item || (!item.plainLyrics && !item.syncedLyrics && !item.instrumental)) continue;
          const titleScore = similarity(item.trackName || item.name, track.title);
          const artistScore = artistMatches(item.artistName, track);
          if (titleScore < 0.6 || artistScore < 0.5) continue;
          let score = titleScore + artistScore;
          const delta = Math.abs((Number(item.duration) || 0) - track.duration);
          if (track.duration > 0 && delta <= 3) score += 0.6;
          else if (delta <= 10) score += 0.2;
          if (score > bestScore) {
            bestScore = score;
            best = item;
          }
        }
        if (bestScore >= 1.2) record = best;
      }
    }
    if (!record) return null;
    return {
      source: 'lrclib',
      trackName: record.trackName || record.name || '',
      artistName: record.artistName || '',
      albumName: record.albumName || '',
      instrumental: Boolean(record.instrumental),
      plain: record.plainLyrics || '',
      synced: record.syncedLyrics || '',
    };
  }

  async lyricsFromOvh(track) {
    const data = await this.fetchJson(
      `https://api.lyrics.ovh/v1/${encodeURIComponent(track.artist)}/${encodeURIComponent(track.title)}`,
    );
    if (!data || typeof data.lyrics !== 'string' || data.lyrics.trim().length < 10) return null;
    return {
      source: 'lyrics.ovh',
      trackName: track.title,
      artistName: track.artist,
      albumName: track.album,
      instrumental: false,
      plain: data.lyrics.replace(/\r\n/g, '\n').trim(),
      synced: '',
    };
  }

  /** Paroles fournies avec le fichier : fichier .lrc/.txt du même nom, ou balise du morceau. */
  async lyricsFromFile(track) {
    if (!track || !track.file) return null;
    const base = String(track.file).replace(/\.[^./\\]+$/, '');
    for (const suffix of ['.lrc', '.LRC', '.txt']) {
      let raw;
      try {
        raw = await fsp.readFile(`${base}${suffix}`, 'utf8');
      } catch {
        continue;
      }
      const text = String(raw || '').replace(/\r\n/g, '\n').trim();
      if (text.length < 10) continue;
      const synced = /\[\d{1,2}:\d{2}/.test(text) ? text : '';
      const plain = synced
        ? text.split('\n').map((line) => line.replace(/^\[[^\]]*\]/g, '').trim()).filter(Boolean).join('\n')
        : text;
      if (!plain) continue;
      return {
        source: 'fichier',
        trackName: track.title,
        artistName: track.artist,
        albumName: track.album,
        instrumental: false,
        plain,
        synced,
      };
    }
    return null;
  }

  lyricsCacheFile(id) {
    return path.join(this.lyricsDir, `${id}.json`);
  }

  async writeLyricsCache(id, payload) {
    try {
      await fsp.mkdir(this.lyricsDir, { recursive: true });
      await fsp.writeFile(this.lyricsCacheFile(id), JSON.stringify(payload), 'utf8');
    } catch (error) {
      console.warn('[enrich] cache paroles :', error.message);
    }
    this.state.lyrics[id] = { at: payload.at, available: payload.available, source: payload.source || null };
  }

  /** Enregistre des paroles saisies à la main (prioritaires sur la recherche en ligne). */
  async setLyrics(track, { plain, synced = '' }) {
    const text = String(plain || '').replace(/\r\n/g, '\n').trim();
    if (!text) throw new Error('Les paroles ne peuvent pas être vides.');
    const payload = {
      available: true,
      at: Date.now(),
      source: 'manuel',
      trackName: track.title,
      artistName: track.artist,
      albumName: track.album,
      instrumental: false,
      plain: text,
      synced: String(synced || ''),
    };
    await this.writeLyricsCache(track.id, payload);
    await this.save();
    return payload;
  }

  async clearLyrics(track) {
    await fsp.rm(this.lyricsCacheFile(track.id), { force: true }).catch(() => {});
    delete this.state.lyrics[track.id];
    await this.save();
    return { ok: true };
  }

  async readLyricsCache(id) {
    try {
      return JSON.parse(await fsp.readFile(this.lyricsCacheFile(id), 'utf8'));
    } catch {
      return null;
    }
  }

  /**
   * Paroles d'un titre (paroles manuelles, fichier .lrc/.txt, puis recherche en ligne).
   * @returns {Promise<{available: boolean, plain?: string, synced?: string, source?: string, instrumental?: boolean}>}
   */
  async lyrics(track, { refresh = false } = {}) {
    if (!track) return { available: false, reason: 'track_not_found' };

    const cached = await this.readLyricsCache(track.id);
    if (cached) {
      // Les paroles saisies à la main ne sont jamais écrasées par un fournisseur.
      if (cached.source === 'manuel') return cached;
      if (!refresh && cached.available) return cached;
      if (!refresh && Date.now() - (cached.at || 0) < RETRY_NOT_FOUND_MS) return cached;
    }

    let result = null;
    const providers = [
      this.lyricsFromFile.bind(this),
      this.lyricsFromLrclib.bind(this),
      this.lyricsFromOvh.bind(this),
    ];
    for (const provider of providers) {
      try {
        result = await provider(track);
      } catch (error) {
        console.warn(`[enrich] paroles ${track.title} : ${error.message}`);
        result = null;
      }
      if (result) break;
    }

    const payload = result
      ? { available: true, at: Date.now(), ...result }
      : { available: false, at: Date.now() };
    await this.writeLyricsCache(track.id, payload);
    return payload;
  }

  /* ------------------------------------------------------- tâche de fond --- */

  /** Complète les pochettes manquantes, une par une, sans bloquer le serveur. */
  async enrichMissing(limit = 8) {
    if (this.busy || !this.library) return 0;
    this.busy = true;
    let done = 0;
    try {
      const targets = this.library.tracks
        .filter((track) => !track.hasCover || !fs.existsSync(this.coverPath(track.id)))
        .slice(0, limit);
      for (const track of targets) {
        const result = await this.ensureCover(track);
        if (result.ok) done += 1;
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      if (done > 0) console.log(`[enrich] ${done} pochette(s) récupérée(s)`);
    } catch (error) {
      console.warn('[enrich] tâche de fond :', error.message);
    } finally {
      this.busy = false;
    }
    return done;
  }
}
