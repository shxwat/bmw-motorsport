import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateCircuit, circuitById } from '../race/track/circuits.ts';
import { makeTrack, RALLY_HALF } from '../race/track/path.ts';
import { roadRibbon } from '../race/track/ribbon.ts';
import { rallyNotes } from '../race/track/rally.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';
import { createRacePhysics } from '../race/physics/engine.ts';
import { RacingDriver } from '../race/modes/racing-driver.ts';
import { LapProgress, TUNES } from '../race/vehicle/state.ts';
import { terrainGeometry } from '../race/track/terrain.ts';

const def = activateCircuit(circuitById('rally'));
const track = makeTrack(def.points, true);
const runtime = createCircuitRuntime(def, track);

test('Ridge Rally wheel ruts agree with the rendered gravel at the grid, bends and summit', () => {
  const mesh = roadRibbon(track, -RALLY_HALF, RALLY_HALF);
  const p = mesh.attributes.position;
  const width = track.lanes.filter((r) => Math.abs(r) <= RALLY_HALF).length;
  assert.equal(p.count, (track.samples.length + 1) * width);
  let depth = 0;
  for (let i = 0; i < track.samples.length; i += 37) {
    const q = track.samples[i];
    depth = Math.max(depth, track.bedHeight(q, 3.5) - track.bedHeight(q, 4.3));
    for (let j = i * width; j < (i + 1) * width; j++) {
      const error = Math.abs(track.heightAt(p.getX(j), p.getZ(j), i) - p.getY(j));
      assert.ok(error < 0.001, 'height mismatch at ' + q.distance + ' m');
    }
  }
  assert.ok(depth > 0.04);
  mesh.dispose();
});

test('pace notes mark both fords and point to a usable line around every mud patch', () => {
  const note = rallyNotes(def.zones);
  assert.equal(note(track.length - 1), undefined);
  assert.equal(note(100)?.label, 'CREST');
  assert.equal(def.zones.filter((z) => z.kind === 'water').length, 2);
  for (const zone of def.zones) {
    const d = (zone.start + zone.end) * 0.5;
    const q = track.at(d);
    const surface = (offset: number) => {
      const p = q.p.clone().addScaledVector(q.right, offset);
      return runtime.surfaceAt(p.x, p.z);
    };
    assert.equal(note(zone.start - 20)?.metres, 20);
    assert.equal(note(d)?.metres, 0);
    assert.equal(surface(zone.lane), zone.kind);
    if (zone.kind === 'mud') {
      const lane = note(d)?.label.endsWith('LEFT') ? -5 : 5;
      assert.equal(surface(lane), 'dirt');
      assert.equal(surface(12), 'mud');
    } else {
      assert.equal(note(d)?.label, 'WATER CROSSING');
      assert.equal(surface(-10), 'water');
      assert.equal(surface(10), 'water');
    }
  }
});

test('Ridge Rally driver completes the mountain loop through both water crossings', async () => {
  const terrain = terrainGeometry(track, { relief: 'pass', segments: 240 });
  const engine = await createRacePhysics(track, terrain, runtime);
  try {
    const car = engine.addCar(0);
    car.reset(0, 0);
    const driver = new RacingDriver(0, 0, 1, def.zones);
    const lap = new LapProgress(track.length, 0);
    const fords = new Set<number>();
    for (let i = 0; i < 60 * 260 && lap.laps < 1; i++) {
      engine.step(
        [driver.command(track, car.state, lap.progress, lap.progress, [], 1 / 60)],
        [TUNES[0]],
      );
      const q = track.nearest(car.state.x, car.state.z);
      if (car.surface === 'water')
        fords.add(def.zones.findIndex((z) => q.distance >= z.start && q.distance <= z.end));
      lap.update(q.distance);
      assert.ok(Math.abs(q.offset) < 22);
    }
    assert.equal(lap.laps, 1, 'stopped at ' + lap.progress);
    fords.delete(-1);
    assert.equal(fords.size, 2);
  } finally {
    engine.dispose();
    terrain.dispose();
  }
});
