# Ripplefold

A different way to browse folders on Windows. Your desktop becomes a set of **drops**: each drop is an open folder, and its files sit on rings around it. Scroll to dive into a folder, scroll back to come up. Open as many drops as you like, anywhere on the screen.

It runs on top of your own wallpaper, uses the real Explorer icons and the real Recycle Bin, and works on every monitor.

![Ripplefold on the desktop](docs/screenshots/Ripplefold-1-desktop.jpg)

| | |
|---|---|
| ![A folder open, two other drops dimmed](docs/screenshots/Ripplefold-2-folder-and-drops.jpg) | ![Image previews](docs/screenshots/Ripplefold-3-screenshots-folder.jpg) |
| Several drops at once: the one under the cursor is active, the others dim | Real thumbnails for pictures |
| ![Right-click menu](docs/screenshots/Ripplefold-4-right-click-menu.jpg) | |
| Round right-click menu (Shift + right-click for the Windows menu) | |

## Download

Get `Ripplefold-Setup-<version>.exe` from [Releases](../../releases/latest) and run it. It installs for your user only (no admin rights) and starts right away.

**Fully reversible.** Ripplefold never moves, renames or rewrites your files on its own. While it runs, it only hides the window that shows the normal desktop icons. Turning it off, quitting or uninstalling brings your desktop back exactly as it was. If the app ever crashes, a small watchdog puts the icons back.

## How to use it

### Mouse

| Action | What it does |
|---|---|
| Scroll down on a folder | Dive into it |
| Scroll up | Go back up one level |
| Scroll or left-click on empty desktop | Open a new Desktop drop there |
| Right-click on empty desktop | New drop + desktop menu (New folder, Sort, Select all, …) |
| Click | Select |
| Ctrl + click / Shift + click | Add to selection / select a range |
| Double-click | Open the file or folder |
| Right-click an item | Round menu: Open, Rename, Cut, Copy, Delete, More |
| Shift + right-click | The normal Windows context menu |
| Drag the center of a drop | Move the drop (also to another monitor) |
| Drag from the gap between center and ring | Sweep-select several items |
| Drag an item onto a folder or another drop | Move it there |
| Drag an item onto another app | Hand the file to that app (e.g. attach to a mail) |
| Scroll down on the bin (bottom-left) | Open the Recycle Bin |

### Keyboard

| Key | What it does |
|---|---|
| ← → / Tab | Move between items on the ring |
| Shift + ↑ ↓ | Move between rings |
| Enter / ↓ | Open the focused item |
| Backspace / ↑ | Go up one level |
| Just start typing | Search in the current folder |
| Space | Select / unselect the focused item |
| Ctrl + A | Select all |
| Ctrl + C / X / V | Copy / cut / paste |
| Ctrl + Z | Undo |
| F2 | Rename |
| Delete | Move to the Recycle Bin |
| Shift + Delete | Delete permanently |
| Alt + Enter | Properties |
| Ctrl + ← → | Switch between open drops |
| Esc | Close the menu, clear the selection, then close the drops |

### Turning it off

- Click the Ripplefold icon next to the clock and untick **Ripplefold on**, or
- open any drop → gear (top right) → **Turn off Ripplefold**.
- To remove it: Windows Settings → Apps → Ripplefold.

The gear menu also has **Start with Windows**. *This PC* on the Desktop drop lists all your drives.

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
