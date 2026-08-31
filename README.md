# Intent

Intent is a private, local-first personal execution journal. It records time blocks as a loop: current situation → intent → what happened → execution score.

## V1.5 / V1.6 experience

- The first block asks only for **Current Situation** and **Intent**.
- Starting a later block closes the previous one and begins the next on one seamless screen.
- Closing captures the automatically calculated duration, what happened, execution score (1–10), and an optional lost-points reason.
- The historical timeline shows each block's start and end, duration connector, and its green (8–10), yellow (4–7), or red (1–3) state.
- **Insights** keeps analytics deliberately small: today’s score, time kept, average execution, longest block, a best day, and recent-day rhythm.
- Insights includes a GitHub-style one-year heatmap of daily average execution: grey for no intent, red for 1–4, orange for 5–7, and green for 8–10.
- **Day Replay** gives the day a calm visual ending: intents in order, their durations, and kept / mostly-kept / lost states.
- Day Replay is a moment opened from the Timeline, not a separate navigation destination; the Timeline remains the place to review blocks.
- High-scoring intents open as a polished **Share Intent** card, then share with the device sheet or copy a caption.
- The form supports optional browser speech-to-text where available, with a microphone beside every journal field. Interim speech is written into the field live, with clear listening/error feedback.
- If an open block has been left for four hours, Intent welcomes the user back and gently asks for reflection before the next block.
- **Intent Memory** uses only local blocks: similar past intents surface their number of attempts and average execution. It uses simple keyword overlap—no AI or cloud service.
- Completion feedback is intentionally understated: a short animated confetti moment for a strongly kept word, an honest partial result, or a gentle reset after drift.
- The top navigation includes a dedicated **Board** view. It is a lightweight task pool with user-defined categories and To Do / In Progress / Done lanes; it deliberately excludes project-management features such as due dates, priorities, and assignees.
- The Timeline has a compact weekly task companion. Its Done section contains only tasks completed during the current calendar week, while the Board retains all completed work.
- Type **@** in an Intent to select an active Board task. When closing that block, marking the linked task as completed moves it to Done; execution score remains a separate reflection on how well the Intent was kept.

## Privacy

All information remains in the device's local browser storage. There is no account, cloud sync, social graph, AI service, or payment flow in this version.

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
