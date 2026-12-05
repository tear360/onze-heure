import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const execFileAsync = promisify(execFile);

export const AUDIO_EXT = new Set([
  '.mp3', '.flac', '.m4a', '.m4b', '.aac', '.ogg', '.oga', '.opus',
  '.wav', '.wv', '.wma', '.aiff', '.aif', '.ape',
]);

export const AUDIO_MIME = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.wv': 'audio/x-wavpack',
  '.wma': 'audio/x-ms-wma',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.ape': 'audio/x-ape',
};

export function hashId(value, length = 12) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, length);
}

function clean(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
}

/** Normalise une chaine pour comparer des genres (accents/casse). */
export function fold(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

async function walk(dir, out) {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, out);
    } else if (entry.isFile() && AUDIO_EXT.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function lowerTags(tags) {
  const out = {};
  if (!tags || typeof tags !== 'object') return out;
  for (const [key, value] of Object.entries(tags)) {
    out[String(key).toLowerCase()] = value;
  }
  return out;
}

function pick(tags, keys) {
  for (const key of keys) {
    const value = clean(tags[key]);
    if (value) return value;
  }
  return '';
}

function parseTrackNumber(value) {
  const match = String(value || '').match(/\d+/);
  if (!match) return 0;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseYear(value) {
  const match = String(value || '').match(/(19|20)\d{2}/);
  return match ? Number.parseInt(match[0], 10) : 0;
}

async function probe(file) {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { maxBuffer: 16 * 1024 * 1024, timeout: 30000 },
    );
    return JSON.parse(stdout || '{}');
  } catch {
    return {};
  }
}

async function extractCover(file, target) {
  try {
    await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', file,
       '-an', '-c:v', 'mjpeg', '-frames:v', '1', '-vf', 'scale=640:-2', target],
      { maxBuffer: 8 * 1024 * 1024, timeout: 30000 },
    );
    const stat = await fsp.stat(target);
    return stat.size > 512;
  } catch {
    await fsp.rm(target, { force: true }).catch(() => {});
    return false;
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Scanne les dossiers musicaux et construit le catalogue complet.
 * @param {{musicDirs: string[], coversDir: string, cacheFile?: string}} options
 */
export async function scanLibrary({ musicDirs, coversDir, cacheFile }) {
  await fsp.mkdir(coversDir, { recursive: true });

  const files = [];
  for (const dir of musicDirs) {
    const found = await walk(dir, []);
    for (const file of found) files.push(file);
  }
  files.sort((a, b) => a.localeCompare(b, 'fr'));

  let cache = {};
  if (cacheFile) {
    try {
      const raw = await fsp.readFile(cacheFile, 'utf8');
      cache = JSON.parse(raw).entries || {};
    } catch {
      cache = {};
    }
  }

  const nextCache = {};
  let extracted = 0;

  const tracks = await mapLimit(files, 4, async (file) => {
    let stat;
    try {
      stat = await fsp.stat(file);
    } catch {
      return null;
    }

    const relPath = path.relative(path.dirname(musicDirs[0] || '.'), file).split(path.sep).join('/');
    const id = hashId(file);
    const cacheKey = `${file}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    const coverPath = path.join(coversDir, `${id}.jpg`);
    const cached = cache[cacheKey];

    let meta = cached;
    if (!meta) {
      const info = await probe(file);
      const format = info.format || {};
      const tags = lowerTags(format.tags);
      const streams = Array.isArray(info.streams) ? info.streams : [];
      const audioStream = streams.find((s) => s.codec_type === 'audio') || {};
      const hasPicture = streams.some(
        (s) => s.codec_type === 'video' && (
          (s.disposition && Number(s.disposition.attached_pic) === 1) || s.codec_name === 'mjpeg' || s.codec_name === 'png'
        ),
      );

      const ext = path.extname(file).toLowerCase();
      const baseName = path.basename(file, path.extname(file));
      const parentDir = path.dirname(file);
      const dirName = path.basename(parentDir);
      // Un fichier posé à la racine d'un dossier musical n'a pas d'album implicite :
      // le nom du dossier racine (« Music ») ne doit pas devenir un album.
      const atMusicRoot = musicDirs.some((dir) => path.resolve(dir) === path.resolve(parentDir));
      let artist = pick(tags, ['artist', 'album_artist', 'albumartist', 'performer']);
      let title = pick(tags, ['title']);
      if (!artist && baseName.includes(' - ')) {
        const [maybeArtist, ...rest] = baseName.split(' - ');
        artist = clean(maybeArtist);
        title = title || clean(rest.join(' - '));
      }
      if (!artist) artist = dirName && dirName !== 'Music' && !atMusicRoot ? dirName : 'Artiste inconnu';
      if (!title) title = baseName.replace(/^\d{1,3}[\s._-]+/, '');

      const duration = Number(audioStream.duration || format.duration || 0);

      meta = {
        title,
        artist,
        albumArtist: pick(tags, ['album_artist', 'albumartist']) || artist,
        album: pick(tags, ['album']) || (atMusicRoot ? '' : dirName) || 'Sans album',
        year: parseYear(pick(tags, ['date', 'year', 'originaldate', 'tdrc'])),
        genre: pick(tags, ['genre', 'style']),
        trackNo: parseTrackNumber(pick(tags, ['track', 'tracknumber'])),
        disc: parseTrackNumber(pick(tags, ['disc', 'discnumber'])) || 1,
        duration: Number.isFinite(duration) ? Math.round(duration * 1000) / 1000 : 0,
        bitrate: Number.parseInt(format.bit_rate || audioStream.bit_rate || '0', 10) || 0,
        hasPicture,
      };
    }

    let hasCover = fs.existsSync(coverPath) && (await fsp.stat(coverPath)).size > 512;
    if (meta.hasPicture && !hasCover) {
      hasCover = await extractCover(file, coverPath);
      if (hasCover) extracted += 1;
    }

    nextCache[cacheKey] = meta;

    const artistId = hashId(`artist:${fold(meta.artist)}`);
    const albumId = hashId(`album:${fold(meta.albumArtist)}|${fold(meta.album)}`);

    return {
      id,
      title: meta.title,
      artist: meta.artist,
      artistId,
      album: meta.album,
      albumId,
      year: meta.year,
      genre: meta.genre,
      trackNo: meta.trackNo,
      disc: meta.disc,
      duration: meta.duration,
      bitrate: meta.bitrate,
      ext: path.extname(file).toLowerCase(),
      file,
      relPath,
      size: stat.size,
      addedAt: Math.round(stat.mtimeMs),
      hasCover,
      coverVersion: hasCover ? Math.round(stat.mtimeMs) : 0,
    };
  });

  const list = tracks.filter(Boolean);

  if (cacheFile) {
    const tmp = `${cacheFile}.tmp`;
    await fsp.mkdir(path.dirname(cacheFile), { recursive: true });
    await fsp.writeFile(tmp, JSON.stringify({ entries: nextCache }), 'utf8');
    await fsp.rename(tmp, cacheFile);
  }

  return buildCollections(list, { musicDirs, extracted });
}

/** Reconstruit albums, artistes et genres à partir d'une liste de titres. */
export function buildCollections(list, { musicDirs = [], extracted = 0 } = {}) {
  const albumMap = new Map();
  const artistMap = new Map();
  const genreMap = new Map();

  for (const track of list) {
    if (!albumMap.has(track.albumId)) {
      albumMap.set(track.albumId, {
        id: track.albumId,
        title: track.album,
        artist: track.artist,
        artistId: track.artistId,
        year: track.year,
        genre: track.genre,
        trackIds: [],
        duration: 0,
        hasCover: false,
        addedAt: track.addedAt,
      });
    }
    const album = albumMap.get(track.albumId);
    album.trackIds.push(track.id);
    album.duration += track.duration;
    album.hasCover = album.hasCover || track.hasCover;
    album.addedAt = Math.max(album.addedAt, track.addedAt);
    if (!album.year) album.year = track.year;

    if (!artistMap.has(track.artistId)) {
      artistMap.set(track.artistId, {
        id: track.artistId,
        name: track.artist,
        albumIds: [],
        trackIds: [],
        hasCover: false,
      });
    }
    const artist = artistMap.get(track.artistId);
    if (!artist.albumIds.includes(track.albumId)) artist.albumIds.push(track.albumId);
    artist.trackIds.push(track.id);
    artist.hasCover = artist.hasCover || track.hasCover;

    const genreKeys = clean(track.genre)
      .split(/[,;/]/)
      .map((g) => clean(g))
      .filter(Boolean);
    // Les titres sans tag de genre ne créent pas de genre « Sans genre ».
    for (const genre of genreKeys) {
      const key = fold(genre);
      if (!genreMap.has(key)) genreMap.set(key, { name: genre, count: 0, trackIds: [] });
      const entry = genreMap.get(key);
      entry.count += 1;
      entry.trackIds.push(track.id);
    }
  }

  const trackById = new Map(list.map((t) => [t.id, t]));
  const albums = [...albumMap.values()]
    .map((album) => {
      album.trackIds.sort((a, b) => {
        const ta = trackById.get(a);
        const tb = trackById.get(b);
        return (ta.disc - tb.disc) || (ta.trackNo - tb.trackNo) || ta.title.localeCompare(tb.title, 'fr');
      });
      album.coverTrackId = album.trackIds.find((id) => trackById.get(id).hasCover) || album.trackIds[0];
      album.coverVersion = trackById.get(album.coverTrackId)?.coverVersion || 0;
      album.trackCount = album.trackIds.length;
      return album;
    })
    .sort((a, b) => b.addedAt - a.addedAt);

  const artists = [...artistMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  for (const artist of artists) {
    const first = artist.trackIds.find((id) => trackById.get(id).hasCover);
    artist.coverTrackId = first || artist.trackIds[0];
    artist.coverVersion = trackById.get(artist.coverTrackId)?.coverVersion || 0;
  }

  const genres = [...genreMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));

  const totalDuration = list.reduce((sum, t) => sum + t.duration, 0);

  return {
    generatedAt: new Date().toISOString(),
    musicDirs,
    stats: {
      tracks: list.length,
      albums: albums.length,
      artists: artists.length,
      genres: genres.length,
      duration: Math.round(totalDuration),
      extractedCovers: extracted,
    },
    tracks: list,
    albums,
    artists,
    genres,
  };
}
