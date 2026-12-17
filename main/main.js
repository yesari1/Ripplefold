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
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, protocol, screen } = require('electron');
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
const wins = new Map(); // display id -> { w, owner, layerOk }
const allWins = () => [...wins.values()].map(e => e.w).filter(w => w && !w.isDestroyed());
const winOf = wc => BrowserWindow.fromWebContents(wc);

function createWindow(d) {
  const desktop = S.mode === 'desktop' && isWin;
  const b = d.workArea, primary = d.id === screen.getPrimaryDisplay().id;
  const w = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: !desktop, resizable: !desktop, movable: !desktop, minimizable: !desktop, maximizable: !desktop,
    fullscreenable: false, skipTaskbar: desktop, show: false,
    // desktop mode: transparent, so the user's own Windows wallpaper shows through under the water effect
    transparent: desktop, backgroundColor: desktop ? '#00000000' : '#04141d', hasShadow: !desktop,
    title: 'Ripplefold', icon: path.join(__dirname, '..', 'assets', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  const ent = { w, owner: 0, layerOk: false, id: d.id };
  wins.set(d.id, ent);
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('render-process-gone', () => { if (!w.isDestroyed()) w.reload(); });
  w.on('close', e => { if (!quitting && desktop) e.preventDefault(); });
  // Windows kapanırken / oturum kapatılırken engel olma, simgeleri geri ver
  w.on('query-session-end', () => { quitting = true; restoreNativeIcons(); });
  w.on('session-end', () => { quitting = true; restoreNativeIcons(); });
  w.on('closed', () => {
    if (wins.get(d.id) !== ent) return;
    wins.delete(d.id);
    if (!quitting && S.enabled) setTimeout(() => { if (S.enabled && !quitting) syncWindows(); }, 800);
  });
  if (desktop) {
    w.on('minimize', () => { w.restore(); });
    w.on('blur', () => { allowFront = false; for (const x of allWins()) W.pushToBottom(x); });
  } else if (primary) w.maximize();

  w.once('ready-to-show', () => {
    if (w.isDestroyed() || wins.get(d.id) !== ent) return;
    if (desktop) {
      w.showInactive();
      placeOn(w, d, null);
      ent.owner = W.attachToDesktop(w);
      ent.layerOk = !!ent.owner;
      if (ent.layerOk) W.keepAtBottom(w, () => allowFront);
      else console.warn('[layer] could not attach to the desktop, running as a normal window');
      broadcast();
    } else w.show();
  });
  w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { primary: primary ? '1' : '0' } });
}

/* Put a water window over its monitor's work area.
   With monitors at different scale settings, the first setBounds across the boundary lands with the
   wrong scale; Electron settles on the second one. Corrections are only made when the window is really
   on the wrong monitor or clearly the wrong size, and never more than a few times a minute, so the
   window can't bounce between screens. */
function onRightPlace(w, d) {
  const b = w.getBounds(), a = d.workArea;
  if (screen.getDisplayMatching(b).id !== d.id) return false;
  return Math.abs(b.x - a.x) <= 4 && Math.abs(b.y - a.y) <= 4 && Math.abs(b.width - a.width) <= 8 && Math.abs(b.height - a.height) <= 8;
}
function placeOn(w, d, ent) {
  if (w.isDestroyed() || onRightPlace(w, d)) return;
  const now = Date.now();
  if (ent) {
    ent.fixes = (ent.fixes || []).filter(t => now - t < 60000);
    if (ent.fixes.length >= 3) return;
    ent.fixes.push(now);
  }
  w.setBounds(d.workArea);
  setTimeout(() => { if (!w.isDestroyed() && !onRightPlace(w, d)) w.setBounds(d.workArea); }, 120);
}
const displayOf = id => screen.getAllDisplays().find(d => d.id === id) || screen.getPrimaryDisplay();
/* open a window on every monitor, close the ones whose monitor is gone */
function syncWindows() {
  if (!S.enabled || quitting) return;
  const ds = S.mode === 'desktop' && isWin ? screen.getAllDisplays() : [screen.getPrimaryDisplay()];
  const ids = new Set(ds.map(d => d.id));
  for (const [id, e] of wins) if (!ids.has(id)) { wins.delete(id); quitting = true; try { e.w.destroy(); } catch { /* */ } quitting = false; }
  for (const d of ds) if (!wins.has(d.id)) createWindow(d);
}

function guard() {
  if (!isWin || !S.enabled) return;
  syncWindows();
  if (S.iconsHiddenByUs && W.iconsVisible()) W.setIconsVisible(false);
  if (!allowFront) for (const x of allWins()) W.pushToBottom(x);
  for (const d of screen.getAllDisplays()) {
    const e = wins.get(d.id);
    if (!e || e.w.isDestroyed()) continue;
    // Explorer yeniden başladıysa: yeniden bağlan
    if (S.mode === 'desktop' && (!e.owner || !W.isAlive(e.owner) || W.ownerOf(e.w) !== e.owner)) {
      e.owner = W.attachToDesktop(e.w);
      if (e.owner && !e.layerOk) { e.layerOk = true; W.keepAtBottom(e.w, () => allowFront); }
    }
    if (S.mode === 'desktop') placeOn(e.w, d, e);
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
  for (const w of ws) W.bringFront(w);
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
process.on('uncaughtException', err => { console.error(err); try { restoreNativeIcons(); } catch { /* */ } });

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
