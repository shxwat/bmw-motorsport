import { defaultModel, type PreparedCar } from '../garage/collection.ts';
import { raceMass } from '../physics/handling.ts';
import { readSetting, saveSetting } from '../storage.ts';
import { BMW_MODELS, type BmwModelId } from '../vehicle/roster.ts';
import { TUNES } from '../vehicle/state.ts';
import { createCustomization } from './customization.ts';
import { element as $, markOption } from './dom.ts';

const tunes = [
  { label: 'Road', detail: 'Balanced response', power: 1 },
  { label: 'Circuit', detail: 'Grip and acceleration', power: 1.1 },
  { label: 'Drift', detail: 'Loose rear / drift assist', power: 1.18 },
] as const;

const sessionKey = 'm-drive-garage';

function readSelection(): { model?: unknown; tune?: unknown } {
  const saved = readSetting(sessionKey);
  if (!saved) return {};
  try {
    const value = JSON.parse(saved);
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function initialVehicle() {
  const { model } = readSelection();
  return BMW_MODELS.find((spec) => spec.id === model)?.id ?? defaultModel;
}

export function createGarage(options: {
  invalidate: () => void;
  canSwitch: () => boolean;
  activate: (car: PreparedCar) => void;
  onSwitch: (ms: number) => void;
}) {
  const customization = createCustomization(options.invalidate);
  const cars = new Map<BmwModelId, PreparedCar>();
  const rail = $('car-models');
  let model: BmwModelId = defaultModel;
  let tune = 0;
  let mounted = false;
  let ready = false;

  function showSpecs() {
    const index = BMW_MODELS.findIndex((m) => m.id === model);
    const spec = BMW_MODELS[index];
    $('car-name').textContent = spec.name;
    $('car-caption').textContent = spec.name;
    $('car-chassis').textContent = 'BMW ' + spec.chassis;
    $('power').textContent = String(Math.round(Number(spec.power) * tunes[tune].power));
    $('mass').textContent = String(raceMass[model]);
    $('drivetrain').textContent = model === 'm5' && tune !== 2 ? 'AWD' : 'RWD';
    $('selection-index').textContent = [index + 1, BMW_MODELS.length]
      .map((n) => String(n).padStart(2, '0'))
      .join(' / ');
    tuneButtons.forEach((button, i) => markOption(button, tune === i));
    modelButtons.forEach((button) => markOption(button, button.dataset.carModel === model));
  }

  function select(id: BmwModelId) {
    const car = cars.get(id);
    if (!car || (mounted && model === id)) return;
    const started = performance.now();
    model = id;
    mounted = true;
    options.activate(car);
    customization.select(car);
    showSpecs();
    if (ready) saveSetting(sessionKey, JSON.stringify({ model, tune }));
    options.onSwitch(performance.now() - started);
  }

  const modelButtons = BMW_MODELS.map((spec) => {
    const button = document.createElement('button');
    button.disabled = true;
    button.dataset.carModel = spec.id;
    button.innerHTML = `<img src="/garage/${spec.id}.webp" alt=""><b>${spec.name}</b>`;
    markOption(button, spec.id === model);
    button.onclick = () => {
      if (!options.canSwitch()) return;
      select(spec.id);
      rail.scrollLeft =
        button.offsetLeft - rail.offsetLeft - (rail.clientWidth - button.clientWidth) / 2;
    };
    rail.append(button);
    return button;
  });
  const tuneButtons = tunes.map(({ label, detail }, i) => {
    const button = document.createElement('button');
    button.className = 'tune';
    button.innerHTML = `<strong>${label}</strong><span>${detail}</span>`;
    button.title = TUNES[i].description;
    button.onclick = () => {
      tune = i;
      if (ready) saveSetting(sessionKey, JSON.stringify({ model, tune }));
      showSpecs();
    };
    $('tunes').append(button);
    return button;
  });
  showSpecs();

  return {
    cars,
    get model() {
      return model;
    },
    get tune() {
      return tune;
    },
    get tuneLabel() {
      return tunes[tune].label;
    },
    select,
    cycle(direction: number) {
      const i = BMW_MODELS.findIndex((m) => m.id === model);
      modelButtons[(i + direction + modelButtons.length) % modelButtons.length].click();
    },
    ready() {
      modelButtons.forEach((button) => (button.disabled = false));
      const saved = readSelection();
      if (typeof saved.tune === 'number' && Number.isInteger(saved.tune) && tunes[saved.tune])
        tune = saved.tune;
      const spec = BMW_MODELS.find((m) => m.id === saved.model);
      if (spec) select(spec.id);
      showSpecs();
      ready = true;
    },
  };
}
