<!--
  AR0XIA — Animated Master README
  Keep this document aligned with verified repository features and reports.
-->

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=250&color=0:070910,35:15172B,70:29234B,100:55428A&text=AR0XIA&fontColor=F7F5FF&fontSize=82&fontAlignY=38&desc=AN%20ORIGINAL%20ANIME%20OPEN-WORLD%20ACTION%20RPG&descAlignY=60&descSize=14&animation=fadeIn" width="100%" alt="AR0XIA animated banner" />

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=16&duration=2800&pause=850&color=B9A8FF&center=true&vCenter=true&width=740&lines=A+world+waiting+to+be+discovered.;Explore.+Fight.+Uncover+the+resonance.;Built+with+Three.js%2C+TypeScript+and+imagination.;The+world+keeps+evolving." alt="Animated AR0XIA tagline" />

<br/>

[![Version](https://img.shields.io/badge/version-0.9.0-8E79D6?style=for-the-badge)](https://github.com/ar0x1/ar0xia)
[![Development](https://img.shields.io/badge/status-active%20development-24243A?style=for-the-badge)](https://github.com/ar0x1/ar0xia/commits/main)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.187.0-black?style=for-the-badge&logo=threedotjs)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.4.6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)

<br/><br/>

**A connected anime world. A growing adventure. An evolving game.**

AR0XIA is an original stylized third-person open-world action RPG being built for the modern web. Explore connected territories, discover strange landmarks, meet inhabitants, take on enemies and uncover the stories woven into the world.

<br/>

[Explore the repository](https://github.com/ar0x1/ar0xia) · [Read the documentation](docs/) · [Development changelog](CHANGELOG.md) · [Report an issue](https://github.com/ar0x1/ar0xia/issues)

</div>

---

## ✦ The vision

AR0XIA aims to create an atmospheric anime-inspired open world that feels cohesive and rewarding to explore. Its foundation combines a custom TypeScript game runtime, Three.js rendering, Rapier physics and data-driven gameplay systems.

The project is **PC-first**, with mobile preparation as an architectural consideration rather than a claim of mobile release readiness. Development is ongoing; the current world is a playable prototype foundation that will continue to be improved and expanded.

## ◈ At a glance

| | Current project details |
|---|---|
| **Genre** | Anime-inspired open-world action RPG |
| **Perspective** | Third-person |
| **Target** | Desktop browsers / PC-first |
| **Rendering** | Three.js WebGPU with WebGL2 fallback |
| **Language** | TypeScript 5.9.3 |
| **Physics** | Rapier 3D SIMD |
| **Build system** | Vite 6.4.6 |
| **Testing** | Vitest 5.1.2 + browser verification |
| **World** | Three connected prototype territories |
| **World footprint** | Approximately 0.995 km² across the current finite territories |
| **Current version** | 0.9.0 |
| **Development** | Active; no fixed release date |

## 🌌 Enter the world

The current world consists of three connected 576 × 576 m territories, arranged as a connected L-shaped playable area. The two expansion territories add real terrain, collision, encounters and playable content to the original region.

| Territory | Atmosphere | Discoveries |
|---|---|---|
| **Aurelia Resonance Basin** | Meadows, forests, highlands, rivers and ancient ruins | Sunbreeze Grasslands, Whisperwood Forest, Crownpeak Highlands, Silverveil Falls, Astral Waystone Citadel, Helios Aether Relay and Windchime Hamlet |
| **Nacreveil Highlands** | Northern cedar valleys, rain channels and mist | Loomrest, the Inverted Bell, regional records, quests and the Flood Warden encounter |
| **Tidemark Frontier** | Eastern coast, shoreline paths and broken relay structures | Driftglass Anchorage, the Lowtide Archive, coastal stories and environmental mechanisms |

### A glimpse of the living basin

<div align="center">

<img src="docs/M6-verification/06-moonhart-habitat.png" width="88%" alt="Moonharts gathering at Mirrorpool in the Aurelia Resonance Basin" />

<sub>Moonharts at Mirrorpool · Aurelia Resonance Basin</sub>

</div>

> **Prototype scope:** the two expansion territories are playable prototype regions, not final production-complete environments. The current finite world is not an infinite map, and the entire envisioned world is not complete.

## ⚔️ Gameplay systems

<details>
<summary><strong>Movement and third-person camera</strong></summary>

- Camera-relative eight-direction character movement.
- Walk, run and sprint movement states.
- Jump buffering and coyote-time support.
- Third-person spring-arm camera with orbit and zoom.
- Camera obstruction handling and a separate free diagnostic camera.
- Rigged glTF character with animation state transitions and cross-fades.

</details>

<details>
<summary><strong>Combat and enemy AI</strong></summary>

- Buffered three-stage light-attack combo and heavy strike.
- Directional dodge with two charges and temporary evasion frames.
- Shared health, poise and shield systems.
- Rapier-backed melee hit queries and targeting.
- Enemy behaviour states for patrol, detection, approach, attack, recovery, stagger and defeat.
- Multiple regional enemy archetypes, an elite encounter and the Flood Warden boss prototype.

</details>

<details>
<summary><strong>Exploration and living world</strong></summary>

- Discoverable regions, landmarks and environmental records.
- Interactive resonance locations and regional mechanisms.
- Scheduled residents and NPC interactions.
- Moonhart and Skyfinch wildlife habitats.
- Day/night progression and gradual weather transitions.
- Regional stories, side quests, caches and persistent discoveries.

</details>

<details>
<summary><strong>RPG progression and interface</strong></summary>

- Quest journal, objectives, story records and rewards.
- Inventory, item categories and equipment slots.
- Character progression and experience levels.
- Equipment and progression integrated with combat statistics.
- Regional atlas, map markers and player bearings.
- Pause, settings, save and continue flows.

</details>

## Current gameplay and interface updates

- **Live-world menus:** load directly into the title menu with a continuous in-engine background, persistent six-tab Settings, checkpoint current/backup management and JSON import/export, searchable Codex, and manually scrollable Credits. No title background image or slideshow. [Current verification](docs/menu-live-verification/README.md) · [Architecture](docs/architecture/menu-and-settings.md).
- **Playable character:** Anime Girl Kawaii with embedded Body/Hair/Clothes textures, preserved facial morphs, normalized skinning and 19 retargeted Quaternius CC0 animation clips. Sasha's source/runtime models and textures have been removed. The Dark Night Samurai sword is fitted to the new hand rig. [Sources, verification and rights limitations](docs/kawaii-verification/README.md).
- **World presentation:** full startup health, dry weather (legacy storm saves become cloudy), grounded grass/flowers, lighter fog and textured biome-distributed scenery with geometry budgets and distance LOD. [World fixes](docs/world-presentation-verification/README.md) · [Scenery/rendering verification](docs/rendering-optimization-verification/README.md).
- **Minimal HUD:** compact quest tracking and plain-text bottom status/interaction prompts, without the player health bar, framed panel, dodge diamonds or redundant level label. [Current HUD evidence](docs/clean-hud-verification/README.md).

Current local checks: strict typecheck, **34 test files / 250 tests**, production build and focused Chromium WebGL2/SwiftShader browser checks pass. These are not hardware-FPS, WebGPU, physical-controller, physical-phone or full accessibility certifications. Combat, physics and saved item identities remain compatible. No new content phase was started.

## 🎮 Controls

The default playable mode uses keyboard and mouse. Some controls are context-sensitive.

| Input | Action |
|---|---|
| `W` `A` `S` `D` / Arrow keys | Move |
| Mouse movement / left-click drag | Orbit third-person camera |
| Mouse wheel | Zoom camera |
| Hold `Left Alt` / `Z` | Walk |
| Hold `C` | Crouch (with headroom checks) |
| Hold `Left Shift` | Sprint |
| `Space` | Jump |
| `F` | Interact / inspect / attune |
| Left mouse / `J` | Light-attack combo |
| `E` / `K` | Heavy strike |
| `Q` / `X` | Directional dodge |
| Short right-click / middle-click / `U` | Toggle lock-on |
| `Tab` / `N` | Switch target |
| `R` | Revive / respawn |
| `M` | Switch playable and free diagnostic camera |
| `V` | Cycle scenic views in free camera |
| `T` | Cycle time-of-day lighting moods |
| `P` | Cycle graphics presets |
| `[` / `]` | Decrease / increase camera FOV |
| `G` | Toggle developer coordinate grid |
| `F3` or `` ` `` | Toggle diagnostics HUD |
| `Esc` | Pause / close one menu layer / release pointer lock |
| `I` | Inventory |
| `L` | Quest journal |
| `B` | Character screen |
| `H` | Equipment |
| `Y` | Regional map |

## 🚀 Quick start

### Requirements

- **Node.js:** `v22.x` or newer
- **npm:** `v10.x` or newer
- A modern desktop browser with WebGL2 support
- WebGPU-capable hardware/browser for the preferred rendering backend

### 1. Clone the repository

```bash
git clone https://github.com/ar0x1/ar0xia.git
cd ar0xia
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the development server

```bash
npm run dev
```

Vite starts on `0.0.0.0:5173` by default. Open the local address printed in your terminal. The server configuration also supports Arena.ai live-preview hosts.

### 4. Run project checks

```bash
# Strict TypeScript verification
npm run typecheck

# Automated unit and integration tests
npm run test

# Deterministically regenerate original M2–M6 assets
npm run generate:assets

# Type-check and create the production bundle
npm run build

# Preview the production bundle
npm run preview
```

## 🧬 Technology stack

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-0.187.0-black?style=flat-square&logo=threedotjs)
![Vite](https://img.shields.io/badge/Vite-6.4.6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Rapier](https://img.shields.io/badge/Rapier-3D%20SIMD-555555?style=flat-square)
![Vitest](https://img.shields.io/badge/Vitest-5.1.2-6E9F18?style=flat-square&logo=vitest&logoColor=white)

</div>

| Layer | Technology | Purpose |
|---|---|---|
| Language | TypeScript 5.9.3 | Strictly typed game systems |
| Rendering | Three.js 0.187.0 | 3D scene and rendering pipeline |
| Graphics backend | WebGPU + WebGL2 fallback | Modern rendering with compatibility fallback |
| Shader pipeline | Three.js TSL | Procedural terrain, materials, water and atmosphere |
| Physics | Rapier 3D SIMD 0.21.0 | Character movement, collision and combat queries |
| Animation | glTF 2.0 + `AnimationMixer` | Skinned models and animation blending |
| Asset pipeline | `GLTFLoader`, Meshopt, KTX2 | Model loading, decoding and texture transcoding |
| Architecture | Custom ECS + EventBus | Modular simulation and typed communication |
| Simulation | 60 Hz fixed-timestep loop | Consistent simulation updates |
| Interface | DOM, CSS and TypeScript | HUD, menus, map and diagnostics |
| Build | Vite 6.4.6 | Development server and production bundling |
| Tests | Vitest 5.1.2 | Unit and integration verification |
| Persistence | IndexedDB | Local world and gameplay save data |

## 🏗️ Architecture

AR0XIA uses a modular runtime to keep simulation, rendering and gameplay systems separated.

- **Core runtime:** application lifecycle, fixed-step loop, ECS, EventBus and input management.
- **Rendering:** renderer setup, TSL materials, lighting, atmosphere, terrain, water and vegetation.
- **Character:** movement states, visual rig, animation controller, physics controller and third-person camera.
- **Gameplay:** combat, health, targeting, enemy AI, quests, inventory, equipment and progression.
- **World simulation:** regions, terrain cells, NPC routines, wildlife, weather, events and transitions.
- **Assets:** reference-counted asset ownership, glTF loading, cloning and deterministic disposal.
- **Persistence:** versioned local saves, migration and restoration.
- **UI and diagnostics:** gameplay HUD, regional map, journal, settings and performance telemetry.

### Repository structure

```text
ar0xia/
├── docs/
│   ├── architecture/          # System design and technical decisions
│   ├── M0-technical-research/ # Original technical research
│   ├── M6-verification/       # Living-world evidence
│   ├── M7-verification/       # RPG verification
│   ├── M9-verification/       # Connected-world verification
│   └── *-completion-report.md
├── public/
│   └── assets/
│       ├── models/            # Original generated glTF models
│       └── transcoders/       # KTX2 / Basis support files
├── scripts/                  # Asset generation and QA tools
├── src/
│   ├── core/
│   ├── rendering/
│   ├── character/
│   ├── animation/
│   ├── physics/
│   ├── gameplay/
│   ├── ai/
│   ├── world/
│   ├── assets/
│   ├── persistence/
│   ├── audio/
│   ├── ui/
│   └── debug/
├── tests/
├── index.html
├── CHANGELOG.md
├── package.json
├── tsconfig.json
└── vite.config.ts
```

This is a high-level guide; individual modules and documentation may evolve during development.

## 🗺️ Development milestones

| Milestone | Focus | Recorded status |
|---|---|---|
| **M0** | Technical research and architecture | Completed |
| **M1** | Project foundation and core runtime | Completed |
| **M2** | Advanced rendering and environment pipeline | Completed |
| **M3** | Playable character, camera and movement | Completed |
| **M4** | Aurelia Resonance Basin | Completed |
| **M5** | Combat engine and enemy AI | Completed |
| **M6** | Living world simulation | Implemented and verified; production limitations remain |
| **M7** | Quests, story, inventory and progression | Implemented and verified |
| **M8** | Performance optimization and visual polish | Implemented and tested; measured limitations remain |
| **M9** | Connected world expansion | Playable prototype content implemented and tested |

Development continues beyond these milestones. They document delivered foundations and are not a declaration that the game is finished or that future development has a fixed end date.

## 📚 Documentation

| Resource | What it covers |
|---|---|
| [M9 Completion Report](docs/M9-completion-report.md) | Connected-region implementation and verification summary |
| [M9 World Content Catalogue](docs/M9-world-content-catalogue.md) | Locations, content, coordinates and asset provenance |
| [M9 Performance & QA](docs/M9-performance-and-QA.md) | Profiling, measurements and QA evidence |
| [M9 Verification](docs/M9-verification/README.md) | Browser checks and verification evidence index |
| [Known Issues](docs/known-issues.md) | Current limitations and production gates |
| [M8 Completion Report](docs/M8-completion-report.md) | Optimization and polish work |
| [M7 Completion Report](docs/M7-completion-report.md) | RPG systems and opening story |
| [M7 Verification](docs/M7-verification/README.md) | RPG tests and reproduction details |
| [Architecture documents](docs/architecture/) | Runtime and system design |
| [Development changelog](CHANGELOG.md) | Chronological project history |

## 🧪 Verification and current limitations

The historical M9 delivery records strict TypeScript verification, **24 test suites / 93 tests**, a production build, and browser-based checks covering quests, combat, encounters, boss defeat, map behaviour, historical save compatibility, region boundary traversal and repeated unload/re-entry cycles.

AR0XIA is still an actively developing prototype. The following limitations are important:

- The expanded territories are playable prototypes, not final production-complete environments.
- Some architecture, flora, civilian and enemy assets use replaceable prototype models and shared animation sources.
- Streaming has measured frame-time spikes; a worker-based terrain pipeline and advanced distant-world LOD are not complete.
- The original basin shell remains resident. The current system should not be described as fully streamed infinite terrain.
- Hardware WebGPU performance, broad browser coverage, real-device mobile performance, thermal behaviour and long-duration soak testing are not certified.
- PC keyboard and mouse are the primary input target. Mobile preparation does not mean a native mobile build or finished touch-control experience.
- Procedural audio is not a claim of final recorded soundtrack, ambience or voice acting.

For precise details, see [Known Issues](docs/known-issues.md) and the [M9 Performance & QA report](docs/M9-performance-and-QA.md).

## 🔭 What comes next

AR0XIA is intended to remain in long-term active development. The direction is to keep improving the experience as the project evolves:

- Improve frame-time consistency and regional streaming.
- Refine world art, character models, animation and environmental detail.
- Deepen combat readability, enemy variety and encounter design.
- Make settlements, NPC routines and regional stories richer.
- Improve traversal, exploration rewards and environmental interactions.
- Continue expanding and refining the world without sacrificing performance or cohesion.

The order and scope of future work can change as the game is tested and developed.

## 🤝 Feedback and contributions

Found a bug or have a focused technical suggestion?

1. Check the [known issues](docs/known-issues.md).
2. Search the existing [GitHub issues](https://github.com/ar0x1/ar0xia/issues).
3. Open an issue with reproduction steps, browser details and relevant logs or screenshots.

Please distinguish observed behaviour from assumptions so problems can be reproduced accurately.

## 📄 Credits and licensing

Project-authored gameplay, world content and generated prototype assets are developed for AR0XIA. Third-party libraries and tools retain their own licenses and notices. Review the relevant dependency licenses before redistributing builds or assets.

User-selected character, sword and scenery model redistribution rights are not independently verified; confirm before public/commercial distribution. CC0 applies to the separately sourced Quaternius animations and Kenney icons, not automatically to the models. Local fonts/icons retain their licenses and provenance in `public/assets/ui/`. See the linked import reports for exact sources and limitations.

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=rect&height=3&color=0:6755A8,50:C4B4FF,100:6755A8" width="76%" alt="" />

**AR0XIA — built by `ar0x1`**

*An open world is never built in a single milestone.*

[![GitHub](https://img.shields.io/badge/Follow%20the%20development-ar0x1-17152B?style=for-the-badge&logo=github&logoColor=white)](https://github.com/ar0x1)
[![Repository](https://img.shields.io/badge/Explore-AR0XIA-55428A?style=for-the-badge&logo=github&logoColor=white)](https://github.com/ar0x1/ar0xia)

<img src="https://capsule-render.vercel.app/api?type=waving&section=footer&height=130&color=0:55428A,55:19172F,100:070910" width="100%" alt="AR0XIA animated footer" />

</div>
