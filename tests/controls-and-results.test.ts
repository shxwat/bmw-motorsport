import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrivingInput } from '../race/ui/input.ts';
import { standings } from '../race/ui/results.ts';

test('touch acceleration does not count as a manual launch and yields to braking', () => {
  const controls = new DrivingInput(true);
  assert.equal(controls.read().throttle, 1);
  assert.equal(controls.heldThrottle(), false);
  controls.press('arrowdown');
  assert.equal(controls.read().throttle, 0);
  assert.equal(controls.read().brake, 1);
  controls.release('arrowdown');
  controls.press('w');
  assert.equal(controls.heldThrottle(), true);
});

test('opposite steering keys cancel and menu shortcuts do not count as driving', () => {
  const controls = new DrivingInput(false);
  assert.equal(controls.press('c'), false);
  assert.equal(controls.press('a'), true);
  controls.press('arrowright');
  assert.equal(controls.read().steer, 0);
  controls.release('a');
  assert.equal(controls.read().steer, -1);
  controls.press('shift');
  assert.equal(controls.read().nitro, true);
});

const grid = [
  { name: 'A', finished: false, finishTime: 0, distance: 18, score: 33 },
  { name: 'B', finished: true, finishTime: 61, distance: 100, score: 12 },
  { name: 'C', finished: false, finishTime: 0, distance: 81, score: 71 },
  { name: 'D', finished: true, finishTime: 60.9999, distance: 100, score: 0 },
];
test('finish order uses unrounded times before sorting remaining cars by progress', () => {
  const rows = standings(false, 61, 0, grid);
  assert.deepEqual(
    rows.map((r) => r.name),
    ['D', 'YOU', 'B', 'C', 'A'],
  );
  assert.match(rows[1].value, /under 1 ms behind/);
  assert.equal(rows[3].value, 'ON TRACK');
});
test('stunt scores ignore track position and ties favor the player', () => {
  const rows = standings(true, 90, 33, grid);
  assert.deepEqual(
    rows.map((r) => r.name),
    ['C', 'YOU', 'A', 'B', 'D'],
  );
  assert.equal(rows[1].value, '33 PTS');
});
