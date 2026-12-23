import * as THREE from 'three';
import { RACE_MODES, modeDetail, type RaceMode } from '../modes/config.ts';
import { CIRCUITS, type CircuitDef } from '../track/circuits.ts';
import { consumeSession, saveSetting } from '../storage.ts';
import { element as $, markOption } from './dom.ts';

function routeCurve(points: CircuitDef['points']) {
  return new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    true,
    'catmullrom',
    0.5,
  );
}

function routeMap(curve: THREE.CatmullRomCurve3) {
  const pts = curve.getPoints(320);
  const box = new THREE.Box3().setFromPoints(pts);
  const width = box.max.x - box.min.x,
    height = box.max.z - box.min.z;
  const scale = Math.min(142 / width, 78 / height);
  const line = pts.map((p) =>
    [80 + (p.x - box.min.x - width / 2) * scale, 46 + (p.z - box.min.z - height / 2) * scale].map(
      (n) => n.toFixed(1),
    ),
  );
  return `<svg viewBox="0 0 160 92" aria-hidden="true"><polyline points="${line.join(' ')}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="3.2"/><circle cx="${line[0][0]}" cy="${line[0][1]}" r="5" fill="#fff" stroke="#17181b" stroke-width="2"/></svg>`;
}

export function createRaceSetup(
  circuit: CircuitDef,
  initial: RaceMode,
  saveGarage: () => void,
  onChange: (mode: RaceMode) => void,
) {
  const events = $<HTMLDialogElement>('events');
  let chosen = false;
  const stuntLayout = initial.id === 'stunt';
  const circuitName = {
    alpine: 'Alpine',
    city: 'Old Town',
    pass: 'Glacier Pass',
    rally: 'Ridge Rally',
  }[circuit.theme];

  function showMode(mode: RaceMode) {
    document
      .querySelectorAll<HTMLButtonElement>('[data-race-mode]')
      .forEach((button) => markOption(button, button.dataset.raceMode === mode.id));
    $('event-title').textContent = mode.title.replace('Alpine', circuitName);
    $('event-copy').textContent = mode.description;
    $('event-laps').textContent = modeDetail(mode);
    $('event-badge').textContent = mode.label;
    onChange(mode);
  }

  // Stunt ramps are part of the world geometry, so switching layouts requires a reload.
  function navigate(track: string, mode?: string) {
    saveGarage();
    saveSetting('drive-event', '1', 'sessionStorage');
    const url = new URL(location.href);
    url.searchParams.set('track', track);
    if (mode) url.searchParams.set('mode', mode);
    else {
      saveSetting('m-drive-circuit', track);
      url.searchParams.delete('mode');
    }
    location.href = url.toString();
  }

  document
    .querySelectorAll<HTMLButtonElement>('[data-events]')
    .forEach((b) => (b.onclick = () => events.showModal()));
  $('help').onclick = () => $<HTMLDialogElement>('instructions').showModal();

  for (const d of document.querySelectorAll<HTMLDialogElement>('dialog.sheet'))
    d.onclick = (e) => {
      if (e.target === d) d.close();
    };

  if (consumeSession('drive-event') === '1') events.showModal();
  for (const option of CIRCUITS) {
    const button = document.createElement('button');
    button.dataset.circuit = option.id;
    button.title = option.tagline;
    markOption(button, option.id === circuit.id);
    const curve = routeCurve(option.points);
    curve.arcLengthDivisions = 4000;
    const map = routeMap(curve);
    if (option.id === circuit.id) $('mini-route').innerHTML = map;
    button.innerHTML = `${map}<b>${option.name}</b><span>${(curve.getLength() / 1000).toFixed(2)} km</span>`;
    button.onclick = () => {
      if (option.id !== circuit.id) navigate(option.id);
    };
    $('circuits').append(button);
  }
  $('circuit-tagline').textContent = circuit.tagline;
  document
    .querySelectorAll('.circuit-name')
    .forEach((el) => (el.textContent = circuit.name.toUpperCase()));
  $('intro-title').textContent = `${circuit.name.toUpperCase()} GRAND PRIX`;
  if (circuit.theme !== 'alpine') $('race-modes').style.gridTemplateColumns = 'repeat(2,1fr)';
  for (const option of RACE_MODES) {
    if (circuit.theme !== 'alpine' && option.id === 'stunt') continue;
    const button = document.createElement('button');
    button.dataset.raceMode = option.id;
    button.innerHTML = `<b>${option.label}</b><span>${modeDetail(option)}</span>`;
    button.onclick = () => {
      if ((option.id === 'stunt') !== stuntLayout) return navigate(circuit.id, option.id);
      chosen = true;
      showMode(option);
    };
    $('race-modes').append(button);
  }
  showMode(initial);

  return {
    restore(id: unknown) {
      if (chosen || stuntLayout || new URLSearchParams(location.search).has('mode')) return;
      const saved = RACE_MODES.find((mode) => mode.id === id && mode.id !== 'stunt');
      if (saved) showMode(saved);
    },
  };
}
