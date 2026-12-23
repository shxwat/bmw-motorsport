import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DriverControls, rackAngle, raceMass } from '../race/physics/handling.ts';
import { createRacePhysics, PHYSICS_STEP } from '../race/physics/engine.ts';
import { makeTrack } from '../race/track/path.ts';
import { TUNES } from '../race/vehicle/state.ts';
import { circuitById } from '../race/track/circuits.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';

const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const full = { ...idle, throttle: 1 };
test('pedals ramp, braking cuts power, and reset removes residual steering', () => {
  const controls = new DriverControls();
  const first = controls.step({ ...full, steer: 1 }, 30, PHYSICS_STEP);
  assert.ok(first.throttle > 0 && first.throttle < 0.5 && first.steer > 0 && first.steer < 0.5);
  for (let i = 0; i < 25; i++) controls.step(full, 30, PHYSICS_STEP);
  const brake = controls.step({ ...full, brake: 1 }, 30, PHYSICS_STEP);
  assert.equal(brake.throttle, 0);
  assert.ok(brake.brake > 0 && brake.brake < 0.5);
  controls.reset();
  assert.deepEqual(controls.step(idle, 0, PHYSICS_STEP), idle);
});
test('rack preserves parking lock but limits high speed corner demand and allows countersteer', () => {
  const lock = (speed: number, sliding = false) => rackAngle(1, speed, 2.95, 14, sliding);
  assert.ok(lock(0) > 0.56);
  for (const speed of [15, 30, 55, 80]) {
    assert.ok((speed * speed * Math.tan(lock(speed))) / 2.95 < 17);
    assert.equal(-lock(speed), rackAngle(-1, speed, 2.95, 14, false));
  }
  assert.ok(lock(40, true) > lock(40) * 3);
});
test('each wheel follows its own turn radius and the handbrake locks only the rear', async () => {
  const engine = await createRacePhysics(makeTrack());
  try {
    const car = engine.addCar(0);
    car.reset(10, 0);
    for (let i = 0; i < 120; i++) engine.step([idle], [TUNES[0]]);
    const ride = car.wheelLength.reduce((a, b) => a + b, 0) / 4;
    assert.ok(Math.abs(ride - 0.32) < 0.015);
    for (let i = 0; i < 150; i++) engine.step([full], [TUNES[0]]);
    for (let i = 0; i < 32; i++) engine.step([{ ...idle, steer: 0.6 }], [TUNES[0]]);
    assert.ok(car.lateralG > 1 && car.lateralG < 1.65);
    assert.ok(car.wheelSpeed[0] > car.wheelSpeed[1] && car.wheelSpeed[2] > car.wheelSpeed[3]);
    assert.ok(car.wheelLength[0] + 0.02 < car.wheelLength[1]);
    const rear = car.angles[2];
    engine.step([{ ...idle, handbrake: true }], [TUNES[0]]);
    assert.equal(car.angles[2], rear);
    assert.ok(car.wheelSpeed[0] > 0 && car.wheelSpeed[3] === 0);
    car.reset(0, 0);
    assert.equal(car.lateralG, 0);
    assert.ok(car.wheelSpeed.every((v) => v === 0));
  } finally {
    engine.dispose();
  }
});
test('chassis swaps change rigid-body mass and wet launches lose rear traction', async () => {
  const track = makeTrack();
  async function launch(wet: boolean) {
    const e = await createRacePhysics(
      track,
      undefined,
      wet ? createCircuitRuntime(circuitById('pass'), track) : undefined,
    );
    try {
      const car = e.addCar(0);
      for (const id of ['m5', 'e30', 'm4'] as const) {
        car.powertrain.model = id;
        car.configureBody(4.8, 0.95, 1.35);
        assert.ok(Math.abs(car.body.mass() - raceMass[id]) < 0.1);
      }
      car.reset(10, 0);
      for (let i = 0; i < 120; i++) e.step([idle], [TUNES[0]]);
      for (let i = 0; i < 50; i++) e.step([full], [TUNES[0]]);
      assert.equal(car.wheelSpin[0], 0);
      return { speed: car.state.speed, spin: car.wheelSpin[3] };
    } finally {
      e.dispose();
    }
  }
  const dry = await launch(false),
    wet = await launch(true);
  assert.ok(wet.speed < dry.speed * 0.9);
  assert.ok(wet.spin > dry.spin + 1);
});
