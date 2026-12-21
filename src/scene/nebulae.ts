import * as THREE from 'three';
import { equatorialToScene } from '../core/astronomy';
import { createTextLabel } from './labels';

export interface NebulaDefinition {
  id: string;
  name: string;
  subtitle: string;
  /** Direction & scaled scene position in interstellar space (parsecs, brought into flyable neighborhood) */
  raHours: number;
  decDeg: number;
  sceneDistPc: number;
  radiusScene: number;
  kind: 'emission' | 'ring' | 'spiral';
  colorA: string;
  colorB: string;
  colorCore: string;
  seed: number;
}

/**
 * Curated showcase of iconic NASA/Hubble/JWST deep-sky objects positioned along their
 * real sky directions (RA/Dec J2000), placed at comfortable flyable interstellar distances
 * so you can orbit and fly right through them in VR.
 */
export const NEBULAE: NebulaDefinition[] = [
  {
    id: 'orion_nebula',
    name: 'Orion Nebula (M42)',
    subtitle: 'Emission Nebula',
    raHours: 5.588,
    decDeg: -5.39,
    sceneDistPc: 14.0,
    radiusScene: 26,
    kind: 'emission',
    colorA: '#e84393',
    colorB: '#38bdf8',
    colorCore: '#fff1f2',
    seed: 1.7,
  },
  {
    id: 'carina_nebula',
    name: 'Carina Nebula',
    subtitle: 'Star-Forming Region',
    raHours: 10.752,
    decDeg: -59.86,
    sceneDistPc: 19.0,
    radiusScene: 32,
    kind: 'emission',
    colorA: '#f97316',
    colorB: '#2dd4bf',
    colorCore: '#fef3c7',
    seed: 4.3,
  },
  {
    id: 'eagle_nebula',
    name: 'Eagle Nebula (M16)',
    subtitle: 'Pillars of Creation',
    raHours: 18.313,
    decDeg: -13.8,
    sceneDistPc: 16.5,
    radiusScene: 24,
    kind: 'emission',
    colorA: '#10b981',
    colorB: '#d97706',
    colorCore: '#ecfeff',
    seed: 7.9,
  },
  {
    id: 'rosette_nebula',
    name: 'Rosette Nebula',
    subtitle: 'Emission Nebula',
    raHours: 6.533,
    decDeg: 4.95,
    sceneDistPc: 22.0,
    radiusScene: 28,
    kind: 'emission',
    colorA: '#f43f5e',
    colorB: '#fb7185',
    colorCore: '#ffe4e6',
    seed: 11.2,
  },
  {
    id: 'crab_nebula',
    name: 'Crab Nebula (M1)',
    subtitle: 'Supernova Remnant',
    raHours: 5.575,
    decDeg: 22.01,
    sceneDistPc: 15.5,
    radiusScene: 18,
    kind: 'emission',
    colorA: '#06b6d4',
    colorB: '#f472b6',
    colorCore: '#e0f2fe',
    seed: 15.4,
  },
  {
    id: 'ring_nebula',
    name: 'Ring Nebula (M57)',
    subtitle: 'Planetary Nebula',
    raHours: 18.893,
    decDeg: 33.03,
    sceneDistPc: 13.0,
    radiusScene: 14,
    kind: 'ring',
    colorA: '#fb7185',
    colorB: '#38bdf8',
    colorCore: '#f0f9ff',
    seed: 21.6,
  },
  {
    id: 'andromeda',
    name: 'Andromeda Galaxy (M31)',
    subtitle: 'Spiral Galaxy',
    raHours: 0.712,
    decDeg: 41.27,
    sceneDistPc: 28.0,
    radiusScene: 46,
    kind: 'spiral',
    colorA: '#60a5fa',
    colorB: '#c084fc',
    colorCore: '#fef08a',
    seed: 29.1,
  },
];

function raDecToUnitVec(raHours: number, decDeg: number): [number, number, number] {
  const ra = (raHours / 24) * Math.PI * 2;
  const dec = (decDeg * Math.PI) / 180;
  const cosDec = Math.cos(dec);
  const eqX = cosDec * Math.cos(ra);
  const eqY = cosDec * Math.sin(ra);
  const eqZ = Math.sin(dec);
  const s = equatorialToScene(eqX, eqY, eqZ);
  return [s.x, s.y, s.z];
}

function createEmissionMaterial(def: NebulaDefinition, layerOffset: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColorA: { value: new THREE.Color(def.colorA) },
      uColorB: { value: new THREE.Color(def.colorB) },
      uColorCore: { value: new THREE.Color(def.colorCore) },
      uSeed: { value: def.seed + layerOffset * 3.1 },
      uOpacity: { value: 0.42 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorCore;
      uniform float uSeed;
      uniform float uOpacity;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.03 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Domain-warped wispy gas filaments
        vec2 q = vec2(
          fbm(p * 2.2 + vec2(uSeed, uTime * 0.008)),
          fbm(p * 2.2 + vec2(uSeed + 5.2, 1.3))
        );
        float n = fbm(p * 2.6 + 1.4 * q + vec2(uSeed * 0.37, 0.0));
        float dust = fbm(p * 4.5 + q);

        float falloff = smoothstep(1.0, 0.08, r);
        float cloud = pow(max(0.0, n - 0.14), 1.35) * falloff * (1.15 - 0.45 * dust);
        float core = exp(-r * r * 11.0) * (0.55 + 0.45 * n);

        vec3 col = mix(uColorA, uColorB, smoothstep(0.28, 0.72, q.x));
        col = mix(col, uColorCore, clamp(core * 1.4, 0.0, 1.0));

        float alpha = clamp((cloud * 0.95 + core * 0.65) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
}

function createRingMaterial(def: NebulaDefinition): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColorA: { value: new THREE.Color(def.colorA) },
      uColorB: { value: new THREE.Color(def.colorB) },
      uColorCore: { value: new THREE.Color(def.colorCore) },
      uOpacity: { value: 0.75 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorCore;
      uniform float uOpacity;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float wisp = 0.85 + 0.3 * noise(vec2(cos(angle) * 4.0, sin(angle) * 4.0) + r * 3.0);
        float ring = exp(-pow((r - 0.56) * 5.6, 2.0)) * wisp;
        float inner = exp(-r * r * 5.2) * 0.65;
        float whiteDwarf = exp(-r * r * 140.0);

        vec3 col = mix(uColorB, uColorA, smoothstep(0.32, 0.72, r)) * (ring + inner);
        col += uColorCore * whiteDwarf * 1.6;

        float alpha = clamp((ring * 0.9 + inner * 0.5 + whiteDwarf) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createSpiralGalaxyMaterial(def: NebulaDefinition): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColorA: { value: new THREE.Color(def.colorA) },
      uColorB: { value: new THREE.Color(def.colorB) },
      uColorCore: { value: new THREE.Color(def.colorCore) },
      uOpacity: { value: 0.78 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorCore;
      uniform float uOpacity;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x) + uTime * 0.015;
        float twist = 5.4 * log(r + 0.14);
        float arm = 0.5 + 0.5 * cos(angle * 2.0 - twist);
        float dust = noise(p * 11.0 + vec2(cos(twist), sin(twist)));
        float armMask = pow(arm, 2.2) * (0.55 + 0.65 * dust);

        float disk = exp(-r * r * 3.8);
        float bulge = exp(-r * r * 20.0);

        vec3 armCol = mix(uColorA, uColorB, smoothstep(0.25, 0.85, dust));
        vec3 col = armCol * armMask * disk * 1.15 + uColorCore * bulge * 1.4;
        float alpha = clamp((armMask * disk * 0.9 + bulge * 0.85) * smoothstep(1.0, 0.25, r) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

let cachedOrbTex: THREE.CanvasTexture | null = null;
function getSoftOrbTexture(): THREE.CanvasTexture {
  if (cachedOrbTex) return cachedOrbTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedOrbTex = new THREE.CanvasTexture(canvas);
  cachedOrbTex.colorSpace = THREE.SRGBColorSpace;
  return cachedOrbTex;
}

function createEmbeddedCluster(count: number, radius: number, tintHex: string, seed: number): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const base = new THREE.Color(tintHex);
  const white = new THREE.Color('#ffffff');

  let s = Math.floor(seed * 9973) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const r = Math.pow(rand(), 1.6) * radius * 0.62;
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const sr = Math.sqrt(1 - u * u);
    positions[i * 3] = r * sr * Math.cos(theta);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sr * Math.sin(theta);

    const c = base.clone().lerp(white, 0.35 + rand() * 0.6);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.72,
    map: getSoftOrbTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  return new THREE.Points(geo, mat);
}

export interface NebulaeHandle {
  group: THREE.Group;
  getNebulaPosition(id: string, out: THREE.Vector3): boolean;
  update(elapsedSec: number, blendInterstellar: number, showLabels?: boolean): void;
}

export function createNebulae(pcToScene: number): NebulaeHandle {
  const group = new THREE.Group();
  const positions = new Map<string, THREE.Vector3>();
  const animatedMaterials: THREE.ShaderMaterial[] = [];
  const labelSprites: THREE.Sprite[] = [];
  const opacityMaterials: Array<{ mat: THREE.ShaderMaterial; base: number }> = [];

  for (const def of NEBULAE) {
    const [dx, dy, dz] = raDecToUnitVec(def.raHours, def.decDeg);
    const pos = new THREE.Vector3(dx, dy, dz).multiplyScalar(def.sceneDistPc * pcToScene);
    positions.set(def.id, pos);

    const node = new THREE.Group();
    node.position.copy(pos);

    if (def.kind === 'emission') {
      // Three crossed billboarded layers give convincing 3D parallax in VR with minimal draw calls
      const planeGeo = new THREE.PlaneGeometry(def.radiusScene, def.radiusScene);
      const orientations: Array<[number, number, number]> = [
        [0, 0, 0],
        [0.15, Math.PI / 3, 0.25],
        [-0.25, -Math.PI / 3, -0.18],
      ];
      orientations.forEach(([rx, ry, rz], i) => {
        const mat = createEmissionMaterial(def, i);
        animatedMaterials.push(mat);
        opacityMaterials.push({ mat, base: 0.44 });
        const mesh = new THREE.Mesh(planeGeo, mat);
        mesh.rotation.set(rx, ry, rz);
        mesh.renderOrder = -1;
        node.add(mesh);
      });
    } else if (def.kind === 'ring') {
      const planeGeo = new THREE.PlaneGeometry(def.radiusScene, def.radiusScene);
      const mat = createRingMaterial(def);
      opacityMaterials.push({ mat, base: 0.8 });
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.rotation.set(0.35, -0.5, 0.2);
      mesh.renderOrder = -1;
      node.add(mesh);
    } else if (def.kind === 'spiral') {
      const planeGeo = new THREE.PlaneGeometry(def.radiusScene, def.radiusScene);
      const mat = createSpiralGalaxyMaterial(def);
      animatedMaterials.push(mat);
      opacityMaterials.push({ mat, base: 0.85 });
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.rotation.set(0.95, 0.25, 0.4);
      mesh.renderOrder = -1;
      node.add(mesh);
    }

    // Embedded twinkling young star cluster inside emission nebulae
    const cluster = createEmbeddedCluster(
      def.kind === 'spiral' ? 140 : 85,
      def.radiusScene,
      def.colorCore,
      def.seed,
    );
    node.add(cluster);

    const label = createTextLabel(def.name, '#f5d0fe', 0.9);
    label.position.set(0, def.radiusScene * 0.45 + 1.2, 0);
    labelSprites.push(label);
    node.add(label);

    group.add(node);
  }

  return {
    group,
    getNebulaPosition(id: string, out: THREE.Vector3): boolean {
      const p = positions.get(id);
      if (!p) return false;
      out.copy(p);
      return true;
    },
    update(elapsedSec: number, blendInterstellar: number, showLabels = true) {
      // Gently visible as luminous wisps from Solar System; full lush 3D presence in interstellar mode
      const visScale = 0.28 + 0.72 * blendInterstellar;
      for (const mat of animatedMaterials) {
        if (mat.uniforms.uTime) {
          mat.uniforms.uTime.value = elapsedSec;
        }
      }
      for (const item of opacityMaterials) {
        item.mat.uniforms.uOpacity.value = item.base * visScale;
      }
      for (const sprite of labelSprites) {
        sprite.visible = showLabels && blendInterstellar > 0.18;
      }
    },
  };
}
