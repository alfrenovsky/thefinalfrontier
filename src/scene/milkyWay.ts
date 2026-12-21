import * as THREE from 'three';

export interface MilkyWayBackdrop {
  mesh: THREE.Mesh;
  hasTexture: boolean;
}

/**
 * Large sky sphere displaying the NASA SVS Deep Star Maps / Milky Way panorama when present
 * (`./assets/textures/milkyway.jpg`), with a procedural GLSL galactic band fallback.
 */
export function createMilkyWayBackdrop(): MilkyWayBackdrop {
  const geometry = new THREE.SphereGeometry(4000, 48, 32);

  const fallbackMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uOpacity;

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
          p *= 2.07;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // Approximate galactic plane tilt relative to ecliptic (~60.2 deg)
        vec3 gNormal = normalize(vec3(0.47, 0.50, -0.73));
        float distFromPlane = abs(dot(vDir, gNormal));
        float band = exp(-distFromPlane * distFromPlane * 14.0);
        float wideGlow = exp(-distFromPlane * distFromPlane * 3.8);

        float n1 = fbm(vDir * 6.0);
        float n2 = fbm(vDir * 14.0 + 3.7);
        float n3 = fbm(vDir * 9.5 - 2.1);
        float dust = smoothstep(0.40, 0.72, n2);

        // Galactic core glow direction (toward Sagittarius)
        vec3 coreDir = normalize(vec3(-0.08, -0.1, -0.99));
        float core = pow(max(0.0, dot(vDir, coreDir)), 4.5);

        // Subtle H-II emission knots & faint deep-sky color variation along the Milky Way
        float h2Knots = smoothstep(0.62, 0.85, n3) * band;
        vec3 deepSpace = vec3(0.010, 0.013, 0.028) + vec3(0.025, 0.018, 0.052) * wideGlow * n1;
        vec3 coolBand = vec3(0.11, 0.17, 0.34) * band * (0.45 + 0.9 * n1);
        vec3 warmCore = vec3(0.36, 0.24, 0.14) * core * (0.4 + 0.65 * band);
        vec3 roseKnots = vec3(0.32, 0.09, 0.24) * h2Knots * 0.65;
        vec3 cyanWisp = vec3(0.06, 0.20, 0.28) * smoothstep(0.55, 0.82, n1) * wideGlow * 0.45;

        vec3 color = deepSpace + (coolBand + warmCore + roseKnots) * (1.0 - 0.58 * dust * band) + cyanWisp;

        gl_FragColor = vec4(color, uOpacity);
      }
    `,
  });

  const mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> = new THREE.Mesh(
    geometry,
    fallbackMaterial,
  );
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  const backdrop: MilkyWayBackdrop = { mesh, hasTexture: false };

  const loader = new THREE.TextureLoader();
  loader.load(
    './assets/textures/milkyway.jpg',
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      const texMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.BackSide,
        depthWrite: false,
        color: new THREE.Color(0.76, 0.80, 0.90),
      });
      mesh.material = texMaterial;
      fallbackMaterial.dispose();
      backdrop.hasTexture = true;
    },
    undefined,
    () => {
      // Texture not generated yet — keep procedural Milky Way fallback silently
    },
  );

  return backdrop;
}
