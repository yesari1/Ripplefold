'use strict';

const fs = require('node:fs');
const path = require('node:path');

function writeInventory(payload, output) {
  const files = [];
  const dirs = [];
  const seen = new Set(['uninstall ripplefold.exe']);
  function scan(parts) {
    const entries = fs.readdirSync(path.join(payload, ...parts), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      // Restrict names to literal, normal Windows filename components in NSIS.
      if (!/^[A-Za-z0-9_@+(). -]+$/.test(entry.name)
          || /[ .]$/.test(entry.name)
          || /^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(entry.name)) {
        throw new Error('Unsupported installer payload name: ' + entry.name);
      }
      const next = [...parts, entry.name];
      const relative = next.join('\\');
      const folded = relative.toLowerCase();
      if (seen.has(folded)) throw new Error('Duplicate installer payload path: ' + relative);
      seen.add(folded);
      if (entry.isDirectory()) {
        dirs.push(relative);
        scan(next);
      } else if (entry.isFile()) {
        files.push(relative);
      } else {
        throw new Error('Non-regular installer payload path: ' + relative);
      }
    }
  }
  scan([]);
  if (!files.includes('Ripplefold.exe')) throw new Error('Windows payload is missing Ripplefold.exe');

  const lines = ['; Generated from the packaged files. Do not edit.',
    '!macro RfCheckInventory Prefix'];
  const target = relative => '"$INSTDIR\\' + relative + '"';
  for (const relative of [...dirs, ...files, 'Uninstall Ripplefold.exe']) {
    lines.push('  StrCpy $R3 ' + target(relative), '  Call ${Prefix}RfCheckPath');
  }
  lines.push('!macroend', '!macro RfDeleteInventory');
  for (const relative of files) lines.push('  Delete ' + target(relative));
  // Only empty directories are removed, deepest first.
  for (const relative of dirs.reverse()) lines.push('  RMDir ' + target(relative));
  lines.push('!macroend', '!macro RfVerifyRemoval');
  for (const relative of files) lines.push('  IfFileExists ' + target(relative) + ' rf_files_remain');
  lines.push('!macroend', '');
  fs.writeFileSync(output, lines.join('\n'), 'utf8');
}

module.exports = { writeInventory };
