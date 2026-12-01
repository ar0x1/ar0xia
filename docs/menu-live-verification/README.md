# Live-world menu revision

Current menu verification, superseding the illustrated-background screenshots in
`../menu-cinematic-verification/`.

## Changes

- Deleted title key art, its DOM/CSS, camera cuts/fade overlay, and both requested title lines.
- Existing world renderer and menu clock stay live; one bounded continuous scenic camera, including Low quality. Gameplay simulation remains frozen. Reduced motion stops the camera.
- Shared teal/gold page chrome, licensed local icons, responsive Settings categories, real Codex collection filters/search, honest empty Gallery, current/backup checkpoint cards and static manually scrollable Credits.
- Normal Back via keyboard, pointer and controller; no Credits roll or hold-to-skip. No save schema, gameplay, combat, physics or world-generation changes.
- Kenney Game Icons (five unmodified PNGs, CC0) and additional pinned Lucide SVGs. Local licenses and immutable archive/source provenance: `public/assets/ui/SOURCES.json`.

## Executed checks

- `npm run typecheck`: PASS.
- `npm test`: 34 files, 248 tests PASS (including continuous-camera and local-asset tests).
- `npm run build`: PASS.
- `scripts/verify-menu-pages.cjs`: PASS, no browser/console/network errors. Actual Low-quality camera position and menu-clock changes while gameplay ticks stay zero are recorded in `pages/results.json`. All six Settings tabs, FOV/mute, reduced motion, 320/390px page widths, Codex filters/search/empty Gallery, empty saves, static/manual Credits and immediate Enter/simulated gamepad A Back checked.
- `scripts/verify-menu-cinematic.cjs`: updated for live world; PASS, no errors. Six title viewports (320–2560px), keyboard/first focus, local fonts/icons, mute persistence, 44px title controls, readable font/150% scale, reduced motion, New Journey → real checkpoint → Continue all pass. See `title/results.json`.
- Existing `scripts/verify-menu-data.cjs`: PASS in isolated storage, no errors. Real graphics rollback, current/backup capture, export/download, backup load/position restore, New Journey backup preservation, native JSON import, selective delete and typed reset. See `data/results.json`.

Screenshots under `pages/`, `title/` and `data/` are production-build browser captures.
Desktop Settings/Codex/Saves/Credits and portrait layouts reviewed. These are Chromium
WebGL2/SwiftShader tests, not hardware FPS measurements, physical-controller tests,
WebGPU coverage, or physical-phone certification. No new 100-pause-cycle claim.

## Reproduce

Run `npm run build` and `npm run preview` (port 4173). Browser scripts use Playwright
and `@sparticuz/chromium` installed separately outside runtime dependencies. Set
`AR0XIA_BROWSER_TOOLS` to their package directory (default `/tmp/ar0xia-browser`).
This sandbox also needs `LD_LIBRARY_PATH=/tmp/al2023/lib` for bundled Chromium.
Run each script with Node; optionally set `MENU_VERIFICATION_DIR` to a scratch
output directory. Data verification needs that output directory created first.
Destructive save actions run only inside fresh isolated browser storage.

## Follow-up: Settings text cleanup

Removed the requested Graphics renderer banner and footnote, Audio synthesis
paragraph, Gameplay camera/prototype paragraph, Accessibility motion/font
paragraph, and title Sound button (including its subscription and CSS).
Settings audio/mute controls remain functional. The title browser harness now
expects no Sound button instead of testing that removed control.

Follow-up validation: typecheck, 34 files / 249 tests, and production build PASS.
Updated `verify-menu-pages.cjs` also PASS with no browser errors: checks every
category for the removed text, checks no title Sound button, and exercises real
FOV/mute/reduced-motion controls plus existing page navigation. Fresh results and
title/Graphics screenshots are under `settings-cleanup/`; the earlier screenshots
above document the preceding revision.

## Follow-up: unused image audit

Audited all 26 standalone runtime UI PNG/SVG files against source references,
including dynamically selected icons. Removed only `icons/volume-2.svg` and
`icons/volume-x.svg` (919 bytes total), orphaned by the removed title Sound button.
All remaining 24 runtime images are referenced. Kept the save-delete trash-can
icon, source character textures required for reimport, licensing/provenance,
and documentation screenshots; those are not unused runtime artwork.

Typecheck, 34 files / 250 tests, build, and `verify-menu-pages.cjs` PASS after
removal; browser run reported no console, page or failed-network errors. Browser
scratch output: `.cache/menu-redesign/unused-images/` (not committed).
