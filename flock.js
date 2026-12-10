'use strict';
// The pigeons, the street cat, seeds, feathers, laundry and the formations.
// Sprites are built once from shapes and cached; nothing is allocated in the draw loop.
(function () {
  // ================================================================== sprite builder
  function Grid(w, h) {
    this.w = w; this.h = h;
    this.c = new Array(w * h).fill(null);
  }
  Grid.prototype.inb = function (x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; };
  Grid.prototype.set = function (x, y, col) { x = Math.round(x); y = Math.round(y); if (this.inb(x, y)) this.c[y * this.w + x] = col; };
  Grid.prototype.get = function (x, y) { return this.inb(x, y) ? this.c[y * this.w + x] : null; };
  Grid.prototype.ellipse = function (cx, cy, rx, ry, col) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) this.c[y * this.w + x] = col;
    }
  };
  Grid.prototype.poly = function (pts, colFn) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const px = x + 0.5, py = y + 0.5;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[i], b = pts[j];
        if ((a[1] > py) !== (b[1] > py) && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) this.c[y * this.w + x] = typeof colFn === 'function' ? colFn(x, y) : colFn;
    }
  };
  Grid.prototype.line = function (x0, y0, x1, y1, col) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, col);
  };
  Grid.prototype.recolor = function (fn) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = y * this.w + x;
      if (this.c[i]) { const n = fn(x, y, this.c[i]); if (n) this.c[i] = n; }
    }
  };
  Grid.prototype.outline = function (col) {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.c[y * this.w + x]) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push(y * this.w + x);
    }
    for (const i of add) this.c[i] = col;
  };
  Grid.prototype.toCanvas = function (flip) {
    const cv = document.createElement('canvas');
    cv.width = this.w; cv.height = this.h;
    const g = cv.getContext('2d');
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const col = this.c[y * this.w + x];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(flip ? this.w - 1 - x : x, y, 1, 1);
    }
    return cv;
  };

  // ================================================================== pigeons
  const BREEDS = [
    { name: 'Blue bar', w: 30, body: '#8d97a8', belly: '#a9b2c0', wing: '#9ba5b5', bar: '#353a4a', tip: '#454a5a', tail: '#7d8798', neckA: '#4fae7a', neckB: '#9a5ab8', head: '#7d879a' },
    { name: 'White', w: 14, body: '#ebe8e1', belly: '#fbfaf6', wing: '#e3e0d9', bar: '#b4b2b0', tip: '#c6c3bc', tail: '#dedad2', neckA: '#d4e6da', neckB: '#e2d6ea', head: '#f2efe9' },
    { name: 'Red checker', w: 15, body: '#a8553a', belly: '#c27052', wing: '#b4613f', bar: '#6a2e20', tip: '#572618', tail: '#8a4430', neckA: '#7aa070', neckB: '#a2689a', head: '#a05038', checker: true },
    { name: 'Black', w: 15, body: '#2c2c34', belly: '#3c3c46', wing: '#32323c', bar: '#17171d', tip: '#17171d', tail: '#24242c', neckA: '#3fbe6e', neckB: '#a04ad0', head: '#28282f' },
    { name: 'Pied', w: 15, body: '#efece6', belly: '#fbfaf6', wing: '#8d97a8', bar: '#454a5a', tip: '#353a4a', tail: '#8d97a8', neckA: '#c8dccc', neckB: '#d6c6de', head: '#efece6' },
    { name: 'Fawn', w: 11, body: '#c4a27a', belly: '#dcc19c', wing: '#cbaa82', bar: '#8a6a4a', tip: '#76583a', tail: '#b0906a', neckA: '#c0a48a', neckB: '#b89a8c', head: '#bea07a' },
  ];
  const P_OUT = '#1c1424', P_EYE = '#ff6418', P_CERE = '#f4ecdc', P_BEAK = '#4a3c3e', P_LEG = '#ec7480';
  const FLAP_ANGLES = [250, 227, 203, 180, 157, 133, 110]; // 0 = wings up, 6 = wings down
  const POSES = ['perch', 'look', 'peck', 'peck2', 'puff', 'walk', 'f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'glide', 'land'];
  const POSE = {}; POSES.forEach((p, i) => { POSE[p] = i; });

  function wingColor(br, proj, x, y, len) {
    if (proj > len - 2.6) return br.tip;
    if (br.checker) return (x + y) % 2 === 0 && proj > 1.5 ? br.bar : br.wing;
    if ((proj > 2.8 && proj < 3.8) || (proj > 4.7 && proj < 5.6)) return br.bar;
    return br.wing;
  }

  function buildPerched(br, pose) {
    const g = new Grid(17, 13);
    const peck = pose === 'peck' || pose === 'peck2';
    const puff = pose === 'puff';
    // Tail.
    g.poly(peck ? [[1.5, 5.5], [6, 6.5], [6.5, 8.6], [2, 8]] : [[1.2, 8], [6, 7], [6.5, 9.5], [1.8, 10.6]], br.tail);
    g.recolor((x, y, c) => (c === br.tail && x <= 2 ? br.bar : null)); // dark tail band
    // Body, belly, wing with bars and wingtips.
    if (puff) g.ellipse(8, 7.8, 5.4, 3.6, br.body); else g.ellipse(8, 8, 4.8, 3.1, br.body);
    g.recolor((x, y, c) => (c === br.body && y >= 9 && x >= 7 ? br.belly : null));
    const wcx = 7, wcy = puff ? 7 : 7.3, wrx = puff ? 4.1 : 3.8, wry = puff ? 2.2 : 2;
    g.ellipse(wcx, wcy, wrx, wry, br.wing);
    g.recolor((x, y, c) => {
      if (c !== br.wing) return null;
      if (x <= 4) return br.tip;
      if (br.checker) return (x + y) % 2 === 0 ? br.bar : null;
      if (x === 6 || x === 8) return y >= 7 ? br.bar : null;
      return null;
    });
    // Neck shine, head, eye, cere, beak.
    let hx = 12, hy = 3.6, nx = 11, ny = 5.5;
    if (pose === 'look') { hx = 12.5; hy = 2.8; nx = 11.4; ny = 5; }
    if (pose === 'peck') { hx = 12.5; hy = 8.1; nx = 11; ny = 6.6; }
    if (pose === 'peck2') { hx = 12.6; hy = 9; nx = 11.2; ny = 7.2; }
    if (puff) { hy = 4.3; ny = 6; }
    g.ellipse(nx, ny, 1.9, 2.3, br.neckA);
    g.recolor((x, y, c) => (c === br.neckA && (x + y) % 2 === 0 ? br.neckB : null));
    g.ellipse(hx, hy, 2.3, 2.2, br.head);
    const ex = Math.round(hx), ey = Math.round(hy - 0.6);
    g.set(ex + 1, ey, P_CERE);
    g.set(ex + 2, ey + 1, P_BEAK);
    g.outline(br === BREEDS[1] ? '#3a3040' : P_OUT);
    g.set(ex, ey, P_EYE);
    // Legs (not outlined).
    if (pose === 'walk') { g.set(6, 11, P_LEG); g.set(6, 12, P_LEG); g.set(10, 11, P_LEG); g.set(10, 12, P_LEG); g.set(11, 12, P_LEG); }
    else { g.set(7, 11, P_LEG); g.set(7, 12, P_LEG); g.set(9, 11, P_LEG); g.set(9, 12, P_LEG); g.set(10, 12, P_LEG); g.set(8, 12, P_LEG); }
    return { g, ax: 8, ay: 12 };
  }

  function buildFlight(br, angle, landing) {
    const g = new Grid(24, 23);
    const O = 1, OY = 2;
    const rad = (angle * Math.PI) / 180;
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const up = angle > 190;
    // Far wing peeks above the body when the wings are up.
    if (up) {
      const fr = ((angle + 14) * Math.PI) / 180, fdx = Math.cos(fr), fdy = Math.sin(fr), fl = 8;
      const b1 = [14 + O, 8 + OY], b2 = [10 + O, 8.4 + OY];
      g.poly([b1, b2, [b2[0] + fdx * fl, b2[1] + fdy * fl], [b1[0] + fdx * (fl - 1.5), b1[1] + fdy * (fl - 1.5)]], br.tip);
    }
    // Fanned tail: narrow at the body, wide at the end.
    const spread = landing ? 3.8 : 2.1;
    g.poly([[7.5 + O, 8.7 + OY], [7.5 + O, 10.3 + OY], [0.6 + O, 9.6 + OY + spread], [0 + O, 9.6 + OY], [0.6 + O, 9.6 + OY - spread]], br.tail);
    g.recolor((x, y, c) => (c === br.tail && x <= O ? br.bar : null));
    // Body, belly, neck, head.
    g.ellipse(10.8 + O, 9.5 + OY, 4.7, 2.7, br.body);
    g.recolor((x, y, c) => (c === br.body && y >= 10 + OY && x >= 9 + O ? br.belly : null));
    g.ellipse(14.4 + O, 8.3 + OY, 1.9, 2, br.neckA);
    g.recolor((x, y, c) => (c === br.neckA && (x + y) % 2 === 0 ? br.neckB : null));
    g.ellipse(16.3 + O, 7.4 + OY, 2.1, 2, br.head);
    // Near wing drawn at an angle so the flap is smooth (up, swept back, down).
    const len = 10;
    const B1 = [13.4 + O, 8.6 + OY], B2 = [8.2 + O, 9.2 + OY];
    const pts = [B1, B2, [B2[0] + dx * len, B2[1] + dy * len], [B1[0] + dx * (len - 1.6), B1[1] + dy * (len - 1.6)]];
    g.poly(pts, (x, y) => {
      const proj = (x + 0.5 - B2[0]) * dx + (y + 0.5 - B2[1]) * dy;
      return wingColor(br, proj, x, y, len);
    });
    g.set(18 + O, 6 + OY, P_CERE);
    g.set(19 + O, 7 + OY, P_BEAK);
    g.outline(br === BREEDS[1] ? '#3a3040' : P_OUT);
    g.set(17 + O, 6 + OY, P_EYE);
    if (landing) { g.set(10 + O, 12 + OY, P_LEG); g.set(10 + O, 13 + OY, P_LEG); g.set(12 + O, 12 + OY, P_LEG); g.set(12 + O, 13 + OY, P_LEG); }
    return { g, ax: 11 + O, ay: 9 + OY };
  }

  // sprites[breed][pose] = { r: canvas facing right, l: canvas facing left, ax, ay, w }
  let PIGEON = null;
  function buildPigeonSprites() {
    PIGEON = BREEDS.map((br) => POSES.map((pose) => {
      let s;
      if (pose[0] === 'f') s = buildFlight(br, FLAP_ANGLES[+pose[1]], false);
      else if (pose === 'glide') s = buildFlight(br, 200, false);
      else if (pose === 'land') s = buildFlight(br, 240, true);
      else s = buildPerched(br, pose);
      return { r: s.g.toCanvas(false), l: s.g.toCanvas(true), ax: s.ax, ay: s.ay, w: s.g.w };
    }));
  }

  // ================================================================== the street cat
  const CAT = { fur: '#e2883a', lit: '#f4a858', stripe: '#a4521c', belly: '#f6d09a', eye: '#a2d24a', nose: '#f08a9a', out: '#2a1814' };
  const CAT_POSES = ['walk0', 'walk1', 'walk2', 'walk3', 'creep0', 'creep1', 'pounce', 'sit0', 'sit1', 'sit2', 'bob', 'lick0', 'lick1'];
  const CPOSE = {}; CAT_POSES.forEach((p, i) => { CPOSE[p] = i; });

  function buildCat(pose) {
    const g = new Grid(26, 18);
    const Y = 3; // shift down to leave room for ears
    const stripes = (x, y, c) => (c === CAT.fur && x % 3 === 0 && y <= 8 + Y ? CAT.stripe : null);
    let legs = null;
    if (pose.startsWith('walk')) {
      const k = +pose[4];
      const tipX = [3, 2, 3, 4][k];
      g.line(5, 7 + Y, 3, 4 + Y, CAT.fur); g.line(4, 7 + Y, 2, 4 + Y, CAT.fur);
      g.line(2, 4 + Y, 2, 1 + Y, CAT.fur); g.set(tipX, 0 + Y, CAT.stripe); g.set(2, 2 + Y, CAT.stripe);
      g.ellipse(11, 8.5 + Y, 6.5, 3, CAT.fur);
      g.recolor(stripes);
      g.recolor((x, y, c) => (c === CAT.fur && y >= 10 + Y ? CAT.belly : null));
      g.ellipse(18.6, 6 + Y, 3, 2.9, CAT.fur);
      g.poly([[16, 4.5 + Y], [16.6, 1 + Y], [18.6, 3.6 + Y]], CAT.fur);
      g.poly([[19, 3.6 + Y], [20.6, 1 + Y], [21.2, 4.8 + Y]], CAT.fur);
      g.set(17, 4 + Y, CAT.stripe); g.set(20, 7 + Y, CAT.belly); g.set(21, 7 + Y, CAT.belly);
      const o = [0, 1, 0, -1][k];
      legs = [[6 + o, 11, 13], [8 - o, 11, 13], [14 - o, 11, 13], [16 + o, 11, 13]];
      g.set(20, 5 + Y, CAT.eye);
    } else if (pose.startsWith('creep')) {
      const k = +pose[5];
      g.line(5, 10 + Y, 0, 10 + Y + (k ? 1 : 0), CAT.fur); // tail low and straight
      g.ellipse(11, 10 + Y, 6.6, 2.4, CAT.fur);
      g.recolor(stripes);
      g.recolor((x, y, c) => (c === CAT.fur && y >= 11 + Y ? CAT.belly : null));
      g.ellipse(19, 9.2 + Y, 2.9, 2.6, CAT.fur);
      g.poly([[16.6, 8 + Y], [17.2, 5 + Y], [19, 7.4 + Y]], CAT.fur);
      g.poly([[19.4, 7.4 + Y], [21, 5.2 + Y], [21.4, 8.6 + Y]], CAT.fur);
      g.set(21, 10 + Y, CAT.belly); g.set(22, 10 + Y, CAT.belly);
      legs = [[6 + k, 12, 13], [8, 12, 13], [14, 12, 13], [16 - k, 12, 13]];
      g.set(20, 9 + Y, CAT.eye);
    } else if (pose === 'pounce') {
      g.line(4, 7 + Y, 0, 8 + Y, CAT.fur);
      g.ellipse(12, 7 + Y, 7.6, 2.3, CAT.fur);
      g.recolor(stripes);
      g.recolor((x, y, c) => (c === CAT.fur && y >= 8 + Y ? CAT.belly : null));
      g.ellipse(20.5, 5.5 + Y, 2.9, 2.7, CAT.fur);
      g.poly([[18.4, 4 + Y], [19, 1 + Y], [20.6, 3.4 + Y]], CAT.fur);
      g.poly([[21, 3.4 + Y], [22.6, 1.2 + Y], [23, 4.6 + Y]], CAT.fur);
      g.set(22, 4 + Y, CAT.eye); g.set(23, 6 + Y, CAT.belly);
      legs = null;
      g.outline(CAT.out);
      for (const [x, y] of [[18, 8], [19, 9], [20, 9], [17, 9], [5, 9], [4, 10], [6, 9], [3, 10]]) g.set(x, y + Y, CAT.fur);
      return { g, ax: 12, ay: 13 + Y };
    } else {
      // Sitting, seen side on: haunch, chest, front legs, wrapped tail, head looking up.
      const sw = pose === 'sit1' ? 1 : pose === 'sit2' ? 2 : 0;
      g.ellipse(9, 10 + Y, 4, 3.8, CAT.fur);
      g.recolor((x, y, c) => (c === CAT.fur && (x + y) % 4 === 0 && y < 11 + Y ? CAT.stripe : null));
      g.ellipse(13.6, 8.6 + Y, 2.8, 4.2, CAT.fur);
      g.recolor((x, y, c) => (c === CAT.fur && x >= 15 && y >= 7 + Y ? CAT.belly : null));
      const lick = pose.startsWith('lick');
      const hy = pose === 'bob' ? 5 : lick ? 4.6 : 3.8;
      g.ellipse(15.2, hy + Y, 3, 2.8, CAT.fur);
      g.poly([[12.8, hy - 1.4 + Y], [13.2, hy - 4.6 + Y], [15, hy - 2.4 + Y]], CAT.fur);
      g.poly([[15.6, hy - 2.4 + Y], [17.4, hy - 4.4 + Y], [17.8, hy - 1 + Y]], CAT.fur);
      g.set(14, hy - 2 + Y, CAT.stripe); g.set(15, hy - 2 + Y, CAT.stripe);
      g.set(17, hy + 1 + Y, CAT.belly); g.set(18, hy + Y, CAT.belly);
      // Tail wrapped around the front, tip swishing.
      g.line(5, 12 + Y, 8, 13 + Y, CAT.fur); g.line(8, 13 + Y, 15, 13 + Y, CAT.fur);
      g.set(16 + (sw === 2 ? 1 : 0), 12 + (sw === 1 ? 1 : 0) + Y, CAT.stripe);
      g.set(17, 13 - (sw === 2 ? 1 : 0) + Y, CAT.stripe);
      if (lick) {
        const up = pose === 'lick1';
        g.line(15, 9 + Y, 17, up ? 5 + Y : 6 + Y, CAT.fur); g.line(16, 9 + Y, 18, up ? 5 + Y : 6 + Y, CAT.fur);
      }
      g.outline(CAT.out);
      g.set(17, hy - (lick ? 0 : 1) + Y, CAT.eye);
      g.set(18, hy + 1 + Y, CAT.nose);
      if (lick && pose === 'lick1') g.set(18, hy + 2 + Y, CAT.nose); // tongue
      for (const x of [14, 15]) for (let y = 11; y <= 13; y++) g.set(x, y + Y, y === 13 ? CAT.belly : CAT.fur);
      if (!lick) for (const x of [16]) for (let y = 11; y <= 13; y++) g.set(x, y + Y, CAT.fur);
      g.set(14, 14 + Y, CAT.out); g.set(15, 14 + Y, CAT.out);
      return { g, ax: 12, ay: 14 + Y };
    }
    g.outline(CAT.out);
    if (legs) for (const [x, y0, y1] of legs) for (let y = y0; y <= y1; y++) g.set(x, y + Y, y === y1 ? CAT.belly : CAT.fur);
    if (legs) for (const [x] of legs) g.set(x, 14 + Y, CAT.out);
    return { g, ax: 12, ay: 14 + Y };
  }

  let CATS = null;
  function buildCatSprites() {
    CATS = CAT_POSES.map((p) => { const s = buildCat(p); return { r: s.g.toCanvas(false), l: s.g.toCanvas(true), ax: s.ax, ay: s.ay, w: s.g.w }; });
  }

  // ================================================================== state
  const MOVES = ['circle', 'figure8', 'wave', 'heart', 'vee', 'spiral', 'doublering', 'helix', 'swoop'];
  const MAX_BIRDS = 32, MAX_SEEDS = 28, MAX_FEATHERS = 16;
  let L = null;
  const birds = [];
  let occ = null;                // perch occupancy: bird index or -1
  const seeds = []; let seedsLeft = 0;
  const feathers = [];
  const fx = new Float32Array(MAX_BIRDS), fy = new Float32Array(MAX_BIRDS);
  const bag = new Int8Array(MOVES.length); let bagPos = MOVES.length;
  let soloTimer = 10, catTimer = 120;
  let dancing = false, danceStartBeat = 0, moveIdx = -1, curMove = 0, dir = 1, burst = 0;
  let demo = false, demoBeat = 0, demoEnd = null, homingUntil = 0;
  let lastBeat = 0;
  let catState = 'off';
  const cat = { x: 0, y: 0, dir: 1, t: 0, frame: 0, targetBird: -1, px0: 0, px1: 0, timer: 0, walkAcc: 0 };
  let cursorSeen = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function newBird(i) {
    const r = Math.random() * 100;
    let acc = 0, breed = 0;
    for (let k = 0; k < BREEDS.length; k++) { acc += BREEDS[k].w; if (r < acc) { breed = k; break; } }
    return {
      i, breed, spot: -1, state: 'perch', mode: '', x: 0, y: 0, vx: 0, vy: 0, facing: 1, pose: POSE.perch,
      flap: Math.random(), glide: 0, act: rand(0.5, 4), actKind: 0, actEnd: 0, actPhase: 0,
      wpx: new Float32Array(8), wpy: new Float32Array(8), wpN: 0, wpI: 0, final: false,
      launchAt: 0, locked: false, slot: i, seed: -1, groundT: 0, lpx: 0,
    };
  }

  function freeSpot(exclude) {
    let n = 0;
    for (let k = 0; k < occ.length; k++) if (occ[k] < 0 && k !== exclude) n++;
    if (!n) return -1;
    let pick = Math.floor(Math.random() * n);
    for (let k = 0; k < occ.length; k++) if (occ[k] < 0 && k !== exclude && pick-- === 0) return k;
    return -1;
  }

  function seat(b, spot) {
    const p = L.perches[spot];
    b.spot = spot; occ[spot] = b.i;
    b.state = 'perch'; b.mode = ''; b.x = p.x; b.y = p.y; b.vx = 0; b.vy = 0;
    b.facing = p.facing || 1; b.pose = POSE.perch; b.locked = false; b.act = rand(0.5, 4);
  }

  function init(layout, count) {
    L = layout;
    if (!PIGEON) buildPigeonSprites();
    if (!CATS) buildCatSprites();
    occ = new Int16Array(L.perches.length).fill(-1);
    const n = Math.min(count, L.perches.length, MAX_BIRDS);
    while (birds.length < MAX_BIRDS) birds.push(newBird(birds.length));
    birds.length = MAX_BIRDS;
    active = n;
    const order = L.perches.map((_, k) => k).sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) seat(birds[i], order[i]);
    while (seeds.length < MAX_SEEDS) seeds.push({ x: 0, y: 0, on: false });
    for (const s of seeds) s.on = false; seedsLeft = 0;
    while (feathers.length < MAX_FEATHERS) feathers.push({ x: 0, y: 0, t: 0, on: false, ph: 0, c: '#fff' });
    for (const f of feathers) f.on = false;
    dancing = false; catState = 'off';
  }
  let active = 0;

  // ================================================================== flight helpers
  function takeOff(b) {
    if (b.state === 'perch' || b.state === 'ground') { b.vy = -38; b.vx = b.facing * 18; }
    b.state = 'fly'; b.locked = false; b.glide = 0;
  }
  function skyPoint(i) { // random waypoint in the sky
    return [rand(20, L.W - 20), rand(L.skyTop + 10, L.skyBottom - 10)];
  }
  function routeTo(b, mode, pts, spot) {
    b.mode = mode; b.wpN = 0; b.wpI = 0;
    for (const p of pts) { if (b.wpN < 7) { b.wpx[b.wpN] = p[0]; b.wpy[b.wpN] = p[1]; b.wpN++; } }
    if (spot >= 0) {
      if (b.spot >= 0 && b.spot !== spot && occ[b.spot] === b.i) occ[b.spot] = -1;
      b.spot = spot; occ[spot] = b.i;
      const p = L.perches[spot];
      b.wpx[b.wpN] = p.x; b.wpy[b.wpN] = p.y - 4; b.wpN++;
      b.final = true;
    } else b.final = false;
    takeOff(b);
  }
  function goHome(b, mode, extra) {
    const spot = b.spot >= 0 && occ[b.spot] === b.i ? b.spot : freeSpot(-1);
    routeTo(b, mode || 'home', extra || [], spot);
  }

  function dropFeather(b) {
    for (const f of feathers) if (!f.on) {
      f.on = true; f.x = b.x; f.y = b.y - 5; f.t = 0; f.ph = Math.random() * 6; f.c = BREEDS[b.breed].wing; return;
    }
  }

  function startle(b, cx) {
    dropFeather(b);
    const away = b.x >= cx ? 1 : -1;
    const ns = freeSpot(b.spot);
    routeTo(b, 'startle', [[b.x + away * 30, Math.max(L.skyTop, b.y - 34)], skyPoint()], ns >= 0 ? ns : b.spot);
    b.vx = away * 45; b.vy = -55;
  }

  function steer(b, tx, ty, maxS, turn, dt) {
    const dx = tx - b.x, dy = ty - b.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const s = Math.min(maxS, b.final && b.wpI === b.wpN - 1 ? d * 2.4 + 4 : maxS);
    const k = Math.min(1, turn * dt);
    b.vx += ((dx / d) * s - b.vx) * k;
    b.vy += ((dy / d) * s - b.vy) * k;
    b.x += b.vx * dt; b.y += b.vy * dt;
    return d;
  }

  function flapPose(b, dt, rate) {
    b.flap += dt * rate;
    const ph = b.flap - Math.floor(b.flap);
    const tri = ph < 0.5 ? ph * 2 : 2 - ph * 2; // 0..1..0
    return POSE.f0 + Math.round(tri * 6);
  }

  // ================================================================== formations
  function nextMove() {
    if (demo) return (moveIdx) % MOVES.length;
    if (bagPos >= bag.length) {
      const last = bag[bag.length - 1];
      for (let i = 0; i < bag.length; i++) bag[i] = i;
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
      if (bag[0] === last) { const t = bag[0]; bag[0] = bag[1]; bag[1] = t; }
      bagPos = 0;
    }
    return bag[bagPos++];
  }

  function hash(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  function formation(beat, n) {
    const lb = beat - danceStartBeat;
    const mi = Math.floor(lb / 16);
    if (mi !== moveIdx) { moveIdx = mi; curMove = nextMove(); dir = mi % 2 === 0 ? 1 : -1; }
    const b = lb - mi * 16;                       // 0..16 within the move
    const phase = beat - Math.floor(beat);
    const pulse = 1 + 0.1 * Math.exp(-phase * 5);
    const scale = pulse + burst * 0.7;
    const top = L.skyTop, bot = L.skyBottom, mid = (top + bot) / 2, sh = bot - top;
    const W = L.W;
    const Rx = Math.min(W * 0.28, 170), Ry = sh * 0.36;
    const TWO = Math.PI * 2;
    const mv = MOVES[curMove];
    let cx = W / 2, cy = mid;
    if (mv === 'circle' || mv === 'swoop' || mv === 'helix') cx = Math.max(Rx + 12, Math.min(W - Rx - 12, L.TX));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      let x = 0, y = 0;
      switch (mv) {
        case 'circle': { const a = TWO * u + dir * TWO * b / 16; x = Rx * Math.cos(a); y = Ry * Math.sin(a); break; }
        case 'figure8': {
          const t = TWO * u + dir * TWO * b / 16, s = Math.sin(t), den = 1 + s * s, A = Math.min(W * 0.36, 230);
          x = (A * Math.cos(t)) / den; y = (A * 0.9 * s * Math.cos(t)) / den * (sh / A) * 1.6; break;
        }
        case 'wave': {
          const m = 24, wp = dir > 0 ? -0.2 + 1.4 * ((b / 8) % 1) : 1.2 - 1.4 * ((b / 8) % 1);
          const k = (u - wp) / 0.09;
          x = (m + u * (W - 2 * m)) - cx; y = sh * 0.18 - sh * 0.5 * Math.exp(-k * k) + Math.sin(TWO * (b / 4) + u * 9) * 2; break;
        }
        case 'heart': {
          const t = TWO * u + dir * TWO * b / 16, s = Math.sin(t), k = (sh * 0.46) / 16;
          x = 16 * s * s * s * k * 1.1; y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * k + sh * 0.04; break;
        }
        case 'vee': {
          const sweep = Math.sin(TWO * b / 16 * dir), heading = Math.tanh(Math.cos(TWO * b / 16) * dir * 6);
          const kmax = Math.ceil(n / 2) || 1, dy = Math.min(5, (sh * 0.42) / kmax), dx = dy * 1.9;
          const k = (i + 1) >> 1, side = i % 2 ? -1 : 1;
          x = sweep * W * 0.3 - heading * k * dx; y = side * k * dy + Math.sin(TWO * b / 4) * 3; break;
        }
        case 'spiral': {
          const g = 0.25 + 0.75 * Math.min(1, b / 16), a = dir * (u * TWO * 2 + TWO * b / 8), r = (0.12 + 0.88 * u) * g;
          x = Math.cos(a) * r * Rx * 1.25; y = Math.sin(a) * r * Ry * 1.05; break;
        }
        case 'doublering': {
          const inner = i % 2 === 0, half = Math.max(1, n / 2), uu = Math.floor(i / 2) / half;
          const a = TWO * uu + (inner ? dir : -dir) * TWO * b / 12, r = inner ? 0.5 : 1;
          x = Math.cos(a) * Rx * r; y = Math.sin(a) * Ry * r; break;
        }
        case 'helix': {
          const base = Math.min(bot, L.coopTop - 4), a = dir * TWO * b / 4 + u * TWO * 3, h = Math.max(30, base - top);
          cy = 0; x = Math.cos(a) * 26; y = base - u * h + Math.sin(TWO * b / 16) * 6; break;
        }
        case 'swoop': {
          const a = TWO * u + dir * TWO * b / 16, ry = sh * 0.28;
          const dip = (bot - ry - 4) - mid, c = dip * (0.5 - 0.5 * Math.cos(TWO * b / 8));
          x = Rx * Math.cos(a); y = ry * Math.sin(a) + c; break;
        }
      }
      const j = burst * 18 * (hash(i) - 0.5);
      let px = cx + x * scale + j, py = (mv === 'helix' ? y : cy + y * scale) + j * 0.6;
      px = Math.max(10, Math.min(W - 10, px));
      py = Math.max(top, Math.min(bot, py));
      fx[i] = px; fy[i] = py;
    }
  }

  function startDance(t, beat) {
    dancing = true; danceStartBeat = Math.floor(beat); moveIdx = -1;
    // Take off one after another, in a shuffled order.
    const order = [];
    for (let i = 0; i < active; i++) order.push(i);
    order.sort(() => Math.random() - 0.5);
    for (let k = 0; k < order.length; k++) {
      const b = birds[order[k]];
      b.slot = k; b.launchAt = t + k * 0.12; b.mode = 'form-wait'; b.locked = false;
      if (b.state === 'ground' && b.seed >= 0) b.seed = -1;
    }
    for (const s of seeds) s.on = false; seedsLeft = 0;
    if (catState !== 'off') { catState = 'dance'; cat.timer = 0; }
  }

  function stopDance(t) {
    dancing = false;
    homingUntil = t + active * 0.3 + 0.5;
    const order = [];
    for (let i = 0; i < active; i++) order.push(i);
    order.sort(() => Math.random() - 0.5);
    for (let k = 0; k < order.length; k++) { const b = birds[order[k]]; b.mode = 'home-wait'; b.launchAt = t + k * 0.3; }
    if (catState === 'dance') { catState = 'sit'; cat.timer = 3; }
  }

  // ================================================================== commands
  function throwSeeds() {
    if (dancing || !L) return;
    const a = L.seedArea;
    const cx = rand(a.x0 + 20, a.x1 - 20);
    for (const s of seeds) {
      s.on = true; s.x = Math.round(cx + (Math.random() - 0.5) * 60); s.y = Math.round(rand(a.y0, a.y1));
      s.x = Math.max(a.x0, Math.min(a.x1, s.x));
    }
    seedsLeft = seeds.length;
    let picked = 0;
    const order = [];
    for (let i = 0; i < active; i++) if (birds[i].state === 'perch') order.push(i);
    order.sort(() => Math.random() - 0.5);
    for (const i of order) {
      if (picked >= 7) break;
      const b = birds[i], s = seeds[Math.floor(Math.random() * seeds.length)];
      b.seed = -1;
      b.mode = 'seed'; b.wpN = 0; b.wpI = 0;
      b.wpx[0] = (b.x + s.x) / 2; b.wpy[0] = Math.min(b.y, s.y) - 25; b.wpN = 1;
      b.wpx[1] = s.x + rand(-6, 6); b.wpy[1] = s.y - 4; b.wpN = 2;
      b.final = true; b.landY = s.y; takeOff(b);
      picked++;
    }
  }

  function sendLap() {
    if (dancing || !L) return;
    const cx = L.TX, cy = (L.skyTop + L.skyBottom) / 2;
    const rx = Math.min(L.W * 0.3, 170), ry = (L.skyBottom - L.skyTop) * 0.36;
    let k = 0;
    for (let i = 0; i < active; i++) {
      const b = birds[i];
      if (b.state === 'fly') continue;
      const a0 = Math.atan2(b.y - cy, b.x - cx);
      const pts = [];
      for (let s = 1; s <= 6; s++) { const a = a0 - (s * Math.PI * 2) / 6; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
      b.mode = 'lap-wait'; b.launchAt = now + k * 0.15; b.lap = pts; k++;
    }
  }

  function letCatOut() {
    if (!L || catState !== 'off') return;
    cat.dir = Math.random() < 0.5 ? 1 : -1;
    cat.x = cat.dir > 0 ? -14 : L.W + 14; cat.y = L.P;
    catState = dancing ? 'walk' : 'walk'; cat.targetBird = -1; cat.timer = rand(3, 8);
  }

  // ================================================================== update
  let now = 0;
  const cur = { x: -999, y: -999, speed: 0, t: -1 };

  function setCursor(x, y, t) {
    const dt = cur.t > 0 ? Math.max(0.03, t - cur.t) : 1;
    const sp = cur.t > 0 ? Math.hypot(x - cur.x, y - cur.y) / dt : 0;
    cur.speed = sp; cur.x = x; cur.y = y; cur.t = t; cursorSeen = 0;
  }

  function update(dt, t, music) {
    now = t;
    if (!L) return;
    // Which beat source drives the flock?
    let beat, playing, drop = false;
    if (demo) {
      demoBeat += dt * 2; // built-in 120 BPM
      beat = demoBeat; playing = demoBeat < MOVES.length * 16;
      if (!playing && demoEnd) { const cb = demoEnd; demo = false; demoEnd = null; cb(); }
      if (Math.floor((demoBeat + 8) / 32) !== Math.floor((demoBeat + 8 - dt * 2) / 32)) drop = true;
    } else {
      beat = music.beat; playing = music.playing; drop = music.drop;
    }
    if (playing && !dancing) startDance(t, beat);
    if (!playing && dancing) stopDance(t);
    if (drop && dancing) burst = 1;
    burst *= Math.exp(-dt * 1.6);
    lastBeat = beat;
    if (dancing || t < homingUntil) formation(beat, active);
    const phase = beat - Math.floor(beat);
    // Every wing comes down together on the beat.
    const wing = phase < 0.8 ? 1 - phase / 0.8 : (phase - 0.8) / 0.2;
    const beatFrame = POSE.f0 + Math.round(wing * 6);

    // Cursor.
    const curFresh = cur.t > 0 && t - cur.t < 0.35;
    const fastCursor = curFresh && cur.speed > 110 && cursorSeen === 0;
    if (curFresh) cursorSeen++;

    // Calm life: now and then one bird takes a solo flight.
    if (!dancing) {
      soloTimer -= dt;
      if (soloTimer <= 0) {
        soloTimer = rand(7, 18);
        const i = Math.floor(Math.random() * active), b = birds[i];
        if (b.state === 'perch' && !b.mode) {
          const ns = freeSpot(b.spot);
          routeTo(b, 'solo', [skyPoint(), skyPoint()], ns >= 0 ? ns : b.spot);
        }
      }
      catTimer -= dt;
      if (catTimer <= 0) { catTimer = rand(180, 420); letCatOut(); }
    }

    for (let i = 0; i < active; i++) {
      const b = birds[i];
      if (b.state === 'perch') {
        if (b.mode === 'form-wait' || b.mode === 'lap-wait') {
          if (t >= b.launchAt) {
            if (b.mode === 'form-wait') { b.mode = 'form'; takeOff(b); }
            else { const lap = b.lap; b.mode = ''; goHome(b, 'lap', lap); }
          }
          continue;
        }
        if (b.mode === 'home-wait') { b.mode = ''; }
        // Startle from a close, fast cursor.
        if (fastCursor && Math.abs(cur.x - b.x) < 26 && Math.abs(cur.y - (b.y - 5)) < 22) { startle(b, cur.x); continue; }
        perchLife(b, dt);
        continue;
      }
      if (b.state === 'ground') { groundLife(b, dt, fastCursor); continue; }

      // ---- flying
      if (b.mode === 'form-wait') b.mode = 'form';
      if (b.mode === 'home-wait' && t >= b.launchAt) goHome(b, 'home');
      if (b.mode === 'form' || b.mode === 'home-wait') {
        const tx = fx[b.slot], ty = fy[b.slot];
        const ox = b.x;
        if (!b.locked) {
          const d = steer(b, tx, ty, 160, 4.5, dt);
          if (d < 6) b.locked = true;
        } else {
          const k = Math.min(1, dt * 7);
          b.x += (tx - b.x) * k; b.y += (ty - b.y) * k;
          b.vx = (b.x - ox) / Math.max(dt, 0.001);
        }
        if (b.vx > 8) b.facing = 1; else if (b.vx < -8) b.facing = -1;
        b.pose = b.locked ? beatFrame : flapPose(b, dt, 4);
        continue;
      }
      // Waypoint flight (solo, startle, lap, seeds, home).
      const last = b.wpI === b.wpN - 1;
      const tx = b.wpx[b.wpI], ty = b.wpy[b.wpI];
      const maxS = b.mode === 'startle' ? 85 : b.mode === 'home' ? 75 : 62;
      // Flyers swerve away from the cursor.
      if (curFresh) {
        const dx = b.x - cur.x, dy = b.y - cur.y, d = Math.hypot(dx, dy);
        if (d < 30 && d > 0.1) { b.vx += (dx / d) * 260 * dt; b.vy += (dy / d) * 260 * dt; }
      }
      const d = steer(b, tx, ty, maxS, last ? 4 : 2.6, dt);
      if (b.vx > 6) b.facing = 1; else if (b.vx < -6) b.facing = -1;
      if (!last && d < 12) b.wpI++;
      if (last && b.final) {
        if (d < 7) { const k = Math.min(1, dt * 7); b.x += (tx - b.x) * k; b.y += (ty - b.y) * k; }
        if (d < 1.4) { land(b); continue; }
      }
      if (last && d < 18) { b.pose = POSE.land; continue; }
      // Calm flight: glide now and then when level or sinking.
      if (b.glide > 0) { b.glide -= dt; b.pose = POSE.glide; continue; }
      if (b.vy > -6 && Math.random() < dt * 0.6) { b.glide = rand(0.35, 0.9); b.pose = POSE.glide; continue; }
      b.pose = flapPose(b, dt, 3.6);
    }

    updateFeathers(dt);
    updateCat(dt, t, beat, phase);
  }

  function land(b) {
    if (b.mode === 'seed') {
      b.state = 'ground'; b.y = b.landY; b.vx = 0; b.vy = 0; b.pose = POSE.perch; b.seed = -1; b.groundT = 0; b.mode = 'ground';
      return;
    }
    const p = L.perches[b.spot];
    b.state = 'perch'; b.mode = ''; b.x = p.x; b.y = p.y; b.vx = 0; b.vy = 0; b.pose = POSE.perch; b.act = rand(0.6, 3);
    if (p.facing) b.facing = Math.random() < 0.7 ? p.facing : -p.facing;
  }

  // Head bobs, pecks, puffs and shuffles.
  function perchLife(b, dt) {
    b.act -= dt;
    if (b.actEnd > 0) {
      b.actEnd -= dt; b.actPhase += dt;
      if (b.actKind === 1) b.pose = (Math.floor(b.actPhase * 6) % 2) ? POSE.peck : POSE.peck2;
      else if (b.actKind === 2) b.pose = POSE.puff;
      else if (b.actKind === 3) b.pose = POSE.look;
      if (b.actEnd <= 0) b.pose = POSE.perch;
      return;
    }
    if (b.act > 0) return;
    b.act = rand(1.2, 6);
    const r = Math.random();
    b.actPhase = 0;
    if (r < 0.3) { b.actKind = 3; b.actEnd = rand(0.3, 0.9); }                       // look around / bob
    else if (r < 0.5) { b.actKind = 1; b.actEnd = rand(0.5, 1.2); }                  // peck
    else if (r < 0.62) { b.actKind = 2; b.actEnd = rand(1.5, 3.5); }                 // puff up
    else if (r < 0.85) { b.facing = -b.facing; }                                      // turn
    else { const p = L.perches[b.spot]; b.x = p.x + (Math.random() < 0.5 ? -1 : 1); b.act = 0.4; } // shuffle
    if (Math.random() < 0.3 && b.spot >= 0) b.x = L.perches[b.spot].x;
  }

  function groundLife(b, dt, fastCursor) {
    if (fastCursor && Math.abs(cur.x - b.x) < 26 && Math.abs(cur.y - b.y) < 22) { b.state = 'fly'; startle(b, cur.x); return; }
    if (seedsLeft <= 0) { b.mode = ''; goHome(b, 'home', [[b.x, b.y - 30]]); return; }
    if (b.seed < 0 || !seeds[b.seed].on) {
      let best = -1, bd = 1e9;
      for (let k = 0; k < seeds.length; k++) if (seeds[k].on) { const d = Math.abs(seeds[k].x - b.x) + Math.abs(seeds[k].y - b.y) * 2; if (d < bd) { bd = d; best = k; } }
      b.seed = best; b.groundT = 0;
      if (best < 0) return;
    }
    const s = seeds[b.seed];
    const dx = s.x - (b.x + b.facing * 5), dy = s.y - b.y;
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1) {
      b.facing = s.x >= b.x ? 1 : -1;
      const d = Math.hypot(dx, dy) || 1;
      b.x += (dx / d) * 14 * dt; b.y += (dy / d) * 10 * dt;
      b.groundT += dt;
      b.pose = Math.floor(b.groundT * 8) % 2 ? POSE.walk : POSE.perch;
    } else {
      b.groundT += dt;
      b.pose = Math.floor(b.groundT * 7) % 2 ? POSE.peck : POSE.peck2;
      if (b.groundT > 0.7) { s.on = false; seedsLeft--; b.seed = -1; b.groundT = 0; }
    }
  }

  function updateFeathers(dt) {
    for (const f of feathers) {
      if (!f.on) continue;
      f.t += dt;
      if (f.y < L.G + 4) { f.y += 7 * dt; f.x += Math.sin(f.t * 3 + f.ph) * 9 * dt; }
      if (f.t > 9) f.on = false;
    }
  }

  // ================================================================== the cat
  function updateCat(dt, t, beat, phase) {
    if (catState === 'off') return;
    cat.t += dt;
    const speed = catState === 'creep' ? 6 : 15;
    if (catState === 'walk' || catState === 'leave' || catState === 'creep') {
      cat.x += cat.dir * speed * dt;
      cat.walkAcc += dt * (catState === 'creep' ? 3 : 7);
      cat.frame = Math.floor(cat.walkAcc) % (catState === 'creep' ? 2 : 4);
      if ((cat.dir > 0 && cat.x > L.W + 16) || (cat.dir < 0 && cat.x < -16)) { catState = 'off'; return; }
    }
    if (catState === 'walk') {
      if (dancing && cat.x > 20 && cat.x < L.W - 20) { catState = 'dance'; return; }
      // Look for pigeons on the railing ahead.
      let target = -1, best = 1e9;
      for (let i = 0; i < active; i++) {
        const b = birds[i];
        if (b.state !== 'perch' || L.perches[b.spot].kind !== 'rail') continue;
        const ahead = (b.x - cat.x) * cat.dir;
        if (ahead > 14 && ahead < 90 && ahead < best) { best = ahead; target = i; }
      }
      if (target >= 0 && Math.random() < 0.7) { catState = 'creep'; cat.targetBird = target; return; }
      cat.timer -= dt;
      if (cat.timer <= 0 && cat.x > 30 && cat.x < L.W - 30) { catState = 'sit'; cat.timer = rand(3, 6); }
    } else if (catState === 'creep') {
      const b = birds[cat.targetBird];
      if (!b || b.state !== 'perch' || L.perches[b.spot].kind !== 'rail') { catState = 'walk'; cat.timer = rand(4, 8); return; }
      if ((b.x - cat.x) * cat.dir < 16) { catState = 'pounce'; cat.px0 = cat.x; cat.px1 = b.x; cat.timer = 0; }
    } else if (catState === 'pounce') {
      cat.timer += dt;
      const k = Math.min(1, cat.timer / 0.45);
      cat.x = cat.px0 + (cat.px1 - cat.px0) * k;
      cat.y = L.P - Math.sin(k * Math.PI) * 9;
      if (cat.timer > 0.05 && cat.timer - dt <= 0.05) {
        // Miss! Everyone nearby scatters.
        for (let i = 0; i < active; i++) { const b = birds[i]; if (b.state === 'perch' && Math.abs(b.x - cat.px1) < 34 && Math.abs(b.y - L.R) < 4) startle(b, cat.px0); }
      }
      if (k >= 1) { cat.y = L.P; catState = 'lick'; cat.timer = rand(3.5, 5.5); }
    } else if (catState === 'lick') {
      cat.timer -= dt; cat.frame = Math.floor(cat.t * 3) % 2;
      if (cat.timer <= 0) { catState = 'sit'; cat.timer = rand(1.5, 3); }
    } else if (catState === 'sit') {
      cat.timer -= dt; cat.frame = Math.floor(cat.t * 2) % 3;
      if (dancing) { catState = 'dance'; return; }
      if (cat.timer <= 0) { catState = 'leave'; }
    } else if (catState === 'dance') {
      cat.frame = phase < 0.3 ? 1 : 0;
      if (!dancing) { catState = 'sit'; cat.timer = 3; }
    }
  }

  // ================================================================== draw
  function drawSprite(ctx, s, x, y, facing) {
    const cv = facing < 0 ? s.l : s.r;
    const ax = facing < 0 ? s.w - 1 - s.ax : s.ax;
    ctx.drawImage(cv, Math.round(x - ax), Math.round(y - s.ay));
  }

  function drawLaundry(ctx, t) {
    for (const c of L.clothes) {
      const top = window.Scene.lineSag(L, c.x + c.w / 2) + 1;
      const sway = Math.sin(t * 1.3 + c.phase) * 1.3;
      ctx.fillStyle = c.color;
      for (let j = 0; j < c.h; j++) {
        const off = Math.round((sway * j) / c.h);
        let x0 = c.x, w = c.w;
        if (c.kind === 'shirt' && j > 2) { x0 += 2; w -= 4; }
        if (c.kind === 'sock' && j === c.h - 1) w += 1;
        ctx.fillRect(x0 + off, top + j, w, 1);
      }
      ctx.fillStyle = 'rgba(40,20,40,0.28)';
      const off = Math.round(sway);
      ctx.fillRect(c.x + c.w - 1 + (c.kind === 'shirt' ? -2 : 0) + off, top + Math.floor(c.h / 2), 1, Math.ceil(c.h / 2));
      ctx.fillStyle = '#3a2a30';
      ctx.fillRect(c.x, top - 1, 1, 2); ctx.fillRect(c.x + c.w - 1, top - 1, 1, 2);
    }
  }

  function drawFlag(ctx, t) {
    for (let i = 0; i < 7; i++) {
      const dy = Math.round(Math.sin(t * 5 - i * 0.9) * 0.8 * (i / 6));
      ctx.fillStyle = '#d8302a';
      ctx.fillRect(L.TX + 1 + i, L.mastTop + 1 + dy, 1, 4);
      ctx.fillStyle = '#ff6a4a';
      ctx.fillRect(L.TX + 1 + i, L.mastTop + 1 + dy, 1, 1);
    }
  }

  function draw(ctx, t) {
    if (!L) return;
    ctx.clearRect(0, 0, L.W, L.H);
    drawLaundry(ctx, t);
    drawFlag(ctx, t);
    // Seeds.
    for (const s of seeds) if (s.on) { ctx.fillStyle = '#f0d27e'; ctx.fillRect(s.x, s.y, 1, 1); ctx.fillStyle = '#7c5050'; ctx.fillRect(s.x, s.y + 1, 1, 1); }
    // Feathers.
    for (const f of feathers) if (f.on) { ctx.globalAlpha = f.t > 7 ? Math.max(0, (9 - f.t) / 2) : 1; ctx.fillStyle = f.c; ctx.fillRect(Math.round(f.x), Math.round(f.y), 2, 1); ctx.fillStyle = '#f4f0ea'; ctx.fillRect(Math.round(f.x) + 1, Math.round(f.y) - 1, 1, 1); ctx.globalAlpha = 1; }
    // Perched and walking birds, then the cat, then flyers on top.
    for (let i = 0; i < active; i++) { const b = birds[i]; if (b.state !== 'fly') drawSprite(ctx, PIGEON[b.breed][b.pose], b.x, b.y, b.facing); }
    if (catState !== 'off') {
      let p;
      switch (catState) {
        case 'walk': case 'leave': p = CPOSE['walk' + cat.frame]; break;
        case 'creep': p = CPOSE['creep' + cat.frame]; break;
        case 'pounce': p = CPOSE.pounce; break;
        case 'lick': p = CPOSE['lick' + cat.frame]; break;
        case 'dance': p = cat.frame ? CPOSE.bob : CPOSE.sit0; break;
        default: p = CPOSE['sit' + cat.frame];
      }
      drawSprite(ctx, CATS[p], cat.x, cat.y, cat.dir);
    }
    for (let i = 0; i < active; i++) { const b = birds[i]; if (b.state === 'fly') drawSprite(ctx, PIGEON[b.breed][b.pose], b.x, b.y, b.facing); }
  }

  // What frame rate does the scene need right now?
  function activity() {
    if (dancing) return 'dance';
    for (let i = 0; i < active; i++) if (birds[i].state !== 'perch' || birds[i].mode) return 'flying';
    if (catState !== 'off') return 'flying';
    for (const f of feathers) if (f.on && f.y < L.G + 4) return 'flying';
    return 'calm';
  }

  window.Flock = {
    init, update, draw, setCursor, activity,
    seeds: throwSeeds, lap: sendLap, cat: letCatOut,
    startDemo(onEnd) { demo = true; demoBeat = 0; demoEnd = onEnd; moveIdx = -1; danceStartBeat = 0; },
    stopDemo() { demo = false; demoEnd = null; },
    get demo() { return demo; },
    get dancing() { return dancing; },
    get move() { return MOVES[curMove]; },
    _sprites() { return { pigeon: PIGEON, cat: CATS }; },
    _debug: { birds, get L() { return L; }, MOVES, setMove(i) { curMove = i; }, forceCat(state, x) { catState = state; cat.x = x; cat.y = L.P; cat.dir = 1; cat.timer = 99; } },
  };
})();
