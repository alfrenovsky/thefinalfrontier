import { ScaleMode } from '../core/scaleManager';
import { FlightChapter } from '../controls/meditationFlight';

export interface HudCallbacks {
  onSelectTarget: (targetId: string) => void;
  onToggleScaleMode: (mode: ScaleMode) => void;
  onToggleTrueScale: (enabled: boolean) => void;
  onToggleOrbits: (visible: boolean) => void;
  onTimeSpeedChange: (daysPerSec: number) => void;
  onResetDate: () => void;
  onStartFlight: () => void;
  onStopFlight: () => void;
  onTogglePauseFlight: () => boolean;
  onNextChapter: () => void;
  onFlightSpeedChange: (speed: number) => void;
  onToggleAudio: (enabled: boolean) => void;
}

export interface HudHandle {
  updateStatus(opts: {
    date: Date;
    scaleMode: ScaleMode;
    distanceLabel: string;
    starSource: string;
  }): void;
  setFlightActive(active: boolean, chapter?: FlightChapter): void;
  showChapterWhisper(chapter: FlightChapter): void;
  setAudioState(enabled: boolean): void;
}

const TARGET_OPTIONS = [
  { id: 'overview', label: 'Solar System' },
  { id: 'sun', label: 'Sun (Sol)' },
  { id: 'mercury', label: 'Mercury' },
  { id: 'venus', label: 'Venus' },
  { id: 'earth', label: 'Earth' },
  { id: 'iss', label: '🛰 ISS (Space Station)' },
  { id: 'mars', label: 'Mars' },
  { id: 'jupiter', label: 'Jupiter' },
  { id: 'saturn', label: 'Saturn' },
  { id: 'uranus', label: 'Uranus' },
  { id: 'neptune', label: 'Neptune' },
  { id: 'local_stars', label: 'Local Stars (15 ly)' },
  { id: 'orion_nebula', label: '✦ Orion Nebula (M42)' },
  { id: 'carina_nebula', label: '✦ Carina Nebula' },
  { id: 'eagle_nebula', label: '✦ Eagle Nebula (M16)' },
  { id: 'rosette_nebula', label: '✦ Rosette Nebula' },
  { id: 'crab_nebula', label: '✦ Crab Nebula (M1)' },
  { id: 'ring_nebula', label: '✦ Ring Nebula (M57)' },
  { id: 'andromeda', label: '✦ Andromeda Galaxy (M31)' },
  { id: 'Alpha Centauri', label: '★ Alpha Centauri' },
  { id: 'Sirius', label: '★ Sirius' },
  { id: 'Vega', label: '★ Vega' },
  { id: 'Polaris', label: '★ Polaris' },
  { id: 'Betelgeuse', label: '★ Betelgeuse' },
];

export function createHud(container: HTMLElement, callbacks: HudCallbacks): HudHandle {
  const panel = document.createElement('div');
  panel.className = 'hud-panel';
  panel.innerHTML = `
    <div class="hud-header">
      <h1>Space &amp; Star VR</h1>
      <span class="hud-badge" id="hud-mode">SOLAR</span>
    </div>

    <div class="hud-row">
      <button id="btn-flight-start" class="flight-cta">✦ Start Flight</button>
    </div>

    <div class="hud-row">
      <a href="./cosmic/" class="small" style="display:block;width:100%;text-align:center;color:#e9d5ff;text-decoration:none;padding:6px 8px;border:1px solid rgba(192,132,252,0.4);border-radius:7px;background:rgba(88,28,135,0.28);">✦ Cosmic Drift (/cosmic)</a>
    </div>

    <div class="hud-row">
      <label for="hud-target">Go To</label>
      <select id="hud-target">
        ${TARGET_OPTIONS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('')}
      </select>
    </div>

    <div class="hud-row hud-buttons">
      <button id="btn-solar" class="active">Solar System</button>
      <button id="btn-stars">Interstellar</button>
    </div>

    <div class="hud-row">
      <label for="hud-speed">Time Warp</label>
      <select id="hud-speed">
        <option value="0">Paused</option>
        <option value="0.00001157" selected>Real-time (1×)</option>
        <option value="0.04167">1 hr / sec</option>
        <option value="1">1 day / sec</option>
        <option value="7">1 week / sec</option>
        <option value="30">1 month / sec</option>
      </select>
    </div>

    <div class="hud-row hud-toggles">
      <label><input type="checkbox" id="chk-orbits" checked /> Orbits</label>
      <label><input type="checkbox" id="chk-true-scale" /> True Scale</label>
      <button id="btn-now" class="small">Now</button>
    </div>

    <div class="hud-meta">
      <div><strong>Date:</strong> <span id="hud-date">--</span></div>
      <div><strong>Range:</strong> <span id="hud-dist">--</span></div>
      <div class="hud-source" id="hud-source">Loading catalog…</div>
      <div class="hud-source">RMB: Orbit · MMB/Ctrl+RMB: Pan · Scroll: Zoom · F: Fit</div>
    </div>
  `;

  // Compact floating bar shown during Meditation Flight
  const flightBar = document.createElement('div');
  flightBar.className = 'flight-bar hidden';
  flightBar.innerHTML = `
    <span class="flight-now" id="flight-now">Earth</span>
    <button id="btn-flight-pause" class="small">Pause</button>
    <button id="btn-flight-next" class="small">Next ›</button>
    <select id="flight-pace" title="Flight speed">
      <option value="0.5">0.5×</option>
      <option value="1" selected>1×</option>
      <option value="1.5">1.5×</option>
    </select>
    <button id="btn-flight-audio" class="small">Sound: On</button>
    <button id="btn-flight-breath" class="small">Breath: Off</button>
    <button id="btn-flight-exit" class="small exit">Exit</button>
  `;

  // Soft chapter whisper top-center
  const whisper = document.createElement('div');
  whisper.className = 'chapter-whisper';
  whisper.innerHTML = `<div class="whisper-title"></div><div class="whisper-sub"></div>`;

  // Optional breathing pulse ring overlay
  const breathRing = document.createElement('div');
  breathRing.className = 'breath-ring hidden';

  container.append(panel, flightBar, whisper, breathRing);

  const targetSelect = panel.querySelector('#hud-target') as HTMLSelectElement;
  const speedSelect = panel.querySelector('#hud-speed') as HTMLSelectElement;
  const btnSolar = panel.querySelector('#btn-solar') as HTMLButtonElement;
  const btnStars = panel.querySelector('#btn-stars') as HTMLButtonElement;
  const chkOrbits = panel.querySelector('#chk-orbits') as HTMLInputElement;
  const chkTrueScale = panel.querySelector('#chk-true-scale') as HTMLInputElement;
  const btnNow = panel.querySelector('#btn-now') as HTMLButtonElement;
  const btnStartFlight = panel.querySelector('#btn-flight-start') as HTMLButtonElement;

  const flightNowEl = flightBar.querySelector('#flight-now') as HTMLSpanElement;
  const btnPause = flightBar.querySelector('#btn-flight-pause') as HTMLButtonElement;
  const btnNext = flightBar.querySelector('#btn-flight-next') as HTMLButtonElement;
  const paceSelect = flightBar.querySelector('#flight-pace') as HTMLSelectElement;
  const btnAudio = flightBar.querySelector('#btn-flight-audio') as HTMLButtonElement;
  const btnBreath = flightBar.querySelector('#btn-flight-breath') as HTMLButtonElement;
  const btnExit = flightBar.querySelector('#btn-flight-exit') as HTMLButtonElement;

  const whisperTitle = whisper.querySelector('.whisper-title') as HTMLDivElement;
  const whisperSub = whisper.querySelector('.whisper-sub') as HTMLDivElement;

  const modeBadge = panel.querySelector('#hud-mode') as HTMLSpanElement;
  const dateEl = panel.querySelector('#hud-date') as HTMLSpanElement;
  const distEl = panel.querySelector('#hud-dist') as HTMLSpanElement;
  const sourceEl = panel.querySelector('#hud-source') as HTMLDivElement;

  let audioOn = true;
  let breathOn = false;
  let whisperTimer = 0;

  const showChapterWhisper = (chapter: FlightChapter) => {
    flightNowEl.textContent = chapter.title;
    whisperTitle.textContent = chapter.title;
    whisperSub.textContent = chapter.subtitle;
    whisper.classList.add('visible');
    window.clearTimeout(whisperTimer);
    whisperTimer = window.setTimeout(() => {
      whisper.classList.remove('visible');
    }, 5200);
  };

  btnStartFlight.addEventListener('click', () => {
    btnStartFlight.blur();
    callbacks.onStartFlight();
  });

  btnPause.addEventListener('click', () => {
    const paused = callbacks.onTogglePauseFlight();
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    btnPause.blur();
  });

  btnNext.addEventListener('click', () => {
    callbacks.onNextChapter();
    btnNext.blur();
  });

  paceSelect.addEventListener('change', () => {
    callbacks.onFlightSpeedChange(parseFloat(paceSelect.value));
    paceSelect.blur();
  });

  btnAudio.addEventListener('click', () => {
    audioOn = !audioOn;
    btnAudio.textContent = audioOn ? 'Sound: On' : 'Sound: Off';
    callbacks.onToggleAudio(audioOn);
    btnAudio.blur();
  });

  btnBreath.addEventListener('click', () => {
    breathOn = !breathOn;
    btnBreath.textContent = breathOn ? 'Breath: On' : 'Breath: Off';
    breathRing.classList.toggle('hidden', !breathOn);
    btnBreath.blur();
  });

  btnExit.addEventListener('click', () => {
    btnExit.blur();
    callbacks.onStopFlight();
  });

  targetSelect.addEventListener('change', () => {
    callbacks.onSelectTarget(targetSelect.value);
    targetSelect.blur();
  });

  btnSolar.addEventListener('click', () => {
    callbacks.onToggleScaleMode('solar');
    btnSolar.blur();
  });
  btnStars.addEventListener('click', () => {
    callbacks.onToggleScaleMode('interstellar');
    btnStars.blur();
  });

  speedSelect.addEventListener('change', () => {
    callbacks.onTimeSpeedChange(parseFloat(speedSelect.value));
    speedSelect.blur();
  });

  chkOrbits.addEventListener('change', () => {
    callbacks.onToggleOrbits(chkOrbits.checked);
  });

  chkTrueScale.addEventListener('change', () => {
    callbacks.onToggleTrueScale(chkTrueScale.checked);
  });

  btnNow.addEventListener('click', () => {
    callbacks.onResetDate();
  });

  return {
    updateStatus({ date, scaleMode, distanceLabel, starSource }) {
      dateEl.textContent = date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      distEl.textContent = distanceLabel;
      sourceEl.textContent = starSource;
      modeBadge.textContent = scaleMode === 'solar' ? 'SOLAR' : 'STARS (3D)';
      btnSolar.classList.toggle('active', scaleMode === 'solar');
      btnStars.classList.toggle('active', scaleMode === 'interstellar');
    },
    setFlightActive(active, chapter) {
      panel.classList.toggle('hidden', active);
      flightBar.classList.toggle('hidden', !active);
      btnPause.textContent = 'Pause';
      if (!active) {
        whisper.classList.remove('visible');
        breathRing.classList.add('hidden');
        breathOn = false;
        btnBreath.textContent = 'Breath: Off';
      } else if (chapter) {
        showChapterWhisper(chapter);
      }
    },
    showChapterWhisper,
    setAudioState(enabled) {
      audioOn = enabled;
      btnAudio.textContent = enabled ? 'Sound: On' : 'Sound: Off';
    },
  };
}
