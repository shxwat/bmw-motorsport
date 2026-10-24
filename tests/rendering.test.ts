import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AutoQuality, QUALITY_SETTINGS } from '../race/fx/quality.ts';
import { asphaltMaps } from '../race/track/asphalt-maps.ts';
import { followShadow } from '../race/track/environment.ts';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
test('quality tiers respond to sustained measured frame time without repeatedly retrying failed tiers', () => {
  const q = new AutoQuality();
  for (let i = 0; i < 800; i++) q.sample(1 / 60);
  assert.equal(q.tier, 'high');
  for (let i = 0; i < 300 && q.tier === 'high'; i++) q.sample(0.03);
  assert.equal(q.tier, 'medium');
  for (let i = 0; i < 2000; i++) q.sample(1 / 60);
  assert.equal(q.tier, 'medium');
  for (let i = 0; i < 300; i++) q.sample(0.04);
  assert.equal(q.tier, 'low');
  assert.ok(QUALITY_SETTINGS.high.shadow > QUALITY_SETTINGS.low.shadow);
});
test('asphalt has independently encoded tangent normals and roughness, with repeat wrapping', () => {
  const maps = asphaltMaps(32);
  assert.notEqual(maps.normalMap, maps.roughnessMap);
  const normals = maps.normalMap.image.data,
    roughness = maps.roughnessMap.image.data;
  for (let i = 0; i < normals.length; i += 4) {
    const x = (normals[i] / 255) * 2 - 1,
      y = (normals[i + 1] / 255) * 2 - 1,
      z = (normals[i + 2] / 255) * 2 - 1;
    assert.ok(Math.abs(x * x + y * y + z * z - 1) < 0.025);
    assert.ok(roughness[i] >= 185 && roughness[i] <= 245);
  }
  assert.equal(maps.normalMap.wrapS, THREE.RepeatWrapping);
  assert.equal(maps.roughnessMap.colorSpace, THREE.NoColorSpace);
});
test('following shadow retains the light direction and snaps in its own texel basis', () => {
  const sun = new THREE.DirectionalLight();
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.mapSize.set(2048, 2048);
  const offset = new THREE.Vector3(-180, 65, -125),
    p = new THREE.Vector3(15.023, 4, -31.82);
  followShadow(sun, offset, p);
  assert.ok(sun.position.clone().sub(sun.target.position).distanceTo(offset) < 1e-8);
  assert.ok(sun.target.position.distanceTo(p) < 0.03);
});
test('the licensed HDRI is bundled with a verified content hash', () => {
  const data = readFileSync(
    new URL('../public/environments/kloppenheim_06_puresky_1k.hdr', import.meta.url),
  );
  assert.ok(data.subarray(0, 512).toString().includes('-Y 512 +X 1024'));
  assert.equal(
    createHash('sha256').update(data).digest('hex'),
    '206c67e3a1b992282821cf06662bdd69bbb4915c1c4444a66338a40d6a7d4e34',
  );
});

test('automatic quality recovers after a transient expensive grid instead of remaining low forever', () => {
  const q = new AutoQuality();
  for (let i = 0; i < 120; i++) q.sample(0.03);
  assert.equal(q.tier, 'low');
  for (let i = 0; i < 1800; i++) q.sample(1 / 60);
  assert.equal(q.tier, 'low');
  for (let i = 0; i < 1800; i++) q.sample(1 / 60);
  assert.equal(q.tier, 'medium');
  for (let i = 0; i < 900; i++) q.sample(1 / 60);
  assert.equal(q.tier, 'high');
});
