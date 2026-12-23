import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const shots = {
  front: [0.91, 1.42, 7.55],
  side: [Math.PI / 2, 1.08, 8.05],
  rear: [2.35, 1.29, 7.72],
};
type Shot = keyof typeof shots;

/** Dolly on an arc so even a front-to-rear cut stays outside the car. */
export function garageCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-angle]');
  const orbit = document.querySelector<HTMLButtonElement>('#orbit')!;
  const offset = new THREE.Vector3();
  const start = new THREE.Spherical();
  const end = new THREE.Spherical();
  let shot: Shot = 'front',
    progress = 1;
  function mark(name: string) {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.angle === name)));
    orbit.setAttribute('aria-pressed', String(controls.autoRotate));
  }
  function pose(t: number) {
    const f = t * t * (3 - 2 * t);
    offset.setFromSphericalCoords(
      THREE.MathUtils.lerp(start.radius, end.radius, f),
      THREE.MathUtils.lerp(start.phi, end.phi, f),
      THREE.MathUtils.lerp(start.theta, end.theta, f),
    );
    camera.position.copy(controls.target).add(offset);
  }
  function select(name: Shot, instant = false) {
    shot = name;
    controls.autoRotate = false;
    // Flush any damping left by the last drag.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    start.setFromVector3(offset.subVectors(camera.position, controls.target));
    const [angle, height, distance] = shots[name];
    const turn = angle - start.theta;
    end.set(
      distance,
      Math.acos((height - controls.target.y) / distance),
      start.theta + Math.atan2(Math.sin(turn), Math.cos(turn)),
    );
    progress = reduce.matches || instant ? 1 : 0;
    pose(progress);
    controls.update();
    mark(name);
  }
  function stop() {
    progress = 1;
    controls.autoRotate = false;
    mark('');
  }
  controls.addEventListener('start', stop);
  buttons.forEach((b) => (b.onclick = () => select(b.dataset.angle as Shot)));
  orbit.onclick = () => {
    progress = 1;
    controls.autoRotate = !controls.autoRotate;
    mark('');
  };
  select('front', true);
  return {
    reset: (instant = false) => select('front', instant),
    reveal() {
      if (
        reduce.matches ||
        controls.autoRotate ||
        !document.querySelector('[data-angle][aria-pressed=true]')
      )
        return;
      select(shot);
      start.radius += 0.48;
      start.theta -= 0.115;
    },
    update(dt: number) {
      if (progress < 1) {
        progress = Math.min(1, progress + dt / 0.76);
        pose(progress);
      }
      controls.dampingFactor = 1 - Math.exp(-10 * dt);
      controls.update(dt);
    },
  };
}
