import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsCar, WheelMount } from '../physics/engine.ts';
import { wheelFrame } from '../../src/wheel-motion.ts';
import { wheelIslands } from './wheel-islands.ts';
import { addRaceDriver } from './driver.ts';

export const BMW_MODELS = [
  {
    id: 'm5',
    name: 'M5 Competition',
    chassis: 'F90 / SUPER SEDAN',
    power: '617',
    length: 4.98,
    roof: 1.35,
    yaw: 0,
    file: '',
    paint: /carpaint/i,
    wheel: /Wheel_/i,
  },
  {
    id: 'm4',
    name: 'M4 Competition',
    chassis: 'G82 / M PERFORMANCE',
    power: '503',
    length: 4.79,
    roof: 1.35,
    yaw: 0,
    file: 'bmw-m4-competition.glb',
    paint: /^(Mesheszx1Mtl|Meshesbody151Mtl|Mesheslivery1Mtl)$/,
    wheel: /^Meshesm8rim(?:001)?1Mtl$/,
  },
  {
    id: 'z4',
    name: 'Z4 GT3',
    chassis: 'E89 / ENDURANCE GT3',
    power: '515',
    length: 4.46,
    roof: 1.25,
    yaw: -Math.PI / 2,
    file: 'bmw-z4.glb',
    paint: /^Body1Mtl$/,
    wheel: /^(21Mtl|Meshpart[578]Mtl)$/,
  },
  {
    id: 'm3',
    name: 'M3 E36',
    chassis: 'E36 / TOURING LEGEND',
    power: '321',
    length: 4.44,
    roof: 1.15,
    yaw: 0,
    file: 'bmw-e36-m3.glb',
    paint: /^CarPaint$/,
    wheel: /Tire|Textures|SeconadryColor|MainColor/i,
  },
  {
    id: 'e30',
    name: 'M3 E30',
    chassis: '1986 / GROUP A ROOTS',
    power: '200',
    length: 4.35,
    roof: 1.18,
    yaw: 0,
    file: 'bmw-m3-e30.glb',
    paint: /^BMW_E30_M3_PAINT$/,
    wheel: /BMW_E30_M3_(RIM|TIRE)|Brake_Disc|Brembo_Calipers|Logo_Plane/,
  },
  {
    id: 'gtr',
    name: 'M3 GTR E46',
    chassis: '2001 / ALMS GT LEGEND',
    power: '444',
    length: 4.61,
    roof: 1.23,
    yaw: 0,
    file: 'bmw-m3-gtr-e46.glb',
    paint: /^CARSKIN_LOGO$/,
    wheel: /BRAKEDISC|_RIM$|RUBBER_TREAD|CALIPER/,
  },
] as const;
export type BmwModelId = (typeof BMW_MODELS)[number]['id'];
export function bmwChassis(id: BmwModelId, mounts: WheelMount[]) {
  return {
    length: BMW_MODELS.find((model) => model.id === id)!.length,
    halfWidth: Math.max(...mounts.map((mount) => Math.abs(mount.x))) + 0.12,
    roof: BMW_MODELS.find((model) => model.id === id)!.roof,
  };
}
export interface RaceModel {
  id: BmwModelId;
  root: THREE.Group;
  wheels: THREE.Object3D[];
  mounts: WheelMount[];
  exhaust: THREE.Vector3[];
  brake?: THREE.MeshStandardMaterial;
}

export function measureMounts(wheels: THREE.Object3D[]): WheelMount[] {
  return wheels.map((w) => ({
    x: w.position.x,
    y: w.position.y,
    z: w.position.z,
    radius: w.userData.rollingRadius || 0.35,
  }));
}

/** Normalize actual authored geometry, not a resized M5. Wheels retain their own measured axles. */
export async function loadBmwModel(id: Exclude<BmwModelId, 'm5'>): Promise<RaceModel> {
  const spec = BMW_MODELS.find((s) => s.id === id)!;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.loadAsync(`/cars/${spec.file}`);
  scene.rotation.y += spec.yaw;
  scene.updateMatrixWorld(true);
  const sources: THREE.Mesh[] = [];
  const sourceInstances = new Set<string>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material) || o.material.name === 'Scene')
      return;
    // Some authored exports repeat the same part at the same transform. Keep
    // distinct wheel instances, but avoid coplanar shells/lights flickering.
    const key = `${o.geometry.uuid}/${o.material.uuid}/${o.matrixWorld.elements.map((v) => v.toFixed(6)).join(',')}`;
    if (sourceInstances.has(key)) return;
    sourceInstances.add(key);
    sources.push(o);
  });
  const bounds = new THREE.Box3();
  sources.forEach((o) => bounds.union(new THREE.Box3().setFromObject(o)));
  const scale = spec.length / bounds.getSize(new THREE.Vector3()).z;
  const center = bounds.getCenter(new THREE.Vector3());
  const transform = new THREE.Matrix4().makeScale(scale, scale, scale);
  transform.setPosition(-center.x * scale, -bounds.min.y * scale - 0.15, -center.z * scale);
  const body = new THREE.Group();
  body.name = 'BodyShellAssembly';
  const root = new THREE.Group();
  root.name = `BMW_${id}`;
  root.add(body);
  const wheelGroups = Array.from({ length: 4 }, (_, i) => {
    const w = new THREE.Group();
    w.name = `Wheel_${i}`;
    root.add(w);
    return w;
  });
  const wheelBounds = wheelGroups.map(() => new THREE.Box3());
  const wheelClouds: THREE.Vector3[][] = [[], [], [], []];
  const discClouds: THREE.Vector3[][] = [[], [], [], []];
  const pieces: { geo: THREE.BufferGeometry; material: THREE.Material; wheel: number }[] = [];
  const materialCache = new Map<THREE.Material | string, THREE.Material>();
  let brake: THREE.MeshStandardMaterial | undefined;
  for (const mesh of sources) {
    const original = mesh.material as THREE.MeshStandardMaterial;
    // These two authored panels share the grille material, not the shell material.
    const panel = id === 'm4' && /^(Object_24|Object_30)$/.test(mesh.name);
    const grille = id === 'm4' && mesh.name === 'Object_9';
    const paint = spec.paint.test(original.name) || panel;
    const materialKey = panel ? 'm4-shared-panels' : grille ? 'm4-grille' : original;
    let material = materialCache.get(materialKey);
    if (!material) {
      material = paint
        ? new THREE.MeshPhysicalMaterial({
            color: 0xcdd1d3,
            map: id === 'm4' ? null : original.map,
            normalMap: id === 'm4' ? null : original.normalMap,
            roughness: 0.21,
            metalness: 0.42,
            clearcoat: 1,
            clearcoatRoughness: 0.085,
            envMapIntensity: 1.18,
          })
        : new THREE.MeshStandardMaterial().copy(original);
      const glazing =
        /glass|windows|headlight51/i.test(original.name) ||
        (id === 'gtr' && /^WINDSHIELD_/.test(original.name));
      if (glazing) {
        material = new THREE.MeshPhysicalMaterial({
          color: 0x18222b,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          roughness: 0.07,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.1,
        });
      }
      material.name = original.name;
      material.userData.racePaint = paint;
      if (material instanceof THREE.MeshStandardMaterial) {
        if (!paint && !glazing) material.envMapIntensity = 0.8;
        if (glazing) {
          material.color.set(0x18222b);
          material.transparent = true;
          material.opacity = 0.6;
          material.depthWrite = false;
          material.roughness = 0.07;
        }
        if (/taillight_top|RearLights|redlight1Mtl|^BRAKELIGHT_/i.test(original.name)) {
          material.emissive.set(0xe21718);
          material.emissiveIntensity = 0.65;
          brake = material;
        }
        if (/runningY|^Light$|HeadLights|led111|E30_M3_HEADLIGHT_REFLECTOR/i.test(original.name)) {
          material.emissive.set(0xc8e5ff);
          material.emissiveIntensity = id === 'm4' ? 8.5 : 2.1;
        }
        if (id === 'm4' && !paint) {
          if (/headlight51/.test(original.name)) {
            material.opacity = 0.32;
            material.envMapIntensity = 0.52;
          } else if (/m8rim001/.test(original.name)) {
            material.color.set(0x17191c);
            material.roughness = 0.88;
          } else if (/m8rim1Mtl/.test(original.name)) {
            material.color.set(0x616772);
            material.metalness = 0.88;
            material.roughness = 0.24;
          } else if (/Caliper/.test(original.name)) {
            material.color.set(0xb51b20);
            material.metalness = 0.35;
            material.roughness = 0.4;
          } else if (grille || /piggrill/.test(original.name)) {
            material.color.set(0x15181d);
            material.metalness = 0.35;
            material.roughness = 0.35;
          } else if (!material.transparent) {
            material.roughness = Math.max(0.3, material.roughness);
          }
        }
      }
      materialCache.set(materialKey, material);
    }
    // Remove hidden engine/suspension internals before batching; preserve cabin silhouettes.
    if (
      id === 'm4' &&
      /driveshaft|halfshaft|subframe|swaybar|lowerarm|steeringbox|fueltank|enginebay|_engine_/i.test(
        mesh.name,
      )
    )
      continue;
    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(geo.attributes))
      if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    // Mesh quantization uses integer buffers. Decode before baking transforms or merging.
    for (const name of ['position', 'normal', 'uv']) {
      const attribute = geo.getAttribute(name);
      if (!attribute) continue;
      const values = new Float32Array(attribute.count * attribute.itemSize);
      for (let i = 0; i < attribute.count; i++)
        for (let k = 0; k < attribute.itemSize; k++)
          values[i * attribute.itemSize + k] = attribute.getComponent(i, k);
      geo.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
    }
    const bakedMatrix = new THREE.Matrix4().multiplyMatrices(transform, mesh.matrixWorld);
    geo.applyMatrix4(bakedMatrix);
    // Baking a mirrored glTF node removes the renderer's negative-determinant cull flip.
    if (bakedMatrix.determinant() < 0) {
      for (const attribute of Object.values(geo.attributes)) {
        for (let i = 0; i < attribute.count; i += 3)
          for (let k = 0; k < attribute.itemSize; k++) {
            const a = (i + 1) * attribute.itemSize + k,
              b = (i + 2) * attribute.itemSize + k;
            const value = attribute.array[a];
            attribute.array[a] = attribute.array[b];
            attribute.array[b] = value;
          }
      }
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv)
      geo.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2),
      );
    if (id === 'e30' && /E30_M3_TAILLIGHT_REFLECTOR/.test(original.name)) {
      // The source uses a 10x white emitter for rear lamps and front indicators
      // together. Separate them so braking lights red at the back, not the nose.
      const front = material as THREE.MeshStandardMaterial;
      front.emissive.set(0xff8529);
      front.emissiveIntensity = 0.25;
      const rear = front.clone();
      rear.name = 'E30_RearBrakeLights';
      rear.emissive.set(0xe21718);
      rear.emissiveIntensity = 0.65;
      brake = rear;
      const position = geo.getAttribute('position');
      const groups: number[][] = [[], []];
      for (let i = 0; i < position.count; i += 3) {
        const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
        groups[z < -1 ? 1 : 0].push(i, i + 1, i + 2);
      }
      groups.forEach((indices, side) => {
        if (!indices.length) return;
        geo.setIndex(indices);
        pieces.push({ geo: geo.toNonIndexed(), material: side ? rear : front, wheel: -1 });
      });
      geo.dispose();
      continue;
    }
    const wheel = spec.wheel.test(original.name);
    const islands =
      !wheel && id === 'z4' && /Chassis1Mtl|Miscellaneous1Mtl/.test(original.name)
        ? wheelIslands(geo)
        : undefined;
    if (!wheel && !islands?.some((slot) => slot >= 0)) {
      pieces.push({ geo, material, wheel: -1 });
      continue;
    }
    const pos = geo.getAttribute('position');
    const indices: number[][] = [[], [], [], [], []];
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const slot = wheel
        ? (z > 0 ? 0 : 2) + (x > 0 ? 1 : 0)
        : islands![i / 3] < 0
          ? 4
          : islands![i / 3];
      for (let k = 0; k < 3; k++) {
        indices[slot].push(i + k);
        p.fromBufferAttribute(pos, i + k);
        if (slot === 4) continue;
        wheelBounds[slot].expandByPoint(p);
        wheelClouds[slot].push(p.clone());
        if (/amdb11_brake\.|Textures|Meshpart7|Brake_Disc|BRAKEDISC/i.test(original.name))
          discClouds[slot].push(p.clone());
      }
    }
    indices.forEach((list, slot) => {
      if (!list.length) return;
      const part = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const a = geo.getAttribute(name),
          values = new Float32Array(list.length * a.itemSize);
        list.forEach((index, j) => {
          for (let k = 0; k < a.itemSize; k++)
            values[j * a.itemSize + k] = a.getComponent(index, k);
        });
        part.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize));
      }
      pieces.push({ geo: part, material: material!, wheel: slot === 4 ? -1 : slot });
    });
    geo.dispose();
  }
  const frames = wheelClouds.map((points, i) => wheelFrame(points, discClouds[i]));
  const centers = frames.map((frame) => frame.center);
  // The E30 was posed with its front wheels turned. Bake that display steer
  // out of the geometry; gameplay steering starts straight and keeps camber.
  const restRotations = frames.map((frame, i) =>
    new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      id === 'e30' && i < 2 ? Math.atan2(frame.axis.z, frame.axis.x) : 0,
    ),
  );
  wheelGroups.forEach((w, i) => {
    if (wheelBounds[i].isEmpty()) throw new Error(`Missing physical wheel ${i} in ${id}`);
    w.position.copy(centers[i]);
    w.userData.rollingRadius = frames[i].radius;
    w.userData.rollAxis = frames[i].axis.clone().applyQuaternion(restRotations[i]).toArray();
  });
  const buckets = new Map<
    string,
    { material: THREE.Material; wheel: number; geometries: THREE.BufferGeometry[] }
  >();
  pieces.forEach(({ geo, material, wheel }) => {
    if (wheel >= 0)
      geo
        .translate(-centers[wheel].x, -centers[wheel].y, -centers[wheel].z)
        .applyQuaternion(restRotations[wheel]);
    const key = `${material.uuid}/${wheel}`;
    if (!buckets.has(key)) buckets.set(key, { material, wheel, geometries: [] });
    buckets.get(key)!.geometries.push(geo);
  });
  buckets.forEach(({ material, wheel, geometries }) => {
    const geometry = mergeGeometries(geometries)!;
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    // The shell and wheels cover the car's shadow silhouette. Cabin/glass,
    // badges and engine details need no second draw in the shadow pass.
    mesh.castShadow = wheel >= 0 || material.userData.racePaint === true;
    mesh.name = `RaceBatch_${material.name}`;
    (wheel < 0 ? body : wheelGroups[wheel]).add(mesh);
    geometries.forEach((g) => g.dispose());
  });
  addRaceDriver(root, id === 'z4');
  root.getObjectByName('RaceDriver')?.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = false;
  });
  root.userData.modelId = id;
  return {
    id,
    root,
    wheels: wheelGroups,
    mounts: measureMounts(wheelGroups),
    exhaust: [
      new THREE.Vector3(-0.55, 0.1, -spec.length / 2 + 0.08),
      new THREE.Vector3(0.55, 0.1, -spec.length / 2 + 0.08),
    ],
    brake,
  };
}

export function cloneRaceModel(source: RaceModel, color?: string): RaceModel {
  const root = source.root.clone(true);
  const cache = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Light) o.visible = false;
    if (!(o instanceof THREE.Mesh)) return;
    const clone = (m: THREE.Material) => {
      if (!cache.has(m)) {
        const copy = m.clone();
        if (
          copy instanceof THREE.MeshPhysicalMaterial &&
          !copy.transparent &&
          copy.clearcoat > 0 &&
          copy.userData.racePaint !== false &&
          color
        ) {
          copy.color.set(color);
          copy.onBeforeCompile = () => {};
        }
        cache.set(m, copy);
      }
      return cache.get(m)!;
    };
    o.material = Array.isArray(o.material) ? o.material.map(clone) : clone(o.material);
  });
  const wheels = source.wheels.map((w) => root.getObjectByName(w.name)!);
  return {
    ...source,
    root,
    wheels,
    mounts: measureMounts(wheels),
    brake: source.brake ? (cache.get(source.brake) as THREE.MeshStandardMaterial) : undefined,
  };
}

export function configureChassis(
  physical: PhysicsCar,
  id: BmwModelId,
  mounts: RaceModel['mounts'],
) {
  physical.powertrain.model = id;
  const shape = bmwChassis(id, mounts);
  physical.configureBody(shape.length, shape.halfWidth, shape.roof);
}
