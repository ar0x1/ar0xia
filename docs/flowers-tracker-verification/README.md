# Grounded flowers and minimal quest HUD

## Changes

- Wildflowers had the same instance-transform bug as meadow grass: Three r187 applies instance transforms before `positionNode`, so fading the entire position was dragging ground translations toward the world origin. Each flower cluster now fades around its own immutable `flowerRoot` attribute. Roots use 48,000 bytes at the existing 4,000-instance capacity, allocated once. Quality changes retain the same transform/root prefix; no extra draw or per-frame buffer allocation.
- Added three small green stems per cluster. Previously the geometry contained only blossom heads suspended above grass; they now visibly connect to the terrain. Stem roots do not sway; upper stems and petals bend gently. Petals retain their original instance palette/glow; stems are green and non-emissive. Terrain, physics, placement exclusions and gameplay schemas are unchanged.
- Replaced the large journal banner/card with a compact two-line tracker: small title with inline direction/distance, then one objective line. Removed the eyebrow, oversized serif heading, repeated location prose and “Survey route” footer. Long text ellipsizes rather than growing the HUD; its full text is retained in the accessible button label/hover title and full journal.
- Clicking the entire summary (or pressing L in gameplay) opens the existing complete quest journal. The summary is at least 48px high; the optional waypoint-clear button has a 44px-wide target. The map/quest systems and objective progress remain unchanged.

## Actual verification

- `npm run typecheck` passed.
- `npm run test`: **26 suites / 212 tests passed** (22.14s recorded run), including actual generated flower geometry/root/terrain/stem/preset/disposal checks.
- `npm run build` passed: **128 modules / 4.40s**.
- `scripts/verify-flowers-tracker.cjs`: **passed, errors []**, production preview in isolated Chromium WebGL2/SwiftShader.
  - Tracker measured **280×49px** at 960×600 and 1280×720; **260×49px** at 390×844, without horizontal overflow.
  - Real click opens the full initial quest details and objective list. The initial HUD story title is “The Unsent Season”; its first journal quest is “A Signal Beneath the Chimes”.
  - Actual map click sets a waypoint; compact HUD clear control removes it.
  - Flower shader compiles and renders; Low **1,680** / Medium **2,720** flower instances have **zero root/matrix mismatch**. Stem-base and petal geometry are present.
  - Captured daylight meadow and the reported night/forest conditions. This is not hardware performance, WebGPU, all-terrain visual or full accessibility certification.

Screenshots: [compact quest tracker and planted flowers](01-compact-quest-meadow.png), [night forest flowers](02-rooted-forest-flowers.png). Raw assertions/layouts: [results.json](results.json). Historical screenshots elsewhere retain their original pre-fix appearance.

## Reproduce

After optional browser tooling setup from [the existing guide](../menu-verification/README.md):

```sh
npm run typecheck
npm run test
npm run build
npm run preview -- --strictPort
# Separate terminal:
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-flowers-tracker.cjs
```

`AR0XIA_BROWSER_TOOLS`, `FLORA_URL` and `FLORA_VERIFICATION_DIR` override tool directory, preview URL and output folder. Test profiles do not use the user's browser saves.

## Changed files

- `src/world/RegionFloraSystem.ts`: root-relative flower fade, rooted stems, stem/petal material attributes and accurate geometry accounting.
- `src/ui/RpgInterface.ts`: compact summary markup, full-journal click action, accessible complete labels and retained waypoint controls.
- `src/styles/main.css`: restrained two-line tracker, responsive bounds and focusable controls.
- `tests/visual-fixes.test.ts`: actual flower terrain/root/stem/preset/disposal regression.
- `scripts/verify-flowers-tracker.cjs`: rendered-world and HUD interaction/layout tests.
- `README.md`, `CHANGELOG.md`, `docs/known-issues.md`: follow-up behavior/evidence notes.
- `docs/flowers-tracker-verification/README.md`, `results.json`, `01-compact-quest-meadow.png`, `02-rooted-forest-flowers.png`: report, raw results and actual captures.
