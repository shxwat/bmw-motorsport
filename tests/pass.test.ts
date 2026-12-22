import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateCircuit, circuitById } from '../race/track/circuits.ts';
import { makeTrack } from '../race/track/path.ts';
import { createRacePhysics } from '../race/physics/engine.ts';
import { RacingDriver } from '../race/modes/racing-driver.ts';
import { TUNES, LapProgress } from '../race/vehicle/state.ts';
import { terrainGeometry } from '../race/track/terrain.ts';
test('Frost Pass has a continuous driveable summit route with no stunt decks', async () => {
  const def = activateCircuit(circuitById('pass'));
  const track = makeTrack(def.points);
  assert.equal(def.ramps.length, 0);
  assert.ok(track.length > 4700);
  assert.ok(Math.max(...track.samples.map((q) => q.p.y)) > 130);
  assert.ok(track.samples.every((q) => Math.abs(q.t.y) < 0.105));
  const terrain = terrainGeometry(track, { relief: 'pass', segments: 240 });
  const engine = await createRacePhysics(track, terrain);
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
