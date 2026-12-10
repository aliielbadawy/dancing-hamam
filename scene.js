'use strict';
// The painted backdrop and rooftop. Everything here is drawn ONCE into an offscreen
// buffer at 1 pixel = 3 screen points, then shown scaled up with image-rendering: pixelated.
(function () {
  const PIX = 3;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function rng(seed) {
    let s = seed >>> 0;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function bayer(x, y) { return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16; }

  // ------------------------------------------------------------------ pixel surface
  function Surface(w, h) {
    this.w = w; this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  Surface.prototype.set = function (x, y, c) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2]; this.data[i + 3] = 255;
  };
  Surface.prototype.get = function (x, y) {
    x = Math.max(0, Math.min(this.w - 1, x | 0)); y = Math.max(0, Math.min(this.h - 1, y | 0));
    const i = (y * this.w + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2]];
  };
  Surface.prototype.rect = function (x, y, w, h, c) {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.set(i, j, c);
  };
  // Two-colour ordered dither fill: t = share of colour b.
  Surface.prototype.ditherRect = function (x, y, w, h, a, b, t) {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.set(i, j, bayer(i, j) < t ? b : a);
  };
  Surface.prototype.blend = function (x, y, c, t) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (bayer(x, y) < t) this.set(x, y, c);
  };
  Surface.prototype.circle = function (cx, cy, r, c) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.set(x, y, c);
      }
  };
  Surface.prototype.ellipse = function (cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, c);
      }
  };
  Surface.prototype.line = function (x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  Surface.prototype.poly = function (pts, c) {
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs = [];
      const yc = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, c);
    }
  };

  // ------------------------------------------------------------------ colours
  const SKY = ['#1b1436', '#2a1c50', '#432566', '#622c78', '#8a357f', '#b4447f', '#d8577c', '#ef7472', '#f99363', '#fcb05a', '#ffc95e'].map(hex);
  const C = {
    star: hex('#fff6e0'), star2: hex('#cfc4ff'),
    sunCore: hex('#fff3c4'), sunMid: hex('#ffdc78'), sunEdge: hex('#ffb24e'), glow: hex('#ffbe73'),
    cloud: hex('#e07c9c'), cloudDark: hex('#b9608e'), cloudLit: hex('#ffcf9e'), cloudTop: hex('#f2a0b4'),
    haze: hex('#c86f86'),
    far: hex('#a8607e'), farWin: hex('#d78a8a'),
    mid: hex('#6e3a62'), midLit: hex('#9a5070'), midWin: hex('#ffd27a'),
    near: hex('#3e2244'), nearLit: hex('#6a3456'), nearWin: hex('#ffcc66'),
    nile: hex('#d9708a'), nileDark: hex('#9c4c78'), glint: hex('#ffe6a8'),
    towerDark: hex('#4a2442'), towerMid: hex('#7a3a58'), towerLit: hex('#d4876c'), towerPale: hex('#f0b48a'),
    deckWin: hex('#ffe08a'), red: hex('#ff3a30'), white: hex('#f4e6dc'),
    sand: hex('#d59262'), sandDark: hex('#a86a52'), sandFar: hex('#c98070'),
    pyrLit: hex('#f0b070'), pyrLit2: hex('#e09a62'), pyrShade: hex('#8e5a62'), pyrShade2: hex('#7a4c5c'), pyrCap: hex('#f6d2a0'),
    palm: hex('#3a2a3a'), palmLeaf: hex('#3f3a48'),
    floor: hex('#a26c5e'), floorLit: hex('#c88a6e'), floorDark: hex('#7c5050'), floorLine: hex('#8a5a54'), floorDeep: hex('#5a3a42'),
    wall: hex('#c27c62'), wallLit: hex('#e2a276'), wallDark: hex('#94585a'), wallShadow: hex('#7a4a52'), stain: hex('#ad6a5c'),
    rail: hex('#2e2030'), railLit: hex('#7a5464'),
    tank: hex('#3a3a4c'), tankLit: hex('#8a7a8a'), tankDark: hex('#24222e'), tankBand: hex('#4c4a5e'),
    dish: hex('#e8dcd4'), dishShade: hex('#b0a0a4'), dishDark: hex('#6a5a64'),
    pole: hex('#5a3a34'), poleLit: hex('#8a5a44'), line: hex('#3a2a30'),
    wood: hex('#8c5a3a'), woodLit: hex('#c2844e'), woodDark: hex('#583626'), woodDeep: hex('#3a2420'), hole: hex('#1e1218'),
    outline: hex('#24161e'),
  };

  // ------------------------------------------------------------------ layout
  // All coordinates are low-resolution pixels. floorY is where the Dock starts.
  function layout(widthPt, heightPt, floorPt) {
    const W = Math.ceil(widthPt / PIX), H = Math.ceil(heightPt / PIX);
    let F = Math.round(floorPt / PIX);
    F = Math.max(Math.round(H * 0.62), Math.min(H, F));
    const G = F - 14;           // top edge of the roof floor
    const P = G - 13;           // parapet ledge (the cat walks here)
    const R = P - 9;            // top rail (pigeons perch here)
    const TX = Math.round(W * 0.7);
    const towerBase = G + 7;
    const coopBottom = towerBase - 7;
    const coopTop = coopBottom - 30;
    const frameTop = Math.max(Math.round(H * 0.3), 30);
    const mastTop = frameTop - 22;
    const tankX = Math.round(W * 0.13);
    const tankBase = G + 6;
    const tankTop = tankBase - 30 - 20;
    const L = {
      W, H, F, G, P, R, TX, towerBase, coopBottom, coopTop, frameTop, mastTop,
      coopHalf: 22, frameHalfBottom: 17, frameHalfTop: 5,
      tankX, tankBase, tankTop, tankHalf: 14,
      lineX1: Math.round(W * 0.23), lineX2: Math.round(W * 0.4), lineY: P - 20,
      dish1: { x: Math.round(W * 0.435), y: P - 7 },
      dish2: { x: Math.round(W * 0.93), y: G - 6 },
      sunX: Math.round(W * 0.53), sunY: P - 26, sunR: Math.max(20, Math.round(H * 0.085)),
      skyTop: 12, skyBottom: R - 14,
      perches: [],
      bars: [],
      clothes: [],
      seedArea: { x0: Math.round(W * 0.08), x1: Math.round(W * 0.56), y0: G + 3, y1: F - 3 },
    };
    L.frameHalf = function (y) {
      const t = (y - L.frameTop) / (L.coopTop - L.frameTop);
      return L.frameHalfTop + (L.frameHalfBottom - L.frameHalfTop) * Math.max(0, Math.min(1, t));
    };

    // Perch bars on the tower, sticking out on both sides.
    const levels = 4;
    for (let i = 0; i < levels; i++) {
      const y = Math.round(L.frameTop + 8 + (L.coopTop - 17 - (L.frameTop + 8)) * (i / (levels - 1)));
      const hw = Math.round(L.frameHalf(y));
      L.bars.push({ y, x0: TX - hw - 24, x1: TX + hw + 24 });
      for (const off of [7, 19]) {
        L.perches.push({ x: TX - hw - off, y, kind: 'tower', facing: -1 });
        L.perches.push({ x: TX + hw + off, y, kind: 'tower', facing: 1 });
      }
    }
    // Coop roof.
    L.perches.push({ x: TX - 13, y: coopTop - 2, kind: 'tower', facing: -1 });
    L.perches.push({ x: TX + 13, y: coopTop - 2, kind: 'tower', facing: 1 });
    // Water tank.
    L.perches.push({ x: tankX - 7, y: tankTop - 1, kind: 'tank', facing: -1 });
    L.perches.push({ x: tankX + 7, y: tankTop - 1, kind: 'tank', facing: 1 });
    // Satellite dishes.
    L.perches.push({ x: L.dish1.x - 2, y: L.dish1.y - 8, kind: 'dish', facing: 1 });
    L.perches.push({ x: L.dish2.x - 2, y: L.dish2.y - 8, kind: 'dish', facing: -1 });
    // Railing groups, away from the tower, the tank and the laundry.
    const groups = [0.045, 0.49, 0.865];
    if (W > 520) groups.push(0.57);
    for (const g of groups) {
      const gx = Math.round(W * g);
      for (let k = 0; k < 4; k++) L.perches.push({ x: gx + k * 11, y: R, kind: 'rail', facing: k < 2 ? 1 : -1 });
    }
    L.perches = L.perches.filter((p) => p.x > 6 && p.x < W - 6 && p.y > 8);

    // Laundry on the line (drawn every frame by flock.js so it can sway).
    const r = rng(77);
    const cols = ['#f4efe6', '#5f8fd0', '#e0506a', '#f2c94c', '#7cc49a', '#ffffff', '#c58ad8'];
    let x = L.lineX1 + 5;
    while (x < L.lineX2 - 9) {
      const kind = r() < 0.4 ? 'shirt' : r() < 0.6 ? 'towel' : 'sock';
      const w = kind === 'sock' ? 3 : kind === 'shirt' ? 9 : 7;
      const h = kind === 'sock' ? 5 : kind === 'shirt' ? 9 : 11;
      L.clothes.push({ x, w, h, kind, color: cols[Math.floor(r() * cols.length)], phase: r() * 6.28 });
      x += w + 2 + Math.floor(r() * 3);
    }
    return L;
  }

  function lineSag(L, x) {
    const t = (x - L.lineX1) / (L.lineX2 - L.lineX1);
    return L.lineY + Math.round(4 * Math.sin(Math.PI * Math.max(0, Math.min(1, t))));
  }

  // ------------------------------------------------------------------ sky
  function paintSky(s, L) {
    const horizon = L.P + 4;
    const n = SKY.length - 1;
    for (let y = 0; y < horizon; y++) {
      const t = (y / horizon) * n;
      const i = Math.min(n - 1, Math.floor(t));
      // Flat bands, with a dithered seam only at the edge of each band.
      const f = Math.max(0, Math.min(1, (t - i - 0.55) / 0.45));
      for (let x = 0; x < L.W; x++) s.set(x, y, bayer(x, y) < f ? SKY[i + 1] : SKY[i]);
    }
    for (let y = horizon; y < L.H; y++) for (let x = 0; x < L.W; x++) s.set(x, y, SKY[n]);
  }

  function paintStars(s, L, r) {
    const count = Math.round(L.W / 14);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(r() * L.W), y = Math.floor(r() * L.H * 0.17);
      s.set(x, y, r() < 0.7 ? C.star : C.star2);
      if (r() < 0.15) { s.set(x + 1, y, C.star2); s.set(x - 1, y, C.star2); s.set(x, y - 1, C.star2); s.set(x, y + 1, C.star2); }
    }
  }

  function paintSun(s, L) {
    const { sunX: x, sunY: y, sunR: r } = L;
    for (let j = Math.floor(y - r - 10); j <= y + r + 10; j++)
      for (let i = Math.floor(x - r - 10); i <= x + r + 10; i++) {
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
        if (d > r && d < r + 10) s.blend(i, j, C.glow, 0.55 * (1 - (d - r) / 10));
      }
    s.circle(x, y, r, C.sunEdge);
    s.circle(x, y - 1, r - 2, C.sunMid);
    s.circle(x - 2, y - 3, r * 0.62, C.sunCore);
    // A few horizontal haze slices across the low sun.
    for (let k = 0; k < 3; k++) {
      const yy = Math.round(y + r * (0.25 + k * 0.22));
      for (let i = Math.floor(x - r); i <= x + r; i++) if (Math.hypot(i - x, yy - y) < r) s.set(i, yy, C.sunEdge);
    }
  }

  function paintClouds(s, L, r) {
    const n = Math.max(4, Math.round(L.W / 110));
    for (let c = 0; c < n; c++) {
      const cx = (c + 0.3 + r() * 0.5) * (L.W / n);
      const cy = L.H * (0.12 + r() * 0.3);
      const w = 34 + r() * 56, h = 6 + r() * 6;
      const mask = new Set();
      const puffs = 4 + Math.floor(r() * 4);
      for (let p = 0; p < puffs; p++) {
        const px = cx + (r() - 0.5) * w, py = cy + (r() - 0.6) * h * 0.8;
        const rx = 7 + r() * 13, ry = 2.5 + r() * h * 0.7;
        for (let y = Math.floor(py - ry); y <= py + ry; y++)
          for (let x = Math.floor(px - rx); x <= px + rx; x++) {
            const dx = (x + 0.5 - px) / rx, dy = (y + 0.5 - py) / ry;
            if (dx * dx + dy * dy <= 1 && y <= cy + h * 0.4) mask.add(y * 10000 + x);
          }
      }
      const lowness = Math.min(1, cy / (L.H * 0.45));
      for (const k of mask) {
        const y = Math.floor(k / 10000), x = k - y * 10000;
        const below = mask.has((y + 1) * 10000 + x), above = mask.has((y - 1) * 10000 + x);
        let col = C.cloud;
        if (!below) col = C.cloudLit;                 // edges lit by the low sun
        else if (!mask.has((y + 2) * 10000 + x)) col = bayer(x, y) < 0.5 ? C.cloudLit : C.cloud;
        else if (!above) col = lowness > 0.5 ? C.cloudTop : C.cloudDark;
        else if (bayer(x, y) < 0.25 * (1 - lowness)) col = C.cloudDark;
        s.set(x, y, col);
      }
    }
  }

  // ------------------------------------------------------------------ Zamalek
  function building(s, x, base, w, h, body, lit, win, r, winRate, litSide) {
    s.rect(x, base - h, w, h, body);
    if (litSide) s.rect(x + w - 1, base - h, 1, h, lit);
    for (let y = base - h + 2; y < base - 1; y += 3)
      for (let i = x + 1; i < x + w - 1; i += 2) if (r() < winRate) s.set(i, y, win);
    if (r() < 0.25) s.rect(x + Math.floor(w / 2) - 1, base - h - 2, 2, 2, body); // roof box
    if (r() < 0.15) s.rect(x + 1, base - h - 3, 1, 3, body);                       // antenna
  }

  function minaret(s, x, base, h, col, lit) {
    s.rect(x, base - h, 3, h, col);
    s.rect(x + 2, base - h, 1, h, lit);
    s.rect(x - 1, base - Math.round(h * 0.6), 5, 1, col);
    s.rect(x - 1, base - Math.round(h * 0.85), 5, 1, col);
    s.rect(x + 1, base - h - 3, 1, 3, col);
  }

  function paintZamalek(s, L, r) {
    const W = L.W, P = L.P;
    const farBase = P - 9;
    // Far city on the east bank, fading into the haze.
    for (let x = -4; x < W;) {
      const w = 5 + Math.floor(r() * 9), h = 6 + Math.floor(r() * 18);
      building(s, x, farBase + 2, w, h, C.far, C.farWin, C.farWin, r, 0.08, false);
      if (r() < 0.06) minaret(s, x + w, farBase + 2, 16 + Math.floor(r() * 8), C.far, C.farWin);
      x += w + (r() < 0.2 ? 2 : 0);
    }
    for (let y = farBase - 30; y < farBase + 2; y++) for (let x = 0; x < W; x++) s.blend(x, y, C.haze, 0.25 * (1 - (farBase + 2 - y) / 32));
    // The Nile, glinting.
    s.rect(0, farBase + 2, W, P + 4 - farBase - 2, C.nile);
    for (let y = farBase + 2; y < P + 4; y++)
      for (let x = 0; x < W; x++) {
        if ((y - farBase) % 3 === 0 && r() < 0.08) s.set(x, y, C.nileDark);
        const nearSun = Math.abs(x - L.sunX) < L.sunR * 0.9;
        if (r() < (nearSun ? 0.35 : 0.03)) { s.set(x, y, C.glint); if (nearSun) s.set(x + 1, y, C.glint); }
      }
    // Gezira island (mid layer) in clusters, leaving gaps for the river.
    const towerX = Math.round(W * 0.31);
    for (let x = 0; x < W;) {
      const cluster = 20 + Math.floor(r() * 50);
      const gap = 10 + Math.floor(r() * 26);
      for (let cx = x; cx < Math.min(W, x + cluster);) {
        const w = 4 + Math.floor(r() * 7), h = 5 + Math.floor(r() * 14);
        if (Math.abs(cx - towerX) > 8) building(s, cx, P + 4, w, h, C.mid, C.midLit, C.midWin, r, 0.12, true);
        else s.rect(cx, P - 2, w, 6, C.mid);
        if (r() < 0.2) { // trees along the bank
          s.circle(cx + 2, P - 1, 2.5, C.near);
        }
        cx += w;
      }
      x += cluster + gap;
    }
    paintCairoTower(s, L, towerX);
    // Near buildings at the edges, dark against the sunset.
    for (const side of [0, 1]) {
      let x = side ? W - 40 - Math.floor(r() * 20) : -2;
      const end = side ? W : 30 + Math.floor(r() * 20);
      while (x < end) {
        const w = 8 + Math.floor(r() * 10), h = 14 + Math.floor(r() * 24);
        building(s, x, P + 4, w, h, C.near, C.nearLit, C.nearWin, r, 0.18, side === 0);
        x += w;
      }
    }
  }

  function paintCairoTower(s, L, x) {
    const base = L.P + 2;
    const top = Math.round(L.P * 0.36);
    const H = base - top;
    const mastH = Math.round(H * 0.17);
    const deckY = top + mastH + 4;           // centre of the observation deck
    const crownBottom = deckY + Math.round(H * 0.16);
    // Shaft wrapped in a diamond lattice.
    for (let y = crownBottom; y < base; y++) {
      const t = (y - crownBottom) / (base - crownBottom);
      const hw = Math.round(2 + t * 1.5);
      for (let i = -hw; i <= hw; i++) {
        const px = x + i;
        const lattice = ((px - y) & 3) === 0 || ((px + y) & 3) === 0;
        let col = i > 0 ? C.towerLit : C.towerMid;
        if (i === -hw) col = C.towerDark;
        if (lattice) col = i > 0 ? C.towerPale : C.towerDark;
        s.set(px, y, col);
      }
    }
    // Lotus crown: petals opening outward at the top of the shaft.
    for (let y = deckY + 3; y < crownBottom; y++) {
      const t = 1 - (y - (deckY + 3)) / (crownBottom - deckY - 3);
      const hw = Math.round(2 + t * t * 6);
      for (let i = -hw; i <= hw; i++) {
        let col = i > 0 ? C.towerLit : C.towerMid;
        if (Math.abs(i) === hw || (i % 3 === 0 && t < 0.8)) col = i > 0 ? C.towerPale : C.towerDark;
        s.set(x + i, y, col);
      }
    }
    // Round observation deck with a ring of lit windows.
    s.ellipse(x + 0.5, deckY + 0.5, 8, 3, C.towerMid);
    s.rect(x - 7, deckY - 1, 15, 3, C.towerMid);
    s.rect(x + 1, deckY - 1, 7, 3, C.towerLit);
    for (let i = -6; i <= 7; i += 2) s.set(x + i, deckY, C.deckWin);
    s.rect(x - 5, deckY - 3, 11, 1, C.towerMid);
    s.rect(x - 4, deckY - 4, 9, 1, C.towerDark);
    // Banded mast with a red light.
    for (let y = top; y < deckY - 4; y++) {
      const band = Math.floor((y - top) / 2) % 2 === 0 ? C.red : C.white;
      s.set(x, y, band); s.set(x + 1, y, band === C.white ? C.towerPale : C.red);
    }
    s.set(x, top - 1, C.red); s.set(x + 1, top - 1, C.red);
    s.blend(x - 1, top - 1, C.red, 0.5); s.blend(x + 2, top - 1, C.red, 0.5); s.blend(x, top - 2, C.red, 0.5);
  }

  // ------------------------------------------------------------------ Giza
  function pyramid(s, cx, base, half, h, cap, litRight) {
    for (let y = 0; y < h; y++) {
      const hw = Math.round((half * y) / h);
      const yy = base - h + y;
      for (let i = -hw; i <= hw; i++) {
        let col;
        const lit = litRight ? i > 0 : i < 0;
        if (lit) col = (y % 3 === 0 && bayer(cx + i, yy) < 0.5) ? C.pyrLit2 : C.pyrLit; // the face toward the sun
        else col = (y % 3 === 0 && bayer(cx + i, yy) < 0.5) ? C.pyrShade2 : C.pyrShade;
        if (cap && y < h * 0.12) col = lit ? C.pyrCap : C.pyrLit2;
        s.set(cx + i, yy, col);
      }
    }
  }

  function palm(s, x, base, h) {
    for (let y = 0; y < h; y++) s.set(x + Math.round(Math.sin(y / h * 1.5) * 1.5), base - y, C.palm);
    const tx = x + 1, ty = base - h;
    for (const [dx, dy] of [[-5, 2], [-4, -1], [0, -3], [4, -1], [5, 2], [-2, 3], [3, 3]]) s.line(tx, ty, tx + dx, ty + dy, C.palmLeaf);
  }

  function paintGiza(s, L, r) {
    const W = L.W, P = L.P;
    // The sun sits to the left over the desert for this view.
    const plateau = P - 12;
    for (let y = plateau; y < P + 4; y++)
      for (let x = 0; x < W; x++) {
        const t = (y - plateau) / (P + 4 - plateau);
        s.set(x, y, bayer(x, y) < t ? C.sandDark : C.sandFar);
      }
    const u = Math.min(W / 480, 1.6);
    // Back to front: Menkaure (small), Khafre (on higher ground, with its cap), Khufu.
    const pyr = [[0.5, 1, 20, 21, false], [0.36, -1, 40, 43, true], [0.2, 2, 44, 45, false]];
    for (const [fxp, dy, half, h, cap] of pyr) {
      const cx = Math.round(W * fxp);
      pyramid(s, cx, plateau + dy, Math.round(half * u), Math.round(h * u), cap, cx < L.sunX);
    }
    // Desert haze at the foot.
    for (let y = plateau - 6; y < plateau + 3; y++) for (let x = 0; x < W; x++) s.blend(x, y, C.sand, 0.25);
    // The low city of Giza in front, with palms and a minaret.
    for (let x = -2; x < W;) {
      const w = 5 + Math.floor(r() * 9), h = 3 + Math.floor(r() * 9);
      building(s, x, P + 4, w, h, C.mid, C.midLit, C.midWin, r, 0.1, true);
      if (r() < 0.12) palm(s, x + 2, P + 4 - h, 6 + Math.floor(r() * 6));
      if (r() < 0.05) minaret(s, x + w, P + 4, 18 + Math.floor(r() * 6), C.mid, C.midLit);
      x += w;
    }
    for (let i = 0; i < W / 40; i++) palm(s, Math.floor(r() * W), P + 2, 8 + Math.floor(r() * 6));
  }

  // ------------------------------------------------------------------ rooftop
  function paintRooftop(s, L, r) {
    const { W, H, F, G, P, R } = L;
    // Roof floor.
    for (let y = G; y < H; y++)
      for (let x = 0; x < W; x++) {
        let col = C.floor;
        if (y === G) col = C.floorLit;
        else if (y === G + 1) col = bayer(x, y) < 0.5 ? C.floorLit : C.floor;
        else if (y > F) col = bayer(x, y) < Math.min(1, (y - F) / 10) ? C.floorDeep : C.floorDark;
        if (y > G + 1 && y <= F && (y - G) % 6 === 0) col = C.floorLine;
        s.set(x, y, col);
      }
    for (let x = 0; x < W; x += 16 + Math.floor(r() * 10)) for (let y = G + 2; y < F; y++) if ((y - G) % 6) s.set(x + Math.round((y - G) * 0.6), y, C.floorLine);
    for (let i = 0; i < W / 30; i++) { // cracks
      let x = Math.floor(r() * W), y = G + 2 + Math.floor(r() * (F - G - 3));
      for (let k = 0; k < 5; k++) { s.set(x, y, C.floorDark); x += r() < 0.5 ? 1 : -1; y += r() < 0.5 ? 1 : 0; }
    }
    // Parapet wall with coping and stains.
    s.rect(0, P, W, G - P, C.wall);
    s.rect(0, P, W, 2, C.wallLit);
    s.rect(0, P + 2, W, 1, C.wallShadow);
    for (let y = G - 3; y < G; y++) for (let x = 0; x < W; x++) s.blend(x, y, C.wallDark, 0.5 + (y - (G - 3)) * 0.2);
    for (let i = 0; i < W / 25; i++) {
      const x = Math.floor(r() * W), len = 2 + Math.floor(r() * 6);
      for (let k = 0; k < len; k++) s.set(x + (k % 2), P + 3 + k, C.stain);
    }
    // Metal railing.
    for (let x = 2; x < W; x += 8) { s.rect(x, R, 1, P - R, C.rail); s.set(x + 1, R + 1, C.railLit); }
    s.rect(0, R, W, 1, C.rail); s.rect(0, R - 1, W, 1, C.railLit);
    s.rect(0, R + 4, W, 1, C.rail);
  }

  function paintTank(s, L) {
    const x = L.tankX, half = L.tankHalf, base = L.tankBase, top = L.tankTop;
    const standTop = top + 20;
    for (const lx of [x - half + 2, x + half - 3]) { s.rect(lx, standTop, 2, base - standTop, C.tankDark); s.set(lx + 1, standTop, C.tankLit); }
    s.line(x - half + 3, standTop + 2, x + half - 3, base - 2, C.tankDark);
    s.line(x + half - 3, standTop + 2, x - half + 3, base - 2, C.tankDark);
    s.rect(x - half, standTop, half * 2, 2, C.tankDark);
    // Cylinder.
    s.rect(x - half + 1, top + 1, half * 2 - 2, 19, C.tank);
    for (let y = top + 1; y < top + 20; y++) {
      for (let i = 0; i < 4; i++) s.blend(x + half - 2 - i, y, C.tankLit, 1 - i * 0.28);
      s.set(x - half + 1, y, C.tankDark);
    }
    for (const by of [top + 6, top + 13]) s.rect(x - half + 1, by, half * 2 - 2, 1, C.tankBand);
    s.ellipse(x, top + 1, half - 1, 2, C.tankBand);
    s.rect(x - 3, top - 2, 6, 2, C.tankDark);
    s.rect(x - half + 1, top + 19, half * 2 - 2, 1, C.tankDark);
    // Pipe down to the roof.
    s.rect(x + half - 6, top + 20, 1, base - top - 20, C.tankDark);
  }

  function paintDish(s, cx, cy, poleTo) {
    s.rect(cx, cy + 2, 1, poleTo - cy - 2, C.dishDark);
    s.ellipse(cx - 1, cy - 2, 6, 6, C.dishShade);
    s.ellipse(cx - 2, cy - 3, 5, 5, C.dish);
    s.line(cx - 2, cy - 3, cx + 4, cy - 7, C.dishDark);
    s.rect(cx + 4, cy - 8, 2, 2, C.dishDark);
    s.rect(cx - 2, cy + 3, 5, 1, C.dishDark);
  }

  function paintLaundryLine(s, L) {
    for (const x of [L.lineX1, L.lineX2]) {
      s.rect(x, L.lineY - 2, 1, L.G + 4 - L.lineY + 2, C.pole);
      s.set(x + 1, L.lineY - 2, C.poleLit);
      s.rect(x - 1, L.lineY - 2, 3, 1, C.pole);
    }
    for (let x = L.lineX1; x <= L.lineX2; x++) s.set(x, lineSag(L, x), C.line);
  }

  // The pigeon tower (gheya).
  function paintGheya(s, L) {
    const { TX, towerBase, coopBottom, coopTop, frameTop, mastTop } = L;
    const ch = L.coopHalf;
    // Stilts under the coop.
    for (const px of [TX - ch + 1, TX - 3, TX + 2, TX + ch - 2]) { s.rect(px, coopBottom, 2, towerBase - coopBottom, C.woodDark); s.set(px + 1, coopBottom, C.wood); }
    s.line(TX - ch + 2, towerBase - 1, TX - 3, coopBottom + 1, C.woodDark);
    s.line(TX + ch - 2, towerBase - 1, TX + 3, coopBottom + 1, C.woodDark);
    // Coop with slatted walls.
    for (let y = coopTop; y < coopBottom; y++) {
      const slat = (y - coopTop) % 3;
      for (let x = TX - ch; x <= TX + ch; x++) {
        let col = slat === 0 ? C.woodDark : slat === 1 ? C.woodLit : C.wood;
        if (x > TX + ch - 5 && slat !== 0) col = C.woodLit;
        s.set(x, y, col);
      }
    }
    for (const x of [TX - ch, TX, TX + ch]) s.rect(x, coopTop, 1, coopBottom - coopTop, C.woodDeep);
    s.rect(TX - ch - 2, coopTop - 1, ch * 2 + 5, 2, C.woodDeep);
    s.rect(TX - ch - 2, coopTop - 2, ch * 2 + 5, 1, C.woodLit);
    s.rect(TX - ch - 1, coopBottom, ch * 2 + 3, 1, C.woodDeep);
    // Door with a latch.
    s.rect(TX - 14, coopBottom - 17, 10, 16, C.woodDeep);
    s.rect(TX - 13, coopBottom - 16, 8, 15, C.woodDark);
    s.rect(TX - 13, coopBottom - 9, 8, 1, C.woodDeep);
    s.set(TX - 6, coopBottom - 8, C.woodLit);
    // Pigeon holes: small arches with a landing board.
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 4; i++) {
        const hx = TX + 2 + i * 5, hy = coopTop + 5 + row * 10;
        s.rect(hx, hy, 3, 4, C.hole); s.set(hx + 1, hy - 1, C.hole);
        s.rect(hx - 1, hy + 4, 5, 1, C.woodLit);
      }
    // Upper frame narrowing to the top, with cross bracing.
    const hb = L.frameHalfBottom, ht = L.frameHalfTop;
    s.line(TX - hb, coopTop - 2, TX - ht, frameTop, C.woodDeep);
    s.line(TX - hb + 1, coopTop - 2, TX - ht + 1, frameTop, C.wood);
    s.line(TX - hb + 2, coopTop - 2, TX - ht + 2, frameTop, C.woodDark);
    s.line(TX + hb, coopTop - 2, TX + ht, frameTop, C.woodLit);
    s.line(TX + hb - 1, coopTop - 2, TX + ht - 1, frameTop, C.wood);
    s.line(TX + hb - 2, coopTop - 2, TX + ht - 2, frameTop, C.woodDark);
    const sections = 4;
    for (let k = 0; k < sections; k++) {
      const y0 = Math.round(coopTop - 2 - (coopTop - 2 - frameTop) * (k / sections));
      const y1 = Math.round(coopTop - 2 - (coopTop - 2 - frameTop) * ((k + 1) / sections));
      const h0 = Math.round(L.frameHalf(y0)), h1 = Math.round(L.frameHalf(y1));
      s.line(TX - h0, y0, TX + h1, y1, C.woodDark);
      s.line(TX + h0, y0, TX - h1, y1, C.woodDark);
      s.rect(TX - h1, y1, h1 * 2 + 1, 1, C.wood);
    }
    // Perch bars sticking out on both sides.
    for (const b of L.bars) {
      s.rect(b.x0, b.y + 1, b.x1 - b.x0 + 1, 1, C.woodDark);
      s.rect(b.x0, b.y, b.x1 - b.x0 + 1, 1, C.woodLit);
      s.set(b.x0, b.y + 2, C.woodDeep); s.set(b.x1, b.y + 2, C.woodDeep);
    }
    // Ladder up the side.
    const lx = TX - ch - 5;
    s.rect(lx, coopTop - 2, 1, towerBase - coopTop + 2, C.woodDark);
    s.rect(lx + 4, coopTop - 2, 1, towerBase - coopTop + 2, C.woodDark);
    for (let y = coopTop; y < towerBase; y += 4) s.rect(lx, y, 5, 1, C.wood);
    // Mast (the flag is drawn each frame so it can flutter).
    s.rect(TX, mastTop, 1, frameTop - mastTop + 1, C.woodDeep);
    s.set(TX + 1, mastTop + 3, C.woodLit);
    s.rect(TX - 1, mastTop - 1, 3, 1, C.woodDark);
  }

  // ------------------------------------------------------------------ paint everything once
  function paint(ctx, L, rooftop) {
    const s = new Surface(L.W, L.H);
    const r = rng(rooftop === 'giza' ? 4242 : 1969);
    L.sunX = Math.round(L.W * (rooftop === 'giza' ? 0.6 : 0.53));
    paintSky(s, L);
    paintStars(s, L, r);
    paintSun(s, L);
    paintClouds(s, L, r);
    if (rooftop === 'giza') paintGiza(s, L, r); else paintZamalek(s, L, r);
    paintRooftop(s, L, r);
    paintTank(s, L);
    paintDish(s, L.dish1.x, L.dish1.y, L.P + 1);
    paintDish(s, L.dish2.x, L.dish2.y, L.G + 6);
    paintLaundryLine(s, L);
    paintGheya(s, L);
    ctx.putImageData(new ImageData(s.data, L.W, L.H), 0, 0);
  }

  window.Scene = { PIX, layout, paint, lineSag, rng, colors: C, hex };
})();
