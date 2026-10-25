import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mounts = JSON.parse(
  readFileSync(new URL('./fixtures/m5-wheel-mounts.json', import.meta.url), 'utf8'),
);
import RAPIER from '@dimforge/rapier3d-compat';
import { createRacePhysics } from '../race/physics/engine.ts';
import { makeTrack } from '../race/track/path.ts';
import { RAMPS, STUNT_GAP } from '../race/track/stunt-layout.ts';
import { TUNES } from '../race/vehicle/state.ts';
import { showcaseInput } from '../race/modes/showcase-driver.ts';
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
test('all six physical ramps launch and land; side kickers complete a scored barrel roll', async () => {
  for (const ramp of RAMPS) {
    const track = makeTrack(),
      e = await createRacePhysics(track);
    try {
      const c = e.addCar(0, mounts);
      c.reset(ramp.distance - 35, ramp.lane);
      for (let i = 0; i < 120; i++) e.step([idle], [TUNES[0]]);
      c.body.setLinvel(
        track
          .at(ramp.distance - 35)
          .t.clone()
          .multiplyScalar(ramp.kind === 'gap' ? 47 : ramp.kind === 'barrel' ? 30 : 38),
        true,
      );
      let flew = false,
        peak = 0;
      for (let i = 0; i < 600 && !c.stunt.landings; i++) {
        const q = track.nearest(c.state.x, c.state.z);
        const drive = showcaseInput(track, c.state, q.distance, ramp.lane);
        e.step([drive], [TUNES[0]]);
        if (c.stunt.active) {
          flew = true;
          peak = Math.max(peak, c.current.position.y - q.p.y);
        }
      }
      assert.ok(flew, `${ramp.id}: no launch`);
      assert.equal(c.stunt.landings, 1, `${ramp.id}: no landing`);
      assert.ok(peak > 1.3, `${ramp.id}: missing vertical motion`);
      assert.ok(c.stunt.score > 400);
      if (ramp.kind === 'barrel')
        assert.ok(
          c.stunt.rotation > Math.PI * 2,
          `${ramp.id}: roll incomplete: ${c.stunt.rotation}`,
        );
    } finally {
      e.dispose();
    }
  }
});
test('underpass is a real road gap and perfect landing rewards nitro', async () => {
  const track = makeTrack(),
    e = await createRacePhysics(track);
  try {
    const c = e.addCar(0, mounts);
    c.reset(2820, 0);
    for (let i = 0; i < 120; i++) e.step([idle], [TUNES[0]]);
    const q = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2);
    const hit = e.world.castRay(
      new RAPIER.Ray({ x: q.p.x, y: q.p.y + 10, z: q.p.z }, { x: 0, y: -1, z: 0 }),
      30,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC,
    );
    assert.ok(hit && hit.timeOfImpact > 15, 'invisible road still spans the gap');
    c.body.setLinvel(track.at(2820).t.clone().multiplyScalar(47), true);
    c.state.nitro = 0.1;
    let scale = false;
    for (let i = 0; i < 500 && !c.stunt.landings; i++) {
      const road = track.nearest(c.state.x, c.state.z);
      e.step([showcaseInput(track, c.state, road.distance)], [TUNES[0]]);
      // The game advances the cinematic clock in real time once per frame.
      c.stunt.visual(1 / 60);
      if (c.stunt.active) {
        // Slow motion eases in and out within a bounded range; it is never a freeze.
        assert.ok(c.stunt.timeScale >= 0.42 && c.stunt.timeScale <= 1);
        if (c.stunt.timeScale < 0.6) scale = true;
      }
    }
    assert.ok(scale, 'the gap jump never reached slow motion');
    assert.ok(c.stunt.perfect);
    assert.ok(c.state.nitro > 0.5);
    c.stunt.visual(1.2);
    assert.equal(c.stunt.timeScale, 1);
  } finally {
    e.dispose();
  }
});

test('blocked showcase driver reverses through normal controls and reset clears recovery', async () => {
  const { recoverDriver, resetDriver } = await import('../race/modes/driver-recovery.ts');
  const { makeVehicle } = await import('../race/vehicle/state.ts');
  const s = makeVehicle(),
    command = { throttle: 1, brake: 0, steer: 0.6, handbrake: false };
  let result = command;
  for (let i = 0; i < 150; i++) result = recoverDriver(s, command);
  assert.equal(result.throttle, 0);
  assert.equal(result.brake, 1);
  assert.equal(result.steer, -0.6);
  resetDriver(s);
  assert.equal(recoverDriver(s, command).throttle, 1);
});

test('stunt film camera preserves chase state and blends continuously back before touchdown', async () => {
  const THREE = await import('three');
  const { createStuntDirector } = await import('../race/camera/stunt-director.ts');
  const { StuntTracker } = await import('../race/modes/stunts.ts');
  const chase = new THREE.PerspectiveCamera(72, 1.6, 0.1, 6000);
  chase.position.set(0, 3, 6);
  chase.lookAt(0, 1, -4);
  const position = chase.position.clone(),
    rotation = chase.quaternion.clone(),
    car = new THREE.Group();
  const stunt = new StuntTracker(makeTrack());
  stunt.launchForward.set(0, 0, -1);
  stunt.ramp = RAMPS[0];
  stunt.takeoffs = 1;
  stunt.cinematicRemaining = 1.2;
  const director = createStuntDirector();
  const orbit = director.update(chase, car, stunt);
  assert.notEqual(orbit, chase);
  assert.ok(orbit.position.distanceTo(car.position) > 5);
  assert.ok(chase.position.equals(position));
  assert.ok(chase.quaternion.equals(rotation));
  stunt.cinematicRemaining = 0.001;
  const joined = director.update(chase, car, stunt);
  assert.ok(joined.position.distanceTo(chase.position) < 0.001);
  assert.ok(joined.quaternion.angleTo(chase.quaternion) < 0.001);
  stunt.cinematicRemaining = 0;
  assert.equal(director.update(chase, car, stunt), chase);
});

test('roof contact ends airtime immediately instead of awarding points while a flipped chassis rests on the road', async () => {
  const THREE = await import('three');
  const e = await createRacePhysics(makeTrack());
  try {
    const c = e.addCar(0, mounts);
    c.reset(50, 0, 1);
    c.body.setRotation(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI),
      true,
    );
    c.stunt.active = true;
    c.stunt.airtime = 0.3;
    c.stunt.launchForward.set(0, 0, -1);
    for (let i = 0; i < 100 && c.stunt.active; i++) e.step([idle], [TUNES[0]]);
    assert.equal(c.stunt.landings, 1);
    assert.equal(c.stunt.perfect, false);
    assert.ok(c.stunt.airtime < 2);
    const score = c.stunt.score,
      airtime = c.stunt.airtime;
    for (let i = 0; i < 60; i++) e.step([idle], [TUNES[0]]);
    assert.equal(c.stunt.score, score);
    assert.equal(c.stunt.airtime, airtime);
  } finally {
    e.dispose();
  }
});

test('slow-motion chase feed-forward follows render speed instead of driving the camera inside the car', async () => {
  const THREE = await import('three');
  const { createRaceCamera } = await import('../race/camera/chase.ts');
  const { makeVehicle } = await import('../race/vehicle/state.ts');
  for (const timeScale of [1, 0.25, 0.2]) {
    const track = makeTrack(),
      camera = new THREE.PerspectiveCamera(72, 1.6, 0.1, 6000),
      car = new THREE.Group(),
      state = makeVehicle(),
      chase = createRaceCamera(camera, track);
    state.speed = 40;
    state.vz = -40;
    chase.snap(car, state);
    for (let i = 0; i < 240; i++) {
      car.position.z -= (40 * timeScale) / 60;
      const road = track.nearest(car.position.x, car.position.z);
      chase.update(
        {
          mode: 'racing',
          introTime: 0,
          car,
          yaw: 0,
          state,
          view: 0,
          rivals: [],
          road,
          impact: 0,
          timeScale,
        },
        1 / 60,
      );
    }
    const gap = camera.position.z - car.position.z;
    assert.ok(gap > 4.8 && gap < 6.8, `camera entered the car at ${timeScale}×: ${gap}`);
  }
});
