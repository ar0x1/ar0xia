# Waterline Archive — menus and settings

## Boundaries

Vanilla strict TypeScript and DOM/CSS, no UI framework or new runtime dependency. `UIShell` continues to own boot/error/exploration chrome; the existing `RpgInterface` still owns dialogue, inventory, quests, equipment, character portrait and world atlas. `src/ui/menu/` supplies title/pause/navigation, settings, checkpoint tools and presentation adapters. No combat rules, physics, terrain generation, RPG schema or living snapshot schema were replaced.

```text
main: load/migrate SettingsStore → resolveEngineConfig → EngineApp
                                                        │ narrow MenuPorts
                                             MenuSystem (index.ts)
                                     ┌──────────────────┼──────────────────┐
                               MenuController       screens/          MenuBackdrop
                              typed finite FSM    components/         existing camera
                                     │                  │
                            typed EngineEventMap   SettingsStore / SaveRepository
                                                        │
                                         existing SaveBackend / validators
```

`MenuController` is independently testable and owns legal state transitions. `index.ts` is the instance-owned lifecycle/input/presentation adapter. No new `window.*` singleton was introduced. The existing runtime inspection port was extended with read-only diagnostic snapshots.

## State and ownership

Legal edges are exported as `MENU_TRANSITIONS`. Boot → Title automatically after loading (no key/click gate) → Loading → Playing; Title can open Saves, Settings, Codex, Credits and NewGameConfirm. Playing ⇄ Paused; Paused can open Settings/Saves or return to Title. Subscreens remember their Title/Paused origin. Illegal transitions throw in development and warn without mutation in production. Typed `menu:opened`, `menu:closed`, `menu:action`, `settings:changed` events are available.

Opening a menu pushes exactly one `ui` context, clears held/pending input, releases pointer lock, remembers focus and pauses simulation. A root capture handler consumes menu navigation before the immediate RPG shortcut listener or physical input adapter. Modals handle one Escape and trap focus; ordinary menu navigation never also reaches gameplay. Native form controls keep their native default actions. On release the context is popped, input is cleared and focus restored. A viewport-capture hint is provided; pointer lock is only requested through the existing viewport gesture path.

The old interface has an optional `navigate(page, source)` port: hub/settings/title actions route to the new flow; the existing content panels are not duplicated. Inventory opened from Pause returns to Pause. Existing direct inventory/map hotkeys remain available in gameplay. Dialogue continues to own its original Escape behavior.

## Render versus simulation pause

`FixedStepLoop.simulationPaused` prevents pre/fixed/post gameplay callbacks and fixed tick increments, resets the accumulator, but keeps render callbacks alive. An optional idle callback supplies presentation delta. Resume resets the accumulator, so menu time never produces a physics catch-up burst. FPS cap is a scheduler gate; 0 means browser refresh.

`LivingWorldEngine.updateMenuAtmosphere` is a narrow presentation extension: it steps the existing clock/weather and updates environment/precipitation/ambience without NPC behavior, events, quests, streaming or physics. It runs only for the Title-origin flow. Pause-origin screens freeze both clock and simulation. The existing single render loop is retained; MenuSystem has no rAF or second renderer.

New saves are not manufactured while viewing Title: RPG persistence has a saving-enabled gate and living saves have a corresponding coordinator gate. Their default remains enabled for non-menu callers. Existing schema validators and payloads are unchanged.

## Settings

`SettingsStore` v2 is the authoritative new preference record. It uses `IndexedWorldSave("ar0xia-menu-settings")`, existing checksummed envelopes, current/backup and 250ms debounced serialized writes. It has typed defaults, finite-range validation, v1 migration, unsupported-version fallback, binding validation and subscriptions. The former v1 localStorage record is a migration input/compatibility mirror, never the canonical new menu settings. There is no gameplay-save migration in this feature.

| Family | Live application |
| --- | --- |
| Graphics | Existing preset/terrain/vegetation/shadow path; resolution 50–125%; camera FOV 38–85; scheduler cap; diagnostics |
| Backend | Force WebGL2 is read at next bootstrap; explicit URL backend overrides it |
| Audio | Master × category gains on existing combat/RPG/ambience services and new procedural UI bus; mute all four contexts |
| Controls | `InputManager.setKeyBindings` forwards to existing adapters; real conflict swap/cancel and reset; camera sensitivity, invert Y, hold walk, hold lock-on |
| Gameplay | Pooled damage-popup visibility, existing clock day duration, navigation/tutorial hint visibility |
| Accessibility | `--ui-scale`, subtitle scale, OS/user reduced motion, opaque high contrast, safe accents, system-readable font, credits hold duration |
| Data | Existing validated RPG/world checkpoints, export/import, selected-slot delete, typed reset, origin storage estimate |

Quality/resolution changes create one cancellable ten-second rollback prompt. Keeping clears the rollback; timeout/Cancel/Escape restore both the renderer values and visible controls. Backend changes are explicitly next-launch, not falsely presented as a live backend swap. URL fixture preferences for preset/FOV/debug take priority at startup.

**Reserved/unavailable controls:** music gain is stored but no soundtrack is shipped. Camera shake is absent in the existing camera. Automatic target acquisition is not added to combat. Those limitations are shown in Settings, not exposed as misleading operational toggles. The readable font is Verdana/system sans, not a promised dyslexia treatment. UI scale applies to the new menu typography; legacy RPG panels retain their existing pixel-based layout.

## Checkpoints and destructive operations

Gameplay remains in `ar0xia-rpg` and `ar0xia-world`, with their original `checkpoints` store and schema-1 compatibility. `ar0xia-menu-checkpoints` is an optional sidecar with explicit RPG/world snapshots, playtime tracking, timestamp and a 320×180 JPEG Blob thumbnail. `canvas.toBlob` is called only on explicit save, after rendering the real existing world canvas. A cancellable FileReader presents Blob thumbnails without revoked-object-URL races.

Historical slots without metadata show missing clock/playtime honestly. Level derives from validated XP; region derives from real X/Z; quest title comes from pinned/latest recorded quest. Automatic gameplay writes can make an old thumbnail stale: the sidecar is used only if its RPG snapshot matches the validated checkpoint, otherwise the thumbnail is omitted. Playtime begins with this menu implementation; it cannot reconstruct earlier sessions.

Current/backup RPG, world and sidecar are separate databases: **there is no cross-database atomic transaction**. Existing within-database atomic rotation is preserved. An explicit manual save first flushes RPG/world, then stores matching presentation metadata. A browser/process crash during those stages can leave an older world or omitted thumbnail. Checksums are corruption detection, not authentication.

Loading a selected slot/importing/starting a new journey uses a full engine teardown and reload, rather than attempting to reset defeated enemies/physics/streamed cells in-place. Old autosaves are flushed and detached **before** storage replacement. JSON is validated before destructive teardown; 4 MB input limit, existing RPG/living validators, no imported executable HTML. New Journey optionally preserves current as backup, then seeds a valid fresh current RPG/world checkpoint, preventing historical fallback from accidentally restoring the discarded journey. A one-shot sessionStorage intent resumes gameplay after that reload; if unavailable, the main menu remains usable. Preferences are retained by journey wipe, as the confirmation explicitly states.

## Backdrop, visuals and sound

The backdrop writes the existing camera using the nine existing scenic vistas. First fresh world starts at hour 18; restored world time/weather remain the source. Low/reduced-motion fixes the viewpoint. Other presets add gentle orbit and nominal fourteen-presentation-second vista changes, masked with a dark fade-through, plus a small departure dolly/440ms flash. This is **not** a true two-image cross-dissolve. The delta is clamped by the existing scheduler under slow software rendering; fourteen presentation seconds need not equal fourteen wall seconds there.

Original inline SVG wordmark/resonance ring, system-safe Georgia + Segoe UI stack, 24 pooled CSS motes, ≤2.5% SVG grain, subtle ≤6px-per-axis parallax, scrims and translucent gold/nacre panels. CSS fallback removes blur; Low removes motes and motion. Animation properties are transform/opacity; CSS effects themselves still require target-device compositing review. No downloaded font, borrowed game logo, external image, audio file or UI runtime library.

`MenuAudio` adds the UI bus missing from the existing audio classes: bounded short procedural voices, gesture-unlocked context, master/UI gain, hover/confirm/back/tab cues and explicit disposal. Existing procedural audio services receive minimal gain/gesture extension points. Headless tests do not constitute a listening review.

## Accessibility, responsiveness and disposal

Menu/menuitem roles, roving menu tabindex, native labelled sliders/selects/switches, ARIA tabs/tabpanel, modal dialogs, focus rings, focus restoration and polite status announcements. Arrow/W/S, Enter/Space, Tab/Shift+Tab, Escape/Backspace and Q/E/bracket tab navigation are available. Gamepad API navigation, input-device tracking and control nudging are implemented; the visible footer hints were removed at user request. only a simulated API fixture was exercised, not a physical controller. Mobile is layout/touch-target preparation, not a touch-combat release.

Main content pages retain header/tabs/Back with internal scrolling. Safe-area insets, 390px portrait, 720p, ultrawide and 4K layout checks are included. Three palette scrim calculations exceed 4.5:1 against worst-case white; these are not a full audited WCAG conformance claim or screen-reader certification.

Dispose removes input/root listeners, event subscriptions, timers, pending async-screen ownership, rollback prompts, screen resources/readers, pooled decorations, audio nodes/context and store connections. Async screen imports use revision cancellation; disposed late screens immediately release subscriptions. No menu owns shared GL geometry/materials.

## Verification

See [completion report](../menu-completion-report.md), [evidence](../menu-verification/README.md), [file inventory](../menu-changed-files.md). No hardware FPS, WebGPU certification, physical-controller certification or mobile certification is claimed.


## Menu cleanup / screen download reliability follow-up

Settings, Codex and Credits are now statically imported with the menu entry, not lazy-loaded as separate hashed files. This trades a small increase in initial app payload for reliable core navigation when a running preview is rebuilt and its old chunks disappear. An already-loaded older build still needs one reload. The title now contains only the main brand/navigation; the requested top status strip, footer build/key hints, checkpoint card and side story/coordinates were removed. Saves and metadata remain in Load / Saves. See [follow-up evidence](../menu-verification/navigation-fix/README.md).


## Direct-to-menu boot follow-up

`MenuSystem.ready()` now transitions Boot → Title automatically once initial checkpoint inspection finishes. The intermediate ready/press-any-key screen and its CSS/input branches were removed at user request. Audio remains unlocked only by a normal pointer/key interaction; displaying the menu does not require an AudioContext or autoplay permission. Session resume intents and storage-error announcements are retained. Browser harnesses wait for the real title without injecting a keypress. [Verification](../menu-verification/direct-title/README.md).
