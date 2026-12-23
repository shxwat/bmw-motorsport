import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { paintFor, preparePaint } from '../race/garage/paint.ts';
import { readBuild } from '../race/vehicle/individual.ts';
import { BMW_MODELS } from '../race/vehicle/roster.ts';

test('each model has a valid factory paint when saved data is unavailable or stale', () => {
  for (const { id } of BMW_MODELS) {
    const paint = paintFor(id, null);
    assert.equal(paintFor(id, 'removed-preset'), paint);
    assert.equal(paintFor(id, 'sapphireblack').id, 'sapphireblack');
  }
  assert.equal(paintFor('m4', null).name, 'Sapphire Black');
});

test('paint changes reuse the original panel materials and leave trim and glass independent', () => {
  const body = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
  const trim = body.clone();
  trim.userData.racePaint = false;
  const glass = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.5 });
  const car = new THREE.Group();
  car.add(...[body, body, trim, glass].map((material) => new THREE.Mesh(undefined, material)));
  const apply = preparePaint(car);
  const option = paintFor('m4', 'sapphireblack');
  apply(option, readBuild({ body: '#9a3210', coat: 'matte' }));
  assert.equal(body.color.getHexString(), '9a3210');
  assert.equal(body.clearcoat, 0.2);
  apply(option, readBuild(null));
  assert.equal('#' + body.color.getHexString(), option.color);
  assert.equal(body.clearcoat, 1);
  assert.equal(trim.color.getHexString(), 'ffffff');
  assert.equal(glass.color.getHexString(), '111820');
  assert.equal(glass.opacity, 0.6);
});
