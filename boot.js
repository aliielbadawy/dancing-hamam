'use strict';
// Hamam loader. Picks the newest working copy of the code:
//   - the version built into the app bundle (always works), or
//   - an update copied into userData/code by the updater in main.js.
// If an update fails to start, it is marked bad and the built-in version runs instead.

const { app } = require('electron');
const path = require('path');
const fs = require('fs');

const BUILTIN_DIR = __dirname;
const USER_DATA = app.getPath('userData');
const CODE_DIR = path.join(USER_DATA, 'code');
const STATE_FILE = path.join(USER_DATA, 'boot-state.json');
const KEY_FILES = ['main.js', 'preload.js', 'index.html', 'scene.js', 'flock.js', 'music.js', 'app.js', 'package.json'];

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function writeJson(file, data) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } catch (e) { /* ignore */ }
}
function versionOf(dir) {
  const pkg = readJson(path.join(dir, 'package.json'));
  return pkg && typeof pkg.version === 'string' ? pkg.version : null;
}
function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}
function keyFilesPresent(dir) {
  return KEY_FILES.every((f) => fs.existsSync(path.join(dir, f)));
}

const state = readJson(STATE_FILE) || {};
const builtinVersion = versionOf(BUILTIN_DIR) || '0.0.0';
const updateVersion = versionOf(CODE_DIR);

// A start that never confirmed (no heartbeat from the page) counts as a failure.
if (state.pending && state.pending === updateVersion) {
  state.bad = state.bad || [];
  if (!state.bad.includes(state.pending)) state.bad.push(state.pending);
  delete state.pending;
  writeJson(STATE_FILE, state);
}

let codeDir = BUILTIN_DIR;
if (
  updateVersion &&
  compareVersions(updateVersion, builtinVersion) > 0 &&
  !(state.bad || []).includes(updateVersion) &&
  keyFilesPresent(CODE_DIR)
) {
  codeDir = CODE_DIR;
}

global.hamamBoot = {
  builtinDir: BUILTIN_DIR,
  codeDir,
  builtinVersion,
  runningVersion: versionOf(codeDir) || builtinVersion,
  compareVersions,
  keyFiles: KEY_FILES,
  // Called by main.js once the page has drawn and sent a heartbeat.
  confirmStarted() {
    const s = readJson(STATE_FILE) || {};
    if (s.pending) { delete s.pending; writeJson(STATE_FILE, s); }
  },
  // Lets a fresh update be tried even if an older copy with the same number was bad.
  clearBad(version) {
    const s = readJson(STATE_FILE) || {};
    if (s.bad) { s.bad = s.bad.filter((v) => v !== version); writeJson(STATE_FILE, s); }
  },
};

if (codeDir !== BUILTIN_DIR) {
  writeJson(STATE_FILE, Object.assign({}, state, { pending: updateVersion }));
}

try {
  require(path.join(codeDir, 'main.js'));
} catch (err) {
  console.error('[hamam] update failed to load, using built-in version', err);
  if (codeDir !== BUILTIN_DIR) {
    const s = readJson(STATE_FILE) || {};
    s.bad = s.bad || [];
    if (!s.bad.includes(updateVersion)) s.bad.push(updateVersion);
    delete s.pending;
    writeJson(STATE_FILE, s);
    global.hamamBoot.codeDir = BUILTIN_DIR;
    global.hamamBoot.runningVersion = builtinVersion;
    require(path.join(BUILTIN_DIR, 'main.js'));
  } else {
    throw err;
  }
}
