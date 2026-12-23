import * as THREE from 'three';
/** BMW M Motorsport livery colours, used to theme the studio. */
const M_BLUE = 0x0653d9;
const M_VIOLET = 0x6a1f7a;
const M_RED = 0xd6001c;

export function createM5StudioLights(): THREE.Group {
  const lights = new THREE.Group();

  // Neutral key so the bodywork's own colour still reads true.
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
  keyLight.position.set(6, 9, 5);
  lights.add(keyLight);

  // White rim light does the actual silhouette separation.
  const rimWhite = new THREE.DirectionalLight(0xffffff, 1.5);
  rimWhite.position.set(-6, 3.5, 7);
  lights.add(rimWhite);

  const rimWhite2 = new THREE.DirectionalLight(0xdbeaff, 1.0);
  rimWhite2.position.set(7, 3, 6);
  lights.add(rimWhite2);

  // The M tri-colour is deliberately kept very low here and carried mainly by
  // the environment strips instead. Coloured *direct* light at any real
  // strength tints the diffuse paint itself — driven hard it turned Alpine
  // White pink. Reflections tint the highlights without lying about the
  // body colour, so these are only a faint wash on the extreme edges.
  const rimBlue = new THREE.DirectionalLight(M_BLUE, 0.5);
  rimBlue.position.set(-7.5, 2.4, 6);
  lights.add(rimBlue);

  const rimRed = new THREE.DirectionalLight(M_RED, 0.4);
  rimRed.position.set(7.5, 2.2, 6.5);
  lights.add(rimRed);

  const rimViolet = new THREE.DirectionalLight(M_VIOLET, 0.3);
  rimViolet.position.set(0, 6.5, -7);
  lights.add(rimViolet);

  const fillLight = new THREE.DirectionalLight(0x9ec9ff, 0.35);
  fillLight.position.set(-6, 4, -5);
  lights.add(fillLight);

  const ambient = new THREE.AmbientLight(0x1b2233, 0.2);
  lights.add(ambient);

  return lights;
}

export function createM5StudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();

  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 8;
  domeCanvas.height = 256;
  const dctx = domeCanvas.getContext('2d')!;
  const domeGrad = dctx.createLinearGradient(0, 0, 0, 256);
  domeGrad.addColorStop(0.0, '#59687d');
  domeGrad.addColorStop(0.42, '#232a34');
  domeGrad.addColorStop(0.52, '#0c0e13');
  domeGrad.addColorStop(1.0, '#030406');
  dctx.fillStyle = domeGrad;
  dctx.fillRect(0, 0, 8, 256);
  const domeTex = new THREE.CanvasTexture(domeCanvas);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 24),
    new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide }),
  );
  scene.add(dome);

  const softCanvas = document.createElement('canvas');
  softCanvas.width = 512;
  softCanvas.height = 512;
  const sctx = softCanvas.getContext('2d')!;
  const soft = sctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  soft.addColorStop(0, '#dfe7f1');
  soft.addColorStop(0.45, '#9aa6b6');
  soft.addColorStop(0.8, '#3d4653');
  soft.addColorStop(1.0, '#000000');
  sctx.fillStyle = soft;
  sctx.fillRect(0, 0, 512, 512);
  const matSoftbox = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(softCanvas),
    side: THREE.DoubleSide,
  });

  const topBox = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), matSoftbox);
  topBox.position.set(0, 10, 0);
  topBox.rotation.x = Math.PI / 2;
  scene.add(topBox);

  [-1, 1].forEach((side) => {
    const sideBox = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), matSoftbox);
    sideBox.position.set(10 * side, 3.5, 0);
    sideBox.rotation.y = (-side * Math.PI) / 2;
    scene.add(sideBox);
  });

  // Overhead strips. The two inner ones stay white because they're what draw
  // the long unbroken highlight down the car's flank — that streak is the
  // whole "shot in a studio" cue and a coloured strip muddies it. The outer
  // pair carry M blue and M red, so the reflections pick up the tri-colour
  // toward the shoulders without lying about the paint.
  // Colours are mid-tone, not full saturation: these feed the reflection
  // probe, and at full strength the tint bleeds into the paint's diffuse
  // response instead of just its highlights.
  (
    [
      [-4.6, 0x0a2f6b, 0.7],
      [-1.5, 0xffffff, 0.55],
      [1.5, 0xffffff, 0.55],
      [4.6, 0x6b0a14, 0.7],
    ] as const
  ).forEach(([x, color, width]) => {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(width, 22),
      new THREE.MeshBasicMaterial({ color }),
    );
    strip.position.set(x, 8.4, 0);
    strip.rotation.x = Math.PI / 2;
    scene.add(strip);
  });

  // A violet strip across the back of the rig, so the roofline and rear
  // glass catch the third M colour.
  const violetStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 0.8),
    new THREE.MeshBasicMaterial({ color: 0x381040 }),
  );
  violetStrip.position.set(0, 7.6, -9);
  scene.add(violetStrip);

  // Low kickers pick out the sills — muted M blue one side, muted red the
  // other, for the same reason the overhead strips are mid-tone.
  (
    [
      [-1, 0x0a2450],
      [1, 0x50070f],
    ] as const
  ).forEach(([side, color]) => {
    const kick = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 1.4),
      new THREE.MeshBasicMaterial({ color }),
    );
    kick.position.set(7.5 * side, 0.85, 0);
    kick.rotation.y = (-side * Math.PI) / 2;
    scene.add(kick);
  });

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const renderTarget = pmremGenerator.fromScene(scene, 0.02);
  pmremGenerator.dispose();
  return renderTarget.texture;
}

export function frameM5Camera(camera: THREE.PerspectiveCamera) {
  camera.position.set(4.5, 1.8, 4.5);
  camera.lookAt(new THREE.Vector3(0, 0.5, 0));
}
