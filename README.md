# The Final Frontier — Space & Star VR Explorer

An interactive 3D space navigation and **VR relaxation** experience built with **WebXR, Three.js, TypeScript, and Vite**. Preview it directly in any desktop browser and launch into immersive stereoscopic VR on **Meta Quest 2** from any HTTPS host.

---

## Features

- **Real-Time Solar System:** Sun, 8 planets, Earth's Moon, main asteroid belt (1,600 particles), atmospheric glow halos, banded Saturn rings, and accurate live heliocentric positions & sidereal rotations via `astronomy-engine`.
- **International Space Station (ISS):** Detailed 3D ISS model with copper-gold solar arrays, radiators, blinking navigation beacons, and a 51.64° inclined orbit driven by its real ~92.68-minute period.
- **86,104 Real 3D Stars (HYG v4.2):** Spectral blackbody colors from B-V index rendered in a single Quest-friendly GLSL `Points` shader, with seamless **Solar System (AU) ↔ Interstellar (parsec)** dual-scale navigation.
- **Deep-Sky Nebulae & Galaxy:** Layered volumetric-style GLSL **Orion (M42)**, **Carina**, **Eagle (M16)**, **Rosette**, **Crab (M1)**, **Ring (M57)** nebulae, and the rotating **Andromeda Galaxy (M31)** placed along their real sky directions.
- **Guided Flight (~6 min loop):** Smooth 7-chapter VR-comfort tour (Earth & ISS → Mars → Jupiter → Saturn's rings → Deep Space departure → *through* the Orion Nebula → Carina & Andromeda vista) with labels and orbit lines hidden during flight, plus:
  - Full 360° head-look freedom on Quest 2 (`xr.rig` moves along the curve)
  - Zero-asset **Web Audio API** ambient space drone & transition chimes
  - Optional toggleable 16s box-breathing pulse ring
- **Orrery & True Scale Modes:** Toggle realistic planet/orbit ratios with dynamic near-clip plane and zoom scaling so close-ups never clip.

---

## Quick Start (Docker Compose)

No host Node.js or Python installation is required — everything runs in containers via `./start.sh`.

```bash
# Start live preview at http://localhost:5173
./start.sh

# Download & pack open astronomy datasets into public/assets/
./start.sh prep

# Build static files into dist/ (ready to upload to any HTTPS server)
./start.sh build

# Stop all containers
./start.sh stop
```

> **Note for Meta Quest 2 WebXR:** Browsers require a secure context (`https://`) for immersive VR on non-`localhost` URLs. Upload the static `./dist/` folder to any HTTPS server (GitHub Pages, Cloudflare Pages, Netlify, Nginx/Caddy, etc.) and open it in the Meta Quest Browser. No backend or Node.js server runs in production.

---

## Controls

### Desktop (Onshape-Style Mouse Navigation)

| Action | Control |
| :--- | :--- |
| **Orbit / Rotate** | Right-click drag (or Left-click drag for trackpads) |
| **Pan** | Middle-click drag or `Ctrl` + Right-click drag |
| **Zoom** | Mouse scroll wheel (exponential zoom across all scales) |
| **Zoom to Fit** | `F` key |

### Meta Quest 2 (WebXR)

| Action | Control |
| :--- | :--- |
| **6-DoF Movement** | Left thumbstick |
| **Snap-Turn (comfort)** | Right thumbstick left / right |
| **Vertical Ascend / Descend** | Right thumbstick up / down |
| **Head Look** | Always free 360° (including during Flight) |

---

## Project Structure

```text
├── build/
│   ├── dev/Dockerfile          # Vite dev server image (port 5173)
│   ├── data-prep/Dockerfile    # Python 3 data pipeline image
│   └── build/Dockerfile        # TypeScript check & static Vite build image
├── docker-compose.yml          # Container orchestration (contexts under build/<service>/)
├── start.sh                    # Helper script (dev / prep / build / stop)
├── scripts/
│   ├── prepare_data.py         # HYG v4.2 -> public/assets/stars.bin + named_stars.json
│   └── fetch_textures.py       # Equirectangular Milky Way & 2K planet maps
├── public/assets/              # Open astronomy data & attribution
└── src/
    ├── main.ts                 # Render loop, dual-scale camera, follow-target tracking
    ├── audio/ambientAudio.ts   # Procedural Web Audio API ambient space soundscape
    ├── controls/
    │   ├── onshapeControls.ts  # Onshape mouse navigation & exponential wheel zoom
    │   ├── meditationFlight.ts # 7-chapter guided VR comfort tour
    │   └── xrControls.ts       # WebXR session, rig, controllers & VRButton
    ├── core/
    │   ├── astronomy.ts        # astronomy-engine ephemeris, orbits & sidereal rotation
    │   ├── colors.ts           # B-V color index -> blackbody RGB
    │   └── scaleManager.ts     # AU <-> Parsec dual-scale frame
    ├── scene/
    │   ├── solarSystem.ts      # Sun, planets, Moon, rings, atmosphere, asteroid belt
    │   ├── iss.ts              # 3D ISS model & inclined real-period orbit
    │   ├── starField.ts        # Custom GLSL spectral 3D starfield
    │   ├── milkyWay.ts         # Sky backdrop texture + procedural GLSL fallback
    │   ├── nebulae.ts          # Volumetric-style nebulae & spiral galaxy
    │   └── labels.ts           # Lightweight sprite labels with distance fade
    └── ui/hud.ts               # Main panel, Flight bar, chapter whisper, breathing ring
```

---

## Open Data & Attribution

See [public/assets/ATTRIBUTION.md](public/assets/ATTRIBUTION.md) for full dataset credits:
- **HYG Star Catalog (v4.2):** Astronexus (CC BY-SA 4.0)
- **Planetary & Milky Way Textures:** Solar System Scope / NASA / USGS derived (CC BY 4.0)
- **Ephemeris Engine:** `astronomy-engine` (MIT)
