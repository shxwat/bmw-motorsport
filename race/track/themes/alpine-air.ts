import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Low cloud caught under the ridge line. The banks share one noise atlas and draw call. */
export function cloudBanks(scene: THREE.Scene, random: () => number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 420; i++) {
    const x = random() * 2 - 1;
    const w = (0.3 + random() * 0.7) * (1 - x * x);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(232,243,255,.165)');
    grad.addColorStop(1, 'rgba(197,215,235,0)');
    ctx.setTransform(1 + 78 * w, 0, 0, 1 + 38 * w, 256 + 190 * x, 65 + (0.5 - random()) * 58 * w);
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  material.forceSinglePass = true;
  const clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 55);
  const obj = new THREE.Object3D();
  for (let i = 0; i < clouds.count; i++) {
    const theta = i * 2.399,
      r = 980 + random() * 770;
    obj.position.set(Math.sin(theta) * r, 70 + random() ** 2 * 320, Math.cos(theta) * r);
    obj.rotation.y = theta;
    obj.scale.set(470 + random() * 870, 95 + random() * 200, 1);
    obj.updateMatrix();
    clouds.setMatrixAt(i, obj.matrix);
  }
  scene.add(clouds);
}

// A camera ship circles the starting valley. Static airframe parts are batched
// into a single vertex-coloured mesh. Only the two rotors move independently.
export function cameraShip(scene: THREE.Scene) {
  const craft = new THREE.Group(),
    parts: THREE.BufferGeometry[] = [];
  function part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.rotateX(rx).translate(x, y, z);
    const rgb = new THREE.Color(color),
      values = new Float32Array(g.attributes.position.count * 3);
    for (let k = 0; k < values.length; k += 3) rgb.toArray(values, k);
    g.setAttribute('color', new THREE.BufferAttribute(values, 3));
    parts.push(g);
  }
  const ink = 0x15222b,
    shell = 0x68747c,
    orange = 0xf45318;
  const oval = (x: number, y: number, z: number) =>
    new THREE.SphereGeometry(1, 16, 10).scale(x, y, z);
  part(oval(1.12, 1.1, 2.52), shell, 0, 0, 0);
  part(oval(1.05, 0.91, 1.52), ink, 0, 0.12, -1.15);
  part(oval(0.81, 0.56, 1.54), ink, 0, 0.88, 0.57);
  part(oval(0.3, 0.32, 0.3), ink, 0, -1.04, -1.53);
  part(new THREE.CylinderGeometry(0.13, 0.6, 6, 12), shell, 0, 0.35, 4.17, 1.48);
  part(new THREE.BoxGeometry(0.14, 2.2, 0.71), orange, 0, 1.14, 7.11, 0.38);
  part(new THREE.BoxGeometry(3, 0.1, 0.62), ink, 0, 0.69, 5.9);
  part(new THREE.CylinderGeometry(0.11, 0.14, 0.66, 10), ink, 0, 1.54, 0);
  for (const side of [-1, 1]) {
    part(oval(0.14, 0.5, 1.2), ink, side * 1.02, 0.19, -0.13);
    part(new THREE.BoxGeometry(0.07, 0.18, 2.35), orange, side * 1.03, -0.34, 0);
    part(new THREE.BoxGeometry(0.09, 0.09, 4.12), ink, side * 0.96, -1.41, -0.08);
    for (const z of [-0.9, 0.95])
      part(
        new THREE.BoxGeometry(0.07, 0.96, 0.09).rotateZ(side * 0.32),
        ink,
        side * 0.82,
        -1.01,
        z,
      );
  }
  craft.add(
    new THREE.Mesh(
      mergeGeometries(parts),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
    ),
  );
  const rotor = new THREE.Group();
  const blade = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.58 });
  for (let i = 0; i < 2; i++) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.06, 0.23), blade);
    wing.rotation.y = (i * Math.PI) / 2;
    rotor.add(wing);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.36, 0.14), blade);
  tail.position.set(0.19, 1.04, 7.22);
  rotor.position.y = 1.86;
  craft.add(rotor, tail);
  scene.add(craft);
  return (t: number) => {
    const angle = 0.147 * t - 0.75;
    craft.position.set(
      90 - 108 * Math.cos(angle),
      55 + 6 * Math.sin(angle * 2),
      -115 - 163 * Math.sin(angle),
    );
    craft.rotation.set(
      -0.075,
      Math.atan2(-108 * Math.sin(angle), 163 * Math.cos(angle)),
      0.18,
      'YXZ',
    );
    rotor.rotation.y = t * 36;
    tail.rotation.x = t * 121;
  };
}
