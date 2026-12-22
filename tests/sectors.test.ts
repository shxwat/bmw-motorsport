import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SectorClock, crossingTime, finishStamp, finishLabel } from '../race/modes/sectors.ts';
test('sector times use elapsed splits, ignore recrossings and compare matching sectors', () => {
  const s = new SectorClock(900);
  assert.equal(s.cross(-30, 0), undefined);
  assert.equal(s.cross(300, 10)?.seconds, 10);
  assert.equal(s.cross(286, 11), undefined);
  assert.equal(s.cross(300, 12), undefined);
  assert.equal(s.cross(600, 25)?.seconds, 15);
  assert.equal(s.cross(900, 41)?.seconds, 16);
  assert.deepEqual(s.times, [10, 15, 16]);
  assert.equal(s.cross(1200, 49)?.delta, -2);
  assert.deepEqual(s.times, [8]);
});

test('cars finishing in the same tick are ranked by their crossing fractions', () => {
  const lead = crossingTime(99.9, 100.4, 100, 90, 1 / 60);
  const second = crossingTime(99.6, 100.1, 100, 90, 1 / 60);
  assert.ok(lead < second);
  assert.equal(finishStamp(lead), '01:29.987');
  assert.equal(finishStamp(second), '01:29.997');
  assert.equal(finishStamp(59.9999), '01:00.000');
});
test('a sub-millisecond gap is readable even when the clock stamps match', () => {
  assert.equal(finishLabel(136.8623, 136.8621), '02:16.862 (under 1 ms behind)');
  assert.equal(finishLabel(136.8621, 136.8621), '02:16.862');
});
