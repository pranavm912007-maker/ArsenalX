# ArsenalX — First-Person Rifle Simulator

A minimal, interactive 3D first-person weapon showcase built with **Three.js**, **JavaScript**, **Vite**, **HTML**, and **CSS**. ArsenalX focuses on a single procedurally modeled modern AK-style rifle with articulated first-person tactical hands, procedural PBR surface textures, synthesized Web Audio sound effects, and smooth visual simulation animations against a plain neutral backdrop.

> **Disclaimer:** All weapon models, sounds, counters, and animations are purely fictional visual game simulations. No real-world firearm engineering specifications, internal mechanisms, or operating instructions are implemented.

## Features

- **Detailed Procedural Modern AK-Style Rifle** — Multi-part dark metal and black polymer geometry featuring beveled receiver, top rail dust cover, front hooded sight and rear sight, ventilated tactical handguard, angled muzzle compensator, curved ribbed magazine, ergonomic pistol grip, folding-style buttstock, rivets, selector lever, and animated charging handle.
- **Procedural PBR Canvas Textures** — Runtime-generated albedo, bump, and roughness maps for brushed gunmetal steel, ribbed stamped steel, stippled black polymer, waffle-ribbed magazine polymer, and matte glove fabric. Zero external asset dependencies.
- **Articulated First-Person Hands** — Tactical gloved hands gripping the rifle and animating naturally during recoil, reload, and inspection.
- **Interactive Weapon Simulation**
  - Smooth mouse-look sway and subtle idle breathing motion
  - Simulated firing with upward/backward visual recoil, charging handle motion, trigger squeeze, brief muzzle flash, and dissipating muzzle smoke
  - Full multi-stage reload sequence with magazine removal/insertion and ammo update upon completion
  - Smooth rifle inspection animation (`F`)
  - Close-up weapon view toggle (`V`)
  - Full state reset/restart without refreshing the page
- **Synthesized Web Audio Engine** — Original procedural sound effects for simulated firing, empty clicks, reload stages, inspection handling, and mute/unmute control (`M`).
- **Clean Minimal HUD** — Magazine and reserve counters, ammo progress bar, live status indicators, audio toggle, and on-screen control guide.
- **Simple, Lightweight Rendering** — Plain neutral background, uniform shadow-free lighting, no environment scenery, smooth performance on standard laptops.

## Technologies Used

- [Three.js](https://threejs.org/) (`^0.170.0`)
- [Vite](https://vitejs.dev/) (`^6.0.0`)
- Vanilla JavaScript (ES Modules)
- HTML5 & CSS3
- Web Audio API & Canvas 2D API (procedural textures and sound synthesis)

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/ArsenalX.git
   cd ArsenalX
   ```
2. Install dependencies:
   ```bash
   npm install
   ```

## Running Locally

Start the development server:

```bash
npm run dev
```

Open the local URL printed by Vite (by default `http://localhost:5173`).

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Controls

| Input | Action |
| --- | --- |
| **Mouse Move** | Smooth weapon sway and camera look |
| **Left Mouse Button** | Simulated fire (stops when magazine is empty) |
| **R** | Reload animation |
| **F** | Inspect rifle |
| **V** | Toggle closer weapon view |
| **M** | Mute / unmute audio |
| **ESC** | Release mouse control (opens Resume / Restart overlay) |

## Project Structure

```text
ArsenalX/
├── index.html
├── package.json
├── vite.config.js
├── LICENSE
├── README.md
└── src/
    ├── main.js                  # App entry point, animation loop, HUD/UI bindings
    ├── style.css                # Minimal HUD, start screen, and pause overlay styles
    ├── core/
    │   ├── scene.js             # Renderer, camera, neutral background, shadow-free lighting
    │   └── audio.js             # Synthesized Web Audio API sound effects
    ├── rifle/
    │   ├── textures.js          # Procedural PBR canvas textures
    │   ├── akModel.js           # Modular modern AK-style rifle builder
    │   ├── handsModel.js        # Articulated first-person gloved hands
    │   └── vfx.js               # Muzzle flash and smoke particle effects
    └── gameplay/
        └── weaponController.js  # Weapon state machine, recoil, reload, inspect, sway, ammo
```

## License

This project is released under the [MIT License](LICENSE).
