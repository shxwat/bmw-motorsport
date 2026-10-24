import * as THREE from 'three';
interface Panel {
  mesh: THREE.Mesh;
  original: Float32Array;
  normals: Float32Array;
  colors: THREE.BufferAttribute;
}
/** Per-car cloned panels. Impact-local vertex deformation is capped relative to the rest mesh. */
export function createDamageRig(root: THREE.Object3D) {
  const panels: Panel[] = [];
  const glass: {
    strength: { value: number };
    point: { value: THREE.Vector3 };
    side: { value: number };
  }[] = [];
  const body = root.getObjectByName('BodyShellAssembly');
  body?.traverse((obj) => {
    if (
      !(obj instanceof THREE.Mesh) ||
      Array.isArray(obj.material) ||
      !(obj.material instanceof THREE.MeshStandardMaterial)
    )
      return;
    if (obj.material.transparent && obj.material instanceof THREE.MeshPhysicalMaterial) {
      const strength = { value: 0 },
        point = { value: new THREE.Vector3() },
        side = { value: 0 };
      glass.push({ strength, point, side });
      const originalCompile = obj.material.onBeforeCompile.bind(obj.material),
        key = obj.material.customProgramCacheKey.bind(obj.material);
      obj.material.onBeforeCompile = (shader, renderer) => {
        originalCompile(shader, renderer);
        shader.uniforms.uCrackStrength = strength;
        shader.uniforms.uCrackPoint = point;
        shader.uniforms.uCrackSide = side;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vCrackPosition;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrackPosition=position;');
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vCrackPosition;uniform float uCrackStrength;uniform vec3 uCrackPoint;uniform float uCrackSide;',
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
     if(uCrackStrength>0.){
     vec2 crackDelta=mix(vCrackPosition.xy-uCrackPoint.xy,vec2(vCrackPosition.z-uCrackPoint.z,vCrackPosition.y-uCrackPoint.y),uCrackSide);
     float crackRadius=length(crackDelta);float crackAngle=atan(crackDelta.y,crackDelta.x);
     float crackRays=pow(max(0.,cos(crackAngle*11.+sin(crackAngle*3.)*.7+crackRadius*8.)),90.);
     float crackRings=pow(max(0.,cos(crackRadius*85.+sin(crackAngle*7.)*.8)),65.)*.45;
     float crackMask=1.-smoothstep(.05,.75,crackRadius);float crackPlane=mix(abs(vCrackPosition.z-uCrackPoint.z),abs(vCrackPosition.x-uCrackPoint.x),uCrackSide);
     float cracks=max(crackRays,crackRings)*crackMask*(1.-smoothstep(.5,.8,crackPlane))*uCrackStrength;
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.82,.85),cracks*.85);diffuseColor.a=max(diffuseColor.a,cracks*.7);
     }
    `,
        );
      };
      obj.material.customProgramCacheKey = () => key() + '-impact-glass-v1';
      obj.material.needsUpdate = true;
      return;
    }
    if (obj.material.transparent) return;
    if (obj.material instanceof THREE.MeshPhysicalMaterial && obj.material.clearcoat > 0) {
      obj.geometry = obj.geometry.clone();
      const position = obj.geometry.getAttribute('position'),
        normal = obj.geometry.getAttribute('normal');
      const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3);
      obj.geometry.setAttribute('color', colors);
      obj.material.vertexColors = true;
      obj.material.needsUpdate = true;
      panels.push({
        mesh: obj,
        original: new Float32Array(position.array),
        normals: new Float32Array(normal.array),
        colors,
      });
    }
  });
  const point = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    v = new THREE.Vector3(),
    inverse = new THREE.Matrix4();
  return {
    hit(worldPoint: THREE.Vector3, inward: THREE.Vector3, speed: number) {
      if (speed < 3) return;
      root.updateWorldMatrix(true, true);
      if (speed > 16) {
        const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
        const p = worldPoint.clone().applyMatrix4(rootInverse),
          d = inward.clone().transformDirection(rootInverse);
        for (const pane of glass) {
          pane.strength.value = Math.min(1, pane.strength.value + speed / 60);
          pane.side.value = Math.abs(d.x) > Math.abs(d.z) ? 1 : 0;
          pane.point.value.set(
            THREE.MathUtils.clamp(p.x, -0.9, 0.9),
            THREE.MathUtils.clamp(p.y + 0.35, 0.8, 1.15),
            THREE.MathUtils.clamp(p.z, -1.2, 1.2),
          );
        }
      }
      const radius = Math.min(1.65, 0.85 + speed * 0.02),
        depth = Math.min(0.25, 0.025 + speed * 0.0055);
      for (const panel of panels) {
        const { mesh, original, colors } = panel;
        inverse.copy(mesh.matrixWorld).invert();
        point.copy(worldPoint).applyMatrix4(inverse);
        direction.copy(inward).transformDirection(inverse);
        const pos = mesh.geometry.getAttribute('position');
        let changed = false;
        for (let i = 0; i < pos.count; i++) {
          const k = i * 3,
            dx = original[k] - point.x,
            dy = (original[k + 1] - point.y) * 0.65,
            dz = original[k + 2] - point.z;
          const distance = Math.hypot(dx, dy, dz);
          if (distance >= radius) continue;
          const weight = Math.pow(1 - distance / radius, 2);
          v.fromBufferAttribute(pos, i).addScaledVector(direction, depth * weight);
          const ox = v.x - original[k],
            oy = v.y - original[k + 1],
            oz = v.z - original[k + 2],
            length = Math.hypot(ox, oy, oz),
            limit = 0.32;
          if (length > limit)
            v.set(
              original[k] + (ox / length) * limit,
              original[k + 1] + (oy / length) * limit,
              original[k + 2] + (oz / length) * limit,
            );
          pos.setXYZ(i, v.x, v.y, v.z);
          const scratch =
            Math.sin(original[k] * 79 + original[k + 1] * 121 + original[k + 2] * 19) > 0.3;
          const shade = 1 - weight * (scratch ? 0.78 : 0.25);
          colors.setXYZ(
            i,
            Math.min(colors.getX(i), shade),
            Math.min(colors.getY(i), shade * 0.99),
            Math.min(colors.getZ(i), shade * 0.97),
          );
          changed = true;
        }
        if (changed) {
          pos.needsUpdate = true;
          colors.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
          const normal = mesh.geometry.getAttribute('normal');
          for (let i = 0; i < pos.count; i++) {
            const k = i * 3;
            if (
              Math.hypot(
                pos.getX(i) - original[k],
                pos.getY(i) - original[k + 1],
                pos.getZ(i) - original[k + 2],
              ) < 1e-6
            )
              normal.setXYZ(i, panel.normals[k], panel.normals[k + 1], panel.normals[k + 2]);
          }
          normal.needsUpdate = true;
          mesh.geometry.computeBoundingSphere();
        }
      }
    },
    reset() {
      glass.forEach((p) => (p.strength.value = 0));
      for (const panel of panels) {
        (panel.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).copyArray(
          panel.original,
        );
        panel.mesh.geometry.getAttribute('position').needsUpdate = true;
        (panel.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute).copyArray(
          panel.normals,
        );
        panel.mesh.geometry.getAttribute('normal').needsUpdate = true;
        panel.colors.array.fill(1);
        panel.colors.needsUpdate = true;
        panel.mesh.geometry.computeBoundingSphere();
      }
    },
  };
}
