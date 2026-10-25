import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { wheelIslands } from '../race/vehicle/wheel-islands.ts';
import { BMW_MODELS, bmwChassis, type BmwModelId } from '../race/vehicle/roster.ts';
import { createRacePhysics, DEFAULT_MOUNTS, type WheelMount } from '../race/physics/engine.ts';
import { makeTrack } from '../race/track/path.ts';
import { RacingDriver } from '../race/modes/racing-driver.ts';
import { TUNES } from '../race/vehicle/state.ts';
import { RAMPS } from '../race/track/stunt-layout.ts';
import { showcaseInput } from '../race/modes/showcase-driver.ts';

test('merged tyre islands separate all four wheels while retaining the body and nearby air ducts', () => {
  const wheels = [
    [-0.8, 1.3],
    [0.8, 1.3],
    [-0.8, -1.3],
    [0.8, -1.3],
  ].map(([x, z]) =>
    new THREE.TorusGeometry(0.28, 0.07, 8, 28)
      .rotateY(Math.PI / 2)
      .translate(x, 0.2, z)
      .toNonIndexed(),
  );
  const chassis = new THREE.BoxGeometry(1.8, 0.5, 4.4).translate(0, 0.6, 0).toNonIndexed();
  const duct = new THREE.BoxGeometry(0.1, 0.56, 0.75).translate(0.55, 0.244, 1.25).toNonIndexed();
  const geometry = mergeGeometries([...wheels, chassis, duct])!;
  const slots = wheelIslands(geometry),
    wheelTriangles = wheels[0].attributes.position.count / 3;
  for (let slot = 0; slot < 4; slot++)
    assert.equal(slots.filter((value) => value === slot).length, wheelTriangles);
  assert.ok(
    slots.slice(wheelTriangles * 4).every((value) => value === -1),
    'a body or duct island rotated with a tyre',
  );
});

test('every selectable BMW has measured wheel fixtures', () => {
  const fixtures = JSON.parse(
    readFileSync(new URL('./fixtures/bmw-wheel-mounts.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(Object.keys(fixtures).sort(), BMW_MODELS.map((model) => model.id).sort());
});

test('every BMW layout completes a physical barrel roll on both side kickers', async () => {
  const fixtures = JSON.parse(
    readFileSync(new URL('./fixtures/bmw-wheel-mounts.json', import.meta.url), 'utf8'),
  ) as Record<BmwModelId, WheelMount[]>;
  for (const [id, mounts] of Object.entries(fixtures) as [BmwModelId, WheelMount[]][])
    for (const ramp of RAMPS.filter((r) => r.kind === 'barrel')) {
      const track = makeTrack(),
        engine = await createRacePhysics(track),
        car = engine.addCar(0, mounts);
      try {
        const shape = bmwChassis(id, mounts);
        car.configureBody(shape.length, shape.halfWidth, shape.roof);
        car.reset(ramp.distance - 35, ramp.lane);
        for (let i = 0; i < 120; i++)
          engine.step([{ throttle: 0, brake: 0, steer: 0, handbrake: false }], [TUNES[0]]);
        car.body.setLinvel(
          track
            .at(ramp.distance - 35)
            .t.clone()
            .multiplyScalar(30),
          true,
        );
        for (let i = 0; i < 600 && !car.stunt.landings; i++) {
          const q = track.nearest(car.state.x, car.state.z);
          engine.step([showcaseInput(track, car.state, q.distance, ramp.lane)], [TUNES[0]]);
        }
        assert.equal(car.stunt.landings, 1, `${id}/${ramp.id} failed to land`);
        assert.ok(
          car.stunt.rotation >= Math.PI * 2,
          `${id}/${ramp.id} incomplete: ${car.stunt.rotation}`,
        );
      } finally {
        engine.dispose();
      }
    }
});

test('all measured BMW layouts settle, jump and land with model-specific chassis shapes', async () => {
  const defaults = structuredClone(DEFAULT_MOUNTS);
  const fixtures = JSON.parse(
    readFileSync(new URL('./fixtures/bmw-wheel-mounts.json', import.meta.url), 'utf8'),
  ) as Record<BmwModelId, WheelMount[]>;
  for (const [id, mounts] of Object.entries(fixtures) as [BmwModelId, WheelMount[]][]) {
    const track = makeTrack(),
      engine = await createRacePhysics(track),
      car = engine.addCar(0);
    try {
      car.configureWheels(mounts);
      const shape = bmwChassis(id, mounts);
      car.configureBody(shape.length, shape.halfWidth, shape.roof);
      car.reset(90, 0);
      for (let i = 0; i < 120; i++)
        engine.step([{ throttle: 0, brake: 0, steer: 0, handbrake: false }], [TUNES[0]]);
      assert.equal(car.grounded, 4, `${id} did not settle on all four tyres`);
      const driver = new RacingDriver(0, 0, 1);
      driver.preferredLane = 0;
      driver.fixedLine = true;
      for (let i = 0; i < 1000 && !car.stunt.landings; i++) {
        const distance = track.nearest(car.state.x, car.state.z).distance;
        engine.step([driver.command(track, car.state, distance, distance, [], 1 / 60)], [TUNES[0]]);
      }
      assert.ok(
        car.stunt.milestones.includes('airborne'),
        `${id} never left its suspension contacts`,
      );
      assert.ok(car.stunt.landings > 0, `${id} never landed`);
      assert.ok(car.up.y > 0.85, `${id} landed inverted`);
    } finally {
      engine.dispose();
    }
  }
  assert.deepEqual(
    DEFAULT_MOUNTS,
    defaults,
    'a garage swap mutated the default layout of other cars',
  );
});
