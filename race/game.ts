import {
  coats,
  loadBuild,
  readBuild,
  saveBuild,
  wheelFinish,
  wheels as wheelPalette,
  type Build,
} from './vehicle/individual.ts';
import { SectorClock, crossingTime, finishStamp, finishLabel } from './modes/sectors.ts';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createM5BossModel, type ProceduralModelRuntime } from '../src/createM5Model.ts';
import { makeTrack, createWorld } from './track/world.ts';
import {
  makeVehicle,
  TUNES,
  LapProgress,
  formatTime,
  registerCrash,
  type DriveInput,
} from './vehicle/state.ts';
import type { PhysicsCar, RacePhysics, PhysicalImpact } from './physics/engine.ts';
import { DriverControls, raceMass } from './physics/handling.ts';
import { PHYSICS_STEP } from './physics/constants.ts';
const physicsReady = import('./physics/engine.ts');
import { contactShadow } from './fx/contact-shadow.ts';
import { batchCarBody } from './vehicle/batching.ts';
import { resetWheel, setWheelMotion } from '../src/wheel-motion.ts';
import { RacingDriver } from './modes/racing-driver.ts';
import {
  RACE_MODES,
  RACE_GRID,
  RIVAL_SPECS,
  isRaceComplete,
  modeDetail,
  type RaceMode,
} from './modes/config.ts';
import {
  CheckpointRecovery,
  restoreCheckpoint,
  safeCheckpoint,
  moveProgressToCheckpoint,
} from './modes/checkpoint.ts';
import { FrameProfiler } from './fx/frame-profiler.ts';
import { addRaceDriver } from './vehicle/driver.ts';
import { prewarmGarageCar, prewarmRace } from './vehicle/prewarm.ts';
import { applyRaceLivery, LIVERIES, type LiveryHandle, type LiveryId } from './vehicle/livery.ts';
import {
  BMW_MODELS,
  bmwChassis,
  loadBmwModel,
  cloneRaceModel,
  measureMounts,
  type RaceModel,
  type BmwModelId,
} from './vehicle/roster.ts';
import {
  INTRO_SECONDS,
  LIGHTS_SECONDS,
  startLightCount,
  launchResult,
} from './camera/start-sequence.ts';
import { createDamageRig } from './vehicle/damage.ts';
import { createTyreFeedback } from './fx/tyre-feedback.ts';
import { showroom } from './fx/showroom.ts';
import { roadLight } from './fx/road-light.ts';
import { garageCamera } from './camera/garage.ts';
import { prepareDetail } from './vehicle/detail.ts';
import { rewardNitro, wakeStrength } from './vehicle/nitro.ts';
import { createExhaust } from './fx/exhaust.ts';
import { createRaceEffects } from './fx/effects.ts';
import { engines } from './physics/powertrain.ts';
import { DrivingAudio } from './audio/driving-audio.ts';
import { createPostPipeline } from './fx/post-pipeline.ts';
import { renderScale, AutoQuality, QUALITY_SETTINGS, type QualityTier } from './fx/quality.ts';
import { loadCircuitEnvironment, followShadow } from './track/environment.ts';
import { createStuntDirector } from './camera/stunt-director.ts';
import { createRaceCamera } from './camera/chase.ts';
import { RAMPS } from './track/stunt-layout.ts';
import { createLegacyHud } from './ui/legacy-hud.ts';
import { propLayout, createPropVisuals, type PropKind } from './track/props.ts';
import { Commentator, type CommentaryEvent } from './ui/commentator.ts';
import { CIRCUITS, activateCircuit, circuitById } from './track/circuits.ts';
import { createCircuitRuntime } from './track/runtime.ts';
import { rallyNotes } from './track/rally.ts';
import { createSpray } from './track/zones.ts';
import { setTextureUploader } from './track/pbr.ts';
// The circuit is chosen before anything reads the shared ramp tables or builds geometry.
const circuit = activateCircuit(
  circuitById(
    new URLSearchParams(location.search).get('track') ??
      (() => {
        try {
          return localStorage.getItem('m-drive-circuit');
        } catch {
          return null;
        }
      })(),
  ),
  new URLSearchParams(location.search).get('mode') === 'stunt',
);
const GARAGE_KEY = 'm-drive-garage';
// Phones and tablets: auto-accelerate like a mobile racer, landscape, lighter first quality tier.
const touchDevice = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
document.body.classList.toggle('touch-device', touchDevice);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = circuit.sky.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').appendChild(renderer.domElement);
const finishPass = createPostPipeline(renderer, circuit.theme === 'pass');
setTextureUploader(renderer);
renderer.info.autoReset = false;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 6000);
camera.position.set(5.22, 1.86, 5.52);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 0.73, 0);
controls.minDistance = 5;
controls.maxDistance = 9.35;
controls.minPolarAngle = 1.14;
controls.maxPolarAngle = 1.5;
controls.autoRotate = false;
controls.autoRotateSpeed = 1.25;
controls.enablePan = false;
const garageScene = new THREE.Scene();
garageScene.background = new THREE.Color(0x101820);
garageScene.fog = new THREE.Fog(0x101820, 20, 60);
const { shadow: garageShadow, polished } = showroom(
  garageScene,
  renderer,
  circuit.theme,
  invalidateGarage,
);
const bayCamera = garageCamera(camera, controls);
// Repaint only on camera, model, material or viewport changes. This also skips
// the recursive mirror render and the shadow pass while the bay is stationary.
let garageDirty = true;
function invalidateGarage() {
  garageDirty = true;
}
controls.addEventListener('change', invalidateGarage);
renderer.domElement.addEventListener('webglcontextrestored', invalidateGarage);
const bootTiming = { firstCarMs: 0, readyMs: 0, switches: [] as number[] };
// Fetch the selected car and the rest of the field while the original M5 decodes.
const collectionIds = BMW_MODELS.map((model) => model.id).filter(
  (id): id is Exclude<BmwModelId, 'm5'> => id !== 'm5',
);
const collectionLoads = collectionIds.map((id) =>
  loadBmwModel(id).then(
    (model) => ({ model, error: null }),
    (error: unknown) => ({ model: null, error }),
  ),
);
const m5Source = createM5BossModel({
  preset: 'marinabayblue',
  castShadow: true,
  receiveShadow: false,
});
const sourceRuntime = m5Source.userData.sculptRuntime as ProceduralModelRuntime;
const car = new THREE.Group();
const parts: ProceduralModelRuntime['parts'] = {};
let bodyVisual: THREE.Object3D;
garageScene.add(car);
export const audio = new DrivingAudio();
const track = makeTrack(circuit.points, circuit.theme === 'rally');
const circuitRuntime = createCircuitRuntime(circuit, track);
$('track-length').textContent = `${(track.length / 1000).toFixed(1)} KM`;
let spray: ReturnType<typeof createSpray> | undefined;
let shortcutAnnounced = false,
  surfaceAnnounced: string | undefined;
let world: ReturnType<typeof createWorld> | undefined;
let effects: ReturnType<typeof createRaceEffects> | undefined;
let tyreFeedback: ReturnType<typeof createTyreFeedback>;
const playerRecovery = new CheckpointRecovery();
playerRecovery.allowOutside = (x, z) => !!circuitRuntime.onShortcut(x, z);
const playerDriver = new RacingDriver(0, 3.5, 1.04, circuit.zones);
let raceMode: RaceMode =
  RACE_MODES[RAMPS.length ? 2 : new URLSearchParams(location.search).get('mode') === 'gp' ? 1 : 0];
let crashSlowMo = 0,
  scrapeCooldown = 0;
const nearMissTimes = new Map<number, number>(),
  nearMissAhead = new Map<number, number>();
const damageRigs: ReturnType<typeof createDamageRig>[] = [];
let impactCooldown = 0,
  impactFlash = 0;
const pendingImpacts: PhysicalImpact[] = [];
const rivalImpactTimes = new Map<number, number>();
let dynamics: RacePhysics;
let player: PhysicsCar;
let ready = false,
  groundOffset = 0,
  selected = 0,
  livery: LiveryId = 'twin';
const modelFinishes: Record<BmwModelId, string> = {
  m4: 'sapphireblack',
  m3: 'fireorange',
  z4: 'saopaulo',
  m5: 'frozengrey',
  e30: 'alpinewhite',
  gtr: 'alpinewhite',
};
let mode: 'garage' | 'intro' | 'countdown' | 'racing' | 'paused' | 'finished' = 'garage';
let pausedFrom: 'intro' | 'countdown' | 'racing' = 'racing';
let time = 0,
  countdown = LIGHTS_SECONDS,
  countBeep = 0,
  introTime = 0,
  goTimer = 0,
  lapStart = 0,
  bestLap = Infinity,
  topSpeed = 0,
  view = 0,
  accumulator = 0,
  impact = 0,
  noticeTimer = 0;
let sectors = new SectorClock(track.length);
let lastPlace = RACE_GRID.length;
let state = makeVehicle(),
  road = track.nearest(0, 0),
  progress = new LapProgress(track.length, 0);
let showcase = false;
const raceCamera = createRaceCamera(camera, track, circuitRuntime.barrier);
const stuntDirector = createStuntDirector();
let renderCamera: THREE.PerspectiveCamera = camera;
let lastStuntText = '';
let finalStuntNotice = false;
// Launch timing: when the throttle went down during the countdown, and any wheelspin penalty.
let launchPressedAt: number | null = null,
  launchPenalty = 0;
let props: ReturnType<typeof createPropVisuals> | undefined;
let commentaryTimer = 0;
const booth = new Commentator((line) => {
  $('commentary-line').textContent = line;
  $('commentary').classList.add('visible');
  commentaryTimer = 3.4;
});
const paceNote = track.offroad ? rallyNotes(circuit.zones) : undefined;
function updatePaceNote() {
  if (!paceNote) return;
  const note = mode === 'racing' ? paceNote(road.distance) : undefined;
  $('commentary').classList.toggle('visible', !!note);
  if (!note) return;
  const tag = $('radio-tag'),
    distance = note.metres ? note.metres + ' M' : 'NOW';
  if (tag.textContent !== distance) {
    tag.textContent = distance;
    tag.style.background = note.metres <= 50 ? '#ff9a36' : '';
  }
  if ($('commentary-line').textContent !== note.label)
    $('commentary-line').textContent = note.label;
}
function commentate(event: CommentaryEvent, priority = false) {
  if (paceNote) return;
  if (mode === 'racing' || mode === 'finished')
    booth.say(event, performance.now() / 1000, priority);
}
const PROP_NAMES: Record<PropKind, [string, number]> = {
  cone: ['CONE DOWN', 10],
  box: ['FRAGILE PARCEL', 15],
  drum: ['OIL DRUM', 25],
  toilet: ['PORTALOO DESTROYED', 100],
};
function handlePropHit(kind: PropKind, index: number, speed: number) {
  const where = dynamics.props[index].position;
  // Credit whoever is actually next to it; rivals smash things too.
  let nearest = -1,
    best = 7;
  dynamics.cars.forEach((c, i) => {
    const d = c.current.position.distanceTo(where);
    if (d < best) {
      best = d;
      nearest = i;
    }
  });
  if (where.distanceTo(player.current.position) < 45) audio.prop(kind, speed);
  if (nearest !== 0) return;
  commentate(kind, kind === 'toilet');
  if (raceMode.id === 'stunt') {
    const [label, points] = PROP_NAMES[kind];
    player.stunt.score += points;
    setNotice(`${label} · +${points} CHAOS`, 1.1);
  }
}
const stuntHud = document.createElement('div');
stuntHud.className = 'stunt-hud';
document.body.append(stuntHud);
const stuntBars = document.createElement('div');
stuntBars.className = 'stunt-bars';
stuntBars.innerHTML = '<i></i><i></i>';
document.body.append(stuntBars);
let guideEnabled = false;
const keys = new Set<string>(),
  touch = new Set<string>();
interface Rival {
  physical?: PhysicsCar;
  lap?: LapProgress;
  root: THREE.Object3D;
  wheels: THREE.Object3D[];
  distance: number;
  speed: number;
  lane: number;
  name: string;
  finished: boolean;
  finishTime: number;
  color: string;
  driver: RacingDriver;
  recovery: CheckpointRecovery;
  detail?: Awaited<ReturnType<typeof prepareDetail>>;
  shadowMeshes: THREE.Mesh[];
  castingShadow: boolean;
  tune: number;
  exhaust?: ReturnType<typeof createExhaust>;
  brakeMaterial?: THREE.MeshStandardMaterial;
  modelId: BmwModelId;
  mounts: RaceModel['mounts'];
  exhaustPoints: THREE.Vector3[];
}
const rivals: Rival[] = [];
const tailSpill = roadLight();
const slopeAxis = new THREE.Vector3(0, 1, 0),
  roadNormal = new THREE.Vector3(),
  gradeRotation = new THREE.Quaternion();
function alignShadow(shadow: THREE.Mesh, yaw: number, sample: ReturnType<typeof track.at>) {
  roadNormal.crossVectors(sample.right, sample.t).normalize();
  gradeRotation.setFromUnitVectors(slopeAxis, roadNormal);
  shadow.quaternion.setFromAxisAngle(slopeAxis, yaw).premultiply(gradeRotation);
}
const contactShadows = Array.from({ length: RACE_GRID.length }, () => contactShadow());
const models = new Map<BmwModelId, RaceModel>();
const modelVisual = new THREE.Group();
let selectedModel: BmwModelId = 'm4';
const preparedCars = new Map<
  BmwModelId,
  {
    model: RaceModel;
    damage: ReturnType<typeof createDamageRig>;
    groundOffset: number;
    livery: LiveryHandle;
    rims: ReturnType<typeof wheelFinish>;
    build: Build;
  }
>();
function preparePlayer(model: RaceModel) {
  const copy = cloneRaceModel(model);
  const handle = applyRaceLivery(copy.root, 'twin', '#e8edef', '01');
  // Measure an unparented rest pose once. A world-space box measured after
  // mounting includes the previous car's height and makes each switch sink.
  const restHeight = -new THREE.Box3().setFromObject(copy.root).min.y;
  preparedCars.set(model.id, {
    model: copy,
    damage: createDamageRig(copy.root),
    groundOffset: restHeight,
    livery: handle,
    rims: wheelFinish(copy),
    build: loadBuild(model.id),
  });
}
function activateModel(id: BmwModelId) {
  if (id === selectedModel && modelVisual.children.length) return;
  const started = performance.now();
  const spec = BMW_MODELS.find((m) => m.id === id)!;
  const prepared = preparedCars.get(id)!;
  const model = prepared.model;
  prepared.damage.reset();
  model.wheels.forEach(resetWheel);
  if (bodyVisual) bodyVisual.rotation.z = 0;
  modelVisual.clear();
  modelVisual.add(model.root);
  audio.stopRev();
  selectedModel = id;
  finish = modelFinishes[id];
  livery = prepared.build.livery;
  document
    .querySelectorAll<HTMLButtonElement>('[data-livery]')
    .forEach((button) => markOption(button, button.dataset.livery === livery));
  car.userData.modelName = spec.name;
  parts.wheels = model.wheels;
  parts.taillightMaterial = model.brake;
  parts.exhaustPoints = model.exhaust;
  parts.exhaustDirection = new THREE.Vector3(0, 0, -1);
  bodyVisual = model.root.getObjectByName('BodyShellAssembly')!;
  groundOffset = prepared.groundOffset;
  garageShadow.scale.z = spec.length / 4.8;
  if (model.brake) model.brake.emissiveIntensity = 0.85;
  for (const wheel of model.wheels) if (wheel.position.z > 0) setWheelMotion(wheel, 0, -0.19);
  car.position.set(0, groundOffset, 0);
  applyRacePaint(finish);
  // The GTR wears its authored #42 livery; the picker has nothing to paint on it.
  $('liveries').classList.toggle('locked', id === 'gtr');
  $('liveries').inert = id === 'gtr';
  $('livery-name').textContent =
    id === 'gtr' ? 'Factory #42' : LIVERIES.find((o) => o.id === livery)!.name;

  damageRigs[0] = prepared.damage;
  if (player) {
    player.configureWheels(model.mounts);
    configureChassis(player, model.id, model.mounts);
  }
  effects?.setExhaustPoints(model.exhaust);
  $('car-name').textContent = spec.name;
  $('car-chassis').textContent = `BMW ${spec.chassis}`;
  $('power').textContent = String(Math.round(Number(spec.power) * [1, 1.1, 1.18][selected]));
  $('mass').textContent = String(raceMass[id]);
  $('drivetrain').textContent = id === 'm5' && selected !== 2 ? 'AWD' : 'RWD';
  $('selection-index').textContent =
    `${String(BMW_MODELS.findIndex((model) => model.id === id) + 1).padStart(2, '0')} / ${String(BMW_MODELS.length).padStart(2, '0')}`;
  document.querySelectorAll<HTMLButtonElement>('[data-car-model]').forEach((b) => {
    const active = b.dataset.carModel === id;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  bootTiming.switches.push(performance.now() - started);
}
function configureChassis(physical: PhysicsCar, id: BmwModelId, mounts: RaceModel['mounts']) {
  physical.powertrain.model = id;
  const shape = bmwChassis(id, mounts);
  physical.configureBody(shape.length, shape.halfWidth, shape.roof);
}
for (const model of BMW_MODELS) {
  const button = document.createElement('button');
  button.disabled = true;
  button.dataset.carModel = model.id;
  button.innerHTML = `<img src="/garage/${model.id}.webp" alt=""><b>${model.name}</b>`;
  button.classList.toggle('active', model.id === 'm4');
  button.onclick = () => {
    if (ready && !preparingRace && mode === 'garage') {
      activateModel(model.id);
      const rail = $('car-models');
      rail.scrollLeft =
        button.offsetLeft - rail.offsetLeft - (rail.clientWidth - button.clientWidth) / 2;
    }
  };
  $('car-models').append(button);
}
type PaintFinish = 'gloss' | 'metallic' | 'matte';
// Real BMW M colours. `ink` is the livery colour that reads on top, `ink2` its partner.
const paintOptions: {
  id: string;
  name: string;
  color: string;
  type: PaintFinish;
  ink: string;
  ink2: string;
}[] = [
  {
    id: 'alpinewhite',
    name: 'Alpine White',
    color: '#e6e8e3',
    type: 'gloss',
    ink: '#14181d',
    ink2: '#d4202c',
  },
  {
    id: 'sapphireblack',
    name: 'Sapphire Black',
    color: '#1d2329',
    type: 'metallic',
    ink: '#eef0f2',
    ink2: '#d4202c',
  },
  {
    id: 'marinabayblue',
    name: 'Marina Bay Blue',
    color: '#174a83',
    type: 'metallic',
    ink: '#eef0f2',
    ink2: '#0c1420',
  },
  {
    id: 'portimao',
    name: 'Portimão Blue',
    color: '#1f64c4',
    type: 'metallic',
    ink: '#f2f4f6',
    ink2: '#0c1420',
  },
  {
    id: 'saopaulo',
    name: 'São Paulo Yellow',
    color: '#e9a800',
    type: 'gloss',
    ink: '#111316',
    ink2: '#111316',
  },
  {
    id: 'fireorange',
    name: 'Fire Orange',
    color: '#ff5a0a',
    type: 'gloss',
    ink: '#111316',
    ink2: '#f2f4f6',
  },
  {
    id: 'javagreen',
    name: 'Java Green',
    color: '#5fc22a',
    type: 'metallic',
    ink: '#111316',
    ink2: '#f2f4f6',
  },
  {
    id: 'isleofman',
    name: 'Isle of Man Green',
    color: '#285848',
    type: 'metallic',
    ink: '#f0f2ee',
    ink2: '#e3b400',
  },
  {
    id: 'torontored',
    name: 'Toronto Red',
    color: '#962f36',
    type: 'metallic',
    ink: '#f2f2ee',
    ink2: '#111316',
  },
  {
    id: 'twilightpurple',
    name: 'Twilight Purple',
    color: '#4a2378',
    type: 'metallic',
    ink: '#e9a800',
    ink2: '#24c4ff',
  },
  {
    id: 'brooklyngrey',
    name: 'Brooklyn Grey',
    color: '#7c8588',
    type: 'gloss',
    ink: '#111316',
    ink2: '#1f64c4',
  },
  {
    id: 'frozenblack',
    name: 'Frozen Black',
    color: '#16191c',
    type: 'matte',
    ink: '#d4202c',
    ink2: '#f2f4f6',
  },
  {
    id: 'frozenblue',
    name: 'Frozen Portimão Blue',
    color: '#2a5d9c',
    type: 'matte',
    ink: '#f2f4f6',
    ink2: '#111316',
  },
  {
    id: 'frozengrey',
    name: 'Frozen Pure Grey',
    color: '#9ba1a4',
    type: 'matte',
    ink: '#111316',
    ink2: '#ff5a0a',
  },
];
function paintKey(id: BmwModelId) {
  return 'm-drive-paint-' + id;
}
for (const { id } of BMW_MODELS) {
  try {
    const saved = localStorage.getItem(paintKey(id));
    if (saved && paintOptions.some((p) => p.id === saved)) modelFinishes[id] = saved;
  } catch {} // Storage can be disabled in private windows.
}
let finish = modelFinishes[selectedModel];
$('paint-name').textContent = paintOptions.find((p) => p.id === finish)!.name;
function configureMode(selected: RaceMode) {
  raceMode = selected;
  document.querySelectorAll<HTMLButtonElement>('[data-race-mode]').forEach((b) => {
    const active = b.dataset.raceMode === selected.id;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  $('event-title').textContent = selected.title;
  $('event-copy').textContent = selected.description;
  $('event-laps').textContent = modeDetail(selected);
  $('event-badge').textContent = selected.label;
}
function saveGarage() {
  try {
    sessionStorage.setItem(
      GARAGE_KEY,
      JSON.stringify({ model: selectedModel, tune: selected, finish, livery, mode: raceMode.id }),
    );
  } catch {}
}

function routeMap(points: typeof circuit.points) {
  const pts = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    true,
    'catmullrom',
    0.5,
  ).getPoints(320);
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
$('mini-route').innerHTML = routeMap(circuit.points);
const events = $<HTMLDialogElement>('events');
document
  .querySelectorAll<HTMLButtonElement>('[data-events]')
  .forEach((b) => (b.onclick = () => events.showModal()));
$('help').onclick = () => $<HTMLDialogElement>('instructions').showModal();
$('home').onclick = () => bayCamera.reset();
for (const d of document.querySelectorAll<HTMLDialogElement>('dialog.sheet'))
  d.onclick = (e) => {
    if (e.target === d) d.close();
  };
try {
  if (sessionStorage.getItem('drive-event') === '1') {
    sessionStorage.removeItem('drive-event');
    events.showModal();
  }
} catch {}
for (const option of CIRCUITS) {
  const button = document.createElement('button');
  button.dataset.circuit = option.id;
  button.title = option.tagline;
  button.className = option.id === circuit.id ? 'active' : '';
  button.setAttribute('aria-pressed', String(option.id === circuit.id));
  const curve = new THREE.CatmullRomCurve3(
    option.points.map((p) => new THREE.Vector3(...p)),
    true,
    'catmullrom',
    0.5,
  );
  curve.arcLengthDivisions = 4000;
  button.innerHTML = `${routeMap(option.points)}<b>${option.name}</b><span>${(curve.getLength() / 1000).toFixed(2)} km</span>`;
  button.onclick = () => {
    if (option.id === circuit.id) return;
    saveGarage();
    try {
      localStorage.setItem('m-drive-circuit', option.id);
      sessionStorage.setItem('drive-event', '1');
    } catch {}
    const url = new URL(location.href);
    url.searchParams.set('track', option.id);
    url.searchParams.delete('mode');
    location.href = url.toString();
  };
  $('circuits').append(button);
}
const CIRCUIT_SHORT = {
  alpine: 'Alpine',

  city: 'Old Town',
  pass: 'Glacier Pass',
  rally: 'Ridge Rally',
}[circuit.theme];
for (const mode of RACE_MODES) mode.title = mode.title.replace('Alpine', CIRCUIT_SHORT);
$('circuit-tagline').textContent = circuit.tagline;
document
  .querySelectorAll('.circuit-name')
  .forEach((el) => (el.textContent = circuit.name.toUpperCase()));
$('intro-title').textContent = `${circuit.name.toUpperCase()} GRAND PRIX`;
if (circuit.theme !== 'alpine') $('race-modes').style.gridTemplateColumns = 'repeat(2,1fr)';
let modeChosen = false;
for (const option of RACE_MODES) {
  if (circuit.theme !== 'alpine' && option.id === 'stunt') continue;
  const button = document.createElement('button');
  button.dataset.raceMode = option.id;
  button.innerHTML = `<b>${option.label}</b><span>${modeDetail(option)}</span>`;
  button.onclick = () => {
    if ((option.id === 'stunt') !== !!RAMPS.length) {
      saveGarage();
      const url = new URL(location.href);
      url.searchParams.set('track', circuit.id);
      url.searchParams.set('mode', option.id);
      try {
        sessionStorage.setItem('drive-event', '1');
      } catch {}
      location.href = url.toString();
      return;
    }
    configureMode(option);
    modeChosen = true;
  };
  $('race-modes').append(button);
}
configureMode(raceMode);
TUNES.forEach((t, i) => {
  const b = document.createElement('button');
  b.className = 'tune' + (i === 0 ? ' active' : '');
  b.setAttribute('aria-pressed', String(i === 0));
  b.innerHTML = `<strong>${['Road', 'Circuit', 'Drift'][i]}</strong><span>${['Balanced response', 'Grip and acceleration', 'Loose rear / drift assist'][i]}</span>`;
  b.title = t.description;
  b.onclick = () => {
    selected = i;
    document.querySelectorAll('.tune').forEach((el, j) => {
      el.classList.toggle('active', i === j);
      el.setAttribute('aria-pressed', String(i === j));
    });
    $('car-name').textContent = BMW_MODELS.find((m) => m.id === selectedModel)!.name;
    $('power').textContent = String(
      Math.round(Number(BMW_MODELS.find((m) => m.id === selectedModel)!.power) * [1, 1.1, 1.18][i]),
    );
    $('drivetrain').textContent = selectedModel === 'm5' && i !== 2 ? 'AWD' : 'RWD';
  };
  $('tunes').append(b);
});
paintOptions.forEach((p) => {
  const b = document.createElement('button');
  b.className = 'paint' + (p.id === finish ? ' active' : '');
  b.style.background = p.color;
  b.title = p.name;
  b.setAttribute('aria-label', p.name);
  b.setAttribute('aria-pressed', String(p.id === finish));
  b.onclick = () => {
    finish = modelFinishes[selectedModel] = p.id;
    try {
      localStorage.setItem(paintKey(selectedModel), finish);
    } catch {}
    updateBuild({ body: undefined });
  };
  $('paints').append(b);
});
for (const option of LIVERIES) {
  const b = document.createElement('button');
  b.className = `livery livery-${option.id}` + (option.id === livery ? ' active' : '');
  b.title = option.name;
  b.dataset.livery = option.id;
  b.setAttribute('aria-label', option.name);
  b.setAttribute('aria-pressed', String(option.id === livery));
  b.onclick = () => {
    if (selectedModel === 'gtr') return;
    livery = option.id;
    updateBuild({ livery });
    $('livery-name').textContent = option.name;
    document.querySelectorAll('.livery').forEach((el) => {
      const active = el === b;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
  };
  $('liveries').append(b);
}
function markOption(button: HTMLButtonElement, active: boolean) {
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', String(active));
}
function updateBuild(change: Partial<Build>) {
  const current = preparedCars.get(selectedModel);
  if (!current) return;
  Object.assign(current.build, change);
  saveBuild(selectedModel, current.build);
  applyRacePaint(finish);
}
const bodyColour = $<HTMLInputElement>('body-colour'),
  accentColour = $<HTMLInputElement>('accent-colour'),
  digits = $<HTMLInputElement>('race-digits');
function choice(group: string, label: string, click: () => void) {
  const button = document.createElement('button');
  button.textContent = label;
  button.title = label;
  button.onclick = click;
  $(group).append(button);
  return button;
}
const coatButtons = coats.map((coat) => choice('coat-choice', coat, () => updateBuild({ coat })));
const badgeButtons = (['auto', 'on', 'off'] as const).map((badge) =>
  choice('badge-choice', badge, () => updateBuild({ badge })),
);
const wheelButtons = wheelPalette.map(([name, color], wheel) => {
  const b = choice('rim-choice', name, () => updateBuild({ wheel }));
  b.style.setProperty('--metal', color || '#606770');
  return b;
});
bodyColour.oninput = () => updateBuild({ body: bodyColour.value });
accentColour.oninput = () => updateBuild({ accent: accentColour.value });
digits.oninput = () => {
  digits.value = digits.value.replace(/[^0-9]/g, '');
  if (digits.value) updateBuild({ number: digits.value.padStart(2, '0'), badge: 'on' });
};
digits.onblur = () => {
  digits.value = preparedCars.get(selectedModel)?.build.number ?? '01';
};
digits.onfocus = () => digits.select();
$('customize').onclick = () => {
  const open = $('individual').hidden;
  $('quick-build').hidden = open;
  $('individual').hidden = !open;
  document.querySelector('.build')!.classList.toggle('editing', open);
  $('customize').setAttribute('aria-expanded', String(open));
  $('customize').querySelector('span')!.textContent = open ? 'Done' : 'Customize';
  $('customize').querySelector('b')!.textContent = open ? '✓' : '↗';
};
$('reset-individual').onclick = () => updateBuild({ ...readBuild(null), livery });
function syncBuild(build: Build, body: string, accent: string) {
  bodyColour.value = body;
  accentColour.value = accent;
  $('body-hex').textContent = body.toUpperCase();
  const locked = selectedModel === 'gtr';
  $('accent-control').hidden = locked || !['twin', 'sash', 'fade', 'side', 'art'].includes(livery);
  $('plate-row').hidden = locked;
  $('plate-info').textContent = locked
    ? 'Factory #42'
    : LIVERIES.find((o) => o.id === livery)!.name;
  $('rim-name').textContent = wheelPalette[build.wheel][0];
  if (document.activeElement !== digits) digits.value = build.number;
  coatButtons.forEach((button, i) => markOption(button, build.coat === coats[i]));
  badgeButtons.forEach((button) => markOption(button, build.badge === button.title));
  wheelButtons.forEach((button, i) => markOption(button, build.wheel === i));
}
function applyRacePaint(p: string) {
  invalidateGarage();
  const option = paintOptions.find((o) => o.id === p)!,
    prepared = preparedCars.get(selectedModel);
  if (!prepared) return;
  const { build } = prepared;
  const type = build.coat === 'factory' ? option.type : build.coat;
  const paintColor = build.body ?? option.color;
  const accent = build.accent ?? option.ink;
  prepared.rims(build.wheel);
  prepared.livery.set(livery, accent, option.ink2, build.number, build.badge);
  syncBuild(build, paintColor, accent);
  $('paint-name').textContent = build.body ? 'Custom ' + paintColor.toUpperCase() : option.name;
  document
    .querySelectorAll<HTMLButtonElement>('.paint')
    .forEach((button) => markOption(button, !build.body && button.title === option.name));
  car.traverse((o) => {
    if (
      o instanceof THREE.Mesh &&
      !Array.isArray(o.material) &&
      o.material instanceof THREE.MeshPhysicalMaterial &&
      !o.material.transparent &&
      o.material.clearcoat > 0 &&
      o.material.userData.racePaint !== false
    ) {
      o.material.color.set(paintColor);
      // Clearcoat stays above zero so a finish change never recompiles the shader.

      o.material.metalness = type === 'metallic' ? 0.5 : type === 'matte' ? 0.18 : 0.12;
      o.material.envMapIntensity = type === 'matte' ? 0.45 : 0.65;
      o.material.roughness = type === 'matte' ? 0.6 : type === 'metallic' ? 0.32 : 0.27;
      o.material.clearcoat = type === 'matte' ? 0.2 : 1;
      o.material.clearcoatRoughness = type === 'matte' ? 0.55 : type === 'metallic' ? 0.12 : 0.18;
      o.material.clearcoatNormalScale.set(0.003, 0.003);
      o.material.normalScale.set(0.012, 0.012);
    } else if (
      o instanceof THREE.Mesh &&
      o.material instanceof THREE.MeshPhysicalMaterial &&
      o.material.transparent &&
      o.material.opacity < 0.8 &&
      o.material.emissive.getHex() === 0
    ) {
      o.material.color.set(0x111820);
      o.material.opacity = 0.6;
      o.material.roughness = 0.045;
      o.material.envMapIntensity = 1.1;
    }
  });
}
let loadTimeout = window.setTimeout(() => {
  if (!ready) {
    $('start-label').textContent = 'MODEL STILL LOADING…';
  }
}, 20000);
const m5Ready = new Promise<RaceModel>((resolve) =>
  sourceRuntime.onReady(() => {
    batchCarBody(m5Source);
    // Runtime tables contain the editable studio object graph. Race templates
    // need only meshes, not a serialized copy of that graph.
    const sourceData = m5Source.userData;
    m5Source.userData = {};
    const m5Root = m5Source.clone(true);
    m5Source.userData = sourceData;
    addRaceDriver(m5Root);
    const m5Wheels = (sourceRuntime.parts.wheels || []).map((w) => m5Root.getObjectByName(w.name)!);
    resolve({
      id: 'm5',
      root: m5Root,
      wheels: m5Wheels,
      mounts: measureMounts(m5Wheels),
      exhaust: sourceRuntime.parts.exhaustPoints || [],
      brake: sourceRuntime.parts.taillightMaterial,
    });
  }),
);
void (async () => {
  $('start-label').textContent = 'LOADING CAR';
  const selectedAsset = await collectionLoads[0];
  clearTimeout(loadTimeout);
  if (!selectedAsset.model) {
    $('start-label').textContent = 'CAR FAILED TO LOAD · RELOAD TO RETRY';
    console.error(selectedAsset.error);
    return;
  }
  models.set('m4', selectedAsset.model);
  preparePlayer(selectedAsset.model);
  car.clear();
  car.add(modelVisual);
  activateModel('m4');
  // Show the actual selected model before waiting for the other collection cars.
  renderer.render(garageScene, camera);
  garageDirty = false;
  bootTiming.firstCarMs = performance.now();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  $('start-label').textContent = `PREPARING GRID · 1 / ${collectionLoads.length}`;
  let loaded = 1;
  const remaining = await Promise.all(
    collectionLoads.slice(1).map(async (pending) => {
      const result = await pending;
      $('start-label').textContent = `PREPARING GRID · ${++loaded} / ${collectionLoads.length}`;
      return result;
    }),
  );
  const m5 = await m5Ready;
  models.set('m5', m5);
  for (const result of remaining) {
    if (!result.model) {
      $('start-label').textContent = 'CAR COLLECTION FAILED TO LOAD · RELOAD TO RETRY';
      console.error(result.error);
      return;
    }
    models.set(result.model.id, result.model);
  }
  // Spread mesh preparation, texture upload and shader compilation across
  // frames. A model switch should only have to attach the prepared instance.
  for (const model of models.values()) {
    if (preparedCars.has(model.id)) continue;
    await nextFrame();
    preparePlayer(model);
    const root = preparedCars.get(model.id)!.model.root;
    await uploadTexturesGradually(root);
    await prewarmGarageCar(renderer, camera, garageScene, root, polished);
    $('start-label').textContent = 'PREPARING GARAGE · ' + preparedCars.size + ' / ' + models.size;
  }
  bootTiming.readyMs = performance.now();
  ready = true;
  document
    .querySelectorAll<HTMLButtonElement>('[data-car-model]')
    .forEach((b) => (b.disabled = false));
  // Restore the garage after a circuit switch reloaded the page.
  try {
    const saved = JSON.parse(sessionStorage.getItem(GARAGE_KEY) || 'null');
    sessionStorage.removeItem(GARAGE_KEY);
    if (saved) {
      document.querySelector<HTMLButtonElement>(`[data-car-model="${saved.model}"]`)?.click();
      document.querySelectorAll<HTMLButtonElement>('.tune')[saved.tune]?.click();
      if (paintOptions.some((p) => p.id === saved.finish)) {
        finish = modelFinishes[selectedModel] = saved.finish;
        applyRacePaint(finish);
      }
      document.querySelector<HTMLButtonElement>(`[data-livery="${saved.livery}"]`)?.click();
      if (
        !modeChosen &&
        !RAMPS.length &&
        saved.mode !== 'stunt' &&
        !new URLSearchParams(location.search).has('mode')
      )
        document.querySelector<HTMLButtonElement>(`[data-race-mode="${saved.mode}"]`)?.click();
    }
  } catch {}
  $<HTMLButtonElement>('start').disabled = false;
  $<HTMLButtonElement>('showcase').disabled = false;
  $('start-label').textContent = 'START RACE';
})();
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
let preparingRace = false,
  racePrepared = false;
async function prepareRace() {
  // Track meshes, collision structures and postprocessing are expensive.
  // Build them once at the first launch, never while inspecting a car.
  const wheels = parts.wheels || [];
  // Share heavy geometry, clone materials once per rival so paint remains independent.
  const rivalModels = [...BMW_MODELS].reverse();
  RIVAL_SPECS.forEach((spec, i) => {
    const { color } = spec;
    const modelId = rivalModels[i % rivalModels.length].id;
    const model = cloneRaceModel(models.get(modelId)!, color);
    const clone = model.root;
    applyRaceLivery(clone, spec.livery, spec.accent, spec.number, spec.accent2);
    const shadowMeshes: THREE.Mesh[] = [];
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh && o.castShadow) shadowMeshes.push(o);
    });
    rivals.push({
      root: clone,
      wheels: model.wheels,
      distance: RACE_GRID[i].distance,
      speed: 0,
      lane: RACE_GRID[i].lane,
      name: spec.name,
      finished: false,
      finishTime: 0,
      color,
      tune: spec.tune,
      driver: new RacingDriver(i + 1, RACE_GRID[i].lane, spec.pace, circuit.zones),
      recovery: new CheckpointRecovery(),
      shadowMeshes,
      castingShadow: true,
      brakeMaterial: model.brake,
      modelId,
      mounts: model.mounts,
      exhaustPoints: model.exhaust,
    });
  });
  damageRigs.push(...rivals.map((r) => createDamageRig(r.root)));
  for (const rival of rivals) {
    rival.detail = await prepareDetail(rival.root);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  $('preparation-stage').textContent = 'Loading track';
  await nextFrame();
  buildWorld();
  const preparation = await Promise.all([
    loadCircuitEnvironment(renderer, world!.scene, world!.skyDome, circuit.sky.hdr),
    physicsReady.then(({ createRacePhysics }) =>
      createRacePhysics(track, world!.terrain.geometry, circuitRuntime),
    ),
  ]);
  dynamics = preparation[1];
  const mounts = measureMounts(wheels);
  player = dynamics.addCar(0, mounts);
  configureChassis(player, selectedModel, mounts);
  player.stunt.onEvent = (stage) => {
    if (stage === 'ramp-takeoff') audio.whoosh();
    if (stage === 'landing') {
      impact = Math.max(impact, player.stunt.perfect ? 0.12 : 0.24);
      audio.landing(player.stunt.perfect);
      tyreFeedback.landing(player);
      setNotice(player.stunt.perfect ? 'PERFECT LANDING · +45% NITRO' : 'LANDING · +NITRO', 1.8);
      if (player.stunt.rotation >= Math.PI * 2) commentate('barrel', true);
      else if (player.stunt.perfect) commentate('perfect');
      else if (player.stunt.airtime > 1.4) commentate('big-air');
    }
  };
  rivals.forEach((r, i) => {
    r.physical = dynamics.addCar(i + 1, r.mounts);
    configureChassis(r.physical, r.modelId, r.mounts);
    r.lap = new LapProgress(track.length, 0);
  });
  dynamics.onImpact = handleImpact;
  const layout = RAMPS.length ? propLayout(track) : [];
  dynamics.addProps(layout);
  props = createPropVisuals(world!.scene, layout);
  props.update(dynamics.props, dynamics.props.keys());
  dynamics.onPropHit = handlePropHit;
  // Upload every world texture in ~10 ms slices across frames before compiling shaders, so
  // preparation never blocks the page for one long stretch (it matters most on phones).
  await uploadTexturesGradually(world!.scene);
  $('preparation-stage').textContent = 'Starting engines';
  await nextFrame();
  await prewarmRace(
    renderer,
    camera,
    world!.scene,
    car,
    rivals.map((r) => r.root),
    [effects!, ...rivals.map((r) => r.exhaust!)],
    () => finishPass.render(world!.scene, camera, 0, 1),
    [...preparedCars.values()]
      .map(({ model }) => model.root)
      .filter((root) => root.parent !== modelVisual),
  );
}
async function uploadTexturesGradually(scene: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const materials = (o as THREE.Mesh).material;
    if (!materials) return;
    for (const m of Array.isArray(materials) ? materials : [materials])
      for (const value of Object.values(m))
        if (value instanceof THREE.Texture && value.image) textures.add(value);
  });
  let budget = performance.now();
  for (const texture of textures) {
    renderer.initTexture(texture);
    if (performance.now() - budget > 10) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      budget = performance.now();
    }
  }
}
function setNotice(text: string, duration = 2) {
  $('notice').textContent = text;
  $('notice').style.display = 'block';
  noticeTimer = duration;
}
const pressureControls = new DriverControls();
function clearInput() {
  pressureControls.reset();
  keys.clear();
  touch.clear();
  document.querySelectorAll('.pressed').forEach((b) => b.classList.remove('pressed'));
}
function buildWorld() {
  world = createWorld(track, circuitRuntime);
  const wakes = circuit.theme === 'pass' || track.offroad;
  spray = createSpray(world.scene, wakes ? 1200 : 600, wakes);
  applyQuality(activeTier);
  world.scene.add(tailSpill.mesh);
  contactShadows.forEach((s) => world!.scene.add(s));
  tyreFeedback = createTyreFeedback(world.scene);
  rivals.forEach((r) => (r.exhaust = createExhaust(r.root, r.exhaustPoints, -1)));
  effects = createRaceEffects(
    world.scene,
    car,
    parts.exhaustPoints || [],
    parts.exhaustDirection?.z || -1,
  );
}
function snapCamera() {
  raceCamera.snap(car, state);
}
async function startRace(demo = false) {
  if (!ready || preparingRace) return;
  if (!racePrepared) {
    preparingRace = true;
    controls.enabled = false;
    audio.stopRev();
    audio.start();
    const loading = $<HTMLDialogElement>('preparation');
    loading.oncancel = (e) => e.preventDefault();
    $('preparation-name').textContent = circuit.name;
    $('preparation-stage').textContent = 'Preparing grid';
    loading.showModal();
    try {
      await nextFrame();
      await nextFrame();
      await prepareRace();
      racePrepared = true;
    } catch (error) {
      console.error(error);
      $('preparation-stage').textContent = 'Could not load race';
      $<HTMLButtonElement>('reload-race').hidden = false;
      $('reload-race').onclick = () => location.reload();
      return;
    }
    loading.close();
    preparingRace = false;
  }
  stuntDirector.reset();
  finalStuntNotice = false;
  damageRigs.forEach((r) => r.reset());
  effects?.reset();
  tyreFeedback?.reset();
  crashSlowMo = 0;
  nearMissTimes.clear();
  nearMissAhead.clear();
  pendingImpacts.length = 0;
  rivalImpactTimes.clear();
  dynamics?.resetProps();
  spray?.reset();
  shortcutAnnounced = false;
  surfaceAnnounced = undefined;
  booth.reset();
  $('commentary').classList.remove('visible');
  impactFlash = 0;
  impactCooldown = 0;
  playerRecovery.reset();
  showcase = demo;
  mode = 'intro';
  scaleCanvas();
  introTime = 0;
  goTimer = 0;
  time = 0;
  countdown = LIGHTS_SECONDS;
  countBeep = 0;
  lapStart = 0;
  topSpeed = 0;
  impact = 0;
  view = 0;
  accumulator = 0;
  sectors = new SectorClock(track.length);
  $('sector-clock').hidden = true;
  $('splits').innerHTML = '';
  lastPlace = RACE_GRID.length;
  bestLap = Infinity;
  if (!demo)
    try {
      const stored = Number(
        localStorage.getItem(
          `m-drive-best-${circuit.id}-${selectedModel}-${selected}-${raceMode.id}`,
        ),
      );
      if (stored > 0) bestLap = stored;
    } catch {}
  clearInput();
  activeDrive = input();
  controls.enabled = false;
  bodyVisual.rotation.z = 0;
  garageScene.remove(car);
  world!.scene.add(car);
  car.visible = true;
  car.rotation.set(0, 0, 0);
  parts.wheels?.forEach(resetWheel);
  player.reset(RACE_GRID[RACE_GRID.length - 1].distance, RACE_GRID[RACE_GRID.length - 1].lane);
  state = player.state;
  state.draft = 0;
  playerDriver.reset(RACE_GRID[RACE_GRID.length - 1].lane);
  playerDriver.fixedLine = raceMode.id === 'stunt';
  playerDriver.preferredLane = raceMode.id === 'stunt' ? -5.2 : 1.75;
  road = track.nearest(state.x, state.z);
  progress = new LapProgress(track.length, road.distance);
  progress.progress = RACE_GRID[RACE_GRID.length - 1].distance;
  rivals.forEach((r, i) => {
    r.distance = RACE_GRID[i].distance;
    r.speed = 0;
    r.finished = false;
    r.finishTime = 0;
    r.lane = RACE_GRID[i].lane;
    r.exhaust?.reset();
    r.driver.reset(r.lane);
    r.recovery.reset();
    r.wheels.forEach(resetWheel);
    world!.scene.add(r.root);
    r.physical!.reset(r.distance, r.lane);
    r.lap = new LapProgress(track.length, track.at(r.distance).distance);
    r.lap.progress = r.distance;
  });
  // Settle the suspension before showing the starting grid. No pose clamping.
  for (let i = 0; i < 60; i++)
    dynamics.step(
      dynamics.cars.map(() => ({ throttle: 0, brake: 0, steer: 0, handbrake: false })),
      [TUNES[selected], ...rivals.map((r) => TUNES[r.tune])],
    );
  player.render(car, parts.wheels || [], 1);
  rivals.forEach((r) => r.physical!.render(r.root, r.wheels, 1));

  $('garage').hidden = true;
  $('modal').hidden = true;
  $('race-hud').hidden = false;
  document.body.classList.add('racing', 'cinematic-intro');
  $('intro-title').textContent = circuit.name;
  $('intro-subtitle').textContent =
    raceMode.label + '  /  ' + modeDetail(raceMode) + '  /  ' + car.userData.modelName;
  $('intro-overlay').hidden = false;
  $('start-lights').hidden = true;
  launchPressedAt = null;
  launchPenalty = 0;
  setNotice(`${circuit.name.toUpperCase()} · ${raceMode.label}`, INTRO_SECONDS);
  world!.setLights(0);
  world!.setGuide(false);
  $('camera').innerHTML = 'CHASE CAM <span>C</span>';
  $('notice').style.display = 'none';
  $('best').textContent = formatTime(bestLap);
  $('drive-status').textContent =
    car.userData.modelName.toUpperCase() + ' / ' + ['ROAD', 'CIRCUIT', 'DRIFT'][selected];
  $('results').innerHTML = '';
  snapCamera();
  audio.start();
}
function beginLights() {
  document.body.classList.remove('cinematic-intro');
  mode = 'countdown';
  countdown = LIGHTS_SECONDS;
  countBeep = 0;
  if (!showcase)
    setNotice(
      touchDevice ? 'TAP GAS ON “1” FOR A PERFECT START' : 'HIT THE GAS ON “1” FOR A PERFECT START',
      LIGHTS_SECONDS,
    );
  document.querySelectorAll('#start-lights i').forEach((el) => el.classList.remove('lit'));
  $('intro-overlay').hidden = true;
  snapCamera();
}
$('skip-intro').onclick = () => {
  if (mode === 'intro') beginLights();
};
/** On phones, go fullscreen and hold landscape for the race where the browser allows it. */
function phoneFullscreen() {
  if (!touchDevice || document.fullscreenElement) return;
  const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const request = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
  Promise.resolve(request?.())
    .then(() =>
      (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })
        .lock?.('landscape')
        .catch(() => {}),
    )
    .catch(() => {});
}
$('start').onclick = () => {
  phoneFullscreen();
  startRace();
};
$('showcase').onclick = () => {
  phoneFullscreen();
  startRace(true);
};
$('rev').onclick = () => audio.rev(selectedModel);
$('sound').onclick = () => {
  const muted = audio.toggle();
  $<HTMLButtonElement>('rev').disabled = muted;
  $('rev').title = muted ? 'Turn sound on to preview the engine' : 'Hear the selected engine';
  $('sound').textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  $('sound').setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
};
function pauseRace() {
  if (mode !== 'racing' && mode !== 'countdown' && mode !== 'intro') return;
  document.body.classList.remove('stunt-cinematic');
  stuntHud.classList.remove('visible');
  pausedFrom = mode;
  mode = 'paused';
  clearInput();
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = circuit.name + ' / ' + raceMode.label;
  $('modal-title').textContent = 'Race paused';
  $('modal-copy').textContent =
    car.userData.modelName + '  ·  ' + formatTime(time) + '  ·  P' + lastPlace;
  $('results').innerHTML = '';
  $('resume').hidden = false;
  $('resume').textContent = 'BACK TO THE RACE ↗';
}
$('pause').onclick = pauseRace;
$('resume').onclick = () => {
  if (mode === 'paused') {
    mode = pausedFrom;
    $('modal').hidden = true;
    accumulator = 0;
  }
};
$('restart').onclick = () => startRace(showcase);
$('garage-button').onclick = () => {
  mode = 'garage';
  effects?.reset();
  damageRigs.forEach((r) => r.reset());
  document.body.classList.remove('boosting', 'stunt-cinematic');
  stuntHud.classList.remove('visible');
  $('impact-flash').style.opacity = '0';
  clearInput();
  $('modal').hidden = true;
  $('race-hud').hidden = true;
  $('garage').hidden = false;
  document.body.classList.remove('racing', 'cinematic-intro');
  $('intro-overlay').hidden = true;
  $('start-lights').hidden = true;
  world?.scene.remove(car);
  garageScene.add(car);
  car.position.set(0, groundOffset, 0);
  car.rotation.set(0, 0, 0);
  parts.wheels?.forEach((w, i) => {
    resetWheel(w);
    w.position.y = player.mounts[i].y;
    if (w.position.z > 0) setWheelMotion(w, 0, -0.19);
  });
  if (parts.taillightMaterial) parts.taillightMaterial.emissiveIntensity = 0.85;
  const shell = bodyVisual;
  shell.rotation.set(0, 0, 0);
  camera.fov = 40;
  camera.updateProjectionMatrix();
  camera.position.set(5.22, 1.86, 5.52);
  controls.enabled = true;
  resize();
  bayCamera.reset(true);
};
function cycleCamera() {
  view = (view + 1) % 3;
  $('camera').innerHTML = `${['CHASE CAM', 'BONNET CAM', 'CINEMATIC CAM'][view]} <span>C</span>`;
}
$('camera').onclick = cycleCamera;
function reset() {
  pressureControls.reset();
  if (mode !== 'racing') return;
  restoreCheckpoint(player, safeCheckpoint(road.distance));
  state = player.state;
  state.draft = 0;
  playerDriver.reset(0);
  player.render(car, parts.wheels || [], 1);
  road = track.nearest(state.x, state.z);
  moveProgressToCheckpoint(progress, road.distance);
  impact = 0;
  snapCamera();
  setNotice('BACK ON TRACK · GO GET THEM', 2);
  commentate('recover');
}
$('reset').onclick = reset;
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && mode !== 'garage')
    e.preventDefault();
  if (e.repeat || preparingRace) return;
  if (
    mode === 'garage' &&
    !document.querySelector('dialog[open]') &&
    ['arrowleft', 'arrowright'].includes(k)
  ) {
    const i = BMW_MODELS.findIndex((m) => m.id === selectedModel);
    document
      .querySelector<HTMLButtonElement>(
        `[data-car-model="${BMW_MODELS[(i + (k === 'arrowleft' ? -1 : 1) + BMW_MODELS.length) % BMW_MODELS.length].id}"]`,
      )
      ?.click();
    return;
  }
  if (k === 'enter' && mode === 'intro') {
    $('skip-intro').click();
    return;
  }
  if (k === 'escape') {
    if (mode === 'paused') $('resume').click();
    else pauseRace();
    return;
  }
  if (mode === 'racing') {
    if (
      showcase &&
      [
        'w',
        'a',
        's',
        'd',
        'arrowup',
        'arrowdown',
        'arrowleft',
        'arrowright',
        ' ',
        'shift',
        'n',
      ].includes(k)
    ) {
      showcase = false;
      setNotice('YOUR TURN · MAKE IT COUNT');
    }
    if (k === 'c') cycleCamera();
    if (k === 'l') {
      guideEnabled = !guideEnabled;
      world!.setGuide(guideEnabled);
      setNotice(`RACING LINE ${guideEnabled ? 'ON' : 'OFF'}`, 1.5);
    }
    if (k === 'r') reset();
    if (k === 'h') {
      audio.horn();
      commentate('horn');
    }
  }
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => {
  clearInput();
  pauseRace();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRace();
});
document.querySelectorAll<HTMLButtonElement>('[data-drive]').forEach((b) => {
  const key = b.dataset.drive!;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    if (showcase) {
      showcase = false;
      setNotice('YOUR TURN · MAKE IT COUNT');
    }
    touch.add(key);
    b.classList.add('pressed');
  });
  const release = () => {
    touch.delete(key);
    b.classList.remove('pressed');
  };
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('lostpointercapture', release);
});
/** Throttle the driver is actually pressing, without the touch auto-gas. */
function heldThrottle() {
  return keys.has('w') || keys.has('arrowup') || touch.has('throttle');
}
function input() {
  const brake = keys.has('s') || keys.has('arrowdown') || touch.has('brake');
  return {
    // On touch screens the car accelerates by itself until the brake is held.
    throttle: heldThrottle() || (touchDevice && !brake) ? 1 : 0,
    brake: brake ? 1 : 0,
    steer:
      (keys.has('a') || keys.has('arrowleft') || touch.has('left') ? 1 : 0) -
      (keys.has('d') || keys.has('arrowright') || touch.has('right') ? 1 : 0),
    handbrake: keys.has(' ') || touch.has('handbrake'),
    nitro: keys.has('shift') || keys.has('n') || touch.has('nitro'),
  };
}
function finishRace() {
  mode = 'finished';
  clearInput();
  const isStunt = raceMode.id === 'stunt';
  if (isStunt) time = Math.min(time, raceMode.seconds);
  const placement =
    1 +
    rivals.filter((r) =>
      isStunt ? r.physical!.stunt.score > player.stunt.score : r.finished && r.finishTime < time,
    ).length;
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = `${raceMode.label} / COMPLETE`;
  $('modal-title').textContent =
    placement === 1
      ? isStunt
        ? player.stunt.score > 0
          ? 'AIRBORNE KING.'
          : 'TAKE THE LEAP.'
        : 'VICTORY.'
      : `P${placement}. Keep pushing.`;
  $('modal-copy').textContent = isStunt
    ? `${player.stunt.score.toLocaleString()} PTS · ${player.stunt.landings} landings · ${raceMode.seconds} seconds`
    : `${finishStamp(time)} race time · ${Math.round(topSpeed * 3.6)} km/h top speed · ${BMW_MODELS.find((m) => m.id === selectedModel)!.name}`;
  $('resume').hidden = true;
  const leaderTime = Math.min(time, ...rivals.filter((r) => r.finished).map((r) => r.finishTime));
  const rows = isStunt
    ? [
        ...rivals.map((r) => ({
          name: r.name,
          value: `${r.physical!.stunt.score.toLocaleString()} PTS`,
          rank: r.physical!.stunt.score,
          you: false,
        })),
        {
          name: 'YOU',
          value: `${player.stunt.score.toLocaleString()} PTS`,
          rank: player.stunt.score,
          you: true,
        },
      ].sort((a, b) => b.rank - a.rank || Number(b.you) - Number(a.you))
    : [
        ...rivals
          .filter((r) => r.finished)
          .map((r) => ({
            name: r.name,
            value: finishLabel(r.finishTime, leaderTime),
            you: false,
            stamp: r.finishTime,
          })),
        { name: 'YOU', value: finishLabel(time, leaderTime), you: true, stamp: time },
        ...rivals
          .filter((r) => !r.finished)
          .sort((a, b) => b.distance - a.distance)
          .map((r) => ({ name: r.name, value: 'ON TRACK', you: false, stamp: Infinity })),
      ].sort((a, b) => a.stamp - b.stamp || Number(b.you) - Number(a.you));
  $('splits').innerHTML = isStunt
    ? ''
    : sectors.times
        .map((seconds, i) => `<div>S${i + 1}<b>${formatTime(seconds)}</b></div>`)
        .join('');
  $('results').innerHTML = rows
    .map(
      (r, i) =>
        `<div class="${r.you ? 'you' : ''}"><span>${String(i + 1).padStart(2, '0')} &nbsp; ${r.name}</span><b>${r.value}</b></div>`,
    )
    .join('');
  $('results').querySelector('.you')?.scrollIntoView({ block: 'nearest' });
  if (placement === 1) audio.victory();
  commentate(placement === 1 ? 'win' : 'lose', true);
}
let activeDrive: DriveInput = input();
function handleImpact(event: PhysicalImpact) {
  for (const id of [event.a, event.b])
    if (
      id > 0 &&
      time - (rivalImpactTimes.get(id) ?? -10) > 0.16 &&
      registerCrash(dynamics.cars[id].state, event.speed)
    )
      rivalImpactTimes.set(id, time);

  if (
    event.speed > 0.3 &&
    event.speed < 7 &&
    (event.a < 0 || event.b < 0) &&
    (event.a === 0 || event.b === 0) &&
    Math.abs(state.speed) > 12 &&
    scrapeCooldown <= 0
  ) {
    effects?.impact(
      new THREE.Vector3(event.x, event.y, event.z),
      new THREE.Vector3(event.nx, 0, event.nz),
      3,
    );
    scrapeCooldown = 0.06;
  }
  if (event.speed > 2) {
    const existing = pendingImpacts.findIndex((e) => e.a === event.a && e.b === event.b);
    if (existing < 0) pendingImpacts.push(event);
    else if (event.speed > pendingImpacts[existing].speed) pendingImpacts[existing] = event;
  }
  if (event.a === 0 || event.b === 0) {
    impact = Math.max(impact, Math.min(1, event.speed / 20));
    impactFlash = Math.max(impactFlash, Math.min(0.65, event.speed / 40));
    if (impactCooldown <= 0 && registerCrash(state, event.speed)) {
      impactCooldown = 0.16;
      audio.crash(event.speed);
      if (event.speed > 10) crashSlowMo = 0.14;
      if (state.wrecked > 0) {
        setNotice('HEAVY IMPACT · R TO RECOVER', 2);
        commentate('wrecked', true);
      } else if (event.speed > 8) {
        setNotice('CONTACT · BODY DAMAGE', 1.1);
        commentate('crash');
      }
    }
  }
}
function flushImpactEffects() {
  const strongest = new Map<
    number,
    { point: THREE.Vector3; direction: THREE.Vector3; speed: number }
  >();
  for (const event of pendingImpacts) {
    const point = new THREE.Vector3(event.x, event.y, event.z),
      direction = new THREE.Vector3(event.nx, 0, event.nz).multiplyScalar(event.b < 0 ? -1 : 1);
    effects?.impact(point, direction, event.speed);
    for (const [index, sign] of [
      [event.a, 1],
      [event.b, -1],
    ])
      if (index >= 0 && event.speed > (strongest.get(index)?.speed || 4))
        strongest.set(index, {
          point,
          direction: direction.clone().multiplyScalar(sign),
          speed: event.speed,
        });
  }
  for (const [index, hit] of strongest) damageRigs[index]?.hit(hit.point, hit.direction, hit.speed);
  pendingImpacts.length = 0;
}
const separation = new THREE.Vector3();
function physics(dt: number) {
  impactCooldown = Math.max(0, impactCooldown - dt);
  const checkpoint = playerRecovery.update(player, track, dt, showcase || input().throttle > 0);
  if (checkpoint !== null) {
    time += 3;
    const point = track.at(checkpoint);
    road = track.nearest(point.p.x, point.p.z);
    reset();
    setNotice('CHECKPOINT RECOVERY · +3s', 2);
  }
  scrapeCooldown = Math.max(0, scrapeCooldown - dt);
  const traffic = [
    { id: 0, distance: progress.progress, lane: road.offset, speed: state.speed },
    ...rivals.map((r, i) => ({ id: i + 1, distance: r.distance, lane: r.lane, speed: r.speed })),
  ];
  if (raceMode.id === 'stunt') {
    const upcoming = RAMPS.find(
      (ramp) =>
        road.distance > ramp.distance - 150 && road.distance < ramp.distance + ramp.length + 30,
    );
    playerDriver.preferredLane = upcoming?.lane ?? 1.75;
    playerDriver.fixedLine = !!upcoming;
  }
  let drive = (activeDrive = showcase
    ? playerDriver.command(track, state, progress.progress, progress.progress, traffic, dt)
    : pressureControls.step(input(), state.speed, dt));
  if (launchPenalty > 0) {
    // A jumped start lights up the rear tyres instead of driving the car forward.
    launchPenalty -= dt;
    drive = activeDrive = { ...drive, throttle: drive.throttle * 0.25 };
  }
  const rivalInputs = rivals.map((r) => {
    const c = r.physical!,
      recovery = r.recovery.update(c, track, dt, true);
    if (recovery !== null) {
      restoreCheckpoint(c, recovery);
      moveProgressToCheckpoint(r.lap!, recovery);
      r.distance = r.lap!.progress;
      r.driver.reset(0);
    }
    const command = r.driver.command(track, c.state, r.distance, progress.progress, traffic, dt);
    if (r.brakeMaterial) r.brakeMaterial.emissiveIntensity = command.brake > 0 ? 7.5 : 0.85;
    return command;
  });
  dynamics.step([drive, ...rivalInputs], [TUNES[selected], ...rivals.map((r) => TUNES[r.tune])]);
  for (const r of rivals) {
    const c = r.physical!,
      q = track.nearest(c.state.x, c.state.z);
    const before = r.distance;
    r.lap!.update(q.distance);
    r.distance = r.lap!.progress;
    r.speed = c.state.speed;
    r.lane = q.offset;
    if (!r.finished && raceMode.laps > 0 && r.distance >= track.length * raceMode.laps) {
      r.finished = true;
      r.finishTime = crossingTime(before, r.distance, track.length * raceMode.laps, time, dt);
    }
  }
  road = track.nearest(state.x, state.z, road.index);
  let draft = 0;
  for (const [i, r] of rivals.entries()) {
    const delta = separation.subVectors(r.physical!.current.position, player.current.position);
    const ahead = delta.dot(player.forward),
      side = Math.abs(delta.dot(player.right));
    if (
      player.grounded >= 2 &&
      r.physical!.grounded >= 2 &&
      !r.finished &&
      !drive.brake &&
      !drive.nitro &&
      !state.wrecked
    )
      draft = Math.max(
        draft,
        wakeStrength(
          ahead,
          side,
          Math.abs(delta.y),
          player.forward.dot(r.physical!.forward),
          state.speed,
          r.speed,
        ),
      );
    const previousAhead = nearMissAhead.get(i) ?? ahead;
    if (
      previousAhead > 0 &&
      ahead <= 0 &&
      side > 2 &&
      side < 3.8 &&
      Math.abs(delta.y) < 1 &&
      state.speed > 18 &&
      time - (nearMissTimes.get(i) ?? -10) > 3 &&
      impactCooldown === 0
    ) {
      rewardNitro(state, 0.18);
      nearMissTimes.set(i, time);
      setNotice('NEAR MISS · +NITRO', 1.1);
      commentate('near-miss');
    }
    nearMissAhead.set(i, ahead);
  }
  state.draft = THREE.MathUtils.damp(state.draft ?? 0, draft, 8, dt);
  if (draft > 0) rewardNitro(state, draft * 0.14 * dt);
  const before = progress.progress;
  const crossed = progress.update(road.distance);
  const lineTime = crossed
    ? crossingTime(before, progress.progress, progress.laps * track.length, time, dt)
    : time;
  if (raceMode.laps) {
    const split = sectors.cross(progress.progress, lineTime);
    if (split) {
      const delta = Number.isFinite(split.delta)
        ? (split.delta > 0 ? ' +' : ' ') + split.delta.toFixed(2) + 's'
        : '';
      $('sector-clock').hidden = false;
      $('sector-clock').textContent =
        'S' + (split.index + 1) + '   ' + formatTime(split.seconds) + delta;
      $('sector-clock').classList.toggle('slower', split.delta > 0);
    }
  }
  if (crossed) {
    const lapTime = lineTime - lapStart;
    lapStart = lineTime;
    if (lapTime < bestLap) {
      bestLap = lapTime;
      if (!showcase)
        try {
          localStorage.setItem(
            `m-drive-best-${circuit.id}-${selectedModel}-${selected}-${raceMode.id}`,
            String(bestLap),
          );
        } catch {}
      $('best').textContent = formatTime(bestLap);
    }
    if (raceMode.laps > 0 && isRaceComplete(raceMode, progress.laps, time)) {
      time = lineTime;
      finishRace();
    } else if (raceMode.laps > 0)
      setNotice(
        `${progress.laps === raceMode.laps - 1 ? 'FINAL LAP' : `LAP ${progress.laps + 1}`} · ${formatTime(lapTime)}`,
        3,
      );
  }
  if (mode === 'racing' && raceMode.seconds && time >= raceMode.seconds) {
    if (player.stunt.active && !finalStuntNotice) {
      finalStuntNotice = true;
      setNotice('FINAL STUNT · STICK THE LANDING', 3);
    }
    if (isRaceComplete(raceMode, progress.laps, time, player.stunt.active)) finishRace();
  }
  topSpeed = Math.max(topSpeed, state.speed);
}
const hud = createLegacyHud(track);
const frameProfiler = new FrameProfiler(location.search.includes('bench'));
function updateRace(dt: number) {
  if (mode === 'intro') {
    introTime += dt;
    if (introTime >= INTRO_SECONDS) beginLights();
  }
  if (mode === 'countdown') {
    countdown -= dt;
    const n = startLightCount(countdown);
    if (n !== countBeep) {
      // Big 3 · 2 · 1 in the middle of the screen; the gantry fills up in step.
      $('countdown').textContent = String(4 - n);
      $('countdown').classList.remove('pop');
      void $('countdown').offsetWidth;
      $('countdown').classList.add('pop');
      world!.setLights(Math.round((n * 5) / 3));
      countBeep = n;
      audio.beep(440);
    }
    // The hot lap times its launch perfectly; players have to earn it.
    const gas = showcase ? countdown < 0.3 : heldThrottle();
    if (gas && launchPressedAt === null) launchPressedAt = countdown;
    if (!gas) launchPressedAt = null;
    if (countdown <= 0) {
      mode = 'racing';
      goTimer = 0.85;
      world!.setLights(0, true);
      world!.setGuide(guideEnabled);
      $('countdown').textContent = 'GO!';
      $('countdown').classList.remove('pop');
      void $('countdown').offsetWidth;
      $('countdown').classList.add('pop');
      audio.beep(880);
      const launch = launchResult(launchPressedAt);
      if (launch === 'perfect') {
        player.body.applyImpulse(player.forward.clone().multiplyScalar(1450 * 9), true);
        rewardNitro(state, 0.3);
        setNotice('PERFECT START · +BOOST', 1.8);
        commentate('perfect-start', true);
      } else if (launch === 'wheelspin') {
        launchPenalty = 0.8;
        setNotice('TOO EARLY · WHEELSPIN', 1.4);
        commentate('wheelspin', true);
      } else commentate('start', true);
      if (showcase || launch === 'none')
        setNotice(
          showcase
            ? touchDevice
              ? 'HOT LAP · TAP A CONTROL TO DRIVE'
              : 'HOT LAP · WASD TO TAKE CONTROL'
            : `${modeDetail(raceMode)} · ${raceMode.id === 'stunt' ? 'CHASE THE SCORE' : 'MAKE IT COUNT'}`,
          2.2,
        );
    }
  }
  if (goTimer > 0) {
    goTimer -= dt;
    if (goTimer <= 0) {
      $('countdown').textContent = '';
      world!.setLights(0);
    }
  }
  if (mode === 'racing') {
    accumulator += dt * Math.min(crashSlowMo > 0 ? 0.2 : 1, player.stunt.timeScale);
    crashSlowMo = Math.max(0, crashSlowMo - dt);
    let steps = 0;
    while (accumulator >= PHYSICS_STEP && steps++ < 6 && mode === 'racing') {
      time += PHYSICS_STEP;
      physics(PHYSICS_STEP);
      accumulator -= PHYSICS_STEP;
    }
    accumulator = Math.min(accumulator, PHYSICS_STEP);
  } else accumulator = 0;
  frameProfiler.mark('physics');
  const alpha = mode === 'racing' ? accumulator / PHYSICS_STEP : 1;
  player.render(car, parts.wheels || [], alpha);
  const renderForward = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion);
  const yaw = Math.atan2(-renderForward.x, -renderForward.z);
  const x = car.position.x,
    z = car.position.z;
  contactShadows[0].position.set(x, track.heightAt(x, z, road.index) + 0.018, z);
  alignShadow(contactShadows[0], yaw, road);
  contactShadows[0].visible = player.grounded > 0;
  const braking = mode === 'racing' && activeDrive.brake > 0.05 && state.gear >= 0;
  tailSpill.update(
    contactShadows[0],
    BMW_MODELS.find((m) => m.id === selectedModel)!.length,
    braking ? 1 : circuit.theme === 'pass' ? 0.19 : 0,
    mode === 'racing' ? state.boost : 0,
    dt,
  );
  if (parts.taillightMaterial) parts.taillightMaterial.emissiveIntensity = braking ? 7.5 : 0.85;
  rivals.forEach((r, i) => {
    r.physical!.render(r.root, r.wheels, alpha);
    r.exhaust?.update(dt, mode === 'racing' ? r.physical!.state.boost : 0);
    const distance = r.root.position.distanceTo(car.position);
    r.root.visible = distance < 180;
    r.detail?.(
      distance,
      activeTier === 'high' ? 36 : activeTier === 'medium' ? 27 : activeTier === 'sport' ? 14 : 19,
    );
    const cast = distance < (activeTier === 'high' ? 29 : activeTier === 'medium' ? 23 : 15);
    if (cast !== r.castingShadow) {
      r.castingShadow = cast;
      r.shadowMeshes.forEach((m) => (m.castShadow = cast));
    }
    contactShadows[i + 1].visible = r.root.visible && r.physical!.grounded > 0;
    contactShadows[i + 1].position.set(
      r.root.position.x,
      track.heightAt(r.root.position.x, r.root.position.z) + 0.018,
      r.root.position.z,
    );
    alignShadow(contactShadows[i + 1], r.physical!.state.yaw, track.at(r.distance));
  });
  if (mode === 'racing' && spray) {
    // Mud, water and dirt spray from every nearby car; broken tarmac rattles the camera.
    dynamics.cars.forEach((c, i) => {
      if (
        c.grounded < 2 ||
        Math.abs(c.state.speed) < 6 ||
        (i > 0 && c.current.position.distanceToSquared(player.current.position) > 90 ** 2)
      )
        return;
      const kind = c.surface;
      if (track.offroad && !kind) return;
      if (track.offroad || (circuit.theme === 'pass' && !kind)) {
        spray!.wake(
          c.current.position,
          c.velocity,
          c.forward,
          c.right,
          dt,
          kind === 'broken' ? undefined : kind,
        );
        return;
      }
      if (!kind || kind === 'broken') return;
      spray!.emit(kind, c.current.position, c.velocity, kind === 'water' ? 3 : 2);
    });
    if (player.surface === 'broken' && Math.abs(state.speed) > 14)
      impact = Math.max(impact, 0.035 + Math.random() * 0.03);
    if (player.surface !== surfaceAnnounced) {
      if (player.surface === 'mud' || player.surface === 'water') commentate(player.surface);
      surfaceAnnounced = player.surface;
    }
    const cut = circuitRuntime.onShortcut(state.x, state.z, 0);
    if (cut && !shortcutAnnounced) {
      setNotice(`SHORTCUT · ${cut.spec.id}`, 1.6);
      commentate('shortcut', true);
    }
    shortcutAnnounced = !!cut;
  }
  spray?.update(dt);
  if (props && dynamics.movedProps.size) {
    props.update(dynamics.props, dynamics.movedProps);
    dynamics.movedProps.clear();
  }
  frameProfiler.mark('poses');
  flushImpactEffects();
  frameProfiler.mark('damage');
  tyreFeedback.update(player, dt, activeDrive.handbrake);
  player.stunt.visual(dt);
  document.body.classList.toggle(
    'stunt-cinematic',
    mode === 'racing' && player.stunt.cinematicRemaining > 0,
  );
  stuntHud.classList.toggle(
    'visible',
    mode === 'racing' && (player.stunt.active || player.stunt.landingFlash > 0),
  );
  const stuntText = !stuntHud.classList.contains('visible')
    ? lastStuntText
    : player.stunt.active
      ? `<small>${player.stunt.ramp?.id}</small><strong>AIR TIME <b>${player.stunt.airtime.toFixed(2)}s</b></strong><span>${Math.floor(player.stunt.rotation / (Math.PI * 2))} ROLLS · ${player.stunt.score.toLocaleString()} PTS</span>`
      : `<small>${player.stunt.perfect ? 'PERFECT LANDING' : 'TOUCHDOWN'}</small><strong>+${player.stunt.lastAward} <b>PTS</b></strong><span>${player.stunt.score.toLocaleString()} TOTAL</span>`;
  if (stuntText !== lastStuntText) {
    stuntHud.innerHTML = lastStuntText = stuntText;
  }
  frameProfiler.mark('tyres-and-stunt-hud');
  impact = raceCamera.update(
    {
      mode,
      introTime,
      car,
      yaw,
      state,
      view,
      rivals,
      road,
      impact,
      timeScale: Math.min(crashSlowMo > 0 ? 0.2 : 1, player.stunt.timeScale),
      lateralG: player.lateralG,
      verticalSpeed: player.velocity.y,
      air: mode === 'racing' && player.grounded === 0 ? 1 : 0,
    },
    dt,
  );
  renderCamera = stuntDirector.update(camera, car, player.stunt, rivals, dt);
  const sun = world!.sun;
  sun.shadow.autoUpdate = activeTier !== 'sport';
  const shadowTime = performance.now();
  if (sun.shadow.autoUpdate || shadowTime - lastShadow >= 1000 / 60 - 1) {
    followShadow(sun, world!.sunOffset, car.position);
    sun.shadow.needsUpdate = true;
    lastShadow = shadowTime;
  }
  world!.update(road.distance, state.speed, activeDrive.brake, dt);
  effects?.update(dt, mode === 'racing' ? state.boost : 0);
  impactFlash *= Math.exp(-6 * dt);
  $('impact-flash').style.opacity = String(impactFlash);
  document.body.classList.toggle('boosting', mode === 'racing' && state.boost > 0.25);
  updatePaceNote();
  if (commentaryTimer > 0) {
    commentaryTimer -= dt;
    if (commentaryTimer <= 0) $('commentary').classList.remove('visible');
  }
  if (noticeTimer > 0) {
    noticeTimer -= dt;
    if (noticeTimer <= 0) $('notice').style.display = 'none';
  }
  frameProfiler.mark('camera-and-effects');
  const place =
    hud.update(
      {
        state,
        progress,
        time,
        mode,
        rivals,
        raceMode,
        score: player.stunt.score,
        redline: engines[selectedModel].limit,
      },
      mode === 'finished' ? 1 : dt,
    ) ?? lastPlace;
  if (place !== lastPlace && mode === 'racing' && raceMode.id !== 'stunt' && time > 4) {
    if (place === 1) commentate('first');
    else if (place === RACE_GRID.length) commentate('last');
    else commentate(place < lastPlace ? 'overtake' : 'overtaken');
  }
  lastPlace = place;
  audio.update(
    mode === 'racing' || mode === 'countdown' || mode === 'intro' ? dynamics.cars : [],
    state.gear < 0 ? activeDrive.brake : activeDrive.throttle,
    circuit.theme === 'pass',
  );
}
function resize() {
  scaleCanvas();
  invalidateGarage();
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (mode === 'garage') {
    const portrait = innerWidth < 760 && innerHeight > innerWidth;
    const compact = innerHeight <= 560 && !portrait;
    const aspect = innerWidth / innerHeight;
    camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan((portrait ? 0.394 : compact ? 0.75 : Math.max(0.55, aspect * 0.325)) / aspect),
    );
    camera.updateProjectionMatrix();
    controls.target.set(0, 0.73, 0);
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      portrait ? 0 : -innerWidth * (compact ? 0.183 : 0.156),
      innerHeight * (portrait ? 0.26 : compact ? 0.15 : 0.104),
      innerWidth,
      innerHeight,
    );
  } else camera.clearViewOffset();
}
window.addEventListener('resize', resize);
const autoQuality = new AutoQuality();
const qualityOptions = ['auto', 'sport', 'high', 'medium', 'low'] as const;
function preferredQuality() {
  if (new URLSearchParams(location.search).get('fps') === '120') return 'sport';
  try {
    const saved = localStorage.getItem('m-drive-graphics');
    return qualityOptions.find((q) => q === saved) ?? 'auto';
  } catch {
    return 'auto';
  }
}
let quality: 'auto' | QualityTier = preferredQuality(),
  activeTier: QualityTier = 'medium',
  pixelRatio = 1,
  frameAverage = 1 / 60,
  metricsTime = 0,
  metricsFrames = 0;
function scaleCanvas() {
  pixelRatio = renderScale(
    activeTier,
    innerWidth,
    innerHeight,
    devicePixelRatio,
    mode === 'garage' && !preparingRace,
  );
  if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
}
function applyQuality(tier: QualityTier) {
  invalidateGarage();
  activeTier = tier;
  polished.visible = tier !== 'low' && renderer.extensions.has('EXT_color_buffer_float');
  scaleCanvas();
  if (world && world.sun.shadow.mapSize.x !== QUALITY_SETTINGS[tier].shadow) {
    world.sun.shadow.mapSize.setScalar(QUALITY_SETTINGS[tier].shadow);
    world.sun.shadow.map?.dispose();
    world.sun.shadow.map = null;
  }
  finishPass.setQuality(tier);
  $('quality').textContent =
    quality === 'sport'
      ? 'SPORT / 120 HZ'
      : quality === 'auto'
        ? `QUALITY AUTO / ${tier.toUpperCase()}`
        : `QUALITY ${tier.toUpperCase()}`;
}
$('quality').onclick = () => {
  quality = qualityOptions[(qualityOptions.indexOf(quality) + 1) % qualityOptions.length];
  const url = new URL(location.href);
  if (url.searchParams.has('fps')) {
    url.searchParams.delete('fps');
    history.replaceState(history.state, '', url);
  }
  try {
    localStorage.setItem('m-drive-graphics', quality);
  } catch {}
  applyQuality(quality === 'auto' ? autoQuality.tier : quality);
};
if (touchDevice) autoQuality.tier = 'low';
applyQuality(quality === 'auto' ? autoQuality.tier : quality);
resize();
let bench: HTMLOutputElement | undefined;
if (location.search.includes('bench')) {
  bench = document.createElement('output');
  bench.id = 'bench';
  bench.style.cssText =
    'position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:90;white-space:pre;background:#001b;color:#dfc;font:11px monospace;padding:8px;pointer-events:none';
  document.body.append(bench);
}
function samplePerformance(dt: number) {
  if (dt <= 0 || dt > 0.5 || document.hidden) return;
  frameAverage += (dt - frameAverage) * 0.03;
  metricsTime += dt;
  metricsFrames++;
  if (quality === 'auto' && mode === 'racing') {
    const next = autoQuality.sample(dt);
    if (next) applyQuality(next);
  }
  if (metricsTime > 1) {
    $('performance').textContent = `${Math.round(metricsFrames / metricsTime)} FPS`;
    if (bench)
      bench.textContent = `${Math.round(metricsFrames / metricsTime)} FPS · ${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles / 1000)}k triangles · DPR ${pixelRatio.toFixed(2)}\n${mode} · ${world?.spectators || 0} spectators · ${Math.round(state.speed * 3.6)} km/h · road ${road.distance.toFixed(1)}m · frame ${(frameAverage * 1000).toFixed(1)} ms`;
    metricsTime = 0;
    metricsFrames = 0;
  }
}
let lastShadow = -Infinity;
let previous = performance.now();
function animate(now: number) {
  requestAnimationFrame(animate);
  frameProfiler.begin();
  const elapsed = (now - previous) / 1000;
  const dt = Math.min(elapsed, 0.1);
  previous = now;
  samplePerformance(elapsed);
  renderer.info.reset();
  if (mode === 'garage') {
    renderer.toneMappingExposure = 1.04;
    renderer.toneMapping = THREE.AgXToneMapping;
    bayCamera.update(dt);
    audio.update([]);
    const rpm = audio.previewRpm;
    if (rpm || bodyVisual?.rotation.z) invalidateGarage();
    if (bodyVisual)
      bodyVisual.rotation.z = rpm
        ? -0.004 * Math.min(1, rpm / 5000) + 0.0014 * Math.sin(now * 0.055)
        : 0;
    const label = rpm ? Math.round(rpm / 50) * 50 + ' RPM' : 'Rev engine';
    if ($('rev-label').textContent !== label) $('rev-label').textContent = label;
    if (garageDirty && bodyVisual && !preparingRace) {
      renderer.render(garageScene, camera);
      garageDirty = false;
    }
  } else {
    renderer.toneMappingExposure = circuit.sky.exposure;
    if (camera.view?.enabled) camera.clearViewOffset();
    if (mode !== 'paused' && mode !== 'finished') updateRace(dt);
    else audio.update([]);
    frameProfiler.mark('hud-and-audio');
    finishPass.render(
      world!.scene,
      renderCamera,
      state.speed,
      mode === 'racing' ? state.boost : 0,
      impactFlash,
    );
  }
  frameProfiler.mark('render');
  frameProfiler.end(time);
}
requestAnimationFrame(animate);
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  pauseRace();
  $('modal').hidden = false;
  $('modal-title').textContent = 'Graphics interrupted.';
  $('modal-copy').textContent = 'Reload this page to restore the driving session.';
  $('resume').hidden = true;
});

if (location.search.includes('bench'))
  Object.defineProperty(window, '__raceQA', {
    get: () => ({
      loading: bootTiming,
      garageWheelBottoms:
        mode === 'garage'
          ? (parts.wheels || []).map(
              (wheel) => wheel.position.y + car.position.y - (wheel.userData.rollingRadius || 0.35),
            )
          : [],
      cinematicShot: stuntDirector.shot,
      stuntsAvailable: RAMPS.length > 0,
      milestones: player?.stunt.milestones,
      stuntPhase: player?.stunt.phase,
      stunt: player
        ? {
            airtime: player.stunt.airtime,
            score: player.stunt.score,
            perfect: player.stunt.perfect,
            landings: player.stunt.landings,
            rotation: player.stunt.rotation,
            ramp: player.stunt.ramp?.kind,
            cinematicRemaining: player.stunt.cinematicRemaining,
          }
        : null,
      mode,
      raceMode: raceMode.id,
      targetLaps: raceMode.laps,
      duration: raceMode.seconds,
      fieldSize: rivals.length + 1,
      carModel: selectedModel,
      carModels: [selectedModel, ...rivals.map((r) => r.modelId)],
      slowFrames: frameProfiler.slow,
      time,
      progress: progress.progress,
      laps: progress.laps,
      grounded: player?.grounded,
      position: player?.current.position.toArray(),
      rotation: player?.current.rotation.toArray(),
      lateralG: player?.lateralG,
      wheelSpeeds: player ? [...player.wheelSpeed] : [],
      wheelLengths: player ? [...player.wheelLength] : [],
      wheelMounts: player?.mounts,
      rivals: rivals.map((r) => ({
        distance: r.distance,
        speed: r.speed,
        grounded: r.physical?.grounded,
        score: r.physical?.stunt.score,
      })),
      speed: state.speed,
      damage: state.damage,
      engine: 'rapier-raycast-vehicle',
      cameraFov: renderCamera.fov,
      qualityTier: activeTier,
      dpr: renderer.getPixelRatio(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      crashSlowMo,
      feedback: tyreFeedback?.stats(),
      boost: state.boost,
      nitro: state.nitro,
    }),
  });
