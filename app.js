'use strict';
// The rooftop page: sizes the canvases, runs the frame loop at a capped rate,
// and connects the flock to the main process and the music.
(function () {
  const bg = document.getElementById('bg');
  const fg = document.getElementById('fg');
  const bgx = bg.getContext('2d', { alpha: false });
  const fgx = fg.getContext('2d');
  const PIX = window.Scene.PIX;
  const bridge = window.hamam || { on() {}, send() {} };

  let display = null;
  let settings = { music: true, rooftop: 'zamalek', pigeons: 16, batterySaver: 'battery' };
  let power = { asleep: false, saver: false };
  let L = null;
  let timer = null;
  let frames = 0;
  let lastT = 0;
  let wantMusic = false;

  // Frame-rate caps: calm, flying, formations (normal / battery saver).
  const FPS = { calm: [10, 6], flying: [24, 15], dance: [30, 20] };

  function build() {
    if (!display || display.width < 50 || display.height < 50) return; // wait for a real size
    L = window.Scene.layout(display.width, display.height, display.floorY);
    for (const c of [bg, fg]) {
      c.width = L.W; c.height = L.H;
      c.style.width = L.W * PIX + 'px'; c.style.height = L.H * PIX + 'px';
    }
    fgx.imageSmoothingEnabled = false;
    window.Scene.paint(bgx, L, settings.rooftop);
    window.Flock.init(L, settings.pigeons);
    schedule(0);
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = null;
    if (power.asleep || document.hidden || !L) return;
    timer = setTimeout(frame, ms);
  }

  function frame() {
    timer = null;
    const t = performance.now() / 1000;
    const dt = lastT ? Math.min(0.1, t - lastT) : 1 / 30;
    lastT = t;
    const m = window.Music.update(t);
    window.Flock.update(dt, t, m);
    window.Flock.draw(fgx, t);
    frames++;
    const mode = window.Flock.activity();
    const fps = FPS[mode][power.saver ? 1 : 0];
    const spent = performance.now() / 1000 - t;
    schedule(Math.max(1, 1000 / fps - spent * 1000));
  }

  function wake() {
    if (power.asleep || document.hidden) {
      clearTimeout(timer); timer = null;
      window.Music.suspend(true);
    } else {
      window.Music.suspend(false);
      lastT = 0;
      if (!timer) schedule(0);
    }
  }

  // Heartbeat for the watchdog in the main process.
  setInterval(() => {
    bridge.send('heartbeat', { frames, sleeping: power.asleep || document.hidden, mode: L ? window.Flock.activity() : 'starting' });
  }, 2000);

  document.addEventListener('visibilitychange', wake);
  window.addEventListener('resize', () => {
    if (!L && display) build();
  });

  bridge.on('init', (d) => {
    display = d.display; settings = d.settings; power = d.power;
    build();
    wake();
  });
  bridge.on('display', (d) => {
    if (display && d.width === display.width && d.height === display.height && d.floorY === display.floorY) return;
    display = d; build();
  });
  bridge.on('settings', (s) => {
    const repaint = s.rooftop !== settings.rooftop || s.pigeons !== settings.pigeons;
    settings = s;
    if (repaint) build();
  });
  bridge.on('power', (p) => { power = p; wake(); });
  bridge.on('cursor', (c) => { if (L) window.Flock.setCursor(c.x / PIX, c.y / PIX, performance.now() / 1000); });
  bridge.on('command', (c) => {
    switch (c.cmd) {
      case 'seeds': window.Flock.seeds(); break;
      case 'lap': window.Flock.lap(); break;
      case 'cat': window.Flock.cat(); break;
      case 'demo-start': window.Flock.startDemo(() => bridge.send('demo-ended')); break;
      case 'demo-stop': window.Flock.stopDemo(); break;
    }
    if (!timer) schedule(0);
  });
  bridge.on('music-control', (c) => {
    wantMusic = c.action === 'start';
    if (wantMusic) window.Music.start(); else window.Music.stop();
  });

  // Exposed for testing in a plain browser.
  window.HamamPage = { build, frame, setDisplay(d, s) { display = d; if (s) settings = Object.assign(settings, s); build(); }, get L() { return L; } };
})();
