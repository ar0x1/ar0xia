# Startup health, rain removal, grounded grass and lighter fog

## Fixes

- **Full startup HP:** the combat body starts at 120 HP, while RPG load applies a derived max of 240+ without filling it. `EngineApp` now calls the existing full-health initialization immediately after RPG load applies the final level/equipment stats. This happens once at startup/reload, **not** on every equipment/stat change. No HP/save-schema or damage-formula change.
- **Rain removed:** automatic weather uses clear/cloudy/fog only. Legacy `rain`/`heavy-rain` identifiers still validate in old snapshots but normalize to cloudy on select, step and restore, with rain/wetness zero immediately. Rain geometry has no drop buffer/draws; the compatibility handle is hidden. Ambient rain gain is zero. DEV controls list dry weather only. Old storm-shelter event records remain valid; that optional ambient event no longer starts naturally. No quest depends on it. Story/lore item names mentioning rain are preserved.
- **Grass anchored:** Three r187 applies instance transforms before the custom position shader. Scaling `positionLocal` by distance fade was also scaling the world/terrain translation toward the origin. The shader now scales around a per-instance `grassRoot`, preserving ground position at every fade. Roots are updated alongside matrices during CPU compaction, with a fixed extra 12 bytes per allocated clump (at most 198,000 bytes at the 16,500 capacity), not per-frame allocations. Centered regional cone-grass bottoms are also anchored according to each random height, rather than a fixed vertical offset. Terrain generation/physics are unchanged.
- **Lighter fog:** base haze is 45% of the previous density; weather multiplier is `1 + 1.2*fog + 0.2*cloud` rather than `1 + 8*fog + cloud`, capped at 0.0035. Low preset at maximum weather is 0.003132 instead of 0.029. Valley mist weight is 0.05 rather than 0.2. Time of day, cloud lighting and subtle distant atmosphere remain.

## Verification actually run

- `npm run typecheck` passed.
- `npm run test`: **26 suites / 211 tests passed**, recorded 21.34s.
- `npm run build`: passed, **128 modules / 4.52s**.
- `scripts/verify-world-presentation.cjs`: **passed, errors []** on production preview. Real browser shader compilation/rendering, fresh startup **240/240**, genuine service damage **240 → 210**, level/equipment sync retains **210** (does not heal), then persisted level-3/tidecoat reload **328/328**. Old full-intensity storm checkpoint reload is immediately cloudy/rain=0/wetness=0. Direct intensity=1 presentation update still has 0 draw vertices and no rain sound. Max-weather Low haze measured 0.003132. Grass compaction tested in the rendered world: 469 submitted roots exactly match ground translations.
- New unit tests cover all-preset fog caps, rain presentation/disposal, actual generated ground-root attributes and root/matrix synchronization through empty/re-entry compaction. Existing living integration now verifies dry weather and legacy storm restoration. Persistence validators still accept legacy weather IDs.
- Historical M6/M9 browser rain assertions were adapted to the explicitly requested removal. Those full historical scripts were **not rerun for this follow-up**; the focused production browser suite and all unit/integration tests above were run. Historical rainy screenshots elsewhere are prior-build evidence, not current behavior.

This is software Chromium WebGL2/SwiftShader at 960×600, **not hardware WebGPU or an exhaustive all-terrain visual certification**. Geometry and rigs remain existing prototype art. Existing coarse terrain triangulation and foliage density are unchanged; this fix addresses the incorrect distance-transform and regional base offset, not an art replacement.

Actual screenshots: [clear meadow / full fresh HP](01-clear-meadow.png), [restored full HP / dry world](02-restored-full-health-dry-world.png). The latter is a normal restored-world capture; the max-fog uniform assertion is in [raw results](results.json), not a claim that this screenshot freezes the maximum-fog fixture.

## Reproduce

```sh
npm run typecheck
npm run test
npm run build
npm run preview -- --strictPort
# In another terminal, with optional browser tooling already set up:
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-world-presentation.cjs
```

Optional tools/library setup follows [the existing evidence guide](../menu-verification/README.md). `AR0XIA_BROWSER_TOOLS`, `WORLD_URL` and `WORLD_VERIFICATION_DIR` override tool directory, preview URL and output directory. The browser uses an isolated test profile; it does not alter the user's browser saves.

## Changed files

| Files | Role |
| --- | --- |
| `src/core/EngineApp.ts` | Full HP after final startup stats |
| `src/world/living/WorldState.ts` | Active dry weather set and legacy normalization |
| `src/world/living/LivingWorldEngine.ts` | Normalize old weather on restore |
| `src/world/living/WeatherPresentation.ts` | Remove rain buffers/draws, retain disposable compatibility handle |
| `src/audio/WorldAmbientAudio.ts` | No rain sound |
| `src/debug/LivingWorldDevTools.ts` | Dry-only weather choices |
| `src/rendering/VegetationSystem.ts` | Ground-root attribute and root-relative distance fade |
| `src/rendering/GrassInstanceBuffer.ts` | Synchronize ground roots with compacted transforms |
| `src/world/RegionalWorldSystem.ts` | Anchor centered cone grass to ground |
| `src/rendering/LightingAndAtmosphereSystem.ts` | Bounded lighter haze and reduced valley mist |
| `tests/visual-fixes.test.ts` | New targeted regression tests |
| `tests/world/living/WorldSimulation.test.ts` | Updated dry weather/audio policy tests |
| `tests/world/living/LivingWorld.integration.test.ts` | Real legacy storm normalization and no-rain integration |
| `scripts/verify-world-presentation.cjs` | Focused production browser checks |
| `scripts/verify-m6-browser.cjs`, `scripts/verify-m9-browser.cjs` | Adapt historical rain assertions to new policy |
| `README.md`, `CHANGELOG.md`, `docs/known-issues.md` | Current behavior and evidence links |
| `docs/world-presentation-verification/README.md`, `results.json`, `01-clear-meadow.png`, `02-restored-full-health-dry-world.png` | This report, raw results and actual captures |
