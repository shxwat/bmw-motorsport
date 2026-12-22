import * as THREE from 'three';
export function contactShadow() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.translate(64, 128);
  ctx.scale(1, 2);
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 64);
  g.addColorStop(0, 'rgba(0,0,0,.65)');
  g.addColorStop(0.45, 'rgba(0,0,0,.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-64, -64, 128, 128);
  // A broad underbody occlusion core with four tighter tyre footprints.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'blur(8px)';
  ctx.fillStyle = 'rgba(0,0,0,.91)';
  ctx.fillRect(24, 32, 80, 192);
  ctx.filter = 'blur(3px)';
  for (const x of [24, 104]) for (const y of [67, 189]) ctx.fillRect(x - 8, y - 13, 16, 26);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 5.85).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      opacity: 0.94,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  m.renderOrder = 1;
  return m;
}
