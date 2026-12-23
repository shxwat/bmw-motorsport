import { paddock, bayLight } from './paddock.ts';
import type { CircuitTheme } from '../track/circuits.ts';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { contactShadow } from './contact-shadow.ts';

// A seamless slab of sealed concrete. Coarse aggregate under a finer speckled finish.
function concrete() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d')!;
  let seed = 1301;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  ctx.fillStyle = '#717782';
  ctx.fillRect(0, 0, 1024, 1024);
  const data = ctx.getImageData(0, 0, 1024, 1024);
  for (let size = 256; size >= 1; size /= 2) {
    const n = 1024 / size;
    const field = Float32Array.from({ length: n * n }, random);
    for (let y = 0; y < 1024; y++)
      for (let x = 0; x < 1024; x++) {
        const i = Math.floor(x / size),
          j = Math.floor(y / size);
        const u = (x % size) / size,
          v = (y % size) / size;
        const a = j * n,
          b = ((j + 1) % n) * n,
          k = (i + 1) % n;
        const grain =
          ((field[a + i] * (1 - u) + field[a + k] * u) * (1 - v) +
            (field[b + i] * (1 - u) + field[b + k] * u) * v -
            0.5) *
          (size === 1 ? 42 : 10);
        const p = (y * 1024 + x) * 4;
        for (let ch = 0; ch < 3; ch++) data.data[p + ch] += grain;
      }
  }
  ctx.putImageData(data, 0, 0);
  ctx.fillStyle = '#2b3037';
  ctx.fillRect(0, 0, 2, 1024);
  ctx.fillRect(0, 0, 1024, 2);
  ctx.fillStyle = '#999ea3';
  ctx.fillRect(2, 2, 1, 1022);
  ctx.fillRect(2, 2, 1022, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = 8;
  return tex;
}

// Pre-lit cladding. The work lights and cabinets continue into the room as real geometry.
function cladding() {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.scale(2, 2);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  for (const [at, color] of [
    [0, '#0e1014'],
    [0.35, '#333945'],
    [0.62, '#575e67'],
    [0.93, '#282f39'],
    [1, '#090d13'],
  ] as const)
    grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2048, 512);
  ctx.save();
  ctx.transform(1, 0, -0.48, 1, 0, 0);
  for (const [i, color] of ['#58baff', '#194594', '#ec2442'].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(596 + i * 68, 0, 66, 512);
  }
  ctx.restore();
  ctx.fillStyle = '#0f131b';
  ctx.fillRect(768, 0, 512, 512);
  for (let i = 768; i < 1280; i += 4) {
    ctx.fillStyle = '#29303a';
    ctx.fillRect(i, 0, 1.6, 512);
  }
  // Roller doors, glazed inspection slots and bay stencils.
  for (const [i, x] of [22, 1560].entries()) {
    ctx.fillStyle = '#0e121a';
    ctx.fillRect(x, 84, 466, 428);
    for (let y = 98; y < 510; y += 16) {
      ctx.fillStyle = '#313845';
      ctx.fillRect(x + 12, y, 442, 14);
      ctx.fillStyle = '#475261';
      ctx.fillRect(x + 12, y, 442, 1);
    }
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = '#10151d';
      ctx.fillRect(x + 30 + j * 106, 302, 90, 38);
      ctx.fillStyle = '#7a8c9e';
      ctx.fillRect(x + 34 + j * 106, 306, 82, 27);
    }
    ctx.font = 'bold 104px sans-serif';
    ctx.fillStyle = '#c1cad4';
    ctx.fillText('0' + (i + 1), x + 43, 266);
  }
  for (let x = 0; x <= 2048; x += 128) {
    ctx.fillStyle = '#10141b99';
    ctx.fillRect(x, 0, 1, 512);
    ctx.fillStyle = '#ffffff24';
    ctx.fillRect(x + 1, 0, 0.6, 512);
    for (let y = 42; y < 510; y += 106) {
      ctx.fillStyle = '#10141b';
      ctx.fillRect(x + 5, y, 1.8, 1.8);
    }
  }
  // Baked falloff from the rails, the inspection lights and the work benches.
  function pool(x: number, y: number, w: number, h: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, color);
    light.addColorStop(1, 'transparent');
    ctx.fillStyle = light;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const shade = ctx.createLinearGradient(0, 150, 0, 512);
  shade.addColorStop(0, '#06091111');
  shade.addColorStop(0.74, '#05091188');
  shade.addColorStop(1, '#01030bf2');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 150, 2048, 362);
  for (const s of [-1, 1]) {
    for (const gap of [192, 262, 540]) pool(1024 + s * gap, 327, 47, 192, '#add8ff50');
    pool(1024 + s * 760, 198, 289, 91, '#91bdff4d');
    pool(1024 + s * 380, 340, 183, 145, '#fff4cf90');
  }
  pool(1024, 171, 1760, 105, '#bacfee46');
  ctx.save();
  ctx.translate(862, 320);
  ctx.transform(1, 0, -0.42, 1, 0, 0);
  ctx.shadowColor = '#a9dfff';
  ctx.shadowBlur = 13;
  for (const [i, color] of ['#56bbff', '#345dcc', '#fa2244'].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(i * 28, -54, 25, 54);
  }
  ctx.font = 'bold 74px Arial, sans-serif';
  ctx.fillStyle = 'white';
  ctx.fillText('M DRIVE', 99, 0, 223);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// The shoulder, sidewall and bead are a single revolved profile shared by
// every spare. Keep the tyre stacks out of the orbit camera's path.
function spares() {
  const profile = [
    [0.225, -0.11],
    [0.258, -0.132],
    [0.31, -0.133],
    [0.344, -0.122],
    [0.35, -0.103],
    [0.35, -0.056],
    [0.346, -0.055],
    [0.346, -0.049],
    [0.35, -0.048],
    [0.35, 0.048],
    [0.346, 0.049],
    [0.346, 0.055],
    [0.35, 0.056],
    [0.35, 0.103],
    [0.344, 0.122],
    [0.31, 0.133],
    [0.258, 0.132],
    [0.225, 0.11],
    [0.225, -0.11],
  ];
  const tyre = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    32,
  );
  const material = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.73,
    side: THREE.DoubleSide,
  });
  const stacks = new THREE.InstancedMesh(tyre, material, 24);
  const transform = new THREE.Matrix4();
  let index = 0;
  for (const side of [-1, 1]) {
    for (const row of [-1, 1]) {
      for (const [x, count] of [
        [5.85, 4],
        [6.6, 2],
      ]) {
        for (let i = 0; i < count; i++) {
          transform.makeTranslation(
            side * (x + 0.021 * Math.sin(i * 15)),
            0.133 + i * 0.267,
            row * (8.95 + 0.04 * Math.cos(i * 4)),
          );
          stacks.setMatrixAt(index++, transform);
        }
      }
    }
  }
  return stacks;
}

function workshop(theme: CircuitTheme) {
  const bay = new THREE.Group();
  bay.rotation.y = 0.91;
  const panels = new THREE.PlaneGeometry(20, 5);
  const panel = new THREE.MeshBasicMaterial({ map: cladding() });
  const transforms: THREE.Matrix4[] = [],
    colors: THREE.Color[] = [];
  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2;
    const wall = new THREE.Mesh(panels, panel);
    wall.position.set(0, 2.5, -10).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    wall.rotation.y = yaw;
    const open = side === 0 || side === 2;
    if (!open) bay.add(wall);
    const turn = new THREE.Matrix4().makeRotationY(yaw);
    function block(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: number,
      light = 1,
    ) {
      transforms.push(
        new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z).premultiply(turn),
      );
      colors.push(new THREE.Color(color).multiplyScalar(light));
    }
    if (open) {
      block(0, 4.58, -9.85, 20, 0.84, 0.3, 0x1c212a);
      block(0, 4.16, -9.6, 20, 0.052, 0.05, bayLight[theme].accent, 3);
      for (const sign of [-1, 1]) {
        block(sign * 8.32, 2.12, -9.88, 3.36, 4.24, 0.24, 0x1d2330);
        block(sign * 6.6, 2.12, -9.66, 0.35, 4.24, 0.48, 0x131923);
        block(sign * 6.6, 2.12, -9.4, 0.07, 4.1, 0.06, 0xe4f3ff, 5);
        block(sign * 6.97, 2.12, -9.68, 0.19, 4.24, 0.075, bayLight[theme].accent);
        block(sign * 7.6, 4.83, -5, 0.23, 0.34, 10, 0x292d37);
      }
      continue;
    }
    block(0, 0.105, -9.92, 20, 0.21, 0.16, 0x151821);
    for (const x of [-9.89, -5.27, -2.56, 2.56, 5.27]) {
      block(x, 2.5, -9.78, 0.21, 5, 0.42, 0x12161e);
      block(x, 2.5, -9.55, 0.15, 5, 0.06, 0x333843);
      block(x, 1.8, -9.5, 0.036, 2.98, 0.04, 0xe1f4ff, 5);
    }
    for (const s of [-1, 1]) {
      // Modular rolling chests, drawers, kick boards and overhead lockers.
      for (let i = 0; i < 3; i++) {
        const x = s * (2.95 + 0.75 * i);
        block(x, 0.49, -9.35, 0.74, 0.98, 0.9, 0x11161a);
        for (let j = 0; j < 6; j++) {
          block(x, 0.19 + j * 0.14, -8.89, 0.69, 0.13, 0.03, s === 1 ? 0x882632 : 0x303b48);
          block(x, 0.23 + j * 0.14, -8.86, 0.62, 0.016, 0.04, 0x8b95a0);
        }
        block(x, 2.08, -9.61, 0.74, 0.68, 0.66, 0x202633);
        block(x, 1.82, -9.26, 0.6, 0.022, 0.04, 0x86939c);
      }
      block(s * 3.7, 1.01, -9.29, 2.3, 0.055, 1.04, 0x9fabbb);
      block(s * 3.7, 1.725, -9.32, 2.2, 0.024, 0.06, 0xffecd4, 5);
      // Tool rail and hanging wrenches below the overhead work light.
      block(s * 3.7, 1.49, -9.64, 2.1, 0.024, 0.04, 0x10141c);
      for (let i = 0; i < 14; i++) {
        const length = 0.18 + (i % 7) * 0.023;
        const x = s * (3.7 + 0.12 * (i - 6.5));
        block(x, 1.5 - length * 0.5, -9.59, 0.023, length, 0.02, 0x717987);
        block(x, 1.5, -9.59, 0.049, 0.053, 0.02, 0x9ea5a9);
      }
      block(s * 7.48, 3.04, -9.8, 4.22, 0.06, 0.12, 0xe1efff, 6);
      for (const x of [1.8, 4.2, 7.5]) {
        block(x * s, 4.79, -5, 0.24, 0.38, 10, 0x191d26);
        block(x * s, 4.58, -5, 0.13, 0.04, 9.8, 0xe6f3ff, 9);
      }
      block(s * 1.88, 1.4, -9.72, 0.028, 2.8, 0.08, 0xc9e5ff, 4);
      block(s * 3.58, 0.002, -5.1, 0.035, 0.003, 9.9, 0x949daa);
      for (let j = 0; j < 16; j++)
        block(s * 3.78, 0.003, -0.4 - j * 0.6, 0.14, 0.004, 0.25, 0xb0b4ac);
    }
    block(0, 3.42, -9.7, 19.9, 0.19, 0.45, 0x191f29);
    block(0, 3.3, -9.52, 19.9, 0.045, 0.04, 0xe0eaff, 7);
  }
  const structure = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial(),
    transforms.length,
  );
  transforms.forEach((m, i) => {
    structure.setMatrixAt(i, m);
    structure.setColorAt(i, colors[i]);
  });
  bay.add(structure, spares());
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshBasicMaterial({ color: 0x161b22 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 5;
  bay.add(ceiling);
  return bay;
}

export function showroom(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  theme: CircuitTheme,
  redraw: () => void,
) {
  const room = workshop(theme);
  const manager = new THREE.LoadingManager();
  const yard = paddock(theme, manager);
  room.add(yard);
  scene.add(room);
  // A separate capture scene keeps a late texture load from including the car
  // or feeding the floor mirror back into the environment.
  const environment = new THREE.Scene();
  environment.background = new THREE.Color(bayLight[theme].rim);
  manager.onLoad = () => {
    const probe = new THREE.PMREMGenerator(renderer);
    environment.add(room);
    room.position.y = -0.9;
    try {
      scene.environment = probe.fromScene(environment, 0, 0.1, 55).texture;
    } finally {
      room.position.y = 0;
      scene.add(room);
      probe.dispose();
      redraw();
    }
  };
  const key = new THREE.DirectionalLight(bayLight[theme].key, 2.1);
  key.position.set(4, 7, 4);
  const rim = new THREE.DirectionalLight(bayLight[theme].rim, 3.4);
  rim.position.set(-4, 3, -5);
  const spot = new THREE.SpotLight(0xf2f6ff, 135, 24, 0.68, 0.84, 1.6);
  spot.position.set(-1, 7, 1.7);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.normalBias = 0.012;
  scene.add(key, rim, spot, spot.target, new THREE.HemisphereLight(0xffffff, 0x273340, 0.65));
  const slab = concrete();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({
      color: 0x818793,
      map: slab,
      bumpMap: slab,
      bumpScale: 0.012,
      roughness: 0.66,
      metalness: 0.18,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.012;
  floor.receiveShadow = true;
  const shadow = contactShadow();
  shadow.position.y = 0.001;
  scene.add(floor, shadow);
  const polished = new Reflector(new THREE.PlaneGeometry(24, 24), {
    textureWidth: 768,
    textureHeight: 480,
    multisample: 0,
    color: 0x999999,
  });
  polished.rotation.x = -Math.PI / 2;
  polished.position.y = -0.008;
  const polish = polished.material as THREE.ShaderMaterial;
  polish.transparent = true;
  polish.depthWrite = false;
  polish.uniforms.slab = { value: slab };
  polish.vertexShader =
    'varying vec2 grainUv;\n' +
    polish.vertexShader.replace('void main() {', 'void main() {grainUv=uv*9.;');
  polish.fragmentShader =
    'varying vec2 grainUv;uniform sampler2D slab;\n' +
    polish.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `
    float grain = texture2D(slab,grainUv).r;
    gl_FragColor.a=clamp(.235-grain*.51,.08,.23);
    #include <tonemapping_fragment>`,
    );
  polish.fragmentShader = polish.fragmentShader.replace(
    'vec4 base = texture2DProj( tDiffuse, vUv );',
    `
    float noise=texture2D(slab,grainUv).r-.17;
    vec2 p=vUv.xy/vUv.w + vec2(noise*.013,noise*.032);
    vec2 stepV=vec2(0.,.0045);
    vec4 base=(texture2D(tDiffuse,p)*2.+texture2D(tDiffuse,p-stepV)+texture2D(tDiffuse,p+stepV))*.25;`,
  );
  scene.add(polished);
  return { shadow, polished };
}
