import * as THREE from 'three';
import {
  createM5BossModel,
  createM5StudioLights,
  createM5StudioEnvironment,
  type ProceduralModelRuntime,
  type PaintPreset,
} from '../src/createM5Model.ts';
import { createDriftArena, type DriftArena } from '../src/createDriftArena.ts';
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
scene.fog = new THREE.Fog(0x11151f, 150, 380);
scene.environment = createM5StudioEnvironment(renderer);
scene.add(createM5StudioLights());

// Night-ish ambient; the pad's own floodlights do most of the lighting.
scene.add(new THREE.HemisphereLight(0x5a6b8c, 0x241f18, 0.5));
const moon = new THREE.DirectionalLight(0xcbd8f0, 0.6);
moon.position.set(-90, 120, -60);
scene.add(moon);

// Sky dome, so the horizon isn't a void.
{
  const c = document.createElement('canvas');
  c.width = 8; c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#04060c');
  g.addColorStop(0.5, '#0a1020');
  g.addColorStop(0.78, '#182238');
  g.addColorStop(1.0, '#2b3548');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(460, 32, 20),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide, depthWrite: false })
  );
  scene.add(sky);
}

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 700);

const arena: DriftArena = createDriftArena();
scene.add(arena.group);

const model = createM5BossModel({ castShadow: false, receiveShadow: false, preset: chosenPaint });
scene.add(model);
const runtime = (model.userData as any).sculptRuntime as ProceduralModelRuntime;
const parts = runtime.parts;

// -----------------------------------------------------------------------------
// Car state
// -----------------------------------------------------------------------------
const car = createCarState(arena.startPosition, arena.startHeading);

function resetCar() {
  car.position.copy(arena.startPosition);
  car.heading = arena.startHeading;
  car.velocity.set(0, 0, 0);
  car.yawRate = 0;
  driftScore = 0;
  driftCombo = 0;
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
  if (k === 'v') cycleCamera();
  if (k === 'c') skidGroup.clear();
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

  // Eased rather than snapped to ±1, so the car doesn't dart.
  const target = (left ? 1 : 0) - (rightKey ? 1 : 0);
  input.steer = THREE.MathUtils.lerp(input.steer, target, Math.min(1, dt * 9));
}

// -----------------------------------------------------------------------------
// Mouse look
//
// Drag to orbit rather than free-look-on-move: the pointer has to stay usable
// for the setup screen and the page, and a camera that swings whenever the
// mouse drifts across the window is unusable while driving.
// -----------------------------------------------------------------------------
let lookYaw = 0;
let lookPitch = 0;
let dragging = false;
let lastX = 0;
let lastY = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointerup', (e) => {
  dragging = false;
  renderer.domElement.releasePointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  lookYaw -= (e.clientX - lastX) * 0.005;
  lookPitch -= (e.clientY - lastY) * 0.004;
  lookPitch = THREE.MathUtils.clamp(lookPitch, -0.5, 0.9);
  lastX = e.clientX;
  lastY = e.clientY;
});
renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  chaseDistance = THREE.MathUtils.clamp(chaseDistance + e.deltaY * 0.01, 4.5, 22);
}, { passive: false });

// -----------------------------------------------------------------------------
// Camera modes
// -----------------------------------------------------------------------------
const CAMERA_MODES = ['Chase', 'Cockpit', 'Bonnet', 'Bumper', 'Orbit'] as const;
type CameraMode = typeof CAMERA_MODES[number];
let cameraMode = 0;
let chaseDistance = 8.6;

function cycleCamera() {
  cameraMode = (cameraMode + 1) % CAMERA_MODES.length;
  // Mouse offset is per-mode in spirit; resetting avoids inheriting a wild
  // angle from the previous view.
  lookYaw = 0;
  lookPitch = 0;
  elCamMode.textContent = CAMERA_MODES[cameraMode];
}

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const fwd = new THREE.Vector3();
const rightV = new THREE.Vector3();

function updateCamera(dt: number, snap: boolean) {
  const mode: CameraMode = CAMERA_MODES[cameraMode];
  fwd.set(Math.sin(car.heading), 0, Math.cos(car.heading));
  rightV.set(Math.cos(car.heading), 0, -Math.sin(car.heading));

  // Interior views are rigid to the body; a smoothed camera inside the cabin
  // reads as the car sliding around the driver.
  const rigid = mode === 'Cockpit' || mode === 'Bonnet' || mode === 'Bumper';

  if (mode === 'Cockpit') {
    const eye = parts.driverEye
      ? parts.driverEye.clone().applyMatrix4(model.matrixWorld)
      : car.position.clone().addScaledVector(fwd, 0.1).setY(1.15);
    camPos.copy(eye);
    // Look where the car points, offset by the mouse so you can look into a
    // corner — which is most of the point of a cockpit view while drifting.
    const yaw = car.heading + lookYaw;
    camLook.set(
      camPos.x + Math.sin(yaw) * 10,
      camPos.y + lookPitch * 6 - 0.6,
      camPos.z + Math.cos(yaw) * 10
    );
  } else if (mode === 'Bonnet') {
    camPos.copy(car.position).addScaledVector(fwd, 1.15).setY(1.16);
    const yaw = car.heading + lookYaw;
    camLook.set(camPos.x + Math.sin(yaw) * 12, camPos.y + lookPitch * 6 - 0.9, camPos.z + Math.cos(yaw) * 12);
  } else if (mode === 'Bumper') {
    camPos.copy(car.position).addScaledVector(fwd, 2.05).setY(0.42);
    const yaw = car.heading + lookYaw;
    camLook.set(camPos.x + Math.sin(yaw) * 12, camPos.y + lookPitch * 5 - 0.2, camPos.z + Math.cos(yaw) * 12);
  } else if (mode === 'Orbit') {
    // Fully mouse-driven; the car's heading is ignored so you can inspect it
    // from a fixed angle while it slides.
    const d = chaseDistance * 1.1;
    camPos.set(
      car.position.x + Math.sin(lookYaw) * d,
      car.position.y + 2.2 + lookPitch * 6,
      car.position.z + Math.cos(lookYaw) * d
    );
    camLook.copy(car.position).setY(0.7);
  } else {
    // Chase. Sits behind the car's *heading*, not its velocity, so during a
    // slide you see the car side-on — which is what makes a drift readable.
    const yaw = car.heading + lookYaw;
    const d = chaseDistance + Math.min(car.speed * 0.11, 3);
    camPos.set(
      car.position.x - Math.sin(yaw) * d,
      car.position.y + 3.15 + lookPitch * 5,
      car.position.z - Math.cos(yaw) * d
    );
    camLook.copy(car.position).addScaledVector(fwd, 5.5).setY(0.95);
  }

  if (snap || rigid) {
    camera.position.copy(camPos);
  } else {
    camera.position.lerp(camPos, Math.min(1, dt * 4.2));
  }
  camera.lookAt(camLook);

  // Body roll leans the view a touch in the outside views — subtle, but it's
  // what makes a slide feel like it has weight.
  if (!rigid) {
    camera.rotation.z += THREE.MathUtils.clamp(-car.lateralSpeed * 0.004, -0.05, 0.05);
  }
}

// -----------------------------------------------------------------------------
// Skid marks & tyre smoke
// -----------------------------------------------------------------------------
const skidGroup = new THREE.Group();
scene.add(skidGroup);
const matSkid = new THREE.MeshBasicMaterial({
  color: 0x0a0a0c, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
});

let skidAccum = 0;
function layRubber(dt: number) {
  skidAccum += dt;
  if (skidAccum < 0.018) return;
  skidAccum = 0;
  rearContactPatches().forEach((p) => {
    const geo = new THREE.PlaneGeometry(0.3, 0.44);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, matSkid);
    m.position.set(p.x, 0.02, p.z);
    m.rotation.y = car.heading;
    skidGroup.add(m);
    // A drift pad is for laying rubber, so the budget is generous — but
    // capped, or a long session leaks meshes until the tab dies.
    if (skidGroup.children.length > 2600) {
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

const smokeTex = (() => {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.17)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
})();

type Puff = { sprite: THREE.Sprite; life: number; maxLife: number; vel: THREE.Vector3; scale: number };
const puffs: Puff[] = [];
const smokeGroup = new THREE.Group();
scene.add(smokeGroup);
for (let i = 0; i < 220; i++) {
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
    rearContactPatches().forEach((p) => {
      const puff = puffs[puffIdx];
      puffIdx = (puffIdx + 1) % puffs.length;
      puff.sprite.position.set(p.x, 0.16, p.z);
      puff.vel.set((Math.random() - 0.5) * 1.7, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.7);
      puff.life = 0;
      puff.maxLife = 1.3 + Math.random() * 1.1;
      puff.scale = 0.55 + Math.random() * 0.5;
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
    p.vel.multiplyScalar(1 - 1.4 * dt);
    p.sprite.position.addScaledVector(p.vel, dt);
    p.scale += 1.7 * dt;
    p.sprite.scale.setScalar(p.scale);
    (p.sprite.material as THREE.SpriteMaterial).opacity = 0.5 * Math.min(1, t / 0.15) * (1 - t) ** 1.3;
  }
}

// -----------------------------------------------------------------------------
// Drift scoring — the skid-pad equivalent of a lap timer.
// -----------------------------------------------------------------------------
let driftScore = 0;
let driftCombo = 0;
let driftHold = 0;

function updateDriftScore(dt: number, drifting: boolean) {
  if (drifting) {
    driftHold += dt;
    // Combo climbs the longer a slide is held, and steeper angles pay more.
    driftCombo = Math.min(5, 1 + driftHold * 0.55);
    const angleFactor = Math.min(1.6, Math.abs(car.slipAngle) / 0.6);
    driftScore += dt * car.speed * angleFactor * driftCombo * 2.4;
  } else {
    // Short grace period, so flicking between directions doesn't reset the
    // combo mid-transition.
    driftHold = Math.max(0, driftHold - dt * 2.5);
    if (driftHold <= 0) driftCombo = 0;
  }
}

// -----------------------------------------------------------------------------
// HUD
// -----------------------------------------------------------------------------
const elSpeed = document.getElementById('speed')!;
const elGear = document.getElementById('gear')!;
const elAngle = document.getElementById('angle')!;
const elScore = document.getElementById('score')!;
const elCombo = document.getElementById('combo')!;
const elCamMode = document.getElementById('cam-mode')!;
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
  elCamMode.textContent = CAMERA_MODES[cameraMode];
  // Browsers only allow audio after a gesture; this click is it.
  soundEngine.ensureAudio();
  soundEngine.startEngine();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) soundEngine.stopEngine();
  else if (driving) soundEngine.startEngine();
});

// -----------------------------------------------------------------------------
// Wheels + steering wheel
// -----------------------------------------------------------------------------
let wheelRoll = 0;

function updateWheels(dt: number) {
  wheelRoll += (car.velocity.dot(fwd) / 0.34) * dt;
  const steerVis = input.steer * THREE.MathUtils.degToRad(26);
  parts.wheels?.forEach((w) => {
    w.rotation.x = wheelRoll;
    if (w.name.includes('front')) w.rotation.y = steerVis;
  });

  // The steering wheel turns far more than the road wheels — that ratio is
  // what makes it look like a car rather than a go-kart. ~15:1 against 26° of
  // lock puts it near two turns lock-to-lock, which is about right for an M5.
  if (parts.steeringWheel) {
    parts.steeringWheel.rotation.z = -input.steer * THREE.MathUtils.degToRad(390);
  }
}

// -----------------------------------------------------------------------------
// Loop
// -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let firstFrame = true;
let screechAccum = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (driving) {
    readInput(dt);

    const onPad = arena.isOnPad(car.position);
    stepCar(car, input, dt, DEFAULT_TUNING, onPad);

    model.position.copy(car.position);
    model.rotation.y = car.heading;

    const shell = runtime.subAssemblies['BodyShellAssembly'];
    if (shell?.obj) {
      shell.obj.rotation.z = THREE.MathUtils.clamp(-car.lateralSpeed * 0.012, -0.06, 0.06);
      shell.obj.rotation.x = -0.008 * input.throttle + 0.012 * input.brake;
    }

    updateWheels(dt);

    const drifting = isDrifting(car);
    updateDriftScore(dt, drifting);
    if (drifting) {
      layRubber(dt);
      emitSmoke(dt, 34);
    }

    // Revs from road speed within the current gear's band, so the note climbs
    // through a gear and drops on the shift.
    const kmh = speedKmh(car);
    const g = gearFor(car);
    const bandLow = [0, 0, 32, 62, 96, 132, 176][g] ?? 0;
    const bandHigh = [32, 32, 62, 96, 132, 176, 240][g] ?? 240;
    const inGear = THREE.MathUtils.clamp((kmh - bandLow) / Math.max(1, bandHigh - bandLow), 0, 1);
    const rpm01 = Math.max(0.08 + 0.5 * input.throttle * (g === 0 ? 1 : 0), inGear * 0.94 + 0.06);
    soundEngine.setEngineState(rpm01, input.throttle);

    screechAccum += dt;
    if (drifting && screechAccum > 0.9) {
      screechAccum = 0;
      soundEngine.playTireScreech(1.1);
    }

    elSpeed.textContent = String(Math.round(kmh));
    elGear.textContent = g === 0 ? 'N' : String(g);
    elAngle.textContent = `${Math.round(Math.abs(car.slipAngle) * 180 / Math.PI)}°`;
    elScore.textContent = String(Math.round(driftScore));
    elCombo.textContent = driftCombo > 0 ? `x${driftCombo.toFixed(1)}` : '—';
    elDrift.classList.toggle('on', drifting);
    elOff.classList.toggle('on', !onPad);

    updateCamera(dt, firstFrame);
    firstFrame = false;
  } else {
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

model.position.set(0, 0, 0);
animate();
