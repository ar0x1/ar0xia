> Historical image-background revision. Superseded by [live-world verification](../menu-live-verification/README.md); these screenshots are not the current UI.

# Cinematic Waterline menu redesign

## Delivered

- Original cinematic title composition: large Cinzel wordmark and breathing orbital sigil, warm-gold primary action, compact two-column secondary actions, editorial spacing and dark-teal/gold visual language.
- Original AI-generated landscape **title key art**, compressed to a ~104 KiB WebP. This is illustration, not a claim of new gameplay scenery or a gameplay screenshot. It is layered over the existing live world; the existing renderer, scenic camera and menu-only world clock continue underneath. The art fades away for other menu screens; gameplay rendering is unchanged.
- Downloaded and self-hosted variable Cinzel/Manrope fonts and nine Lucide SVG icons. Immutable upstream revisions and redistribution licenses are in `public/assets/ui/SOURCES.json`, `fonts/*-OFL.txt` and `icons/LICENSE`. Fonts use SIL OFL 1.1; icons include ISC and MIT-derived Feather licensing. No CDN, remote font request or new runtime dependency.
- Native DOM components retained rather than importing a framework. New motion is original CSS (transform/opacity only): slow artwork drift, sigil breathing, staggered controls and hover/focus feedback. No imported animation engine, video, new RAF loop or audio track. Existing interface tones remain; the new sound control uses actual persisted mute settings and unsubscribes on screen disposal.
- Main action adapts to checkpoint state: fresh game prioritizes New Journey, saved game prioritizes Continue. Disabled Continue does not receive roving focus. The existing backup confirmation, saves, Settings, Codex, Credits and Pause are retained. No boot gate or previously removed metadata/key-hint/story panels reintroduced.
- Shared menu typography/panel polish, updated Credits, reduced-motion support (OS and setting), readable-font preference, 150% UI-scale layout, high-contrast scrim, low-quality static artwork and mobile/short-landscape layouts.

## Executed checks

- `npm run typecheck`: PASS.
- `npm run test`: PASS, 33 files / 245 tests, including new local-asset/license/compression/budget checks. Entire UI asset pack stays under 512 KiB including fonts and licenses (not a frame-rate claim).
- `npm run build`: PASS; final build available on production preview 4173.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-menu-cinematic.cjs`: PASS, `results.json`:
  - Direct title without click/keypress, six accessible menu actions, expected initial focus/disabled state, all artwork/icons/fonts loaded locally.
  - Arrow-key navigation skips disabled Continue; Enter/Settings and Escape/title work.
  - Sound control changes actual settings and survives IndexedDB reload.
  - 1440×900, 960×568, 390×844, 320×568, 844×390 and 2560×1080 layouts; no horizontal content overflow, all controls >=44px tall, every action scroll-reachable in short landscape.
  - 150% UI scale + readable font on portrait; OS and in-game reduced-motion paths stop artwork/sigil/mote motion.
  - Real New Journey -> gameplay -> save/Quit to Title -> primary Continue; New Journey opens backup confirmation; Continue returns to gameplay.
- `MENU_VERIFICATION_DIR=.cache/menu-redesign/navigation ... node scripts/verify-menu-navigation.cjs`: PASS, `navigation-regression.json`: all six Settings tabs, Codex/Gallery, Credits, Saves, New Journey and Pause/Settings return, repeated and reloaded, with stale-chunk interception. No screen-chunk requests or browser errors. This was run before the final readability/checkpoint-layout refinements; the final cinematic harness covers those refinements.
- Screenshots in this directory were visually inspected, including the large-readable mobile layout and saved-checkpoint primary action.

### Explicit test limitation

The broader historical `scripts/verify-menu-browser.cjs` was attempted, but did **not** complete: its later graphics-preview/Keep changes stage timed out on this software-rendered browser. That result is retained in `legacy-broad-attempt.json`, not reported as a pass. A trial to shorten confirmation focus traversal also did not complete; the historical harness was restored unchanged. The cause is not established by this work. Consequently there is no new 100-pause-cycle stress certification for this revision. The dedicated cinematic and navigation checks above passed independently.

Chromium uses WebGL2 / SwiftShader. Desktop/mobile *layouts* were exercised; this is not physical-device, physical-controller, hardware-FPS or full accessibility certification. Combat, character/weapon poses, physics, saves and world-generation code were not changed.

## Reference / provenance

- Google Fonts, Cinzel: https://github.com/google/fonts/tree/main/ofl/cinzel
- Google Fonts, Manrope: https://github.com/google/fonts/tree/main/ofl/manrope
- Lucide icons and retained full license: https://github.com/lucide-icons/lucide
- Research considered restrained 100–400ms interface feedback and reduced-motion support rather than adding continuous motion to every control: https://gamineai.com/blog/game-ui-animation-creating-smooth-engaging-interface-transitions

The compressed key art is the shipped source. The larger generation intermediate stays in ignored `.cache/menu-redesign`, not Git. Future runs can set `MENU_VERIFICATION_DIR` to avoid overwriting this evidence.
