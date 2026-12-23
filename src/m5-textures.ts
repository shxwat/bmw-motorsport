import * as THREE from 'three';

export function createMetallicFlakeNormalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(512, 512);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const flake = Math.random() > 0.83 ? 1.0 : 0.1;
    const nx = (Math.random() - 0.5) * 0.9 * flake;
    const ny = (Math.random() - 0.5) * 0.9 * flake;
    const nz = 1.0;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    data[i] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
    data[i + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
    data[i + 2] = Math.floor(((nz / len) * 0.5 + 0.5) * 255);
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(48, 48);
  return texture;
}

export function createOrangePeelNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const h = Math.sin(x * 0.32) * Math.cos(y * 0.27) + Math.sin(x * 0.11 + y * 0.19) * 0.6;
      const nx = Math.cos(x * 0.32) * 0.06 * h;
      const ny = Math.sin(y * 0.27) * 0.06 * h;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      data[i] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.floor(((1 / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  return texture;
}

export function createTireTreadBumpMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = '#000000';
  for (let x = 60; x < 960; x += 120) ctx.fillRect(x, 0, 24, 1024);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  for (let y = 0; y < 1024; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y + 20);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 24);
  return texture;
}

/**
 * BMW roundel — black bezel, chrome rim, "BMW" wordmark and the quartered
 * blue/white centre, drawn to a canvas like every other surface here.
 *
 * The badge geometry's UVs land on one small square patch of the source
 * atlas (u 0.008–0.255, v −0.255–−0.008), and all three roundels on the car
 * (bonnet, boot, steering wheel) share that same patch. So rather than
 * re-authoring UVs, the texture transform remaps that patch onto the full
 * canvas — one texture lights up all three correctly.
 */
export function createBmwRoundelTexture(): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const c = S / 2;

  // Black bezel
  ctx.fillStyle = '#08090b';
  ctx.beginPath();
  ctx.arc(c, c, S * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Chrome rim
  ctx.strokeStyle = '#d2d9e1';
  ctx.lineWidth = S * 0.024;
  ctx.beginPath();
  ctx.arc(c, c, S * 0.487, 0, Math.PI * 2);
  ctx.stroke();

  // Quartered centre — blue top-left / bottom-right, white on the other two.
  const rInner = S * 0.315;
  const BLUE = '#2f7dc0';
  const WHITE = '#f4f7fa';
  const quads: Array<[number, number, string]> = [
    [Math.PI, Math.PI * 1.5, BLUE],
    [Math.PI * 1.5, Math.PI * 2, WHITE],
    [0, Math.PI * 0.5, BLUE],
    [Math.PI * 0.5, Math.PI, WHITE],
  ];
  quads.forEach(([a0, a1, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, rInner, a0, a1);
    ctx.closePath();
    ctx.fill();
  });

  ctx.strokeStyle = '#aeb8c4';
  ctx.lineWidth = S * 0.014;
  ctx.beginPath();
  ctx.arc(c, c, rInner, 0, Math.PI * 2);
  ctx.stroke();

  // "BMW" set around the top of the bezel.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(S * 0.145)}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const rText = S * 0.405;
  [
    ['B', -Math.PI * 0.72],
    ['M', -Math.PI * 0.5],
    ['W', -Math.PI * 0.28],
  ].forEach(([ch, a]) => {
    const ang = a as number;
    ctx.save();
    ctx.translate(c + Math.cos(ang) * rText, c + Math.sin(ang) * rText);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillText(ch as string, 0, 0);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  // Remap the atlas patch the badge UVs sit in onto the whole canvas.
  //
  // The V axis is deliberately inverted (negative repeat). Measuring the
  // badge geometry, world "up" correlates with uv.v at -0.99 — i.e. the
  // physical top of the badge is at the *minimum* v. Mapping that straight
  // through would land the top of the badge on the bottom of the canvas and
  // render "BMW" upside down. U needs no flip: it correlates +1.0 with world
  // X, which is screen-right when viewing the car's nose.
  const U0 = 0.0077,
    U1 = 0.2549,
    V0 = -0.2551,
    V1 = -0.0075;
  const uSpan = U1 - U0,
    vSpan = V1 - V0;
  tex.repeat.set(1 / uSpan, -1 / vSpan);
  tex.offset.set(-U0 / uSpan, V1 / vSpan);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLampGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(232,242,255,0.85)');
  g.addColorStop(0.34, 'rgba(214,232,255,0.28)');
  g.addColorStop(0.68, 'rgba(200,224,255,0.06)');
  g.addColorStop(1.0, 'rgba(200,224,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
