import * as THREE from 'three';
import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';

export interface XRControlsHandle {
  rig: THREE.Group;
  button: HTMLElement;
  isPresenting: () => boolean;
  update: (dt: number, speedMultiplier: number) => void;
  setRigPosition: (x: number, y: number, z: number) => void;
}

/**
 * Configures Meta Quest 2 WebXR (`local-floor` reference space) with:
 * - Left thumbstick: 6-DoF movement along controller/head direction
 * - Right thumbstick: snap-turn yaw (comfort default) + vertical climb/descend
 * - Simple laser pointer rays for orientation in space
 */
export function createXRControls(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  scene: THREE.Scene,
): XRControlsHandle {
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');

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

  const isPresenting = () => renderer.xr.isPresenting;

  const update = (dt: number, speedMultiplier: number) => {
    if (!isPresenting()) return;
    const session = renderer.xr.getSession();
    if (!session) return;

    snapCooldown = Math.max(0, snapCooldown - dt);

    for (const source of session.inputSources) {
      const gp = source.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      // Quest Touch axes: [2] = X, [3] = Y
      const axisX = Math.abs(gp.axes[2]) > 0.14 ? gp.axes[2] : 0;
      const axisY = Math.abs(gp.axes[3]) > 0.14 ? gp.axes[3] : 0;

      if (source.handedness === 'left') {
        camera.getWorldDirection(forward);
        forward.normalize();
        right.crossVectors(forward, up).normalize();

        const moveSpeed = speedMultiplier * dt;
        rig.position.addScaledVector(forward, -axisY * moveSpeed);
        rig.position.addScaledVector(right, axisX * moveSpeed);
      } else if (source.handedness === 'right') {
        // Snap-turn comfort rotation
        if (Math.abs(axisX) > 0.65 && snapCooldown <= 0) {
          rig.rotation.y -= Math.sign(axisX) * (Math.PI / 6);
          snapCooldown = 0.28;
        }
        // Vertical lift/drop
        if (axisY !== 0) {
          rig.position.y -= axisY * speedMultiplier * 0.7 * dt;
        }
      }
    }
  };

  return {
    rig,
    button,
    isPresenting,
    update,
    setRigPosition(x: number, y: number, z: number) {
      rig.position.set(x, y, z);
    },
  };
}
