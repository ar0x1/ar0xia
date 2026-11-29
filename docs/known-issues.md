# Current known issues and production gates (M9 + menus)

## Current world-presentation policy
- Rain is intentionally removed at user request. Old rain IDs remain save-compatible but normalize to cloudy; the optional storm-shelter ambient event no longer starts naturally. Weather-related story names/lore are unchanged.
- Startup HP now fills after final RPG stats. In-session damage/equipment behavior remains unchanged. Grass distance fade is root-anchored and haze is reduced/capped; coarse terrain/foliage art remains prototype and still needs broad human visual QA. [Verified behavior](world-presentation-verification/README.md).

- Flower clusters now fade around their own roots and include stems; the quest HUD is a compact two-line summary with full journal access. [Follow-up evidence](flowers-tracker-verification/README.md). As with grass, this does not replace the coarse terrain/prototype flora with final production art.

## Imported Sasha character
- Main avatar now uses the user-selected Sasha FBX and three uploaded textures, converted offline with Quaternius CC0 animations. Character/texture rights remain unverified; CC0 animation terms do not grant model/texture rights. [Sources and actual checks](sasha-verification/README.md).
- 140 joints / 4 skinned surfaces / ~7.4MiB runtime GLB; three 2048² maps add an estimated ~64MiB including mips. Hardware/GPU/mobile profiling remains open.
- Smooth transitions, loop seams, bounded stride-speed scaling and sampled contact checks are implemented; no terrain-aware foot IK, two-hand weapon IK, hair physics or all-pose contact certification. Four sword aliases reuse one retargeted motion with different timings, not a bespoke four-move animation set.

## Imported katana visual
- Azure Dragon Katana is user-supplied, not original project-generated art. Source root/GLB metadata did not declare a license at import; confirm distribution rights before release. Source/hash are recorded with the GLB.
- Original 147 source meshes/material appearance are retained; no draw-call/hardware FPS optimization claim. Existing character/attack animations remain prototype and need broad hand-contact/art review. [Actual checks](katana-verification/README.md).

## Waterline Archive interface
- Functional title/pause/settings/save flows are tested; see [menu report](menu-completion-report.md). A two-image title cross-dissolve is not shipped: the existing camera uses a masked fade-through.
- No soundtrack, unlockable gallery art or historical residents-met ledger; UI labels these gaps. Existing camera has no shake and automatic target acquisition was not added to combat.
- New menu typography supports UI scale; legacy RPG panels retain their existing pixel layout. Physical controller, screen-reader/full WCAG and target-GPU/browser certification remain open.
- 100 keyboard cycles retained 42 listeners and 313 DOM nodes; useful bounds, not full heap/long-soak leak proof. Latest software callback max 4.7ms exceeds the aspirational 1.5ms budget. Do not claim a hard no-dropped-frame guarantee.
- Checkpoints remain separately transactional RPG/world/metadata databases. Crash consistency across them and missing/stale historical thumbnails are documented in the architecture. Earlier playtime cannot be reconstructed.
- Checkpoint load/import/new journey intentionally reloads the whole engine; no seamless in-place reset is claimed. Journey wipe retains preferences, as the dialog says.


## Measured performance / architecture
- Software-browser on-foot streaming saw a 17.5ms maximum mount batch; between-cell 3ms checks do not preempt expensive cells. Split terrain/prop jobs or workers and measure on target hardware before promising 60FPS.
- Cold saved-position safety rings can take ~200–240ms; they are built during initialization. Map bearings are not fast travel.
- Original basin shell remains resident. New cells and encounters truly unload; do not describe the entire map as fully sector-streamed.
- No shipped floating-origin rebase, worker/CDLOD terrain pipeline or sophisticated horizon impostor/fade system. Coordinates stay under 1km for this finite expansion. Some distant cell/foliage appearances may still be perceptible in clear sightlines; human perimeter/art QA remains necessary.
- Eight-cycle resource baselines are stable, but small JS heap drift remains. Not an hours-long soak or proof against all leaks. No physical VRAM/GPU-timestamp capture.
- Three/Rapier payload remains large. No new runtime dependency or external texture download was added in M9.

## Content / art
- Both additions are playable prototypes, not final production-complete major regions. Routes, settlements and quest encounters are authored; remote perimeter content is sparse.
- Architecture, plants and attachments are original simple runtime kits. Source enemy/civilian/wildlife rigs and clips are shared prototypes. Bespoke costumes, boss/enemy clips, production material detail and animation-contact polish still need real asset production.
- Five building shells per new settlement; no house interiors or fake door interactions. Small Hushroot/Lowtide shelters are walk-in cut-and-cover rooms, not full portal-streamed caves/dungeons.
- Coastal water/cascade are lightweight prototype surfaces, not an ocean, swimming, boats, fluid simulation or advanced shoreline renderer.
- Sluice/key/ring interactions are functional but simple single-action exploration, not a complex puzzle campaign. Lore does not imply a simulated global water network.
- Regional ambience is original procedural synthesis/mix adaptation, not final recorded/licensed stems, soundtrack or voice acting. Headless automation does not certify listening quality.
- Ordinary enemy combat HP resets when a region reactivates; boss defeat and one-time rewards persist. No persistent regional economy/crafting/multiplayer system.

## Verification limits
- Chromium WebGL2 SwiftShader actual rendered tests pass. Hardware WebGPU, PC hardware targets, browser matrix, real mobile input/thermal/performance and long human traversal/soak remain unverified.
- PC keyboard/mouse is primary. No native Android port or touch combat scheme. 'Mobile preparation' must not be marketed as mobile release readiness.
- Automated content tours position via navigation ports; boundary crossings are actual W/D movement. Boss/elite attacks use real keyboard input/damage, with repeated encounter positioning. This is not an uninterrupted human-completed campaign run.
- Production hosting/security headers/network and legal clearance for release require deployment review. Existing dependency/transcoder licenses still apply.

## Fixed during M9 QA
- Invalid quest reward item blocked coastal turn-in: corrected to registered unique equipment, covered by definition validation and actual turn-in.
- Enemies fell through unloaded terrain: collision-residency dormancy and regression evidence added.
- Pending model load could allocate after unload/shutdown: source-before-instance allocation and immediate ownership/cancellation, deferred-source unit test and actual pending-shutdown browser check added.
- Expanded positions were clamped/rejected as basin-only: schema-2 migration/world-bound validation; extension reload and historical saves verified.
- Terrain edge normals/subdivision contacts: shared world derivatives and hidden skirts; exact shared-edge tests and grounded pass traversal.

**Next phase requires explicit approval. Do not treat remaining gates as already verified.**
