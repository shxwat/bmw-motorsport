import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  createRacePhysics,
  PHYSICS_STEP,
  type PhysicsCar,
  type WheelMount,
} from '../race/physics/engine.ts';
import { activateCircuit, circuitById } from '../race/track/circuits.ts';
import { makeTrack } from '../race/track/path.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';
import { DrivingInput } from '../race/ui/input.ts';
import { BMW_MODELS, configureChassis, type BmwModelId } from '../race/vehicle/roster.ts';
import { TUNES } from '../race/vehicle/state.ts';

const mounts: Record<BmwModelId, WheelMount[]> = JSON.parse(
  readFileSync(new URL('./fixtures/bmw-wheel-mounts.json', import.meta.url), 'utf8'),
);

async function driveAtSpeed<T>(
  id: BmwModelId,
  speed: number,
  drive: (car: PhysicsCar, input: DrivingInput, step: () => void) => T,
) {
  const circuit = activateCircuit(circuitById('alpine'));
  const track = makeTrack(circuit.points);
  const engine = await createRacePhysics(track, undefined, createCircuitRuntime(circuit, track));
  try {
    const car = engine.addCar(0, mounts[id]);
    configureChassis(car, id, mounts[id]);
    car.reset(-67, 0);
    const input = new DrivingInput(false);
    const step = () =>
      engine.step([input.pedals.step(input.read(), car.state.speed, PHYSICS_STEP)], [TUNES[0]]);
    for (let i = 0; i < 60; i++) step();
    input.press('w');
    for (let i = 0; i < 360 && car.state.speed < speed; i++) step();
    assert.ok(car.state.speed >= speed, id + ' failed to reach test speed');
    return drive(car, input, step);
  } finally {
    engine.dispose();
  }
}

test('all six cars physically turn right from left lock while the accelerator stays down', async () => {
  for (const { id } of BMW_MODELS) {
    await driveAtSpeed(id, 27, (car, input, step) => {
      input.press('a');
      for (let i = 0; i < 15; i++) step();
      assert.ok(car.state.steer > 0 && car.lateralG > 0, id + ' failed to steer left');
      const heading = car.state.yaw;
      const origin = car.current.position.clone();
      const right = car.right.clone().negate(); // Driver's right is local -X.
      input.press('d');
      for (let i = 0; i < 6; i++) step();
      assert.ok(car.state.steer < 0, id + ' still had left lock after 100 ms');
      input.release('a');
      for (let i = 0; i < 36; i++) step();
      assert.ok(Math.sin(car.state.yaw - heading) < -0.06, id + ' did not yaw right');
      assert.ok(
        car.current.position.clone().sub(origin).dot(right) > 0.3,
        id + ' did not move right',
      );
    });
  }
});

test('the M4 allows small low-speed corrections and trades cornering grip for braking', async () => {
  function turn(kph: number, ticks: number, pedal: 'w' | 's' | '') {
    return driveAtSpeed('m4', kph / 3.6, (car, input, step) => {
      const heading = car.state.yaw;
      input.release('w');
      if (pedal) input.press(pedal);
      input.press('arrowright');
      for (let i = 0; i < ticks; i++) step();
      const load = -car.lateralG;
      input.release('arrowright');
      for (let i = 0; i < 27; i++) step();
      assert.equal(car.state.damage, 0);
      return { degrees: ((heading - car.state.yaw) * 180) / Math.PI, load };
    });
  }
  const tap = await turn(40, 6, 'w');
  assert.ok(tap.degrees > 0.8 && tap.degrees < 2, String(tap.degrees));
  const lift = await turn(100, 36, '');
  const brake = await turn(100, 36, 's');
  assert.ok(lift.load > 1 && lift.load < 1.35, String(lift.load));
  assert.ok(brake.load > 0.5 && brake.load < lift.load * 0.85, String(brake.load));
});

test('tyre grip affects stopping distance on the same straight from 100 km/h', async () => {
  function stop(id: BmwModelId) {
    return driveAtSpeed(id, 100 / 3.6, (car, input, step) => {
      const start = car.current.position.clone();
      input.release('w');
      input.press('s');
      for (let i = 0; i < 300 && car.state.speed > 0.1; i++) step();
      assert.ok(Math.abs(car.state.speed) < 0.2);
      return start.distanceTo(car.current.position);
    });
  }
  const race = await stop('z4');
  const road = await stop('m4');
  const classic = await stop('e30');
  assert.ok(race > 28 && race + 2 < road);
  assert.ok(road + 2 < classic && classic < 44);
});
