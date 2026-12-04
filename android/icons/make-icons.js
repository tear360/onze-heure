/*
 * Génère les icônes de lancement Onze Heure (PNG RGBA) sans dépendance.
 * Dessin 3× suréchantillonné : carré arrondi mauve + cadran à 11:00.
 */
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const resDir = path.resolve(here, '..', 'app', 'res');

const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;   // bit depth
  header[9] = 6;   // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function hex(value) {
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

const ACCENT = hex('#b14bff');
const DEEP = hex('#5b21c9');

function distanceToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const lengthSq = abx * abx + aby * aby || 1;
  const t = clamp01((apx * abx + apy * aby) / lengthSq);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

function drawIcon(size, round) {
  const buffer = Buffer.alloc(size * size * 4);
  const samples = 3;
  const half = size / 2;
  const radius = round ? half : size * 0.225;

  const ringR = size * 0.295;
  const ringT = size * 0.052;
  const hourLen = ringR * 0.56;
  const minuteLen = ringR * 0.78;
  const hourAngle = (-30 * Math.PI) / 180;
  const handW = size * 0.042;

  // Aiguille des heures (11:00) et des minutes (12).
  const hx = half + Math.sin(hourAngle) * hourLen;
  const hy = half - Math.cos(hourAngle) * hourLen;
  const mx = half;
  const my = half - minuteLen;
  const dotR = size * 0.036;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;

          // Fond : carré arrondi (ou disque) avec dégradé diagonal.
          let inside;
          if (round) {
            inside = Math.hypot(px - half, py - half) <= half - 0.5;
          } else {
            const dx = Math.abs(px - half) - (half - radius);
            const dy = Math.abs(py - half) - (half - radius);
            const ax = Math.max(dx, 0);
            const ay = Math.max(dy, 0);
            inside = Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - radius <= 0;
          }
          if (!inside) continue;

          const t = clamp01((px + py) / (2 * size));
          let cr = mix(ACCENT[0], DEEP[0], t);
          let cg = mix(ACCENT[1], DEEP[1], t);
          let cb = mix(ACCENT[2], DEEP[2], t);
          let alpha = 1;

          const dist = Math.hypot(px - half, py - half);
          const onRing = Math.abs(dist - ringR) <= ringT / 2;
          const onHour = distanceToSegment(px, py, half, half, hx, hy) <= handW / 2;
          const onMinute = distanceToSegment(px, py, half, half, mx, my) <= handW / 2.4;
          const onDot = dist <= dotR;

          if (onRing || onHour || onMinute || onDot) {
            cr = 255;
            cg = 255;
            cb = 255;
            alpha = 1;
          }

          r += cr * alpha;
          g += cg * alpha;
          b += cb * alpha;
          a += alpha;
        }
      }

      const total = samples * samples;
      const coverage = a / total;
      const index = (y * size + x) * 4;
      if (coverage > 0.004) {
        buffer[index] = Math.round(r / (a || 1));
        buffer[index + 1] = Math.round(g / (a || 1));
        buffer[index + 2] = Math.round(b / (a || 1));
        buffer[index + 3] = Math.round(coverage * 255);
      }
    }
  }

  return encodePng(size, size, buffer);
}

const densities = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

for (const [density, size] of densities) {
  const dir = path.join(resDir, `mipmap-${density}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), drawIcon(size, false));
  fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), drawIcon(size, true));
  console.log(`icône ${density} (${size}px)`);
}
