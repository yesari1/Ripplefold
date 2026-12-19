// Builds the Windows installer: electron-builder -> dist/win-unpacked, then NSIS (makensis).
// Works on Windows, macOS and Linux (no wine needed).
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, Object.assign({ stdio: 'inherit', cwd: root, shell: process.platform === 'win32' }, opt));
if (!process.argv.includes('--skip-pack')) run('npx', ['electron-builder', '--win', 'dir', '--x64', '--publish', 'never']);
// electron-builder'ın indirdiği NSIS'i bul (yoksa indirt)
function findNsis() {
  const bases = [path.join(os.homedir(), '.cache', 'electron-builder'), path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache'), path.join(os.homedir(), 'Library', 'Caches', 'electron-builder')];
  for (const b of bases) {
    const d = path.join(b, 'nsis-3.0.4.1');
    if (!fs.existsSync(d)) continue;
    for (const s of fs.readdirSync(d)) {
      const dir = path.join(d, s);
      const exe = process.platform === 'win32' ? path.join(dir, 'makensis.exe') : path.join(dir, process.platform === 'darwin' ? 'mac' : 'linux', 'makensis');
      if (fs.existsSync(exe)) return { dir, exe };
    }
  }
  return null;
}
let n = findNsis();
if (!n) { console.log('Downloading NSIS…'); try { run('npx', ['electron-builder', '--win', 'nsis', '--x64', '--prepackaged', 'dist/win-unpacked', '--publish', 'never']); } catch { /* yalnızca indirmek için */ } n = findNsis(); }
if (!n) { console.error('makensis not found'); process.exit(1); }
if (process.platform !== 'win32') { try { fs.chmodSync(n.exe, 0o755); } catch { /* */ } }
// Compile the removal list from the exact tree shipped in this installer.
require('./installer-inventory').writeInventory(
  path.join(root, 'dist', 'win-unpacked'),
  path.join(root, 'dist', 'ripplefold-inventory.nsh')
);
run(n.exe, ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${pkg.version}`, path.join('installer', 'ripplefold.nsi')], { env: Object.assign({}, process.env, { NSISDIR: n.dir }) });
console.log(`\nReady: dist/Ripplefold-Setup-${pkg.version}.exe`);
