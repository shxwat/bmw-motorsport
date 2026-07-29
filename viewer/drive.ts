import * as THREE from 'three';
import {
  createM5BossModel,
  createM5StudioLights,
  createM5StudioEnvironment,
  type ProceduralModelRuntime,
  type PaintPreset,
} from '../src/createM5Model.ts';
import { createTrack, type Track } from '../src/createTrack.ts';
import { createTrackside } from '../src/createTrackside.ts';
import {
  createCarState, stepCar, speedKmh, gearFor, isDrifting,
  DEFAULT_TUNING, type CarInput,
} from '../src/carPhysics.ts';
import { soundEngine } from '../src/soundEngine.ts';

// -----------------------------------------------------------------------------
// Paint choices, mirroring the studio's finishes.
// -----------------------------------------------------------------------------
const PAINTS: Array<{ key: PaintPreset; name: string; hex: string }> = [
  { key: 'alpinewhite', name: 'Alpine White', hex: '#f1f3ef' },
  { key: 'sapphireblack', name: 'Sapphire Black', hex: '#0c0f14' },
  { key: 'brooklyngrey', name: 'Brooklyn Grey', hex: '#6d6f6c' },
  { key: 'isleofman', name: 'Isle of Man Green', hex: '#0b3d2e' },
  { key: 'marinabayblue', name: 'Marina Bay Blue', hex: '#001d4a' },
  { key: 'tanzaniteblue', name: 'Tanzanite Blue II', hex: '#0a1128' },
  { key: 'torontored', name: 'Toronto Red', hex: '#7a0914' },
  { key: 'doningtongrey', name: 'Donington Grey', hex: '#4a4d4f' },
  { key: 'motegired', name: 'Motegi Red', hex: '#6a1215' },
  { key: 'snapperrocks', name: 'Snapper Rocks', hex: '#004c5e' },
];

let chosenPaint: PaintPreset = 'alpinewhite';

// -----------------------------------------------------------------------------
// Renderer / scene
// -----------------------------------------------------------------------------
const stage = document.getElementById('stage')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Fog tuned to the trackside sky's horizon colour so the treeline fades into
// it rather than ending on a hard edge. Pushed far out because the circuit is
// ~760 m round and the grandstands need to stay readable across it.
scene.fog = new THREE.Fog(0x2a3548, 200, 460);
scene.environment = createM5StudioEnvironment(renderer);
scene.add(createM5StudioLights());

// Sun-ish key so the grandstands and barriers have form; the studio rig alone
// is aimed at a car on a turntable, not a landscape.
const sun = new THREE.DirectionalLight(0xffe9c4, 1.5);
sun.position.set(-120, 90, 140);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0x9fb8dd, 0x2b3320, 0.55));

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 600);

const track: Track = createTrack();
scene.add(track.group);
scene.add(createTrackside(track));

const model = createM5BossModel({ castShadow: false, receiveShadow: false, preset: chosenPaint });
scene.add(model);
const runtime = (model.userData as any).sculptRuntime as ProceduralModelRuntime;
const parts = runtime.parts;

// -----------------------------------------------------------------------------
// Car state
// -----------------------------------------------------------------------------
const car = createCarState(track.startPosition, track.startHeading);

function resetCar() {
  car.position.copy(track.startPosition);
  car.heading = track.startHeading;
  car.velocity.set(0, 0, 0);
  car.yawRate = 0;
  lapStart = performance.now();
  passedHalfway = false;
}

// -----------------------------------------------------------------------------
// Input
// -----------------------------------------------------------------------------
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === ' ') e.preventDefault();
  if (k === 'r') resetCar();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

const input: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function readInput(dt: number) {
  const up = keys.has('w') || keys.has('arrowup');
  const down = keys.has('s') || keys.has('arrowdown');
  const left = keys.has('a') || keys.has('arrowleft');
  const rightKey = keys.has('d') || keys.has('arrowright');

  input.throttle = up ? 1 : 0;
  input.brake = down ? 1 : 0;
  input.handbrake = keys.has(' ');

  // Steering is eased rather than snapped to ±1, so the car doesn't dart.
  const target = (left ? 1 : 0) - (rightKey ? 1 : 0);
  input.steer = THREE.MathUtils.lerp(input.steer, target, Math.min(1, dt * 9));
}

// -----------------------------------------------------------------------------
// Skid marks & tyre smoke
// -----------------------------------------------------------------------------
const skidGroup = new THREE.Group();
scene.add(skidGroup);
const matSkid = new THREE.MeshBasicMaterial({
  color: 0x0a0a0c, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide,
});

let skidAccum = 0;
function layRubber(dt: number) {
  skidAccum += dt;
  if (skidAccum < 0.02) return;
  skidAccum = 0;
  const pts = rearContactPatches();
  pts.forEach((p) => {
    const geo = new THREE.PlaneGeometry(0.3, 0.42);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, matSkid);
    m.position.set(p.x, 0.014, p.z);
    m.rotation.y = car.heading;
    skidGroup.add(m);
    if (skidGroup.children.length > 900) {
      const old = skidGroup.children.shift();
      if (old) skidGroup.remove(old);
    }
  });
}

function rearContactPatches(): THREE.Vector3[] {
  const src = parts.rearWheelPoints;
  if (!src?.length) return [];
  model.updateMatrixWorld();
  return src.map((p) => p.clone().applyMatrix4(model.matrixWorld));
}

// Smoke: a small sprite pool, same idea as the studio scene.
const smokeTex = (() => {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
})();

type Puff = { sprite: THREE.Sprite; life: number; maxLife: number; vel: THREE.Vector3; scale: number };
const puffs: Puff[] = [];
const smokeGroup = new THREE.Group();
scene.add(smokeGroup);
for (let i = 0; i < 140; i++) {
  const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.visible = false;
  smokeGroup.add(s);
  puffs.push({ sprite: s, life: 0, maxLife: 1, vel: new THREE.Vector3(), scale: 0.4 });
}
let puffIdx = 0;
let smokeAccum = 0;

function emitSmoke(dt: number, rate: number) {
  smokeAccum += rate * dt;
  while (smokeAccum >= 1) {
    smokeAccum -= 1;
    const pts = rearContactPatches();
    pts.forEach((p) => {
      const puff = puffs[puffIdx];
      puffIdx = (puffIdx + 1) % puffs.length;
      puff.sprite.position.set(p.x, 0.15, p.z);
      puff.vel.set((Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 1.4);
      puff.life = 0;
      puff.maxLife = 1.1 + Math.random() * 0.9;
      puff.scale = 0.5 + Math.random() * 0.4;
      puff.sprite.visible = true;
    });
  }
}

function updateSmoke(dt: number) {
  for (const p of puffs) {
    if (!p.sprite.visible) continue;
    p.life += dt;
    if (p.life >= p.maxLife) { p.sprite.visible = false; continue; }
    const t = p.life / p.maxLife;
    p.vel.multiplyScalar(1 - 1.5 * dt);
    p.sprite.position.addScaledVector(p.vel, dt);
    p.scale += 1.5 * dt;
    p.sprite.scale.setScalar(p.scale);
    (p.sprite.material as THREE.SpriteMaterial).opacity = 0.5 * Math.min(1, t / 0.15) * (1 - t) ** 1.3;
  }
}

// -----------------------------------------------------------------------------
// Lap timing
// -----------------------------------------------------------------------------
let lapStart = performance.now();
let bestLap = Infinity;
let lapCount = 0;
let lastIndex = track.startIndex;
// A lap only counts if the car has been round the far side first — otherwise
// nudging back and forth over the start line would rack up laps.
let passedHalfway = false;

const HALF = Math.floor(track.centreline.length / 2);

function formatTime(ms: number): string {
  if (!isFinite(ms)) return '--:--.-';
  const total = ms / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function updateLap(index: number) {
  const N = track.centreline.length;
  if (Math.abs(index - HALF) < N * 0.12) passedHalfway = true;

  // Crossing the line forwards: index wraps from near N back to near 0.
  const wrapped = lastIndex > N * 0.85 && index < N * 0.15;
  if (wrapped && passedHalfway) {
    const now = performance.now();
    const lap = now - lapStart;
    lapStart = now;
    lapCount++;
    if (lap < bestLap) bestLap = lap;
    passedHalfway = false;
    elBestTime.textContent = formatTime(bestLap);
    elLapCount.textContent = String(lapCount);
  }
  lastIndex = index;
}

// -----------------------------------------------------------------------------
// HUD
// -----------------------------------------------------------------------------
const elSpeed = document.getElementById('speed')!;
const elGear = document.getElementById('gear')!;
const elLapTime = document.getElementById('lap-time')!;
const elBestTime = document.getElementById('best-time')!;
const elLapCount = document.getElementById('lap-count')!;
const elDrift = document.getElementById('drift-flag')!;
const elOff = document.getElementById('offtrack')!;
const elHud = document.getElementById('hud')!;
const elBack = document.getElementById('back-link')!;

// -----------------------------------------------------------------------------
// Setup screen
// -----------------------------------------------------------------------------
const swatchHost = document.getElementById('swatches')!;
PAINTS.forEach((p, i) => {
  const btn = document.createElement('button');
  btn.className = 'paint' + (i === 0 ? ' active' : '');
  btn.innerHTML = `<span class="chip" style="background:${p.hex}"></span><span>${p.name}</span>`;
  btn.addEventListener('click', () => {
    chosenPaint = p.key;
    runtime.setPreset(p.key);
    swatchHost.querySelectorAll('.paint').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
  });
  swatchHost.appendChild(btn);
});

let driving = false;
document.getElementById('start-btn')!.addEventListener('click', () => {
  runtime.setPreset(chosenPaint);
  document.getElementById('setup')!.classList.add('hidden');
  elHud.classList.add('on');
  elBack.classList.add('on');
  driving = true;
  resetCar();
  // Browsers only allow audio after a gesture; this click is it. The engine
  // then runs continuously and is modulated per frame, rather than being
  // retriggered.
  soundEngine.ensureAudio();
  soundEngine.startEngine();
});

// Stop the oscillator bank if the page is hidden, so a backgrounded tab isn't
// left droning.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) soundEngine.stopEngine();
  else if (driving) soundEngine.startEngine();
});

// -----------------------------------------------------------------------------
// Camera
// -----------------------------------------------------------------------------
const camTarget = new THREE.Vector3();
const camDesired = new THREE.Vector3();

function updateCamera(dt: number, first: boolean) {
  const back = new THREE.Vector3(Math.sin(car.heading), 0, Math.cos(car.heading));
  // Sit behind and above, and let speed push the camera back a little so fast
  // sections feel faster without changing FOV.
  const dist = 8.4 + Math.min(car.speed * 0.12, 3.2);
  camDesired.copy(car.position).addScaledVector(back, -dist);
  camDesired.y = 3.5;

  // Look slightly ahead of the car rather than at it, so corners open up.
  camTarget.copy(car.position).addScaledVector(back, 6).setY(0.9);

  if (first) {
    camera.position.copy(camDesired);
  } else {
    camera.position.lerp(camDesired, Math.min(1, dt * 3.4));
  }
  camera.lookAt(camTarget);
}

// -----------------------------------------------------------------------------
// Wheel visuals
// -----------------------------------------------------------------------------
let wheelRoll = 0;
function updateWheels(dt: number) {
  // Roll rate from road speed: circumference of a ~0.34 m radius wheel.
  wheelRoll += (car.velocity.dot(new THREE.Vector3(Math.sin(car.heading), 0, Math.cos(car.heading))) / 0.34) * dt;
  const steerVis = input.steer * THREE.MathUtils.degToRad(26);
  parts.wheels?.forEach((w) => {
    w.rotation.x = wheelRoll;
    if (w.name.includes('front')) w.rotation.y = steerVis;
  });
}

// -----------------------------------------------------------------------------
// Loop
// -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let firstFrame = true;
let screechSoundAccum = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (driving) {
    readInput(dt);

    const { index, lateral } = track.locate(car.position);
    const onTrack = Math.abs(lateral) < track.halfWidth;

    stepCar(car, input, dt, DEFAULT_TUNING, onTrack);

    model.position.copy(car.position);
    model.rotation.y = car.heading;

    // Body leans into the slide and squats under power.
    const shell = runtime.subAssemblies['BodyShellAssembly'];
    if (shell?.obj) {
      shell.obj.rotation.z = THREE.MathUtils.clamp(-car.lateralSpeed * 0.012, -0.06, 0.06);
      shell.obj.rotation.x = -0.008 * input.throttle + 0.012 * input.brake;
    }

    updateWheels(dt);
    updateLap(index);

    const drifting = isDrifting(car);
    if (drifting) {
      layRubber(dt);
      emitSmoke(dt, 26);
    }
    // Engine note tracks the car continuously rather than retriggering a
    // one-shot rev on a timer, which is what made it sound canned. Revs are
    // derived from road speed within the current gear's band, so the note
    // rises through a gear and drops on the shift.
    const kmh = speedKmh(car);
    const g = gearFor(car);
    const bandLow = [0, 0, 32, 62, 96, 132, 176][g] ?? 0;
    const bandHigh = [32, 32, 62, 96, 132, 176, 240][g] ?? 240;
    const inGear = THREE.MathUtils.clamp((kmh - bandLow) / Math.max(1, bandHigh - bandLow), 0, 1);
    // Idle floor so it still burbles at a standstill, and throttle lifts revs
    // even when the car isn't yet moving.
    const rpm01 = Math.max(0.08 + 0.5 * input.throttle * (g === 0 ? 1 : 0), inGear * 0.94 + 0.06);
    soundEngine.setEngineState(rpm01, input.throttle);

    screechSoundAccum += dt;
    if (drifting && screechSoundAccum > 0.9) {
      screechSoundAccum = 0;
      soundEngine.playTireScreech(1.1);
    }

    elSpeed.textContent = String(Math.round(kmh));
    elGear.textContent = g === 0 ? 'N' : String(g);
    elLapTime.textContent = formatTime(performance.now() - lapStart);
    elDrift.classList.toggle('on', drifting);
    elOff.classList.toggle('on', !onTrack);

    updateCamera(dt, firstFrame);
    firstFrame = false;
  } else {
    // Slow turntable on the setup screen.
    model.rotation.y += dt * 0.25;
    const r = 11;
    const a = performance.now() * 0.00013;
    camera.position.set(Math.sin(a) * r, 3.4, Math.cos(a) * r);
    camera.lookAt(0, 0.7, 0);
  }

  updateSmoke(dt);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// Park the car on the grid so the setup-screen turntable has it centred.
model.position.set(0, 0, 0);
animate();
