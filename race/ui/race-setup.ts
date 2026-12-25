import { createTour, stars } from '../modes/tour.ts';
import type { GhostLap } from '../modes/time-trial.ts';
import { formatTime } from '../vehicle/state.ts';
import { icon, mountIcons } from './icons.ts';

import * as THREE from 'three';
import { RACE_MODES, modeDetail, type RaceMode } from '../modes/config.ts';
import { CIRCUITS, type CircuitDef } from '../track/circuits.ts';
import { saveSetting } from '../storage.ts';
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

const surfaces = {
  alpine: ['sun', 'Dry asphalt'],
  city: ['sun', 'Street'],
  pass: ['snow', 'Wet asphalt'],
  rally: ['hill', 'Mixed gravel'],
} as const;

export function createRaceSetup(
  initial: CircuitDef,
  format: RaceMode,
  onChange: (track: CircuitDef, mode: RaceMode) => void,
  openGarage: (open: boolean) => void,
  timeTrials: { build(): string; lap(id: string, length: number): GhostLap | undefined },
) {
  mountIcons();
  const tour = createTour(CIRCUITS.map((option) => option.id));
  const events = $<HTMLDialogElement>('events');
  const records = $<HTMLDialogElement>('records');
  const settings = $<HTMLDialogElement>('settings');
  const hub = $('race-hub');
  const workshop = $('workshop');
  // The stunt variant includes the ramp objects. Cards use the base layout.
  let current = CIRCUITS.find((def) => def.id === initial.id) ?? CIRCUITS[0];
  let mode = format;
  function panel(edit: boolean) {
    hub.hidden = edit;
    workshop.hidden = !edit;
    document.body.classList.toggle('in-workshop', edit);
    $('garage-tab').setAttribute('aria-current', edit ? 'page' : 'false');
    $('drive-tab').setAttribute('aria-current', edit ? 'false' : 'page');
    openGarage(edit);
    if (edit)
      document
        .querySelector<HTMLElement>('#car-models .active')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  $('garage-tab').onclick = $('car-edit').onclick = () => panel(true);
  $('to-grid').onclick = $('drive-tab').onclick = $('home').onclick = () => panel(false);
  $('route').onclick = () => events.showModal();
  const solo = RACE_MODES.find((option) => option.id === 'trial')!;
  let trialStats = false;
  function showStats(trial: boolean) {
    trialStats = trial;
    records.classList.toggle('trial-stats', trial);
    markOption($('tour-stats'), !trial);
    markOption($('trial-stats'), trial);
    $('tour-head').hidden = $('tour-description').hidden = $('stunt-record').hidden = trial;
    $('trial-head').hidden = $('trial-description').hidden = !trial;
    if (trial) {
      $('trial-description').textContent =
        timeTrials.build() + ' · Pick a circuit to challenge your best lap in this setup.';
    }
    renderRecords();
  }
  $('tour-stats').onclick = () => showStats(false);
  $('trial-stats').onclick = () => showStats(true);
  $('records-tab').onclick = $('trophy').onclick = () => {
    showStats(mode.id === 'trial');
    records.showModal();
  };
  $('settings-button').onclick = () => settings.showModal();
  $('settings-help').onclick = $('help').onclick = () => {
    settings.close();
    $<HTMLDialogElement>('instructions').showModal();
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog.sheet'))
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close();
    };

  const entries = CIRCUITS.map((option, index) => {
    const curve = routeCurve(option.points);
    curve.arcLengthDivisions = 4000;
    const length = curve.getLength();
    const distance = (length / 1000).toFixed(2) + ' km';
    const map = routeMap(curve);
    const button = document.createElement('button');
    button.dataset.circuit = option.id;
    button.title = option.tagline;
    button.style.setProperty('--art', `url(/venues/${option.theme}.webp)`);
    button.innerHTML = `<span class="event-id">0${index + 1}</span><span class="route-shape">${map}</span><span class="venue-title">${option.name}</span><span class="venue-length">${distance}</span><span class="event-stars"></span>`;
    button.onclick = () => choose(option, mode);
    $('circuits').append(button);
    const history = document.createElement('button');
    history.onclick = () => {
      records.close();
      panel(false);
      choose(option, trialStats ? solo : mode.id === 'gp' ? mode : RACE_MODES[0]);
    };
    $('record-rows').append(history);
    return { option, button, history, map, distance, length };
  });
  function renderRecords() {
    for (const { option, button, history, length } of entries) {
      const best = tour.record(option.id);
      const count = stars(best?.position);
      const rating = Array.from(
        { length: 3 },
        (_, i) => `<i class="${i < count ? 'won' : ''}">${icon('star')}</i>`,
      ).join('');
      button.querySelector('.event-stars')!.innerHTML = count ? rating : '';
      button.setAttribute('aria-label', `${option.name}, ${count} of 3 stars`);
      if (trialStats) {
        const lap = timeTrials.lap(option.id, length);
        history.innerHTML = `<b>${option.name}</b><span class="${lap ? 'available' : ''}">${lap ? 'Ready' : 'Set a lap'}</span><span>${lap ? formatTime(lap.duration) : '—'}</span>${icon('right')}`;
      } else {
        history.innerHTML = `<b>${option.name}</b><span class="rating">${rating}</span><span>${count ? 'P' + best.position : '—'}</span><span>${best?.lap ? formatTime(best.lap) : '—'}</span>${icon('right')}`;
      }
    }
    $('stars-total').textContent = tour.stars() + ' / 12';
    const score = tour.record('alpine')?.score;
    $('stunt-record').textContent =
      'Stunt Run  ·  ' + (score ? score.toLocaleString() + ' pts' : 'No score yet');
  }

  function choose(option: CircuitDef, requested: RaceMode, updateUrl = true) {
    current = option;
    mode = requested.id === 'stunt' && option.theme !== 'alpine' ? RACE_MODES[0] : requested;
    const index = CIRCUITS.indexOf(option);
    const { distance, map, button } = entries[index];
    entries.forEach((entry) => markOption(entry.button, entry.button === button));
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('track', option.id);
      url.searchParams.set('mode', mode.id);
      history.replaceState(history.state, '', url);
      saveSetting('m-drive-circuit', option.id);
      button.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    $('loading-map').innerHTML = map;
    $('track-length').textContent = distance;
    $('event-badge').textContent = mode.label;
    $('event-laps').textContent = modeDetail(mode).toLowerCase();
    $('round').textContent = '0' + (index + 1) + ' / 04';
    const [symbol, surface] = surfaces[option.theme];
    $('weather').innerHTML = icon(symbol);
    $('surface').textContent = surface;
    $('circuit-tagline').textContent = option.tagline;
    document.querySelectorAll('.circuit-name').forEach((el) => (el.textContent = option.name));
    $('race-modes').replaceChildren();
    for (const pick of RACE_MODES) {
      if (pick.id === 'stunt' && option.theme !== 'alpine') continue;
      const action = document.createElement('button');
      action.dataset.raceMode = pick.id;
      markOption(action, mode.id === pick.id);
      action.innerHTML = `<b>${pick.label}</b><span>${pick.description}</span>${icon('check')}`;
      action.onclick = () => {
        choose(current, pick);
        $<HTMLButtonElement>(`mode-${pick.id}`).focus();
      };
      action.id = 'mode-' + pick.id;
      $('race-modes').append(action);
    }
    onChange(current, mode);
  }
  choose(current, format, false);
  entries[CIRCUITS.indexOf(current)].button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  renderRecords();
  return {
    get circuit() {
      return current;
    },
    get editing() {
      return !workshop.hidden;
    },
    closeGarage: () => panel(false),
    cycle(direction: number) {
      const index = CIRCUITS.indexOf(current);
      choose(CIRCUITS[(index + direction + CIRCUITS.length) % CIRCUITS.length], mode);
    },
    finish(placement: number, lap: number, score: number, practice: boolean) {
      const award = $('award');
      award.hidden = practice;
      $('next-event').hidden = practice || mode.id === 'stunt';
      if (practice) return;
      const { result, earned } = tour.finish(current.id, mode.id, placement, lap, score);
      renderRecords();
      award.textContent =
        mode.id === 'stunt'
          ? 'Best stunt score · ' + result.score.toLocaleString()
          : `${earned ? '+' + earned + ' ★  ·  ' : ''}World tour   ${tour.stars()} / 12 ★`;
      $('next-event').textContent =
        'Next · ' + CIRCUITS[(CIRCUITS.indexOf(current) + 1) % CIRCUITS.length].name;
    },
  };
}
