import * as THREE from 'three';

export interface VrMenuCallbacks {
  onToggleFlight: () => void;
  onTogglePause: () => void;
  onNextChapter: () => void;
  onToggleAudio: () => void;
  onToggleOrbits: () => void;
}

export interface VrMenuState {
  flightActive: boolean;
  flightPaused: boolean;
  audioEnabled: boolean;
  orbitsVisible: boolean;
}

interface ButtonEntry {
  id: string;
  mesh: THREE.Mesh;
  baseColor: string;
  hoverColor: string;
  action: () => void;
  redraw: (state: VrMenuState, hovered: boolean) => void;
}

export interface VrMenuHandle {
  group: THREE.Group;
  setVisible: (visible: boolean) => void;
  isVisible: () => boolean;
  syncState: (state: VrMenuState) => void;
  updateHover: (controllers: THREE.Object3D[]) => void;
  handleSelect: (controller: THREE.Object3D) => boolean;
}

function makeButtonTexture(label: string, bgHex: string, borderHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = bgHex;
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 38px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Compact 3D VR control panel rendered inside WebXR (since HTML HUD is invisible in stereo VR).
 * Point either controller laser ray at a button and pull the Trigger to click.
 */
export function createVrMenu(callbacks: VrMenuCallbacks): VrMenuHandle {
  const group = new THREE.Group();
  group.visible = false;

  // Slightly below eye level, 1.35m in front so it's easy to reach without blocking the view
  group.position.set(0, -0.34, -1.35);
  group.rotation.x = -0.22;

  // Translucent dark glass backing panel
  const panelBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.48),
    new THREE.MeshBasicMaterial({
      color: '#060a16',
      transparent: true,
      opacity: 0.72,
      depthTest: false,
      side: THREE.DoubleSide,
    }),
  );
  panelBg.renderOrder = 998;
  group.add(panelBg);

  const buttons: ButtonEntry[] = [];
  let currentState: VrMenuState = {
    flightActive: false,
    flightPaused: false,
    audioEnabled: true,
    orbitsVisible: true,
  };
  let hoveredId: string | null = null;

  const addButton = (
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    baseColor: string,
    hoverColor: string,
    labelFn: (s: VrMenuState) => string,
    action: () => void,
  ) => {
    const tex = makeButtonTexture(labelFn(currentState), baseColor, 'rgba(148,163,184,0.65)');
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, 0.008);
    mesh.renderOrder = 999;
    group.add(mesh);

    const redraw = (state: VrMenuState, hovered: boolean) => {
      const oldMap = mat.map;
      mat.map = makeButtonTexture(
        labelFn(state),
        hovered ? hoverColor : baseColor,
        hovered ? '#bae6fd' : 'rgba(148,163,184,0.65)',
      );
      mat.needsUpdate = true;
      oldMap?.dispose();
    };

    buttons.push({ id, mesh, baseColor, hoverColor, action, redraw });
  };

  // Row 1: Primary flight toggle + Hide
  addButton(
    'flight',
    -0.14,
    0.135,
    0.52,
    0.115,
    'rgba(59,130,246,0.82)',
    'rgba(96,165,250,0.95)',
    (s) => (s.flightActive ? 'Exit Flight' : '✦ Start Flight'),
    callbacks.onToggleFlight,
  );
  addButton(
    'hide',
    0.29,
    0.135,
    0.26,
    0.115,
    'rgba(30,41,59,0.88)',
    'rgba(71,85,105,0.95)',
    () => 'Hide Menu',
    () => {
      group.visible = false;
    },
  );

  // Row 2: Pause + Next Chapter
  addButton(
    'pause',
    -0.21,
    0.0,
    0.38,
    0.11,
    'rgba(30,41,59,0.88)',
    'rgba(59,130,246,0.88)',
    (s) => (s.flightPaused ? 'Resume' : 'Pause'),
    callbacks.onTogglePause,
  );
  addButton(
    'next',
    0.21,
    0.0,
    0.38,
    0.11,
    'rgba(30,41,59,0.88)',
    'rgba(59,130,246,0.88)',
    () => 'Next ›',
    callbacks.onNextChapter,
  );

  // Row 3: Sound + Orbits
  addButton(
    'audio',
    -0.21,
    -0.135,
    0.38,
    0.11,
    'rgba(30,41,59,0.88)',
    'rgba(139,92,246,0.88)',
    (s) => (s.audioEnabled ? 'Sound: On' : 'Sound: Off'),
    callbacks.onToggleAudio,
  );
  addButton(
    'orbits',
    0.21,
    -0.135,
    0.38,
    0.11,
    'rgba(30,41,59,0.88)',
    'rgba(59,130,246,0.88)',
    (s) => (s.orbitsVisible ? 'Orbits: On' : 'Orbits: Off'),
    callbacks.onToggleOrbits,
  );

  const raycaster = new THREE.Raycaster();
  const tempMatrix = new THREE.Matrix4();
  const meshes = buttons.map((b) => b.mesh);

  const raycastFromController = (controller: THREE.Object3D): ButtonEntry | null => {
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const hitMesh = hits[0].object;
    return buttons.find((b) => b.mesh === hitMesh) ?? null;
  };

  return {
    group,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    isVisible() {
      return group.visible;
    },
    syncState(state: VrMenuState) {
      currentState = { ...state };
      for (const b of buttons) {
        b.redraw(currentState, hoveredId === b.id);
      }
    },
    updateHover(controllers: THREE.Object3D[]) {
      if (!group.visible) return;
      let nextHover: string | null = null;
      for (const c of controllers) {
        const hit = raycastFromController(c);
        if (hit) {
          nextHover = hit.id;
          break;
        }
      }
      if (nextHover !== hoveredId) {
        const prev = hoveredId;
        hoveredId = nextHover;
        for (const b of buttons) {
          if (b.id === prev || b.id === hoveredId) {
            b.redraw(currentState, b.id === hoveredId);
          }
        }
      }
    },
    handleSelect(controller: THREE.Object3D): boolean {
      if (!group.visible) return false;
      const hit = raycastFromController(controller);
      if (!hit) return false;
      hit.action();
      return true;
    },
  };
}
