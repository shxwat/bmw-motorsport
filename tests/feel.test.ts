import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { springFollow, speedFov } from '../race/camera/spring.ts';
import { updateNitro, rewardNitro } from '../race/vehicle/nitro.ts';
import { makeVehicle } from '../race/vehicle/state.ts';
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
test('spring camera converges without oscillation at both refresh rates', () => {
  for (const hz of [30, 60, 120]) {
    const position = new THREE.Vector3(),
      velocity = new THREE.Vector3(),
      target = new THREE.Vector3(10, 2, -4);
    let previous = 0;
    for (let i = 0; i < hz * 3; i++) {
      springFollow(position, velocity, target, new THREE.Vector3(), 1 / hz);
      assert.ok(position.x >= previous - 1e-6);
      previous = position.x;
    }
    assert.ok(position.distanceTo(target) < 0.001);
  }
  assert.equal(speedFov(0, 0), 60);
  assert.equal(speedFov(75, 0), 85);
  assert.equal(speedFov(75, 1), 92);
});
test('grounded drifting earns more nitro; rewards cap at full and empty boost locks', () => {
  const a = makeVehicle(),
    b = makeVehicle();
  a.nitro = b.nitro = 0.2;
  a.speed = b.speed = 25;
  a.slip = b.slip = 4;
  for (let i = 0; i < 60; i++) {
    updateNitro(a, idle, 1 / 60, 4);
    updateNitro(b, idle, 1 / 60, 0);
  }
  assert.ok(a.nitro > b.nitro + 0.1);
  rewardNitro(a, 1);
  assert.equal(a.nitro, 1);
  for (let i = 0; i < 300; i++) updateNitro(a, { ...idle, nitro: true }, 1 / 60, 4);
  assert.ok(a.boostLocked);
  assert.ok(a.boost < 0.05);
  for (let i = 0; i < 60; i++) updateNitro(a, idle, 1 / 60, 4);
  assert.equal(a.boostLocked, false);
});

test('tyre feedback follows physical wheel contacts and keeps fixed-size buffers', async () => {
  const { createRacePhysics } = await import('../race/physics/engine.ts');
  const { makeTrack } = await import('../race/track/path.ts');
  const { TUNES } = await import('../race/vehicle/state.ts');
  const { createTyreFeedback } = await import('../race/fx/tyre-feedback.ts');
  globalThis.innerHeight = 900;
  const e = await createRacePhysics(makeTrack());
  try {
    const car = e.addCar(0);
    car.reset(50, 0);
    const scene = new THREE.Scene(),
      fx = createTyreFeedback(scene);
    for (let i = 0; i < 200; i++) e.step([{ ...idle, throttle: 1 }], [TUNES[0]]);
    for (let i = 0; i < 60; i++) {
      e.step([{ ...idle, throttle: 1, steer: 0.3, handbrake: true }], [TUNES[0]]);
      fx.update(car, 1 / 60, true);
    }
    assert.ok(fx.stats().marks > 0);
    assert.ok(fx.stats().smoke > 0);
    const meshes = scene.children.map((o) => o.geometry.attributes.position.array.length);
    car.body.setTranslation({ ...car.body.translation(), y: 20 }, true);
    e.step([idle], [TUNES[0]]);
    const marks = fx.stats().marks;
    for (let i = 0; i < 200; i++) fx.update(car, 1 / 60, true);
    assert.equal(fx.stats().marks, marks);
    assert.equal(fx.stats().smoke, 0);
    assert.deepEqual(
      scene.children.map((o) => o.geometry.attributes.position.array.length),
      meshes,
    );
    fx.reset();
    assert.equal(fx.stats().smoke, 0);
    assert.equal(fx.stats().marks, 0);
  } finally {
    e.dispose();
  }
});

test('full-lock handbrake drift has bounded yaw rate instead of an instant spin', async () => {
  const { createRacePhysics } = await import('../race/physics/engine.ts');
  const { makeTrack } = await import('../race/track/path.ts');
  const { TUNES } = await import('../race/vehicle/state.ts');
  const e = await createRacePhysics(makeTrack());
  try {
    const car = e.addCar(0);
    car.reset(10, 0);
    for (let i = 0; i < 210; i++) e.step([{ ...idle, throttle: 1 }], [TUNES[0]]);
    let max = 0;
    for (let i = 0; i < 45; i++) {
      e.step([{ ...idle, throttle: 1, steer: 1, handbrake: true }], [TUNES[0]]);
      max = Math.max(max, Math.abs(car.body.angvel().y));
    }
    assert.ok(max < 2, `yaw rate ${max}`);
    assert.ok(car.state.speed > 0);
  } finally {
    e.dispose();
  }
});
test('camera keeps its gap behind a moving target through uneven frame intervals', () => {
  const target = new THREE.Vector3(4, 3, -6);
  const position = target.clone(),
    speed = new THREE.Vector3(8, 2, -58),
    velocity = speed.clone();
  for (const dt of [1 / 60, 1 / 120, 1 / 25, 0.095, 1 / 60]) {
    target.addScaledVector(speed, dt);
    springFollow(position, velocity, target, speed, dt);
    assert.ok(position.distanceTo(target) < 1e-6);
    assert.ok(velocity.distanceTo(speed) < 1e-6);
  }
});
