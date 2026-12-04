import path from 'node:path';
import fsp from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { scanLibrary } from './scan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const MUSIC_DIRS = (process.env.MUSIC_DIRS || '/DATA/Media/Music')
  .split(':')
  .map((dir) => path.resolve(dir.trim()))
  .filter(Boolean);

const started = Date.now();
const library = await scanLibrary({
  musicDirs: MUSIC_DIRS,
  coversDir: path.join(DATA_DIR, 'covers'),
  cacheFile: path.join(DATA_DIR, 'probe-cache.json'),
});

await fsp.mkdir(DATA_DIR, { recursive: true });
await fsp.writeFile(path.join(DATA_DIR, 'library.json'), JSON.stringify(library), 'utf8');
await fsp.writeFile(
  path.join(DATA_DIR, 'library.public.json'),
  JSON.stringify({ ...library, tracks: library.tracks.map(({ file, ...rest }) => rest) }),
  'utf8',
);

console.log(
  `[scan] ${library.stats.tracks} titres · ${library.stats.albums} albums · ` +
  `${library.stats.artists} artistes · ${((Date.now() - started) / 1000).toFixed(1)}s`,
);
