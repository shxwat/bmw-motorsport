import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controlKey, DrivingInput } from '../race/ui/input.ts';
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

test('newest steering key wins even while accelerating and the previous key repeats', () => {
  for (const [left, right] of [
    ['a', 'd'],
    ['arrowleft', 'arrowright'],
    ['a', 'arrowright'],
    ['arrowleft', 'd'],
  ]) {
    const controls = new DrivingInput(false);
    assert.equal(controls.press('c'), false);
    controls.press('w');
    controls.press('shift');
    controls.press(left);
    assert.equal(controls.read().steer, 1);
    controls.press(right);
    controls.press(left); // OS key repeat
    assert.equal(controls.read().steer, -1);
    assert.equal(controls.read().throttle, 1);
    assert.equal(controls.read().nitro, true);
    controls.release(right);
    assert.equal(controls.read().steer, 1);
    controls.release(left);
    assert.equal(controls.read().steer, 0);
  }
});

test('releasing one right key or pausing cannot leave the steering stuck', () => {
  const input = new DrivingInput(false);
  input.press('d');
  input.press('arrowright');
  input.release('d');
  assert.equal(input.read().steer, -1);
  input.press('a');
  assert.equal(input.read().steer, 1);
  input.clear();
  assert.equal(input.read().steer, 0);
});

test('D and right arrow stay mapped across modifier or keyboard layout changes', () => {
  assert.equal(controlKey({ code: 'KeyD', key: '∂' }), 'd');
  assert.equal(controlKey({ code: 'KeyD', key: 'D' }), 'd');
  assert.equal(controlKey({ code: 'ArrowRight', key: 'Unidentified' }), 'arrowright');
  assert.equal(controlKey({ code: '', key: 'ArrowRight' }), 'arrowright');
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
