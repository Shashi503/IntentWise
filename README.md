# Intent

Intent is a private, local-first personal execution journal. It records time blocks as a loop: current situation → intent → what happened → execution score.

## Updated interaction model

- The first block asks only for **Current Situation** and **Intent**.
- Starting a later block closes the previous one and begins the next on one seamless screen.
- Closing captures the automatically calculated duration, what happened, execution score (1–10), and an optional lost-points reason.
- The timeline uses score-colored connectors: green (8–10), yellow (4–7), red (1–3).

The app persists its blocks locally and includes a Tauri desktop wrapper. Run `npm install` then `npm run dev` to preview in a browser, or `npm run tauri dev` to open the desktop app (with Rust and the Tauri platform prerequisites installed).

## Release builds

The project is ready to initialize Tauri's Android and iOS wrappers. After installing the required platform toolchains, run:

```bash
npm run tauri android init
npm run tauri android build -- --apk
npm run tauri android build -- --aab

npm run tauri ios init
npm run tauri ios build

npm run tauri build -- --bundles app,dmg
```

`APK` is suitable for direct Android testing; `AAB` is the upload format for Google Play. iOS and macOS release distribution require an Apple Developer account, signing, and (for direct Mac downloads) notarization.

## Menu bar / Tray (macOS)

A lightweight macOS menu bar (system tray) integration has been added on the Tauri side. It shows a small menu with a label for the current intent, an "Open Intent" action and "Quit". The tray behavior is:

- In development: clicking "Open Intent" opens the dev server URL (`http://localhost:1420`) in the default browser.
- In production (packaged app): clicking "Open Intent" shows the main application window.

To update the menu label from the frontend (so the tray shows the current intent), call the Tauri command:

```js
// from your frontend
window.__TAURI__.invoke('set_tray_title', { title: 'Current intent text' });
```

The tray icon and bundle icons are sourced from `src-tauri/icons`. Provide these files before building a release:

- `src-tauri/icons/icon.png` — PNG (used by some platforms)
- `src-tauri/icons/icon.icns` — macOS icon set (recommended for .dmg and App bundle)
- `src-tauri/icons/icon.ico` — Windows icon

If you don't have icon files yet, add high-resolution PNGs (1024×1024) and generate `icon.icns` using tools like `iconutil` or online converters.

## Building a .dmg (macOS release)

Ensure you have the macOS toolchain and Tauri prerequisites installed (Rust, Xcode, signing when needed). Then run the bundled build command which will produce macOS bundles (including `.dmg` when targets include macos):

```bash
npm install
# build frontend and bundle with Tauri
npm run tauri build
```

If you want to build only macOS artifacts, you can adjust `tauri.conf.json.bundle.targets` or pass platform-specific flags to Tauri. Make sure `src-tauri/icons/icon.icns` exists so the produced `.dmg` and app bundle include your app icon.
