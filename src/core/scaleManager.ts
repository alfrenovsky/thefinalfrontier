import { AU_TO_SCENE, PC_IN_AU, PC_IN_LY } from './astronomy';

export type ScaleMode = 'solar' | 'interstellar';

export interface PresetTarget {
  id: string;
  label: string;
  mode: ScaleMode;
  /** Position in AU (if solar) or Parsecs (if interstellar) */
  position: [number, number, number];
  /** Default camera distance offset from target in local mode units (AU or pc) */
  distance: number;
}

export const DEFAULT_PRESETS: PresetTarget[] = [
  { id: 'overview', label: 'Solar System', mode: 'solar', position: [0, 0, 0], distance: 26 },
  { id: 'sun', label: 'Sun (Sol)', mode: 'solar', position: [0, 0, 0], distance: 1.6 },
  { id: 'earth', label: 'Earth', mode: 'solar', position: [0, 0, 0], distance: 0.45 },
  { id: 'mars', label: 'Mars', mode: 'solar', position: [0, 0, 0], distance: 0.35 },
  { id: 'jupiter', label: 'Jupiter', mode: 'solar', position: [0, 0, 0], distance: 1.1 },
  { id: 'saturn', label: 'Saturn', mode: 'solar', position: [0, 0, 0], distance: 1.0 },
  { id: 'local_stars', label: 'Local Stars (15 ly)', mode: 'interstellar', position: [0, 0, 0], distance: 6.0 },
  { id: 'alpha_cen', label: 'Alpha Centauri', mode: 'interstellar', position: [0, 0, 0], distance: 1.8 },
  { id: 'sirius', label: 'Sirius', mode: 'interstellar', position: [0, 0, 0], distance: 2.0 },
  { id: 'vega', label: 'Vega', mode: 'interstellar', position: [0, 0, 0], distance: 3.0 },
  { id: 'polaris', label: 'Polaris', mode: 'interstellar', position: [0, 0, 0], distance: 18.0 },
];

/**
 * Tracks a dual-scale coordinate frame so float32 WebGL never suffers jitter:
 * - In 'solar' mode, 1 AU = AU_TO_SCENE (6.0) scene units and stars render at infinity (no parallax).
 * - In 'interstellar' mode, 1 Parsec = 10.0 scene units and the Solar System fades to a bright Sol marker.
 *
 * When zooming far past SOLAR_TO_STAR_THRESHOLD_AU, the manager smoothly flips into interstellar mode
 * and vice versa when zooming back in toward Sol.
 */
export const PC_TO_SCENE = 10.0;
export const SOLAR_MAX_SCENE_DIST = 480; // ~80 AU before transitioning to interstellar
export const INTERSTELLAR_MIN_SCENE_DIST = 0.08; // ~0.008 pc (~1,650 AU) before returning to solar

export class ScaleManager {
  public mode: ScaleMode = 'solar';
  /** 0 = pure solar system, 1 = pure interstellar */
  public blend = 0;

  /** Interstellar camera origin offset in parsecs (64-bit precision) */
  public originPc = { x: 0, y: 0, z: 0 };

  public setMode(next: ScaleMode): void {
    this.mode = next;
  }

  public update(dt: number): void {
    const targetBlend = this.mode === 'interstellar' ? 1 : 0;
    const speed = Math.min(1, dt * 3.5);
    this.blend += (targetBlend - this.blend) * speed;
    if (Math.abs(targetBlend - this.blend) < 0.001) {
      this.blend = targetBlend;
    }
  }

  public formatDistance(cameraDistanceScene: number): string {
    if (this.mode === 'solar') {
      const au = cameraDistanceScene / AU_TO_SCENE;
      if (au < 0.01) {
        const km = Math.round(au * 149_597_870.7);
        return `${km.toLocaleString()} km`;
      }
      if (au < 100) {
        return `${au.toFixed(2)} AU`;
      }
      return `${(au / PC_IN_AU * PC_IN_LY).toFixed(4)} ly`;
    }
    const pc = cameraDistanceScene / PC_TO_SCENE;
    const ly = pc * PC_IN_LY;
    if (ly < 0.5) {
      return `${Math.round(pc * PC_IN_AU).toLocaleString()} AU`;
    }
    return `${ly.toFixed(1)} ly (${pc.toFixed(2)} pc)`;
  }
}
