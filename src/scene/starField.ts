import * as THREE from 'three';
import { equatorialToScene } from '../core/astronomy';
import { bvToRgb } from '../core/colors';
import { PC_TO_SCENE } from '../core/scaleManager';

export interface NamedStar {
  name: string;
  /** Scene coordinates in parsecs (converted to Three.js Y-up ecliptic) */
  x: number;
  y: number;
  z: number;
  mag: number;
  bv: number;
  distPc: number;
  spect?: string;
}

interface RawNamedStar {
  name: string;
  x: number;
  y: number;
  z: number;
  mag: number;
  bv: number;
  dist?: number;
  spect?: string;
}

export interface StarFieldHandle {
  points: THREE.Points;
  solMarker: THREE.Sprite;
  starCount: number;
  sourceLabel: string;
  namedStars: NamedStar[];
  update(blendInterstellar: number, pixelRatio: number, cameraPos: THREE.Vector3, vrMode?: boolean): void;
  setOriginPc(x: number, y: number, z: number): void;
  ready: Promise<void>;
}

/** Curated real nearby / landmark stars (J2000 equatorial parsecs) for fallback & instant labels */
const BUILTIN_NAMED_STARS: RawNamedStar[] = [
  { name: 'Alpha Centauri', x: -0.494, y: -0.415, z: -1.158, mag: -0.27, bv: 0.71, spect: 'G2V' },
  { name: 'Barnard\'s Star', x: -0.056, y: -1.812, z: 0.149, mag: 9.53, bv: 1.74, spect: 'M4Ve' },
  { name: 'Sirius', x: -0.495, y: 2.476, z: -0.758, mag: -1.46, bv: 0.0, spect: 'A1V' },
  { name: 'Epsilon Eridani', x: 1.999, y: 2.517, z: -0.531, mag: 3.73, bv: 0.88, spect: 'K2V' },
  { name: 'Procyon', x: -1.448, y: 3.164, z: 0.319, mag: 0.34, bv: 0.42, spect: 'F5IV' },
  { name: 'Tau Ceti', x: 3.19, y: 1.565, z: -1.031, mag: 3.5, bv: 0.72, spect: 'G8V' },
  { name: 'Altair', x: 2.388, y: -4.46, z: 0.785, mag: 0.77, bv: 0.22, spect: 'A7V' },
  { name: 'Vega', x: 0.996, y: -6.265, z: 4.803, mag: 0.03, bv: 0.0, spect: 'A0V' },
  { name: 'Fomalhaut', x: 7.032, y: -2.011, z: -3.776, mag: 1.16, bv: 0.09, spect: 'A3V' },
  { name: 'Arcturus', x: -9.498, y: -5.367, z: 3.704, mag: -0.04, bv: 1.23, spect: 'K1.5III' },
  { name: 'Capella', x: 2.573, y: 8.644, z: 9.486, mag: 0.08, bv: 0.8, spect: 'G5III' },
  { name: 'Aldebaran', x: 7.64, y: 17.75, z: 5.79, mag: 0.85, bv: 1.54, spect: 'K5III' },
  { name: 'Polaris', x: 21.8, y: 15.1, z: 130.5, mag: 1.98, bv: 0.6, spect: 'F7Ib' },
  { name: 'Betelgeuse', x: 6.5, y: 150.5, z: 19.6, mag: 0.42, bv: 1.85, spect: 'M1-2Ia' },
  { name: 'Rigel', x: 46.7, y: 256.5, z: -37.7, mag: 0.13, bv: -0.03, spect: 'B8Ia' },
];

function createGlowTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.18, innerHex);
  grad.addColorStop(0.5, outerRgba);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStarGeometryFromBuffers(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.computeBoundingSphere();
  return geo;
}

function generateProceduralFallback(): {
  geometry: THREE.BufferGeometry;
  count: number;
  named: NamedStar[];
} {
  const count = 9000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const named: NamedStar[] = [];

  // Deterministic pseudo-random generator
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let idx = 0;
  for (const s of BUILTIN_NAMED_STARS) {
    const p = equatorialToScene(s.x, s.y, s.z);
    const distPc = Math.hypot(s.x, s.y, s.z);
    named.push({ name: s.name, x: p.x, y: p.y, z: p.z, mag: s.mag, bv: s.bv, distPc, spect: s.spect });

    positions[idx * 3] = p.x;
    positions[idx * 3 + 1] = p.y;
    positions[idx * 3 + 2] = p.z;
    const c = bvToRgb(s.bv);
    colors[idx * 3] = c.r;
    colors[idx * 3 + 1] = c.g;
    colors[idx * 3 + 2] = c.b;
    sizes[idx] = Math.max(2.2, 6.8 - s.mag * 0.85);
    idx++;
  }

  for (; idx < count; idx++) {
    // Mix dense local neighborhood (2–45 pc) and wider sphere (45–280 pc)
    const r = idx < count * 0.45 ? 1.8 + Math.pow(rand(), 0.7) * 44 : 45 + Math.pow(rand(), 0.8) * 235;
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);

    positions[idx * 3] = r * s * Math.cos(theta);
    positions[idx * 3 + 1] = r * u;
    positions[idx * 3 + 2] = r * s * Math.sin(theta);

    // Realistic spectral distribution (more K/M/G stars, fewer blue O/B giants)
    const bvPick = rand();
    const bv = bvPick < 0.08 ? -0.25 + rand() * 0.35 : bvPick < 0.42 ? 0.1 + rand() * 0.6 : 0.7 + rand() * 1.1;
    const c = bvToRgb(bv);
    colors[idx * 3] = c.r;
    colors[idx * 3 + 1] = c.g;
    colors[idx * 3 + 2] = c.b;

    const bright = rand();
    sizes[idx] = bright > 0.96 ? 3.8 + rand() * 2.4 : 1.1 + rand() * 2.2;
  }

  return {
    geometry: buildStarGeometryFromBuffers(positions, colors, sizes),
    count,
    named,
  };
}

export function createStarField(): StarFieldHandle {
  const fallback = generateProceduralFallback();

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: 1.0 },
      uScale: { value: PC_TO_SCENE },
      uBlendInterstellar: { value: 0.0 },
      uOriginPc: { value: new THREE.Vector3(0, 0, 0) },
      uCamPos: { value: new THREE.Vector3(0, 0, 0) },
      uVrSoftness: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;

      uniform float uPixelRatio;
      uniform float uScale;
      uniform float uBlendInterstellar;
      uniform vec3 uOriginPc;
      uniform vec3 uCamPos;
      uniform float uVrSoftness;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vDefocus;

      void main() {
        vec3 starPc = position - uOriginPc;
        // In Solar System mode, lock stars at a far sphere centered on the camera (zero parallax)
        vec3 skyDir = normalize(starPc + vec3(0.0, 0.0, 1e-6));
        vec3 skyPos = uCamPos + skyDir * 1200.0;
        vec3 parallaxPos = starPc * uScale;

        vec3 finalPos = mix(skyPos, parallaxPos, uBlendInterstellar);
        vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
        float viewDist = max(0.5, -mvPosition.z);

        // Size attenuation only when flying in 3D interstellar mode
        float skySize = aSize * uPixelRatio * 1.15;
        float spaceSize = aSize * uPixelRatio * clamp(28.0 / sqrt(viewDist), 0.75, 4.2);

        // Optical defocus for distant/tiny stars to prevent sub-pixel shimmer & moiré during VR roll
        float faintDefocus = clamp((2.6 - aSize) / 1.8, 0.0, 1.0);
        float distDefocus = smoothstep(140.0, 900.0, viewDist) * uBlendInterstellar;
        vDefocus = clamp(max(faintDefocus * 0.75, distDefocus) + uVrSoftness * 0.28, 0.0, 1.0);

        float minPx = mix(2.8, 3.6, uVrSoftness);
        float basePx = mix(skySize, spaceSize, uBlendInterstellar);
        gl_PointSize = clamp(basePx + vDefocus * mix(0.6, 1.4, uVrSoftness), minPx, 48.0);
        gl_Position = projectionMatrix * mvPosition;

        vColor = aColor;
        float baseAlpha = mix(0.86, 1.0, uBlendInterstellar);
        // Slightly lower alpha as defocus grows so energy stays balanced & calm
        vAlpha = baseAlpha * mix(1.0, 0.62, vDefocus);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vDefocus;

      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;

        // Soft diffused sphere; blends wider & gentler when defocused
        float edge = 1.0 - smoothstep(mix(0.32, 0.08, vDefocus), 1.0, r2);
        float coreFalloff = mix(6.8, 2.8, vDefocus);
        float haloFalloff = mix(2.1, 1.35, vDefocus);
        float core = exp(-r2 * coreFalloff);
        float halo = exp(-r2 * haloFalloff) * 0.62;
        float intensity = clamp((core * mix(1.0, 0.58, vDefocus) + halo) * edge, 0.0, 1.0);

        vec3 col = mix(vColor, vec3(1.0), core * mix(0.62, 0.28, vDefocus));
        gl_FragColor = vec4(col * intensity, intensity * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(fallback.geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -2;

  const solMarker = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture('#fff5cc', 'rgba(255, 210, 120, 0.35)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    }),
  );
  solMarker.scale.set(0.65, 0.65, 1);

  const handle: StarFieldHandle = {
    points,
    solMarker,
    starCount: fallback.count,
    sourceLabel: 'Procedural fallback (run data-prep for HYG catalog)',
    namedStars: fallback.named,
    ready: Promise.resolve(),
    setOriginPc(x: number, y: number, z: number) {
      material.uniforms.uOriginPc.value.set(x, y, z);
    },
    update(blendInterstellar: number, pixelRatio: number, cameraPos: THREE.Vector3, vrMode = false) {
      material.uniforms.uBlendInterstellar.value = blendInterstellar;
      material.uniforms.uPixelRatio.value = pixelRatio;
      material.uniforms.uCamPos.value.copy(cameraPos);
      material.uniforms.uVrSoftness.value = vrMode ? 1.0 : 0.0;
      solMarker.visible = blendInterstellar > 0.02;
      (solMarker.material as THREE.SpriteMaterial).opacity = blendInterstellar;
    },
  };

  // Attempt to load binary HYG catalog generated by scripts/prepare_data.py
  handle.ready = (async () => {
    try {
      const res = await fetch('./assets/stars.bin');
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const floats = new Float32Array(buf);
      // Packed stride: [x, y, z, mag, bv] = 5 float32 per star
      const stride = 5;
      const count = Math.floor(floats.length / stride);
      if (count < 100) return;

      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const base = i * stride;
        const p = equatorialToScene(floats[base], floats[base + 1], floats[base + 2]);
        const mag = floats[base + 3];
        const bv = floats[base + 4];

        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;

        const c = bvToRgb(bv);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;

        sizes[i] = Math.max(1.0, Math.min(8.5, 6.2 - mag * 0.55));
      }

      const oldGeo = points.geometry;
      points.geometry = buildStarGeometryFromBuffers(positions, colors, sizes);
      oldGeo.dispose();

      handle.starCount = count;
      handle.sourceLabel = `HYG open catalog (${count.toLocaleString()} stars)`;

      const namedRes = await fetch('./assets/named_stars.json');
      if (namedRes.ok) {
        const rawNamed = (await namedRes.json()) as RawNamedStar[];
        handle.namedStars = rawNamed.map((s) => {
          const p = equatorialToScene(s.x, s.y, s.z);
          return {
            name: s.name,
            x: p.x,
            y: p.y,
            z: p.z,
            mag: s.mag,
            bv: s.bv,
            distPc: s.dist ?? Math.hypot(s.x, s.y, s.z),
            spect: s.spect,
          };
        });
      }
    } catch {
      // Keep procedural fallback silently when assets aren't prepped yet
    }
  })();

  return handle;
}
