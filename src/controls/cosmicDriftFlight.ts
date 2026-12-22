import * as THREE from 'three';
import { CosmicStop } from '../scene/cosmicDriftScene';

export interface CosmicFlightSample {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  stop: CosmicStop;
  stopIndex: number;
  phase: 'transit' | 'orbit';
  stopChanged: boolean;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/**
 * Adaptive two-phase flight engine:
 * - TRANSIT: glides briskly across open space between destinations (Star-Trek warp feel)
 * - ORBIT: eases down smoothly near each nebula or world and completes gentle serene rounds
 */
export class CosmicDriftFlight {
  public paused = false;
  public speed = 1.0;

  private stopIndex = 0;
  private phase: 'transit' | 'orbit' = 'orbit';
  private phaseElapsed = 0;

  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly transitStartPos = new THREE.Vector3();
  private readonly transitStartLook = new THREE.Vector3();
  private initialized = false;

  constructor(private readonly stops: CosmicStop[]) {}

  public getCurrentStop(): CosmicStop {
    return this.stops[this.stopIndex];
  }

  public getStopIndex(): number {
    return this.stopIndex;
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  public setSpeed(speed: number): void {
    this.speed = Math.max(0.25, Math.min(3.0, speed));
  }

  public nextStop(): CosmicStop {
    this.transitStartPos.copy(this.smoothPos);
    this.transitStartLook.copy(this.smoothLook);
    this.stopIndex = (this.stopIndex + 1) % this.stops.length;
    this.phase = 'transit';
    this.phaseElapsed = 0;
    return this.stops[this.stopIndex];
  }

  private computeOrbitPoint(stop: CosmicStop, t: number, outPos: THREE.Vector3): void {
    const angle = t * Math.PI * 2 * stop.orbitTurns;
    const baseDist = stop.radius * stop.orbitDistMult;
    const breathDist = baseDist * (1.0 + Math.sin(t * Math.PI * 2) * 0.12);
    const elev = Math.sin(t * Math.PI * 2) * (stop.radius * 0.28);
    outPos.set(
      stop.position.x + Math.cos(angle) * breathDist,
      stop.position.y + elev,
      stop.position.z + Math.sin(angle) * breathDist,
    );
  }

  public update(dt: number): CosmicFlightSample {
    const stop = this.stops[this.stopIndex];
    if (!this.initialized) {
      this.computeOrbitPoint(stop, 0, this.smoothPos);
      this.smoothLook.copy(stop.position);
      this.initialized = true;
    }

    let stopChanged = false;
    if (!this.paused) {
      this.phaseElapsed += dt * this.speed;
      const duration = this.phase === 'transit' ? stop.transitSec : stop.orbitSec;
      if (this.phaseElapsed >= duration) {
        this.phaseElapsed = 0;
        if (this.phase === 'transit') {
          this.phase = 'orbit';
        } else {
          this.transitStartPos.copy(this.smoothPos);
          this.transitStartLook.copy(this.smoothLook);
          this.stopIndex = (this.stopIndex + 1) % this.stops.length;
          this.phase = 'transit';
          stopChanged = true;
        }
      }
    }

    const activeStop = this.stops[this.stopIndex];
    const duration = this.phase === 'transit' ? activeStop.transitSec : activeStop.orbitSec;
    const t = THREE.MathUtils.clamp(this.phaseElapsed / duration, 0, 1);
    const e = easeInOutSine(t);

    if (this.phase === 'transit') {
      // Glide fast across open space, decelerating smoothly into the entry point of the orbit
      this.computeOrbitPoint(activeStop, 0, this.desiredPos);
      this.desiredPos.lerpVectors(this.transitStartPos, this.desiredPos, e);
      // Gentle curved arc so transitions feel cinematic and flowing
      this.desiredPos.y += Math.sin(e * Math.PI) * 14.0;
      this.desiredLook.lerpVectors(this.transitStartLook, activeStop.position, Math.min(1, e * 1.2));
    } else {
      // Slow serene orbit around/through the nebula or glowing world
      this.computeOrbitPoint(activeStop, t, this.desiredPos);
      this.desiredLook.copy(activeStop.position);
    }

    const alpha = 1 - Math.exp(-dt * (this.phase === 'transit' ? 2.4 : 1.6));
    this.smoothPos.lerp(this.desiredPos, alpha);
    this.smoothLook.lerp(this.desiredLook, alpha);

    return {
      position: this.smoothPos,
      lookAt: this.smoothLook,
      stop: activeStop,
      stopIndex: this.stopIndex,
      phase: this.phase,
      stopChanged,
    };
  }
}
