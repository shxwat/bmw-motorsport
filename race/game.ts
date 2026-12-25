import { ReplayBuffer } from './modes/replay.ts';
import { replayCamera } from './camera/replay.ts';
import { replayControls } from './ui/replay.ts';
import { disposeVenue } from './track/dispose.ts';
import { tyreFriction } from './physics/handling.ts';
import { driverPreferences } from './ui/preferences.ts';
import * as THREE from 'three';
import type { ProceduralModelRuntime } from '../src/createM5Model.ts';
import { resetWheel, setWheelMotion } from '../src/wheel-motion.ts';
import { DrivingAudio } from './audio/driving-audio.ts';
import { createRaceCamera } from './camera/chase.ts';
import {
  INTRO_SECONDS,
  LIGHTS_SECONDS,
  startLightCount,
  launchResult,
} from './camera/start-sequence.ts';
import { createStuntDirector } from './camera/stunt-director.ts';
import { contactShadow } from './fx/contact-shadow.ts';
import { createDisplay } from './fx/display.ts';
import { createRaceEffects } from './fx/effects.ts';
import { FrameProfiler } from './fx/frame-profiler.ts';
import { roadLight } from './fx/road-light.ts';
import { createStage } from './fx/stage.ts';
import { nextFrame, uploadTexturesGradually } from './fx/texture-upload.ts';
import { createTyreFeedback } from './fx/tyre-feedback.ts';
import { loadCollection, preparePlayer, type PreparedCar } from './garage/collection.ts';
import {
  CheckpointRecovery,
  restoreCheckpoint,
  safeCheckpoint,
  moveProgressToCheckpoint,
} from './modes/checkpoint.ts';
import {
  RACE_MODES,
  RACE_GRID,
  RIVAL_SPECS,
  isRaceComplete,
  modeDetail,
  type RaceMode,
} from './modes/config.ts';
import { RacingDriver } from './modes/racing-driver.ts';
import {
  bindRivals,
  prepareRivals,
  resetRivals,
  rivalCommands,
  updateRivalProgress,
  type Rival,
} from './modes/rivals.ts';
import { SectorClock, crossingTime } from './modes/sectors.ts';
import { PHYSICS_STEP } from './physics/constants.ts';
import type { PhysicsCar, RacePhysics, PhysicalImpact } from './physics/engine.ts';
import { engines } from './physics/powertrain.ts';
import { readSetting, saveSetting } from './storage.ts';
import { activateCircuit, circuitById } from './track/circuits.ts';
import { loadCircuitEnvironment, followShadow } from './track/environment.ts';
import { propLayout, createPropVisuals, type PropKind } from './track/props.ts';
import { rallyNotes } from './track/rally.ts';
import { createCircuitRuntime } from './track/runtime.ts';
import { RAMPS } from './track/stunt-layout.ts';
import { makeTrack, createWorld } from './track/world.ts';
import { createSpray } from './track/zones.ts';
import { Commentator, type CommentaryEvent } from './ui/commentator.ts';
import { element as $ } from './ui/dom.ts';
import { createGarage, initialVehicle } from './ui/garage.ts';
import { createHud } from './ui/hud.ts';
import { GamepadReader } from './ui/gamepad.ts';
import { controlKey, DrivingInput } from './ui/input.ts';
import { createRaceSetup } from './ui/race-setup.ts';
import { readGhost, TimeTrial } from './modes/time-trial.ts';
import { createGhost } from './fx/ghost.ts';
import { showTrialResult, showResults } from './ui/results.ts';
import { createDamageRig } from './vehicle/damage.ts';
import { rewardNitro, wakeStrength } from './vehicle/nitro.ts';
import { prewarmGarageCar, prewarmRace } from './vehicle/prewarm.ts';
import {
  BMW_MODELS,
  configureChassis,
  measureMounts,
  type RaceModel,
  type BmwModelId,
} from './vehicle/roster.ts';
import {
  makeVehicle,
  TUNES,
  LapProgress,
  formatTime,
  registerCrash,
  type DriveInput,
} from './vehicle/state.ts';

const loadPhysics = () => import('./physics/engine.ts');
const query = new URLSearchParams(location.search);
let circuit = activateCircuit(
  circuitById(query.get('track') ?? readSetting('m-drive-circuit')),
  query.get('mode') === 'stunt',
);
const touchDevice = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
document.body.classList.toggle('touch-device', touchDevice);
// Repaint only on camera, model, material or viewport changes. This also skips
// the recursive mirror render and the shadow pass while the bay is stationary.
let garageDirty = true;
let stillDirty = true;

const {
  renderer,
  finishPass,
  camera,
  controls,
  garageScene,
  garageShadow,
  polished,
  bayCamera,
  selectLocation,
} = createStage(circuit, $('stage'), invalidateGarage);

function invalidateGarage() {
  stillDirty = true;
  garageDirty = true;
}
controls.addEventListener('change', invalidateGarage);
renderer.domElement.addEventListener('webglcontextrestored', invalidateGarage);
const bootTiming = { firstCarMs: 0, readyMs: 0, switches: [] as number[] };

const collection = loadCollection(initialVehicle());
const collectionSize = BMW_MODELS.length;
const car = new THREE.Group();
const parts: ProceduralModelRuntime['parts'] = {};
let bodyVisual: THREE.Object3D;
garageScene.add(car);
export const audio = new DrivingAudio();
let track = makeTrack(circuit.points, circuit.theme === 'rally');
let circuitRuntime = createCircuitRuntime(circuit, track);
$('track-length').textContent = `${(track.length / 1000).toFixed(1)} KM`;
let spray: ReturnType<typeof createSpray> | undefined;
let shortcutAnnounced = false,
  surfaceAnnounced: string | undefined;
let world: ReturnType<typeof createWorld> | undefined;
let effects: ReturnType<typeof createRaceEffects> | undefined;
let tyreFeedback: ReturnType<typeof createTyreFeedback>;
const playerRecovery = new CheckpointRecovery();
playerRecovery.allowOutside = (x, z) => !!circuitRuntime.onShortcut(x, z);
let playerDriver = new RacingDriver(0, 3.5, 1.04, circuit.zones, circuit.theme === 'pass');
const initialMode = RAMPS.length
  ? 'stunt'
  : query.get('mode') === 'trial'
    ? 'trial'
    : query.get('mode') === 'gp'
      ? 'gp'
      : 'quick';
let raceMode: RaceMode = RACE_MODES.find((mode) => mode.id === initialMode)!;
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
let ready = false;
let groundOffset = 0;
let mode: 'garage' | 'intro' | 'countdown' | 'racing' | 'paused' | 'finished' | 'replay' = 'garage';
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
let practice = false;
let trial: TimeTrial | undefined;
let ghost: ReturnType<typeof createGhost> | undefined;
function clearTrial() {
  ghost?.dispose();
  ghost = undefined;
  trial = undefined;
}
const preferences = driverPreferences();
let replay: ReplayBuffer | undefined;
const frameReplay = replayCamera();
const playback = replayControls(
  () => {
    if (mode !== 'finished' || !replay?.duration) return;
    mode = 'replay';
    $('modal').hidden = true;
    $('replay').hidden = false;
    playback.reset(replay.duration);
    stillDirty = true;
  },
  () => {
    if (mode !== 'replay' || !replay) return;
    mode = 'finished';
    replay.apply(replay.duration);
    $('replay').hidden = true;
    $('modal').hidden = false;
    stillDirty = true;
  },
);
let raceCamera = createRaceCamera(camera, track, circuitRuntime.barrier);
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
  if (noticeTimer > 0) return;
  $('commentary-line').textContent = line;
  $('commentary').classList.add('visible');
  commentaryTimer = 3.4;
});
let paceNote = track.offroad ? rallyNotes(circuit.zones) : undefined;

function updatePaceNote() {
  if (!paceNote || !preferences.coach.checked) return;
  const note = mode === 'racing' ? paceNote(road.distance) : undefined;
  $('commentary').classList.toggle('visible', !!note && noticeTimer <= 0);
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
  if (paceNote || !preferences.coach.checked || (trial && event === 'start')) return;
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
let rivals: Rival[] = [];
const tailSpill = roadLight();
const slopeAxis = new THREE.Vector3(0, 1, 0),
  renderForward = new THREE.Vector3(),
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

const garage = createGarage({
  invalidate: invalidateGarage,
  canSwitch: () => ready && !preparingRace && mode === 'garage',
  activate: activateModel,
  onSwitch: (ms) => bootTiming.switches.push(ms),
});
const setup = createRaceSetup(
  circuit,
  raceMode,
  (choice, option) => {
    raceMode = option;
    selectLocation(choice.theme);
  },
  () => {
    display.resize();
    bayCamera.reset();
  },
  {
    build: () => `${$('car-caption').textContent} · ${garage.tuneLabel}`,
    lap: (id, length) => readGhost(bestLapKey(id, 'trial'), length),
  },
);
$('car-prev').onclick = () => garage.cycle(-1);
$('car-next').onclick = () => garage.cycle(1);

function activateModel(prepared: PreparedCar) {
  const id = prepared.model.id;
  const spec = BMW_MODELS.find((m) => m.id === id)!;
  const model = prepared.model;
  prepared.damage.reset();
  model.wheels.forEach(resetWheel);
  if (bodyVisual) bodyVisual.rotation.z = 0;
  modelVisual.clear();
  modelVisual.add(model.root);
  audio.stopRev();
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

  damageRigs[0] = prepared.damage;
  if (racePrepared && player) {
    player.configureWheels(model.mounts);
    configureChassis(player, model.id, model.mounts);
  }
  effects?.setExhaustPoints(model.exhaust);
}
const loadTimeout = window.setTimeout(() => {
  if (!ready) {
    $('start-label').textContent = 'MODEL STILL LOADING…';
  }
}, 20000);

async function prepareGarage() {
  $('start-label').textContent = 'LOADING CAR';
  const selectedAsset = await collection.initial;
  clearTimeout(loadTimeout);
  if (!selectedAsset.model) {
    $('start-label').textContent = 'CAR FAILED TO LOAD · RELOAD TO RETRY';
    console.error(selectedAsset.error);
    return;
  }
  models.set(selectedAsset.model.id, selectedAsset.model);
  garage.cars.set(selectedAsset.model.id, preparePlayer(selectedAsset.model));
  car.clear();
  car.add(modelVisual);
  garage.select(selectedAsset.model.id);
  // Show the actual selected model before waiting for the other collection cars.
  renderer.render(garageScene, camera);
  garageDirty = false;
  bootTiming.firstCarMs = performance.now();
  // Leave the initial connection and decoder time to the selected car.
  // Race preparation reports load errors with a visible retry action.
  void loadPhysics().catch(() => {});
  await nextFrame();
  $('start-label').textContent = `PREPARING GRID · 1 / ${collectionSize}`;
  let loaded = 1;
  const remaining = await Promise.all(
    collection.remaining.map(async (pending) => {
      const result = await pending;
      $('start-label').textContent = `PREPARING GRID · ${++loaded} / ${collectionSize}`;
      return result;
    }),
  );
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
    if (garage.cars.has(model.id)) continue;
    await nextFrame();
    const prepared = preparePlayer(model);
    garage.cars.set(model.id, prepared);
    const root = prepared.model.root;
    await uploadTexturesGradually(renderer, root);
    await prewarmGarageCar(renderer, camera, garageScene, root, polished);
    $('start-label').textContent = 'PREPARING GARAGE · ' + garage.cars.size + ' / ' + models.size;
  }
  bootTiming.readyMs = performance.now();
  ready = true;

  garage.ready();
  $<HTMLButtonElement>('start').disabled = false;
  $<HTMLButtonElement>('showcase').disabled = false;
  $('start-label').textContent = 'START RACE';
}

void prepareGarage().catch((error) => {
  $('start-label').textContent = 'GARAGE FAILED TO LOAD · RELOAD TO RETRY';
  console.error(error);
});
let preparingRace = false,
  racePrepared = false;

let grid: Awaited<ReturnType<typeof prepareRivals>> | undefined;
let environment: THREE.WebGLRenderTarget | undefined;

function switchLayout() {
  const choice = setup.circuit;
  const stunt = raceMode.id === 'stunt';
  const sameGrid = !racePrepared || (rivals.length === 0) === (raceMode.id === 'trial');
  if (choice.id === circuit.id && Boolean(RAMPS.length) === stunt && sameGrid) return;
  if (world) {
    rivals.forEach((r) => r.root.removeFromParent());
    contactShadows.forEach((shadow) => shadow.removeFromParent());
    tailSpill.mesh.removeFromParent();
    effects?.particles.removeFromParent();
    disposeVenue(world.scene);
    environment?.dispose();
    dynamics.dispose();
    renderer.renderLists.dispose();
    world = undefined;
    rivals = [];
    racePrepared = false;
  }
  circuit = activateCircuit(choice, stunt);
  track = makeTrack(circuit.points, circuit.theme === 'rally');
  circuitRuntime = createCircuitRuntime(circuit, track);
  paceNote = track.offroad ? rallyNotes(circuit.zones) : undefined;
  playerDriver = new RacingDriver(0, 3.5, 1.04, circuit.zones, circuit.theme === 'pass');
  raceCamera = createRaceCamera(camera, track, circuitRuntime.barrier);
  $('classification').replaceChildren();
  hud = createHud(track, circuit.theme);
  finishPass.setWet(circuit.theme === 'pass');
}

async function prepareRace() {
  // Track meshes, collision structures and postprocessing are expensive.
  // Build them once at the first launch, never while inspecting a car.
  const wheels = parts.wheels || [];
  const field =
    raceMode.id === 'trial' ? [] : (grid ??= await prepareRivals(models, circuit.zones));
  damageRigs.length = 1;
  damageRigs.push(...field.map((r) => r.damage));

  $('preparation-stage').textContent = 'Loading track';
  $('load-track').style.setProperty('--progress', '48%');
  await nextFrame();
  buildWorld();
  const preparation = await Promise.all([
    loadCircuitEnvironment(renderer, world!.scene, circuit.sky.hdr),
    loadPhysics().then(({ createRacePhysics }) =>
      createRacePhysics(track, world!.terrain.geometry, circuitRuntime),
    ),
  ]);
  environment = preparation[0];
  world!.scene.environmentIntensity = { alpine: 0.41, city: 0.25, rally: 0.53, pass: 0.72 }[
    circuit.theme
  ];
  dynamics = preparation[1];
  const mounts = measureMounts(wheels);
  player = dynamics.addCar(0, mounts);
  configureChassis(player, garage.model, mounts);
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
  rivals = bindRivals(field, dynamics, track);
  dynamics.onImpact = handleImpact;
  const layout = RAMPS.length ? propLayout(track) : [];
  dynamics.addProps(layout);
  props = createPropVisuals(world!.scene, layout);
  props.update(dynamics.props, dynamics.props.keys());
  dynamics.onPropHit = handlePropHit;
  // Upload every world texture in ~10 ms slices across frames before compiling shaders, so
  // preparation never blocks the page for one long stretch (it matters most on phones).
  await uploadTexturesGradually(renderer, world!.scene);
  $('preparation-stage').textContent = 'Starting engines';
  $('load-track').style.setProperty('--progress', '89%');
  await nextFrame();
  await prewarmRace(
    renderer,
    camera,
    world!.scene,
    car,
    rivals.map((r) => r.root),
    [effects!, ...rivals.map((r) => r.exhaust)],
    () => finishPass.render(world!.scene, camera, 0, 1),
    [...garage.cars.values()]
      .map(({ model }) => model.root)
      .filter((root) => root.parent !== modelVisual),
  );
}

function setNotice(text: string, duration = 2) {
  $('notice').textContent = text;
  $('commentary').classList.remove('visible');
  $('notice').style.display = 'block';
  noticeTimer = duration;
}

const driveInput = new DrivingInput(touchDevice);
const gamepad = new GamepadReader();
let padDriving = false;
function pollController() {
  const pad = gamepad.read();
  if (!pad) {
    driveInput.setController();
    if (padDriving && (mode === 'racing' || mode === 'countdown')) pauseRace();
    padDriving = false;
    return;
  }
  if (preparingRace || document.hidden) return;
  if (pad.menu) {
    if (mode === 'garage' && !document.querySelector('dialog[open]') && !setup.editing)
      $('start').click();
    else if (mode === 'paused') $('resume').click();
    else if (mode === 'replay') $('replay-done').click();
    else if (mode === 'finished') $('restart').click();
    else if (mode === 'intro') beginLights();
    else if (mode === 'racing' || mode === 'countdown') pauseRace();
  }
  if (mode === 'intro' || mode === 'countdown' || mode === 'racing') {
    if (pad.active) {
      padDriving = true;
      takeControl();
    }
    driveInput.setController(padDriving ? pad.drive : undefined, pad.rear);
    if (mode === 'racing') {
      if (pad.camera) cycleCamera();
      if (pad.reset) reset();
    }
  }
}

function bestLapKey(id = circuit.id, format = raceMode.id) {
  return `m-drive-best-${id}-${garage.model}-${garage.tune}-${format}`;
}

function buildWorld() {
  world = createWorld(track, circuitRuntime);
  const wakes = circuit.theme === 'pass' || track.offroad;
  spray = createSpray(world.scene, wakes ? 1200 : 600, wakes);
  display.refresh();
  world.scene.add(tailSpill.mesh);
  world.scene.add(...(raceMode.id === 'trial' ? [contactShadows[0]] : contactShadows));
  tyreFeedback = createTyreFeedback(world.scene);
  if (effects) world.scene.add(effects.particles);
  else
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
  const retry = mode === 'finished' || mode === 'paused';
  clearTrial();
  replay = undefined;
  switchLayout();
  if (!racePrepared) {
    preparingRace = true;
    controls.enabled = false;
    audio.stopRev();
    audio.prepareRace();
    const loading = $<HTMLDialogElement>('preparation');
    loading.oncancel = (e) => e.preventDefault();
    $('preparation-name').textContent = circuit.name;
    $('preparation-stage').textContent = 'Preparing grid';
    $('load-track').style.setProperty('--progress', '14%');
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
  $('radio-tag').textContent = 'RADIO';
  $('radio-tag').style.background = '';
  commentaryTimer = 0;
  $('commentary').classList.remove('visible');
  impactFlash = 0;
  impactCooldown = 0;
  playerRecovery.reset();
  showcase = practice = demo;
  padDriving = false;
  $('award').hidden = $('next-event').hidden = true;
  $('modal').classList.remove('results');
  guideEnabled = preferences.line.checked;
  driveInput.pedals.response = preferences.steering();
  const skill = { club: 0.82, sport: 0.94, pro: 1.04 }[preferences.pace()];
  rivals.forEach((r, i) => {
    r.driver = new RacingDriver(
      i + 1,
      RACE_GRID[i].lane,
      RIVAL_SPECS[i].pace * skill,
      circuit.zones,
      circuit.theme === 'pass',
    );
  });
  mode = 'intro';
  display.scaleCanvas();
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
  lastPlace = rivals.length + 1;

  const stored = demo ? 0 : Number(readSetting(bestLapKey()));
  bestLap = stored > 0 && Number.isFinite(stored) ? stored : Infinity;
  driveInput.clear();
  activeDrive = driveInput.read();
  controls.enabled = false;
  bodyVisual.rotation.z = 0;
  garageScene.remove(car);
  world!.scene.add(car);
  car.visible = true;
  car.rotation.set(0, 0, 0);
  parts.wheels?.forEach(resetWheel);
  const slot = raceMode.id === 'trial' ? { distance: 0, lane: 0 } : RACE_GRID[RACE_GRID.length - 1];
  player.reset(slot.distance, slot.lane);
  state = player.state;
  state.draft = 0;
  playerDriver.reset(slot.lane);
  playerDriver.fixedLine = raceMode.id === 'stunt';
  playerDriver.preferredLane = raceMode.id === 'stunt' ? -5.2 : 1.75;
  road = track.nearest(state.x, state.z);
  progress = new LapProgress(track.length, road.distance);
  progress.progress = slot.distance;
  resetRivals(rivals, track, world!.scene);
  // Settle the suspension before showing the starting grid. No pose clamping.
  for (let i = 0; i < 60; i++)
    dynamics.step(
      dynamics.cars.map(() => ({ throttle: 0, brake: 0, steer: 0, handbrake: false })),
      [TUNES[garage.tune], ...rivals.map((r) => TUNES[r.tune])],
    );
  replay = new ReplayBuffer([
    {
      root: car,
      wheels: parts.wheels ?? [],
      shadow: contactShadows[0],
      brake: parts.taillightMaterial,
    },
    ...rivals.map((r, i) => ({
      root: r.root,
      wheels: r.wheels,
      shadow: contactShadows[i + 1],
      brake: r.brakeMaterial,
    })),
  ]);
  $('race-hud').classList.toggle('time-trial', raceMode.id === 'trial');
  if (raceMode.id === 'trial') {
    trial = new TimeTrial(bestLapKey(), track.length, player.current);
    if (trial.best) ghost = createGhost(world!.scene, models.get(garage.model)!.root, trial.best);
    bestLap = trial.best?.duration ?? Infinity;
    $('trial-best').textContent = formatTime(bestLap);
  }
  player.render(car, parts.wheels || [], 1);
  rivals.forEach((r) => r.physical.render(r.root, r.wheels, 1));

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
    car.userData.modelName.toUpperCase() + ' / ' + garage.tuneLabel.toUpperCase();
  $('results').innerHTML = '';
  snapCamera();
  audio.start();
  if (retry || !preferences.motion.checked) beginLights();
}

function beginLights() {
  document.body.classList.remove('cinematic-intro');
  mode = 'countdown';
  countdown = LIGHTS_SECONDS;
  countBeep = 0;
  $('launch-tip').textContent = showcase ? 'PRACTICE' : 'HOLD GAS ON 1';
  document.querySelectorAll('#start-lights i').forEach((el) => el.classList.remove('lit'));
  $('intro-overlay').hidden = true;
  $('start-lights').hidden = false;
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
$('rev').onclick = () => audio.rev(garage.model);
$('sound').onclick = () => {
  const muted = audio.toggle();
  $<HTMLButtonElement>('rev').disabled = muted;
  $('rev').title = muted ? 'Turn sound on to preview the engine' : 'Hear the selected engine';
  $('sound').classList.toggle('muted', muted);
  $('sound').setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
};

function pauseRace() {
  if (mode === 'replay') {
    playback.pause();
    return;
  }
  if (mode !== 'racing' && mode !== 'countdown' && mode !== 'intro') return;
  document.body.classList.remove('stunt-cinematic');
  stuntHud.classList.remove('visible');
  pausedFrom = mode;
  mode = 'paused';
  stillDirty = true;
  driveInput.clear();
  $('modal').hidden = false;
  $('award').hidden = $('next-event').hidden = true;
  $('modal-eyebrow').textContent = circuit.name + ' / ' + raceMode.label;
  $('modal-title').textContent = 'Race paused';
  $('modal-copy').textContent =
    car.userData.modelName + '  ·  ' + formatTime(time) + (trial ? '' : '  ·  P' + lastPlace);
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
  replay = undefined;
  clearTrial();
  effects?.reset();
  damageRigs.forEach((r) => r.reset());
  document.body.classList.remove('boosting', 'stunt-cinematic');
  stuntHud.classList.remove('visible');
  $('impact-flash').style.opacity = '0';
  driveInput.clear();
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
  display.resize();
  bayCamera.reset(true);
  invalidateGarage();
};
$('next-event').onclick = () => {
  $('garage-button').click();
  setup.cycle(1);
  void startRace();
};

function cycleCamera() {
  view = (view + 1) % 3;
  $('camera').innerHTML = `${['CHASE CAM', 'BONNET CAM', 'CINEMATIC CAM'][view]} <span>C</span>`;
}
$('camera').onclick = cycleCamera;

function reset() {
  driveInput.pedals.reset();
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
  const k = controlKey(e);
  if (mode === 'replay') {
    if (e.repeat) return;
    if (['escape', ' ', 'c'].includes(k)) {
      e.preventDefault();
      playback.shortcut(k);
    }
    return;
  }
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && mode !== 'garage')
    e.preventDefault();
  if (preparingRace) return;
  // Recover a key held across loading or resume. Repeats never reorder held directions.
  if (mode === 'intro' || mode === 'countdown' || mode === 'racing') {
    if (driveInput.press(k)) {
      takeControl();
      return;
    }
  }
  if (e.repeat) return;
  if (mode === 'garage' && !document.querySelector('dialog[open]')) {
    if (k === 'escape' && setup.editing) {
      setup.closeGarage();
      return;
    }
    if (k === 'enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (setup.editing) setup.closeGarage();
      else $('start').click();
      return;
    }
  }
  if (
    mode === 'garage' &&
    !document.querySelector('dialog[open]') &&
    ['arrowleft', 'arrowright'].includes(k)
  ) {
    e.preventDefault();
    const direction = k === 'arrowleft' ? -1 : 1;
    if (setup.editing) garage.cycle(direction);
    else setup.cycle(direction);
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
    if (k === 'c') cycleCamera();
    if (k === 'l') {
      guideEnabled = !guideEnabled;
      preferences.line.checked = guideEnabled;
      preferences.line.dispatchEvent(new Event('change'));
      world!.setGuide(guideEnabled);
      setNotice(`RACING LINE ${guideEnabled ? 'ON' : 'OFF'}`, 1.5);
    }
    if (k === 'r') reset();
    if (k === 'h') {
      audio.horn();
      commentate('horn');
    }
  }
});
window.addEventListener('keyup', (e) => driveInput.release(controlKey(e)));
window.addEventListener('blur', () => {
  driveInput.clear();
  pauseRace();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRace();
});

function takeControl() {
  if (!showcase) return;
  showcase = false;
  setNotice('YOUR TURN · MAKE IT COUNT');
}
driveInput.bindButtons(takeControl);

function finishRace() {
  mode = 'finished';
  stillDirty = true;
  $('race-hud').hidden = true;
  $('finish-label').textContent = practice
    ? 'Practice session'
    : trial
      ? 'Time trial'
      : 'World tour';
  $('finish-car').textContent = car.userData.modelName + ' / ' + garage.tuneLabel;
  $('watch-replay').hidden = !replay?.duration;
  driveInput.clear();
  const isStunt = raceMode.id === 'stunt';
  if (isStunt) time = Math.min(time, raceMode.seconds);

  $('modal').classList.add('results');
  if (trial) {
    const result = practice ? 'practice' : trial.save();
    showTrialResult(result, time, topSpeed, sectors.times, trial.best);
    if (result === 'saved') audio.victory();
    return;
  }

  const placement = showResults(
    raceMode,
    rivals.map((r) => ({
      name: r.name,
      finished: r.finished,
      finishTime: r.finishTime,
      distance: r.distance,
      score: r.physical.stunt.score,
    })),
    {
      time,
      topSpeed,
      score: player.stunt.score,
      landings: player.stunt.landings,
      sectors: sectors.times,
    },
  );
  setup.finish(placement, bestLap, player.stunt.score, practice);
  if (placement === 1) audio.victory();
  commentate(placement === 1 ? 'win' : 'lose', true);
}
let activeDrive: DriveInput = driveInput.read();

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
  const input = driveInput.read();
  const checkpoint = playerRecovery.update(player, track, dt, showcase || input.throttle > 0);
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
  let drive = showcase
    ? playerDriver.command(track, state, progress.progress, progress.progress, traffic, dt)
    : driveInput.pedals.step(input, state.speed, dt);
  if (launchPenalty > 0) {
    // Feed torque back in smoothly after an early start.
    launchPenalty -= dt;
    drive = { ...drive, throttle: drive.throttle * (1 - launchPenalty * 0.9) };
  }
  activeDrive = drive;
  const rivalInputs = rivalCommands(rivals, track, traffic, progress.progress, dt);
  dynamics.step([drive, ...rivalInputs], [TUNES[garage.tune], ...rivals.map((r) => TUNES[r.tune])]);
  updateRivalProgress(rivals, track, raceMode.laps, time, dt);
  road = track.nearest(state.x, state.z, road.index);
  let draft = 0;
  for (const [i, r] of rivals.entries()) {
    const delta = separation.subVectors(r.physical.current.position, player.current.position);
    const ahead = delta.dot(player.forward),
      side = Math.abs(delta.dot(player.right));
    if (
      player.grounded >= 2 &&
      r.physical.grounded >= 2 &&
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
          player.forward.dot(r.physical.forward),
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
  trial?.record(before, progress.progress, time, dt, player.previous, player.current);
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

      if (!practice && !trial) saveSetting(bestLapKey(), String(bestLap));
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
let hud = createHud(track, circuit.theme);
const frameProfiler = new FrameProfiler(query.has('bench'));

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
      const lights = Math.round((n * 5) / 3);
      world!.setLights(lights);
      document
        .querySelectorAll('#start-lights i')
        .forEach((el, i) => el.classList.toggle('lit', i < lights));
      countBeep = n;
      audio.startSignal();
    }
    // The hot lap times its launch perfectly; players have to earn it.
    const gas = showcase ? countdown < 0.3 : driveInput.heldThrottle();
    if (gas && launchPressedAt === null) launchPressedAt = countdown;
    if (!gas) launchPressedAt = null;
    const { idle, limit } = engines[garage.model];
    // The clutch is open on the grid. Preload the engine and pedal only,
    // leaving wheel thrust and tyre limits to the regular physics steps.
    state.rpm = THREE.MathUtils.damp(state.rpm, gas ? limit * 0.52 : idle, 8, dt);
    activeDrive.throttle = gas ? 1 : 0;
    if (countdown <= 0) {
      mode = 'racing';
      goTimer = 0.85;
      world!.setLights(0, true);
      world!.setGuide(guideEnabled);
      $('start-lights').hidden = true;
      $('countdown').textContent = 'GO!';
      $('countdown').classList.remove('pop');
      void $('countdown').offsetWidth;
      $('countdown').classList.add('pop');
      audio.startSignal(true);
      const launch = launchResult(launchPressedAt);
      if (launch === 'perfect') {
        driveInput.pedals.preload();
        setNotice('PERFECT LAUNCH', 1.1);
        commentate('perfect-start', true);
      } else if (launch === 'wheelspin') {
        launchPenalty = 0.42;
        setNotice('EARLY START · TRACTION CONTROL', 1.2);
        commentate('wheelspin', true);
      } else commentate('start', true);
      if (showcase || launch === 'none')
        setNotice(
          showcase
            ? touchDevice
              ? 'PRACTICE · TAP A CONTROL TO DRIVE'
              : 'PRACTICE · WASD TO TAKE CONTROL'
            : trial
              ? trial.best
                ? 'BEAT YOUR GHOST'
                : 'SET YOUR FIRST TIME'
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
  ghost?.update(time, car.position);
  renderForward.set(0, 0, 1).applyQuaternion(car.quaternion);
  const yaw = Math.atan2(-renderForward.x, -renderForward.z);
  const x = car.position.x,
    z = car.position.z;
  contactShadows[0].position.set(x, track.heightAt(x, z, road.index) + 0.018, z);
  alignShadow(contactShadows[0], yaw, road);
  contactShadows[0].visible = player.grounded > 0;
  const braking = mode === 'racing' && activeDrive.brake > 0.05 && state.gear >= 0;
  tailSpill.update(
    contactShadows[0],
    BMW_MODELS.find((m) => m.id === garage.model)!.length,
    braking ? 1 : circuit.theme === 'pass' ? 0.19 : 0,
    mode === 'racing' ? state.boost : 0,
    dt,
  );
  if (parts.taillightMaterial) parts.taillightMaterial.emissiveIntensity = braking ? 7.5 : 0.85;
  rivals.forEach((r, i) => {
    r.physical.render(r.root, r.wheels, alpha);
    r.exhaust.update(dt, mode === 'racing' ? r.physical.state.boost : 0);
    const distance = r.root.position.distanceTo(car.position);
    r.root.visible = distance < 180;
    r.detail(
      distance,
      display.tier === 'high'
        ? 36
        : display.tier === 'medium'
          ? 27
          : display.tier === 'sport'
            ? 14
            : 19,
    );
    const cast = distance < (display.tier === 'high' ? 29 : display.tier === 'medium' ? 23 : 15);
    if (cast !== r.castingShadow) {
      r.castingShadow = cast;
      r.shadowMeshes.forEach((m) => (m.castShadow = cast));
    }
    contactShadows[i + 1].visible = r.root.visible && r.physical.grounded > 0;
    contactShadows[i + 1].position.set(
      r.root.position.x,
      track.heightAt(r.root.position.x, r.root.position.z) + 0.018,
      r.root.position.z,
    );
    alignShadow(contactShadows[i + 1], r.physical.state.yaw, track.at(r.distance));
  });
  if (mode === 'racing' || mode === 'finished') {
    replay?.record(
      time,
      {
        speed: state.speed,
        gear: state.gear,
        rpm: state.rpm,
        boost: state.boost,
        throttle: activeDrive.throttle,
        distance: progress.progress,
      },
      mode === 'finished',
    );
  }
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
    preferences.motion.checked && mode === 'racing' && player.stunt.cinematicRemaining > 0,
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
      view: mode === 'racing' && driveInput.rearView() ? 3 : view,
      rivals,
      road,
      impact,
      timeScale: Math.min(crashSlowMo > 0 ? 0.2 : 1, player.stunt.timeScale),
      lateralG: player.lateralG,
      verticalSpeed: player.velocity.y,
      motion: preferences.motion.checked,
      air: mode === 'racing' && player.grounded === 0 ? 1 : 0,
    },
    dt,
  );
  renderCamera = preferences.motion.checked
    ? stuntDirector.update(camera, car, player.stunt, rivals, dt)
    : camera;
  const sun = world!.sun;
  sun.shadow.autoUpdate = display.tier !== 'sport';
  const shadowTime = performance.now();
  if (sun.shadow.autoUpdate || shadowTime - lastShadow >= 1000 / 60 - 1) {
    followShadow(sun, world!.sunOffset, car.position);
    sun.shadow.needsUpdate = true;
    lastShadow = shadowTime;
  }
  const grip = ((tyreFriction[garage.model] / 1.46) * TUNES[garage.tune].grip) / 18.5;
  world!.update(road.distance, state.speed, grip, dt);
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
        redline: engines[garage.model].limit,
        grip,
        coach: preferences.coach.checked,
        trialDelta: trial?.best ? time - trial.best.timeAt(progress.progress) : undefined,
      },
      mode === 'finished' ? 1 : dt,
    ) ?? lastPlace;
  if (!trial && place !== lastPlace && mode === 'racing' && raceMode.id !== 'stunt' && time > 4) {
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

const display = createDisplay({
  renderer,
  camera,
  controls,
  touchDevice,
  invalidateGarage,
  setQuality: (tier) => {
    polished.visible = tier !== 'low' && renderer.extensions.has('EXT_color_buffer_float');
    finishPass.setQuality(tier);
  },
  inGarage: () => mode === 'garage',
  previewing: () => mode === 'garage' && !preparingRace,
  world: () => world,
  diagnostics: () =>
    `${mode} · ${world?.spectators || 0} spectators · ${Math.round(state.speed * 3.6)} km/h · road ${road.distance.toFixed(1)}m`,
});

let lastShadow = -Infinity;
let previous = performance.now();

// Replay only writes the render transforms, keeping the classified finish
// intact. Frozen result and pause screens redraw only when invalidated.
function renderFinish(dt: number) {
  if (!replay?.duration) return;
  const playing = mode === 'replay';
  const controls = playing ? playback.update(dt, replay.duration) : undefined;
  if (!controls?.playing) audio.update([]);
  if (!stillDirty && !controls?.draw) return;
  const seconds = controls?.time ?? replay.duration;
  const frame = replay.apply(seconds);
  if (controls?.playing)
    audio.playback(garage.model, frame.rpm, frame.gear, frame.throttle, controls.rate);
  if (stillDirty) {
    spray?.reset();
    tyreFeedback.reset();
    effects?.reset();
    ghost?.dispose();
    ghost = undefined;
    world!.setGuide(false);
    tailSpill.mesh.visible = false;
    $('impact-flash').style.opacity = '0';
    rivals.forEach((r) => r.exhaust.reset());
  }
  renderCamera = frameReplay(
    track,
    circuitRuntime.barrier,
    replay,
    seconds,
    car,
    camera.aspect,
    controls?.shot ?? 2,
    !playing,
  );
  const { sun, sunOffset, scene } = world!;
  followShadow(sun, sunOffset, car.position);
  sun.shadow.needsUpdate = true;
  for (const r of rivals) r.detail(r.root.position.distanceTo(renderCamera.position), 32);
  if (playing) effects?.update(dt, frame.boost);
  finishPass.render(
    scene,
    renderCamera,
    playing && preferences.motion.checked ? frame.speed * 0.32 : 0,
  );
  stillDirty = false;
}

function animate(now: number) {
  requestAnimationFrame(animate);
  frameProfiler.begin();
  const elapsed = (now - previous) / 1000;
  const dt = Math.min(elapsed, 0.1);
  previous = now;
  pollController();
  display.samplePerformance(elapsed, mode === 'racing');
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
    if (mode === 'paused') audio.update([]);
    else if (mode !== 'finished' && mode !== 'replay') updateRace(dt);
    frameProfiler.mark('hud-and-audio');
    if (mode === 'finished' || mode === 'replay') renderFinish(dt);
    else if (mode !== 'paused' || stillDirty) {
      finishPass.render(
        world!.scene,
        renderCamera,
        preferences.motion.checked ? state.speed : 0,
        mode === 'racing' ? state.boost : 0,
        impactFlash,
      );
      stillDirty = false;
    }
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

if (query.has('bench'))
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
      trackId: setup.circuit.id,
      layout: circuit.id,
      raceMode: raceMode.id,
      targetLaps: raceMode.laps,
      duration: raceMode.seconds,
      fieldSize: rivals.length + 1,
      ghost: trial?.best?.duration,
      replayDuration: replay?.duration,
      gear: state.gear,
      rpm: state.rpm,
      view,
      practice,
      carModel: garage.model,
      carModels: [garage.model, ...rivals.map((r) => r.modelId)],
      slowFrames: frameProfiler.slow,
      time,
      progress: progress.progress,
      laps: progress.laps,
      grounded: player?.grounded,
      steeringInput: driveInput.read().steer,
      steer: state.steer,
      position: player?.current.position.toArray(),
      rotation: player?.current.rotation.toArray(),
      lateralG: player?.lateralG,
      wheelSpeeds: player ? [...player.wheelSpeed] : [],
      wheelLengths: player ? [...player.wheelLength] : [],
      wheelMounts: player?.mounts,
      rivals: rivals.map((r) => ({
        distance: r.distance,
        speed: r.speed,
        grounded: r.physical.grounded,
        score: r.physical.stunt.score,
      })),
      speed: state.speed,
      damage: state.damage,
      engine: 'rapier-raycast-vehicle',
      cameraFov: renderCamera.fov,
      qualityTier: display.tier,
      dpr: renderer.getPixelRatio(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      crashSlowMo,
      feedback: tyreFeedback?.stats(),
      boost: state.boost,
      nitro: state.nitro,
    }),
  });
