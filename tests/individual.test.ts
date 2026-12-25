import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readBuild, wheelFinish, wheels } from '../race/vehicle/individual.ts';
import { BMW_MODELS } from '../race/vehicle/roster.ts';
import { renderScale } from '../race/fx/quality.ts';

test('per-car finishes accept valid settings and recover from stale storage', () => {
  const saved = {
    body: '#ff00aa',
    accent: '#1100ff',
    coat: 'matte',
    wheel: 4,
    number: '08',
    badge: 'on',
    livery: 'side',
  };
  assert.deepEqual(readBuild(saved), saved);
  assert.deepEqual(
    readBuild({
      body: '#fff',
      accent: 'x',
      coat: 'other',
      wheel: 100,
      number: '8',
      badge: 1,
      livery: 'other',
    }),
    readBuild(null),
  );
});
test('wheel finish restores the authored rim and leaves tyres alone on every model', () => {
  const names = {
    m4: 'Meshesm8rim1Mtl',
    m5: 'M5_Rim',
    m3: 'MainColor.001',
    z4: '21Mtl',
    e30: 'BMW_E30_M3_RIM',
    gtr: '0xc83dac78_RIM',
  };
  for (const { id } of BMW_MODELS) {
    const root = new THREE.Group(),
      rim = new THREE.MeshStandardMaterial({ color: 0xadadad, roughness: 0.3, metalness: 0.7 });
    rim.name = names[id];
    const tyre = new THREE.MeshStandardMaterial({ color: 0x111111 });
    tyre.name = 'Meshesm8rim0011Mtl';
    root.add(
      new THREE.Mesh(new THREE.BoxGeometry(), rim),
      new THREE.Mesh(new THREE.BoxGeometry(), tyre),
    );
    const apply = wheelFinish({ id, root, wheels: [root], mounts: [], exhaust: [] });
    apply(4);
    assert.equal('#' + rim.color.getHexString(), wheels[4][1], id);
    assert.equal(tyre.color.getHex(), 0x111111);
    apply(0);
    assert.equal(rim.color.getHex(), 0xadadad);
    assert.equal(rim.metalness, 0.7);
    assert.equal(rim.roughness, 0.3);
  }
});
test('Sport bounds Retina race pixels while preserving garage and manual High resolution', () => {
  const width = 1512,
    height = 982;
  assert.equal(renderScale('high', width, height, 2, false), 1.35);
  assert.equal(renderScale('sport', width, height, 2, true), 1.35);
  assert.ok(renderScale('sport', width, height, 2, false) ** 2 * width * height < 1e6);
  assert.equal(renderScale('sport', 800, 600, 2, false), 1);
});

test('custom rear plates are bounded and old saves retain the factory plate', () => {
  assert.equal(readBuild({ tag: 'M POWER' }).tag, 'M POWER');
  assert.equal(readBuild({ tag: '123456789' }).tag, undefined);
  assert.equal(readBuild({ tag: '<bad>' }).tag, undefined);
  assert.equal(readBuild({ tag: '   ' }).tag, undefined);
  assert.equal(readBuild({}).tag, undefined);
});
