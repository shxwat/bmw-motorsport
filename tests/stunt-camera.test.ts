import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStuntDirector } from '../race/camera/stunt-director.ts';
import { StuntTracker } from '../race/modes/stunts.ts';
import { makeTrack } from '../race/track/path.ts';
import { RAMPS } from '../race/track/stunt-layout.ts';

test('six ramps use distinct film shots, keep a rolling car framed, and leave the chase spring untouched', () => {
  const director = createStuntDirector(),
    track = makeTrack(),
    stunt = new StuntTracker(track);
  const chase = new THREE.PerspectiveCamera(65, 1.6, 0.1, 6000);
  const car = new THREE.Group(),
    names = new Set<string>();
  for (const ramp of RAMPS) {
    const road = track.at(ramp.distance + ramp.length + 8);
    car.position.copy(road.p).add(new THREE.Vector3(0, 3, 0));
    car.quaternion.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      ramp.kind === 'barrel' ? 2.3 : 0.12,
    );
    chase.position.copy(car.position).addScaledVector(road.t, -7);
    chase.position.y += 2;
    chase.lookAt(car.position);
    const before = chase.clone();
    stunt.ramp = ramp;
    stunt.takeoffs++;
    stunt.launchForward.copy(road.t).setY(0).normalize();
    stunt.cinematicRemaining = 0.75;
    const camera = director.update(chase, car, stunt);
    names.add(director.shot);
    camera.updateMatrixWorld();
    const center = new THREE.Vector3(0, 0.5, 0).applyQuaternion(car.quaternion).add(car.position);
    const projected = center.clone().project(camera);
    assert.ok(
      Math.abs(projected.x) < 0.3 && Math.abs(projected.y) < 0.3,
      `${ramp.id}: car lost framing`,
    );
    assert.ok(camera.position.distanceTo(center) > 6, `${ramp.id}: camera clips the car`);
    assert.ok(camera.position.y > track.heightAt(camera.position.x, camera.position.z) + 0.6);
    assert.deepEqual(chase.position.toArray(), before.position.toArray());
    assert.deepEqual(chase.quaternion.toArray(), before.quaternion.toArray());
    stunt.cinematicRemaining = 0;
    assert.equal(director.update(chase, car, stunt), chase);
  }
  assert.equal(names.size, 6, 'All jumps repeated the same cinematic');
});

test('repeat attempts change the shot and the cinematic eases all the way back to chase', () => {
  const director = createStuntDirector(),
    stunt = new StuntTracker(makeTrack());
  const car = new THREE.Group(),
    chase = new THREE.PerspectiveCamera(65, 1.6);
  car.position.set(0, 5, 0);
  chase.position.set(0, 7, -7);
  chase.lookAt(car.position);
  stunt.ramp = RAMPS[0];
  stunt.launchForward.set(0, 0, 1);
  stunt.takeoffs = 1;
  stunt.cinematicRemaining = 0.8;
  director.update(chase, car, stunt);
  const first = director.shot;
  stunt.takeoffs++;
  director.update(chase, car, stunt);
  assert.notEqual(director.shot, first);
  stunt.cinematicRemaining = 0.00001;
  const handoff = director.update(chase, car, stunt);
  assert.ok(handoff.position.distanceTo(chase.position) < 0.00001);
  assert.ok(handoff.quaternion.angleTo(chase.quaternion) < 0.00001);
  director.reset();
  stunt.takeoffs = 1;
  stunt.cinematicRemaining = 0.8;
  director.update(chase, car, stunt);
  assert.equal(director.shot, first);
});

test('both barrel cameras face the painted roof side during the opening roll', () => {
  for (const ramp of RAMPS.filter((ramp) => ramp.kind === 'barrel')) {
    const director = createStuntDirector(),
      stunt = new StuntTracker(makeTrack());
    const car = new THREE.Group(),
      chase = new THREE.PerspectiveCamera(65, 1.6);
    car.position.set(0, 8, 0);
    car.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sign(ramp.bank) * 1.3);
    stunt.launchForward.set(0, 0, 1);
    stunt.ramp = ramp;
    stunt.takeoffs = 1;
    stunt.cinematicRemaining = 0.75;
    const camera = director.update(chase, car, stunt);
    const roof = new THREE.Vector3(0, 1, 0).applyQuaternion(car.quaternion);
    const view = camera.position.clone().sub(car.position).normalize();
    assert.ok(view.dot(roof) > 0.3, `${ramp.id} filmed the underside instead of the roof`);
  }
});

test('the film camera cranes above a foreground rival while keeping the hero framed', () => {
  const director = createStuntDirector(),
    track = makeTrack(),
    stunt = new StuntTracker(track);
  const car = new THREE.Group(),
    chase = new THREE.PerspectiveCamera(65, 1.6),
    rival = new THREE.Group();
  car.position.copy(track.at(160).p).add(new THREE.Vector3(0, 2, 0));
  stunt.launchForward.copy(track.at(160).t).setY(0).normalize();
  stunt.ramp = RAMPS[0];
  stunt.takeoffs = 1;
  stunt.cinematicRemaining = 0.75;
  const initial = director.update(chase, car, stunt).position.clone();
  rival.position.copy(initial).lerp(car.position, 0.35);
  rival.position.y = car.position.y + 0.8;
  let camera = chase;
  for (let i = 0; i < 30; i++) camera = director.update(chase, car, stunt, [{ root: rival }]);
  assert.ok(camera.position.y > initial.y + 0.8, 'foreground cabin still blocked the shot');
  camera.updateMatrixWorld();
  const hero = car.position
    .clone()
    .add(new THREE.Vector3(0, 0.5, 0))
    .project(camera);
  assert.ok(Math.abs(hero.x) < 0.3 && Math.abs(hero.y) < 0.3);
});
