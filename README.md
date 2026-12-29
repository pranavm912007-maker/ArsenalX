# ArsenalX — First-Person Rifle Simulator & Training Range

An interactive 3D first-person weapon showcase and compact outdoor training range built with **Three.js**, **JavaScript**, **Vite**, **HTML**, and **CSS**. Features a detailed procedural modern AK-style rifle, anatomically sculpted human hands with articulated fingers, synthesized Web Audio sound effects, and a lightweight shadow-free shooting range with static practice targets.

> **Disclaimer:** All weapon models, animations, target interactions, and sounds are purely fictional visual game simulations. No real-world firearm engineering specifications, internal mechanisms, or operating instructions are implemented.

## Features

- **Detailed Procedural Modern AK-Style Rifle** — Chamfered stamped receiver with domed rivets, oval magwell dimples, side dovetail rail, sculpted dust cover, MIL-STD-1913 dovetail Picatinny rails, aligned front hooded & rear tactical sights, lathe-turned stepped barrel & CNC muzzle compensator, ventilated handguard, curved spline-ribbed magazine, ergonomic pistol grip, folding stock, and swept trigger guard.
- **High-Resolution Procedural PBR Materials** — Runtime Sobel-derived tangent-space normal maps, roughness maps, and albedo maps separating satin gunmetal, hard-anodized CNC rails, matte parkerized steel, brushed tool steel, glass-filled polymer, and stippled grip rubber. Zero external assets.
- **Articulated 3D Human Hands** — Custom lofted bare human hands with 3-phalanx articulated fingers, curved fingernails, opposable thumbs, subtle epidermal skin sheen, and coordinated grip/trigger/reload animations.
- **Compact Outdoor Training Range** — Lightweight `20m × 34m` concrete courtyard with firing apron, lane markings, distance stencils (`10M`–`25M`), perimeter walls with pilasters, open-air firing canopy, Jersey barriers, crates, and range bench.
- **Static Practice Targets & Scoring** — 7 targets across 4 distances with raycast hit detection, spring-back recoil wobble, hit flash, persistent impact marks, surface dust puffs, hit marker & popup feedback, live `SCORE` / `HITS` counters, and target reset (`T`).
- **First-Person Navigation & Weapon Simulation**
  - Smooth `WASD` movement, `Space` jump, mouse look, and wall/object collision
  - Subtle idle breathing, movement walk-bob, and mouse sway
  - Simulated firing with recoil, muzzle flash/smoke, and trigger-finger animation
  - Multi-stage stylized reload sequence with ammo update on completion
  - Inspection showcase (`F`), right-click hold-to-aim ADS (`RMB`), mute toggle (`M`), and full restart (`RESET` / `ESC`)

## Technologies Used

- [Three.js](https://threejs.org/) (`^0.170.0`)
- [Vite](https://vitejs.dev/) (`^6.0.0`)
- Vanilla JavaScript (ES Modules)
- HTML5 & CSS3
- Web Audio API & Canvas 2D API (procedural PBR textures and sound synthesis)

## Installation & Running Locally

```bash
git clone https://github.com/your-username/ArsenalX.git
cd ArsenalX
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

Build for production:

```bash
npm run build
npm run preview
```

## Controls

| Input | Action |
| --- | --- |
| **W / A / S / D** | Move around training area |
| **Space** | Jump |
| **Mouse Move** | Look around & weapon sway |
| **Left Mouse Button** | Simulated fire (stops when empty) |
| **Right Mouse Button** | Hold to aim down sights (ADS) |
| **R** | Reload animation |
| **F** | Inspect rifle |
| **T** | Reset targets & score |
| **M** | Mute / unmute audio |
| **ESC** | Release mouse control (Pause / Resume / Restart) |

## Project Structure

```text
ArsenalX/
├── index.html
├── package.json
├── vite.config.js
├── LICENSE
├── README.md
└── src/
    ├── main.js                      # App entry point, loop, scoring, UI wiring
    ├── style.css                    # Minimal HUD, crosshair, hit marker & overlays
    ├── core/
    │   ├── scene.js                 # Renderer, sky, camera, uniform shadow-free lighting
    │   └── audio.js                 # Synthesized Web Audio API sound effects
    ├── environment/
    │   ├── rangeTextures.js         # Concrete, target board, hazard & crate textures
    │   └── trainingRange.js         # Courtyard, walls, props, targets & raycast hits
    ├── rifle/
    │   ├── textures.js              # Weapon, skin & fingernail PBR texture library
    │   ├── akModel.js               # Detailed procedural AK-style rifle builder
    │   ├── handsModel.js            # Lofted anatomical human hands & finger rigs
    │   └── vfx.js                   # Muzzle flash & smoke particle effects
    └── gameplay/
        ├── playerController.js      # First-person WASD, jump, look & collisions
        └── weaponController.js      # Weapon state machine, recoil, reload & inspect
```

## License

Released under the [MIT License](LICENSE).
