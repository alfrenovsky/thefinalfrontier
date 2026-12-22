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

/** Quintic smootherstep: zero velocity AND zero acceleration at t=0 and t=1 */
function smootherstep(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** Critically-damped spring step for ultra-soft continuous position & direction changes */
function dampVector(
  current: THREE.Vector3,
  target: THREE.Vector3,
  velocity: THREE.Vector3,
  stiffness: number,
  dt: number,
  maxSpeed?: number,
): void {
  const damping = 2 * Math.sqrt(stiffness);
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const dz = target.z - current.z;

  velocity.x += (dx * stiffness - velocity.x * damping) * dt;
  velocity.y += (dy * stiffness - velocity.y * damping) * dt;
  velocity.z += (dz * stiffness - velocity.z * damping) * dt;

  if (maxSpeed !== undefined) {
    const spdSq = velocity.lengthSq();
    if (spdSq > maxSpeed * maxSpeed) {
      velocity.multiplyScalar(maxSpeed / Math.sqrt(spdSq));
    }
  }

  current.addScaledVector(velocity, dt);
}

/**
 * Adaptive two-phase flight engine with critically-damped velocity smoothing:
 * - TRANSIT: glides briskly across open space between destinations
 * - ORBIT: decelerates gently near each nebula or world and completes serene rounds
 * Zero sudden velocity or direction snaps on phase changes or Next clicks.
 */
export class CosmicDriftFlight {
  public paused = false;
  public speed = 1.0;

  private stopIndex = 0;
  private phase: 'transit' | 'orbit' = 'orbit';
  private phaseElapsed = 0;

  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3();
  private readonly posVel = new THREE.Vector3();
  private readonly lookVel = new THREE.Vector3();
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
    if (stop.id === 'jewel_giant') {
      // Swoop gracefully down THROUGH the 3D rock & ice ring plane (1.38–2.48 R) and back out above
      const ringDive = Math.sin(t * Math.PI * 2); // dips into the ring band mid-orbit
      const dist = stop.radius * (2.65 - Math.max(0, ringDive) * 0.72); // glides down to ~1.93 R inside the ring gap
      const tiltElev = Math.cos(t * Math.PI * 2) * (stop.radius * 0.62);
      outPos.set(
        stop.position.x + Math.cos(angle) * dist,
        stop.position.y + tiltElev,
        stop.position.z + Math.sin(angle) * dist,
      );
      return;
    }
    const breathDist = baseDist * (1.0 + Math.sin(t * Math.PI * 2) * 0.1);
    const elev = Math.sin(t * Math.PI * 2) * (stop.radius * 0.24);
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
      this.posVel.set(0, 0, 0);
      this.lookVel.set(0, 0, 0);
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
    const e = smootherstep(t);

    if (this.phase === 'transit') {
      // Smooth curved arc with zero acceleration at departure and arrival
      this.computeOrbitPoint(activeStop, 0, this.desiredPos);
      this.desiredPos.lerpVectors(this.transitStartPos, this.desiredPos, e);
      this.desiredPos.y += Math.sin(e * Math.PI) * 14.0;
      this.desiredLook.lerpVectors(this.transitStartLook, activeStop.position, smootherstep(t * 0.95));
    } else {
      // Gentle slow orbit around/through the nebula or glowing world
      this.computeOrbitPoint(activeStop, t, this.desiredPos);
      this.desiredLook.copy(activeStop.position);
    }

    // Use sub-stepped critically-damped springs so acceleration & direction changes are always silky
    const subStep = Math.min(dt, 0.05);
    const posStiffness = this.phase === 'transit' ? 1.15 : 0.72;
    const lookStiffness = this.phase === 'transit' ? 0.65 : 0.55;
    const maxPosSpeed = this.phase === 'transit' ? 24.0 * this.speed : 8.5 * this.speed;

    dampVector(this.smoothPos, this.desiredPos, this.posVel, posStiffness, subStep, maxPosSpeed);
    dampVector(this.smoothLook, this.desiredLook, this.lookVel, lookStiffness, subStep);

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
