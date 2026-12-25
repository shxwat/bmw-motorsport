import * as THREE from 'three';
import type { GhostLap } from '../modes/time-trial.ts';

// Draw the selected model using shared geometry and a separate rim shader.
// The replay has no collision body, shadows, audio, lights or AI.
export function createGhost(scene: THREE.Scene, model: THREE.Group, lap: GhostLap) {
  const material = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0 } },
    transparent: true,
    vertexShader: `varying float rim;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `varying float rim;
      uniform float opacity;
      void main(){
        float edge=pow(clamp(rim,0.,1.),2.);
        gl_FragColor=vec4(vec3(.06,.71,1.1)*(.62+edge),opacity*(.26+edge*.68));
      }`,
  });
  const root = model.clone(true);
  root.traverse((o) => {
    if (o instanceof THREE.Sprite || o instanceof THREE.Light || o instanceof THREE.Points) {
      o.visible = false;
      return;
    }
    if (o instanceof THREE.Mesh) {
      // M5 studio beam volumes become solid cones if we overwrite their shader.
      if (o.geometry instanceof THREE.ConeGeometry && o.material instanceof THREE.ShaderMaterial) {
        o.visible = false;
        return;
      }
      o.material = material;
      o.castShadow = o.receiveShadow = false;
      o.renderOrder = 2;
    }
  });
  root.visible = false;
  scene.add(root);
  return {
    update(seconds: number, player: THREE.Vector3) {
      lap.poseAt(seconds, root.position, root.quaternion);
      root.translateY(-0.5);
      const d = root.position.distanceTo(player);
      root.visible = d > 0.8 && d < 155 && seconds < lap.duration;
      material.uniforms.opacity.value =
        THREE.MathUtils.smoothstep(d, 0.8, 4.4) * (1 - THREE.MathUtils.smoothstep(d, 115, 155));
    },
    dispose() {
      root.removeFromParent();
      material.dispose();
    },
  };
}
