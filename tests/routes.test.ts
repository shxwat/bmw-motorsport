import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS, circuitById, activateCircuit } from '../race/track/circuits.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';
import { gorgeDepth, SPANS } from '../race/track/sections.ts';
import { makeTrack } from '../race/track/path.ts';
import { CheckpointRecovery } from '../race/modes/checkpoint.ts';
import { createRacePhysics } from '../race/physics/engine.ts';
import { terrainGeometry, groundHeight } from '../race/track/terrain.ts';
import { RAMPS, STUNT_GAP } from '../race/track/stunt-layout.ts';
test('four race routes, with the obstacle layout isolated to Alpine Stunt Run', () => {
  assert.deepEqual(CIRCUITS.map((c) => c.id).sort(), ['alpine', 'city', 'pass', 'rally']);
  assert.equal(circuitById('jungle').id, 'alpine');
  for (const c of CIRCUITS) {
    assert.equal(c.ramps.length, 0);
    assert.equal(c.gap, undefined);
  }
  activateCircuit(circuitById('alpine'), true);
  assert.equal(RAMPS.length, 6);
  assert.ok(STUNT_GAP.end > STUNT_GAP.start);
  activateCircuit(circuitById('alpine'));
  assert.equal(RAMPS.length, 0);
  assert.equal(STUNT_GAP.start, STUNT_GAP.end);
});
test('both rally spans have paved decks with continuous height and a gorge beneath', () => {
  const circuit = activateCircuit(circuitById('rally')),
    track = makeTrack(circuit.points, true);
  const r = createCircuitRuntime(circuit, track);
  assert.equal(SPANS.length, 2);
  for (const span of SPANS) {
    const d = (span.start + span.end) * 0.5,
      q = track.at(d);
    assert.ok(gorgeDepth(d) > 50);
    assert.ok(q.p.y - groundHeight(track, q.p.x, q.p.z, { relief: 'pass' }) > 50);
    for (const sample of track.samples.filter(
      (q) => q.distance >= span.start && q.distance <= span.end,
    )) {
      assert.equal(r.surfaceOnRoad(sample.distance, 0), undefined);
      assert.equal(track.bedHeight(sample, 3.5), sample.p.y);
    }
  }
  assert.equal(r.surfaceOnRoad(289, 0), 'dirt');
});
test('recovery sees a car over a glacier barrier before reaching the GP run-off distance', async () => {
  const def = activateCircuit(circuitById('pass')),
    track = makeTrack(def.points);
  const runtime = createCircuitRuntime(def, track);
  const terrain = terrainGeometry(track, { relief: 'pass', segments: 240 });
  const engine = await createRacePhysics(track, terrain, runtime);
  try {
    const car = engine.addCar(0);
    car.reset(180, runtime.barrier + 3);
    const recovery = new CheckpointRecovery();
    assert.equal(recovery.update(car, track, 2), null);
    assert.ok(recovery.update(car, track, 2.1)! > 170);
  } finally {
    engine.dispose();
    terrain.dispose();
  }
});
