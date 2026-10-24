import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRacePhysics, PHYSICS_STEP } from '../race/physics/engine.ts';
import { ROAD_HALF, BARRIER_OFFSET, makeTrack } from '../race/track/path.ts';
import { TUNES, LapProgress } from '../race/vehicle/state.ts';
import { arcadeShowcaseInput } from '../race/modes/showcase-driver.ts';
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
test('Rapier suspension settles with four contacts and responds to acceleration/braking', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0);
    c.reset(20, 0);
    for (let i = 0; i < 180; i++) e.step([idle], [TUNES[0]]);
    assert.equal(c.grounded, 4);
    const rest = [...c.wheelLength];
    const y = c.current.position.y;
    for (let i = 0; i < 60; i++) e.step([{ ...idle, throttle: 1 }], [TUNES[0]]);
    assert.ok(c.state.speed > 9);
    assert.ok(c.wheelLength[0] > rest[0]);
    assert.ok(c.wheelLength[2] < rest[2]);
    for (let i = 0; i < 20; i++) e.step([{ ...idle, brake: 1 }], [TUNES[0]]);
    assert.ok(c.wheelLength[0] < rest[0]);
    assert.ok(c.state.speed < 6);
    assert.ok(Math.abs(y - c.current.position.y) < 0.1);
  } finally {
    e.dispose();
  }
});
test('gravity and suspension resolve a real vertical drop, without road pose snapping', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0);
    c.reset(30, 0, 4);
    const y = c.current.position.y;
    for (let i = 0; i < 20; i++) e.step([idle], [TUNES[0]]);
    assert.equal(c.grounded, 0);
    assert.ok(c.current.position.y < y - 0.3);
    assert.ok(c.body.linvel().y < -3);
    for (let i = 0; i < 240; i++) e.step([idle], [TUNES[0]]);
    assert.equal(c.grounded, 4);
    assert.ok(Math.abs(c.current.position.y - e.track.at(30).p.y - 0.59) < 0.1);
    const root = new THREE.Group();
    c.render(root, [], 0.5);
    assert.ok(Number.isFinite(root.position.y));
  } finally {
    e.dispose();
  }
});
test('physical car contact transfers momentum and continuous collision prevents wall tunnelling', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const a = e.addCar(0),
      b = e.addCar(1);
    a.reset(20, 0);
    b.reset(29, 0);
    const inputs = [idle, idle],
      tunes = [TUNES[0], TUNES[0]];
    for (let i = 0; i < 120; i++) e.step(inputs, tunes);
    a.body.setLinvel({ x: 0, y: 0, z: -35 }, true);
    let hit = false;
    e.onImpact = () => (hit = true);
    for (let i = 0; i < 20; i++) e.step(inputs, tunes);
    assert.ok(hit);
    assert.ok(b.state.speed > 5);
    assert.ok(a.current.position.distanceTo(b.current.position) > 4.4);
    a.reset(70, 8);
    b.reset(100, 0);
    a.body.setLinvel({ x: 75, y: 0, z: 0 }, true);
    for (let i = 0; i < 30; i++) e.step(inputs, tunes);
    const q = e.track.nearest(a.state.x, a.state.z);
    assert.ok(q.offset < BARRIER_OFFSET, `wall penetrated: ${q.offset}`);
  } finally {
    e.dispose();
  }
});
test('fixed 60 Hz raycast vehicle completes a whole circuit through real elevations', async () => {
  const track = makeTrack(),
    e = await createRacePhysics(track);
  try {
    const c = e.addCar(0);
    c.reset(0, 0);
    const lap = new LapProgress(track.length, 0);
    let maxOffset = 0;
    for (let i = 0; i < 130 / PHYSICS_STEP && !lap.laps; i++) {
      const road = track.nearest(c.state.x, c.state.z);
      e.step([i < 120 ? idle : arcadeShowcaseInput(track, c.state, road.distance)], [TUNES[0]]);
      lap.update(road.distance);
      maxOffset = Math.max(maxOffset, Math.abs(road.offset));
      assert.ok(c.current.position.y > road.p.y - 0.1, 'chassis fell through road');
    }
    assert.equal(lap.laps, 1);
    assert.ok(maxOffset < ROAD_HALF - 1.1, `lane excursion ${maxOffset}`);
  } finally {
    e.dispose();
  }
});

test('corners create physical chassis roll and interpolated poses stay between fixed snapshots', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0);
    c.reset(100, 0);
    for (let i = 0; i < 120; i++) e.step([idle], [TUNES[0]]);
    c.body.setLinvel({ x: 0, y: 0, z: -22 }, true);
    let roll = 0;
    for (let i = 0; i < 35; i++) {
      e.step([{ ...idle, throttle: 0.3, steer: 0.35 }], [TUNES[0]]);
      roll = Math.max(
        roll,
        Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(c.current.rotation).y),
      );
    }
    assert.ok(roll > 0.008, `missing corner roll: ${roll}`);
    const root = new THREE.Group();
    c.render(root, [], 0.5);
    const offset = new THREE.Vector3(0, -0.5, 0).applyQuaternion(root.quaternion);
    const expected = c.previous.position.clone().lerp(c.current.position, 0.5).add(offset);
    assert.ok(root.position.distanceTo(expected) < 1e-6);
  } finally {
    e.dispose();
  }
});

test('inverted cars recover through torque without teleporting the chassis', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0);
    c.reset(40, 0, 1);
    c.body.setRotation(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI),
      true,
    );
    let recovered = false;
    for (let i = 0; i < 600; i++) {
      e.step([idle], [TUNES[0]]);
      if (
        i > 120 &&
        new THREE.Vector3(0, 1, 0).applyQuaternion(c.current.rotation).y > 0.85 &&
        c.grounded >= 3
      )
        recovered = true;
    }
    assert.ok(recovered, 'up-right assist failed to recover inverted chassis');
  } finally {
    e.dispose();
  }
});

test('four dynamic rivals and player can finish two laps with physical contact enabled', async () => {
  const track = makeTrack(),
    e = await createRacePhysics(track);
  try {
    const slots = [
      [-23, 3],
      [-12, -3],
      [-12, 3],
      [-23, -3],
    ];
    const cars = slots.map(([distance, lane], id) => {
      const c = e.addCar(id);
      c.reset(distance, lane);
      return c;
    });
    const laps = cars.map((c, i) => {
      const l = new LapProgress(track.length, track.nearest(c.state.x, c.state.z).distance);
      l.progress = slots[i][0];
      return l;
    });
    let maxContactDepth = 0;
    for (let i = 0; i < 60 * 280 && laps[0].laps < 2; i++) {
      const commands = cars.map((c) => {
        const q = track.nearest(c.state.x, c.state.z);
        return i < 120 ? idle : arcadeShowcaseInput(track, c.state, q.distance);
      });
      e.step(
        commands,
        cars.map(() => TUNES[0]),
      );
      cars.forEach((c, j) => laps[j].update(track.nearest(c.state.x, c.state.z).distance));
      for (const c of cars) assert.ok(c.current.position.y > 1, 'car fell through circuit');
      if (i % 30 === 0)
        for (const c of cars)
          for (let j = 0; j < c.body.numColliders(); j++) {
            const collider = c.body.collider(j);
            e.world.contactPairsWith(collider, (other) => {
              if (!e.owners.has(other.handle)) return;
              // Query solved shape poses; cached solver distances precede contact correction.
              const contact = collider.contactCollider(other, 0);
              maxContactDepth = Math.max(maxContactDepth, -(contact?.distance ?? 0));
            });
          }
    }

    assert.equal(laps[0].laps, 2);
    assert.ok(maxContactDepth < 0.15, `contact overlap ${maxContactDepth}m`);
  } finally {
    e.dispose();
  }
});

test('a car thrown beyond the barrier lands on physical terrain instead of falling into a void', async () => {
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0),
      q = e.track.at(400);
    c.reset(400, 30, 8);
    for (let i = 0; i < 600; i++) e.step([idle], [TUNES[0]]);
    assert.ok(c.current.position.y > q.p.y - 3, `terrain failed at ${c.current.position.y}`);
    assert.ok(c.current.position.y < q.p.y + 2);
    assert.ok(c.grounded >= 3);
  } finally {
    e.dispose();
  }
});
