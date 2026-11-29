# Azure Dragon Katana integration

> Historical import evidence. Current tree materials/LOD and equipped weapon are documented in [the rendering correction](../rendering-optimization-verification/README.md).

## Source and provenance

User-selected source: <https://github.com/ar0x1/ar0x-assets/blob/main/3D%20models/azure_dragon_katana.glb>

- Source file commit: `2c633da33f822a30732bb2472f26f25cccba0acf`.
- Source Git blob: `edc9f3d46c105cd01f0e28f5943a4cfd326b5460`.
- Local GLB: `public/assets/models/azure-dragon-katana.glb`, **536,460 bytes**, exact source bytes (only filename normalized).
- SHA-256: `1c814a6581c1ccc8b9506a5bdb94bf172959b66afbf115a564483ca26513879c`.
- Provenance sidecar: `public/assets/models/azure-dragon-katana.source.json`.
- Self-contained GLB 2.0: no external images/buffers/decoder extensions. **147 meshes / 11 PBR materials / 21,192 position vertices**. Original blue/silver colors, metallic/roughness values and emissive accents are retained, not overwritten by the prototype vertex-color sword material.

This is a **user-supplied imported asset**, not claimed to be original project-generated art. No license declaration was found in the source repository root or GLB metadata at import. User supplied it for this integration; distribution rights need confirmation before a public/commercial release. Adding provenance/credits does not grant a license. Original source bytes/materials are preserved rather than silently reauthored.

## Integration

- Added a manifest entry and a visual `AZURE_DRAGON_KATANA_WEAPON` that reuses the existing sword combat archetype's **same combo/heavy definitions, timing, damage, hitboxes and cooldowns**. The existing temporary-combat-archetype flag remains; this is not a katana combat rebalance.
- The existing `WeaponVisualAttachment` mounts it to **HandR**. A child art transform rotates source +Y to socket +Z, centers the upper handle at the palm and scales the model to **0.85**. The correction is inside the socket, so the existing equipment-scale behavior and procedural fallback are unchanged.
- Main gameplay uses this imported visual. RPG item IDs (`blade`, `needle`, `floodedge`) and save schemas are unchanged. The starter `blade` is now displayed as **Azure Dragon Katana**, still with its original **+6 attack**. Other sword equipment keeps its own names/stats while using the same shared sword visual, as before.
- The old project-generated `aether-astral-blade.glb` remains available for historical tests/archetypes, but is no longer the main engine's equipped visual.
- Imported materials/geometry remain owned by the source AssetManager GLTF handle. Clones share those resources; source handles release on unequip/dispose. Added revision checks prevent a late asynchronous load from attaching/leaking after unequip/shutdown.
- Credits identify the imported weapon source. The combat HUD shows the weapon name without the redundant “Wayfarer ·” prefix to leave space for dodge/HP readouts.

## Actual verification

- `npm run typecheck`: passed.
- `npm run test`: **27 suites / 216 tests passed**, recorded **23.03s**.
- `npm run build`: passed, **128 modules / 5.11s**.
- New `tests/katana.test.ts`: exact binary hash/self-contained format, unchanged combat definitions, actual GLB parse/HandR mounting/original PBR material retention/grip alignment, procedural load-failure fallback, disposal during pending load and resource cleanup.
- `scripts/verify-katana.cjs`: **passed, errors []** on the production preview, isolated Chromium WebGL2/SwiftShader.
  - Local model fetch HTTP 200; imported model present, no procedural fallback.
  - All **147 meshes / 11 source materials**, parent **HandR**, scale **0.85**.
  - Real keyboard **J/K** attacks emitted unchanged `sword-light-1` / `sword-heavy-cleave` move IDs.
  - Actual inventory unequip/re-equip changes visibility without losing the attachment.
  - HUD shows the correct name without overlapping dodge/HP controls.
  - Shutdown leaves **0 resident assets / 0 ECS entities**.

Actual screenshots: [equipped in-world](01-katana-equipped.png), [light attack](02-katana-light-attack.png). Raw output: [results.json](results.json). A fixed camera and deterministic manual simulation steps are used for the attack capture; no gameplay camera/timing modifications are shipped.

### Limits

The source has 147 separate meshes; this import preserves them, not an unrequested optimized derivative. It increases draw submissions and adds ~524KiB of source model payload versus the old ~13KiB prototype. Target-hardware profiling/batching remains future work. This is **not** WebGPU/hardware FPS, all-animation hand-contact, or production licensing certification. Existing character/attack animations remain prototypes.

## Reproduce

After optional browser tooling setup from [the existing guide](../menu-verification/README.md):

```sh
npm run typecheck
npm run test
npm run build
npm run preview -- --strictPort
# Separate terminal:
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-katana.cjs
```

`AR0XIA_BROWSER_TOOLS`, `KATANA_URL` and `KATANA_VERIFICATION_DIR` override tooling, preview URL and output directory. The test browser uses an isolated profile, not the user's browser saves.

## Changed files

- `public/assets/models/azure-dragon-katana.glb`, `azure-dragon-katana.source.json`: exact imported asset and provenance.
- `src/assets/EnvironmentAssetPipeline.ts`: local model manifest entry.
- `src/gameplay/combat/WeaponTypes.ts`: katana visual definition, optional model material/transform support, safe pending-load disposal.
- `src/core/EngineApp.ts`: equip/use the katana visual through existing ports.
- `src/gameplay/rpg/RpgContent.ts`: starter display name/description, stable ID/stats.
- `src/ui/CombatHud.ts`: avoid redundant prefix crowding the longer weapon name.
- `src/ui/menu/screens/CreditsScreen.ts`: imported asset attribution.
- `tests/katana.test.ts`, `scripts/verify-katana.cjs`: unit/integration and production browser regressions.
- `README.md`, `CHANGELOG.md`, `docs/known-issues.md`, `docs/M9-world-content-catalogue.md`: current asset provenance, limitations and evidence links.
- `docs/katana-verification/README.md`, `results.json`, `01-katana-equipped.png`, `02-katana-light-attack.png`: this report, raw results and actual captures.
