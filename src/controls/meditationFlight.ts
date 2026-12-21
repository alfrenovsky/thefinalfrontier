import * as THREE from 'three';
import { ScaleMode } from '../core/scaleManager';
import { SolarSystemHandle } from '../scene/solarSystem';
import { NebulaeHandle } from '../scene/nebulae';

export interface FlightChapter {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  mode: ScaleMode;
}

export const FLIGHT_CHAPTERS: FlightChapter[] = [
  { id: 'earth', title: 'Earth', subtitle: 'Dawn Over Home & the ISS', durationSec: 55, mode: 'solar' },
  { id: 'mars', title: 'Mars', subtitle: 'The Quiet Red Horizon', durationSec: 45, mode: 'solar' },
  { id: 'jupiter', title: 'Jupiter', subtitle: 'Drifting Past the Giant', durationSec: 45, mode: 'solar' },
  { id: 'saturn', title: 'Saturn', subtitle: 'Across Rings of Ice', durationSec: 55, mode: 'solar' },
  { id: 'depart', title: 'Deep Space', subtitle: 'Leaving the Solar System', durationSec: 42, mode: 'interstellar' },
  { id: 'orion', title: 'Orion Nebula', subtitle: 'Inside a Stellar Nursery', durationSec: 60, mode: 'interstellar' },
  { id: 'vista', title: 'Carina & Andromeda', subtitle: 'Island Universes in the Dark', durationSec: 52, mode: 'interstellar' },
];

export interface FlightSample {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  mode: ScaleMode;
  chapterIndex: number;
  chapterProgress: number;
  chapter: FlightChapter;
  chapterChanged: boolean;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/** Computes a serene sunlit 3/4 orbital arc around a Solar System planet. */
function computePlanetArc(
  solarSystem: SolarSystemHandle,
  planetId: string,
  t: number,
  radiusMultStart: number,
  radiusMultEnd: number,
  angleSpanRad: number,
  elevRad: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3,
): void {
  solarSystem.getTargetPosition(planetId, outLook);
  const entry = solarSystem.planets.get(planetId);
  const r = entry ? Math.max(0.0005, entry.mesh.scale.x) : 0.082;
  const eased = easeInOutSine(t);
  const dist = r * THREE.MathUtils.lerp(radiusMultStart, radiusMultEnd, eased);

  // Anchor angle facing the sunlit side of the planet
  const toSun = outLook.clone().negate().normalize();
  const baseAngle = Math.atan2(toSun.z, toSun.x);
  const angle = baseAngle + (eased - 0.5) * angleSpanRad;
  const elev = elevRad + Math.sin(eased * Math.PI) * 0.12;

  outPos.set(
    outLook.x + Math.cos(angle) * Math.cos(elev) * dist,
    outLook.y + Math.sin(elev) * dist,
    outLook.z + Math.sin(angle) * Math.cos(elev) * dist,
  );
}

/**
 * Continuous, VR-comfort-first guided flight engine for meditation.
 * - Keeps horizon level (no barrel roll)
 * - Uses gentle cosine easing
 * - Dynamically tracks live ephemeris planet positions
 * - Supports seamless Solar System -> Interstellar -> Nebula fly-through
 */
export class MeditationFlight {
  public active = false;
  public paused = false;
  public speed = 1.0;

  private chapterIndex = 0;
  private chapterElapsed = 0;

  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();
  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private initialized = false;

  public getCurrentChapter(): FlightChapter {
    return FLIGHT_CHAPTERS[this.chapterIndex];
  }

  public getChapterIndex(): number {
    return this.chapterIndex;
  }

  public start(currentCamPos: THREE.Vector3, currentLookAt: THREE.Vector3): FlightChapter {
    this.active = true;
    this.paused = false;
    this.chapterIndex = 0;
    this.chapterElapsed = 0;
    this.smoothPos.copy(currentCamPos);
    this.smoothLook.copy(currentLookAt);
    this.initialized = true;
    return this.getCurrentChapter();
  }

  public stop(): void {
    this.active = false;
    this.paused = false;
    this.initialized = false;
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  public setSpeed(speed: number): void {
    this.speed = Math.max(0.25, Math.min(3.0, speed));
  }

  public nextChapter(): FlightChapter {
    this.chapterIndex = (this.chapterIndex + 1) % FLIGHT_CHAPTERS.length;
    this.chapterElapsed = 0;
    return this.getCurrentChapter();
  }

  public update(
    dt: number,
    solarSystem: SolarSystemHandle,
    nebulae: NebulaeHandle,
  ): FlightSample | null {
    if (!this.active) return null;

    let chapterChanged = false;
    const chapter = FLIGHT_CHAPTERS[this.chapterIndex];

    if (!this.paused) {
      this.chapterElapsed += dt * this.speed;
      if (this.chapterElapsed >= chapter.durationSec) {
        this.chapterElapsed = 0;
        this.chapterIndex = (this.chapterIndex + 1) % FLIGHT_CHAPTERS.length;
        chapterChanged = true;
      }
    }

    const activeChapter = FLIGHT_CHAPTERS[this.chapterIndex];
    const t = THREE.MathUtils.clamp(this.chapterElapsed / activeChapter.durationSec, 0, 1);
    const e = easeInOutSine(t);

    switch (activeChapter.id) {
      case 'earth':
        computePlanetArc(solarSystem, 'earth', t, 4.6, 3.6, Math.PI * 0.95, 0.22, this.targetPos, this.targetLook);
        break;
      case 'mars':
        computePlanetArc(solarSystem, 'mars', t, 5.2, 4.0, Math.PI * 0.85, 0.2, this.targetPos, this.targetLook);
        break;
      case 'jupiter':
        computePlanetArc(solarSystem, 'jupiter', t, 4.8, 3.8, Math.PI * 0.9, 0.16, this.targetPos, this.targetLook);
        break;
      case 'saturn':
        // Swoop gracefully above and across Saturn's sunlit ring plane
        computePlanetArc(solarSystem, 'saturn', t, 5.4, 4.2, Math.PI * 1.15, 0.34 - e * 0.52, this.targetPos, this.targetLook);
        break;
      case 'depart': {
        // Pull back gently from the Solar System into glowing 3D interstellar space
        solarSystem.getTargetPosition('sun', this.tmpA);
        const startDist = 18;
        const endDist = 92;
        const d = THREE.MathUtils.lerp(startDist, endDist, e);
        const angle = 0.7 + e * 0.8;
        this.targetPos.set(Math.cos(angle) * d, 14 + e * 18, Math.sin(angle) * d);
        this.targetLook.copy(this.tmpA);
        break;
      }
      case 'orion': {
        // Drift serenely right THROUGH the glowing heart of the Orion Nebula
        if (nebulae.getNebulaPosition('orion_nebula', this.tmpA)) {
          const driftX = THREE.MathUtils.lerp(-22, 22, e);
          const driftY = Math.sin(e * Math.PI) * 5.5 - 2.0;
          const driftZ = THREE.MathUtils.lerp(28, -22, e);
          this.targetPos.set(this.tmpA.x + driftX, this.tmpA.y + driftY, this.tmpA.z + driftZ);
          this.targetLook.set(this.tmpA.x + driftX * 0.2, this.tmpA.y, this.tmpA.z + driftZ * 0.15);
        }
        break;
      }
      case 'vista': {
        // Smooth glide from Carina Nebula framing Andromeda Galaxy in the distance
        const hasCarina = nebulae.getNebulaPosition('carina_nebula', this.tmpA);
        const hasM31 = nebulae.getNebulaPosition('andromeda', this.tmpB);
        if (hasCarina && hasM31) {
          this.targetPos.set(
            THREE.MathUtils.lerp(this.tmpA.x + 18, this.tmpB.x - 42, e),
            THREE.MathUtils.lerp(this.tmpA.y + 8, this.tmpB.y + 12, e),
            THREE.MathUtils.lerp(this.tmpA.z + 34, this.tmpB.z + 46, e),
          );
          this.targetLook.lerpVectors(this.tmpA, this.tmpB, e);
        }
        break;
      }
    }

    if (!this.initialized || chapterChanged) {
      // Soft lerp so chapter switches glide effortlessly rather than snapping
      this.initialized = true;
    }

    const followAlpha = 1 - Math.exp(-dt * (activeChapter.mode === 'solar' ? 1.8 : 0.9));
    this.smoothPos.lerp(this.targetPos, followAlpha);
    this.smoothLook.lerp(this.targetLook, followAlpha);

    return {
      position: this.smoothPos,
      lookAt: this.smoothLook,
      mode: activeChapter.mode,
      chapterIndex: this.chapterIndex,
      chapterProgress: t,
      chapter: activeChapter,
      chapterChanged,
    };
  }
}
