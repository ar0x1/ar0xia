# AR0XIA — M7 Completion Report

**Version:** 0.7.0 · **Date:** 2026-11-28\
**Status:** RPG opening and game interface implemented and verified. **Stopped at M7; M8 requires explicit approval.**

## 1. RPG architecture

Added independent quest, inventory/equipment, progression, rewards and dialogue services under `src/gameplay/rpg/`, with authored content separate from logic. `RpgRuntime` adapts existing typed NPC/exploration/combat events and world ports into those services. `RpgInterface` observes state and delegates actions; it does not implement quest counters or award items. Existing ECS/Three/Rapier/input/assets and M0 architecture are retained. No new runtime dependency.

Detailed contracts: [M7 architecture, input and save design](architecture/M7-rpg-and-interface.md).

## 2. Quest system

Four finished introductory surveys:

| Survey | Type | Real objectives / completion |
| --- | --- | --- |
| **A Signal Beneath the Chimes** | Main | Promise to Mira → reach Sunbreeze crossing → defeat construct → inspect Helios terminal → collect Unsent Seed → return conversation |
| **Water Has a Memory** | Side | Oren’s request → listen at actual Windchime well → rewarded return |
| **Margins of the Atlas** | Exploration | Three unique landmark attunements, including pre-accept discoveries |
| **An Evening Without Alarms** | Side / world event | Attend M6’s real evening circle near the gathering point in the appropriate time/weather |

Definitions support prerequisites, category, multiple objectives, ordered dependencies, quantities, marker coordinates and rewards. Active/ready/completed state, pinning and history persist. Optional side surveys support explicit failure/retry at the service boundary; the small authored opening does not impose artificial failure timers. Quest journal shows every objective and reward. Terminal interaction before acceptance/combat cannot manufacture the artifact.

## 3. Original story framework

**The Unsent Season** introduces the Wayfarer—a traveler with a blank survey book—Windchime’s cartographer Mira, the ancient Star-Singers’ water network and the later Helios relay. Its impossible report of tomorrow’s rain leads to a memory capsule: someone asked for the channels to remain open, but no one received the message.

The opening concludes with the warning brought home. The player chooses to share it directly or preserve the untouched source and publish an account. Mira’s subsequent lines and the character record reflect that choice. This is a small completed chapter with an unresolved source mystery, not a placeholder campaign. Story, settlement history, future structure and character context are authored in `RpgContent.ts` / `DialogueContent.ts`; all new writing is original AR0XIA material.

## 4. Dialogue and NPC interactions

Deterministic node/choice dialogue supports speakers, sequences, conditional choices, guarded actions, completion and close events. Actual M6 F interactions select quest-dependent lines. Mira is precise and reflective; Oren practical and musical; Lumi, Tavi, Sena and Elio each have distinct authored conversational lines. No LLM, remote text service or recorded dialogue dependency.

World pauses during conversations. Visible keyboard-focusable choices accept/return quests and make the story decision; leaving with Escape does not grant a reward.

![Mira’s actual in-game dialogue](M7-verification/02-mira-dialogue.png)

## 5. Inventory and items

Nine original item definitions cover all six requested categories: Dawnleaf infusion, Quiet alloy, Glasswing chime, the Unsent Seed, Wayfarer blade, Chimekeeper blade, Surveyor circlet, Windwoven coat and Mira’s field note. Stable IDs, quantities, bounded stacks, 24-stack capacity, atomic add/remove, readable descriptions and typographic icons are functional. Category filtering, name/category sorting, inspection, infusion use and appropriate one-item discard work.

The real browser used an infusion to restore **97 → 187 HP**. At full HP or while defeated it does not consume an item. Quest evidence cannot be discarded; worn equipment cannot be removed from ownership. Collectibles come from recorded places and alloy from first construct salvage.

![Inventory](M7-verification/09-inventory.png)

## 6. Equipment and combat integration

Weapon/head/body slots reference owned compatible inventory pieces. Equip, replace and unequip synchronize without duplication; gear and ownership persist. Stats change actual maximum HP, weapon base attack and all current damage-element resistance calculations. Raising maximum HP does not grant free current HP, preventing equip/unequip healing exploits.

The existing attached shortsword GLB/socket is reused; the reward blade has a small visual scale distinction, and an empty weapon slot hides it. Head/body have real stats but no new worn meshes. Real combat verification measured heavy attacks **54 → 88 damage**, incoming construct damage **22 → 19** after progression/reward equipment.

## 7. XP, levels and character progression

Ten configurable cumulative XP thresholds drive levels and level-up events. Base health/attack/defense grow by level; gear adds bonuses. Level/stats derive from saved XP and owned gear rather than trusting stale saved totals. Enemy, quest, exploration and event rewards all feed the same progression service.

The equipped browser fixture reached **level 3, 343 maximum HP, 46 attack, 13 defense**. The final four-survey saved journey held **530 XP**. The character screen shows actual numbers, remaining XP, story decision, and the existing rigged player/attached weapon reframed in the paused world—no duplicate model or secondary renderer.

![Character screen with actual world model](M7-verification/08-character.png)

## 8. Central reward system

One idempotent reward service handles XP and item bundles from quests, construct salvage, discoveries, the artifact and the evening gathering. Stable persisted claim keys prevent duplication after repeated interactions or reload. Inventory capacity/stack checks preflight the whole bundle before any claim/XP/item mutation; rejected rewards remain retryable.

The opening has first-salvage rewards per stable enemy spawn, not an unlimited respawn economy. Reload/revisit assertions proved terminal/Mira interactions do not add XP or a second artifact/reward blade. Corrupt-envelope fallback and reward-capacity behavior are covered by automated tests.

## 9. Game HUD, menus and settings

A restrained teal/parchment/gold atlas replaces the old default toolbar/control-card presentation while preserving the existing systems. HUD includes the existing pooled HP/dodge/target/combat feedback, level and tracked objective/distance/cardinal bearing, with F interaction readiness. Menus provide **Character / Inventory / Equipment / Quests / Map / Settings**, plus pause/resume, manual save and a functional return-to-main-menu/continue flow.

Central keys: **Esc menu, I inventory, L quests, B character, H equipment, Y map**. Existing WASD/mouse/combat/F remain unchanged. UI contexts clear held input and block movement/combat, focus wraps with Tab, Escape remains usable from form controls, and visibility restoration cannot resume the world behind a menu. Audio mute affects existing combat/ambience and new RPG cues. Graphics cycles real engine presets. Settings are honest session-local controls; there are no decorative unimplemented switches.

## 10. Regional map and navigation

The north-up SVG map uses actual M4 zone centers, path polylines and landmarks over the real 576m region. It shows actual player position, current Mira/Oren positions, discovery state and tracked objective markers. Click-to-place or keyboard-accessible named-landmark selection creates a personal bearing/distance; clearing works. This is navigation guidance, **not** fast travel, collision-aware route finding, a new geography system or a mock map.

![Regional map](M7-verification/11-regional-map.png)

## 11. Persistence and M6 compatibility

RPG schema 1 saves quests/progress/history/pin, inventory, equipment, XP, discoveries, story choices, reward ledger and checkpoint position in **`ar0xia-rpg`**. Existing **`ar0xia-world`** schema/database/current+backup layout remains unchanged. Both use shared validated/checksummed save adapters and atomic IndexedDB current/backup transactions. Current/backup validation rejects invalid versions, ownership, stack counts, coordinates and quest/reward coherence.

Domain writes debounce 700ms; moved-location checkpoints run every 15 simulation seconds, never every frame. Manual Save and pagehide request flushes. Failed storage leaves play in memory with a visible status. Discovery visuals/attunements restore; stats/level recompute.

Actual browser reload compared the entire saved RPG state exactly and subsequently rechecked reward idempotence. **Production also loaded the genuine unmodified M6 historical verification snapshot with all 24 actor identities**, while independently starting a new RPG journey. Current HP/combat phase/open dialogue/waypoints/filters/settings are not saved; reload is not mid-combat continuation. A last asynchronous page-close write is not guaranteed—autosave/manual save define durability.

## 12. Files added and updated

**New domain files:** `RpgTypes`, `RpgContent`, `InventoryService`, `ProgressionService`, `QuestService`, `RewardService`, `DialogueService`, `DialogueContent`, `RpgService`, `RpgPersistence`, `RpgRuntime` in `src/gameplay/rpg/`.

**New presentation/testing:** `src/ui/RpgInterface.ts`, `src/audio/RpgFeedbackAudio.ts`, `tests/rpg.test.ts`, `scripts/verify-m7-browser.cjs`, `scripts/verify-m7-production.cjs`, this report, architecture document and `docs/M7-verification/` evidence.

**Integration updates:** `EngineApp`, `EngineEvents`, centralized `InputManager`/`KeyboardMouseAdapter`, `WorldSaveStore` optional database namespace, `WorldAmbientAudio` immediate mute, `CombatHud` real equipped-weapon label, `LivingWorldHud` talk readiness, `ExplorationSystem` attunement restore, `RegionConfig` coherent inhabited-village notice, main CSS, engine config/title/package/lockfile, README and CHANGELOG.

All work remains on the existing session branch. Earlier untracked project files and milestones were preserved. No commit/push/PR was required or performed.

## 13. Actual verification performed

Before implementation: strict typecheck, all **58** M6 baseline tests and actual rendered boot with zero page errors. After implementation: strict typecheck, **22 suites / 73 tests**, production build (**94 transformed modules**) and serial rendered browser/production checks passed.

[Reproduction and caveats](M7-verification/README.md) · [main browser results](M7-verification/browser-results.json) · [production + historical M6 save](M7-verification/production-results.json).

### 24-point acceptance evidence

| # | Area | Performed evidence |
| --- | --- | --- |
| 1 | Previous architecture/baseline | M0/M6 source inspection, 58 baseline tests, baseline render |
| 2 | Modular domain separation | UI-free services, strict typecheck, domain suite |
| 3 | Quest definitions/categories/prerequisites | Main/side/exploration definitions, prerequisite tests |
| 4 | Activation/multiple/ordered objectives | Real Mira choice; out-of-order protection test |
| 5 | Talk/reach objectives | Actual F conversation and crossing coordinate traversal fixture |
| 6 | Defeat objective | Actual K heavy attacks, hit detection/HP defeat event |
| 7 | Interact/collect objective | Actual terminal F → owned artifact, no manually set counters |
| 8 | Discovery/world-event objectives | Actual landmark F interactions and M6 evening-circle observation |
| 9 | Completion/history/failure/pinning | Four completed browser histories; side-failure/retry/pinning tests |
| 10 | Completed original opening | Accept → combat → recover → return → story choice/conclusion |
| 11 | Branching/conditional dialogue | Actual story decision and changed return lines; reusable condition test |
| 12 | Inventory categories/inspection | Real menu with nine definitions across six categories |
| 13 | Stacks/capacity/add/remove | Invalid quantity/stack/atomic-capacity tests; real salvage/infusion |
| 14 | Sort/filter | Actual equipment filter and category sort; domain listing tests |
| 15 | Equip/replace/unequip/compatibility | Ownership/slot/replacement tests; real three-slot equip |
| 16 | Actual equipment stats/attachment | Damage 54→88; incoming 22→19; owned weapon/socket visibility |
| 17 | XP/level/stat events | Threshold/multi-level event tests and level-3 live stats |
| 18 | Idempotent reward routes | Unit replay and actual saved reload/terminal/Mira revisit assertions |
| 19 | HUD/journal/character screens | Actual screenshots and state/XP/stat display |
| 20 | Real regional map/navigation | Actual SVG coordinate projection, markers, click waypoint |
| 21 | Settings/pause/main menu | Actual quality/mute/save, running-loop pause and continue |
| 22 | Input isolation/focus | W/J blocked in UI; exact real-pause X/Z; Tab focus inside modal |
| 23 | Save validation/backup/M6 | Corruption/storage-failure tests, exact RPG reload, real historical M6 IndexedDB load |
| 24 | Build/runtime/performance/lifecycle | 73 tests, production/calibration no errors, bounded HUD microprobe and explicit disposal paths |

The browser fixture uses developer **navigation/aim-positioning teleports and deterministic fixed phases** to avoid hours of software rendering. It never assigns quest state, XP, inventory or enemy HP. Human-speed unaided navigation/combat difficulty, long-session leak soak and hardware performance are **not** claimed.

## 14. Performance observations

No additional runtime package, duplicate character rig, second renderer or per-frame save was added. Domain updates are event-driven; reach/event checks are 5Hz; bearing HUD is throttled/content-key guarded. The M5 pooled combat UI remains intact. Modal DOM only rebuilds after a selection/state change. Listeners/timers/audio are disposed, and the world adapter guards repeat disposal.

The actual 600-sample browser microprobe measured only **RPG world adapter + unchanged HUD**, mean about **0.0043ms**, max **0.30ms**. p95 quantized to zero at coarse clock resolution; this does **not** mean zero CPU cost. It excludes rendering/GPU/full engine/worst-case menu builds and is not an FPS/device guarantee. Four SwiftShader driver queueSerial warnings were recorded; no page/console errors occurred. Hardware/WebGPU validation and broader optimization remain outside this milestone.

## 15. Known issues and production limitations

- Prototype low-poly world/player/NPC art remains. Reward blade shares the existing mesh; head/body have no separate wearable geometry. Empty weapon uses existing attack motions with lower power, not a new unarmed animation set.
- The character page reuses the paused world, so nearby residents/background geometry can enter the view; it is not an isolated dressing room. Narrow-screen layout is a PC-first fallback, not a mobile redesign.
- Navigation gives a straight-line bearing, not obstacle-aware routing. No fast travel, minimap terrain capture, quest NPC overhead beacon or new world geography was introduced.
- Short text conversations have no voice acting/facial animation/cinematic camera system. Failure exists for optional side-survey service use; there is no unfinished timed-failure quest.
- Gear/category roster and four-survey chapter are deliberately small. Enemy salvage is first-kill-per-spawn only; no renewable economy/crafting/trading.
- Settings/waypoints/current HP/combat phase are session-local; autosave can lose the final unsaved debounce window on abrupt process termination. The two databases are independently atomic, not a cross-database world/RPG transaction.
- Synthesized sound needs human listening and licensed/commissioned production replacement as appropriate. Hardware WebGPU/mobile/accessibility certification/long soak remain unverified. Existing M6 resident static-world and weather/art limitations remain documented in M6.

## 16. Asset and licensing status

No image-generated UI mockups, copied narrative/IP, downloaded icons, new remote assets or new binary art were required. Screenshots are actual game renders. UI ornaments/icons are text/CSS; equipment and the portrait reuse existing original AR0XIA GLBs. Six subtle feedback kinds—quest, item, equipment, level, dialogue and menu—use original bounded gesture-unlocked Web Audio tones. Existing combat/ambient synthesis remains, with a working shared mute control. **No recorded foley, dialogue recordings or licensed music are bundled or claimed.**

## 17. Next milestone and stop boundary

M7 is delivered as the small playable opening and modular RPG foundation, with evidence above. **No M8 implementation has begun.** On explicit approval, follow the approved roadmap's optimization work and prioritize measured hardware rendering, broader profiling/soak validation and production asset/UI refinements rather than expanding this chapter into an unfinished campaign.

Playable previews remain the existing development server **5173** and compiled production preview **4173**. Begin by finding Mira in Windchime, or press **Y** for the real regional map and **Esc** for the journal.
