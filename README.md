# Ripplefold

A water-surface desktop for Windows. Your desktop folders become **drops** on a water surface, drawn on top of your own Windows wallpaper. Scroll the wheel to dive into a folder, scroll back to come up. Items sit on rings around the open drop.

**Fully reversible.** Ripplefold never moves, renames or rewrites your files. While it runs, it only hides the window that shows the Windows desktop icons (no Windows setting is changed). Turning it off, quitting, or uninstalling brings the normal desktop back exactly as it was. If the app crashes, a small watchdog process restores the icons.

## Install

Run `Ripplefold-Setup-<version>.exe` (per-user install, no admin rights). It starts right away and shows your Desktop folder as drops.

- **Turn off:** click the drop icon next to the clock (tray) → untick *Ripplefold on*, or open any drop → gear (top right) → *Turn off Ripplefold*.
- **Uninstall:** Windows Settings → Apps → Ripplefold. Your desktop returns as before.
- **This PC / drives:** the *This PC* item on the Desktop drop lists every drive.
- Delete = the real Windows Recycle Bin (bottom-left corner).

## Development

```
npm install
npm start          # run
npm run dist       # build dist/Ripplefold-Setup-<version>.exe (electron-builder --dir + NSIS, no wine needed)
```

| File | Role |
|---|---|
| `main/main.js` | Lifecycle, on/off, tray, desktop layer, watchdog, `suicon://` icon protocol, IPC |
| `main/winapi.js` | Win32 via koffi: hide/show desktop icon list view, attach window to the desktop and keep it at the bottom |
| `main/shell.js` | Real Explorer icons (IShellItemImageFactory) and the drive list |
| `main/fsbridge.js` | Real file operations: list, move, copy, Recycle Bin (`$Recycle.Bin\<SID>\$I…`), shortcuts, zip, search, watch |
| `main/preload.js` | `window.su` bridge |
| `renderer/` | The water UI |
| `installer/ripplefold.nsi` | NSIS installer (restores icons on uninstall, removes the old "Su Masaüstü" build) |

State lives in `%APPDATA%\Ripplefold\state.json`.

## License

MIT, see [LICENSE](LICENSE). The Outfit font in `renderer/fonts` is under the SIL Open Font License (OFL.txt).
