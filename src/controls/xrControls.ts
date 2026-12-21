import * as THREE from 'three';
import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';

export interface XRControlsHandle {
  rig: THREE.Group;
  controllers: THREE.Object3D[];
  button: HTMLElement;
  isPresenting: () => boolean;
  update: (dt: number, speedMultiplier: number) => void;
  pollMenuButton: () => void;
  setRigPosition: (x: number, y: number, z: number) => void;
  faceTargetXZ: (from: THREE.Vector3, target: THREE.Vector3) => void;
  onSessionChange: (cb: { onStart?: () => void; onEnd?: () => void }) => void;
  onSelect: (cb: (controller: THREE.Object3D) => void) => void;
  onToggleMenu: (cb: () => void) => void;
}

/**
 * Configures Meta Quest 2 WebXR (`local-floor` reference space) with:
 * - Left thumbstick: 6-DoF movement along head gaze direction (forward/back + strafe)
 * - Right thumbstick: snap-turn yaw (comfort default) + vertical climb/descend
 *   (if only one controller is connected, its stick drives forward/back + snap-turn)
 * - Grip / Squeeze button: 3× speed boost
 * - Subtle laser pointer rays for spatial grounding
 */
export function createXRControls(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  scene: THREE.Scene,
): XRControlsHandle {
  renderer.xr.enabled = true;
  // Use 'local' (eye-level origin at y=0) so planets & flight sit directly in front of you instead of on the floor
  renderer.xr.setReferenceSpaceType('local');

  const rig = new THREE.Group();
  rig.add(camera);
  scene.add(rig);

  // Subtle laser lines on both controllers for spatial grounding
  const rayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -4),
  ]);
  const rayMat = new THREE.LineBasicMaterial({
    color: '#60a5fa',
    transparent: true,
    opacity: 0.45,
  });

  const controller0 = renderer.xr.getController(0);
  const controller1 = renderer.xr.getController(1);
  controller0.add(new THREE.Line(rayGeo, rayMat));
  controller1.add(new THREE.Line(rayGeo, rayMat));
  rig.add(controller0, controller1);

  const button = VRButton.createButton(renderer);
  button.classList.add('vr-button');

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let snapCooldown = 0;
  let menuBtnHeld = false;
  let menuToggleCb: (() => void) | null = null;

  const isPresenting = () => renderer.xr.isPresenting;

  const readStickAxes = (gp: Gamepad): [number, number] => {
    const deadzone = 0.14;
    // Quest Touch controllers typically report thumbstick on axes [2, 3], fallback to [0, 1]
    let x = 0;
    let y = 0;
    if (gp.axes.length >= 4) {
      x = Math.abs(gp.axes[2]) > deadzone ? gp.axes[2] : 0;
      y = Math.abs(gp.axes[3]) > deadzone ? gp.axes[3] : 0;
    }
    if (x === 0 && y === 0 && gp.axes.length >= 2) {
      x = Math.abs(gp.axes[0]) > deadzone ? gp.axes[0] : 0;
      y = Math.abs(gp.axes[1]) > deadzone ? gp.axes[1] : 0;
    }
    return [x, y];
  };

  const pollMenuButton = () => {
    if (!isPresenting()) return;
    const session = renderer.xr.getSession();
    if (!session) return;
    const anyMenuPressed = Array.from(session.inputSources).some((s) =>
      Boolean(s.gamepad?.buttons[4]?.pressed || s.gamepad?.buttons[5]?.pressed),
    );
    if (anyMenuPressed && !menuBtnHeld) {
      menuBtnHeld = true;
      menuToggleCb?.();
    } else if (!anyMenuPressed) {
      menuBtnHeld = false;
    }
  };

  const update = (dt: number, speedMultiplier: number) => {
    if (!isPresenting()) return;
    const session = renderer.xr.getSession();
    if (!session) return;

    snapCooldown = Math.max(0, snapCooldown - dt);

    const sources = Array.from(session.inputSources).filter((s) => Boolean(s.gamepad));
    const singleController = sources.length === 1;

    // Hold either grip/squeeze button for smooth 3× boost
    const boosting = sources.some((s) => Boolean(s.gamepad?.buttons[1]?.pressed));
    const moveSpeed = speedMultiplier * (boosting ? 3.0 : 1.0) * dt;

    for (const source of sources) {
      const gp = source.gamepad;
      if (!gp) continue;
      const [axisX, axisY] = readStickAxes(gp);
      if (axisX === 0 && axisY === 0) continue;

      if (source.handedness === 'left' || singleController) {
        camera.getWorldDirection(forward);
        forward.normalize();
        right.crossVectors(forward, up).normalize();

        rig.position.addScaledVector(forward, -axisY * moveSpeed);
        if (singleController) {
          if (Math.abs(axisX) > 0.65 && snapCooldown <= 0) {
            rig.rotation.y -= Math.sign(axisX) * (Math.PI / 6);
            snapCooldown = 0.28;
          }
        } else {
          rig.position.addScaledVector(right, axisX * moveSpeed);
        }
      } else if (source.handedness === 'right') {
        // Snap-turn comfort rotation
        if (Math.abs(axisX) > 0.65 && snapCooldown <= 0) {
          rig.rotation.y -= Math.sign(axisX) * (Math.PI / 6);
          snapCooldown = 0.28;
        }
        // Vertical lift/drop
        if (axisY !== 0) {
          rig.position.y -= axisY * moveSpeed * 0.7;
        }
      }
    }
  };

  return {
    rig,
    controllers: [controller0, controller1],
    button,
    isPresenting,
    update,
    pollMenuButton,
    setRigPosition(x: number, y: number, z: number) {
      rig.position.set(x, y, z);
    },
    faceTargetXZ(from: THREE.Vector3, target: THREE.Vector3) {
      const dx = target.x - from.x;
      const dz = target.z - from.z;
      if (dx * dx + dz * dz < 1e-6) return;
      // Three.js cameras look down local -Z
      rig.rotation.set(0, Math.atan2(-dx, -dz), 0);
    },
    onSessionChange({ onStart, onEnd }) {
      if (onStart) renderer.xr.addEventListener('sessionstart', onStart);
      if (onEnd) renderer.xr.addEventListener('sessionend', onEnd);
    },
    onSelect(cb) {
      controller0.addEventListener('selectstart', () => cb(controller0));
      controller1.addEventListener('selectstart', () => cb(controller1));
    },
    onToggleMenu(cb) {
      menuToggleCb = cb;
    },
  };
}
