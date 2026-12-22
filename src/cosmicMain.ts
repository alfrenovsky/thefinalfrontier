import * as THREE from 'three';
import './styles.css';
import { createCosmicDriftScene } from './scene/cosmicDriftScene';
import { CosmicDriftFlight } from './controls/cosmicDriftFlight';
import { createXRControls } from './controls/xrControls';
import { AmbientAudio } from './audio/ambientAudio';

const app = document.getElementById('app')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#050412');

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 4000);
const xr = createXRControls(renderer, camera, scene);
app.appendChild(xr.button);

const cosmic = createCosmicDriftScene();
scene.add(cosmic.root);

// Soft directional + ambient light so 3D tumbling ring rocks catch sunlight & depth
const keyLight = new THREE.DirectionalLight('#fff4e0', 1.85);
keyLight.position.set(160, 90, 140);
scene.add(keyLight, new THREE.AmbientLight('#8aa0bf', 0.55));

const flight = new CosmicDriftFlight(cosmic.stops);
const ambientAudio = new AmbientAudio();

// Minimal floating bar + soft chapter whisper (desktop only; VR stays completely menu-free)
const bar = document.createElement('div');
bar.className = 'flight-bar';
bar.innerHTML = `
  <span class="flight-now" id="cosmic-now">${cosmic.stops[0].title}</span>
  <button id="btn-cosmic-pause" class="small">Pause</button>
  <button id="btn-cosmic-next" class="small">Next ›</button>
  <select id="cosmic-pace" title="Drift speed">
    <option value="0.6">Slow</option>
    <option value="1" selected>Normal</option>
    <option value="1.6">Fast</option>
  </select>
  <button id="btn-cosmic-audio" class="small">Sound: Off</button>
  <button id="btn-cosmic-breath" class="small">Breath: Off</button>
  <a href="../" class="small" style="color:#bfdbfe;text-decoration:none;padding:3px 8px;border:1px solid rgba(148,163,184,0.3);border-radius:5px;">Solar System</a>
`;

const whisper = document.createElement('div');
whisper.className = 'chapter-whisper';
whisper.innerHTML = `<div class="whisper-title"></div><div class="whisper-sub"></div>`;

const breathRing = document.createElement('div');
breathRing.className = 'breath-ring hidden';

app.append(bar, whisper, breathRing);

const nowEl = bar.querySelector('#cosmic-now') as HTMLSpanElement;
const btnPause = bar.querySelector('#btn-cosmic-pause') as HTMLButtonElement;
const btnNext = bar.querySelector('#btn-cosmic-next') as HTMLButtonElement;
const paceSelect = bar.querySelector('#cosmic-pace') as HTMLSelectElement;
const btnAudio = bar.querySelector('#btn-cosmic-audio') as HTMLButtonElement;
const btnBreath = bar.querySelector('#btn-cosmic-breath') as HTMLButtonElement;
const whisperTitle = whisper.querySelector('.whisper-title') as HTMLDivElement;
const whisperSub = whisper.querySelector('.whisper-sub') as HTMLDivElement;

let whisperTimer = 0;
let audioOn = false;
let breathOn = false;

const showWhisper = (title: string, subtitle: string) => {
  nowEl.textContent = title;
  whisperTitle.textContent = title;
  whisperSub.textContent = subtitle;
  whisper.classList.add('visible');
  window.clearTimeout(whisperTimer);
  whisperTimer = window.setTimeout(() => whisper.classList.remove('visible'), 4800);
};

showWhisper(cosmic.stops[0].title, cosmic.stops[0].subtitle);

btnPause.addEventListener('click', () => {
  const paused = flight.togglePause();
  btnPause.textContent = paused ? 'Resume' : 'Pause';
  btnPause.blur();
});

const goNext = () => {
  const stop = flight.nextStop();
  if (audioOn) ambientAudio.playChime(flight.getStopIndex());
  showWhisper(stop.title, stop.subtitle);
};

btnNext.addEventListener('click', () => {
  goNext();
  btnNext.blur();
});

paceSelect.addEventListener('change', () => {
  flight.setSpeed(parseFloat(paceSelect.value));
  paceSelect.blur();
});

btnAudio.addEventListener('click', () => {
  audioOn = !audioOn;
  if (audioOn) {
    ambientAudio.start();
    ambientAudio.playChime(flight.getStopIndex());
  } else {
    ambientAudio.setEnabled(false);
  }
  btnAudio.textContent = audioOn ? 'Sound: On' : 'Sound: Off';
  btnAudio.blur();
});

btnBreath.addEventListener('click', () => {
  breathOn = !breathOn;
  breathRing.classList.toggle('hidden', !breathOn);
  btnBreath.textContent = breathOn ? 'Breath: On' : 'Breath: Off';
  btnBreath.blur();
});

// Pure VR: index trigger advances straight to the next colorful stop
xr.onSelect(() => {
  if (!xr.isPresenting()) return;
  goNext();
});

xr.onSessionChange({
  onStart: () => {
    bar.classList.add('hidden');
  },
  onEnd: () => {
    bar.classList.remove('hidden');
    xr.setRigPosition(0, 0, 0);
    xr.rig.rotation.set(0, 0, 0);
  },
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const worldCamPos = new THREE.Vector3();
const worldCamQuat = new THREE.Quaternion();
const xrLookMatrix = new THREE.Matrix4();
const xrBaseQuat = new THREE.Quaternion();
const xrRollQuat = new THREE.Quaternion();
const xrToTarget = new THREE.Vector3();
const xrUp = new THREE.Vector3(0, 1, 0);
let rollAngle = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const sample = flight.update(dt);

  if (sample.stopChanged) {
    if (audioOn) ambientAudio.playChime(sample.stopIndex);
    showWhisper(sample.stop.title, sample.stop.subtitle);
  }

  // Gentle slow horizon roll (1 turn per 28s) keeping the active nebula/world pinned dead-center
  if (!flight.paused) {
    rollAngle += ((Math.PI * 2) / 28) * dt;
  }

  if (xr.isPresenting()) {
    xr.setRigPosition(sample.position.x, sample.position.y, sample.position.z);
    xrToTarget.subVectors(sample.lookAt, sample.position);
    if (xrToTarget.lengthSq() > 1e-8) {
      xrLookMatrix.lookAt(sample.position, sample.lookAt, xrUp);
      xrBaseQuat.setFromRotationMatrix(xrLookMatrix);
      xrRollQuat.setFromAxisAngle(xrToTarget.normalize(), rollAngle);
      xr.rig.quaternion.copy(xrRollQuat).multiply(xrBaseQuat);
    }
  } else {
    xr.setRigPosition(0, 0, 0);
    xr.rig.rotation.set(0, 0, 0);
    camera.position.copy(sample.position);
    camera.lookAt(sample.lookAt);
    camera.rotateZ(rollAngle);
  }

  camera.getWorldPosition(worldCamPos);
  camera.getWorldQuaternion(worldCamQuat);
  cosmic.update(clock.elapsedTime, dt, worldCamPos, worldCamQuat);
  renderer.render(scene, camera);
});
