import * as Astronomy from 'astronomy-engine';

export interface BodyPositionAU {
  x: number;
  y: number;
  z: number;
}

export interface PlanetDefinition {
  id: string;
  name: string;
  body: Astronomy.Body;
  radiusKm: number;
  /** Visual radius in scene units when using Orrery Scale mode */
  orreryRadius: number;
  color: string;
  orbitalPeriodDays: number;
  /** Sidereal rotation period in hours (negative = retrograde) */
  rotationPeriodHours: number;
  hasRings?: boolean;
  ringInner?: number;
  ringOuter?: number;
  textureFile?: string;
}

export const PLANETS: PlanetDefinition[] = [
  {
    id: 'mercury',
    name: 'Mercury',
    body: Astronomy.Body.Mercury,
    radiusKm: 2439.7,
    orreryRadius: 0.045,
    color: '#a8a29e',
    orbitalPeriodDays: 87.97,
    rotationPeriodHours: 1407.6,
    textureFile: 'mercury.jpg',
  },
  {
    id: 'venus',
    name: 'Venus',
    body: Astronomy.Body.Venus,
    radiusKm: 6051.8,
    orreryRadius: 0.075,
    color: '#e6c28b',
    orbitalPeriodDays: 224.7,
    rotationPeriodHours: -5832.5,
    textureFile: 'venus.jpg',
  },
  {
    id: 'earth',
    name: 'Earth',
    body: Astronomy.Body.Earth,
    radiusKm: 6371.0,
    orreryRadius: 0.082,
    color: '#3b82f6',
    orbitalPeriodDays: 365.256,
    rotationPeriodHours: 23.93447,
    textureFile: 'earth.jpg',
  },
  {
    id: 'mars',
    name: 'Mars',
    body: Astronomy.Body.Mars,
    radiusKm: 3389.5,
    orreryRadius: 0.058,
    color: '#d96b43',
    orbitalPeriodDays: 686.98,
    rotationPeriodHours: 24.6229,
    textureFile: 'mars.jpg',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    body: Astronomy.Body.Jupiter,
    radiusKm: 69911,
    orreryRadius: 0.24,
    color: '#d8b48c',
    orbitalPeriodDays: 4332.59,
    rotationPeriodHours: 9.925,
    textureFile: 'jupiter.jpg',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    body: Astronomy.Body.Saturn,
    radiusKm: 58232,
    orreryRadius: 0.2,
    color: '#e5cf9b',
    orbitalPeriodDays: 10759.22,
    rotationPeriodHours: 10.656,
    hasRings: true,
    ringInner: 1.35,
    ringOuter: 2.35,
    textureFile: 'saturn.jpg',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    body: Astronomy.Body.Uranus,
    radiusKm: 25362,
    orreryRadius: 0.13,
    color: '#7dd3d8',
    orbitalPeriodDays: 30688.5,
    rotationPeriodHours: -17.24,
    hasRings: true,
    ringInner: 1.4,
    ringOuter: 1.65,
    textureFile: 'uranus.jpg',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    body: Astronomy.Body.Neptune,
    radiusKm: 24622,
    orreryRadius: 0.125,
    color: '#4f7df3',
    orbitalPeriodDays: 60182,
    rotationPeriodHours: 16.11,
    textureFile: 'neptune.jpg',
  },
];

/** 1 AU in scene units (Solar System mode). Keeps distances compact & crisp in float32. */
export const AU_TO_SCENE = 6.0;
/** 1 AU in kilometers */
export const AU_KM = 149_597_870.7;
/** 1 Parsec in AU */
export const PC_IN_AU = 206_264.806;
/** 1 Parsec in Light-Years */
export const PC_IN_LY = 3.26156;

/**
 * Converts J2000 equatorial vector (x, y, z) to Three.js right-handed Y-up ecliptic-ish coords.
 * Rotates by Earth's axial obliquity (23.4393°) so the Solar System lies mostly in the XZ plane.
 */
const OBLIQUITY_RAD = (23.4392911 * Math.PI) / 180;
const COS_E = Math.cos(OBLIQUITY_RAD);
const SIN_E = Math.sin(OBLIQUITY_RAD);

export function equatorialToScene(x: number, y: number, z: number): BodyPositionAU {
  // Equatorial -> Ecliptic
  const xe = x;
  const ye = y * COS_E + z * SIN_E;
  const ze = -y * SIN_E + z * COS_E;
  // Map ecliptic plane (xe, ye) to Three.js horizontal plane (X, -Z) with ecliptic North as +Y
  return { x: xe, y: ze, z: -ye };
}

/** Computes heliocentric position (AU) in Three.js Y-up coordinates for a given date. */
export function getHeliocentricPositionAU(body: Astronomy.Body, date: Date): BodyPositionAU {
  const vec = Astronomy.HelioVector(body, date);
  return equatorialToScene(vec.x, vec.y, vec.z);
}

/** Computes Greenwich Mean Sidereal Time angle in radians for Earth's real axial rotation. */
export function getEarthRotationRad(date: Date): number {
  const gmstHours = Astronomy.SiderealTime(date);
  return (gmstHours / 24) * Math.PI * 2;
}

/** Computes geocentric Moon offset (AU) in Three.js Y-up coordinates. */
export function getMoonOffsetAU(date: Date): BodyPositionAU {
  const vec = Astronomy.GeoMoon(date);
  return equatorialToScene(vec.x, vec.y, vec.z);
}

/** Samples a closed heliocentric orbit loop (in AU) for drawing orbit lines. */
export function sampleOrbitAU(planet: PlanetDefinition, referenceDate: Date, segments = 180): BodyPositionAU[] {
  const pts: BodyPositionAU[] = [];
  const startMs = referenceDate.getTime();
  const periodMs = planet.orbitalPeriodDays * 86_400_000;
  for (let i = 0; i <= segments; i++) {
    const d = new Date(startMs + (i / segments) * periodMs);
    pts.push(getHeliocentricPositionAU(planet.body, d));
  }
  return pts;
}
