# Clean bottom HUD

Replaced the screenshot's framed bottom display with minimal floating text:

- Removed the player health track, colored fill and trailing-damage fill from the DOM and update code.
- Removed the background panel, border, blur, box shadow and padding around player status.
- Replaced graphical dodge-charge diamonds with a real numeric dodge count.
- Kept actual weapon name, numeric HP and dodge availability readable as small plain text.
- Removed the redundant floating `Wayfarer / Lv.` label; progression remains available in the journal.
- Made the nearby-interaction prompt plain centered text, without its pill background/border/shadow. Kept the F action and added status semantics.
- Retained text shadows for readability over the live world. Quest tracker, enemy combat feedback and menus are unchanged; this is scoped to the bottom HUD shown in the request.

Validation: typecheck, all 34 files / 250 tests, and production build pass.
`node scripts/verify-clean-hud.cjs` checks the production preview with isolated
browser storage. It verifies absent bar/pip/level nodes, transparent/borderless
computed styles, true telemetry text, 390px portrait bounds, a real nearby stele
prompt, F attunement, and Q updating the numeric dodge count. Screenshots use
paused simulation at the actual landmark; the dodge check manually steps real input/world ticks and explicitly invokes the
normal HUD update with actual telemetry (paused fixture, not a wall-clock input
timing test). See `results.json` for final results.
These are Chromium WebGL2/SwiftShader checks, not physical-phone or hardware-FPS
certification.

Reproduce with `npm run build`, `npm run preview` on port 4173, and the browser
script. Like other harnesses, it uses external Playwright/@sparticuz/chromium
(default `/tmp/ar0xia-browser`, override `AR0XIA_BROWSER_TOOLS`). This sandbox
requires `LD_LIBRARY_PATH=/tmp/al2023/lib`. No new game dependencies were added.
