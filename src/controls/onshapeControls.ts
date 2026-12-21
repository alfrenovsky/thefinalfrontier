import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface OnshapeControlsOptions {
  onZoomToFit?: () => void;
}

/**
 * Configures OrbitControls to match Onshape mouse navigation:
 * - Right-click drag (RMB): Rotate / Orbit
 * - Middle-click drag (MMB) or Ctrl + RMB drag: Pan
 * - Mouse Wheel / Scroll: Guaranteed exponential zoom in / out
 * - Left-click drag: Also orbits (convenient on trackpads)
 * - F key: Zoom to Fit / reset view
 */
export function applyOnshapeMouse(
  controls: OrbitControls,
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  options: OnshapeControlsOptions = {},
): () => void {
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  // Handle wheel zoom directly below so scrolling can never fight damping or browser defaults
  controls.enableZoom = false;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.85;
  controls.panSpeed = 0.95;

  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.ROTATE,
  };

  const offset = new THREE.Vector3();

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
      controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    }
    if (e.button === 2 && (e.ctrlKey || e.metaKey)) {
      controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    } else if (e.button === 2) {
      controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) {
      controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    }
  };

  const onAuxClick = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();

    offset.subVectors(camera.position, controls.target);
    const currentDist = offset.length();
    if (currentDist < 1e-6) return;

    // Smooth exponential zoom works equally well at ISS (0.08) and outer Solar System (300+)
    const clampedDelta = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 160);
    const zoomFactor = Math.exp(clampedDelta * 0.0024);
    const nextDist = Math.max(
      controls.minDistance,
      Math.min(controls.maxDistance, currentDist * zoomFactor),
    );

    offset.setLength(nextDist);
    camera.position.copy(controls.target).add(offset);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    if (e.key === 'f' || e.key === 'F') {
      options.onZoomToFit?.();
    }
  };

  domElement.addEventListener('contextmenu', onContextMenu);
  domElement.addEventListener('mousedown', onMouseDown, { capture: true });
  domElement.addEventListener('auxclick', onAuxClick);
  domElement.addEventListener('wheel', onWheel, { passive: false, capture: true });
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('keydown', onKeyDown);

  return () => {
    domElement.removeEventListener('contextmenu', onContextMenu);
    domElement.removeEventListener('mousedown', onMouseDown, { capture: true });
    domElement.removeEventListener('auxclick', onAuxClick);
    domElement.removeEventListener('wheel', onWheel, { capture: true });
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('keydown', onKeyDown);
  };
}
