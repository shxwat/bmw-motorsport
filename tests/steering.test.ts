import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createRacePhysics, PHYSICS_STEP, type WheelMount } from '../race/physics/engine.ts';
import { activateCircuit, circuitById } from '../race/track/circuits.ts';
import { makeTrack } from '../race/track/path.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';
import { DrivingInput } from '../race/ui/input.ts';
import { BMW_MODELS, configureChassis, type BmwModelId } from '../race/vehicle/roster.ts';
import { TUNES } from '../race/vehicle/state.ts';

const mounts: Record<BmwModelId, WheelMount[]> = JSON.parse(
  readFileSync(new URL('./fixtures/bmw-wheel-mounts.json', import.meta.url), 'utf8'),
);

test('all six cars physically turn right from left lock while the accelerator stays down', async () => {
  const circuit = activateCircuit(circuitById('alpine'));
  const track = makeTrack(circuit.points);
  for (const { id } of BMW_MODELS) {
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
      for (let i = 0; i < 360 && car.state.speed < 27; i++) step();
      assert.ok(car.state.speed >= 27, id + ' failed to reach test speed');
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
    } finally {
      engine.dispose();
    }
  }
});
