'use strict';
/*
 * Gerçek dosya sistemi köprüsü. Arayüz (renderer) yalnızca bu işlevler üzerinden dosyalara dokunur.
 * - Hiçbir şey kendiliğinden taşınmaz ya da silinmez; her işlem kullanıcının yaptığı tek bir eylemdir.
 * - Silme her zaman Windows Geri Dönüşüm Kutusu'na gider (shell.trashItem).
 * - Kalıcı silme yalnızca kullanıcı onayından sonra, açıkça istenince yapılır.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { execFileSync, execFile } = require('child_process');
const { app, shell } = require('electron');
const win = require('./winapi');
const SH = require('./shell');

const isWin = process.platform === 'win32';
const lc = s => s.toLocaleLowerCase('tr');
const samePath = (a, b) => isWin ? a.toLowerCase() === b.toLowerCase() : a === b;

function desktopDir() { return app.getPath('desktop'); }
function publicDesktopDir() {
  if (!isWin) return null;
  const pub = process.env.PUBLIC || 'C:\\Users\\Public';
  const p = path.join(pub, 'Desktop');
  try { return fs.statSync(p).isDirectory() ? p : null; } catch { return null; }
}

function errMsg(e) {
  const m = {
    EACCES: 'Access denied', EPERM: 'Access denied (administrator permission may be needed)',
    EBUSY: 'The item is open in another program', EEXIST: 'An item with this name already exists',
    ENOENT: 'Item not found', ENOSPC: 'Not enough disk space', ENOTEMPTY: 'The folder is not empty',
    EINVAL: 'Invalid name or location', ENAMETOOLONG: 'The path is too long', EXDEV: 'Moving between drives failed',
    ENOTREADY: 'The drive is not ready'
  };
  return (e && e.code && m[e.code]) || (e && e.message) || String(e);
}

/* ---------- okuma ---------- */
function entryFor(dir, name, extra) {
  const full = path.join(dir, name);
  let st;
  try { st = fs.statSync(full); } catch { try { st = fs.lstatSync(full); } catch { return null; } }
  const at = win.attrs(full, name);
  const e = {
    name, path: full, dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size,
    mtime: st.mtimeMs, hidden: at.hidden || at.system
  };
  if (!e.dir && isWin && name.toLowerCase().endsWith('.lnk')) {
    try {
      const l = shell.readShortcutLink(full);
      if (l && l.target) {
        e.link = l.target;
        try { e.linkDir = fs.statSync(l.target).isDirectory(); } catch { e.linkDir = false; e.linkBroken = true; }
      }
    } catch { /* okunamayan kısayol: dosya gibi açılır */ }
  }
  return Object.assign(e, extra || {});
}

function list(dir) {
  const names = fs.readdirSync(dir);
  const out = [];
  for (const n of names) { const e = entryFor(dir, n); if (e) out.push(e); }
  return out;
}

/** Masaüstü = kullanıcının Masaüstü klasörü + Ortak Masaüstü (Windows ikisini birlikte gösterir) */
function listRoot() {
  const out = list(desktopDir());
  const pub = publicDesktopDir();
  if (pub) {
    try {
      for (const n of fs.readdirSync(pub)) {
        if (n.toLowerCase() === 'desktop.ini') continue;
        const e = entryFor(pub, n, { pub: true });
        if (e) out.push(e);
      }
    } catch { /* izin yoksa geç */ }
  }
  return out;
}

/** This PC: drives (Windows) or the file system root elsewhere */
function drives() {
  if (!isWin) return [{ name: 'File System', path: '/', dir: true, drive: true, driveType: 'Local Disk', free: 0, total: 0, mtime: 0, size: 0 }];
  return SH.drives().map(d => ({
    name: `${d.label} (${d.letter}:)`, path: d.root, dir: true, drive: true, driveType: d.driveType,
    free: d.free, total: d.total, ready: d.ready, mtime: 0, size: 0
  }));
}

function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }

/* ---------- Geri Dönüşüm Kutusu ---------- */
let sidCache = null;
function userSid() {
  if (sidCache !== null) return sidCache;
  sidCache = '';
  try {
    const out = execFileSync('whoami', ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, encoding: 'utf8' });
    const m = out.match(/"(S-1-[0-9-]+)"/);
    if (m) sidCache = m[1];
  } catch { /* */ }
  return sidCache;
}
function binDir() {
  if (!isWin) return null;
  const sid = userSid();
  if (!sid) return null;
  const root = path.parse(desktopDir()).root; // "C:\"
  const p = path.join(root, '$Recycle.Bin', sid);
  return exists(p) ? p : null;
}
function parseInfo(buf) {
  if (buf.length < 24) return null;
  const ver = Number(buf.readBigUInt64LE(0));
  const size = Number(buf.readBigUInt64LE(8));
  const ft = buf.readBigUInt64LE(16);
  const delAt = Number(ft / 10000n) - 11644473600000;
  let orig = '';
  if (ver >= 2) { const len = buf.readUInt32LE(24); orig = buf.toString('utf16le', 28, 28 + len * 2); }
  else orig = buf.toString('utf16le', 24, Math.min(buf.length, 24 + 520));
  orig = orig.replace(/\0[\s\S]*$/, '');
  return { size, delAt, orig };
}
function binList() {
  const dir = binDir();
  if (!dir) return [];
  const out = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  for (const n of names) {
    if (!n.startsWith('$I')) continue;
    const iPath = path.join(dir, n), rPath = path.join(dir, '$R' + n.slice(2));
    let info, st;
    try { info = parseInfo(fs.readFileSync(iPath)); st = fs.statSync(rPath); } catch { continue; }
    if (!info || !info.orig) continue;
    out.push({
      name: path.basename(info.orig), path: rPath, iPath, from: path.dirname(info.orig), orig: info.orig,
      dir: st.isDirectory(), size: st.isDirectory() ? info.size : st.size, mtime: st.mtimeMs, delAt: info.delAt, hidden: false
    });
  }
  return out;
}
function uniqPath(p) {
  if (!exists(p)) return p;
  const dir = path.dirname(p), ext = path.extname(p), base = path.basename(p, ext);
  for (let k = 2; k < 10000; k++) { const c = path.join(dir, `${base} (${k})${ext}`); if (!exists(c)) return c; }
  throw Object.assign(new Error('No free name found'), { code: 'EEXIST' });
}
/** Kutudaki bir öğeyi asıl yerine (ya da verilen hedefe) geri koyar. */
async function binRestoreItem(rPath, iPath, dest) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await moveRaw(rPath, dest);
  try { await fsp.rm(iPath, { force: true }); } catch { /* */ }
  return dest;
}
/** Asıl yolu verilen öğenin en son silinen kopyasını geri yükler (Geri al için). */
async function binRestoreOrig(orig) {
  const cands = binList().filter(b => samePath(b.orig, orig)).sort((a, b) => b.delAt - a.delAt);
  if (!cands.length) throw Object.assign(new Error('Not found in the Recycle Bin'), { code: 'ENOENT' });
  const c = cands[0];
  return binRestoreItem(c.path, c.iPath, uniqPath(orig));
}
async function binPurge(rPath, iPath) {
  await fsp.rm(rPath, { recursive: true, force: true, maxRetries: 2 });
  if (iPath) await fsp.rm(iPath, { force: true });
}

/* ---------- yazma ---------- */
async function moveRaw(src, dst) {
  try { await fsp.rename(src, dst); }
  catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    await fsp.rm(src, { recursive: true, force: true });
  }
}
async function move(src, dst) {
  if (samePath(src, dst)) return dst;
  // yalnızca büyük/küçük harf değişiyorsa (a.txt → A.txt) "zaten var" sayma
  if (exists(dst) && !samePath(src, dst)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  await moveRaw(src, dst);
  return dst;
}
async function copy(src, dst) {
  if (exists(dst)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
  return dst;
}
async function mkdir(p) { await fsp.mkdir(p); return p; }
async function trash(p) { await shell.trashItem(p); return true; }
async function removePermanent(p) { await fsp.rm(p, { recursive: true, force: false, maxRetries: 2 }); return true; }
async function shortcut(lnkPath, target) {
  if (!isWin) throw new Error('Shortcuts can only be created on Windows');
  if (exists(lnkPath)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  const ok = shell.writeShortcutLink(lnkPath, 'create', { target, cwd: path.dirname(target) });
  if (!ok) throw new Error('Could not create the shortcut');
  return lnkPath;
}

function ps(script, env) {
  return new Promise((res, rej) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, env: Object.assign({}, process.env, env), maxBuffer: 1 << 20 },
      (err, _out, serr) => err ? rej(new Error((serr || err.message).toString().trim().split('\n')[0])) : res());
  });
}
async function zip(paths, zipPath) {
  if (exists(zipPath)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  if (isWin) await ps('$p = $env:SU_PATHS | ConvertFrom-Json; Compress-Archive -LiteralPath $p -DestinationPath $env:SU_DEST', { SU_PATHS: JSON.stringify(paths), SU_DEST: zipPath });
  else await new Promise((res, rej) => execFile('zip', ['-r', '-q', zipPath, ...paths.map(p => path.basename(p))], { cwd: path.dirname(paths[0]) }, e => e ? rej(e) : res()));
  return zipPath;
}
async function unzip(zipPath, destDir) {
  if (exists(destDir)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  if (isWin) await ps('Expand-Archive -LiteralPath $env:SU_SRC -DestinationPath $env:SU_DEST', { SU_SRC: zipPath, SU_DEST: destDir });
  else await new Promise((res, rej) => execFile('unzip', ['-q', zipPath, '-d', destDir], e => e ? rej(e) : res()));
  return destDir;
}

/* ---------- Windows'a köprü ---------- */
async function open(p) { const err = await shell.openPath(p); if (err) throw new Error(err); return true; }
async function openWith(p, how) {
  if (!isWin) return open(p);
  const sys = process.env.SystemRoot || 'C:\\Windows';
  const run = (exe, args) => new Promise((res, rej) => {
    const c = require('child_process').spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
    c.on('error', rej); c.unref(); setTimeout(() => res(true), 150);
  });
  if (how === 'notepad') return run(path.join(sys, 'System32', 'notepad.exe'), [p]);
  if (how === 'paint') return run(path.join(sys, 'System32', 'mspaint.exe'), [p]);
  return run(path.join(sys, 'System32', 'rundll32.exe'), ['shell32.dll,OpenAs_RunDLL', p]);
}
/* Windows' own context menu (compiled once from shellmenu.cs by PowerShell, then cached in userData). */
function nativeMenu(paths) {
  if (!isWin) throw new Error('Only on Windows');
  paths = [].concat(paths).filter(p => typeof p === 'string' && p);
  if (!paths.length) return false;
  const src = path.join(__dirname, 'shellmenu.cs').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const text = fs.readFileSync(src, 'utf8');
  const h = require('crypto').createHash('sha1').update(text).digest('hex').slice(0, 10);
  const dir = path.join(app.getPath('userData'), 'helpers');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* */ }
  const dll = path.join(dir, `shellmenu-${h}.dll`);
  const script = [
    "$ErrorActionPreference='Stop'",
    "if(-not (Test-Path -LiteralPath $env:RF_DLL)){ Add-Type -TypeDefinition ([IO.File]::ReadAllText($env:RF_SRC)) -ReferencedAssemblies System.Windows.Forms -OutputAssembly $env:RF_DLL -OutputType Library }",
    "Add-Type -LiteralPath $env:RF_DLL",
    "$p = @($env:RF_PATHS | ConvertFrom-Json)",
    "[void][RF.ShellMenu]::Show([string[]]$p, $false)"
  ].join('; ');
  win.allowForeground();
  const c = require('child_process').spawn('powershell.exe', ['-STA', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', script], {
    windowsHide: true, detached: true, stdio: 'ignore',
    env: Object.assign({}, process.env, { RF_DLL: dll, RF_SRC: src, RF_PATHS: JSON.stringify(paths) })
  });
  c.on('error', e => console.error('[menu]', e));
  c.unref();
  return true;
}
async function showInFolder(p) { shell.showItemInFolder(p); return true; }
async function openThisPC() {
  if (!isWin) return true;
  require('child_process').spawn('explorer.exe', ['shell:MyComputerFolder'], { detached: true, stdio: 'ignore' }).unref();
  return true;
}

/* ---------- özellikler: klasör boyutu (sınırlı) ---------- */
async function dirStats(p) {
  let files = 0, dirs = 0, size = 0, seen = 0, partial = false;
  const q = [p];
  while (q.length) {
    const d = q.shift();
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (++seen > 200000) { partial = true; q.length = 0; break; }
      const f = path.join(d, e.name);
      if (e.isDirectory()) { dirs++; q.push(f); }
      else { files++; try { size += (await fsp.stat(f)).size; } catch { /* */ } }
    }
  }
  return { files, dirs, size, partial };
}

/* ---------- arama ---------- */
const SKIP = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information']);
async function search(q, showHidden, limit = 200) {
  q = lc(String(q || '').trim());
  if (!q) return [];
  const roots = [{ dir: desktopDir(), pub: false }];
  const pub = publicDesktopDir(); if (pub) roots.push({ dir: pub, pub: true });
  const res = [];
  let seen = 0;
  const queue = roots.map(r => ({ dir: r.dir, segs: [], pub: r.pub, depth: 0 }));
  while (queue.length && res.length < limit && seen < 60000) {
    const cur = queue.shift();
    let ents;
    try { ents = await fsp.readdir(cur.dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      seen++;
      const full = path.join(cur.dir, e.name);
      if (!showHidden) { const a = win.attrs(full, e.name); if (a.hidden || a.system) continue; }
      const segs = cur.segs.concat(e.name);
      if (lc(e.name).includes(q)) { res.push({ segs, pub: cur.pub }); if (res.length >= limit) break; }
      if (e.isDirectory() && cur.depth < 10 && !SKIP.has(e.name.toLowerCase())) queue.push({ dir: full, segs, pub: cur.pub, depth: cur.depth + 1 });
    }
  }
  return res;
}

/* ---------- izleme ---------- */
const watchers = new Map();
let notify = () => {};
function setNotifier(fn) { notify = fn; }
function watch(paths) {
  const want = new Set(paths.filter(Boolean));
  const bd = binDir(); if (bd && paths.includes('::bin')) want.add(bd);
  want.delete('::bin');
  for (const [p, w] of watchers) if (!want.has(p)) { try { w.close(); } catch { /* */ } watchers.delete(p); }
  for (const p of want) {
    if (watchers.has(p)) continue;
    try {
      let t = 0;
      const w = fs.watch(p, { persistent: false }, () => {
        clearTimeout(t);
        t = setTimeout(() => notify(p === bd ? '::bin' : p), 140);
      });
      w.on('error', () => { try { w.close(); } catch { /* */ } watchers.delete(p); });
      watchers.set(p, w);
    } catch { /* izlenemiyor: elle yenilenir */ }
  }
  return true;
}

/* Async listing: stats run in parallel off the UI path, so slow places (Google Drive, network, big folders)
   never freeze the app. */
async function listA(dir) {
  const ents = await fs.promises.readdir(dir, { withFileTypes: true });
  const out = new Array(ents.length);
  let i = 0;
  async function worker() {
    while (i < ents.length) {
      const k = i++, d = ents[k], full = path.join(dir, d.name);
      let st = null;
      try { st = await fs.promises.stat(full); } catch { try { st = await fs.promises.lstat(full); } catch { st = null; } }
      if (!st) continue;
      const at = win.attrs(full, d.name);
      const e = { name: d.name, path: full, dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs, hidden: at.hidden || at.system };
      if (!e.dir && isWin && d.name.toLowerCase().endsWith('.lnk')) {
        try {
          const l = shell.readShortcutLink(full);
          if (l && l.target) {
            e.link = l.target;
            try { e.linkDir = (await fs.promises.stat(l.target)).isDirectory(); } catch { e.linkDir = false; e.linkBroken = true; }
          }
        } catch { /* unreadable shortcut: opens like a file */ }
      }
      out[k] = e;
    }
  }
  await Promise.all(Array.from({ length: Math.min(32, ents.length) }, worker));
  return out.filter(Boolean);
}

const SYNC = { list, listRoot, drives, binList, exists, desktopDir, publicDesktopDir, binDir: () => binDir() };
const ASYNC = {
  listA, listRoot: async () => listRoot(), drives: async () => drives(), binList: async () => binList(),
  move, copy, mkdir, trash, removePermanent, shortcut, zip, unzip, open, openWith, showInFolder, openThisPC,
  binRestoreItem, binRestoreOrig, binPurge, dirStats, search, watch, nativeMenu: async p => nativeMenu(p)
};
module.exports = { SYNC, ASYNC, errMsg, setNotifier, desktopDir };
