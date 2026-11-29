# M7 — RPG domains, input, and persistence

Version 0.7.0. Extends the approved M0 domain/store, event bus, asset-lifecycle and save-adapter architecture; it does not replace the M1–M6 renderer, ECS, character, terrain, enemy AI or living simulation.

## Ownership and dependencies

```text
M6 NPC F interaction ────┐
M4 landmark / zone ──────┤ typed EngineEventMap
M5 enemy defeat ────────┘          │
                          RpgRuntime (engine adapter)
                            │            │ world ports
                            │            ├─ health/resistances/weapon
                            │            ├─ player location/healing
                            │            └─ M6 active event records
                         RpgService
                ┌───────────┼───────────────┐
          QuestService  InventoryService  ProgressionService
                │           │               │
                └────────── RewardService ───┘
                         DialogueService
                            │
                 changed / dialogue / feedback / level events
                            │
                  RpgInterface + RpgFeedbackAudio
                            │
                    RpgPersistence → SaveBackend
```

`RpgTypes.ts` defines serializable state and domain contracts. `RpgContent.ts` and `DialogueContent.ts` hold authored narrative and definitions. Domain modules import no DOM, Three.js, Rapier, engine app or UI. All runtime wiring is through `RpgRuntime` and narrow `RpgWorldPorts`. The UI reads state and invokes service methods; it does not award XP or assign objective progress.

### Quest signals

| Source | Signal |
| --- | --- |
| `living:npc-interaction` | Talk and conditional dialogue entry |
| Accepted dialogue choice | Activate survey and record the actual promise |
| Player position within 18m of (42,-16), sampled at 5Hz | Reach Sunbreeze crossing |
| `world:zone-entered` | Extensible reach-zone objective |
| `combat:entity-defeated`, enemy faction | Defeat construct, first-salvage reward |
| `world:landmark-attuned` (real F interaction) | Interact; first discovery; terminal artifact collection |
| M6 evening-circle active record plus player within 12m | Attend world-event objective |

Objective `after` dependencies prevent out-of-order completion. Exploration counts unique discoveries and seeds progress from already recorded places. States are absent/available → active → ready → completed; optional side surveys also support failed → retry. The authored opening has no arbitrary time-limit failures. Pin/history persist. Narrative return is required for main and well rewards; atlas and gathering conclude automatically.

### Inventory/equipment/progression

Nine small definitions cover six categories. IDs, integer quantities, per-item stack caps and 24 distinct-stack capacity are validated. Reward bundles preflight *all* items before changing anything. Equipped items remain owned once; equipment slots reference owned compatible pieces. Removal of worn items is rejected. Weapon replacement/unequip needs no free slot. Discard is intentionally unavailable for evidence, collectibles and equipment; consumables/materials/misc can be set aside.

Total XP determines level from ten cumulative thresholds in `LEVEL_CURVE`. Derived stats are recalculated, not loaded from disk:

- HP = 240 + 24 × (level−1) + equipment HP.
- Attack = 22 + 4 × (level−1) + equipment attack.
- Defense = 2 × (level−1) + equipment defense.
- All three existing damage-element resistances use `defense / (100 + defense)` and the existing health service applies them.

The combat system receives the derived attack power through `setWeapon`. HP changes clamp current HP, so equip cycling does not heal. Healing consumes an infusion only if its real health-port operation succeeds. A slotted weapon uses the existing attached GLB/socket; the rewarded blade reuses that shortsword mesh with a small scale distinction. Head/body equipment affects stats but has no separate wearable mesh. Empty weapon slot hides the socket and uses base attack with the existing prototype moves.

### Central rewards and atomicity

`RewardService` owns stable claim keys. Quest, artifact, discovery and first enemy salvage all route through it. Enemy keys derive from the existing ordered spawn definitions, **not** transient entity IDs. The five M5 constructs respawn, but each spawn yields salvage only once per journey in this introductory economy. Quest defeat progress may still advance on a later defeat.

Claim, items and XP mutate synchronously in one JavaScript turn. Quest completion/choice immediately follows before the debounced snapshot is packed. No asynchronous transaction can capture the middle of these operations. A rejected bundle grants nothing and remains retryable. A full stack can be reduced through use/discard. Discovery rewards can be retried by revisiting if the original reward could not fit. The local integrity checksum is corruption detection, not anti-cheat or a server-authoritative guarantee.

## Interface/input lifecycle

`InputManager` owns immediate semantic keys: Esc/menu, I/inventory, L/quests, B/character, H/equipment, Y/map. This path remains responsive when the fixed loop is stopped. Text/select input is respected; Escape remains available from form controls. Existing PC combat/movement bindings are unchanged. Rendering/world debug shortcuts are suppressed in a UI context except the existing diagnostics toggle.

First overlay open pushes `ui`, clears held/pending input, exits pointer lock, pauses the engine, remembers focus and whether this overlay owned the pause. Switching sections does not push another context. Close clears input again, pops one context, restores focus and resumes only if it owned the pause. Tab/Shift+Tab wrap inside the modal. Visibility restoration does not resume simulation under an open UI context. Dialogue choices use real buttons; Escape leaves without granting a return reward.

HUD text updates on state changes and a 0.3s navigation cadence, guarded by a content key. Menus rebuild only on selection/state changes; they do not rebuild every frame. Combat HP/enemy bars/popups retain M5's pool. Open menus hide redundant world HUD and development controls. The character page reframes the **same actual rig and weapon** in the paused scene and restores the previous camera on leaving; no duplicate rig, render loop or renderer is allocated. It is a world-backed view, not a separate dressing room.

Map projection is world X/Z over ±288m, north = −Z. It uses actual M4 zone centers/path polylines/landmarks, real player coordinates, current Mira/Oren positions, discovery state and the tracked objective marker. Clicks invert the SVG screen matrix into world coordinates. Named landmark buttons provide keyboard-accessible waypoint selection. Navigation gives a distance and cardinal bearing, **not** a pathfinding/fast-travel promise. Waypoints and settings are session-local.

## Save contract

- M6 remains `ar0xia-world`, DB version 1, `checkpoints`, `current`/`backup`, LivingSnapshot schema 1.
- M7 uses the same `SaveBackend`/checksum/atomic-backup implementation with a **new `ar0xia-rpg` database**, DB version 1, RPG schema 1.
- `IndexedWorldSave` gains a database-name argument whose default remains exactly `ar0xia-world`. Existing callers and M6 data require no rewriting or destructive migration.
- Stored RPG fields: inventory, owned equipment references, total XP, quest status/progress/history, pinned route, reward ledger, discoveries, dialogue story choices, bounded last checkpoint position.
- Level/stats derive from XP/equipment. Discovery visuals and M4 attunement IDs are restored from saved discoveries.
- Current HP/poise, in-progress attack, open dialogue node, UI filter/sort, waypoints and settings are not persisted. Reload restores the character's normal healthy session state, not mid-swing combat.
- Validators reject unknown schema versions, nonfinite/out-of-bounds numbers, unrecognized items/quests, invalid stacks/ownership/slots, impossible ready/completed progress, completed quests without claim keys and overlarge arrays/strings. An invalid current envelope falls back to validated backup; no valid RPG slot starts a fresh RPG journey while preserving M6.
- Writes debounce for 700ms after domain changes. Moved-position checkpoints run every 15 simulation seconds; identical positions do not schedule writes. Manual Save and pagehide request a flush. Writes serialize; current+backup updates are one IndexedDB transaction.
- Page termination cannot guarantee a last asynchronous write; normal autosave/manual save is the durability boundary. Storage denial/quota errors leave in-memory play usable with an honest status.

## Disposal

UI removes nodes, timers, focus trap, subscriptions and its input context; runtime removes world-event/pagehide subscriptions and requests a final serialized save; feedback audio removes gesture listeners and closes its context. ECS disposal may call runtime disposal again safely. Character camera state is restored before the engine scene is disposed.

## Verification and limits

See [completion report](../M7-completion-report.md) and [reproducible evidence](../M7-verification/README.md). No additional runtime dependency, networking, online account, gacha, economy service, crafting system or M8 optimization project was introduced.


## M9 integration note (current runtime)

M9 adds five completable quests, two unique cache records, two equipment rewards and regional dialogue using these existing services. RPG schema 2 migrates schema 1, validates actual connected-world positions and stops basin clamping; stable discoveries/claims retain boss/region/landmark/activity state. Existing opening/choices and legacy saves were regression-tested.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.


## Waterline Archive interface integration

The later [menu/settings architecture](menu-and-settings.md) adds the live-world title gate, unified Pause hub, versioned settings and checkpoint presentation without changing these gameplay schemas or content services. Simulation-only pause now keeps rendering alive; Title alone advances clock/weather presentation. Existing inventory/quest/map/portrait/dialogue panels remain in `RpgInterface`. Historical descriptions of a fully stopped render loop or session-local settings above are superseded by that integration. See the [menu report](../menu-completion-report.md) for actual tests and remaining prototype/hardware gates.
