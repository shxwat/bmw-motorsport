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

test('short steering corrections at 100 km/h stay small while a held key can corner', async () => {
  const engine = await createRacePhysics(makeTrack());
  try {
    const car = engine.addCar(0);
    const controls = new DriverControls();
    car.reset(-67, 0);
    function drive(frames: number, steer: number) {
      for (let i = 0; i < frames; i++)
        engine.step([controls.step({ ...full, steer }, car.state.speed, PHYSICS_STEP)], [TUNES[0]]);
    }
    for (let i = 0; i < 300 && car.state.speed < 28; i++) drive(1, 0);
    assert.ok(car.state.speed > 26);
    const heading = car.state.yaw;
    drive(6, 1);
    drive(24, 0);
    const correction = (Math.abs(car.state.yaw - heading) * 180) / Math.PI;
    assert.ok(correction > 0.4 && correction < 2.2, `tap turned ${correction} degrees`);
    drive(32, 1);
    assert.ok(car.lateralG > 1);
  } finally {
    engine.dispose();
  }
});

test('a held stop never selects reverse until the driver releases and presses again', async () => {
  const engine = await createRacePhysics(makeTrack());
  try {
    const car = engine.addCar(0);
    car.reset(0, 0);
    const controls = new DriverControls();
    const brake = { ...idle, brake: 1 };
    const step = (raw: typeof idle) =>
      engine.step([controls.step(raw, car.state.speed, PHYSICS_STEP)], [TUNES[0]]);
    for (let i = 0; i < 150; i++) step(full);
    assert.ok(car.state.speed > 18);
    for (let i = 0; i < 220; i++) {
      step(brake);
      assert.ok(car.state.gear > 0);
    }
    assert.ok(Math.abs(car.state.speed) < 0.1);
    for (let i = 0; i < 10; i++) step(idle);
    for (let i = 0; i < 52; i++) step(brake);
    assert.equal(car.state.gear, -1);
    assert.ok(car.state.speed < -1);
  } finally {
    engine.dispose();
  }
});

test('two wheels beyond the Alpine asphalt edge lose braking grip independently', async () => {
  const track = makeTrack();
  const runtime = createCircuitRuntime(circuitById('alpine'), track);
  const engine = await createRacePhysics(track, undefined, runtime);
  try {
    const car = engine.addCar(0);
    car.reset(10, runtime.edge - 0.25);
    for (let i = 0; i < 120; i++) engine.step([idle], [TUNES[0]]);
    engine.step([{ ...idle, brake: 1 }], [TUNES[0]]);
    assert.equal(car.surface, undefined);
    assert.equal(car.grounded, 4);
    const brake = (i: number) => car.controller.wheelBrake(i) ?? 0;
    for (const axle of [0, 2]) {
      assert.ok(brake(axle) > 0 && brake(axle + 1) > 0);
      // Local +Z is forward, so negative local X is on the right shoulder.
      assert.ok(brake(axle) < brake(axle + 1) * 0.75);
    }
  } finally {
    engine.dispose();
  }
});

test('rapid direction changes cross neutral consistently at different input rates', () => {
  const response = (hz: number) => {
    const controls = new DriverControls();
    for (let i = 0; i < hz / 2; i++) controls.step({ ...idle, steer: 1 }, 32, 1 / hz);
    let steer = 0;
    for (let i = 0; i < hz / 10; i++)
      steer = controls.step({ ...idle, steer: -1 }, 32, 1 / hz).steer;
    return steer;
  };
  const ref = response(60);
  assert.ok(ref < 0 && ref > -0.4);
  for (const hz of [30, 120]) assert.ok(Math.abs(response(hz) - ref) < 1e-6);
});

test('brake pressure bleeds off before power builds on corner exit', () => {
  const controls = new DriverControls();
  for (let i = 0; i < 30; i++) controls.step({ ...idle, brake: 1 }, 25, PHYSICS_STEP);
  for (let i = 0; i < 7; i++) {
    const input = controls.step(full, 25, PHYSICS_STEP);
    if (input.brake) assert.equal(input.throttle, 0);
    else {
      assert.ok(input.throttle > 0 && input.throttle < 0.25);
      return;
    }
  }
  assert.fail('power did not return within 7 ticks');
});

test('a small slide opens the rack progressively on opposite lock', () => {
  const lock = (slip: number) => rackAngle(1, 40, 2.85, 12, false, true, slip);
  assert.ok(lock(0) < lock(0.01));
  assert.ok(lock(0.01) < lock(0.05));
  assert.ok(lock(0.05) < lock(0.15));
  assert.equal(lock(0.15), lock(1));
});
