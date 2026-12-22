import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wakeStrength } from '../race/vehicle/nitro.ts';
test('drafting rewards following a moving car and tapers off outside its wake', () => {
  const wake = (ahead = 9, side = 0, height = 0, alignment = 1, speed = 35, leader = 35) =>
    wakeStrength(ahead, side, height, alignment, speed, leader);
  assert.equal(wake(), 1);
  assert.ok(wake(20) > 0 && wake(20) < wake());
  assert.ok(wake(9, 1) > 0 && wake(9, 1) < wake());
  for (const value of [
    wake(-9),
    wake(3),
    wake(32),
    wake(9, 3),
    wake(9, 0, 2),
    wake(9, 0, 0, -1),
    wake(9, 0, 0, 1, 10),
    wake(9, 0, 0, 1, 35, 0),
  ])
    assert.equal(value, 0);
});
