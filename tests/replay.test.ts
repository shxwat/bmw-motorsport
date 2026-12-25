import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ReplayBuffer } from '../race/modes/replay.ts';
import { replayCamera } from '../race/camera/replay.ts';
import { makeTrack } from '../race/track/path.ts';

const actor = () => ({
  root: new THREE.Group(),
  wheels: Array.from({ length: 4 }, () => new THREE.Group()),
  shadow: new THREE.Group(),
  brake: new THREE.MeshStandardMaterial(),
});
const frame = (t: number) => ({
  speed: 30,
  rpm: 4700 + 20 * t,
  boost: 0.45,
  gear: 4,
  throttle: 0.87,
  distance: 30 * t,
});

test('replay wraps to the last twelve seconds without swapping opponents or their wheels', () => {
  const a = actor(),
    b = actor();
  const replay = new ReplayBuffer([a, b]);
  for (let i = 0; i <= 4500; i++) {
    const t = i / 120;
    a.root.position.set(3, 1, -30 * t);
    b.root.position.set(-3, 1, -32 * t);
    b.root.rotation.y = t * 0.15;
    a.wheels[3].position.y = t * 0.1;
    b.brake.emissiveIntensity = 0.5 + 0.1 * t;
    b.shadow.visible = t > 31;
    b.shadow.position.set(-3, 0, -32 * t);
    replay.record(t, frame(t));
  }
  assert.equal(replay.duration, 12);
  assert.equal(replay.station(-1), 25.5 * 30);
  const end = replay.apply(14);
  assert.equal(end.distance, 37.5 * 30);
  assert.equal(a.root.position.z, -37.5 * 30);
  assert.equal(b.shadow.visible, true);
  assert.equal(a.wheels[3].position.y, 3.75);
  const playback = replay.apply(3.51);
  const t = 25.5 + 3.51;
  assert.ok(Math.abs(playback.rpm - frame(t).rpm) < 0.01);
  assert.ok(Math.abs(a.root.position.z + 30 * t) < 0.001);
  assert.ok(Math.abs(b.root.position.z + 32 * t) < 0.001);
  assert.equal(b.shadow.visible, false);
  assert.ok(Math.abs(b.brake.emissiveIntensity - (0.5 + 0.1 * t)) < 0.001);
  assert.ok(Math.abs(b.root.quaternion.length() - 1) < 0.00001);
  assert.ok(Math.abs(a.wheels[3].position.y - t * 0.1) < 0.001);
  assert.equal(replay.apply(12).distance, end.distance);
});
test('a sub-frame finish is recorded without generating a second result', () => {
  const replay = new ReplayBuffer([actor()]);
  assert.equal(replay.duration, 0);
  replay.record(0, frame(0));
  replay.record(0.012, frame(0.012), true);
  replay.record(0.012, frame(1), true);
  assert.ok(Math.abs(replay.duration - 0.012) < 1e-6);
  assert.ok(Math.abs(replay.station(10) - 0.36) < 1e-6);
});
test('finish framing and each replay camera keep the driver in frame on a slope', () => {
  const track = makeTrack();
  const camera = replayCamera();
  const player = actor();
  const replay = new ReplayBuffer([player]);
  for (let i = 0; i <= 360; i++) {
    const t = i / 30;
    player.root.position.copy(track.at(30 * t).p);
    replay.record(t, frame(t));
  }
  const time = 9;
  replay.apply(time);
  for (const aspect of [16 / 9, 0.55, 2.4]) {
    for (const shot of [0, 1, 2, 3]) {
      const lens = camera(track, 20, replay, time, player.root, aspect, shot, shot === 3);
      lens.updateMatrixWorld();
      const screen = player.root.position.clone().project(lens);
      assert.ok(Math.abs(screen.x) < 0.95 && Math.abs(screen.y) < 0.95 && Math.abs(screen.z) <= 1);
      if (shot === 3 && aspect > 1.24) assert.ok(screen.x < -0.3);
    }
  }
});
