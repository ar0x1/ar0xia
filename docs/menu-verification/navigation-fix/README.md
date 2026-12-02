# Simplified title and screen navigation fix

## Changes

Removed the requested top archive/live-world strip, footer build/prototype/key hints, title checkpoint card, side story text and basin coordinates. The main logo/navigation and Support link remain. Continue still uses the real checkpoint; full cards and save tools remain under Load / Saves. Gameplay/save schemas are unchanged.

Settings, Codex/Gallery and Credits now ship in the main menu bundle, with no separate dynamic screen fetch. The reported error showed a failed request for an old hashed SettingsScreen file; rebuilds can remove such files from a preview while an existing tab still references them. The corrected build removes this navigation-time dependency rather than automatically reloading and risking unsaved progress. **Reload an already-open old tab once to load the correction.** This is not a claim to have audited the remote host's historical network logs.

## Actual verification

- `npm run typecheck`: passed.
- `npm run test`: 25 suites / 207 tests passed (21.06s).
- `npm run build`: passed (128 modules / 4.58s); no SettingsScreen/CodexScreen/CreditsScreen output chunks. App 425.17kB raw / 133.50kB gzip, CSS 39.55 / 9.64kB. These replace the initial handoff's lazy-chunk measurements.
- `verify-menu-navigation.cjs`: passed, errors `[]`. Real clicks open all six Settings tabs, Codex/Gallery and Credits, return to Title, reload and repeat. Also checks Load / Saves, New Journey and Pause → Settings → Pause. Requests for separate screen chunks are deliberately aborted: **zero requests were made**.
- `verify-menu-layout.cjs`: passed, errors `[]`; no horizontal overflow at 1280×720, 2560×1080, 3840×2160 or 390×844; reduced-motion checks and simulated gamepad device detection pass. The removed footer is not used to detect gamepad input anymore. This is software Chromium layout testing, not hardware/mobile certification. Palette results are inherited conservative color checks, not a new full accessibility audit.

Screenshots: [Title](title-clean.png), [Settings](settings-working.png), [Codex/Gallery](codex-working.png), [Credits](credits-working.png). Raw results are in `results.json` and `layout/layout-results.json`. The historical initial handoff artifacts outside this folder remain unchanged.

## Reproduce

After `npm run build`, serve with `npm run preview -- --strictPort`, then:

```sh
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-menu-navigation.cjs
MENU_VERIFICATION_DIR=docs/menu-verification/navigation-fix/layout AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-menu-layout.cjs
```

Optional browser-tool/library setup follows [the existing evidence guide](../README.md). Tests use isolated profiles, not the user's saved browser session. `MENU_URL` overrides the preview URL.
