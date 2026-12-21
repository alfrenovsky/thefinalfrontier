# AGENTS.md — Repository Guide & Invariants

Guidance for AI coding agents working in `thefinalfrontier` (Space & Star VR Explorer).

## Architecture Overview
- **100% static client-side app:** Zero backend API, zero database, zero Node.js runtime in production. `dist/` is deployed to any HTTPS static host for Meta Quest 2 WebXR.
- **Tech stack:** Three.js + TypeScript + Vite (`base: './'`) + `astronomy-engine` (MIT) + Web Audio API.
- **All commands run in Docker Compose** — do not assume Node.js or Python packages are installed on the host.

## Docker Compose Convention
- Every service build context lives under `build/<service_name>/` with `additional_contexts: { project: . }` so `Dockerfile` uses `COPY --from=project ...` without duplicating root files.
- Services:
  - `dev` (`./start.sh`) — Vite HMR preview on `http://localhost:5173`.
  - `data-prep` (`./start.sh prep`, profile `prep`) — Python 3 scripts packing open astronomy data into `public/assets/`.
  - `build` (`./start.sh build`, profile `build`) — runs `npx tsc --noEmit && npm run build`, writing static files to `./dist/`.
- **Do not re-add a separate prod/nginx container** unless explicitly requested.

## Verification
Always verify code changes with:
```bash
./start.sh build
```
which runs strict TypeScript typechecking (`npx tsc --noEmit`) and the Vite production bundle inside Docker Compose.

## Critical Engineering Invariants (Do Not Break)
1. **`xr.rig` Coordinate Space (Desktop vs. VR):**
   - `camera` is a child of `xr.rig`.
   - On desktop (`!xr.isPresenting()`), **`xr.rig.position` MUST remain `(0, 0, 0)`** so `camera.position` and `OrbitControls.target` share world space. Moving `xr.rig` on desktop doubles the camera offset and breaks orbit/zoom!
   - Only move `xr.rig` when `xr.isPresenting()` is `true` (keeping full 360° head-look freedom in VR).
2. **Mouse Controls (Onshape-Style):**
   - Configured in `src/controls/onshapeControls.ts`: RMB (and LMB fallback) = Orbit, MMB / Ctrl+RMB = Pan, `wheel` = direct exponential zoom (`controls.enableZoom = false` to avoid double-zoom/damping conflicts), `F` = Zoom to Fit.
   - Always call `.blur()` on HUD `<select>` / `<button>` elements after user interaction so mouse scroll stays bound to the 3D canvas.
3. **True Scale Precision & Close-Ups:**
   - Planet radii shrink drastically in True Scale (`~0.0005` scene units for Earth).
   - Keep `controls.minDistance` scaled dynamically from `mesh.scale.x` and keep `camera.near` dynamically scaled from distance-to-target (down to `0.00002`) so close-ups never clip or lock out zoom.
   - `updateLabelsForCamera()` must use live `entry.mesh.scale.x` (not `orreryRadius`) so labels fade cleanly up close.
4. **Astronomical Time & Rotation:**
   - Drive planetary axial rotation from `simDate` (`Astronomy.SiderealTime` for Earth, real sidereal `rotationPeriodHours` for others). Never use hardcoded per-frame `rotation.y += ...` spins.
   - Track moving targets (planets / ISS) using per-frame position delta added to both `controls.target` and `camera.position`.
5. **Quest 2 VR Performance Budget:**
   - Avoid multi-pass full-screen post-processing. Use additive GLSL shaders (`depthWrite: false`) and single-draw-call `THREE.Points` buffers for stars, asteroid belt, and nebula clusters.
   - Keep `MeditationFlight` horizon-level (no barrel roll) with gentle cosine easing.
6. **Data Pipeline & Security:**
   - `public/assets/stars.bin` uses interleaved `Float32` stride 5: `[x, y, z, mag, bv]` (J2000 equatorial parsecs, converted via `equatorialToScene`).
   - Primary HYG source is `https://www.astronexus.com/downloads/catalogs/hygdata_v42.csv.gz` (GitHub repo was archived/migrated).
   ## Git Workflow (Atomic Commits & Always Push)
- **One feature or fix per commit** (atomic commits with clear conventional messages).
- **Always commit and push** to `origin main` after completing and verifying a change.
- Keep `docker-compose.override.yml` (ports and infrastructure-specific config), `dist/`, `node_modules/`, `.env*`, keys, and any private data strictly out of the git tree. Use `docker-compose.override.yml.example` for documented defaults.
