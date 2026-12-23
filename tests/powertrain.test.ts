import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engines, Powertrain, wheelSteer } from '../race/physics/powertrain.ts';
import { MAX_RATE, recordings } from '../race/audio/engines.ts';
import { makeVehicle } from '../race/vehicle/state.ts';
import { createCircuitRuntime } from '../race/track/runtime.ts';
import { circuitById } from '../race/track/circuits.ts';
import { makeTrack, PASS_HALF } from '../race/track/path.ts';
import { PHYSICS_STEP } from '../race/physics/constants.ts';

test('each powertrain has ordered, decodable PCM loops including idle and high revs', () => {
  const credits = readFileSync('public/engines/credits.html', 'utf8');
  for (const [model, profile] of Object.entries(engines)) {
    const layers = recordings[model as keyof typeof recordings];
    assert.ok(layers[0][1] < profile.idle * 1.5);
    assert.ok(layers.at(-1)![1] * MAX_RATE >= profile.limit);
    let last = 0;
    for (const [key, rpm] of layers) {
      assert.ok(rpm > last);
      last = rpm;
      const b = readFileSync('public/engines/' + key + '.wav');
      assert.equal(b.toString('ascii', 8, 12), 'WAVE');
      assert.equal(b.readUInt16LE(20), 1);
      assert.equal(b.readUInt16LE(22), 1);
      assert.equal(b.readUInt32LE(24), 32000);
      assert.equal(b.readUInt16LE(34), 16);
      assert.ok(b.length > 7400);
      const first = b.readInt16LE(44),
        end = b.readInt16LE(b.length - 2);
      assert.ok(Math.abs(first - end) < 6000, 'loop seam ' + key);
      assert.ok(credits.includes(key.slice(0, -1) + '0.wav'));
    }
  }
});

test('RPM follows axle speed through 14 m/s and stays in the power band after shifting', () => {
  for (const model of Object.keys(engines) as (keyof typeof engines)[]) {
    const train = new Powertrain(),
      s = makeVehicle();
    train.model = model;
    let shifts = 0;
    for (let i = 0; i <= 900; i++) {
      s.speed = i * 0.09;
      const prev = s.gear;
      train.step(s, 1, 0, 0.35, true, PHYSICS_STEP);
      assert.ok(s.rpm <= engines[model].limit);
      if (i >= 155) assert.ok(s.rpm > 2900, model + ' at ' + s.speed);
      if (s.gear > prev) shifts++;
      assert.ok(s.gear >= prev);
    }
    assert.ok(shifts >= 3);
  }
});

test('holding the brake selects reverse only after stopping and reset clears it', () => {
  const train = new Powertrain(),
    s = makeVehicle();
  s.speed = 16;
  for (let i = 0; i < 30; i++) train.step(s, 0, 1, 0.35, true, PHYSICS_STEP);
  assert.ok(s.gear > 0);
  s.speed = 0;
  for (let i = 0; i < 12; i++) train.step(s, 0, 1, 0.35, true, PHYSICS_STEP);
  assert.ok(s.gear > 0);
  for (let i = 0; i < 6; i++) train.step(s, 0, 1, 0.35, true, PHYSICS_STEP);
  assert.equal(s.gear, -1);
  train.reset();
  assert.ok(train.step(s, 1, 0, 0.35, true, PHYSICS_STEP) > 0);
  assert.equal(s.gear, 1);
});

test('inside front wheel steers more on both locks', () => {
  for (const direction of [-1, 1]) {
    const inside = wheelSteer(0.4 * direction, 0.8 * direction, 2.8);
    const outside = wheelSteer(0.4 * direction, -0.8 * direction, 2.8);
    assert.ok(Math.abs(inside) > 0.4 && Math.abs(outside) < 0.4);
  }
});

test('Glacier Pass runoff starts at the visible edge on either side', () => {
  const def = circuitById('pass'),
    track = makeTrack(def.points);
  const runtime = createCircuitRuntime(def, track);
  for (const side of [-1, 1]) {
    const q = track.at(135);
    const surface = (r: number) => {
      const p = q.p.clone().addScaledVector(q.right, side * r);
      return runtime.surfaceAt(p.x, p.z);
    };
    assert.equal(surface(PASS_HALF - 0.5), undefined);
    assert.equal(surface(PASS_HALF + 0.5), 'dirt');
  }
});
