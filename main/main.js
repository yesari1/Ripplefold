'use strict';
/*
 * Ripplefold — main process.
 *
 * GERİ ALINABİLİRLİK İLKESİ
 *  - Hiçbir dosya taşınmaz, kopyalanmaz ya da yeniden düzenlenmez. Damla sistemi, gerçek Masaüstü
 *    klasörünü olduğu gibi gösterir.
 *  - Açıkken yalnızca Windows masaüstü simgelerinin görünümü gizlenir (Windows ayarı değiştirilmez,
 *    sadece o pencere görünmez yapılır). Kapatınca / çıkınca / kaldırınca simgeler geri gösterilir.
 *  - Önceki durum durum.json'a yazılır. Uygulama çökse bile bir bekçi (watchdog) süreci simgeleri geri getirir;
 *    bir sonraki açılışta da kontrol edilir.
 */
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, protocol, screen, crashReporter } = require('electron');
try { crashReporter.start({ uploadToServer: false }); } catch { /* */ } // crash dumps stay local, in %APPDATA%\\Ripplefold\\Crashpad
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const W = require('./winapi');
const FS = require('./fsbridge');
const SH = require('./shell');

const isWin = process.platform === 'win32';
const AUTOSTART_NAME = 'Ripplefold';
const OLD_AUTOSTART = 'SuMasaustu';

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('com.yesari1.ripplefold');
// Ürün adındaki Türkçe harfler HTTP başlığında (User-Agent) sorun çıkarır: ASCII'ye çevir
app.userAgentFallback = app.userAgentFallback.replace(/[^\x20-\x7E]/g, c => ({ 'ü': 'u', 'Ü': 'U' }[c] || ''));

protocol.registerSchemesAsPrivileged([{ scheme: 'suicon', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

/* ---------- durum ---------- */
const statePath = () => path.join(app.getPath('userData'), 'state.json');
const DEF = { enabled: true, autostart: true, mode: 'desktop', iconsHiddenByUs: false, iconsPrevVisible: true };
let S = Object.assign({}, DEF);
function loadState() {
  try { S = Object.assign({}, DEF, JSON.parse(fs.readFileSync(statePath(), 'utf8').replace(/^﻿/, ''))); } catch { S = Object.assign({}, DEF); }
  S.mode = 'desktop'; // the normal-window mode was removed in 0.4.0
}
function saveState() {
  try { fs.mkdirSync(path.dirname(statePath()), { recursive: true }); fs.writeFileSync(statePath(), JSON.stringify(S, null, 2)); } catch (e) { console.error(e); }
}

/* ---------- masaüstü simgeleri ---------- */
function hideNativeIcons() {
  if (!isWin) return;
  if (!S.iconsHiddenByUs) { S.iconsPrevVisible = W.iconsVisible(); }
  if (S.iconsPrevVisible) { W.setIconsVisible(false); S.iconsHiddenByUs = true; }
  saveState();
}
function restoreNativeIcons() {
  if (!isWin) return;
  if (S.iconsHiddenByUs) {
    if (S.iconsPrevVisible) W.setIconsVisible(true);
    S.iconsHiddenByUs = false;
    saveState();
  }
}

/* Çökme bekçisi: bu süreç ölürse (çökme, görev yöneticisinden sonlandırma, kaldırma) simgeleri geri getirir. */
let watchdogStarted = false;
function startWatchdog() {
  if (!isWin || watchdogStarted) return;
  watchdogStarted = true;
  const ps1 = path.join(app.getPath('userData'), 'watchdog.ps1');
  const script = `param([int]$ParentPid)
try { Wait-Process -Id $ParentPid -ErrorAction SilentlyContinue } catch {}
Start-Sleep -Milliseconds 400
$st = Join-Path $PSScriptRoot 'state.json'
if (-not (Test-Path $st)) { exit }
$s = (Get-Content $st -Raw -Encoding UTF8) | ConvertFrom-Json
if (-not $s.iconsHiddenByUs) { exit }
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class RfWatchdog {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  public static void Restore() {
    IntPtr dv = IntPtr.Zero; IntPtr pm = FindWindow("Progman", null);
    if (pm != IntPtr.Zero) dv = FindWindowEx(pm, IntPtr.Zero, "SHELLDLL_DefView", null);
    IntPtr w = IntPtr.Zero;
    for (int i = 0; i < 200 && dv == IntPtr.Zero; i++) {
      w = FindWindowEx(IntPtr.Zero, w, "WorkerW", null); if (w == IntPtr.Zero) break;
      dv = FindWindowEx(w, IntPtr.Zero, "SHELLDLL_DefView", null);
    }
    if (dv == IntPtr.Zero) return;
    IntPtr lv = FindWindowEx(dv, IntPtr.Zero, "SysListView32", null);
    if (lv != IntPtr.Zero) ShowWindow(lv, 5);
  }
}
"@
if ($s.iconsPrevVisible) { [RfWatchdog]::Restore() }
$s.iconsHiddenByUs = $false
$s | ConvertTo-Json | Set-Content $st -Encoding UTF8
`;
  try {
    fs.writeFileSync(ps1, script);
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-ParentPid', String(process.pid)],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (e) { console.error('[watchdog]', e); }
}

/* ---------- Windows ile başlat ---------- */
function applyAutostart(on) {
  if (!isWin || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!on, name: AUTOSTART_NAME, path: process.execPath, args: ['--autostart'] });
}

/* ---------- pencere ---------- */
let tray = null, quitting = false, allowFront = false, guardT = 0;
/* One water window per monitor: every screen gets its own drops. */
const wins = new Map(); // display id -> { w, owner, layerOk, primary, ready }
const allWins = () => [...wins.values()].filter(e => e.ready).map(e => e.w).filter(w => w && !w.isDestroyed());
const winOf = wc => BrowserWindow.fromWebContents(wc);

/* Displays whose window could not be placed on them: left alone for the rest of this run, so a failure
   can never turn into windows appearing, jumping or disappearing in a loop. */
const failedDisplays = new Set();
const failCount = new Map(); // display id -> failed placements; retried a few times, then left alone
function placeFailed(id, ent) {
  const n = (failCount.get(id) || 0) + 1; failCount.set(id, n);
  slog('placement failed', id, 'count', n);
  if (wins.get(id) === ent) wins.delete(id); quitting = true; try { ent.w.destroy(); } catch { /* */ } quitting = false;
  if (n < 3) setTimeout(() => { if (S.enabled && !quitting) syncWindows(); }, 2000);
  else failedDisplays.add(id);
}
const primaryId = () => screen.getPrimaryDisplay().id;

function createWindow(d) {
  const desktop = S.mode === 'desktop' && isWin;
  const b = d.workArea, primary = d.id === primaryId();
  const w = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: !desktop, resizable: !desktop, movable: !desktop, minimizable: !desktop, maximizable: !desktop,
    fullscreenable: false, skipTaskbar: desktop, show: false,
    // desktop mode: transparent, so the user's own Windows wallpaper shows through under the water effect
    transparent: desktop, backgroundColor: desktop ? '#00000000' : '#04141d', hasShadow: !desktop,
    title: 'Ripplefold', icon: path.join(__dirname, '..', 'assets', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  const ent = { w, owner: 0, layerOk: false, id: d.id, primary, ready: false, lock: null, hooked: false, blocked: 0 };
  wins.set(d.id, ent);
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('render-process-gone', (_e, det) => { slog('renderer gone', d.id, det); if (!w.isDestroyed()) w.reload(); });
  w.on('close', e => { if (!quitting && desktop) e.preventDefault(); });
  // Windows kapanırken / oturum kapatılırken engel olma, simgeleri geri ver
  w.on('query-session-end', () => { quitting = true; restoreNativeIcons(); });
  w.on('session-end', () => { quitting = true; restoreNativeIcons(); });
  w.on('closed', () => {
    if (wins.get(d.id) !== ent) return;
    wins.delete(d.id);
    if (!quitting && S.enabled && !failedDisplays.has(d.id)) setTimeout(() => { if (S.enabled && !quitting) syncWindows(); }, 800);
  });
  if (desktop) {
    w.on('minimize', () => { w.restore(); });
    // back under the other apps once focus left Ripplefold entirely (not when it only moved to our other screen)
    w.on('blur', () => setTimeout(() => {
      const f = BrowserWindow.getFocusedWindow();
      if (f && [...wins.values()].some(e => e.w === f)) return;
      allowFront = false; for (const x of allWins()) W.pushToBottom(x);
    }, 120));
    // clicking the water activates the window; send it straight back under the other apps' windows
    w.on('focus', () => { if (!allowFront) { W.pushToBottom(w); setTimeout(() => { if (!w.isDestroyed() && !allowFront) W.pushToBottom(w); }, 50); } });
  } else if (primary) w.maximize();

  const attach = () => {
    ent.owner = W.attachToDesktop(w);
    ent.layerOk = !!ent.owner;
    if (ent.layerOk) hook(ent);
    else console.warn('[layer] could not attach to the desktop, running as a normal window');
  };
  w.once('ready-to-show', async () => {
    if (w.isDestroyed() || wins.get(d.id) !== ent) return;
    if (!desktop) { w.show(); ent.ready = true; return; }
    if (primary) {
      w.setBounds(d.workArea);
      w.showInactive(); attach(); ent.ready = true; broadcast();
      return;
    }
    // another monitor: place it while it is still hidden, check where it really is, show it only if right
    const ok = await placeSecondary(w, d);
    if (w.isDestroyed() || wins.get(d.id) !== ent) return;
    if (!ok) {
      placeFailed(d.id, ent);
      return;
    }
    w.showInactive();
    await new Promise(r => setTimeout(r, 150));
    if (w.isDestroyed()) return;
    // showing can trigger a DPI change: make sure it still covers its own monitor, once
    if (!(await placeSecondary(w, d))) { placeFailed(d.id, ent); return; }
    ent.lock = W.getRect(w); // where it belongs; the guard puts it back if something moves it
    // not owned by the desktop window (that is what hid it on this screen); kept at the bottom only
    ent.layerOk = true; hook(ent); W.pushToBottom(w);
    for (const ev of ['hide', 'minimize', 'show', 'restore']) w.on(ev, () => slog('event', ev, 'display', d.id, W.getRect(w)));
    w.on('hide', () => setTimeout(() => { if (!w.isDestroyed() && !quitting && S.enabled && !w.isVisible()) { w.showInactive(); W.pushToBottom(w); } }, 300));
    slog('shown on display', d.id, 'rect', W.getRect(w));
    ent.ready = true; broadcast();
  });
  w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { primary: primary ? '1' : '0' } });
}

/* Small log of how the other screens were placed: %APPDATA%\\Ripplefold\\screens.log */
let slogStarted = false;
function slog(...m) {
  try {
    const f = path.join(app.getPath('userData'), 'screens.log');
    const line = new Date().toISOString() + ' ' + m.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n';
    if (!slogStarted) { slogStarted = true; try { fs.renameSync(f, f.replace(/\.log$/, '.prev.log')); } catch { /* */ } fs.writeFileSync(f, line); } else fs.appendFileSync(f, line);
  } catch { /* */ }
}

/* Which real monitor a display is: Windows' own list (physical pixels), matched by size and by which
   side of the primary screen it is on. No DPI conversion that could point at the wrong screen. */
function monitorFor(d) {
  const mons = W.monitors();
  const pm = mons.find(m => m.primary), pd = screen.getPrimaryDisplay();
  const others = mons.filter(m => !m.primary);
  if (others.length) {
    const sw = Math.round(d.bounds.width * d.scaleFactor), sh = Math.round(d.bounds.height * d.scaleFactor);
    const sgn = v => (v > 0) - (v < 0);
    let best = null, bs = -1;
    for (const m of others) {
      let sc = 0;
      if (Math.abs(m.monitor.width - sw) <= 2 && Math.abs(m.monitor.height - sh) <= 2) sc += 4;
      if (pm) {
        if (sgn(m.monitor.x - pm.monitor.x) === sgn(d.bounds.x - pd.bounds.x)) sc += 2;
        if (sgn(m.monitor.y - pm.monitor.y) === sgn(d.bounds.y - pd.bounds.y)) sc += 1;
      }
      if (sc > bs) { bs = sc; best = m; }
    }
    if (best) return best;
  }
  const c = screen.dipToScreenPoint({ x: d.bounds.x + d.bounds.width / 2, y: d.bounds.y + d.bounds.height / 2 });
  const m = W.monitorAt(c.x, c.y);
  return m && !m.primary ? m : null;
}

/* Put a window over another monitor's work area in real pixels. Lenient: it counts as placed as soon as
   Windows says the window is on that monitor; the exact size is then fixed once more on that monitor. */
async function placeSecondary(w, d) {
  if (!isWin) { w.setBounds(d.workArea); return true; }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const mon = monitorFor(d);
  slog('display', { id: d.id, bounds: d.bounds, work: d.workArea, scale: d.scaleFactor }, 'monitor', mon && { mon: mon.monitor, work: mon.work });
  if (!mon) {
    // no native monitor info: let Electron place it and accept it if it is not on the primary screen
    for (let k = 0; k < 2 && !w.isDestroyed(); k++) { w.setBounds(d.workArea); await wait(250); }
    const cur = !w.isDestroyed() && W.monitorOf(w);
    slog('fallback setBounds ->', cur && cur.monitor);
    return !!(cur && !cur.primary);
  }
  const same = () => { const c = W.monitorOf(w); return !!(c && String(c.h) === String(mon.h)); };
  for (let k = 0; k < 3; k++) {
    if (w.isDestroyed()) return false;
    W.setRect(w, mon.work);
    await wait(300); // a DPI change of the move settles here
    if (w.isDestroyed()) return false;
    const r = W.getRect(w);
    slog('try', k, 'rect', r, 'onMonitor', same());
    if (same()) {
      if (!r || r.x !== mon.work.x || r.y !== mon.work.y || r.width !== mon.work.width || r.height !== mon.work.height) {
        W.setRect(w, mon.work); await wait(150);
        slog('size fixed', W.getRect(w));
      }
      return true;
    }
  }
  return false;
}

/* z-order hook (stay at the bottom) and, for other monitors, the position lock */
function hook(ent) {
  // The WM_WINDOWPOSCHANGING hook that used to rewrite the z-order is gone: it rewrote the move flags
  // too, which hid the windows every 1.5 s (the on/off flicker) and pushed the second screen's window
  // to (0,0). Staying at the bottom is done with plain SetWindowPos(HWND_BOTTOM) calls instead.
  ent.hooked = true;
  W.pushToBottom(ent.w);
}

const displayOf = id => screen.getAllDisplays().find(d => d.id === id) || screen.getPrimaryDisplay();
/* open a window on every monitor (the primary one first), close the ones whose monitor is gone */
function syncWindows() {
  if (!S.enabled || quitting) return;
  const all = S.mode === 'desktop' && isWin ? screen.getAllDisplays() : [screen.getPrimaryDisplay()];
  const ids = new Set(all.map(d => d.id));
  for (const [id, e] of wins) if (!ids.has(id) || (e.primary && id !== primaryId())) { wins.delete(id); quitting = true; try { e.w.destroy(); } catch { /* */ } quitting = false; }
  for (const id of [...failedDisplays]) if (!ids.has(id)) failedDisplays.delete(id);
  const pid = primaryId();
  if (!wins.has(pid)) createWindow(all.find(d => d.id === pid) || all[0]);
  for (const d of all) if (d.id !== pid && !wins.has(d.id) && !failedDisplays.has(d.id)) createWindow(d);
}

function guard() {
  if (!isWin || !S.enabled) return;
  syncWindows();
  if (S.iconsHiddenByUs && W.iconsVisible()) W.setIconsVisible(false);
  if (!allowFront) for (const x of allWins()) W.pushToBottom(x);
  const pd = screen.getPrimaryDisplay(), pe = wins.get(pd.id);
  for (const e of wins.values()) {
    if (!e.ready || e.w.isDestroyed()) continue;
    // Explorer yeniden başladıysa: yeniden bağlan
    if (S.mode === 'desktop' && e.primary && (!e.owner || !W.isAlive(e.owner) || W.ownerOf(e.w) !== e.owner)) {
      e.owner = W.attachToDesktop(e.w);
      if (e.owner && !e.layerOk) { e.layerOk = true; hook(e); }
    }
  }
  // only the primary window is ever kept in place here (as in 0.4.0); other screens are placed once
  if (pe && pe.ready && S.mode === 'desktop') {
    const b = pe.w.getBounds(), a = pd.workArea;
    if (b.x !== a.x || b.y !== a.y || b.width !== a.width || b.height !== a.height) pe.w.setBounds(a);
  }
  // a secondary window that still ended up off its place: put it back (logged, a few times a minute at most)
  for (const e of wins.values()) {
    if (e.primary || !e.ready || !e.lock || e.w.isDestroyed()) continue;
    const r = W.getRect(e.w), L = e.lock;
    if (r && (r.x !== L.x || r.y !== L.y || r.width !== L.width || r.height !== L.height)) {
      const now = Date.now();
      e.fixes = (e.fixes || []).filter(t => now - t < 60000);
      slog('display', e.id, 'window at', r, 'should be', L, 'fixes in last minute', e.fixes.length);
      if (e.fixes.length < 5) { e.fixes.push(now); if (e.w.isMinimized()) e.w.restore(); W.setRect(e.w, L); }
    }
  }
}

function enable() {
  S.enabled = true; saveState();
  hideNativeIcons();
  startWatchdog();
  syncWindows();
  for (const w of allWins()) if (!w.isVisible()) w.showInactive();
  clearInterval(guardT); guardT = setInterval(guard, 1500);
  applyAutostart(S.autostart);
  updateTray();
  broadcast();
}

function closeAllWindows() {
  const list = [...wins.values()]; wins.clear();
  for (const e of list) try { e.w.destroy(); } catch { /* */ }
}

function disable() {
  S.enabled = false; saveState();
  clearInterval(guardT);
  closeAllWindows();
  restoreNativeIcons();
  applyAutostart(false);
  updateTray();
}

function quitApp() {
  quitting = true;
  clearInterval(guardT);
  restoreNativeIcons();
  closeAllWindows();
  app.quit();
}

function bringFront() {
  if (!S.enabled) { enable(); return; }
  const ws = allWins(); if (!ws.length) return;
  allowFront = true;
  // raise every screen, but give focus only to the one under the cursor (focusing each in turn used to
  // blur the others, which sent everything straight back down: "comes and goes at once")
  const cur = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
  const fw = (wins.get(cur) || {}).w;
  for (const w of ws) W.bringFront(w, false);
  const target = fw && !fw.isDestroyed() && ws.includes(fw) ? fw : ws[0];
  target.focus();
}

function broadcast() {
  for (const w of allWins()) w.webContents.send('sys-state', sysState());
}
function sysState() {
  return { enabled: S.enabled, autostart: S.autostart, mode: S.mode, isWin, packaged: app.isPackaged, layerOk: [...wins.values()].every(e => e.layerOk), version: app.getVersion() };
}

/* ---------- tepsi simgesi ---------- */
function updateTray() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Ripplefold', enabled: false },
    { type: 'separator' },
    { label: 'Ripplefold on', type: 'checkbox', checked: S.enabled, click: m => m.checked ? enable() : disable() },
    { label: 'Bring Ripplefold to front', enabled: S.enabled, click: bringFront },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: S.autostart, enabled: app.isPackaged, click: m => { S.autostart = m.checked; saveState(); if (S.enabled) applyAutostart(S.autostart); broadcast(); } },
    { type: 'separator' },
    { label: 'Quit (back to Windows desktop)', click: quitApp }
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(S.enabled ? 'Ripplefold · on' : 'Ripplefold · off (Windows desktop)');
}
function restartWindow() {
  updateTray();
  if (!S.enabled) return;
  quitting = true; closeAllWindows(); quitting = false;
  syncWindows();
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.on('click', () => { if (S.enabled) bringFront(); else enable(); });
  updateTray();
}

/* ---------- simge ve küçük resim protokolü ---------- */
const iconCache = new Map();
async function iconPNG(kind, p) {
  const key = kind + '|' + p;
  if (iconCache.has(key)) return iconCache.get(key);
  let img = null;
  // Windows: ask the shell for the exact icon Explorer shows (shortcuts, Steam .url games, apps, drives …)
  if (isWin && kind === 'icon') {
    const r = await workerIcon(p, 96);
    if (r) { try { img = nativeImage.createFromBitmap(r.bgra, { width: r.width, height: r.height }); } catch { img = null; } }
    if (img && !img.isEmpty() && img.getSize().width < 80) img = img.resize({ width: 96, height: 96, quality: 'best' });
  }
  if ((!img || img.isEmpty()) && (isWin || process.platform === 'darwin')) {
    try { img = await nativeImage.createThumbnailFromPath(p, { width: kind === 'thumb' ? 192 : 96, height: kind === 'thumb' ? 192 : 96 }); } catch { img = null; }
  }
  if ((!img || img.isEmpty()) && kind === 'thumb' && !isWin) {
    try { img = nativeImage.createFromPath(p); if (!img.isEmpty()) img = img.resize({ width: 192 }); } catch { img = null; }
  }
  if (!img || img.isEmpty()) { try { img = await app.getFileIcon(p, { size: 'large' }); } catch { img = null; } }
  const png = img && !img.isEmpty() ? img.toPNG() : null;
  if (iconCache.size > 1500) iconCache.delete(iconCache.keys().next().value);
  iconCache.set(key, png);
  return png;
}

/* Icon worker: shell icons are extracted on a separate thread; a stuck request restarts it. */
let iw = null, iwSeq = 0, iwFail = 0;
const iwPend = new Map();
function iconWorker() {
  if (iw || iwFail > 3) return iw;
  try {
    const { Worker } = require('worker_threads');
    const file = path.join(__dirname, 'iconworker.js').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    iw = new Worker(file);
    iw.on('message', m => { const r = iwPend.get(m.id); if (r) { iwPend.delete(m.id); clearTimeout(r.t); r.res(m.buf ? { width: m.w, height: m.h, bgra: Buffer.from(m.buf.buffer || m.buf, m.buf.byteOffset || 0, m.buf.byteLength || m.buf.length) } : null); } });
    const dead = () => { iw = null; iwFail++; for (const r of iwPend.values()) { clearTimeout(r.t); r.res(undefined); } iwPend.clear(); };
    iw.on('error', e => { console.error('[icons] worker error', e); dead(); });
    iw.on('exit', () => { if (iw) dead(); });
  } catch (e) { console.error('[icons] no worker', e); iw = null; iwFail = 99; }
  return iw;
}
function workerIcon(p, size) {
  const w = iconWorker();
  if (!w) return Promise.resolve(SH.shellIcon(p, size));
  return new Promise(res => {
    const id = ++iwSeq;
    const t = setTimeout(() => { iwPend.delete(id); res(null); try { const old = iw; iw = null; old && old.terminate(); } catch { /* */ } }, 6000);
    iwPend.set(id, { res, t });
    w.postMessage({ id, p, size });
  }).then(r => r === undefined ? null : r);
}

/* ---------- IPC ---------- */
function setupIpc() {
  ipcMain.on('fs-sync', (e, op, ...args) => {
    try {
      if (!FS.SYNC[op]) throw new Error('unknown operation ' + op);
      e.returnValue = { ok: true, v: FS.SYNC[op](...args) };
    } catch (err) { e.returnValue = { ok: false, err: FS.errMsg(err), code: err && err.code }; }
  });
  ipcMain.handle('fs', async (_e, op, ...args) => {
    const win = winOf(_e.sender);
    if (op === 'foreignAt') return { ok: true, v: W.foreignAtCursor(win, allWins()) };
    if (op === 'moverPoll') {
      // while a drop is dragged by its center: is the cursor on another monitor, is the button still down?
      if (!win) return { ok: true, v: null };
      const p = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(p), e = wins.get(d.id);
      const other = !!(e && e.w !== win && !e.w.isDestroyed());
      const me = [...wins.values()].find(x => x.w === win), md = displayOf(me ? me.id : 0).workArea;
      return { ok: true, v: { other, down: W.mouseDown(), x: p.x - md.x, y: p.y - md.y } };
    }
    if (op === 'handoff') {
      // a drop dragged off its screen: give it to the window of the monitor under the release point
      const [key, sx, sy] = args;
      if (!win || typeof key !== 'string') return { ok: true, v: false };
      const p = isWin ? screen.getCursorScreenPoint() : { x: Math.round(sx), y: Math.round(sy) };
      const d = screen.getDisplayNearestPoint(p), e = wins.get(d.id);
      if (!e || e.w.isDestroyed() || e.w === win) return { ok: true, v: false };
      const b = d.workArea;
      e.w.webContents.send('adopt', key, p.x - b.x, p.y - b.y);
      return { ok: true, v: true };
    }
    if (op === 'dragOut') {
      // hand the files to a real Windows drag, so they can be dropped into Explorer, mail, browsers…
      const files = [].concat(args[0] || []).filter(p => typeof p === 'string' && fs.existsSync(p));
      if (!files.length || !win || win.isDestroyed()) return { ok: true, v: false };
      let icon = null;
      try { icon = await app.getFileIcon(files[0], { size: 'normal' }); } catch { icon = null; }
      if (!icon || icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png'));
      setImmediate(() => { try { win.webContents.startDrag({ file: files[0], files, icon }); } catch (e) { console.error('[drag]', e); } });
      return { ok: true, v: true };
    }
    try {
      if (!FS.ASYNC[op]) throw new Error('unknown operation ' + op);
      return { ok: true, v: await FS.ASYNC[op](...args) };
    } catch (err) { return { ok: false, err: FS.errMsg(err), code: err && err.code }; }
  });
  ipcMain.handle('sys', async (_e, op, arg) => {
    if (op === 'state') return sysState();
    if (op === 'disable') { setTimeout(disable, 60); return true; }
    if (op === 'quit') { setTimeout(quitApp, 60); return true; }
    if (op === 'autostart') { S.autostart = !!arg; saveState(); if (S.enabled) applyAutostart(S.autostart); updateTray(); return sysState(); }
    return null;
  });
  FS.setNotifier(p => { for (const w of allWins()) w.webContents.send('fs-changed', p); });
}

/* ---------- yaşam döngüsü ---------- */
app.on('second-instance', () => { if (!S.enabled) enable(); else bringFront(); });
app.on('window-all-closed', e => { /* tepside kalmaya devam */ });
app.on('before-quit', () => { quitting = true; restoreNativeIcons(); });
process.on('exit', () => { try { restoreNativeIcons(); } catch { /* */ } });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { restoreNativeIcons(); } catch { /* */ } process.exit(0); });
app.on('child-process-gone', (_e, det) => slog('child process gone', det));
process.on('uncaughtException', err => { console.error(err); try { slog('uncaught', String(err && err.stack || err)); } catch { /* */ } try { restoreNativeIcons(); } catch { /* */ } });

app.whenReady().then(() => {
  loadState();
  // Çökme kurtarma: önceki oturum simgeleri gizli bıraktıysa önce geri getir
  if (S.iconsHiddenByUs) restoreNativeIcons();
  // remove the autostart entry of the old 'Su Masaüstü' build, if any
  if (isWin && app.isPackaged) { try { app.setLoginItemSettings({ openAtLogin: false, name: OLD_AUTOSTART, path: process.execPath }); } catch { /* */ } }

  const auto = process.argv.includes('--autostart');
  if (!auto) S.enabled = true; // elle açmak = damla sistemini aç
  saveState();

  protocol.handle('suicon', async req => {
    if (process.env.SU_DEBUG) console.log('[suicon]', req.url);
    const u = new URL(req.url);
    const p = u.searchParams.get('p') || '';
    const png = p ? await iconPNG(u.hostname === 'thumb' ? 'thumb' : 'icon', p) : null;
    if (!png) return new Response(null, { status: 404 });
    return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=600' } });
  });
  setupIpc();
  createTray();
  screen.on('display-metrics-changed', () => guard());
  screen.on('display-added', () => setTimeout(guard, 400));
  screen.on('display-removed', () => setTimeout(guard, 400));
  if (S.enabled) enable(); else applyAutostart(false);
});
