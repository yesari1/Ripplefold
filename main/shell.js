'use strict';
/*
 * Windows shell helpers (koffi, no native build):
 *  - shellIcon(path, size): the real icon Explorer shows for any item (.lnk / .url / .exe / drives …)
 *    via IShellItemImageFactory, returned as {width, height, bgra Buffer}.
 *  - drives(): This PC drive list (letter, label, type, free/total space).
 * On other systems everything returns null / [].
 */
const isWin = process.platform === 'win32';
let A = null, failed = false;

function load() {
  if (A || failed || !isWin) return A;
  try {
    const koffi = require('koffi');
    const shell32 = koffi.load('shell32.dll');
    const ole32 = koffi.load('ole32.dll');
    const gdi32 = koffi.load('gdi32.dll');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    const SIZE = koffi.struct('RF_SIZE', { cx: 'int32_t', cy: 'int32_t' });
    A = {
      koffi, SIZE,
      CoInitializeEx: ole32.func('int32_t __stdcall CoInitializeEx(void *reserved, uint32_t coinit)'),
      SHCreateItemFromParsingName: shell32.func('int32_t __stdcall SHCreateItemFromParsingName(str16 path, void *pbc, void *riid, _Out_ void **ppv)'),
      GetObjectW: gdi32.func('int __stdcall GetObjectW(intptr_t h, int size, void *buf)'),
      GetDIBits: gdi32.func('int __stdcall GetDIBits(intptr_t hdc, intptr_t hbm, uint32_t start, uint32_t lines, void *bits, void *bmi, uint32_t usage)'),
      DeleteObject: gdi32.func('bool __stdcall DeleteObject(intptr_t h)'),
      GetDC: user32.func('intptr_t __stdcall GetDC(intptr_t hwnd)'),
      ReleaseDC: user32.func('int __stdcall ReleaseDC(intptr_t hwnd, intptr_t hdc)'),
      GetLogicalDrives: kernel32.func('uint32_t __stdcall GetLogicalDrives()'),
      GetDriveTypeW: kernel32.func('uint32_t __stdcall GetDriveTypeW(str16 root)'),
      GetVolumeInformationW: kernel32.func('bool __stdcall GetVolumeInformationW(str16 root, void *name, uint32_t nameSize, void *serial, void *maxLen, void *flags, void *fsName, uint32_t fsSize)'),
      GetDiskFreeSpaceExW: kernel32.func('bool __stdcall GetDiskFreeSpaceExW(str16 root, void *avail, void *total, void *free)'),
      SetErrorMode: kernel32.func('uint32_t __stdcall SetErrorMode(uint32_t mode)'),
      GetImageProto: koffi.proto('int32_t __stdcall RF_GetImage(void *self, RF_SIZE size, int flags, _Out_ intptr_t *phbm)'),
      ReleaseProto: koffi.proto('uint32_t __stdcall RF_Release(void *self)')
    };
    try { A.CoInitializeEx(null, 2); } catch { /* already initialised on this thread */ }
    try { A.SetErrorMode(0x0001 | 0x8000); } catch { /* no "insert disk" popups for empty drives */ }
  } catch (e) {
    console.error('[shell] koffi load failed:', e);
    failed = true; A = null;
  }
  return A;
}

function guid(s) {
  const h = s.replace(/-/g, '');
  const b = Buffer.alloc(16);
  b.writeUInt32LE(parseInt(h.slice(0, 8), 16), 0);
  b.writeUInt16LE(parseInt(h.slice(8, 12), 16), 4);
  b.writeUInt16LE(parseInt(h.slice(12, 16), 16), 6);
  Buffer.from(h.slice(16), 'hex').copy(b, 8);
  return b;
}
const IID_IShellItemImageFactory = guid('bcc18b79-ba16-442f-80c4-8a59c30c463b');
const SIIGBF_RESIZETOFIT = 0x0, SIIGBF_BIGGERSIZEOK = 0x1, SIIGBF_ICONONLY = 0x4;

function bitmapToBGRA(a, hbm) {
  const bm = Buffer.alloc(32);
  if (!a.GetObjectW(hbm, 32, bm)) return null;
  const w = bm.readInt32LE(4), h = Math.abs(bm.readInt32LE(8));
  if (!w || !h || w > 2048 || h > 2048) return null;
  const bmi = Buffer.alloc(64);
  bmi.writeUInt32LE(40, 0); bmi.writeInt32LE(w, 4); bmi.writeInt32LE(-h, 8);
  bmi.writeUInt16LE(1, 12); bmi.writeUInt16LE(32, 14); bmi.writeUInt32LE(0, 16);
  const bits = Buffer.alloc(w * h * 4);
  const hdc = a.GetDC(0);
  let n = 0;
  try { n = a.GetDIBits(hdc, hbm, 0, h, bits, bmi, 0); } finally { a.ReleaseDC(0, hdc); }
  if (!n) return null;
  // bitmaps without an alpha channel come back fully transparent: make them opaque
  let anyAlpha = false;
  for (let i = 3; i < bits.length; i += 4) if (bits[i]) { anyAlpha = true; break; }
  if (!anyAlpha) for (let i = 3; i < bits.length; i += 4) bits[i] = 255;
  return { width: w, height: h, bgra: bits };
}

/** The icon Explorer shows for this item, as raw BGRA pixels (null on failure). */
function shellIcon(fullPath, size = 96, thumbnail = false) {
  const a = load();
  if (!a) return null;
  const k = a.koffi;
  const out = [null];
  let hr;
  try { hr = a.SHCreateItemFromParsingName(fullPath, null, IID_IShellItemImageFactory, out); } catch (e) { return null; }
  if (hr < 0 || !out[0]) return null;
  const self = out[0];
  let hbm = 0;
  try {
    const vtbl = k.decode(self, 'void *');
    const fns = k.decode(vtbl, k.array('void *', 4));
    const ph = [0];
    const r = k.call(fns[3], a.GetImageProto, self, { cx: size, cy: size }, thumbnail ? SIIGBF_BIGGERSIZEOK : SIIGBF_ICONONLY, ph);
    try { k.call(fns[2], a.ReleaseProto, self); } catch { /* */ }
    if (r < 0 || !ph[0]) return null;
    hbm = ph[0];
    return bitmapToBGRA(a, hbm);
  } catch (e) {
    console.error('[shell] icon failed', fullPath, e && e.message);
    return null;
  } finally {
    if (hbm) try { a.DeleteObject(hbm); } catch { /* */ }
  }
}

const TYPE = { 2: 'USB Drive', 3: 'Local Disk', 4: 'Network Drive', 5: 'CD Drive', 6: 'RAM Disk' };
/** This PC: every drive letter that exists. */
function drives() {
  const a = load();
  if (!a) return [];
  const mask = a.GetLogicalDrives();
  const list = [];
  for (let i = 0; i < 26; i++) {
    if (!(mask & (1 << i))) continue;
    const L = String.fromCharCode(65 + i), root = L + ':\\';
    const t = a.GetDriveTypeW(root);
    if (t < 2) continue;
    let label = '';
    let ready = true;
    if (t !== 4) {
      const nb = Buffer.alloc(522);
      ready = !!a.GetVolumeInformationW(root, nb, 261, null, null, null, null, 0);
      if (ready) { label = nb.toString('utf16le'); label = label.slice(0, Math.max(0, label.indexOf('\0'))); }
    }
    let free = 0, total = 0;
    if (ready) {
      const av = Buffer.alloc(8), tot = Buffer.alloc(8), fr = Buffer.alloc(8);
      if (a.GetDiskFreeSpaceExW(root, av, tot, fr)) { free = Number(av.readBigUInt64LE(0)); total = Number(tot.readBigUInt64LE(0)); }
    }
    const typeName = TYPE[t] || 'Drive';
    list.push({ letter: L, root, label: label || typeName, driveType: typeName, ready, free, total });
  }
  return list;
}

module.exports = { shellIcon, drives, available: () => !!load() };
