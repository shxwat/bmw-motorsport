import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  createM5BossModel,
  createM5StudioLights,
  createM5StudioEnvironment,
  frameM5Camera,
  type ProceduralModelRuntime,
  type PaintPreset,
} from '../src/createM5Model.ts';
import { soundEngine } from '../src/soundEngine.ts';

const stage = document.getElementById('stage')!;
const fpsVal = document.getElementById('fps-val')!;
const statusVal = document.getElementById('status-val')!;

// -----------------------------------------------------------------------------
// WebGL Renderer Setup
// -----------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07080c);
scene.fog = new THREE.Fog(0x07080c, 14, 30);

const envTex = createM5StudioEnvironment(renderer);
scene.environment = envTex;

// -----------------------------------------------------------------------------
// Model & Runtime Setup
// -----------------------------------------------------------------------------
const model = createM5BossModel({ castShadow: false, receiveShadow: false, preset: 'alpinewhite' });
scene.add(model);

const runtime = (model.userData as any).sculptRuntime as ProceduralModelRuntime;
const parts = runtime.parts;
const subAssemblies = runtime.subAssemblies;

const lights = createM5StudioLights();
scene.add(lights);

const flameLight = new THREE.PointLight(0xff5a1e, 0, 5, 2);
flameLight.position.set(0, 0.44, 2.4);
scene.add(flameLight);

const center = new THREE.Vector3(0, 0.5, 0);
const groundY = 0;

// -----------------------------------------------------------------------------
// Studio Floor
// -----------------------------------------------------------------------------
// Floor ring, swept through the M tri-colour rather than a single flat blue.
// Built as three arcs so the colours are actual geometry — a gradient would
// need a texture, and this reads cleaner at a glancing viewing angle.
const M_TRI = [0x0653d9, 0x6a1f7a, 0xd6001c];
const floorRing = new THREE.Group();
M_TRI.forEach((color, i) => {
  const arc = new THREE.Mesh(
    new THREE.RingGeometry(3.58, 3.68, 64, 1, (i * Math.PI * 2) / 3, (Math.PI * 2) / 3),
    new THREE.MeshBasicMaterial({
      color, side: THREE.DoubleSide, transparent: true, opacity: 0.42, toneMapped: false,
    })
  );
  floorRing.add(arc);
});
floorRing.rotation.x = -Math.PI / 2;
floorRing.position.set(0, groundY + 0.01, 0);
scene.add(floorRing);

// Concentric guide rings, faint — gives the floor some depth instead of the
// single lonely ring, and reads as a turntable pad.
[2.2, 4.9].forEach((r) => {
  const guide = new THREE.Mesh(
    new THREE.RingGeometry(r, r + 0.02, 96),
    new THREE.MeshBasicMaterial({
      color: 0x8fa4c4, side: THREE.DoubleSide, transparent: true, opacity: 0.12,
    })
  );
  guide.rotation.x = -Math.PI / 2;
  guide.position.set(0, groundY + 0.008, 0);
  scene.add(guide);
});

// -----------------------------------------------------------------------------
// DRIFT SKID MARKS SYSTEM
// -----------------------------------------------------------------------------
const skidGroup = new THREE.Group();
scene.add(skidGroup);
const matSkidMark = new THREE.MeshBasicMaterial({
  color: 0x0a0a0c, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide,
});

// Marks are aligned to the direction of travel and the cap is high enough to
// hold a complete donut ring — at 90 the start of the circle was being
// recycled away before the car came back around to close it.
function spawnSkidMarks(rearWheelPoints: THREE.Vector3[], heading: number) {
  if (!rearWheelPoints || rearWheelPoints.length === 0) return;
  rearWheelPoints.forEach((pt) => {
    const geo = new THREE.PlaneGeometry(0.26, 0.34);
    geo.rotateX(-Math.PI / 2);
    const mark = new THREE.Mesh(geo, matSkidMark);
    mark.position.set(pt.x, 0.012, pt.z);
    mark.rotation.y = heading + (Math.random() - 0.5) * 0.12;
    skidGroup.add(mark);

    if (skidGroup.children.length > 420) {
      const oldest = skidGroup.children.shift();
      if (oldest) skidGroup.remove(oldest);
    }
  });
}

// -----------------------------------------------------------------------------
// 1. BLUEPRINT GUIDELINES FOR DISASSEMBLY
// -----------------------------------------------------------------------------
const assemblyLinesGroup = new THREE.Group();
assemblyLinesGroup.visible = false;
scene.add(assemblyLinesGroup);

const matBlueprintLine = new THREE.LineDashedMaterial({
  color: 0x0653d9, dashSize: 0.06, gapSize: 0.04, transparent: true, opacity: 0.75,
});

const lineGeometries: THREE.BufferGeometry[] = [];
Object.values(subAssemblies).forEach((sub) => {
  const points = [sub.homePos.clone(), sub.explodePos.clone()];
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  lineGeometries.push(geo);
  const line = new THREE.Line(geo, matBlueprintLine);
  line.computeLineDistances();
  assemblyLinesGroup.add(line);
});

function updateAssemblyBlueprintLines(progress: number) {
  assemblyLinesGroup.visible = progress > 0.05;
  let idx = 0;
  Object.values(subAssemblies).forEach((sub) => {
    const geo = lineGeometries[idx++];
    if (geo) {
      const positions = geo.attributes.position as THREE.BufferAttribute;
      positions.setXYZ(0, sub.homePos.x, sub.homePos.y, sub.homePos.z);
      positions.setXYZ(1, sub.obj.position.x, sub.obj.position.y, sub.obj.position.z);
      positions.needsUpdate = true;
    }
  });
  matBlueprintLine.opacity = Math.min(1.0, progress * 1.5);
}

// -----------------------------------------------------------------------------
// 2. EXHAUST SMOKE, TIRE BURNOUT & BACKFIRE FLAME PARTICLE SYSTEM
// -----------------------------------------------------------------------------
const particleGroup = new THREE.Group();
scene.add(particleGroup);

function createSmokeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * size * 0.22;
    const cx = size / 2 + Math.cos(a) * r;
    const cy = size / 2 + Math.sin(a) * r;
    const rad = size * (0.10 + Math.random() * 0.16);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.30)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function createFlameTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.08)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const smokeTex = createSmokeTexture();
const flameTex = createFlameTexture();

const FLAME_RAMP = [
  new THREE.Color(0xfff8dc), new THREE.Color(0xffd166), new THREE.Color(0xff8c1a),
  new THREE.Color(0xe0350a), new THREE.Color(0x3d0703),
];

function sampleFlameColor(t: number, out: THREE.Color) {
  const s = THREE.MathUtils.clamp(t, 0, 1) * (FLAME_RAMP.length - 1);
  const i = Math.min(Math.floor(s), FLAME_RAMP.length - 2);
  out.copy(FLAME_RAMP[i]).lerp(FLAME_RAMP[i + 1], s - i);
}

type ParticleKind = 'flame' | 'exhaust' | 'tire';
type Particle = {
  sprite: THREE.Sprite; mat: THREE.SpriteMaterial; vel: THREE.Vector3;
  life: number; maxLife: number; kind: ParticleKind;
  scale: number; growth: number; drag: number; buoyancy: number; peakOpacity: number; spin: number;
};

const PARTICLE_COUNT = 260;
const particlePool: Particle[] = [];
for (let i = 0; i < PARTICLE_COUNT; i++) {
  const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.visible = false;
  particleGroup.add(sprite);
  particlePool.push({
    sprite, mat, vel: new THREE.Vector3(), life: 0, maxLife: 1, kind: 'exhaust',
    scale: 0.1, growth: 1, drag: 1, buoyancy: 0, peakOpacity: 0.4, spin: 0,
  });
}

let nextParticle = 0;
function acquireParticle(): Particle | null {
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = particlePool[nextParticle];
    nextParticle = (nextParticle + 1) % PARTICLE_COUNT;
    if (!p.sprite.visible) return p;
  }
  const p = particlePool[nextParticle];
  nextParticle = (nextParticle + 1) % PARTICLE_COUNT;
  return p;
}

const tmpColor = new THREE.Color();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function spawnFlame(origin: THREE.Vector3, dir: THREE.Vector3, core = false) {
  const p = acquireParticle();
  if (!p) return;
  p.kind = 'flame';
  p.sprite.position.copy(origin);
  p.sprite.position.x += rand(-0.005, 0.005);
  p.sprite.position.y += rand(-0.005, 0.005);
  if (core) {
    p.vel.copy(dir).multiplyScalar(rand(0.6, 1.4));
    p.maxLife = rand(0.06, 0.12); p.scale = rand(0.06, 0.10); p.growth = rand(0.2, 0.5);
    p.drag = 4.0; p.buoyancy = 0.1; p.spin = 0;
  } else {
    // Shoot straight out along exhaust direction (+Z) with zero sideways deflection
    p.vel.copy(dir).multiplyScalar(rand(3.5, 6.0));
    p.vel.x += rand(-0.08, 0.08); p.vel.y += rand(-0.05, 0.12);
    p.maxLife = rand(0.10, 0.20); p.scale = rand(0.04, 0.07); p.growth = rand(0.6, 1.2);
    p.drag = 6.0; p.buoyancy = 0.5; p.spin = rand(-3, 3);
  }
  p.life = 0; p.peakOpacity = 1.0;
  p.mat.map = flameTex; p.mat.blending = THREE.AdditiveBlending;
  p.sprite.renderOrder = 6; p.mat.needsUpdate = true; p.sprite.visible = true;
}

function spawnExhaustSmoke(origin: THREE.Vector3, dir: THREE.Vector3) {
  const p = acquireParticle();
  if (!p) return;
  p.kind = 'exhaust';
  p.sprite.position.copy(origin);
  p.sprite.position.x += rand(-0.02, 0.02);
  p.sprite.position.y += rand(-0.02, 0.02);
  p.vel.copy(dir).multiplyScalar(rand(1.8, 3.6));
  p.vel.x += rand(-0.28, 0.28); p.vel.y += rand(-0.05, 0.3);
  p.maxLife = rand(1.1, 2.0); p.life = 0; p.scale = rand(0.08, 0.14); p.growth = rand(0.7, 1.2);
  p.drag = 2.0; p.buoyancy = 0.45; p.peakOpacity = rand(0.14, 0.26); p.spin = rand(-1.1, 1.1);
  p.mat.map = smokeTex; p.mat.blending = THREE.NormalBlending; p.mat.color.setHex(0x8d959f);
  p.sprite.renderOrder = 5; p.mat.needsUpdate = true; p.sprite.visible = true;
}

function spawnTireSmoke(origin: THREE.Vector3, outward: number) {
  const p = acquireParticle();
  if (!p) return;
  p.kind = 'tire';
  p.sprite.position.copy(origin);
  p.sprite.position.x += rand(-0.08, 0.08);
  p.sprite.position.z += rand(-0.12, 0.12);
  p.vel.set(outward * rand(0.4, 1.5), rand(0.25, 0.8), rand(1.2, 3.0));
  p.maxLife = rand(1.4, 2.6); p.life = 0; p.scale = rand(0.12, 0.2); p.growth = rand(1.3, 2.1);
  p.drag = 1.5; p.buoyancy = 0.7; p.peakOpacity = rand(0.2, 0.36); p.spin = rand(-0.9, 0.9);
  p.mat.map = smokeTex; p.mat.blending = THREE.NormalBlending; p.mat.color.setHex(0xd8dee6);
  p.sprite.renderOrder = 5; p.mat.needsUpdate = true; p.sprite.visible = true;
}

const emitAccumulators = { flame: 0, exhaust: 0, tire: 0 };

function emitFlames(delta: number, rate: number) {
  const points = parts.exhaustPoints;
  const dir = parts.exhaustDirection;
  if (!points?.length || !dir) return;
  emitAccumulators.flame += rate * delta;
  let burst = 0;
  while (emitAccumulators.flame >= 1) {
    emitAccumulators.flame -= 1;
    points.forEach((pt) => spawnFlame(pt, dir));
    if (burst++ % 3 === 0) points.forEach((pt) => spawnFlame(pt, dir, true));
  }
}

function emitExhaustSmoke(delta: number, rate: number) {
  const points = parts.exhaustPoints;
  const dir = parts.exhaustDirection;
  if (!points?.length || !dir) return;
  emitAccumulators.exhaust += rate * delta;
  while (emitAccumulators.exhaust >= 1) {
    emitAccumulators.exhaust -= 1;
    points.forEach((pt) => spawnExhaustSmoke(pt, dir));
  }
}

// Takes explicit points because during a donut the car is moving, so the
// contact patches have to be the car's *current* world positions — the
// stored ones are in the model's own space and would leave the smoke
// trailing behind at the origin.
function emitTireSmoke(delta: number, rate: number, points: THREE.Vector3[]) {
  if (!points.length) return;
  emitAccumulators.tire += rate * delta;
  while (emitAccumulators.tire >= 1) {
    emitAccumulators.tire -= 1;
    points.forEach((pt) => spawnTireSmoke(pt, Math.sign(pt.x) || 1));
  }
}

/** Rear contact patches in world space, following the car as it moves. */
function rearWheelWorldPoints(): THREE.Vector3[] {
  const src = parts.rearWheelPoints;
  if (!src?.length) return [];
  model.updateMatrixWorld();
  return src.map((p) => p.clone().applyMatrix4(model.matrixWorld));
}

function updateParticles(delta: number) {
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = particlePool[i];
    if (!p.sprite.visible) continue;
    p.life += delta;
    if (p.life >= p.maxLife) { p.sprite.visible = false; p.mat.opacity = 0; continue; }
    const t = p.life / p.maxLife;
    p.vel.multiplyScalar(Math.max(0, 1 - p.drag * delta));
    p.vel.y += p.buoyancy * delta;
    p.sprite.position.addScaledVector(p.vel, delta);
    if (p.kind !== 'flame' && p.sprite.position.y < 0.05) {
      p.sprite.position.y = 0.05;
      p.vel.y = Math.abs(p.vel.y) * 0.25;
    }
    p.scale += p.growth * delta;
    p.sprite.scale.set(p.scale, p.scale, 1);
    p.mat.rotation += p.spin * delta;
    if (p.kind === 'flame') {
      sampleFlameColor(t, tmpColor);
      p.mat.color.copy(tmpColor);
      p.mat.opacity = p.peakOpacity * Math.pow(1 - t, 1.7);
    } else {
      const fadeIn = Math.min(1, t / 0.15);
      p.mat.opacity = p.peakOpacity * fadeIn * Math.pow(1 - t, 1.4);
    }
  }
}

// -----------------------------------------------------------------------------
// Camera & Orbit Controls
// -----------------------------------------------------------------------------
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
frameM5Camera(camera);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enableRotate = true;
controls.enableZoom = true;
controls.enablePan = false;
controls.rotateSpeed = 1.0;
controls.zoomSpeed = 1.2;
controls.panSpeed = 1.0;
controls.autoRotate = false;
controls.autoRotateSpeed = 1.8;
controls.target.copy(center);
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minPolarAngle = 0.45;
controls.minDistance = 2.5;
controls.maxDistance = 14;

// -----------------------------------------------------------------------------
// State & Animations
// -----------------------------------------------------------------------------
let isExploded = false;
let explodeProgress = 0;
let isRevving = false;
let revTimer = 0;
// Overwritten with the sound's real length once it starts; this is just the
// synth blip's length, used until then.
let revDuration = 1.6;
let isDrift = false;
let driftTimer = 0;
// Donut: how long it runs, how wide the circle is, and how fast the car goes
// around. Angle is integrated rather than derived from the timer so the spin
// can ease in and out without the car jumping position.
const DONUT_DURATION = 7.0;
const DONUT_RADIUS = 1.75;
const DONUT_REVS = 2.4;
const DONUT_OMEGA = (Math.PI * 2 * DONUT_REVS) / DONUT_DURATION;
let donutAngle = 0;
let isFlames = false;
let flameTimer = 0;
let isHeadlightsOn = false;
let headlightMix = 0;
let brakeMix = 0;
let isSlowMo = false;

let isCamTransitioning = false;
let targetCamPos = camera.position.clone();
let targetCamLook = center.clone();

function transitionCameraTo(pos: THREE.Vector3, look: THREE.Vector3) {
  targetCamPos.copy(pos);
  targetCamLook.copy(look);
  isCamTransitioning = true;
}

// Drift chase camera: swings to a low rear 3/4 angle to watch the burnout,
// then swings back to wherever the viewer had it before. Skipped if the
// viewer is actively dragging the orbit camera when Drift Mode fires, so it
// never fights their input.
let isUserDragging = false;
let driftCameraActive = false;
const preDriftCamPos = new THREE.Vector3();
const preDriftCamLook = new THREE.Vector3();

function startDriftCamera() {
  if (isUserDragging) return;
  preDriftCamPos.copy(camera.position);
  preDriftCamLook.copy(controls.target);
  driftCameraActive = true;

  // Frame the whole donut, not the car. A tight chase shot on a car that's
  // circling just swings it in and out of frame — pulling back to the centre
  // of the circle keeps both the car and the ring of skid marks in view.
  const donutCentre = new THREE.Vector3(0, 0.4, -DONUT_RADIUS);
  const wide = DONUT_RADIUS + 6.4;
  transitionCameraTo(
    new THREE.Vector3(wide * 0.62, 4.2, donutCentre.z + wide * 0.78),
    donutCentre
  );
}

function endDriftCamera() {
  if (!driftCameraActive) return;
  driftCameraActive = false;
  transitionCameraTo(preDriftCamPos, preDriftCamLook);
}

runtime.onReady(() => {
  const pts = parts.exhaustPoints;
  if (pts?.length) {
    const mid = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(pts.length);
    flameLight.position.copy(mid);
    flameLight.position.z += 0.25 * (parts.exhaustDirection?.z ?? 1);
  }
  applyHeadlightState();
});

// -----------------------------------------------------------------------------
// Action Triggers
// -----------------------------------------------------------------------------
function triggerRevEngine() {
  // Pressing again restarts rather than being ignored. Ignoring it was fine
  // for a 1.6 s blip, but with a ~15 s recording it locks the button out for
  // the whole clip and reads as broken. The sound's own retrigger handling
  // fades the previous take out, so restarting is clean.
  isRevving = true; revTimer = 0;
  // Picks up public/audio/engine-rev.mp3 if it exists, otherwise synthesises.
  // Kicked off here rather than at load because decoding needs an AudioContext,
  // and browsers won't give one until a user gesture.
  //
  // The animation runs for however long the sound actually lasts. A recording
  // can be far longer than the synth blip it replaces — the supplied one is
  // ~15 s against 1.6 s — so with a fixed visual length the smoke and shake
  // stopped while the engine was still audibly running.
  soundEngine.loadEngineSample().then(() => {
    revDuration = soundEngine.playV8Rev();
  });
  if (statusVal) statusVal.innerText = 'Revving S63 Twin-Turbo V8';
}

function triggerDrift() {
  if (isDrift) return;
  isDrift = true; driftTimer = 0; donutAngle = 0;
  soundEngine.playTireScreech(DONUT_DURATION);
  startDriftCamera();
  if (statusVal) statusVal.innerText = 'M xDrive 2WD — Donut';
}

function triggerExhaustFlame() {
  if (isFlames) return;
  isFlames = true; flameTimer = 0;
  soundEngine.playExhaustBackfire();
  if (statusVal) statusVal.innerText = 'Exhaust Flame Flare';
}

function applyHeadlightState() {
  const btn = document.getElementById('btn-headlights');
  if (btn) btn.classList.toggle('active', isHeadlightsOn);
}

function toggleHeadlights() {
  isHeadlightsOn = !isHeadlightsOn;
  applyHeadlightState();
}

// -----------------------------------------------------------------------------
// Event Listeners
// -----------------------------------------------------------------------------
const btnExplode = document.getElementById('btn-explode-toggle');
if (btnExplode) {
  btnExplode.addEventListener('click', () => {
    isExploded = !isExploded;
    btnExplode.classList.toggle('active', isExploded);
    btnExplode.innerText = isExploded ? 'Reassemble Car' : 'Disassemble Car';
    if (statusVal) statusVal.innerText = isExploded ? 'Disassembled View' : 'Idle';
  });
}

document.getElementById('btn-rev')?.addEventListener('click', triggerRevEngine);
document.getElementById('btn-drift')?.addEventListener('click', triggerDrift);
document.getElementById('btn-flame')?.addEventListener('click', triggerExhaustFlame);
document.getElementById('btn-headlights')?.addEventListener('click', toggleHeadlights);

const presetBtns = [
  'preset-alpinewhite',
  'preset-sapphireblack',
  'preset-brooklyngrey',
  'preset-isleofman',
  'preset-marinabayblue',
  'preset-tanzaniteblue',
  'preset-torontored',
  'preset-doningtongrey',
  'preset-motegired',
  'preset-snapperrocks'
];
presetBtns.forEach((id) => {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('click', () => {
    presetBtns.forEach((b) => document.getElementById(b)?.classList.remove('active'));
    btn.classList.add('active');
    const presetKey = id.replace('preset-', '') as PaintPreset;
    runtime.setPreset(presetKey);
  });
});

// Camera View Presets
document.getElementById('cam-hero')?.addEventListener('click', () => {
  transitionCameraTo(new THREE.Vector3(4.5, 1.8, 4.5), center);
});
document.getElementById('cam-side')?.addEventListener('click', () => {
  transitionCameraTo(new THREE.Vector3(5.5, 1.2, 0), center);
});
document.getElementById('cam-front')?.addEventListener('click', () => {
  transitionCameraTo(new THREE.Vector3(0.9, 1.3, -5.4), center);
});
document.getElementById('cam-engine')?.addEventListener('click', () => {
  // F90 is front-engine: the S63 sits under the hood, not behind the cabin.
  transitionCameraTo(new THREE.Vector3(-2.0, 2.1, -4.2), center);
});

const toggleSlowMo = document.getElementById('toggle-slowmo') as HTMLInputElement;
toggleSlowMo?.addEventListener('change', () => { isSlowMo = toggleSlowMo.checked; });

const toggleOrbit = document.getElementById('toggle-orbit') as HTMLInputElement;
toggleOrbit?.addEventListener('change', () => { controls.autoRotate = toggleOrbit.checked; });

controls.addEventListener('start', () => { isCamTransitioning = false; isUserDragging = true; driftCameraActive = false; });
controls.addEventListener('end', () => { isUserDragging = false; });

window.addEventListener('keydown', (e) => {
  if (e.key === 'e' || e.key === 'E') btnExplode?.click();
  if (e.code === 'Space') { e.preventDefault(); triggerRevEngine(); }
  if (e.key === 'f' || e.key === 'F') triggerExhaustFlame();
  if (e.key === 'h' || e.key === 'H') toggleHeadlights();
  if (e.key === '1') document.getElementById('preset-alpinewhite')?.click();
  if (e.key === '2') document.getElementById('preset-sapphireblack')?.click();
  if (e.key === '3') document.getElementById('preset-brooklyngrey')?.click();
  if (e.key === '4') document.getElementById('preset-isleofman')?.click();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// -----------------------------------------------------------------------------
// Render Loop
// -----------------------------------------------------------------------------
let clock = new THREE.Clock();
let frameCount = 0;
let lastTime = performance.now();

function animate() {
  requestAnimationFrame(animate);
  const rawDelta = Math.min(clock.getDelta(), 0.05);
  const delta = isSlowMo ? rawDelta * 0.15 : rawDelta;

  frameCount++;
  const now = performance.now();
  if (now - lastTime >= 1000) {
    if (fpsVal) fpsVal.innerText = frameCount.toString();
    frameCount = 0;
    lastTime = now;
  }

  if (isCamTransitioning) {
    camera.position.lerp(targetCamPos, 0.08);
    controls.target.lerp(targetCamLook, 0.08);
    if (camera.position.distanceTo(targetCamPos) < 0.02) isCamTransitioning = false;
  }

  const targetExp = isExploded ? 1.0 : 0.0;
  explodeProgress = THREE.MathUtils.lerp(explodeProgress, targetExp, delta * 4.0);
  Object.values(subAssemblies).forEach((sub) => {
    sub.obj.position.lerpVectors(sub.homePos, sub.explodePos, explodeProgress);
    sub.obj.rotation.x = THREE.MathUtils.lerp(sub.homeRot.x, sub.explodeRot.x, explodeProgress);
    sub.obj.rotation.y = THREE.MathUtils.lerp(sub.homeRot.y, sub.explodeRot.y, explodeProgress);
    sub.obj.rotation.z = THREE.MathUtils.lerp(sub.homeRot.z, sub.explodeRot.z, explodeProgress);
  });
  updateAssemblyBlueprintLines(explodeProgress);

  // Engine Rev — stationary on the brakes; S63 shake and a haze of unburnt fuel.
  if (isRevving) {
    revTimer += delta;
    // Shaped rather than a single arch across the whole duration: a hard
    // shake as it catches, settling into a steady idle vibration. Over a long
    // recording a single arch would swell to a peak halfway through, which
    // reads as nothing the engine is doing.
    const catchPhase = Math.exp(-(revTimer / revDuration) * 5);
    const shake = 0.2 + 0.8 * catchPhase;
    const shell = subAssemblies['BodyShellAssembly'];
    if (shell?.obj) {
      shell.obj.position.y = shell.homePos.y + (Math.random() - 0.5) * 0.012 * shake;
      shell.obj.rotation.x = (Math.random() - 0.5) * 0.0035 * shake;
    }
    // Likewise the exhaust: a puff as it fires, then a thin idle haze. Holding
    // the startup rate for fifteen seconds buries the car in smoke.
    emitExhaustSmoke(delta, 26 * (0.22 + 0.78 * catchPhase));
    if (revTimer > revDuration) {
      isRevving = false;
      const s = subAssemblies['BodyShellAssembly'];
      if (s?.obj) s.obj.rotation.x = s.homeRot.x;
      if (statusVal) statusVal.innerText = 'Idle';
    }
  }

  // Donut — M xDrive's 2WD mode decouples the front axle, so the rears break
  // traction and the car pivots around a fixed point rather than just sitting
  // and spinning its wheels. The car is driven around a circle while yawed
  // tail-out, which is what actually reads as a donut.
  if (isDrift) {
    driftTimer += delta;

    // Spin rate eases in and out so it doesn't snap to full speed or stop
    // dead — the ramps are what make it look driven rather than animated.
    const rampIn = Math.min(1, driftTimer / 1.0);
    const rampOut = THREE.MathUtils.clamp((DONUT_DURATION - driftTimer) / 1.3, 0, 1);
    const intensity = rampIn * rampOut;

    donutAngle += DONUT_OMEGA * intensity * delta;

    // Circle offset so angle 0 is the car's start position, not the centre.
    model.position.set(
      Math.sin(donutAngle) * DONUT_RADIUS,
      0,
      Math.cos(donutAngle) * DONUT_RADIUS - DONUT_RADIUS
    );

    // Heading is tangent to the circle (+90° from the radius) plus a big slip
    // angle, so the nose points into the turn with the tail hung out.
    const slip = THREE.MathUtils.degToRad(38) * intensity;
    const wobble = Math.sin(driftTimer * 5.5) * THREE.MathUtils.degToRad(2.2) * intensity;
    model.rotation.y = donutAngle + Math.PI / 2 + slip + wobble;

    // Rears spinning hard; fronts on opposite lock and rolling as they're
    // dragged around the circle.
    parts.rearWheels?.forEach((w) => { w.rotation.x += delta * 60.0 * intensity; });
    // Steer and roll both go through Euler angles on a YXZ pivot. Setting
    // rotation.y while also calling rotateX() mixes Euler assignment with
    // quaternion composition, and the two overwrite each other's work every
    // frame — which skewed the front wheels out of the arch.
    const steerAngle = THREE.MathUtils.degToRad(-32) * intensity;
    parts.wheels?.forEach((w) => {
      if (!w.name.includes('front')) return;
      w.rotation.y = steerAngle;
      w.rotation.x += delta * 9.0 * intensity;
    });

    // Body leans out of the turn and squats on the rear axle.
    const shell = subAssemblies['BodyShellAssembly'];
    if (shell?.obj) {
      shell.obj.rotation.x = -0.016 * intensity + (Math.random() - 0.5) * 0.002;
      shell.obj.rotation.z = 0.035 * intensity;
    }

    const contactPatches = rearWheelWorldPoints();
    emitTireSmoke(delta, 46 * intensity, contactPatches);
    emitExhaustSmoke(delta, 14);
    spawnSkidMarks(contactPatches, model.rotation.y);

    if (driftCameraActive && !isCamTransitioning) {
      const shake = intensity * 0.022;
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    }

    if (driftTimer > DONUT_DURATION) {
      isDrift = false;
      const s = subAssemblies['BodyShellAssembly'];
      if (s?.obj) { s.obj.rotation.x = s.homeRot.x; s.obj.rotation.z = s.homeRot.z; }
      model.position.set(0, 0, 0);
      model.rotation.y = 0;
      donutAngle = 0;
      parts.wheels?.forEach((w) => { if (w.name.includes('front')) w.rotation.y = 0; });
      if (statusVal) statusVal.innerText = 'Idle';
      endDriftCamera();
    }
  }

  // Backfire Exhaust Flame FX — quad tips.
  if (isFlames) {
    flameTimer += delta;
    const envelope = Math.max(0, 1 - flameTimer / 0.75) * (0.55 + 0.45 * Math.abs(Math.sin(flameTimer * 34)));
    emitFlames(delta, 240 * envelope);
    emitExhaustSmoke(delta, 30 * envelope);
    flameLight.intensity = 22 * envelope * (0.7 + Math.random() * 0.3);
    flameLight.color.setHSL(0.045 + Math.random() * 0.02, 1.0, 0.5);
    if (flameTimer > 0.75) {
      isFlames = false;
      flameLight.intensity = 0;
      if (statusVal) statusVal.innerText = 'Idle';
    }
  }

  // Headlights (LED)
  headlightMix = THREE.MathUtils.lerp(headlightMix, isHeadlightsOn ? 1 : 0, delta * 9);
  if (headlightMix > 0.001 || isHeadlightsOn) {
    parts.headlights?.forEach((light) => { light.intensity = 90 * headlightMix; });
    parts.headlightGlows?.forEach((glow) => {
      (glow.material as THREE.SpriteMaterial).opacity = headlightMix;
      glow.visible = headlightMix > 0.01;
    });
    parts.headlightBeams?.forEach((beam) => {
      const mat = beam.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = 0.5 * headlightMix;
      beam.visible = headlightMix > 0.01;
    });
    // The corona rings are part of the housing mesh's own geometry, so the
    // signature is lit by ramping that mesh's emissive rather than by
    // overlaying any extra shapes.
    parts.headlightMeshes?.forEach((mesh) => {
      // Kept modest: this material covers the whole housing interior, so a
      // big ramp here floods the entire lamp instead of reading as a lit
      // signature. The blue edge glow comes from the rim term instead.
      (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.05 + 0.22 * headlightMix;
    });
  }
  // Neon outline around the headlight housings themselves. Its tint is set
  // by the paint finish (see setPreset), so only brightness is driven here.
  if (parts.headlightRim) parts.headlightRim.amount.value = headlightMix;

  // Brake lights. This material is now only the thin LED signature strip
  // (the lens layers around it are separate and stay dark), so it can sit
  // brighter at rest without washing the whole lamp out — that's what keeps
  // the signature shape readable rather than a flat red panel.
  brakeMix = THREE.MathUtils.lerp(brakeMix, isDrift ? 1 : 0, delta * 12);
  // Kept in a modest range: the material bypasses tone mapping to stay a
  // clean red, so it doesn't need to be driven hard to read as lit — and
  // driving it hard is what turned it orange before.
  if (parts.taillightMaterial) {
    parts.taillightMaterial.emissiveIntensity = 1.6 + (0.5 * headlightMix) + (1.1 * brakeMix);
  }
  if (parts.taillightRim) {
    parts.taillightRim.amount.value = 0.85 + 0.3 * headlightMix + 0.35 * brakeMix;
  }

  updateParticles(delta);
  controls.update();
  renderer.render(scene, camera);
}

animate();
