import * as THREE from 'three';

export interface CosmicStop {
  id: string;
  title: string;
  subtitle: string;
  position: THREE.Vector3;
  radius: number;
  kind: 'nebula' | 'world' | 'galaxy';
  /** How long to glide quickly from the previous stop to this one (seconds) */
  transitSec: number;
  /** How long to orbit slowly around/through this stop (seconds) */
  orbitSec: number;
  /** Number of serene rounds to orbit */
  orbitTurns: number;
  /** Orbit distance multiplier relative to stop radius */
  orbitDistMult: number;
}

export interface CosmicDriftSceneHandle {
  root: THREE.Group;
  stops: CosmicStop[];
  update: (
    elapsedSec: number,
    dt: number,
    cameraPos: THREE.Vector3,
    cameraQuat: THREE.Quaternion,
  ) => void;
}

function createSoftOrbTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVelvetSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(2400, 40, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float n1 = fbm(vDir * 3.8);
        float n2 = fbm(vDir * 8.2 + 2.4);
        float ribbon = exp(-pow(dot(vDir, normalize(vec3(0.35, 0.72, -0.58))), 2.0) * 5.2);

        vec3 base = vec3(0.018, 0.016, 0.052);
        vec3 violet = vec3(0.14, 0.06, 0.24) * ribbon * (0.4 + 0.8 * n1);
        vec3 teal = vec3(0.04, 0.17, 0.24) * smoothstep(0.35, 0.85, n2) * (0.5 + 0.5 * ribbon);
        vec3 rose = vec3(0.22, 0.07, 0.18) * smoothstep(0.5, 0.9, n1) * ribbon;

        gl_FragColor = vec4(base + violet + teal + rose, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return mesh;
}

function createSoftNebulaPuffTexture(seed: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let s = Math.floor(seed * 7919) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Layer many soft overlapping radial Gaussian blobs to create a fluffy, blurred cloud puff
  for (let i = 0; i < 24; i++) {
    const rDist = Math.pow(rand(), 0.75) * size * 0.24;
    const ang = rand() * Math.PI * 2;
    const cx = size / 2 + Math.cos(ang) * rDist;
    const cy = size / 2 + Math.sin(ang) * rDist;
    const rad = size * (0.16 + rand() * 0.22);
    const alpha = 0.08 + rand() * 0.1;

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0.0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.45})`);
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createNebulaCloud(
  radius: number,
  colorA: string,
  colorB: string,
  colorCore: string,
  seed: number,
): THREE.Group {
  const group = new THREE.Group();
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const cCore = new THREE.Color(colorCore);

  // Two distinct fluffy blurred cloud textures for natural organic variety
  const puffTexA = createSoftNebulaPuffTexture(seed + 1.3);
  const puffTexB = createSoftNebulaPuffTexture(seed + 9.7);

  let s = Math.floor(seed * 9973) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // 16 overlapping camera-facing volumetric puffs in a true 3D spherical volume -> zero flat edges from any angle!
  const puffCount = 16;
  for (let i = 0; i < puffCount; i++) {
    const isCore = i < 4;
    const dist = isCore
      ? Math.pow(rand(), 1.2) * radius * 0.28
      : radius * (0.24 + Math.pow(rand(), 0.75) * 0.62);
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const sr = Math.sqrt(1 - u * u);

    const tint = isCore
      ? cCore.clone().lerp(cA, 0.25 + rand() * 0.25)
      : cA.clone().lerp(cB, rand());

    const mat = new THREE.SpriteMaterial({
      map: i % 2 === 0 ? puffTexA : puffTexB,
      color: tint,
      transparent: true,
      opacity: isCore ? 0.34 : 0.24 + rand() * 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const sprite = new THREE.Sprite(mat);
    sprite.position.set(
      dist * sr * Math.cos(theta),
      dist * u * 0.78,
      dist * sr * Math.sin(theta),
    );
    const scale = isCore
      ? radius * (0.95 + rand() * 0.4)
      : radius * (0.85 + rand() * 0.85);
    sprite.scale.set(scale, scale, 1);
    sprite.material.rotation = rand() * Math.PI * 2;
    sprite.renderOrder = -1;
    group.add(sprite);
  }

  return group;
}

function createSpiralGalaxy(
  radius: number,
  colorA: string,
  colorB: string,
  colorCore: string,
  animatedMats: THREE.ShaderMaterial[],
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uColorCore: { value: new THREE.Color(colorCore) },
      uTime: { value: 0 },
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

        float angle = atan(p.y, p.x) + uTime * 0.06;
        float twist = 5.2 * log(r + 0.14);
        float arm = 0.5 + 0.5 * cos(angle * 2.0 - twist);
        float dust = noise(p * 10.0 + vec2(cos(twist), sin(twist)));
        float armMask = pow(arm, 2.0) * (0.55 + 0.65 * dust);

        float disk = exp(-r * r * 3.6);
        float bulge = exp(-r * r * 18.0);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.2, 0.85, dust)) * armMask * disk * 1.2 + uColorCore * bulge * 1.5;
        float alpha = clamp((armMask * disk * 0.9 + bulge * 0.85) * smoothstep(1.0, 0.22, r) * 0.88, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  animatedMats.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.set(0.95, 0.2, 0.35);
  return mesh;
}

function createGlowHalo(radius: number, hexColor: string, intensity: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius * 1.24, 36, 28);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      uniform vec3 uColor;
      uniform float uIntensity;
      void main() {
        // On a BackSide sphere, -dot(N, V) is 0.0 at the outer silhouette edge -> zero hard cutoff!
        float facing = max(0.0, -dot(normalize(vNormal), normalize(vViewDir)));
        float glow = pow(facing, 4.5) * uIntensity;
        gl_FragColor = vec4(uColor * glow, glow);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function createRingedJewelWorld(
  radius: number,
  orbTex: THREE.CanvasTexture,
  animatedMats: THREE.ShaderMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(radius, 48, 36);
  // Subtle Saturn-like oblateness so the silhouette feels natural instead of a sterile sphere
  bodyGeo.scale(1.03, 0.93, 1.03);
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vNormal;
      void main() {
        // Use 3D object-space direction so there is ZERO UV seam anywhere around the globe
        vObjPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vNormal;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 p = vObjPos * 3.4;
        float t = uTime * 0.025;
        // Soft 3D domain-warped atmospheric turbulence (seamless around 360°)
        float warpA = fbm(p + vec3(t, 0.0, -t));
        float warpB = fbm(p * 1.4 + vec3(-t * 0.7, warpA * 1.3, 2.1));
        float bands = sin((vObjPos.y * 12.0) + (warpA - 0.5) * 3.2 + (warpB - 0.5) * 1.8) * 0.5 + 0.5;
        float storm = smoothstep(0.55, 0.88, warpB);

        vec3 c1 = vec3(0.46, 0.44, 0.40); // muted warm taupe / sandstone
        vec3 c2 = vec3(0.68, 0.60, 0.48); // desaturated pale ochre
        vec3 c3 = vec3(0.84, 0.78, 0.68); // soft champagne ivory
        vec3 slate = vec3(0.42, 0.46, 0.52); // subtle cool slate-blue band
        vec3 base = mix(mix(c1, c2, bands), c3, smoothstep(0.62, 1.0, bands) * 0.62);
        base = mix(base, slate, smoothstep(0.55, 0.92, abs(vObjPos.y)) * 0.38);
        base = mix(base, vec3(0.90, 0.86, 0.78), storm * 0.22);

        // Seamless 3D FBM bump-normal perturbation for tactile cloud ridges & storm relief
        float eps = 0.045;
        float hC = warpA + warpB * 0.65;
        float hX = fbm(p + vec3(t + eps, 0.0, -t)) + fbm((p + vec3(eps, 0.0, 0.0)) * 1.4 + vec3(-t * 0.7, warpA * 1.3, 2.1)) * 0.65;
        float hY = fbm(p + vec3(t, eps, -t)) + fbm((p + vec3(0.0, eps, 0.0)) * 1.4 + vec3(-t * 0.7, warpA * 1.3, 2.1)) * 0.65;
        float hZ = fbm(p + vec3(t, 0.0, -t + eps)) + fbm((p + vec3(0.0, 0.0, eps)) * 1.4 + vec3(-t * 0.7, warpA * 1.3, 2.1)) * 0.65;
        vec3 bumpGrad = vec3(hX - hC, hY - hC, hZ - hC) * 4.2;
        vec3 bumpedN = normalize(vNormal - bumpGrad);

        vec3 L = normalize(vec3(0.65, 0.35, 0.7));
        float lit = 0.20 + 0.96 * max(dot(bumpedN, L), 0.0);
        gl_FragColor = vec4(base * lit, 1.0);
      }
    `,
  });
  animatedMats.push(bodyMat);
  g.add(new THREE.Mesh(bodyGeo, bodyMat));
  g.add(createGlowHalo(radius, '#d6c7ae', 0.65));

  // Tilted ring assembly combining subtle dust sheen + 700 3D rocks/ice chunks + 2,200 dust motes
  const ringPivot = new THREE.Group();
  ringPivot.rotation.x = Math.PI / 2.25;
  ringPivot.rotation.y = 0.25;
  g.add(ringPivot);

  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = 256;
  ringCanvas.height = 8;
  const ctx = ringCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, 'rgba(180,170,155,0.0)');
  grad.addColorStop(0.18, 'rgba(205,194,174,0.42)');
  grad.addColorStop(0.42, 'rgba(224,212,190,0.62)');
  grad.addColorStop(0.55, 'rgba(60,58,56,0.08)'); // Cassini-style gap
  grad.addColorStop(0.68, 'rgba(196,186,168,0.52)');
  grad.addColorStop(1.0, 'rgba(175,168,158,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 8);
  const ringTex = new THREE.CanvasTexture(ringCanvas);
  ringTex.colorSpace = THREE.SRGBColorSpace;

  const ringInner = radius * 1.38;
  const ringOuter = radius * 2.48;
  const ringGeo = new THREE.RingGeometry(ringInner, ringOuter, 72);
  const pos = ringGeo.attributes.position;
  const uv = ringGeo.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    uv.setXY(i, (v.length() - ringInner) / (ringOuter - ringInner), 0.5);
  }
  const ringSheen = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      map: ringTex,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.28,
    }),
  );
  ringPivot.add(ringSheen);

  // Deterministic PRNG for ring rocks & particles
  let rs = 928374;
  const rand = () => {
    rs = (rs * 1664525 + 1013904223) >>> 0;
    return rs / 4294967296;
  };
  const pickRingRadius = (): number => {
    // Inner band (1.38–1.92 R) and outer band (2.02–2.48 R) with a clean Cassini gap
    return rand() < 0.62
      ? radius * (1.38 + rand() * 0.54)
      : radius * (2.02 + rand() * 0.46);
  };

  // 700 low-poly tumbling ice & rock chunks in a single InstancedMesh draw call
  const rockCount = 700;
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#d8d2c6',
    roughness: 0.88,
    metalness: 0.06,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const r = pickRingRadius();
    const angle = rand() * Math.PI * 2;
    const zOffset = (rand() - 0.5) * radius * 0.09;
    dummy.position.set(Math.cos(angle) * r, Math.sin(angle) * r, zOffset);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const sx = radius * (0.008 + Math.pow(rand(), 2.2) * 0.032);
    dummy.scale.set(sx, sx * (0.65 + rand() * 0.65), sx * (0.6 + rand() * 0.65));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    // Muted icy gray, pale sandstone, dusty slate shades
    const shade = 0.52 + rand() * 0.42;
    rockColor.setRGB(shade * 1.02, shade * 0.98, shade * 0.92);
    rocks.setColorAt(i, rockColor);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  ringPivot.add(rocks);

  // 2,200 fine diffused icy dust particles scattered through the ring plane
  const dustCount = 2200;
  const dPos = new Float32Array(dustCount * 3);
  const dCol = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = pickRingRadius();
    const angle = rand() * Math.PI * 2;
    const zOffset = (rand() - 0.5) * radius * 0.14;
    dPos[i * 3] = Math.cos(angle) * r;
    dPos[i * 3 + 1] = Math.sin(angle) * r;
    dPos[i * 3 + 2] = zOffset;
    const s = 0.55 + rand() * 0.35;
    dCol[i * 3] = s * 1.02;
    dCol[i * 3 + 1] = s * 0.98;
    dCol[i * 3 + 2] = s * 0.94;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  const dMat = new THREE.PointsMaterial({
    size: 0.48,
    map: orbTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  ringPivot.add(new THREE.Points(dGeo, dMat));

  return g;
}

function createOceanTwinWorld(
  radius: number,
  orbTex: THREE.CanvasTexture,
  animatedMats: THREE.ShaderMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  // Glowing sapphire ocean planet with seamless 3D FBM swirling clouds & ocean variation
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vNormal;
      void main() {
        vec3 dir = normalize(position);
        // Organic radial bumps (±6%) so the outer silhouette clearly breaks the sterile sphere
        float disp =
          sin(dir.x * 5.0 + dir.y * 4.0) * 0.026 +
          cos(dir.y * 6.0 - dir.z * 5.0) * 0.020 +
          sin(dir.z * 7.0 + dir.x * 3.0) * 0.014;
        vec3 displaced = position * (1.0 + disp);
        vObjPos = dir;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vNormal;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.06;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float t = uTime * 0.022;
        vec3 p = vObjPos * 3.1;
        float depthNoise = fbm(p + vec3(0.0, t * 0.4, 0.0));
        float q = fbm(p * 1.5 + vec3(t, depthNoise * 1.4, -t * 0.6));
        float clouds = smoothstep(0.50, 0.80, fbm(p * 1.8 + vec3(-t * 0.9, q * 1.6, 1.3)));

        vec3 deep = vec3(0.08, 0.16, 0.29); // realistic deep slate-navy ocean
        vec3 midBlue = vec3(0.22, 0.36, 0.52); // desaturated steel-blue currents
        vec3 cloudCol = vec3(0.84, 0.86, 0.90); // soft off-white atmospheric clouds
        vec3 ocean = mix(deep, midBlue, smoothstep(0.28, 0.78, depthNoise + (q - 0.5) * 0.35));
        vec3 base = mix(ocean, cloudCol, clouds * 0.62);

        // Strong seamless 3D FBM bump-normal relief so clouds & ocean swells catch sunlight
        float eps = 0.05;
        float hC = depthNoise * 0.6 + clouds * 1.1;
        float hX = fbm(p + vec3(eps, t * 0.4, 0.0)) * 0.6 + smoothstep(0.50, 0.80, fbm((p + vec3(eps, 0.0, 0.0)) * 1.8 + vec3(-t * 0.9, q * 1.6, 1.3))) * 1.1;
        float hY = fbm(p + vec3(0.0, t * 0.4 + eps, 0.0)) * 0.6 + smoothstep(0.50, 0.80, fbm((p + vec3(0.0, eps, 0.0)) * 1.8 + vec3(-t * 0.9, q * 1.6, 1.3))) * 1.1;
        float hZ = fbm(p + vec3(0.0, t * 0.4, eps)) * 0.6 + smoothstep(0.50, 0.80, fbm((p + vec3(0.0, 0.0, eps)) * 1.8 + vec3(-t * 0.9, q * 1.6, 1.3))) * 1.1;
        vec3 bumpGrad = vec3(hX - hC, hY - hC, hZ - hC) * 4.8;
        vec3 bumpedN = normalize(vNormal - bumpGrad);

        vec3 L = normalize(vec3(-0.7, 0.3, 0.65));
        float lit = 0.22 + 0.98 * max(dot(bumpedN, L), 0.0);
        gl_FragColor = vec4(base * lit, 1.0);
      }
    `,
  });
  animatedMats.push(mat);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 36), mat));
  g.add(createGlowHalo(radius, '#7ea2c9', 0.72));

  // Warm golden twin star pair nearby
  const starA = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: orbTex,
      color: '#fde68a',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  starA.scale.setScalar(radius * 2.2);
  starA.position.set(radius * 2.8, radius * 0.9, -radius * 1.2);

  const starB = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: orbTex,
      color: '#fb923c',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  starB.scale.setScalar(radius * 1.45);
  starB.position.set(radius * 3.9, radius * 1.35, -radius * 0.5);

  g.add(starA, starB);
  return g;
}

function createCosmicDustMotes(orbTex: THREE.CanvasTexture): THREE.Points {
  const count = 2600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color('#bae6fd'),
    new THREE.Color('#e9d5ff'),
    new THREE.Color('#fbcfe8'),
    new THREE.Color('#fde68a'),
    new THREE.Color('#a7f3d0'),
    new THREE.Color('#ffffff'),
  ];

  let s = 314159;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * 620;
    positions[i * 3 + 1] = (rand() - 0.5) * 240;
    positions[i * 3 + 2] = (rand() - 0.5) * 620;

    const c = palette[Math.floor(rand() * palette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 2.6,
    map: orbTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  return new THREE.Points(geo, mat);
}

export function createCosmicDriftScene(): CosmicDriftSceneHandle {
  const root = new THREE.Group();
  const animatedMats: THREE.ShaderMaterial[] = [];
  const orbTex = createSoftOrbTexture();

  const skyDome = createVelvetSkyDome();
  root.add(skyDome);

  const dustMotes = createCosmicDustMotes(orbTex);
  root.add(dustMotes);

  const stops: CosmicStop[] = [
    {
      id: 'azure_veil',
      title: 'Azure Veil',
      subtitle: 'Cyan & Indigo Nebula',
      position: new THREE.Vector3(0, 0, 0),
      radius: 26,
      kind: 'nebula',
      transitSec: 20,
      orbitSec: 36,
      orbitTurns: 0.85,
      orbitDistMult: 0.95,
    },
    {
      id: 'jewel_giant',
      title: 'Aurelia',
      subtitle: 'Ringed Jewel World',
      position: new THREE.Vector3(120, 18, -95),
      radius: 9,
      kind: 'world',
      transitSec: 22,
      orbitSec: 40,
      orbitTurns: 1.5,
      orbitDistMult: 3.1,
    },
    {
      id: 'rose_nursery',
      title: 'Rose Nursery',
      subtitle: 'Violet & Magenta Clouds',
      position: new THREE.Vector3(210, -10, 40),
      radius: 30,
      kind: 'nebula',
      transitSec: 23,
      orbitSec: 36,
      orbitTurns: 0.85,
      orbitDistMult: 0.75,
    },
    {
      id: 'amber_pillars',
      title: 'Amber Pillars',
      subtitle: 'Warm Golden Drift',
      position: new THREE.Vector3(90, 26, 170),
      radius: 28,
      kind: 'nebula',
      transitSec: 22,
      orbitSec: 34,
      orbitTurns: 0.9,
      orbitDistMult: 0.82,
    },
    {
      id: 'sapphire_spiral',
      title: 'Sapphire Spiral',
      subtitle: 'Rotating Star Island',
      position: new THREE.Vector3(-125, 16, 145),
      radius: 34,
      kind: 'galaxy',
      transitSec: 24,
      orbitSec: 36,
      orbitTurns: 0.75,
      orbitDistMult: 1.35,
    },
    {
      id: 'ocean_twins',
      title: 'Sapphire & Twins',
      subtitle: 'Ocean World in Golden Light',
      position: new THREE.Vector3(-185, -14, -20),
      radius: 8,
      kind: 'world',
      transitSec: 23,
      orbitSec: 38,
      orbitTurns: 1.5,
      orbitDistMult: 3.2,
    },
    {
      id: 'prism_core',
      title: 'Prism Heart',
      subtitle: 'Soft Rainbow Wisps',
      position: new THREE.Vector3(-90, 20, -155),
      radius: 30,
      kind: 'nebula',
      transitSec: 22,
      orbitSec: 36,
      orbitTurns: 0.95,
      orbitDistMult: 0.8,
    },
  ];

  // Build colorful scenic objects for each stop
  const azure = createNebulaCloud(28, '#06b6d4', '#6366f1', '#e0f2fe', 1.4);
  azure.position.copy(stops[0].position);
  root.add(azure);

  const jewelWorld = createRingedJewelWorld(9, orbTex, animatedMats);
  jewelWorld.position.copy(stops[1].position);
  root.add(jewelWorld);

  const rose = createNebulaCloud(32, '#ef4444', '#be185d', '#ffe4e6', 6.8);
  rose.position.copy(stops[2].position);
  root.add(rose);

  const amber = createNebulaCloud(30, '#dc2626', '#38bdf8', '#e0f2fe', 12.1);
  amber.position.copy(stops[3].position);
  root.add(amber);

  const spiral = createSpiralGalaxy(34, '#3b82f6', '#22d3ee', '#fef3c7', animatedMats);
  spiral.position.copy(stops[4].position);
  root.add(spiral);

  const oceanTwins = createOceanTwinWorld(8, orbTex, animatedMats);
  oceanTwins.position.copy(stops[5].position);
  root.add(oceanTwins);

  const prism = createNebulaCloud(32, '#38bdf8', '#f472b6', '#fde68a', 19.3);
  prism.position.copy(stops[6].position);
  root.add(prism);

  // Rare fast passing comet/asteroid with a glowing tapered tail (1 every 30–90 seconds)
  const cometGroup = new THREE.Group();
  cometGroup.visible = false;

  const cometRock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({ color: '#d6d3cb', roughness: 0.85, metalness: 0.1 }),
  );
  cometGroup.add(cometRock);

  const cometHaloMat = new THREE.SpriteMaterial({
    map: orbTex,
    color: '#bae6fd',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const cometHalo = new THREE.Sprite(cometHaloMat);
  cometHalo.scale.set(3.2, 3.2, 1);
  cometGroup.add(cometHalo);

  // Tapered tail cone: starts at the exact asteroid radius (0.55) at the head and thins to the end
  const tailLength = 24;
  const tailGeo = new THREE.CylinderGeometry(0.55, 0.03, tailLength, 16, 1, true);
  tailGeo.translate(0, -tailLength / 2, 0); // wide top at origin (comet head)
  tailGeo.rotateX(Math.PI / 2); // thin bottom points backward along -Z
  const tailMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#bae6fd') },
      uOpacity: { value: 0.68 },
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
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        // vUv.y = 1 near tip (comet head), 0 at far tail end
        float along = smoothstep(0.0, 0.92, vUv.y);
        float alpha = pow(along, 1.9) * uOpacity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  const tailMesh = new THREE.Mesh(tailGeo, tailMat);
  cometGroup.add(tailMesh);
  root.add(cometGroup);

  const cometVel = new THREE.Vector3();
  const cometForward = new THREE.Vector3();
  const cometRight = new THREE.Vector3();
  const cometUp = new THREE.Vector3();
  const cometLookTarget = new THREE.Vector3();
  let cometActive = false;
  let cometLife = 0;
  let cometMaxLife = 4.2;
  // First pass arrives gently after 8–14s, then every 30–90s
  let cometCooldown = 8 + Math.random() * 6;

  const spawnComet = (cameraPos: THREE.Vector3, cameraQuat: THREE.Quaternion) => {
    cometForward.set(0, 0, -1).applyQuaternion(cameraQuat).normalize();
    cometRight.set(1, 0, 0).applyQuaternion(cameraQuat).normalize();
    cometUp.set(0, 1, 0).applyQuaternion(cameraQuat).normalize();

    const dirSign = Math.random() < 0.5 ? 1 : -1;
    const distAhead = 46 + Math.random() * 34;
    const sideOffset = (62 + Math.random() * 24) * dirSign;
    const elevOffset = (Math.random() - 0.35) * 32;

    cometGroup.position
      .copy(cameraPos)
      .addScaledVector(cometForward, distAhead)
      .addScaledVector(cometRight, sideOffset)
      .addScaledVector(cometUp, elevOffset);

    // Streak briskly diagonally across the field of view
    const speed = 52 + Math.random() * 28;
    cometVel
      .copy(cometRight)
      .multiplyScalar(-dirSign)
      .addScaledVector(cometUp, (Math.random() - 0.5) * 0.42)
      .addScaledVector(cometForward, (Math.random() - 0.5) * 0.25)
      .normalize()
      .multiplyScalar(speed);

    // Randomly pick icy cyan or warm champagne-amber glow
    const color = Math.random() < 0.65 ? '#bae6fd' : '#fde68a';
    cometHaloMat.color.set(color);
    tailMat.uniforms.uColor.value.set(color);

    cometLookTarget.copy(cometGroup.position).add(cometVel);
    cometGroup.lookAt(cometLookTarget);

    cometActive = true;
    cometLife = 0;
    cometMaxLife = 3.2 + Math.random() * 1.4;
    cometGroup.visible = true;
  };

  return {
    root,
    stops,
    update(elapsedSec: number, dt: number, cameraPos: THREE.Vector3, cameraQuat: THREE.Quaternion) {
      skyDome.position.copy(cameraPos);
      for (const mat of animatedMats) {
        mat.uniforms.uTime.value = elapsedSec;
      }
      azure.rotation.y = elapsedSec * 0.015;
      rose.rotation.y = -elapsedSec * 0.012;
      amber.rotation.y = elapsedSec * 0.014;
      prism.rotation.y = -elapsedSec * 0.016;
      jewelWorld.rotation.y = elapsedSec * 0.08;
      oceanTwins.rotation.y = elapsedSec * 0.06;

      if (cometActive) {
        cometLife += dt;
        cometGroup.position.addScaledVector(cometVel, dt);
        cometRock.rotation.x += dt * 1.6;
        cometRock.rotation.y += dt * 2.1;

        // Soft fade in & fade out
        const fadeIn = Math.min(1, cometLife / 0.45);
        const fadeOut = Math.min(1, Math.max(0, (cometMaxLife - cometLife) / 0.85));
        const alpha = fadeIn * fadeOut;
        tailMat.uniforms.uOpacity.value = 0.72 * alpha;
        cometHaloMat.opacity = 0.9 * alpha;

        if (cometLife >= cometMaxLife) {
          cometActive = false;
          cometGroup.visible = false;
          cometCooldown = 30 + Math.random() * 60; // 30 to 90 seconds between passes
        }
      } else {
        cometCooldown -= dt;
        if (cometCooldown <= 0) {
          spawnComet(cameraPos, cameraQuat);
        }
      }
    },
  };
}
