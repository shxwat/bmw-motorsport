import * as THREE from 'three';
function noise(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function surfaceTexture(kind: 'grass' | 'rock') {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!,
    im = ctx.createImageData(256, 256);
  const value = (x: number, y: number, period: number) => {
    const cell = 256 / period;
    const gx = Math.floor(x / cell),
      gy = Math.floor(y / cell),
      fx = x / cell - gx,
      fy = y / cell - gy;
    const u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    const a = noise(gx % period, gy % period),
      b = noise((gx + 1) % period, gy % period),
      d = noise(gx % period, (gy + 1) % period),
      e = noise((gx + 1) % period, (gy + 1) % period);
    return (a + (b - a) * u) * (1 - v) + (d + (e - d) * u) * v;
  };
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const fine = noise(x, y),
        coarse =
          value(x, y, 4) * 0.45 +
          value(x, y, 8) * 0.25 +
          value(x, y, 16) * 0.18 +
          value(x, y, 32) * 0.12;
      const n =
        kind === 'grass'
          ? 170 + (coarse - 0.5) * 35 + (fine - 0.5) * 12
          : 75 + coarse * 145 + fine * 35;
      const i = (y * 256 + x) * 4;
      im.data[i] = n;
      im.data[i + 1] = n;
      im.data[i + 2] = n;
      im.data[i + 3] = 255;
    }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(kind === 'grass' ? 150 : 45, kind === 'grass' ? 150 : 45);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function pineTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  let seed = 43;
  const r = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#443d2e';
  ctx.fillRect(123, 100, 9, 410);
  // Needle clusters with irregular edges, lit on one side, keep a detailed silhouette at speed.
  for (let row = 0; row < 70; row++) {
    const y = 30 + row * 6.3,
      w = 8 + row * 1.35;
    for (let side = -1; side <= 1; side += 2) {
      for (let j = 0; j < 12; j++) {
        const reach = w * r(),
          px = 128 + side * reach,
          py = y + reach * 0.22 + r() * 12;
        const shade = Math.floor(26 + r() * 25 + (side === -1 ? 10 : 0));
        ctx.strokeStyle = `rgb(${shade * 0.64},${shade},${shade * 0.68})`;
        ctx.lineWidth = 1 + r() * 2.5;
        ctx.beginPath();
        ctx.moveTo(128, y - 6);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(px - 3 - r() * 5, py + 7);
        ctx.lineTo(px, py - 8 - r() * 5);
        ctx.lineTo(px + 4 + r() * 4, py + 8);
        ctx.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Eight metres of worn aggregate, with fine grain and faint longitudinal rubber. */
export function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d')!,
    image = ctx.createImageData(1024, 1024);
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++) {
      const grain = noise(x, y),
        patch = Math.sin(x * 0.012 + Math.sin(y * 0.007) * 0.4) * Math.sin(y * 0.014) * 2;
      const rubber =
        (Math.exp(-Math.pow((x - 330) / 85, 2)) + Math.exp(-Math.pow((x - 700) / 85, 2))) * 3.4;
      const n = 49 + grain * 15 + patch - rubber,
        i = (y * 1024 + x) * 4;
      image.data[i] = n * 0.96;
      image.data[i + 1] = n;
      image.data[i + 2] = n * 1.035;
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = '#12191b20';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 160; i++) {
    const x = noise(i, 3) * 1024,
      y = noise(i, 9) * 1024;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + noise(i, 5) * 5, y + 10 + noise(i, 8) * 100);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}
/** Continuous, irregular tyre deposits; alpha avoids a second opaque road surface. */
export function rubberTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 100; i++) {
    const x = 170 + noise(i, 10) * 170,
      alpha = 0.012 + noise(i, 4) * 0.03;
    ctx.strokeStyle = `rgba(4,8,10,${alpha})`;
    ctx.lineWidth = 1 + noise(i, 7) * 3;
    ctx.beginPath();
    for (let y = 0; y <= 1024; y += 8) {
      const px = x + Math.sin(y * 0.006 + i) * 8;
      y === 0 ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}
