import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { prepareDetail } from '../race/vehicle/detail.ts';

test('distant opponents reuse panel attributes and keep full detail near the threshold', async () => {
  const root = new THREE.Group(),
    driver = new THREE.Group();
  driver.name = 'RaceDriver';
  const full = new THREE.SphereGeometry(1, 192, 144);
  const panel = new THREE.Mesh(full, new THREE.MeshStandardMaterial());
  root.add(panel, driver);
  const update = await prepareDetail(root);
  update(32, 30);
  assert.equal(panel.geometry, full);
  update(40, 30);
  assert.ok(panel.geometry.index!.count < full.index!.count);
  assert.equal(panel.geometry.attributes.position, full.attributes.position);
  assert.equal(driver.visible, false);
  update(29, 30);
  assert.notEqual(panel.geometry, full);
  update(20, 30);
  assert.equal(panel.geometry, full);
  assert.equal(driver.visible, true);
});

test('a distant collision leaves valid shading when the full car comes back', async () => {
  const { createDamageRig } = await import('../race/vehicle/damage.ts');
  const root = new THREE.Group();
  root.name = 'BodyShellAssembly';
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(1, 152, 108).toNonIndexed(),
    new THREE.MeshPhysicalMaterial({ clearcoat: 1 }),
  );
  root.add(body);
  const rig = createDamageRig(root),
    full = body.geometry;
  const update = await prepareDetail(root);
  update(80, 30);
  assert.notEqual(body.geometry, full);
  rig.hit(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1), 22);
  update(10, 30);
  assert.equal(body.geometry, full);
  const normal = full.attributes.normal;
  for (let i = 0; i < normal.count; i++) {
    assert.ok(
      new THREE.Vector3().fromBufferAttribute(normal, i).lengthSq() > 0.8,
      'invalid normal at vertex ' + i,
    );
  }
});
