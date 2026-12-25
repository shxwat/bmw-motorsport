import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { stars, parseTour, awardFinish } from '../race/modes/tour.ts';
import { GhostLap, TimeTrial } from '../race/modes/time-trial.ts';
import { createGhost } from '../race/fx/ghost.ts';
import { formatTime } from '../race/vehicle/state.ts';
import { RACE_MODES, isRaceComplete } from '../race/modes/config.ts';

function pose(x: number, yaw = 0) {
  return {
    position: new THREE.Vector3(x, 7.125, -13.25),
    rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
  };
}

test('stars are earned once per circuit, keeping best finish and lap separately', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 12, 13].map(stars), [0, 3, 2, 2, 1, 1, 0]);
  const race = awardFinish(undefined, 'quick', 3, 170, 0);
  const improved = awardFinish(race, 'gp', 4, 152.115, 0);
  assert.deepEqual(improved, { position: 3, lap: 152.115, score: 0 });
  const stunts = awardFinish(improved, 'stunt', 1, 1, 11250);
  assert.deepEqual(stunts, { position: 3, lap: 152.115, score: 11250 });
  assert.deepEqual(awardFinish(stunts, 'trial', 1, 120, 0), stunts);
  assert.deepEqual(awardFinish(stunts, 'stunt', 1, Infinity, 6000), stunts);
});

test('legacy or damaged data cannot award stars or poison a new record', () => {
  const ids = ['pass', 'city'];
  assert.deepEqual(parseTour('broken', ids), {});
  const data = {
    pass: { position: -3, score: '200', lap: null },
    old: { position: 1 },
    city: { position: 2, lap: 96.21 },
  };
  assert.deepEqual(parseTour(JSON.stringify(data), ids), {
    pass: { position: 0, score: 0, lap: 0 },
    city: { position: 2, lap: 96.21, score: 0 },
  });
});

test('the HUD carries rounded hundredths across minute boundaries', () => {
  assert.equal(formatTime(59.999), '01:00.00');
  assert.equal(formatTime(129.096), '02:09.10');
  assert.equal(formatTime(Infinity), '—');
});
test('a solo time trial finishes at the first full lap', () => {
  const trial = RACE_MODES.find((m) => m.id === 'trial')!;
  assert.equal(isRaceComplete(trial, 0, 900), false);
  assert.equal(isRaceComplete(trial, 1, 154), true);
});

test('distance and playback clocks interpolate through the finish and wrap yaw correctly', () => {
  const lap = new GhostLap(12);
  for (let i = 0; i < lap.count; i++) lap.sample(i, i * 2, pose(i * 4, i < 2 ? 3.1 : -3.1));
  const packed = lap.encode();
  const previous = GhostLap.decode(packed, 12)!;
  assert.equal(previous.duration, 6);
  assert.equal(previous.timeAt(6), 3);
  assert.equal(previous.timeAt(-100), 0);
  assert.equal(previous.timeAt(18), 6);
  assert.equal(previous.sectorTime(2), 2);
  const p = pose(0);
  previous.poseAt(3, p.position, p.rotation);
  assert.ok(p.position.distanceTo(pose(6).position) < 0.02);
  assert.ok(Math.abs(p.rotation.y) > 0.9999);
  previous.poseAt(90, p.position, p.rotation);
  assert.equal(p.position.x, 12);
  assert.equal(GhostLap.decode(packed, 3000), undefined);
  assert.equal(GhostLap.decode('@'.repeat(packed.length), 12), undefined);
  lap.sample(2, 1, pose(4));
  assert.equal(GhostLap.decode(lap.encode(), 12), undefined);
});

test('a trial saves only a complete faster lap and keeps the first split after reversing', (t) => {
  const values = new Map<string, string>();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'window', old);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const run = new TimeTrial('ridge-m4-0', 12, pose(0));
  run.record(0, 6, 3, 3, pose(0), pose(6));
  run.record(6, 2, 6, 3, pose(6), pose(2));
  assert.equal(run.save(), 'incomplete');
  run.record(2, 13, 17, 11, pose(2), pose(13));
  assert.equal(run.save(), 'saved');
  const retry = new TimeTrial('ridge-m4-0', 12, pose(0));
  assert.equal(retry.best?.timeAt(4), 2);
  assert.equal(retry.best?.duration, 16);
  assert.equal(new TimeTrial('ridge-m4-1', 12, pose(0)).best, undefined);
  retry.record(0, 12, 17, 17, pose(0), pose(12));
  assert.equal(retry.save(), 'slower');
  assert.equal(values.size, 1);
  const faster = new TimeTrial('ridge-m4-0', 12, pose(0));
  faster.record(0, 12, 9, 9, pose(0), pose(12));
  assert.equal(faster.save(), 'saved');
  assert.equal(new TimeTrial('ridge-m4-0', 12, pose(0)).best?.duration, 9);
});
test('denied local storage leaves time trials playable and does not claim a save', () => {
  const run = new TimeTrial('m3', 4, pose(0));
  run.record(0, 4, 1, 1, pose(0), pose(4));
  assert.equal(run.save(), 'storage-full');
});
test('ghost fades at overlap and releases only its own material', () => {
  const lap = new GhostLap(12);
  for (let i = 0; i < lap.count; i++) lap.sample(i, i, pose(i * 4));
  const scene = new THREE.Scene(),
    model = new THREE.Group();
  const car = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  model.add(car);
  let disposed = false;
  car.geometry.addEventListener('dispose', () => (disposed = true));
  const ghost = createGhost(scene, model, lap);
  ghost.update(1, pose(4).position);
  assert.equal(scene.children[0].visible, false);
  ghost.update(2, pose(0).position);
  assert.equal(scene.children[0].visible, true);
  ghost.update(lap.duration, pose(0).position);
  assert.equal(scene.children[0].visible, false);
  ghost.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(disposed, false);
});

test('a ghost cannot light the track or turn a hidden headlight beam into a solid cone', () => {
  const model = new THREE.Group();
  model.add(
    new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
    new THREE.SpotLight(),
    new THREE.Sprite(),
    new THREE.Points(),
    new THREE.Mesh(new THREE.ConeGeometry(), new THREE.ShaderMaterial()),
  );
  const scene = new THREE.Scene();
  const ghost = createGhost(scene, model, new GhostLap(12));
  assert.deepEqual(
    scene.children[0].children.map((o) => o.visible),
    [true, false, false, false, false],
  );
  assert(model.children.every((o) => o.visible));
  ghost.dispose();
});
