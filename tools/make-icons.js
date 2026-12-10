'use strict';
// Draws the pixel pigeon icons without any image tools:
// trayTemplate.png / trayTemplate@2x.png (menu bar) and build/icon.icns (app icon).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// 16x16 pigeon. o outline, b body, w wing, d wing bar, n neck, e eye, k beak, l leg, t tail, p belly
const PIGEON = [
  '................',
  '..........ooo...',
  '.........obbbo..',
  '.........obeboo.',
  '........onnbbkk.',
  '...oooooonnoo...',
  '..obwwwwwbnno...',
  '.otwdwdwwbbpo...',
  'ottwdwdwwbbppo..',
  'ottwwwwwbbpppo..',
  '.oowwwwbbbppo...',
  '...oobbbbppo....',
  '.....ooooooo....',
  '.......l.l......',
  '......ll.ll.....',
  '................',
];
const COLORS = {
  o: [28, 20, 36], b: [141, 151, 168], w: [155, 165, 181], d: [53, 58, 74], n: [79, 174, 122], e: [255, 100, 24],
  k: [74, 60, 62], l: [236, 116, 128], t: [100, 108, 124], p: [169, 178, 192],
};

function drawPigeon(size, template) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 16;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const ch = PIGEON[Math.floor(y / s)][Math.floor(x / s)];
    if (ch === '.') continue;
    const i = (y * size + x) * 4;
    if (template) { buf[i + 3] = ch === 'e' ? 0 : 255; continue; } // eye punched out
    const c = COLORS[ch]; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  }
  return buf;
}

function appIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const sky = [[27, 20, 54], [67, 37, 102], [138, 53, 127], [216, 87, 124], [249, 147, 99], [255, 201, 94]];
  const m = size * 0.1, r = size * 0.18; // macOS-style rounded square inset
  const bird = drawPigeon(16, false);
  const cell = Math.floor((size - 2 * m) / 22);
  const ox = Math.floor(size / 2 - 8 * cell), oy = Math.floor(size / 2 - 8.5 * cell);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const dx = Math.max(m + r - x, x - (size - m - r), 0), dy = Math.max(m + r - y, y - (size - m - r), 0);
    if (x < m || y < m || x >= size - m || y >= size - m || dx * dx + dy * dy > r * r) continue;
    // Banded pixel sunset.
    const py = Math.floor((y - m) / cell), rows = Math.ceil((size - 2 * m) / cell);
    const band = Math.min(sky.length - 1, Math.floor((py / rows) * sky.length));
    let c = sky[band];
    const bx = Math.floor((x - ox) / cell), by = Math.floor((y - oy) / cell);
    if (bx >= 0 && by >= 0 && bx < 16 && by < 16 && x >= ox && y >= oy) {
      const j = (by * 16 + bx) * 4;
      if (bird[j + 3]) c = [bird[j], bird[j + 1], bird[j + 2]];
    }
    // Rooftop strip at the bottom.
    if (y > size - m - cell * 3) c = [124, 80, 80];
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  }
  return png(size, size, buf);
}

function icns(entries) {
  const parts = entries.map(([type, data]) => { const h = Buffer.alloc(8); h.write(type, 0, 'ascii'); h.writeUInt32BE(data.length + 8, 4); return Buffer.concat([h, data]); });
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8); head.write('icns', 0, 'ascii'); head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'trayTemplate.png'), png(16, 16, drawPigeon(16, true)));
fs.writeFileSync(path.join(ROOT, 'trayTemplate@2x.png'), png(32, 32, drawPigeon(32, true)));
fs.writeFileSync(path.join(ROOT, 'build', 'icon.png'), appIcon(1024));
fs.writeFileSync(path.join(ROOT, 'build', 'icon.icns'), icns([
  ['ic07', appIcon(128)], ['ic08', appIcon(256)], ['ic09', appIcon(512)], ['ic10', appIcon(1024)],
]));
console.log('icons written');
