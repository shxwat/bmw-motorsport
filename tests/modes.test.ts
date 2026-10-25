import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { RACE_MODES, RACE_GRID, RIVAL_SPECS, isRaceComplete } from '../race/modes/config.ts';
import {
  RacingDriver,
  rubberBandPace,
  signedRaceGap,
  safeRampLane,
} from '../race/modes/racing-driver.ts';
import {
  CheckpointRecovery,
  restoreCheckpoint,
  safeCheckpoint,
  moveProgressToCheckpoint,
} from '../race/modes/checkpoint.ts';
import { createRacePhysics } from '../race/physics/engine.ts';
import { makeTrack } from '../race/track/path.ts';
import { TUNES, LapProgress, makeVehicle, registerCrash } from '../race/vehicle/state.ts';
import { createExhaust } from '../race/fx/exhaust.ts';
test('Quick Race is one lap, GP is three and Stunt Run ends on time independently of laps', () => {
  const [quick, gp, stunt] = RACE_MODES;
  assert.equal(isRaceComplete(quick, 0, 150), false);
  assert.equal(isRaceComplete(quick, 1, 150), true);
  assert.equal(isRaceComplete(gp, 2, 400), false);
  assert.equal(isRaceComplete(gp, 3, 400), true);
  assert.equal(isRaceComplete(stunt, 4, 89), false);
  assert.equal(isRaceComplete(stunt, 0, 90), true);
  assert.equal(RIVAL_SPECS.length, 11);
  assert.equal(RACE_GRID.length, 12);
  for (const [i, a] of RACE_GRID.entries())
    for (const b of RACE_GRID.slice(i + 1))
      assert.ok(Math.hypot(a.distance - b.distance, a.lane - b.lane) > 6);
});
test('rubber band changes target pace smoothly and blocked drivers brake rather than teleport', () => {
  assert.ok(rubberBandPace(100, 0) > rubberBandPace(0, 100));
  assert.ok(rubberBandPace(10000, 0) <= 1.1);
  assert.equal(signedRaceGap(5, 995, 1000), 10);
  const track = makeTrack(),
    q = track.at(100),
    state = makeVehicle(q.p.x, q.p.z, Math.atan2(-q.t.x, -q.t.z));
  state.speed = 30;
  const driver = new RacingDriver(1, 0);
  const traffic = [
    { id: 0, distance: 108, lane: 0, speed: 8 },
    { id: 1, distance: 100, lane: 0, speed: 30 },
  ];
  const before = { ...state };
  const command = driver.command(track, state, 100, 108, traffic, 1 / 60);
  assert.ok(command.brake > 0);
  assert.equal(command.throttle, 0);
  assert.equal(command.nitro, false);
  assert.deepEqual(state, before);
});
test('exhaust power is independent per rival and its tips remain attached to the model', () => {
  const a = new THREE.Group(),
    b = new THREE.Group(),
    points = [new THREE.Vector3(-0.6, 0.2, -2.4)];
  const one = createExhaust(a, points),
    two = createExhaust(b, points);
  one.update(1 / 60, 1);
  two.update(1 / 60, 0);
  assert.equal(one.group.visible, true);
  assert.equal(two.group.visible, false);
  assert.equal(one.group.children[0].position.z, -2.4);
  assert.equal(one.group.children[0].children.length, 1);
});
test('checkpoint recovery has a grace period, preserves car condition and resets a genuine out-of-bounds body', async () => {
  const track = makeTrack(),
    e = await createRacePhysics(track);
  try {
    const c = e.addCar(0);
    c.reset(100, 24);
    c.state.damage = 0.4;
    c.stunt.score = 1234;
    c.stunt.landings = 2;
    c.state.nitro = 0.3;
    const recovery = new CheckpointRecovery();
    for (let i = 0; i < 200; i++) assert.equal(recovery.update(c, track, 1 / 60), null);
    let distance: number | null = null;
    for (let i = 0; i < 60 && distance === null; i++) distance = recovery.update(c, track, 1 / 60);
    assert.ok(distance !== null);
    restoreCheckpoint(c, distance);
    assert.equal(c.state.damage, 0.4);
    assert.equal(c.state.nitro, 0.3);
    assert.equal(c.stunt.score, 1234);
    assert.equal(c.stunt.landings, 2);
    assert.ok(Math.abs(track.nearest(c.state.x, c.state.z).offset) < 0.01);
  } finally {
    e.dispose();
  }
});
test('twelve physical cars complete a three-lap GP with physical contacts, AI pacing and nitro', async () => {
  const track = makeTrack(),
    e = await createRacePhysics(track);
  const mounts = JSON.parse(
    readFileSync(new URL('./fixtures/m5-wheel-mounts.json', import.meta.url), 'utf8'),
  );
  try {
    const grid = [RACE_GRID[RACE_GRID.length - 1], ...RACE_GRID.slice(0, -1)];
    const cars = grid.map((slot, i) => {
      const c = e.addCar(i, mounts);
      c.reset(slot.distance, slot.lane);
      return c;
    });
    const laps = cars.map((c, i) => {
      const l = new LapProgress(track.length, track.nearest(c.state.x, c.state.z).distance);
      l.progress = grid[i].distance;
      return l;
    });
    const drivers = cars.map(
      (_, i) => new RacingDriver(i, grid[i].lane, i ? RIVAL_SPECS[i - 1].pace : 1.04),
    );
    drivers[0].preferredLane = 1.75;
    const recoveries = cars.map(() => new CheckpointRecovery()),
      tunes = [TUNES[0], ...RIVAL_SPECS.map((s) => TUNES[s.tune])];
    const impacts = new Map<number, number>();
    let simTime = 0,
      nitroSeen = false;
    e.onImpact = (hit) => {
      for (const id of [hit.a, hit.b])
        if (
          id >= 0 &&
          simTime - (impacts.get(id) ?? -10) > 0.16 &&
          registerCrash(cars[id].state, hit.speed)
        )
          impacts.set(id, simTime);
    };
    for (let i = 0; i < 120; i++)
      e.step(
        cars.map(() => ({ throttle: 0, brake: 0, steer: 0, handbrake: false })),
        tunes,
      );
    for (let i = 0; i < 60 * 480 && laps[0].laps < 3; i++) {
      simTime += 1 / 60;
      const traffic = cars.map((c, j) => ({
        id: j,
        distance: laps[j].progress,
        lane: track.nearest(c.state.x, c.state.z).offset,
        speed: c.state.speed,
      }));
      const inputs = cars.map((c, j) => {
        const point = recoveries[j].update(c, track, 1 / 60, true);
        if (point !== null) {
          restoreCheckpoint(c, point);
          moveProgressToCheckpoint(laps[j], point);
          drivers[j].reset(0);
        }
        return drivers[j].command(
          track,
          c.state,
          laps[j].progress,
          laps[0].progress,
          traffic,
          1 / 60,
        );
      });
      e.step(inputs, tunes);
      cars.forEach((c, j) => laps[j].update(track.nearest(c.state.x, c.state.z).distance));
      nitroSeen ||= cars.some((c) => c.state.boost > 0.5);
      for (const c of cars)
        assert.ok(
          Number.isFinite(c.current.position.y) && c.current.position.y > -15,
          'car left the physical world',
        );
    }
    assert.equal(laps[0].laps, 3, `player stalled at ${laps[0].progress.toFixed(1)}m`);
    assert.ok(nitroSeen);
    assert.ok(
      laps.slice(1).every((l) => l.laps >= 1),
      'a rival remained stuck for an entire GP',
    );
    assert.ok(cars.every((c) => c.body.isDynamic()));
  } finally {
    e.dispose();
  }
});

test('stuck recovery avoids spawning inside ramps or the gap and cannot farm lap progress', async () => {
  assert.equal(safeCheckpoint(1135), 1108);
  assert.ok(safeCheckpoint(2895) < 2835);
  const p = new LapProgress(1000, 500);
  p.progress = 500;
  for (let i = 0; i < 10; i++) {
    moveProgressToCheckpoint(p, 450);
    p.update(500);
  }
  assert.equal(p.progress, 500);
  assert.equal(p.laps, 0);
  const track = makeTrack(),
    e = await createRacePhysics(track);
  try {
    const c = e.addCar(0);
    c.reset(1130, 0);
    const recovery = new CheckpointRecovery();
    let point: number | null = null;
    for (let i = 0; i < 490 && point === null; i++) point = recovery.update(c, track, 1 / 60, true);
    assert.equal(point, 1108);
  } finally {
    e.dispose();
  }
});

test('racing lines clear optional ramp sidewalls or commit both wheel pairs to the deck', () => {
  const lane = safeRampLane(2120, 1.75);
  assert.ok(lane + 1 < 2);
  assert.equal(safeRampLane(2120, 4.5), 4.5);
  assert.ok(safeRampLane(3270, -1.75) - 1 > -1.5);
  assert.ok(Math.abs(safeRampLane(110, 5.2)) + 1 < 6);
});

test('pooled tangent look-ahead preserves the exact road query angles across circuit wrap', () => {
  const track = makeTrack(),
    original = track.samples.map((p) => p.t.toArray());
  for (let d = -track.length; d < track.length * 2; d += 7.31)
    assert.equal(track.tangentAngle(d, d + 15), track.at(d).t.angleTo(track.at(d + 15).t));
  assert.deepEqual(
    track.samples.map((p) => p.t.toArray()),
    original,
  );
});

test('a timed final stunt resolves its real landing before results, with a bounded grace period', () => {
  const stunt = RACE_MODES.find((mode) => mode.id === 'stunt')!;
  assert.equal(isRaceComplete(stunt, 0, 89.9, true), false);
  assert.equal(isRaceComplete(stunt, 0, 90, true), false, 'the car froze in mid-roll');
  assert.equal(isRaceComplete(stunt, 0, 91.2, false), true, 'landing did not release results');
  assert.equal(isRaceComplete(stunt, 0, 95, true), true, 'grace period could run forever');
  assert.equal(isRaceComplete(RACE_MODES[0], 1, 100, true), true);
});

test('stunt approach centres the full wheel pair on each ramp even from a safe passing lane', () => {
  assert.equal(safeRampLane(545, -4.1, true), -5.2);
  assert.equal(safeRampLane(2110, -5.2, true), 4.5);
  assert.equal(safeRampLane(3270, 4.5, true), -4);
});
