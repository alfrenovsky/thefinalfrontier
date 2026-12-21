import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './styles.css';
import {
  INTERSTELLAR_MIN_SCENE_DIST,
  PC_TO_SCENE,
  ScaleManager,
  SOLAR_MAX_SCENE_DIST,
} from './core/scaleManager';
import { createMilkyWayBackdrop } from './scene/milkyWay';
import { createStarField } from './scene/starField';
import { createSolarSystem } from './scene/solarSystem';
import { createNebulae, NEBULAE } from './scene/nebulae';
import { createTextLabel } from './scene/labels';
import { createXRControls } from './controls/xrControls';
import { applyOnshapeMouse } from './controls/onshapeControls';
import { MeditationFlight } from './controls/meditationFlight';
import { AmbientAudio } from './audio/ambientAudio';
import { createHud } from './ui/hud';
import { createVrMenu } from './ui/vrMenu';

const app = document.getElementById('app')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#02040a');

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 10000);
camera.position.set(16, 12, 24);

const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 0.025;
controls.maxDistance = 600;
let activeTargetId = 'overview';
let followMovingTarget = false;
const prevTargetPos = new THREE.Vector3();
const curTargetPos = new THREE.Vector3();
const targetDelta = new THREE.Vector3();

const scaleManager = new ScaleManager();
const xr = createXRControls(renderer, camera, scene);
app.appendChild(xr.button);

const flight = new MeditationFlight();
const ambientAudio = new AmbientAudio();
let needsXRFlightAlign = false;
let userOrbitsVisible = true;

const startFlightMode = () => {
  followMovingTarget = false;
  if (trueScaleEnabled) {
    trueScaleEnabled = false;
    solarSystem.setTrueScale(false);
  }
  solarSystem.setOrbitsVisible(false);
  solarSystem.setLabelsVisible(false);
  starLabelGroup.visible = false;
  const worldCam = new THREE.Vector3();
  camera.getWorldPosition(worldCam);
  const chapter = flight.start(worldCam, controls.target);
  ambientAudio.start();
  ambientAudio.playChime(0);
  hud.setAudioState(true);
  hud.setFlightActive(true, chapter);
  syncVrMenu();
};

const stopFlightMode = () => {
  flight.stop();
  ambientAudio.setEnabled(false);
  hud.setFlightActive(false);
  solarSystem.setOrbitsVisible(userOrbitsVisible);
  solarSystem.setLabelsVisible(true);
  if (!xr.isPresenting()) {
    xr.setRigPosition(0, 0, 0);
    controls.update();
  }
  syncVrMenu();
};

const vrMenu = createVrMenu({
  onToggleFlight: () => {
    if (flight.active) {
      stopFlightMode();
    } else {
      startFlightMode();
    }
  },
  onTogglePause: () => {
    if (!flight.active) return;
    flight.togglePause();
    syncVrMenu();
  },
  onNextChapter: () => {
    if (!flight.active) startFlightMode();
    const chapter = flight.nextChapter();
    ambientAudio.playChime(flight.getChapterIndex());
    hud.showChapterWhisper(chapter);
    syncVrMenu();
  },
  onToggleAudio: () => {
    const next = !ambientAudio.isEnabled();
    if (next) {
      ambientAudio.start();
    } else {
      ambientAudio.setEnabled(false);
    }
    hud.setAudioState(next);
    syncVrMenu();
  },
  onToggleOrbits: () => {
    userOrbitsVisible = !userOrbitsVisible;
    if (!flight.active) {
      solarSystem.setOrbitsVisible(userOrbitsVisible);
    }
    syncVrMenu();
  },
});
xr.rig.add(vrMenu.group);

const syncVrMenu = () => {
  vrMenu.syncState({
    flightActive: flight.active,
    flightPaused: flight.paused,
    audioEnabled: ambientAudio.isEnabled(),
    orbitsVisible: userOrbitsVisible,
  });
};

xr.onSelect((controller) => {
  vrMenu.handleSelect(controller);
});

xr.onToggleMenu(() => {
  if (xr.isPresenting()) {
    vrMenu.setVisible(!vrMenu.isVisible());
    syncVrMenu();
  }
});

xr.onSessionChange({
  onStart: () => {
    vrMenu.setVisible(true);
    syncVrMenu();
    // Carry desktop camera position (or active flight position) straight into VR
    if (flight.active) {
      needsXRFlightAlign = true;
    } else {
      xr.setRigPosition(camera.position.x, camera.position.y, camera.position.z);
      xr.faceTargetXZ(camera.position, controls.target);
    }
  },
  onEnd: () => {
    vrMenu.setVisible(false);
    // Restore desktop invariant: xr.rig MUST be at (0,0,0) when not presenting
    const exitWorldPos = new THREE.Vector3();
    camera.getWorldPosition(exitWorldPos);
    xr.setRigPosition(0, 0, 0);
    xr.rig.rotation.set(0, 0, 0);
    if (!flight.active) {
      camera.position.copy(exitWorldPos);
      controls.update();
    }
  },
});

// World layers
const milkyWay = createMilkyWayBackdrop();
scene.add(milkyWay.mesh);

const starField = createStarField();
scene.add(starField.points);
scene.add(starField.solMarker);

const nebulae = createNebulae(PC_TO_SCENE);
scene.add(nebulae.group);

// Container for interstellar named-star labels (visible when zoomed out into 3D star space)
const starLabelGroup = new THREE.Group();
scene.add(starLabelGroup);

const rebuildStarLabels = () => {
  while (starLabelGroup.children.length > 0) {
    starLabelGroup.remove(starLabelGroup.children[0]);
  }
  const solLabel = createTextLabel('Sol (Sun)', '#fde68a', 0.9);
  solLabel.position.set(0, 0.85, 0);
  starLabelGroup.add(solLabel);

  const labelSubset = starField.namedStars.slice(0, 28);
  for (const s of labelSubset) {
    const label = createTextLabel(s.name, '#bfdbfe', 0.78);
    label.position.set(s.x * PC_TO_SCENE, s.y * PC_TO_SCENE + 0.75, s.z * PC_TO_SCENE);
    starLabelGroup.add(label);
  }
};

rebuildStarLabels();
starField.ready.then(() => {
  rebuildStarLabels();
});

let simDate = new Date();
let daysPerSec = 1 / 86400; // real-time default

const solarSystem = createSolarSystem(simDate);
scene.add(solarSystem.root);

const focusTarget = new THREE.Vector3();

let trueScaleEnabled = false;

const getTargetVisualRadius = (targetId: string): number => {
  if (targetId === 'sun') return solarSystem.sunMesh.scale.x;
  if (targetId === 'iss') return trueScaleEnabled ? 0.00002 : 0.02;
  const entry = solarSystem.planets.get(targetId);
  if (entry) return entry.mesh.scale.x;
  return 0.082;
};

const updateMinDistanceForTarget = (targetId: string) => {
  if (targetId === 'overview') {
    controls.minDistance = 0.05;
  } else if (targetId === 'iss') {
    controls.minDistance = trueScaleEnabled ? 0.00004 : 0.02;
  } else if (solarSystem.planets.has(targetId) || targetId === 'sun') {
    controls.minDistance = Math.max(0.0001, getTargetVisualRadius(targetId) * 1.28);
  } else {
    controls.minDistance = 0.05;
  }
};

const focusPreset = (targetId: string) => {
  activeTargetId = targetId;
  followMovingTarget = false;
  updateMinDistanceForTarget(targetId);
  // On desktop, keep xr.rig at origin so camera.position and OrbitControls.target share world space!
  if (!xr.isPresenting()) {
    xr.setRigPosition(0, 0, 0);
  }
  if (targetId === 'local_stars') {
    scaleManager.setMode('interstellar');
    scaleManager.originPc = { x: 0, y: 0, z: 0 };
    starField.setOriginPc(0, 0, 0);
    controls.target.set(0, 0, 0);
    camera.position.set(22, 18, 42);
    if (xr.isPresenting()) xr.setRigPosition(0, 0, 0);
    controls.update();
    return;
  }

  // Check nebula / deep-sky showcase match
  const nebulaDef = NEBULAE.find((n) => n.id === targetId);
  if (nebulaDef && nebulae.getNebulaPosition(targetId, focusTarget)) {
    scaleManager.setMode('interstellar');
    controls.target.copy(focusTarget);
    const offset = nebulaDef.radiusScene * 0.95;
    camera.position.set(
      focusTarget.x + offset * 0.55,
      focusTarget.y + offset * 0.25,
      focusTarget.z + offset,
    );
    if (xr.isPresenting()) {
      xr.setRigPosition(focusTarget.x, focusTarget.y, focusTarget.z + offset * 0.65);
    }
    controls.update();
    return;
  }

  // Check named star match
  const star = starField.namedStars.find((s) => s.name === targetId);
  if (star) {
    scaleManager.setMode('interstellar');
    const sx = star.x * PC_TO_SCENE;
    const sy = star.y * PC_TO_SCENE;
    const sz = star.z * PC_TO_SCENE;
    controls.target.set(sx, sy, sz);
    const offsetDist = Math.max(8, Math.min(28, star.distPc * 2.2));
    camera.position.set(sx + offsetDist * 0.7, sy + offsetDist * 0.4, sz + offsetDist);
    if (xr.isPresenting()) {
      xr.setRigPosition(sx, sy, sz + offsetDist * 0.6);
    }
    controls.update();
    return;
  }

  // Solar System body
  if (solarSystem.getTargetPosition(targetId, focusTarget)) {
    scaleManager.setMode('solar');
    controls.target.copy(focusTarget);

    if (targetId === 'overview') {
      camera.position.set(16, 12, 24);
      if (xr.isPresenting()) xr.setRigPosition(0, 0, 16);
    } else if (targetId === 'sun') {
      const sunR = solarSystem.sunMesh.scale.x;
      const dist = sunR * 4.4;
      camera.position.set(dist * 0.65, dist * 0.4, dist * 0.9);
      if (xr.isPresenting()) xr.setRigPosition(0, 0, dist * 0.75);
    } else if (targetId === 'iss') {
      const dist = trueScaleEnabled ? 0.00018 : 0.08;
      camera.position.set(focusTarget.x + dist * 0.7, focusTarget.y + dist * 0.45, focusTarget.z + dist);
      if (xr.isPresenting()) {
        xr.setRigPosition(focusTarget.x, focusTarget.y, focusTarget.z + dist * 0.7);
      }
      followMovingTarget = true;
      prevTargetPos.copy(focusTarget);
    } else {
      const radius = getTargetVisualRadius(targetId);
      const dist = radius * 4.4;
      // Place camera on the sunlit 3/4 side of the planet so it's brightly lit and framed cleanly
      const fromSun = focusTarget.clone().normalize();
      const tangent = new THREE.Vector3(-fromSun.z, 0, fromSun.x).normalize();
      const camOffset = fromSun
        .clone()
        .multiplyScalar(-0.78)
        .addScaledVector(tangent, 0.56)
        .add(new THREE.Vector3(0, 0.28, 0))
        .normalize()
        .multiplyScalar(dist);

      camera.position.copy(focusTarget).add(camOffset);
      if (xr.isPresenting()) {
        xr.setRigPosition(
          focusTarget.x + camOffset.x * 0.85,
          focusTarget.y + camOffset.y * 0.85,
          focusTarget.z + camOffset.z * 0.85,
        );
      }
      followMovingTarget = true;
      prevTargetPos.copy(focusTarget);
    }
    controls.update();
  }
};

applyOnshapeMouse(controls, camera, renderer.domElement, {
  onZoomToFit: () => focusPreset(activeTargetId),
});

const hud = createHud(app, {
  onSelectTarget: (targetId) => {
    if (flight.active) {
      flight.stop();
      hud.setFlightActive(false);
    }
    focusPreset(targetId);
  },
  onToggleScaleMode: (mode) => {
    if (flight.active) {
      flight.stop();
      hud.setFlightActive(false);
    }
    followMovingTarget = false;
    scaleManager.setMode(mode);
    if (mode === 'interstellar') {
      controls.target.set(0, 0, 0);
      camera.position.set(22, 18, 42);
    } else {
      controls.target.set(0, 0, 0);
      camera.position.set(16, 12, 24);
    }
  },
  onToggleTrueScale: (enabled) => {
    trueScaleEnabled = enabled;
    solarSystem.setTrueScale(enabled);
    updateMinDistanceForTarget(activeTargetId);
    if (solarSystem.planets.has(activeTargetId) || activeTargetId === 'sun' || activeTargetId === 'iss') {
      focusPreset(activeTargetId);
    }
  },
  onToggleOrbits: (visible) => {
    userOrbitsVisible = visible;
    if (!flight.active) {
      solarSystem.setOrbitsVisible(visible);
    }
  },
  onTimeSpeedChange: (val) => {
    daysPerSec = val;
  },
  onResetDate: () => {
    simDate = new Date();
    solarSystem.updateEphemeris(simDate);
  },
  onStartFlight: startFlightMode,
  onStopFlight: stopFlightMode,
  onTogglePauseFlight: () => flight.togglePause(),
  onNextChapter: () => {
    const chapter = flight.nextChapter();
    ambientAudio.playChime(flight.getChapterIndex());
    hud.showChapterWhisper(chapter);
  },
  onFlightSpeedChange: (speed) => flight.setSpeed(speed),
  onToggleAudio: (enabled) => {
    if (enabled) {
      ambientAudio.start();
    } else {
      ambientAudio.setEnabled(false);
    }
  },
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
let hudAccum = 0;

const animate = () => {
  const dt = Math.min(clock.getDelta(), 0.1);

  // Advance simulation date
  if (daysPerSec !== 0) {
    simDate = new Date(simDate.getTime() + daysPerSec * dt * 86_400_000);
    solarSystem.updateEphemeris(simDate);
  }

  // Guided Meditation Flight drives the camera (desktop) or xr.rig (VR headset keeps full 360° look)
  const sample = flight.update(dt, solarSystem, nebulae);
  if (xr.isPresenting()) {
    xr.pollMenuButton();
    vrMenu.updateHover(xr.controllers);
  }
  if (sample) {
    scaleManager.setMode(sample.mode);
    if (sample.chapterChanged) {
      ambientAudio.playChime(sample.chapterIndex);
      hud.showChapterWhisper(sample.chapter);
    }
    if (xr.isPresenting()) {
      xr.setRigPosition(sample.position.x, sample.position.y, sample.position.z);
      if (needsXRFlightAlign) {
        xr.faceTargetXZ(sample.position, sample.lookAt);
        needsXRFlightAlign = false;
      }
    } else {
      xr.setRigPosition(0, 0, 0);
      camera.position.copy(sample.position);
      controls.target.copy(sample.lookAt);
      camera.lookAt(sample.lookAt);
    }
  } else {
    // Keep camera & orbit pivot smoothly locked to moving targets (planets / ISS)
    if (followMovingTarget && !xr.isPresenting() && solarSystem.getTargetPosition(activeTargetId, curTargetPos)) {
      targetDelta.subVectors(curTargetPos, prevTargetPos);
      controls.target.add(targetDelta);
      camera.position.add(targetDelta);
      prevTargetPos.copy(curTargetPos);
    }

    if (xr.isPresenting()) {
      const distHint = xr.rig.position.distanceTo(controls.target);
      const xrSpeed =
        scaleManager.mode === 'interstellar'
          ? 24.0
          : Math.max(0.25, Math.min(18.0, distHint * 1.4));
      xr.update(dt, xrSpeed);
    } else {
      controls.update();

      // Seamless dual-scale auto transition on desktop zoom
      const dist = camera.position.distanceTo(controls.target);
      if (scaleManager.mode === 'solar' && dist > SOLAR_MAX_SCENE_DIST) {
        scaleManager.setMode('interstellar');
        controls.target.set(0, 0, 0);
        camera.position.normalize().multiplyScalar(14);
      } else if (
        scaleManager.mode === 'interstellar' &&
        dist < INTERSTELLAR_MIN_SCENE_DIST &&
        controls.target.length() < 0.5
      ) {
        scaleManager.setMode('solar');
        camera.position.normalize().multiplyScalar(SOLAR_MAX_SCENE_DIST * 0.65);
      }
    }
  }

  scaleManager.update(dt);

  // Cross-fade solar system vs 3D parallax starfield
  const solarOpacity = 1 - scaleManager.blend;
  const inFlight = flight.active;
  solarSystem.setOpacity(solarOpacity);
  starLabelGroup.visible = !inFlight && scaleManager.blend > 0.2;

  const worldCamPos = new THREE.Vector3();
  camera.getWorldPosition(worldCamPos);

  // Dynamically adapt near clip plane so True Scale close-ups never clip through planets
  const distToTarget = worldCamPos.distanceTo(controls.target);
  const desiredNear = Math.max(0.00002, Math.min(0.05, distToTarget * 0.04));
  if (Math.abs(camera.near - desiredNear) / Math.max(camera.near, 1e-6) > 0.25) {
    camera.near = desiredNear;
    camera.updateProjectionMatrix();
  }

  if (inFlight) {
    solarSystem.setLabelsVisible(false);
  } else {
    solarSystem.updateLabelsForCamera(worldCamPos, solarOpacity);
  }
  milkyWay.mesh.position.copy(worldCamPos);
  starField.update(scaleManager.blend, renderer.getPixelRatio(), worldCamPos);
  nebulae.update(clock.elapsedTime, scaleManager.blend, !inFlight);

  renderer.render(scene, camera);

  hudAccum += dt;
  if (hudAccum >= 0.15) {
    hudAccum = 0;
    const dist = worldCamPos.distanceTo(controls.target);
    hud.updateStatus({
      date: simDate,
      scaleMode: scaleManager.mode,
      distanceLabel: scaleManager.formatDistance(dist),
      starSource: starField.sourceLabel,
    });
  }
};

renderer.setAnimationLoop(animate);
