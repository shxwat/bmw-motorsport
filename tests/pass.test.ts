import { createCircuitRuntime } from '../race/track/runtime.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateCircuit, circuitById } from '../race/track/circuits.ts';
import { makeTrack } from '../race/track/path.ts';
import { createRacePhysics } from '../race/physics/engine.ts';
import { RacingDriver } from '../race/modes/racing-driver.ts';
import { TUNES, LapProgress } from '../race/vehicle/state.ts';
import { terrainGeometry } from '../race/track/terrain.ts';
test('Glacier Pass has a continuous driveable summit route with no stunt decks', async () => {
  const def = activateCircuit(circuitById('pass'));
  const track = makeTrack(def.points);
  assert.equal(def.ramps.length, 0);
  assert.ok(track.length > 4700);
  assert.ok(Math.max(...track.samples.map((q) => q.p.y)) > 130);
  assert.ok(track.samples.every((q) => Math.abs(q.t.y) < 0.105));
  const terrain = terrainGeometry(track, { relief: 'pass', segments: 240 });
  const engine = await createRacePhysics(track, terrain, createCircuitRuntime(def, track));
  try {
    const car = engine.addCar(0);
    car.reset(0, 0);
    const driver = new RacingDriver(0, 0, 1);
    const lap = new LapProgress(track.length, 0);
    for (let i = 0; i < 60 * 220 && lap.laps < 1; i++) {
      const drive = driver.command(track, car.state, lap.progress, lap.progress, [], 1 / 60);
      engine.step([drive], [TUNES[0]]);
      const q = track.nearest(car.state.x, car.state.z);
      lap.update(q.distance);
      assert.ok(Math.abs(q.offset) < 22, 'left the road at ' + q.distance);
    }
    assert.equal(lap.laps, 1, 'stopped at ' + lap.progress);
  } finally {
    engine.dispose();
    terrain.dispose();
    activateCircuit(circuitById('alpine'));
  }
});

test('wet braking extends the stopping distance from 100 km/h on the same straight', async () => {
  const def = activateCircuit(circuitById('pass')),
    track = makeTrack(def.points);
  async function stop(wet: boolean) {
    const engine = await createRacePhysics(
      track,
      undefined,
      wet ? createCircuitRuntime(def, track) : undefined,
    );
    try {
      const car = engine.addCar(0);
      car.reset(0, 0);
      const step = (throttle = 0, brake = 0) =>
        engine.step([{ steer: 0, handbrake: false, throttle, brake }], [TUNES[0]]);
      for (let i = 0; i < 180; i++) step();
      for (let i = 0; i < 400 && car.state.speed < 100 / 3.6; i++) step(1);
      assert.ok(car.state.speed >= 100 / 3.6);
      const start = car.current.position.clone();
      for (let i = 0; i < 300 && car.state.speed > 0.1; i++) step(0, 1);
      assert.ok(Math.abs(car.state.speed) < 0.2);
      return car.current.position.distanceTo(start);
    } finally {
      engine.dispose();
    }
  }
  try {
    const dry = await stop(false),
      wet = await stop(true);
    assert.ok(dry > 28 && dry < 40, 'dry stopping distance ' + dry);
    assert.ok(wet > dry * 1.2 && wet < 54, 'wet stopping distance ' + wet);
  } finally {
    activateCircuit(circuitById('alpine'));
  }
});
