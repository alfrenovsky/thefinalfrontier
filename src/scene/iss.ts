import * as THREE from 'three';
import { createTextLabel } from './labels';

export interface IssHandle {
  /** Pivot group parented to Earth (or positioned at Earth's world center) */
  orbitGroup: THREE.Group;
  /** The ISS 3D assembly itself */
  stationGroup: THREE.Group;
  /** Orbit line ring around Earth */
  orbitLine: THREE.Line;
  update(simDate: Date, earthPos: THREE.Vector3, earthVisualRadius: number, trueScale: boolean, elapsedSec: number): void;
  setOpacity(opacity: number): void;
  setLabelVisible(visible: boolean): void;
  setOrbitVisible(visible: boolean): void;
  getWorldPosition(out: THREE.Vector3): THREE.Vector3;
}

const ISS_INCLINATION_RAD = (51.64 * Math.PI) / 180;
const ISS_PERIOD_MS = 92.68 * 60 * 1000; // ~92.68 minutes

function createSolarArrayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5c3b1e';
  ctx.fillRect(0, 0, 256, 64);

  // Copper-gold photovoltaic panel cells
  ctx.fillStyle = '#b4692b';
  for (let x = 4; x < 252; x += 12) {
    ctx.fillRect(x, 4, 9, 25);
    ctx.fillRect(x, 35, 9, 25);
  }
  // Fine horizontal grid lines
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.35)';
  ctx.lineWidth = 1;
  for (let y = 10; y < 64; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStationMesh(): { station: THREE.Group; beaconA: THREE.Mesh; beaconB: THREE.Mesh } {
  const station = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#e5e7eb',
    metalness: 0.45,
    roughness: 0.4,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    metalness: 0.72,
    roughness: 0.35,
  });
  const radiatorMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    metalness: 0.15,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: createSolarArrayTexture(),
    metalness: 0.55,
    roughness: 0.32,
    side: THREE.DoubleSide,
    emissive: '#3b1d08',
    emissiveIntensity: 0.3,
  });

  // Main integrated truss spine (X-axis)
  const truss = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.09), trussMat);
  station.add(truss);

  // Pressurized module stack (Z-axis)
  const coreModule = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.35, 16), hullMat);
  coreModule.rotation.x = Math.PI / 2;
  station.add(coreModule);

  // Cross lab modules (Columbus / Kibo)
  const sideLabs = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.72, 14), hullMat);
  sideLabs.rotation.z = Math.PI / 2;
  sideLabs.position.set(0, 0, 0.25);
  station.add(sideLabs);

  // Node docking spheres
  const nodeGeo = new THREE.SphereGeometry(0.115, 14, 12);
  const nodeFwd = new THREE.Mesh(nodeGeo, hullMat);
  nodeFwd.position.set(0, 0, 0.26);
  const nodeAft = new THREE.Mesh(nodeGeo, hullMat);
  nodeAft.position.set(0, 0, -0.32);
  station.add(nodeFwd, nodeAft);

  // 4 pairs of copper-gold solar array wings
  const wingGeo = new THREE.PlaneGeometry(0.32, 1.15);
  const xOffsets = [-1.18, -0.82, 0.82, 1.18];
  for (const xo of xOffsets) {
    const upper = new THREE.Mesh(wingGeo, solarMat);
    upper.position.set(xo, 0.66, 0);
    upper.rotation.x = Math.PI / 10;

    const lower = new THREE.Mesh(wingGeo, solarMat);
    lower.position.set(xo, -0.66, 0);
    lower.rotation.x = Math.PI / 10;

    // Tiny connecting mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.26, 6), trussMat);
    mast.position.set(xo, 0, 0);
    station.add(upper, lower, mast);
  }

  // White thermal radiator panels
  const radGeo = new THREE.PlaneGeometry(0.18, 0.56);
  for (const xo of [-0.42, 0.42]) {
    const rad = new THREE.Mesh(radGeo, radiatorMat);
    rad.position.set(xo, 0, -0.36);
    rad.rotation.x = Math.PI / 2;
    station.add(rad);
  }

  // Subtle navigation strobe beacons
  const beaconGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const beaconA = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ color: '#4ade80' }));
  beaconA.position.set(1.32, 0.06, 0);
  const beaconB = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ color: '#f87171' }));
  beaconB.position.set(-1.32, 0.06, 0);
  station.add(beaconA, beaconB);

  return { station, beaconA, beaconB };
}

export function createISS(): IssHandle {
  const orbitGroup = new THREE.Group();
  orbitGroup.rotation.z = ISS_INCLINATION_RAD;
  orbitGroup.rotation.y = 0.65;

  const { station, beaconA, beaconB } = buildStationMesh();
  const stationGroup = new THREE.Group();
  stationGroup.add(station);

  const label = createTextLabel('ISS', '#67e8f9', 0.7);
  label.position.set(0, 0.08, 0);
  stationGroup.add(label);

  // Unit circle orbit line (scaled dynamically to Earth's visual orbit radius)
  const segments = 96;
  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  const orbitGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  const orbitMat = new THREE.LineBasicMaterial({
    color: '#22d3ee',
    transparent: true,
    opacity: 0.45,
  });
  const orbitLine = new THREE.Line(orbitGeo, orbitMat);

  orbitGroup.add(orbitLine);
  orbitGroup.add(stationGroup);

  const worldPos = new THREE.Vector3();

  return {
    orbitGroup,
    stationGroup,
    orbitLine,
    update(simDate, earthPos, earthVisualRadius, trueScale, elapsedSec) {
      orbitGroup.position.copy(earthPos);

      // Realistic ~408 km altitude vs 6371 km Earth radius (ratio ~1.064),
      // slightly widened in orrery mode so it stays visibly clear of Earth's atmosphere glow
      const orbitRatio = trueScale ? 1.064 : 1.55;
      const orbitR = earthVisualRadius * orbitRatio;

      orbitLine.scale.setScalar(orbitR);

      // Phase from simulation timestamp so Time Warp moves the ISS realistically (~92.7 min/orbit)
      const angle = ((simDate.getTime() % ISS_PERIOD_MS) / ISS_PERIOD_MS) * Math.PI * 2;
      stationGroup.position.set(Math.cos(angle) * orbitR, 0, Math.sin(angle) * orbitR);

      // Orient station roughly tangent to orbit (velocity vector)
      stationGroup.rotation.y = -angle;

      // Keep ISS comfortably sized for viewing in Orrery mode and scaled down in True Scale
      const stationScale = trueScale ? earthVisualRadius * 0.015 : earthVisualRadius * 0.14;
      station.scale.setScalar(stationScale);
      label.scale.set(0.065 * (trueScale ? 0.15 : 1), 0.032 * (trueScale ? 0.15 : 1), 1);
      label.position.set(0, stationScale * 1.15, 0);

      // Subtle beacon pulse
      const blink = Math.sin(elapsedSec * 4.2) > 0.35;
      beaconA.visible = blink;
      beaconB.visible = !blink;
    },
    setOpacity(opacity: number) {
      orbitGroup.visible = opacity > 0.02;
      orbitMat.opacity = 0.45 * opacity;
      (label.material as THREE.SpriteMaterial).opacity = opacity;
    },
    setLabelVisible(visible: boolean) {
      label.visible = visible;
    },
    setOrbitVisible(visible: boolean) {
      orbitLine.visible = visible;
    },
    getWorldPosition(out: THREE.Vector3) {
      orbitGroup.updateWorldMatrix(true, false);
      stationGroup.getWorldPosition(worldPos);
      return out.copy(worldPos);
    },
  };
}
