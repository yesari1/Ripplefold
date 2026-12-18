'use strict';
/*
 * Windows API köprüsü (koffi ile, yerel modül derlemeden).
 * Yalnızca Windows'ta yüklenir; diğer sistemlerde tüm işlevler zararsız boş işlem olur.
 *
 * Yaptıkları:
 *  - Masaüstü simgelerini (SysListView32 "FolderView") gizle / geri göster.
 *    Bu, Windows'un ayarlarını DEĞİŞTİRMEZ: sadece o pencereyi görünmez yapar.
 *    Explorer yeniden başlarsa ya da uygulama kapanırsa simgeler zaten geri gelir.
 *  - Su penceresini masaüstü katmanına yerleştir: sahibi masaüstü penceresi yapılır
 *    (Win+D ile kaybolmaz), Z sırasında en altta tutulur (diğer pencerelerin önüne çıkmaz).
 *  - Dosyanın gizli/sistem özniteliğini oku.
 */
const isWin = process.platform === 'win32';

let api = null;
function load() {
  if (api || !isWin) return api;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    koffi.struct('RF_PT', { x: 'int32_t', y: 'int32_t' });
    koffi.struct('RF_RECT', { left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
    api = {
      koffi,
      FindWindowW: user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
      FindWindowExW: user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)'),
      ShowWindow: user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
      IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
      IsWindow: user32.func('bool __stdcall IsWindow(intptr_t hwnd)'),
      GetAncestor: user32.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
      GetWindow: user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
      SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
      SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
      GetFileAttributesW: kernel32.func('uint32_t __stdcall GetFileAttributesW(str16 path)'),
      MonitorFromWindow: user32.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32_t flags)'),
      MonitorFromPoint: user32.func('intptr_t __stdcall MonitorFromPoint(RF_PT pt, uint32_t flags)'),
      GetMonitorInfoW: user32.func('bool __stdcall GetMonitorInfoW(intptr_t hmon, _Inout_ void *mi)'),
      GetWindowRect: user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RF_RECT *r)'),
      GetCursorPos: user32.func('bool __stdcall GetCursorPos(_Out_ RF_PT *p)'),
      WindowFromPoint: user32.func('intptr_t __stdcall WindowFromPoint(RF_PT p)'),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)'),
      GetAsyncKeyState: user32.func('int16_t __stdcall GetAsyncKeyState(int vkey)'),
      GetSystemMetrics: user32.func('int __stdcall GetSystemMetrics(int index)'),
      AllowSetForegroundWindow: user32.func('bool __stdcall AllowSetForegroundWindow(uint32_t pid)'),
      ReadMem: kernel32.func('RtlMoveMemory', 'void', ['void *', 'intptr_t', 'size_t']),
      WriteMem: kernel32.func('RtlMoveMemory', 'void', ['intptr_t', 'void *', 'size_t'])
    };
    // optional: a failure here must never take the rest of the Windows bridge down
    try {
      koffi.proto('bool __stdcall RF_MonEnum(intptr_t hmon, intptr_t hdc, void *rc, intptr_t data)');
      api.EnumDisplayMonitors = user32.func('bool __stdcall EnumDisplayMonitors(intptr_t hdc, void *clip, RF_MonEnum *cb, intptr_t data)');
    } catch (e) { console.error('[winapi] EnumDisplayMonitors:', e); }
  } catch (e) {
    console.error('[winapi] koffi yüklenemedi:', e);
    api = null;
  }
  return api;
}

const SW_HIDE = 0, SW_SHOW = 5;
const GA_ROOT = 2, GW_OWNER = 4;
const GWLP_HWNDPARENT = -8;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_NOOWNERZORDER = 0x200;

/** Masaüstündeki simge görünümünü bulur. {host, defView, listView} (0 = bulunamadı) */
function findDesktop() {
  const a = load();
  if (!a) return { host: 0, defView: 0, listView: 0 };
  let defView = 0;
  const progman = a.FindWindowW('Progman', null);
  if (progman) defView = a.FindWindowExW(progman, 0, 'SHELLDLL_DefView', null);
  if (!defView) {
    // Duvar kâğıdı motorları ya da slayt gösterisi varken simgeler bir WorkerW içinde olur
    let w = 0;
    for (let guard = 0; guard < 200; guard++) {
      w = a.FindWindowExW(0, w, 'WorkerW', null);
      if (!w) break;
      defView = a.FindWindowExW(w, 0, 'SHELLDLL_DefView', null);
      if (defView) break;
    }
  }
  const listView = defView ? a.FindWindowExW(defView, 0, 'SysListView32', null) : 0;
  const host = defView ? a.GetAncestor(defView, GA_ROOT) : progman;
  return { host: host || 0, defView: defView || 0, listView: listView || 0 };
}

function iconsVisible() {
  const a = load();
  if (!a) return true;
  const { listView } = findDesktop();
  return listView ? !!a.IsWindowVisible(listView) : true;
}

function setIconsVisible(show) {
  const a = load();
  if (!a) return false;
  const { listView } = findDesktop();
  if (!listView) return false;
  a.ShowWindow(listView, show ? SW_SHOW : SW_HIDE);
  return true;
}

function hwndOf(win) {
  const b = win.getNativeWindowHandle();
  return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
}

/**
 * Pencereyi masaüstü katmanına bağlar. Başarısız olursa false döner (o zaman normal pencere kalır).
 */
function attachToDesktop(win) {
  const a = load();
  if (!a) return false;
  const { host } = findDesktop();
  if (!host || !a.IsWindow(host)) return false;
  const me = hwndOf(win);
  a.SetWindowLongPtrW(me, GWLP_HWNDPARENT, host);
  if (a.GetWindow(me, GW_OWNER) !== host) return false;
  pushToBottom(win);
  return host;
}

function ownerOf(win) {
  const a = load();
  if (!a) return 0;
  return a.GetWindow(hwndOf(win), GW_OWNER);
}

function isAlive(hwnd) {
  const a = load();
  return !!(a && hwnd && a.IsWindow(hwnd));
}

function pushToBottom(win) {
  const a = load();
  if (!a) return;
  a.SetWindowPos(hwndOf(win), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
}

/**
 * Pencereye tıklanınca öne fırlamasın: WM_WINDOWPOSCHANGING sırasında Z sırasını en alta sabitler.
 * allowFront() true dönerse (kullanıcı tepsiden "öne getir" dediyse) dokunmaz.
 */
function keepAtBottom(win, allowFront, lockRect, onBlocked) {
  const a = load();
  if (!a) return;
  const WM_WINDOWPOSCHANGING = 0x0046, SWP_NOMOVE = 0x0002, SWP_NOSIZE = 0x0001;
  const buf = Buffer.alloc(40);
  win.hookWindowMessage(WM_WINDOWPOSCHANGING, (wParam, lParam) => {
    try {
      const addr = Number(lParam.readBigUInt64LE(0));
      if (!addr) return;
      a.ReadMem(buf, addr, 40);
      let flags = buf.readUInt32LE(32), changed = false;
      // a locked window (another monitor) stays exactly where it was put, whoever tries to move it
      const r = lockRect && lockRect();
      if (r) {
        const x = buf.readInt32LE(16), y = buf.readInt32LE(20), cx = buf.readInt32LE(24), cy = buf.readInt32LE(28);
        if (!(flags & SWP_NOMOVE) && (x !== r.x || y !== r.y)) { buf.writeInt32LE(r.x, 16); buf.writeInt32LE(r.y, 20); changed = true; }
        if (!(flags & SWP_NOSIZE) && (cx !== r.width || cy !== r.height)) { buf.writeInt32LE(r.width, 24); buf.writeInt32LE(r.height, 28); changed = true; }
        if (changed && onBlocked) try { onBlocked({ x, y, cx, cy, flags }); } catch { /* */ }
      }
      if (!allowFront() && !(flags & SWP_NOZORDER)) {
        buf.writeBigUInt64LE(BigInt(HWND_BOTTOM), 8); // hwndInsertAfter
        flags |= SWP_NOOWNERZORDER;
        buf.writeUInt32LE(flags >>> 0, 32);
        changed = true;
      }
      if (changed) a.WriteMem(addr, buf, 40);
    } catch (e) { /* sessiz */ }
  });
}

function bringFront(win) {
  const a = load();
  if (!a) { win.show(); win.focus(); return; }
  const HWND_TOP = 0;
  a.SetWindowPos(hwndOf(win), HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
  win.focus();
}

const FILE_ATTRIBUTE_HIDDEN = 0x2, FILE_ATTRIBUTE_SYSTEM = 0x4;
/** {hidden, system} — Windows dışında ad "." ile başlıyorsa gizli sayılır. */
function attrs(fullPath, name) {
  const a = load();
  if (!a) return { hidden: name.startsWith('.'), system: false };
  const v = a.GetFileAttributesW(fullPath);
  if (v === 0xFFFFFFFF) return { hidden: false, system: false };
  return { hidden: !!(v & FILE_ATTRIBUTE_HIDDEN), system: !!(v & FILE_ATTRIBUTE_SYSTEM) };
}

/** True when the mouse is over another program's window (not ours, not the desktop behind us). */
function foreignAtCursor(win, own) {
  const a = load();
  if (!a || !win || win.isDestroyed()) return false;
  const pt = {};
  if (!a.GetCursorPos(pt)) return false;
  const h = a.WindowFromPoint(pt);
  if (!h) return false;
  const root = a.GetAncestor(h, GA_ROOT);
  if (!root || root === hwndOf(win) || (own || []).some(w => !w.isDestroyed() && hwndOf(w) === root)) return false;
  const buf = Buffer.alloc(128);
  const n = a.GetClassNameW(root, buf, 64);
  const cls = buf.toString('utf16le', 0, n * 2);
  return !['Progman', 'WorkerW'].includes(cls);
}
/** Is the (primary) mouse button held down right now, wherever the cursor is? */
function mouseDown() {
  const a = load();
  if (!a) return null;
  const swapped = !!a.GetSystemMetrics(23); // SM_SWAPBUTTON
  return (a.GetAsyncKeyState(swapped ? 0x02 : 0x01) & 0x8000) !== 0;
}
/* Window placement in real screen pixels. Monitors with different scale settings (e.g. a 150% laptop
   screen next to a 100% monitor) confuse DIP-based placement, so the water windows are placed here. */
function getRect(win) {
  const a = load();
  if (!a) return null;
  const r = {};
  if (!a.GetWindowRect(hwndOf(win), r)) return null;
  return { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
}
function setRect(win, r) {
  const a = load();
  if (!a) return false;
  return a.SetWindowPos(hwndOf(win), 0, r.x, r.y, r.width, r.height, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
}
/* Monitors in real (physical) pixels, straight from Windows: no DPI math involved. */
function monInfo(h) {
  const a = load();
  if (!a || !h) return null;
  const b = Buffer.alloc(40); b.writeUInt32LE(40, 0);
  if (!a.GetMonitorInfoW(h, b)) return null;
  const rc = o => ({ x: b.readInt32LE(o), y: b.readInt32LE(o + 4), width: b.readInt32LE(o + 8) - b.readInt32LE(o), height: b.readInt32LE(o + 12) - b.readInt32LE(o + 4) });
  return { h, monitor: rc(4), work: rc(20), primary: !!(b.readUInt32LE(36) & 1) };
}
function monitorAt(px, py) { const a = load(); return a ? monInfo(a.MonitorFromPoint({ x: Math.round(px), y: Math.round(py) }, 2)) : null; }
function monitorOf(win) { const a = load(); return a ? monInfo(a.MonitorFromWindow(hwndOf(win), 2)) : null; }
/* every monitor Windows knows, in physical pixels */
function monitors() {
  const a = load();
  if (!a || !a.EnumDisplayMonitors) return [];
  const hs = [];
  try { a.EnumDisplayMonitors(0, null, h => { hs.push(h); return true; }, 0); } catch (e) { return []; }
  return hs.map(monInfo).filter(Boolean);
}
function allowForeground() {
  const a = load();
  if (a) try { a.AllowSetForegroundWindow(0xFFFFFFFF); } catch { /* */ }
}

module.exports = {
  isWin, foreignAtCursor, allowForeground, mouseDown, getRect, setRect, monitorAt, monitorOf, monitors, available: () => !!load(), findDesktop, iconsVisible, setIconsVisible,
  attachToDesktop, ownerOf, isAlive, pushToBottom, keepAtBottom, bringFront, attrs, hwndOf
};
