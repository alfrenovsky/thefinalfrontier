import * as THREE from 'three';
import {
  AU_KM,
  AU_TO_SCENE,
  getEarthRotationRad,
  getHeliocentricPositionAU,
  getMoonOffsetAU,
  PLANETS,
  PlanetDefinition,
  sampleOrbitAU,
} from '../core/astronomy';
import { createTextLabel } from './labels';
import { createISS } from './iss';

export interface PlanetEntry {
  def: PlanetDefinition;
  group: THREE.Group;
  mesh: THREE.Mesh;
  label: THREE.Sprite;
  orbitLine: THREE.Line;
}

export interface SolarSystemHandle {
  root: THREE.Group;
  sunMesh: THREE.Mesh;
  planets: Map<string, PlanetEntry>;
  moonMesh: THREE.Mesh;
  setTrueScale(trueScale: boolean): void;
  setOrbitsVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  updateEphemeris(date: Date): void;
  setOpacity(opacity: number): void;
  updateLabelsForCamera(cameraPos: THREE.Vector3, baseOpacity: number): void;
  getTargetPosition(id: string, out: THREE.Vector3): boolean;
}

function createSunGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 252, 232, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 224, 130, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 165, 60, 0.25)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createAtmosphereMesh(radius: number, hexColor: string, intensity: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius * 1.22, 32, 24);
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
        // On a BackSide sphere, -dot(N, V) is 0.0 at the outer edge -> buttery smooth fade with no hard ring
        float facing = max(0.0, -dot(normalize(vNormal), normalize(vViewDir)));
        float glow = pow(facing, 4.5) * uIntensity;
        gl_FragColor = vec4(uColor * glow, glow);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function createRingTexture(isSaturn: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  if (isSaturn) {
    grad.addColorStop(0.0, 'rgba(180, 155, 118, 0.0)');
    grad.addColorStop(0.12, 'rgba(210, 190, 150, 0.45)');
    grad.addColorStop(0.32, 'rgba(235, 214, 172, 0.85)');
    grad.addColorStop(0.55, 'rgba(222, 198, 156, 0.72)');
    grad.addColorStop(0.62, 'rgba(90, 78, 64, 0.14)'); // Cassini Division
    grad.addColorStop(0.68, 'rgba(205, 182, 145, 0.65)');
    grad.addColorStop(0.9, 'rgba(185, 165, 132, 0.35)');
    grad.addColorStop(1.0, 'rgba(185, 165, 132, 0.0)');
  } else {
    grad.addColorStop(0.0, 'rgba(142, 214, 220, 0.0)');
    grad.addColorStop(0.5, 'rgba(142, 214, 220, 0.36)');
    grad.addColorStop(1.0, 'rgba(142, 214, 220, 0.0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 16);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createAsteroidBelt(): THREE.Points {
  const count = 1600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  let seed = 88421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    // Main belt between ~2.2 AU and ~3.3 AU
    const rAu = 2.2 + Math.pow(rand(), 0.95) * 1.1;
    const angle = rand() * Math.PI * 2;
    const yAu = (rand() - 0.5) * 0.16;

    positions[i * 3] = Math.cos(angle) * rAu * AU_TO_SCENE;
    positions[i * 3 + 1] = yAu * AU_TO_SCENE;
    positions[i * 3 + 2] = Math.sin(angle) * rAu * AU_TO_SCENE;

    const shade = 0.45 + rand() * 0.35;
    colors[i * 3] = shade * 1.05;
    colors[i * 3 + 1] = shade * 0.98;
    colors[i * 3 + 2] = shade * 0.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const orbCanvas = document.createElement('canvas');
  orbCanvas.width = 32;
  orbCanvas.height = 32;
  const octx = orbCanvas.getContext('2d')!;
  const ograd = octx.createRadialGradient(16, 16, 0, 16, 16, 16);
  ograd.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  ograd.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  ograd.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  octx.fillStyle = ograd;
  octx.fillRect(0, 0, 32, 32);
  const orbTex = new THREE.CanvasTexture(orbCanvas);

  const mat = new THREE.PointsMaterial({
    size: 0.14,
    map: orbTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    sizeAttenuation: true,
  });
  return new THREE.Points(geo, mat);
}

export function createSolarSystem(initialDate: Date): SolarSystemHandle {
  const root = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();

  // Lighting
  const sunLight = new THREE.PointLight('#fff4df', 2.8, 0, 0.0);
  root.add(sunLight);
  const ambient = new THREE.AmbientLight('#27314a', 0.48);
  root.add(ambient);

  // Sun
  const sunGeo = new THREE.SphereGeometry(1, 36, 28);
  const sunMat = new THREE.MeshBasicMaterial({ color: '#ffefc2' });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  const sunOrreryRadius = 0.52;
  sunMesh.scale.setScalar(sunOrreryRadius);
  root.add(sunMesh);

  textureLoader.load(
    './assets/textures/sun.jpg',
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      sunMat.map = tex;
      sunMat.color.set('#ffffff');
      sunMat.needsUpdate = true;
    },
    undefined,
    () => {},
  );

  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createSunGlowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sunGlow.scale.set(4.0, 4.0, 1);
  root.add(sunGlow);

  // Planets
  const planets = new Map<string, PlanetEntry>();
  const sharedSphereGeo = new THREE.SphereGeometry(1, 48, 36);
  const orbitGroup = new THREE.Group();
  root.add(orbitGroup);

  let earthCloudsMesh: THREE.Mesh | null = null;

  for (const def of PLANETS) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: def.color,
      roughness: 0.85,
      metalness: 0.05,
    });
    const mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> = new THREE.Mesh(
      sharedSphereGeo,
      mat,
    );
    mesh.scale.setScalar(def.orreryRadius);
    group.add(mesh);

    if (def.id === 'earth') {
      // Custom GLSL Day/Night + Golden City Lights + Ocean Specular + Relief shader
      const loadEarthTex = (file: string) => {
        const t = textureLoader.load(`./assets/textures/${file}`);
        t.colorSpace = THREE.SRGBColorSpace;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        return t;
      };
      const dayTex = loadEarthTex('earth.jpg');
      const nightTex = loadEarthTex('earth_night.jpg');
      const cloudsTex = loadEarthTex('earth_clouds.jpg');

      const earthMat = new THREE.ShaderMaterial({
        uniforms: {
          uDayMap: { value: dayTex },
          uNightMap: { value: nightTex },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPos = worldPos.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uDayMap;
          uniform sampler2D uNightMap;

          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;

          void main() {
            vec3 N = normalize(vWorldNormal);
            vec3 L = normalize(-vWorldPos); // Sun sits at world origin (0,0,0)
            vec3 V = normalize(cameraPosition - vWorldPos);

            vec3 dayCol = texture2D(uDayMap, vUv).rgb;
            vec3 nightCol = texture2D(uNightMap, vUv).rgb;

            // Boost contrast & surface richness so continents & topography pop vividly
            dayCol = pow(dayCol, vec3(1.18)) * 1.32;

            // Simple luminance-gradient normal perturbation for crisp 3D land relief
            float eps = 0.0012;
            float lumC = dot(texture2D(uDayMap, vUv).rgb, vec3(0.299, 0.587, 0.114));
            float lumR = dot(texture2D(uDayMap, vUv + vec2(eps, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
            float lumU = dot(texture2D(uDayMap, vUv + vec2(0.0, eps)).rgb, vec3(0.299, 0.587, 0.114));
            float relief = clamp((lumC - lumR) * 18.0 + (lumC - lumU) * 18.0, -0.35, 0.35);

            float ndl = dot(N, L);
            float dayFactor = smoothstep(-0.14, 0.22, ndl);
            float diffuse = clamp(ndl * 1.15 + relief * 0.45, 0.0, 1.25);

            // Detect oceans (strong blue vs red) for subtle sunlit specular glint
            float oceanMask = smoothstep(0.04, 0.2, dayCol.b - dayCol.r);
            vec3 H = normalize(L + V);
            float spec = pow(max(dot(N, H), 0.0), 38.0) * oceanMask * 0.72 * dayFactor;

            // Soft blue atmospheric limb & warm twilight terminator band
            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
            vec3 atmosTint = vec3(0.28, 0.62, 1.0) * fresnel * (0.25 + 0.75 * dayFactor) * 0.65;
            float twilight = exp(-pow(ndl * 6.5, 2.0)) * 0.32;
            vec3 twilightCol = vec3(1.0, 0.42, 0.18) * twilight;

            // Golden city lights gleaming across the night side
            vec3 cityLights = nightCol * vec3(1.35, 1.05, 0.68) * (1.0 - dayFactor) * 1.55;

            vec3 litDay = dayCol * (0.14 + 1.08 * diffuse) + vec3(spec);
            vec3 color = mix(cityLights + dayCol * 0.04, litDay, dayFactor) + atmosTint + twilightCol;

            gl_FragColor = vec4(color, 1.0);
          }
        `,
      });
      mesh.material = earthMat;

      // Separate drifting 3D cloud layer just above Earth's surface
      const cloudsMat = new THREE.MeshStandardMaterial({
        map: cloudsTex,
        alphaMap: cloudsTex,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        roughness: 0.9,
      });
      earthCloudsMesh = new THREE.Mesh(sharedSphereGeo, cloudsMat);
      earthCloudsMesh.scale.setScalar(1.028);
      mesh.add(earthCloudsMesh);
    } else if (def.textureFile) {
      textureLoader.load(
        `./assets/textures/${def.textureFile}`,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          mat.map = tex;
          mat.color.set('#ffffff');
          mat.needsUpdate = true;
        },
        undefined,
        () => {},
      );
    }

    if (def.hasRings && def.ringInner && def.ringOuter) {
      const ringGeo = new THREE.RingGeometry(def.ringInner, def.ringOuter, 72);
      // Map radial UVs so the gradient ring texture wraps concentrically
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      const v3 = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v3.fromBufferAttribute(pos, i);
        const u = (v3.length() - def.ringInner) / (def.ringOuter - def.ringInner);
        uv.setXY(i, u, 0.5);
      }
      const ringMat = new THREE.MeshBasicMaterial({
        map: createRingTexture(def.id === 'saturn'),
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        opacity: def.id === 'saturn' ? 0.9 : 0.45,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.y = def.id === 'uranus' ? Math.PI / 2 : 0.46;
      mesh.add(ring);
    }

    // Subtle atmospheric glow halo for visual depth in VR
    if (def.id === 'earth') {
      mesh.add(createAtmosphereMesh(1, '#60a5fa', 0.95));
    } else if (def.id === 'venus') {
      mesh.add(createAtmosphereMesh(1, '#f5d08a', 0.55));
    } else if (def.id === 'mars') {
      mesh.add(createAtmosphereMesh(1, '#e88b5a', 0.4));
    } else if (def.id === 'neptune' || def.id === 'uranus') {
      mesh.add(createAtmosphereMesh(1, '#67e8f9', 0.55));
    }

    const label = createTextLabel(def.name, '#dbeafe', 0.42);
    label.position.set(0, def.orreryRadius + 0.16, 0);
    group.add(label);

    // Orbit path sampled via astronomy-engine
    const orbitPts = sampleOrbitAU(def, initialDate, 160).map(
      (p) => new THREE.Vector3(p.x * AU_TO_SCENE, p.y * AU_TO_SCENE, p.z * AU_TO_SCENE),
    );
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
    const orbitMat = new THREE.LineBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.28,
    });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    orbitGroup.add(orbitLine);

    root.add(group);
    planets.set(def.id, { def, group, mesh, label, orbitLine });
  }

  // Main Asteroid Belt between Mars & Jupiter
  const asteroidBelt = createAsteroidBelt();
  root.add(asteroidBelt);

  // Earth's Moon with exaggerated crater bump relief
  const moonMat = new THREE.MeshStandardMaterial({
    color: '#d6d9e0',
    roughness: 0.92,
    metalness: 0.02,
  });
  textureLoader.load(
    './assets/textures/moon.jpg',
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      moonMat.map = tex;
      moonMat.bumpMap = tex;
      moonMat.bumpScale = 0.14;
      moonMat.color.set('#ffffff');
      moonMat.emissiveMap = tex;
      moonMat.emissive = new THREE.Color('#6b7280');
      moonMat.emissiveIntensity = 0.22;
      moonMat.needsUpdate = true;
    },
    undefined,
    () => {},
  );
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), moonMat);
  moonMesh.scale.setScalar(0.022);
  root.add(moonMesh);

  // International Space Station (ISS) orbiting Earth
  const iss = createISS();
  root.add(iss.orbitGroup);

  let isTrueScale = false;

  const applyScale = () => {
    if (isTrueScale) {
      sunMesh.scale.setScalar((696_340 / AU_KM) * AU_TO_SCENE);
      sunGlow.scale.set(0.35, 0.35, 1);
      for (const entry of planets.values()) {
        const r = Math.max(0.0005, (entry.def.radiusKm / AU_KM) * AU_TO_SCENE);
        entry.mesh.scale.setScalar(r);
        entry.label.position.set(0, r + 0.12, 0);
      }
      moonMesh.scale.setScalar(Math.max(0.0003, (1737.4 / AU_KM) * AU_TO_SCENE));
    } else {
      sunMesh.scale.setScalar(sunOrreryRadius);
      sunGlow.scale.set(4.0, 4.0, 1);
      for (const entry of planets.values()) {
        entry.mesh.scale.setScalar(entry.def.orreryRadius);
        entry.label.position.set(0, entry.def.orreryRadius + 0.35, 0);
      }
      moonMesh.scale.setScalar(0.022);
    }
  };

  const updateEphemeris = (date: Date) => {
    const hoursEpoch = date.getTime() / 3_600_000;
    for (const entry of planets.values()) {
      const p = getHeliocentricPositionAU(entry.def.body, date);
      entry.group.position.set(p.x * AU_TO_SCENE, p.y * AU_TO_SCENE, p.z * AU_TO_SCENE);
      if (entry.def.id === 'earth') {
        // Real 23h 56m 4s sidereal rotation synced to UTC
        entry.mesh.rotation.y = getEarthRotationRad(date);
        // Gentle atmospheric cloud drift relative to the ground
        if (earthCloudsMesh) {
          earthCloudsMesh.rotation.y = (hoursEpoch / 160.0) * Math.PI * 2;
        }
      } else {
        entry.mesh.rotation.y = ((hoursEpoch / entry.def.rotationPeriodHours) % 1) * Math.PI * 2;
      }
    }

    const earthEntry = planets.get('earth');
    asteroidBelt.rotation.y += 0.00015;
    if (earthEntry) {
      const m = getMoonOffsetAU(date);
      // Slight visual separation in orrery mode so Moon isn't buried inside Earth's inflated mesh
      const boost = isTrueScale ? 1 : 9.0;
      moonMesh.position.set(
        earthEntry.group.position.x + m.x * AU_TO_SCENE * boost,
        earthEntry.group.position.y + m.y * AU_TO_SCENE * boost,
        earthEntry.group.position.z + m.z * AU_TO_SCENE * boost,
      );
      iss.update(date, earthEntry.group.position, earthEntry.mesh.scale.x, isTrueScale, performance.now() * 0.001);
    }
  };

  updateEphemeris(initialDate);

  return {
    root,
    sunMesh,
    planets,
    moonMesh,
    setTrueScale(trueScale: boolean) {
      isTrueScale = trueScale;
      applyScale();
    },
    setOrbitsVisible(visible: boolean) {
      orbitGroup.visible = visible;
      iss.setOrbitVisible(visible);
    },
    setLabelsVisible(visible: boolean) {
      iss.setLabelVisible(visible);
      if (!visible) {
        for (const entry of planets.values()) {
          entry.label.visible = false;
        }
      }
    },
    updateEphemeris,
    setOpacity(opacity: number) {
      root.visible = opacity > 0.01;
      sunGlow.material.opacity = opacity;
      iss.setOpacity(opacity);
      for (const entry of planets.values()) {
        (entry.orbitLine.material as THREE.LineBasicMaterial).opacity = 0.28 * opacity;
        (entry.label.material as THREE.SpriteMaterial).opacity = opacity;
      }
    },
    updateLabelsForCamera(cameraPos: THREE.Vector3, baseOpacity: number) {
      for (const entry of planets.values()) {
        const d = cameraPos.distanceTo(entry.group.position);
        const r = Math.max(0.0005, entry.mesh.scale.x);
        // Hide label when zoomed close to a planet so text never covers the globe
        const fade = THREE.MathUtils.clamp((d - r * 6.5) / (r * 6.0), 0, 1);
        const alpha = baseOpacity * fade;
        entry.label.visible = alpha > 0.03;
        (entry.label.material as THREE.SpriteMaterial).opacity = alpha;
      }
    },
    getTargetPosition(id: string, out: THREE.Vector3): boolean {
      if (id === 'sun' || id === 'overview') {
        out.set(0, 0, 0);
        return true;
      }
      if (id === 'iss') {
        iss.getWorldPosition(out);
        return true;
      }
      const p = planets.get(id);
      if (!p) return false;
      out.copy(p.group.position);
      return true;
    },
  };
}
