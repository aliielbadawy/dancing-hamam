'use strict';
// Hamam main process: the wallpaper window, tray menu, settings, music permission,
// watchdog, CPU log and the self-updater. Built for Intel (x64) Macs.

const {
  app, BrowserWindow, Tray, Menu, nativeImage, screen, powerMonitor, ipcMain,
  session, desktopCapturer, systemPreferences, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const boot = global.hamamBoot || {
  builtinDir: __dirname, codeDir: __dirname, runningVersion: require('./package.json').version,
  compareVersions: () => 0, keyFiles: [], confirmStarted() {}, clearBad() {},
};
const CODE_DIR = __dirname;
const APP_NAME = 'hamam';

// ---------------------------------------------------------------- Intel Mac tuning
// MacBook Pros with Intel chips often have two GPUs. Ask Chromium to stay on the
// integrated one so a wallpaper never wakes the power-hungry discrete GPU.
app.commandLine.appendSwitch('force_low_power_gpu');
// Keep timers running at our own (low) rate while the window is at desktop level.
app.commandLine.appendSwitch('disable-renderer-backgrounding');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

// ---------------------------------------------------------------- settings
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = {
  music: true,
  rooftop: 'zamalek',
  pigeons: 16,
  batterySaver: 'battery', // 'battery' | 'always' | 'never'
  permissionAsked: false,
  permissionDenied: false,
};
let settings = Object.assign({}, DEFAULTS);
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch (e) { /* first run */ }
function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------- state
let win = null;
let tray = null;
let musicStatus = 'off'; // listening | quiet | off | no-permission | starting
let demoOn = false;
let asleep = false;
let lastHeartbeat = Date.now();
let lastFrames = -1;
let lastFramesChange = Date.now();
let pageMode = 'calm';
let captureRetries = 0;
let retryTimer = null;
let confirmed = false;

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

// ---------------------------------------------------------------- the wallpaper window
function displayInfo() {
  const d = screen.getPrimaryDisplay();
  const b = d.bounds;
  const wa = d.workArea;
  // The roof floor starts where the Dock does. If the Dock is on the side or hidden,
  // keep a small margin at the bottom instead.
  let floor = wa.y + wa.height - b.y;
  if (floor > b.height - 8) floor = b.height - 24;
  return { width: b.width, height: b.height, floorY: floor, scale: d.scaleFactor };
}

function placeWindow() {
  if (!win) return;
  const b = screen.getPrimaryDisplay().bounds;
  win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
  send('display', displayInfo());
}

function createWindow() {
  const b = screen.getPrimaryDisplay().bounds;
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    type: 'desktop',
    frame: false,
    show: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    hasShadow: false,
    skipTaskbar: true,
    enableLargerThanScreen: true,
    backgroundColor: '#e8697a',
    webPreferences: {
      preload: path.join(CODE_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(CODE_DIR, 'index.html'));

  win.once('ready-to-show', () => { win.showInactive(); });
  win.webContents.on('did-finish-load', () => {
    send('init', { display: displayInfo(), settings: publicSettings(), power: powerState(), version: boot.runningVersion });
    if (settings.music) startMusic('load');
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    log('renderer gone: ' + details.reason);
    setTimeout(() => reloadPage('crash'), 1000);
  });
  win.webContents.on('unresponsive', () => reloadPage('unresponsive'));
  win.on('show', () => send('power', powerState()));
  win.on('hide', () => send('power', powerState()));
  // Nothing in the page should ever navigate or open windows.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function reloadPage(reason) {
  log('reload: ' + reason);
  lastHeartbeat = Date.now();
  lastFramesChange = Date.now();
  if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
  else createWindow();
}

function publicSettings() {
  return { music: settings.music, rooftop: settings.rooftop, pigeons: settings.pigeons, batterySaver: settings.batterySaver };
}

// ---------------------------------------------------------------- power and sleep
let screenLocked = false;
let systemSuspended = false;
let onBattery = false;

function powerState() {
  const hidden = !win || win.isDestroyed() || !win.isVisible();
  asleep = screenLocked || systemSuspended || hidden;
  const saver = settings.batterySaver === 'always' || (settings.batterySaver === 'battery' && onBattery);
  return { asleep, saver };
}
function pushPower() { send('power', powerState()); }

function setupPower() {
  onBattery = powerMonitor.isOnBatteryPower ? powerMonitor.isOnBatteryPower() : powerMonitor.onBatteryPower;
  powerMonitor.on('lock-screen', () => { screenLocked = true; pushPower(); });
  powerMonitor.on('unlock-screen', () => { screenLocked = false; pushPower(); placeWindow(); });
  powerMonitor.on('suspend', () => { systemSuspended = true; pushPower(); });
  powerMonitor.on('resume', () => { systemSuspended = false; pushPower(); placeWindow(); });
  powerMonitor.on('on-battery', () => { onBattery = true; pushPower(); });
  powerMonitor.on('on-ac', () => { onBattery = false; pushPower(); });
  // The display sleeping shows up as the screen being locked or the idle state.
  setInterval(() => {
    const idle = powerMonitor.getSystemIdleState(120);
    const locked = idle === 'locked';
    if (locked !== screenLocked) { screenLocked = locked; pushPower(); }
  }, 15000);
}

// ---------------------------------------------------------------- cursor
// The page can't see the mouse, so send the cursor a few times a second, only when it moves.
let lastCursor = { x: -1, y: -1 };
function setupCursor() {
  setInterval(() => {
    if (asleep || !win) return;
    const p = screen.getCursorScreenPoint();
    if (p.x === lastCursor.x && p.y === lastCursor.y) return;
    lastCursor = p;
    const b = win.getBounds();
    send('cursor', { x: p.x - b.x, y: p.y - b.y, t: Date.now() });
  }, 120);
}

// ---------------------------------------------------------------- music permission and capture
function screenPermission() {
  try { return systemPreferences.getMediaAccessStatus('screen'); } catch (e) { return 'unknown'; }
}

function setMusicStatus(s) {
  if (musicStatus === s) return;
  musicStatus = s;
  buildTray();
}

function startMusic(why) {
  clearTimeout(retryTimer);
  if (!settings.music) { setMusicStatus('off'); send('music-control', { action: 'stop' }); return; }
  const perm = screenPermission();
  if (perm === 'granted') {
    if (settings.permissionDenied) { settings.permissionDenied = false; saveSettings(); }
  } else if (settings.permissionAsked || settings.permissionDenied) {
    // Ask only once. After a "no", wait for the user to turn it on in System Settings.
    if (!settings.permissionDenied) { settings.permissionDenied = true; saveSettings(); }
    setMusicStatus('no-permission');
    send('music-control', { action: 'stop' });
    return;
  }
  setMusicStatus('starting');
  send('music-control', { action: 'start', reason: why });
}

function setupCapture() {
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    let answered = false;
    const answer = (value) => { if (!answered) { answered = true; callback(value); } };
    // If nothing answers in 8 seconds, give up quietly and stay calm.
    const timer = setTimeout(() => { log('capture handler timed out'); answer(null); }, 8000);
    if (!settings.permissionAsked) { settings.permissionAsked = true; saveSettings(); }
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then((sources) => {
        clearTimeout(timer);
        if (!sources || !sources.length) { answer(null); return; }
        answer({ video: sources[0], audio: 'loopback' });
      })
      .catch((err) => { clearTimeout(timer); log('getSources failed: ' + err.message); answer(null); });
  });

  ipcMain.on('capture-result', (_e, r) => {
    if (!r || typeof r !== 'object') return;
    if (r.ok) {
      captureRetries = 0;
      setMusicStatus('quiet');
      return;
    }
    const perm = screenPermission();
    log('capture failed: ' + r.name + ' ' + r.message + ' (permission ' + perm + ')');
    if (perm !== 'granted' && (r.name === 'NotAllowedError' || perm === 'denied')) {
      settings.permissionDenied = true; saveSettings();
      setMusicStatus('no-permission');
      return;
    }
    // Not a denial: retry at most 3 times with growing waits.
    if (captureRetries < 3 && settings.music) {
      const wait = [3000, 10000, 30000][captureRetries++];
      setMusicStatus('starting');
      retryTimer = setTimeout(() => startMusic('retry'), wait);
    } else {
      setMusicStatus('quiet');
    }
  });

  ipcMain.on('music-status', (_e, s) => {
    if (!settings.music) return;
    if (s === 'listening' || s === 'quiet') setMusicStatus(s);
  });
}

function openPrivacySettings() {
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
}

// ---------------------------------------------------------------- tray
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(CODE_DIR, 'trayTemplate.png'));
  if (!img.isEmpty()) img.setTemplateImage(true);
  return img;
}

function statusLabel() {
  switch (musicStatus) {
    case 'listening': return 'Music: listening';
    case 'quiet': return 'Music: quiet';
    case 'starting': return 'Music: starting…';
    case 'no-permission': return 'Music: no permission';
    default: return 'Music: off';
  }
}

function buildTray() {
  if (!tray) return;
  const set = (k, v) => () => { settings[k] = v; saveSettings(); send('settings', publicSettings()); buildTray(); };
  const items = [{ label: statusLabel(), enabled: false }];
  if (musicStatus === 'no-permission') {
    items.push({ label: 'Allow in Screen & System Audio Recording…', click: openPrivacySettings });
    items.push({
      label: 'I turned it on, restart Hamam',
      click: () => { settings.permissionDenied = false; saveSettings(); app.relaunch(); app.exit(0); },
    });
  }
  items.push(
    { type: 'separator' },
    {
      label: 'Fly to my music', type: 'checkbox', checked: settings.music,
      click: (mi) => { settings.music = mi.checked; saveSettings(); send('settings', publicSettings()); startMusic('toggle'); },
    },
    {
      label: 'Demo flight', type: 'checkbox', checked: demoOn,
      click: (mi) => { demoOn = mi.checked; send('command', { cmd: demoOn ? 'demo-start' : 'demo-stop' }); },
    },
    { type: 'separator' },
    {
      label: 'Rooftop',
      submenu: [
        { label: 'Zamalek (Cairo Tower)', type: 'radio', checked: settings.rooftop === 'zamalek', click: set('rooftop', 'zamalek') },
        { label: 'Giza (the Pyramids)', type: 'radio', checked: settings.rooftop === 'giza', click: set('rooftop', 'giza') },
      ],
    },
    { label: 'Throw seeds', click: () => send('command', { cmd: 'seeds' }) },
    { label: 'Send them for a lap', click: () => send('command', { cmd: 'lap' }) },
    { label: 'Let the cat out', click: () => send('command', { cmd: 'cat' }) },
    {
      label: 'How many pigeons',
      submenu: [8, 16, 24, 32].map((n) => ({ label: String(n), type: 'radio', checked: settings.pigeons === n, click: set('pigeons', n) })),
    },
    { type: 'separator' },
    {
      label: 'Battery saver',
      submenu: [
        { label: 'On battery', type: 'radio', checked: settings.batterySaver === 'battery', click: () => { set('batterySaver', 'battery')(); pushPower(); } },
        { label: 'Always', type: 'radio', checked: settings.batterySaver === 'always', click: () => { set('batterySaver', 'always')(); pushPower(); } },
        { label: 'Never', type: 'radio', checked: settings.batterySaver === 'never', click: () => { set('batterySaver', 'never')(); pushPower(); } },
      ],
    },
    {
      label: 'Start at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (mi) => { app.setLoginItemSettings({ openAtLogin: mi.checked }); },
    },
    { type: 'separator' },
    { label: 'Version ' + boot.runningVersion + ' (Intel)', enabled: false },
    { label: 'Open CPU log', click: () => shell.openPath(CPU_LOG) },
    { label: 'Quit', click: () => app.quit() },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Hamam');
  buildTray();
}

// ---------------------------------------------------------------- watchdog
function setupWatchdog() {
  ipcMain.on('heartbeat', (_e, hb) => {
    lastHeartbeat = Date.now();
    if (!hb || typeof hb !== 'object') return;
    if (typeof hb.frames === 'number' && hb.frames !== lastFrames) { lastFrames = hb.frames; lastFramesChange = Date.now(); }
    if (hb.sleeping) lastFramesChange = Date.now();
    if (typeof hb.mode === 'string') pageMode = hb.mode;
    if (!confirmed && hb.frames > 0) { confirmed = true; boot.confirmStarted(); }
  });
  ipcMain.on('demo-ended', () => { demoOn = false; buildTray(); });
  setInterval(() => {
    if (asleep) { lastHeartbeat = Date.now(); lastFramesChange = Date.now(); return; }
    const now = Date.now();
    if (now - lastHeartbeat > 20000 || now - lastFramesChange > 20000) reloadPage('watchdog');
  }, 5000);
}

// ---------------------------------------------------------------- CPU log
const CPU_LOG = path.join(app.getPath('userData'), 'cpu-log.txt');
const EVENT_LOG = path.join(app.getPath('userData'), 'hamam-log.txt');
function appendCapped(file, line, maxLines) {
  try {
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (e) { /* new */ }
    lines.push(line);
    if (lines.length > maxLines) lines = lines.slice(lines.length - maxLines);
    fs.writeFileSync(file, lines.join('\n') + '\n');
  } catch (e) { /* ignore */ }
}
function log(msg) { appendCapped(EVENT_LOG, new Date().toISOString() + ' ' + msg, 300); }

function setupCpuLog() {
  setInterval(() => {
    let total = 0;
    for (const m of app.getAppMetrics()) total += (m.cpu && m.cpu.percentCPUUsage) || 0;
    // percentCPUUsage is per core; divide by core count for "share of the whole Mac".
    const cores = os.cpus().length || 1;
    appendCapped(
      CPU_LOG,
      new Date().toISOString() + ' cpu=' + total.toFixed(1) + '% (' + (total / cores).toFixed(2) + '% of ' + cores +
        ' cores) mode=' + (asleep ? 'asleep' : pageMode) + ' battery=' + (onBattery ? 'yes' : 'no'),
      500,
    );
  }, 60000);
}

// ---------------------------------------------------------------- updates from the source folder
const SOURCE_DIR = path.join(app.getPath('desktop'), APP_NAME);
const USER_CODE = path.join(app.getPath('userData'), 'code');
const COPY_EXT = new Set(['.js', '.html', '.json', '.png']);

function checkForUpdate() {
  try {
    const pkgFile = path.join(SOURCE_DIR, 'package.json');
    if (!fs.existsSync(pkgFile)) return;
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    if (pkg.name !== require(path.join(CODE_DIR, 'package.json')).name) return;
    if (boot.compareVersions(pkg.version, boot.runningVersion) <= 0) return;

    const tmp = path.join(app.getPath('userData'), 'code-incoming');
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const f of fs.readdirSync(SOURCE_DIR)) {
      const src = path.join(SOURCE_DIR, f);
      if (!fs.statSync(src).isFile()) continue;
      if (!COPY_EXT.has(path.extname(f).toLowerCase())) continue;
      if (f === 'package-lock.json') continue;
      fs.copyFileSync(src, path.join(tmp, f));
    }
    // Check the key files before swapping anything in.
    for (const f of boot.keyFiles) {
      if (!fs.existsSync(path.join(tmp, f))) { log('update ' + pkg.version + ' missing ' + f); return; }
    }
    JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8'));
    fs.rmSync(USER_CODE, { recursive: true, force: true });
    fs.renameSync(tmp, USER_CODE);
    boot.clearBad(pkg.version);
    log('installed update ' + pkg.version + ', relaunching');
    app.relaunch();
    app.exit(0);
  } catch (e) {
    log('update check failed: ' + e.message);
  }
}

// ---------------------------------------------------------------- start
app.on('second-instance', () => { /* already running: nothing to show */ });
app.on('window-all-closed', (e) => e.preventDefault && e.preventDefault());

app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  Menu.setApplicationMenu(null);
  setupPower();
  setupCapture();
  createWindow();
  createTray();
  setupCursor();
  setupWatchdog();
  setupCpuLog();
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
  setTimeout(checkForUpdate, 20000);
  setInterval(checkForUpdate, 5 * 60 * 1000);
  log('started version ' + boot.runningVersion + ' from ' + CODE_DIR + ' on ' + process.arch);
});
