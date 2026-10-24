import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  createM5BossModel,
  createM5StudioEnvironment,
  createM5StudioLights,
  type ProceduralModelRuntime,
  type PaintPreset,
} from '../src/createM5Model.ts';
import { makeTrack, createWorld } from './track/world.ts';
import {
  makeVehicle,
  TUNES,
  LapProgress,
  formatTime,
  registerCrash,
  type DriveInput,
} from './vehicle/state.ts';
import {
  createRacePhysics,
  PHYSICS_STEP,
  type PhysicsCar,
  type RacePhysics,
  type PhysicalImpact,
} from './physics/engine.ts';
import { contactShadow } from './fx/contact-shadow.ts';
import { batchCarBody } from './vehicle/batching.ts';
import { resetWheel } from '../src/wheel-motion.ts';
import { arcadeShowcaseInput as showcaseInput } from './modes/showcase-driver.ts';
import { GRID } from './track/venue.ts';
import { INTRO_SECONDS, LIGHTS_SECONDS, startLightCount } from './camera/start-sequence.ts';
import { createDamageRig } from './vehicle/damage.ts';
import { createTyreFeedback } from './fx/tyre-feedback.ts';
import { rewardNitro } from './vehicle/nitro.ts';
import { createRaceEffects } from './fx/effects.ts';
import { DrivingAudio } from './audio/driving-audio.ts';
import { createPostPipeline } from './fx/post-pipeline.ts';
import { AutoQuality, QUALITY_SETTINGS, type QualityTier } from './fx/quality.ts';
import { BARRIER_OFFSET } from './track/path.ts';
import { loadCircuitEnvironment, followShadow } from './track/environment.ts';
import { createStuntDirector } from './camera/stunt-director.ts';
import { createRaceCamera } from './camera/chase.ts';
import { createLegacyHud } from './ui/legacy-hud.ts';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').appendChild(renderer.domElement);
const finishPass = createPostPipeline(renderer);
renderer.info.autoReset = false;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 6000);
camera.position.set(8, 3.2, 9);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 0.8, 0);
controls.minDistance = 5;
controls.maxDistance = 15;
controls.minPolarAngle = 0.55;
controls.maxPolarAngle = 1.5;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.35;
controls.enablePan = false;
const garageScene = new THREE.Scene();
garageScene.background = new THREE.Color(0x101820);
garageScene.fog = new THREE.Fog(0x101820, 20, 60);
const garageEnv = createM5StudioEnvironment(renderer);
garageScene.environment = garageEnv;
garageScene.add(createM5StudioLights());
garageScene.add(new THREE.HemisphereLight(0xc9e4ec, 0x232a32, 1.2));
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshStandardMaterial({ color: 0x17222b, roughness: 0.47, metalness: 0.2 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.03;
floor.receiveShadow = true;
garageScene.add(floor);
const ring = new THREE.Mesh(
  new THREE.RingGeometry(4.2, 4.22, 128),
  new THREE.MeshBasicMaterial({
    color: 0x677775,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
  }),
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.002;
garageScene.add(ring);
const spot = new THREE.SpotLight(0xe5f5fb, 180, 35, 0.6, 0.8, 1.5);
spot.position.set(2, 9, 2);
spot.castShadow = true;
spot.shadow.mapSize.set(1024, 1024);
garageScene.add(spot, spot.target);
const car = createM5BossModel({ preset: 'marinabayblue', castShadow: true, receiveShadow: false });
garageScene.add(car);
const runtime = car.userData.sculptRuntime as ProceduralModelRuntime;
export const audio = new DrivingAudio();
const track = makeTrack();
$('track-length').textContent = `${(track.length / 1000).toFixed(1)} KM`;
let world: ReturnType<typeof createWorld> | undefined;
let effects: ReturnType<typeof createRaceEffects> | undefined;
let tyreFeedback: ReturnType<typeof createTyreFeedback>;
let outOfBoundsTime = 0;
let crashSlowMo = 0,
  scrapeCooldown = 0;
const nearMissTimes = new Map<number, number>(),
  nearMissAhead = new Map<number, number>();
const damageRigs: ReturnType<typeof createDamageRig>[] = [];
let impactCooldown = 0,
  impactFlash = 0;
const pendingImpacts: PhysicalImpact[] = [];
let dynamics: RacePhysics;
let player: PhysicsCar;
let ready = false,
  groundOffset = 0,
  selected = 0,
  finish: PaintPreset = 'marinabayblue';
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
let lastPlace = 4;
let state = makeVehicle(),
  road = track.nearest(0, 0),
  progress = new LapProgress(track.length, 0);
let showcase = false;
const raceCamera = createRaceCamera(camera, track);
const stuntDirector = createStuntDirector();
let renderCamera: THREE.PerspectiveCamera = camera;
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
  yaw: number;
  previousYaw: number;
  laneVelocity: number;
  headingOffset: number;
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
  previousDistance: number;
  previousLane: number;
  targetLane: number;
  targetSpeed: number;
  aiTimer: number;
  spin: number;
  offTrackTime?: number;
}
const rivals: Rival[] = [];
const contactShadows = Array.from({ length: 4 }, () => contactShadow());
const paintOptions: { id: PaintPreset; name: string; color: string }[] = [
  { id: 'alpinewhite', name: 'Alpine White', color: '#e6e8e3' },
  { id: 'sapphireblack', name: 'Sapphire Black', color: '#1d2329' },
  { id: 'marinabayblue', name: 'Marina Bay Blue', color: '#174a83' },
  { id: 'isleofman', name: 'Isle of Man Green', color: '#285848' },
  { id: 'torontored', name: 'Toronto Red', color: '#962f36' },
  { id: 'brooklyngrey', name: 'Brooklyn Grey', color: '#7c8588' },
];
TUNES.forEach((t, i) => {
  const b = document.createElement('button');
  b.className = 'tune' + (i === 0 ? ' active' : '');
  b.setAttribute('aria-pressed', String(i === 0));
  b.innerHTML = `<strong>${t.name.replace('M5 ', '')}</strong><span>${t.power} HP · ${t.drive}</span>`;
  b.title = t.description;
  b.onclick = () => {
    selected = i;
    document.querySelectorAll('.tune').forEach((el, j) => {
      el.classList.toggle('active', i === j);
      el.setAttribute('aria-pressed', String(i === j));
    });
    $('car-name').textContent = t.name;
    $('power').textContent = t.power;
    $('zero').innerHTML = `${[3.3, 3.0, 2.9][i]}<span>s</span>`;
    $('drivetrain').textContent = t.drive;
    $('selection-index').textContent = `0${i + 1} / 03`;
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
    finish = p.id;
    applyRacePaint(finish);
    $('paint-name').textContent = p.name;
    document.querySelectorAll('.paint').forEach((el) => {
      const active = el === b;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
  };
  $('paints').append(b);
});
function applyRacePaint(p: PaintPreset) {
  runtime.setPreset(p);
  car.traverse((o) => {
    if (
      o instanceof THREE.Mesh &&
      !Array.isArray(o.material) &&
      o.material instanceof THREE.MeshPhysicalMaterial &&
      o.material.clearcoat > 0
    ) {
      o.material.metalness = p === 'alpinewhite' ? 0.25 : 0.62;
      o.material.envMapIntensity = 1;
      o.material.roughness = 0.11;
      o.material.clearcoat = 1;
      o.material.clearcoatRoughness = 0.09;
      o.material.clearcoatNormalScale.set(0.003, 0.003);
      o.material.normalScale.set(0.012, 0.012);
    } else if (
      o instanceof THREE.Mesh &&
      o.material instanceof THREE.MeshPhysicalMaterial &&
      o.material.transparent &&
      o.material.opacity < 0.8
    ) {
      o.material.color.set(0x2d4151);
      o.material.opacity = 0.52;
      o.material.roughness = 0.045;
      o.material.envMapIntensity = 1.1;
    }
  });
  if (runtime.parts.headlightRim) runtime.parts.headlightRim.color.value.set(0xc9e6ff);
}
let loadTimeout = window.setTimeout(() => {
  if (!ready) {
    $('start-label').textContent = 'MODEL STILL LOADING…';
  }
}, 20000);
runtime.onReady(() => {
  clearTimeout(loadTimeout);
  ready = true;
  const wheels = runtime.parts.wheels || [];
  let min = 0;
  wheels.forEach((w) => {
    const b = new THREE.Box3().setFromObject(w);
    min = Math.min(min, b.min.y);
  });
  groundOffset = -min;
  batchCarBody(car);
  applyRacePaint(finish);
  $('paint-name').textContent = paintOptions.find((p) => p.id === finish)!.name;
  car.position.y = groundOffset;
  runtime.parts.headlightRim!.amount.value = 0.32;
  runtime.parts.taillightRim!.amount.value = 0.5;
  $<HTMLButtonElement>('start').disabled = false;
  $('start-label').textContent = 'TAKE IT TO THE TRACK';
  $<HTMLButtonElement>('showcase').disabled = false;
  // Share heavy geometry, clone materials once per rival so paint remains independent.
  ['#9b222b', '#1c4972', '#9d9c88'].forEach((color, i) => {
    const clone = car.clone(true);
    const materialCache = new Map<THREE.Material, THREE.Material>();
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const copy = (m: THREE.Material) => {
          if (!materialCache.has(m)) {
            const n = m.clone();
            if (n instanceof THREE.MeshPhysicalMaterial && n.clearcoat > 0) {
              n.color.set(color);
              n.onBeforeCompile = () => {};
            }
            materialCache.set(m, n);
          }
          return materialCache.get(m)!;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(copy) : copy(obj.material);
      }
      if (obj instanceof THREE.Mesh) obj.castShadow = true;
      if (obj instanceof THREE.Light) obj.visible = false;
    });
    rivals.push({
      root: clone,
      wheels: [],
      distance: -10 - i * 10,
      speed: 0,
      lane: i % 2 ? 2.6 : -2.6,
      name: ['R. KELLER', 'A. MORI', 'L. WEBER'][i],
      finished: false,
      finishTime: 0,
      color,
      previousDistance: 0,
      previousLane: 0,
      laneVelocity: 0,
      headingOffset: 0,
      yaw: 0,
      previousYaw: 0,
      targetLane: 0,
      targetSpeed: 0,
      aiTimer: 1,
      spin: 0,
    });
    clone.traverse((o) => {
      if (o.name.startsWith('Wheel_')) rivals[i].wheels.push(o);
    });
  });
  damageRigs.push(createDamageRig(car), ...rivals.map((r) => createDamageRig(r.root)));
  $<HTMLButtonElement>('start').disabled = true;
  $<HTMLButtonElement>('showcase').disabled = true;
  $('start-label').textContent = 'PREPARING CIRCUIT';
  requestAnimationFrame(async () => {
    ensureWorld();
    await loadCircuitEnvironment(renderer, world!.scene, world!.skyDome);
    dynamics = await createRacePhysics(track, world!.terrain.geometry);
    const mounts = wheels.map((w) => ({
      x: w.position.x,
      y: w.position.y,
      z: w.position.z,
      radius: w.userData.rollingRadius || 0.35,
    }));
    player = dynamics.addCar(0, mounts);
    player.stunt.onEvent = (stage) => {
      if (stage === 'ramp-takeoff') audio.whoosh();
      if (stage === 'landing')
        setNotice(player.stunt.perfect ? 'PERFECT LANDING · +45% NITRO' : 'LANDING · +NITRO', 1.8);
    };
    rivals.forEach((r, i) => {
      r.physical = dynamics.addCar(i + 1, mounts);
      r.lap = new LapProgress(track.length, 0);
    });
    dynamics.onImpact = handleImpact;
    $<HTMLButtonElement>('start').disabled = false;
    $<HTMLButtonElement>('showcase').disabled = false;
    $('start-label').textContent = 'TAKE IT TO THE TRACK';
  });
});
function setNotice(text: string, duration = 2) {
  $('notice').textContent = text;
  $('notice').style.display = 'block';
  noticeTimer = duration;
}
function clearInput() {
  keys.clear();
  touch.clear();
  document.querySelectorAll('.pressed').forEach((b) => b.classList.remove('pressed'));
}
function ensureWorld() {
  if (world) return;
  world = createWorld(track);
  applyQuality(activeTier);
  contactShadows.forEach((s) => world!.scene.add(s));
  tyreFeedback = createTyreFeedback(world.scene);
  effects = createRaceEffects(
    world.scene,
    car,
    runtime.parts.exhaustPoints || [],
    runtime.parts.exhaustDirection?.z || -1,
  );
}
function snapCamera() {
  raceCamera.snap(car, state);
}
function startRace(demo = false) {
  damageRigs.forEach((r) => r.reset());
  effects?.reset();
  tyreFeedback?.reset();
  crashSlowMo = 0;
  nearMissTimes.clear();
  nearMissAhead.clear();
  pendingImpacts.length = 0;
  impactFlash = 0;
  impactCooldown = 0;
  outOfBoundsTime = 0;
  showcase = demo;
  if (!ready) return;
  ensureWorld();
  mode = 'intro';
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
  lastPlace = 4;
  bestLap = Infinity;
  if (!demo)
    try {
      const stored = Number(localStorage.getItem(`m-drive-gp-best-${selected}`));
      if (stored > 0) bestLap = stored;
    } catch {}
  clearInput();
  activeDrive = input();
  controls.enabled = false;
  garageScene.remove(car);
  world!.scene.add(car);
  car.visible = true;
  car.rotation.set(0, 0, 0);
  runtime.parts.wheels?.forEach(resetWheel);
  player.reset(GRID[3].distance, GRID[3].lane);
  state = player.state;
  road = track.nearest(state.x, state.z);
  progress = new LapProgress(track.length, road.distance);
  progress.progress = GRID[3].distance;
  rivals.forEach((r, i) => {
    r.distance = GRID[i].distance;
    r.previousDistance = r.distance;
    r.aiTimer = 1;
    r.offTrackTime = 0;
    r.spin = 0;
    r.wheels.forEach(resetWheel);
    r.speed = 0;
    r.finished = false;
    r.finishTime = 0;
    r.lane = GRID[i].lane;
    r.previousLane = r.lane;
    r.targetLane = r.lane;
    r.laneVelocity = 0;
    r.headingOffset = 0;
    const gridPoint = track.at(r.distance);
    r.yaw = r.previousYaw = Math.atan2(-gridPoint.t.x, -gridPoint.t.z);
    world!.scene.add(r.root);
    r.physical!.reset(r.distance, r.lane);
    r.lap = new LapProgress(track.length, track.at(r.distance).distance);
    r.lap.progress = r.distance;
  });
  // Settle the suspension before showing the starting grid. No pose clamping.
  for (let i = 0; i < 120; i++)
    dynamics.step(
      dynamics.cars.map(() => ({ throttle: 0, brake: 0, steer: 0, handbrake: false })),
      dynamics.cars.map(() => TUNES[selected]),
    );
  player.render(car, runtime.parts.wheels || [], 1);
  rivals.forEach((r) => r.physical!.render(r.root, r.wheels, 1));
  $('garage').hidden = true;
  $('modal').hidden = true;
  $('race-hud').hidden = false;
  document.body.classList.add('racing', 'cinematic-intro');
  $('intro-overlay').hidden = false;
  $('start-lights').hidden = true;
  world!.setLights(0);
  world!.setGuide(false);
  $('camera').innerHTML = 'CHASE CAM <span>C</span>';
  $('notice').style.display = 'none';
  $('best').textContent = formatTime(bestLap);
  $('drive-status').textContent = `${TUNES[selected].drive.toUpperCase()} / SPORT`;
  $('results').innerHTML = '';
  snapCamera();
  audio.start();
}
function beginLights() {
  mode = 'countdown';
  countdown = LIGHTS_SECONDS;
  countBeep = 0;
  document.querySelectorAll('#start-lights i').forEach((el) => el.classList.remove('lit'));
  document.body.classList.remove('cinematic-intro');
  $('intro-overlay').hidden = true;
  $('start-lights').hidden = false;
  snapCamera();
}
$('skip-intro').onclick = () => {
  if (mode === 'intro') beginLights();
};
$('start').onclick = () => startRace();
$('showcase').onclick = () => startRace(true);
$('sound').onclick = () => {
  const muted = audio.toggle();
  $('sound').textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  $('sound').setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
};
function pauseRace() {
  if (mode !== 'racing' && mode !== 'countdown' && mode !== 'intro') return;
  pausedFrom = mode;
  mode = 'paused';
  clearInput();
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = 'TAKE A BREATHER';
  $('modal-title').textContent = 'Race paused.';
  $('modal-copy').textContent = 'Hold your position. The circuit can wait.';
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
  runtime.parts.wheels?.forEach((w, i) => {
    resetWheel(w);
    w.position.y = player.mounts[i].y;
  });
  const shell = runtime.subAssemblies.BodyShellAssembly.obj;
  shell.rotation.set(0, 0, 0);
  camera.fov = 40;
  camera.updateProjectionMatrix();
  camera.position.set(8, 3.2, 9);
  controls.enabled = true;
  resize();
};
function cycleCamera() {
  view = (view + 1) % 3;
  $('camera').innerHTML = `${['CHASE CAM', 'BONNET CAM', 'CINEMATIC CAM'][view]} <span>C</span>`;
}
$('camera').onclick = cycleCamera;
function reset() {
  if (mode !== 'racing') return;
  const charge = state.nitro,
    damage = state.damage;
  player.reset(road.distance, 0);
  state = player.state;
  state.nitro = charge;
  state.damage = damage;
  player.render(car, runtime.parts.wheels || [], 1);
  road = track.nearest(state.x, state.z);
  progress.last = road.distance;
  impact = 0;
  snapCamera();
  setNotice('BACK ON TRACK · GO GET THEM', 2);
}
$('reset').onclick = reset;
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && mode !== 'garage')
    e.preventDefault();
  if (e.repeat) return;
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
function input() {
  return {
    throttle: keys.has('w') || keys.has('arrowup') || touch.has('throttle') ? 1 : 0,
    brake: keys.has('s') || keys.has('arrowdown') || touch.has('brake') ? 1 : 0,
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
  const placement = 1 + rivals.filter((r) => r.finished).length;
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = 'ALPINE RUN / COMPLETE';
  $('modal-title').textContent =
    placement === 1 ? 'Pole to podium.' : `P${placement}. Keep pushing.`;
  $('modal-copy').textContent =
    `${formatTime(time)} race time · ${Math.round(topSpeed * 3.6)} km/h top speed · ${TUNES[selected].name}`;
  $('resume').hidden = true;
  const rows = [
    ...rivals
      .filter((r) => r.finished)
      .sort((a, b) => a.finishTime - b.finishTime)
      .map((r) => ({ name: r.name, time: formatTime(r.finishTime), you: false })),
    { name: 'YOU', time: formatTime(time), you: true },
    ...rivals
      .filter((r) => !r.finished)
      .sort((a, b) => b.distance - a.distance)
      .map((r) => ({ name: r.name, time: 'ON TRACK', you: false })),
  ];
  $('results').innerHTML = rows
    .map(
      (r, i) =>
        `<div class="${r.you ? 'you' : ''}"><span>${String(i + 1).padStart(2, '0')} &nbsp; ${r.name}</span><b>${r.time}</b></div>`,
    )
    .join('');
}
let activeDrive: DriveInput = input();
function handleImpact(event: PhysicalImpact) {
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
      if (state.wrecked > 0) setNotice('HEAVY IMPACT · R TO RECOVER', 2);
      else if (event.speed > 8) setNotice('CONTACT · BODY DAMAGE', 1.1);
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
function physics(dt: number) {
  impactCooldown = Math.max(0, impactCooldown - dt);
  const outside = track.nearest(state.x, state.z);
  outOfBoundsTime = Math.abs(outside.offset) > BARRIER_OFFSET + 0.6 ? outOfBoundsTime + dt : 0;
  if (player.current.position.y < outside.p.y - 12 || outOfBoundsTime > 4) {
    time += 3;
    road = outside;
    reset();
    outOfBoundsTime = 0;
    setNotice('CHECKPOINT RECOVERY · +3s', 2);
  }
  scrapeCooldown = Math.max(0, scrapeCooldown - dt);
  const drive = (activeDrive = showcase ? showcaseInput(track, state, road.distance) : input());
  const rivalInputs = rivals.map((r, i) => {
    const c = r.physical!,
      q = track.nearest(c.state.x, c.state.z);
    r.offTrackTime = Math.abs(q.offset) > BARRIER_OFFSET + 0.6 ? (r.offTrackTime || 0) + dt : 0;
    if (c.current.position.y < q.p.y - 12 || r.offTrackTime > 4) {
      const charge = c.state.nitro,
        damage = c.state.damage;
      c.reset(q.distance, 0);
      c.state.nitro = charge;
      c.state.damage = damage;
      r.lap!.last = q.distance;
      r.offTrackTime = 0;
    }
    // All drivers use the same suspension, engine forces and contact solver.
    const command = showcaseInput(track, c.state, q.distance);
    command.throttle *= 0.96 + i * 0.012;
    return command;
  });
  dynamics.step(
    [drive, ...rivalInputs],
    [TUNES[selected], ...rivals.map((_, i) => TUNES[i % TUNES.length])],
  );
  for (const r of rivals) {
    const c = r.physical!,
      q = track.nearest(c.state.x, c.state.z);
    r.lap!.update(q.distance);
    r.distance = r.lap!.progress;
    r.speed = c.state.speed;
    r.yaw = c.state.yaw;
    r.lane = q.offset;
    if (!r.finished && r.distance >= track.length * 2) {
      r.finished = true;
      r.finishTime = time;
    }
  }
  road = track.nearest(state.x, state.z, road.index);
  for (const [i, r] of rivals.entries()) {
    const delta = r.physical!.current.position.clone().sub(player.current.position);
    const ahead = delta.dot(player.forward),
      side = Math.abs(delta.dot(player.right));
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
    }
    nearMissAhead.set(i, ahead);
  }
  if (progress.update(road.distance)) {
    const lapTime = time - lapStart;
    lapStart = time;
    if (lapTime < bestLap) {
      bestLap = lapTime;
      if (!showcase)
        try {
          localStorage.setItem(`m-drive-gp-best-${selected}`, String(bestLap));
        } catch {}
      $('best').textContent = formatTime(bestLap);
    }
    if (progress.laps >= 2) finishRace();
    else setNotice(`FINAL LAP · ${formatTime(lapTime)}`, 3);
  }
  topSpeed = Math.max(topSpeed, state.speed);
}
const hud = createLegacyHud(track);
function updateRace(dt: number) {
  if (mode === 'intro') {
    introTime += dt;
    if (introTime >= INTRO_SECONDS) beginLights();
  }
  if (mode === 'countdown') {
    countdown -= dt;
    const n = startLightCount(countdown);
    if (n !== countBeep) {
      document
        .querySelectorAll('#start-lights i')
        .forEach((el, i) => el.classList.toggle('lit', i < n));
      world!.setLights(n);
      $('start-lights').setAttribute('aria-label', `${n} of 5 red start lights`);
      countBeep = n;
      audio.beep(340);
    }
    if (countdown <= 0) {
      mode = 'racing';
      goTimer = 0.85;
      $('start-lights').hidden = true;
      world!.setLights(0, true);
      world!.setGuide(guideEnabled);
      $('countdown').textContent = 'GO';
      setNotice(
        showcase ? 'HOT LAP SHOWCASE · WASD TO TAKE CONTROL' : '2 LAPS · MAKE IT COUNT',
        2.8,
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
  const alpha = mode === 'racing' ? accumulator / PHYSICS_STEP : 1;
  player.render(car, runtime.parts.wheels || [], alpha);
  const renderForward = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion);
  const yaw = Math.atan2(-renderForward.x, -renderForward.z);
  const x = car.position.x,
    z = car.position.z;
  contactShadows[0].position.set(x, track.heightAt(x, z, road.index) + 0.018, z);
  contactShadows[0].rotation.set(0, yaw, 0);
  contactShadows[0].visible = player.grounded > 0;
  if (runtime.parts.taillightMaterial)
    runtime.parts.taillightMaterial.emissiveIntensity = activeDrive.brake ? 3.5 : 0.65;
  rivals.forEach((r, i) => {
    r.physical!.render(r.root, r.wheels, alpha);
    r.root.visible = r.root.position.distanceTo(car.position) < 180;
    contactShadows[i + 1].visible = r.root.visible && r.physical!.grounded > 0;
    contactShadows[i + 1].position.set(
      r.root.position.x,
      track.heightAt(r.root.position.x, r.root.position.z) + 0.018,
      r.root.position.z,
    );
    contactShadows[i + 1].rotation.set(0, r.yaw, 0);
  });
  flushImpactEffects();
  tyreFeedback.update(player, dt, activeDrive.handbrake);
  player.stunt.visual(dt);
  document.body.classList.toggle('stunt-cinematic', player.stunt.cinematicRemaining > 0);
  stuntHud.classList.toggle('visible', player.stunt.active || player.stunt.landingFlash > 0);
  stuntHud.innerHTML = player.stunt.active
    ? `<small>${player.stunt.ramp?.id}</small><strong>AIR TIME <b>${player.stunt.airtime.toFixed(2)}s</b></strong><span>${Math.floor(player.stunt.rotation / (Math.PI * 2))} ROLLS · ${player.stunt.score.toLocaleString()} PTS</span>`
    : `<small>${player.stunt.perfect ? 'PERFECT LANDING' : 'TOUCHDOWN'}</small><strong>+${Math.round(player.stunt.airtime * 350) + (player.stunt.perfect ? 500 : 100)} <b>PTS</b></strong><span>${player.stunt.score.toLocaleString()} TOTAL</span>`;
  impact = raceCamera.update({ mode, introTime, car, yaw, state, view, rivals, road, impact }, dt);
  renderCamera = stuntDirector.update(camera, car, player.stunt);
  followShadow(world!.sun, world!.sunOffset, car.position);
  world!.update(road.distance, state.speed, activeDrive.brake, dt);
  effects?.update(dt, mode === 'racing' ? state.boost : 0);
  impactFlash *= Math.exp(-6 * dt);
  $('impact-flash').style.opacity = String(impactFlash);
  document.body.classList.toggle('boosting', mode === 'racing' && state.boost > 0.25);
  if (noticeTimer > 0) {
    noticeTimer -= dt;
    if (noticeTimer <= 0) $('notice').style.display = 'none';
  }
  lastPlace = hud.update({ state, progress, time, mode, rivals }, dt) ?? lastPlace;
  audio.update(
    state.rpm,
    activeDrive.throttle,
    state.speed,
    state.slip,
    mode === 'racing' || mode === 'countdown' || mode === 'intro',
    state.gear,
    state.boost,
  );
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (mode === 'garage') {
    const mobile = innerWidth < 1000;
    camera.fov = mobile ? 49 : 40;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0.75, 0);
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      mobile ? -innerWidth * 0.04 : -innerWidth * 0.17,
      mobile ? -innerHeight * 0.025 : 0,
      innerWidth,
      innerHeight,
    );
  } else camera.clearViewOffset();
}
window.addEventListener('resize', resize);
resize();
const autoQuality = new AutoQuality();
let quality: 'auto' | QualityTier = 'auto',
  activeTier: QualityTier = 'medium',
  pixelRatio = 1,
  frameAverage = 1 / 60,
  metricsTime = 0,
  metricsFrames = 0;
function applyQuality(tier: QualityTier) {
  activeTier = tier;
  pixelRatio = Math.min(devicePixelRatio, QUALITY_SETTINGS[tier].dpr);
  renderer.setPixelRatio(pixelRatio);
  if (world) {
    world.sun.shadow.mapSize.setScalar(QUALITY_SETTINGS[tier].shadow);
    world.sun.shadow.map?.dispose();
    world.sun.shadow.map = null;
  }
  finishPass.setQuality(tier);
  $('quality').textContent =
    quality === 'auto' ? `QUALITY AUTO / ${tier.toUpperCase()}` : `QUALITY ${tier.toUpperCase()}`;
}
$('quality').onclick = () => {
  const options = ['auto', 'high', 'medium', 'low'] as const;
  quality = options[(options.indexOf(quality) + 1) % options.length];
  applyQuality(quality === 'auto' ? autoQuality.tier : quality);
};
applyQuality('medium');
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
let previous = performance.now();
function animate(now: number) {
  requestAnimationFrame(animate);
  const elapsed = (now - previous) / 1000;
  const dt = Math.min(elapsed, 0.1);
  previous = now;
  samplePerformance(elapsed);
  renderer.info.reset();
  if (mode === 'garage') {
    renderer.toneMapping = THREE.AgXToneMapping;
    controls.update(dt);
    renderer.render(garageScene, camera);
    audio.update(850, 0, 0, 0, false);
  } else {
    if (camera.view?.enabled) camera.clearViewOffset();
    if (mode !== 'paused' && mode !== 'finished') updateRace(dt);
    else audio.update(850, 0, 0, 0, false);
    finishPass.render(
      world!.scene,
      renderCamera,
      state.speed,
      mode === 'racing' ? state.boost : 0,
      impactFlash,
    );
  }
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
      stuntsAvailable: true,
      milestones: player?.stunt.milestones,
      stuntPhase: player?.stunt.phase,
      stunt: player
        ? {
            airtime: player.stunt.airtime,
            score: player.stunt.score,
            perfect: player.stunt.perfect,
            landings: player.stunt.landings,
            cinematicRemaining: player.stunt.cinematicRemaining,
          }
        : null,
      mode,
      time,
      progress: progress.progress,
      grounded: player?.grounded,
      position: player?.current.position.toArray(),
      rotation: player?.current.rotation.toArray(),
      wheelLengths: player ? [...player.wheelLength] : [],
      wheelMounts: player?.mounts,
      rivals: rivals.map((r) => ({
        distance: r.distance,
        speed: r.speed,
        grounded: r.physical?.grounded,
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
