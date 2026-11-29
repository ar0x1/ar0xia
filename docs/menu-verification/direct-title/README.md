# Loading opens the main menu directly

The intermediate “The world is ready / Press any key to begin” screen is removed. `MenuSystem.ready()` automatically enters Title after loading; normal menu clicks/keys still unlock browser audio. Session-resume intents and storage-error announcements are preserved. No gameplay/save schema changes.

## Verification actually run

- `npm run typecheck`: passed.
- `npm run test`: 25 suites / 207 tests passed (22.69s).
- `npm run build`: passed (128 modules / 5.08s).
- `verify-menu-navigation.cjs`: passed, errors `[]`. Fresh load **and reload reach Title without sending any key or pointer input**; no ready-screen elements exist. All six Settings tabs, Codex/Gallery and Credits open/return on both loads. Load / Saves, New Journey and Pause → Settings → Pause also pass. No separate screen chunks are requested, even with failed-screen-download interception enabled.

Raw output: [results.json](results.json). Actual screenshots: [main menu](title-clean.png), [Settings](settings-working.png), [Codex](codex-working.png), [Credits](credits-working.png). Software Chromium WebGL2/SwiftShader, not a hardware performance certification. Earlier ready-gate screenshots elsewhere are historical, not current UI.

Reproduce after building and starting `npm run preview -- --strictPort`:

```sh
MENU_VERIFICATION_DIR=docs/menu-verification/direct-title LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-menu-navigation.cjs
```

Optional browser tools/library setup: [evidence guide](../README.md). The isolated test profile does not use the user's browser saves.
