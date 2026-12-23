import * as THREE from 'three';
import { wheelFrame } from './wheel-motion.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  createMetallicFlakeNormalMap,
  createOrangePeelNormalMap,
  createTireTreadBumpMap,
  createBmwRoundelTexture,
  createLampGlowTexture,
} from './m5-textures.ts';
import {
  installRimGlow,
  createBeamCone,
  createLiveryUniforms,
  installLiveryShader,
  configureLiveryAxes,
} from './m5-shaders.ts';
import {
  meshCentroidWorld,
  nearestWheelKey,
  findWheelCenters,
  splitMeshByWheel,
  findLampAnchors,
  findExhaustTips,
  WHEEL_KEYS,
  type WheelKey,
} from './m5-geometry.ts';

/** BMW Individual / M factory finishes offered in the UI. */
export type PaintPreset =
  | 'alpinewhite'
  | 'sapphireblack'
  | 'brooklyngrey'
  | 'isleofman'
  | 'marinabayblue'
  | 'tanzaniteblue'
  | 'torontored'
  | 'doningtongrey'
  | 'motegired'
  | 'snapperrocks';

/** M Motorsport graphic placements. */
export type LiveryPrint = 'none' | 'hood' | 'roof' | 'blade' | 'tricolor';

export const LIVERY_MODES: Record<LiveryPrint, number> = {
  none: 0,
  hood: 1,
  roof: 2,
  blade: 3,
  tricolor: 4,
};

export type ProceduralModelOptions = {
  castShadow?: boolean;
  receiveShadow?: boolean;
  preset?: PaintPreset;
};

export type SubAssemblyTransform = {
  obj: THREE.Object3D;
  homePos: THREE.Vector3;
  explodePos: THREE.Vector3;
  homeRot: THREE.Euler;
  explodeRot: THREE.Euler;
};

export type ProceduralModelRuntime = {
  parts: {
    wheels?: THREE.Object3D[];
    rearWheels?: THREE.Object3D[];
    headlights?: THREE.SpotLight[];
    headlightMeshes?: THREE.Mesh[];
    headlightBeams?: THREE.Mesh[];
    headlightGlows?: THREE.Sprite[];
    /**
     * Drives the neon outline glow on the head/tail lamp silhouettes —
     * `amount` is the brightness ramp, `color` the tint (headlight tint
     * follows the selected paint finish).
     */
    headlightRim?: { amount: { value: number }; color: { value: THREE.Color } };
    taillightRim?: { amount: { value: number }; color: { value: THREE.Color } };
    taillightMaterial?: THREE.MeshStandardMaterial;
    exhaustPoints?: THREE.Vector3[];
    exhaustDirection?: THREE.Vector3;
    rearWheelPoints?: THREE.Vector3[];
  };
  subAssemblies: Record<string, SubAssemblyTransform>;
  setPreset: (preset: PaintPreset) => void;
  setLivery: (print: LiveryPrint) => void;
  setLiveryColor: (hex: number) => void;
  onReady: (cb: () => void) => void;
};

export function createM5BossModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CarStudioRoot';

  const shadowCast = options.castShadow ?? true;
  const shadowReceive = options.receiveShadow ?? false;

  const flakeMap = createMetallicFlakeNormalMap();
  const orangePeelMap = createOrangePeelNormalMap();
  const tireBumpMap = createTireTreadBumpMap();

  const preset = options.preset ?? 'alpinewhite';
  // `accent` tints the headlight outline. Each is picked to contrast with its
  // own paint rather than blend into it — a blue outline vanishes on a blue
  // car, so blues get warm/magenta accents, reds get cool ones, and the
  // neutrals get the most saturated colours since anything reads on them.
  const paintColors: Record<PaintPreset, { body: number; name: string; accent: number }> = {
    alpinewhite: { body: 0xf1f3ef, name: 'Alpine White', accent: 0x8b3dff },
    sapphireblack: { body: 0x0c0f14, name: 'Sapphire Black Metallic', accent: 0xff1f2e },
    brooklyngrey: { body: 0x6d6f6c, name: 'Brooklyn Grey Metallic', accent: 0x35d6ff },
    isleofman: { body: 0x0b3d2e, name: 'Isle of Man Green Metallic', accent: 0xffb01f },
    marinabayblue: { body: 0x001d4a, name: 'Marina Bay Blue Metallic', accent: 0xff2fa8 },
    tanzaniteblue: { body: 0x0a1128, name: 'Tanzanite Blue II Metallic', accent: 0xffc23d },
    torontored: { body: 0x7a0914, name: 'Toronto Red Metallic', accent: 0x25e0ff },
    doningtongrey: { body: 0x4a4d4f, name: 'Donington Grey Metallic', accent: 0xff7a1f },
    motegired: { body: 0x6a1215, name: 'Motegi Red Metallic', accent: 0xbfe6ff },
    snapperrocks: { body: 0x004c5e, name: 'Snapper Rocks Blue Metallic', accent: 0xff3d7a },
  };
  const currentPaint = paintColors[preset].body;

  const matBodyPaint = new THREE.MeshPhysicalMaterial({
    color: currentPaint,
    roughness: 0.35,
    metalness: 0.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    clearcoatNormalMap: orangePeelMap,
    clearcoatNormalScale: new THREE.Vector2(0.04, 0.04),
    normalMap: flakeMap,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: 2.2,
  });

  const liveryUniforms = createLiveryUniforms();
  installLiveryShader(matBodyPaint, liveryUniforms);

  const matTire = new THREE.MeshStandardMaterial({
    color: 0x121417,
    roughness: 0.94,
    metalness: 0.0,
    bumpMap: tireBumpMap,
    bumpScale: 0.02,
    envMapIntensity: 0.35,
  });

  const matRim = new THREE.MeshStandardMaterial({
    color: 0x3a3d42,
    roughness: 0.22,
    metalness: 0.95,
    envMapIntensity: 1.6,
  });

  matRim.name = 'M5_Rim';
  const matBrakeDisk = new THREE.MeshStandardMaterial({
    color: 0x5a5a5a,
    roughness: 0.5,
    metalness: 0.8,
    envMapIntensity: 1.0,
  });

  // M Competition calipers: gloss red, an M-specific detail.
  const matBrakeCaliper = new THREE.MeshStandardMaterial({
    color: 0xb3101c,
    roughness: 0.35,
    metalness: 0.2,
    envMapIntensity: 0.9,
  });

  // Plain alpha-blended glass rather than physical `transmission`: this asset
  // has ~2.5x the mesh count of a hand-optimized export, and transmission
  // re-renders the opaque scene into an offscreen buffer per transmissive
  // material every frame — on a scene this heavy that alone was costing
  // most of the frame budget (FPS measured under 5 with it enabled).
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.0,
    metalness: 0.1,
    transparent: true,
    opacity: 0.25,
    ior: 1.52,
    envMapIntensity: 2.5,
    // The headlight cover is part of this shared glass mesh. With depth
    // writing on it, the lit corona geometry *behind* the cover failed the
    // depth test and was discarded entirely — the headlight signature was
    // being modelled and lit correctly the whole time, just never drawn.
    // Transparent surfaces shouldn't write depth anyway.
    depthWrite: false,
  });

  const matGrille = new THREE.MeshStandardMaterial({
    color: 0x0c0d10,
    roughness: 0.55,
    metalness: 0.5,
    envMapIntensity: 0.8,
  });

  // Shadowline trim: gloss black surrounds, mirrors and badges on M Competition cars.
  const matChromeTrim = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.18,
    metalness: 0.9,
    envMapIntensity: 1.6,
  });

  // The roundel gets the real quartered badge (see createBmwRoundelTexture).
  // It was previously falling through to the dark default trim — the mesh is
  // named "bmwlogo", which the badge rule's "logo_bmw" check never matched —
  // leaving it invisible on dark paint.
  //
  // Metalness stays low: at 1.0 a metal surface takes its colour almost
  // entirely from reflections, which crushed the blue/white quadrants to
  // near-black. This is a painted badge under lacquer, not raw metal.
  const matRoundel = new THREE.MeshStandardMaterial({
    map: createBmwRoundelTexture(),
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.15,
    envMapIntensity: 1.3,
  });

  // The lit LED signature strip. Emissive is a pure saturated red rather
  // than the orange-leaning tone this had: at the intensities it now runs at
  // an orange emissive tone-maps toward white and stops reading as a tail
  // light at all.
  // toneMapped is off deliberately. ACES rolls bright saturated colour off
  // toward white, so a red emissive driven hard came out orange/tan — not a
  // tail light colour at all. Bypassing tone mapping keeps it a clean red no
  // matter how hard it's driven. (Same trap the blue corona hit earlier.)
  const matTaillightRed = new THREE.MeshPhysicalMaterial({
    color: 0x4d0104,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: 0xe00512,
    emissiveIntensity: 1.6,
    envMapIntensity: 1.0,
    toneMapped: false,
  });

  matTaillightRed.userData.racePaint = false;
  // Tinted outer tail lens — the LED bars behind it supply the glow.
  // Tail lamp is built in layers, and they must NOT all be lit the same way —
  // giving every layer one bright red material is what rendered the whole
  // lamp as a flat red blob with no signature. Measured off the geometry:
  // "redg" and "rearligh3" have near-identical extents (a double-wall lens:
  // outer cover + inner lens surface), "reartail" sits inset behind them,
  // and "reargfs" is a thin 0.088-tall band across the full lamp width —
  // that strip is the LED signature.
  //
  // Both lens layers stay translucent with depthWrite off, so the lit strip
  // behind them isn't depth-culled — the same thing that was hiding the
  // headlight corona.
  const matTailLensCover = new THREE.MeshPhysicalMaterial({
    color: 0x3d0407,
    roughness: 0.1,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    emissive: 0x2a0104,
    emissiveIntensity: 0.12,
    envMapIntensity: 1.8,
  });

  // Inner lens surface — darker still, so the strip reads against it.
  const matTailInnerLens = new THREE.MeshPhysicalMaterial({
    color: 0x2a0205,
    roughness: 0.14,
    metalness: 0.0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    emissive: 0x1e0103,
    emissiveIntensity: 0.1,
    envMapIntensity: 1.2,
  });

  // Housing behind the lens: near-black, purely a backdrop.
  const matTailHousing = new THREE.MeshStandardMaterial({
    color: 0x120206,
    roughness: 0.5,
    metalness: 0.2,
    envMapIntensity: 0.5,
  });

  const matBlinkerAmber = new THREE.MeshStandardMaterial({
    color: 0x7a4400,
    roughness: 0.2,
    metalness: 0.1,
    emissive: 0xff9500,
    emissiveIntensity: 0.25,
    envMapIntensity: 1.2,
  });

  // This mesh is the whole housing interior — reflectors, bezels and the
  // corona bands all share it. So it stays a neutral lit reflector: tinting
  // the *material* blue turned the entire housing into a blue blob, when on
  // the real car only the corona bands themselves read blue. The blue is
  // supplied by the rim term below, which is confined to silhouette edges.
  // Deliberately dark: a real lit headlight is a dark housing with a bright
  // signature in it. A near-white housing (what this was) blows out to white
  // and swallows the accent colour entirely, so the accent has nothing to
  // read against.
  const matLightEmissive = new THREE.MeshPhysicalMaterial({
    color: 0x2b313a,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.96,
    emissive: 0x5d6b7d,
    emissiveIntensity: 0.05,
    envMapIntensity: 1.5,
  });

  // Neon edge glow on each lamp's own silhouette — BMW blue at the front,
  // red at the rear — ramped at runtime with the light state. Being a
  // Fresnel term it only brightens edges, so it reads as an outline rather
  // than flooding the housing.
  // Headlight outline is tinted per paint finish (see paintColors.accent);
  // the tail outline stays red, as it would be on any real car.
  const headlightRim = installRimGlow(
    matLightEmissive,
    new THREE.Color(paintColors[preset].accent),
    9.0,
  );
  const taillightRim = installRimGlow(matTaillightRed, new THREE.Color(0xff2128), 2.6);

  const matLeather = new THREE.MeshStandardMaterial({
    color: 0x17181c,
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.6,
  });

  const matInteriorTrim = new THREE.MeshStandardMaterial({
    color: 0x101215,
    roughness: 0.6,
    metalness: 0.2,
    envMapIntensity: 0.8,
  });

  const matDefaultTrim = new THREE.MeshStandardMaterial({
    color: 0x1b1c1f,
    roughness: 0.75,
    metalness: 0.15,
    envMapIntensity: 0.7,
  });

  const subAssemblies: Record<string, SubAssemblyTransform> = {};
  const parts: ProceduralModelRuntime['parts'] = {
    wheels: [],
    rearWheels: [],
    headlights: [],
    headlightMeshes: [],
    headlightBeams: [],
    headlightGlows: [],
    headlightRim,
    taillightRim,
    taillightMaterial: matTaillightRed,
    exhaustPoints: [],
    exhaustDirection: new THREE.Vector3(0, 0, 1),
    rearWheelPoints: [],
  };

  const readyCallbacks: Array<() => void> = [];
  let isReady = false;

  const bodyAssemblyGroup = new THREE.Group();
  bodyAssemblyGroup.name = 'BodyShellAssembly';
  const wheelsAssemblyGroup = new THREE.Group();
  wheelsAssemblyGroup.name = 'WheelsAssembly';
  root.add(bodyAssemblyGroup, wheelsAssemblyGroup);

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);

  loader.load('/car.glb', (gltf) => {
    const modelScene = gltf.scene;

    // The source export bundles a small unrelated prop under this name, and a
    // dashboard gauge-needle mesh carries a degenerate stray vertex far outside
    // the car's real extent — both would corrupt bbox-based autoscale below.
    // "Rim_Blurred" is a fake motion-blur decal plane meant to sell spin on a
    // *static* wheel; with real per-wheel rotation it's not just redundant, its
    // geometry sits far enough from the rim cluster to get swept into the
    // nearest-wheel split and render as a stray fragment below the car.
    modelScene.traverse((child) => {
      const n = child.name.toLowerCase();
      if (n.includes('object_35') || n.includes('gauge_emissive') || n.includes('blurred')) {
        child.visible = false;
      }
    });

    modelScene.updateMatrixWorld(true);

    // Collect classifiable meshes in one pass; wheel/lamp/exhaust anchors need
    // a second pass once every candidate mesh has been seen.
    const tireMeshes: THREE.Mesh[] = [];
    const rimMeshes: THREE.Mesh[] = [];
    const brakeDiskMeshes: THREE.Mesh[] = [];
    const brakeCaliperMeshes: THREE.Mesh[] = [];
    // Broader net for the exhaust-tip search below: the tip geometry turned
    // out to live inside an unlabelled bumper/diffuser mesh that doesn't match
    // any name-based trim rule, so tip-finding scans every exterior mesh and
    // relies on its own position+normal filter rather than a curated list.
    const exteriorMeshes: THREE.Mesh[] = [];
    let lightEmissiveMesh: THREE.Mesh | null = null;
    let blinkerFrontMesh: THREE.Mesh | null = null;
    let tailRefMesh: THREE.Mesh | null = null;
    let primaryBodyMesh: THREE.Mesh | null = null;

    modelScene.traverse((child) => {
      if (!child.visible || !(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      mesh.castShadow = shadowCast;
      mesh.receiveShadow = shadowReceive;

      const nodeName = mesh.name.toLowerCase();

      // Must precede the trim check below: "...CarbonA_Max" contains "carpaint"
      // as a raw substring ("m_CARPAINT_trim_CARBONA_max"), so trim would
      // otherwise never be reachable — trim is excluded explicitly here instead.
      if (
        (nodeName.includes('carpaint') && !nodeName.includes('trim')) ||
        nodeName.includes('ext_body')
      ) {
        mesh.material = matBodyPaint;
        if (nodeName.includes('carpaint') && !primaryBodyMesh) primaryBodyMesh = mesh;
      } else if (nodeName.includes('tyre') || nodeName.includes('tire')) {
        tireMeshes.push(mesh);
        mesh.visible = false; // replaced by split per-wheel geometry once measured
      } else if (nodeName.includes('rim') && !nodeName.includes('trim')) {
        // "trim" contains "rim" as a raw substring — without this exclusion,
        // the (much larger) "CarPaint_Trim_CarbonA_Max" body panel mesh got
        // swept into the wheel-rim group and split across all four wheel
        // pivots by nearest-centre, ballooning each wheel's bounding box
        // far past the tire's own extent and wrecking the rotation pivot.
        rimMeshes.push(mesh);
        mesh.visible = false;
      } else if (nodeName.includes('brake_disk') || nodeName.includes('brakedisk')) {
        mesh.material = matBrakeDisk;
        brakeDiskMeshes.push(mesh);
        mesh.visible = false;
      } else if (nodeName.includes('brake_caliper') || nodeName.includes('brakecaliper')) {
        mesh.material = matBrakeCaliper;
        brakeCaliperMeshes.push(mesh);
        mesh.visible = false;
      } else if (
        nodeName.includes('reargfs') ||
        nodeName.includes('rearred') ||
        nodeName.includes('redplas')
      ) {
        // The lit LED signature strip — the only tail layer that gets the
        // bright, brake-ramped material.
        mesh.material = matTaillightRed;
        if (!tailRefMesh) tailRefMesh = mesh;
      } else if (nodeName.includes('redg')) {
        mesh.material = matTailLensCover; // outer lens cover
      } else if (nodeName.includes('rearligh')) {
        mesh.material = matTailInnerLens; // inner lens surface
      } else if (nodeName.includes('reartail')) {
        mesh.material = matTailHousing; // housing behind the lens
      } else if (nodeName.includes('glass')) {
        mesh.material = matGlass;
      } else if (nodeName.includes('grille') || nodeName.includes('_gr2_')) {
        // "gr2" is an unlabelled secondary vent/grille insert (vertical vanes,
        // low, ahead of the front axle) — its only material is a generic
        // "material_10", so it fell through to the dark default trim and read
        // as a disconnected floating panel with no surrounding grille to blend into.
        mesh.material = matGrille;
      } else if (nodeName.includes('blinkerfront')) {
        mesh.material = matBlinkerAmber;
        blinkerFrontMesh = mesh;
      } else if (nodeName.includes('lightemissivea') || nodeName.includes('lightemissive')) {
        // This mesh already contains the corona ring geometry inside each
        // housing — the rings were modelled, they just weren't lit. So the
        // signature comes from driving this material's emissive, not from
        // overlaying invented ring shapes in front of the lens.
        mesh.material = matLightEmissive;
        lightEmissiveMesh = mesh;
        parts.headlightMeshes?.push(mesh);
      } else if (nodeName.includes('bmwlogo') || nodeName.includes('logo_bmw')) {
        mesh.material = matRoundel;
      } else if (
        nodeName.includes('carbona_max') ||
        nodeName.includes('mirror') ||
        nodeName.includes('badge')
      ) {
        mesh.material = matChromeTrim;
      } else if (nodeName.includes('steer')) {
        // The rim is leather, the column trim is dark chrome.
        mesh.material = nodeName.includes('chrome') ? matChromeTrim : matLeather;
      } else if (
        nodeName.includes('leather') ||
        nodeName.includes('int_alc') ||
        nodeName.includes('int_seat') ||
        nodeName.includes('stiches')
      ) {
        mesh.material = matLeather;
      } else if (nodeName.includes('int_') || nodeName.includes('interior')) {
        mesh.material = matInteriorTrim;
      } else {
        mesh.material = matDefaultTrim;
      }

      const isInteriorOrGlass =
        nodeName.includes('glass') ||
        nodeName.includes('leather') ||
        nodeName.includes('int_') ||
        nodeName.includes('interior');
      if (mesh.visible && !isInteriorOrGlass) exteriorMeshes.push(mesh);
    });

    bodyAssemblyGroup.add(modelScene);
    root.updateMatrixWorld(true);

    // ---- Autoscale off the body shell, not the whole scene ----------------
    // A whole-scene bbox would be corrupted by the stray dashboard-gauge vertex
    // hidden above; the primary Carpaint body mesh is a reliable stand-in for
    // the car's true extent.
    const scaleRefMesh = primaryBodyMesh ?? modelScene;
    const rawBBox = new THREE.Box3().setFromObject(scaleRefMesh as THREE.Object3D);
    const rawCenter = rawBBox.getCenter(new THREE.Vector3());
    const rawSize = rawBBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z) || 1;
    const targetLength = 4.97; // F90 M5 Competition production length, metres
    const scaleFactor = targetLength / maxDim;

    modelScene.scale.set(scaleFactor, scaleFactor, scaleFactor);
    modelScene.position.set(
      -rawCenter.x * scaleFactor,
      -rawBBox.min.y * scaleFactor,
      -rawCenter.z * scaleFactor,
    );
    root.updateMatrixWorld(true);

    const bodyWorldBox = new THREE.Box3().setFromObject(scaleRefMesh as THREE.Object3D);
    const centerX = (bodyWorldBox.min.x + bodyWorldBox.max.x) / 2;

    const frontZ = blinkerFrontMesh ? meshCentroidWorld(blinkerFrontMesh).z : bodyWorldBox.min.z;
    const rearZ = tailRefMesh ? meshCentroidWorld(tailRefMesh).z : bodyWorldBox.max.z;

    // ---- Split merged tire/rim/brake meshes into four rotatable wheel pivots ----
    if (tireMeshes.length) {
      const centers = findWheelCenters(tireMeshes[0], centerX, rearZ);
      const pointBuckets = (meshes: THREE.Mesh[]) => {
        const buckets: THREE.Vector3[][] = WHEEL_KEYS.map(() => []);
        for (const mesh of meshes) {
          const pos = mesh.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            const p = new THREE.Vector3()
              .fromBufferAttribute(pos, i)
              .applyMatrix4(mesh.matrixWorld);
            buckets[nearestWheelKey(p, centers)].push(p);
          }
        }
        return buckets;
      };
      const tyrePoints = pointBuckets(tireMeshes),
        discPoints = pointBuckets(brakeDiskMeshes);
      const frames = WHEEL_KEYS.map((_key, i) => wheelFrame(tyrePoints[i], discPoints[i]));
      WHEEL_KEYS.forEach((key, i) => centers[key].copy(frames[i].center));

      const wheelPivots: Record<WheelKey, THREE.Group> = {} as Record<WheelKey, THREE.Group>;
      WHEEL_KEYS.forEach((key, i) => {
        const pivot = new THREE.Group();
        pivot.name = `Wheel_${key}`;
        // The source wheels have baked camber. A world-X roll makes their
        // axle precess every revolution, so retain the measured axle instead.
        pivot.rotation.order = 'YXZ';
        pivot.userData.rollAxis = frames[i].axis.toArray();
        pivot.userData.rollingRadius = frames[i].radius;
        pivot.userData.rollAngle = 0;
        pivot.position.copy(centers[key]);
        wheelsAssemblyGroup.add(pivot);
        wheelPivots[key] = pivot;
        parts.wheels?.push(pivot);
        if (key === 'rearLeft' || key === 'rearRight') parts.rearWheels?.push(pivot);
      });

      const attachSplit = (
        mesh: THREE.Mesh,
        material: THREE.Material,
        targetGroupMap: Record<WheelKey, THREE.Group> = wheelPivots,
      ) => {
        const geos = splitMeshByWheel(mesh, centers);
        WHEEL_KEYS.forEach((key, i) => {
          const geo = geos[i];
          if (!geo.attributes.position || geo.attributes.position.count === 0) return;
          geo.translate(-centers[key].x, -centers[key].y, -centers[key].z);
          const sub = new THREE.Mesh(geo, material);
          sub.castShadow = shadowCast;
          sub.receiveShadow = shadowReceive;
          targetGroupMap[key].add(sub);
        });
      };

      tireMeshes.forEach((m) => attachSplit(m, matTire));
      rimMeshes.forEach((m) => attachSplit(m, matRim));
      brakeDiskMeshes.forEach((m) => attachSplit(m, matBrakeDisk));

      // Stationary brake caliper pivots at each wheel center
      const caliperPivots: Record<WheelKey, THREE.Group> = {} as Record<WheelKey, THREE.Group>;
      WHEEL_KEYS.forEach((key) => {
        const calPivot = new THREE.Group();
        calPivot.name = `Caliper_${key}`;
        calPivot.position.copy(centers[key]);
        wheelsAssemblyGroup.add(calPivot);
        caliperPivots[key] = calPivot;
      });
      brakeCaliperMeshes.forEach((m) => attachSplit(m, matBrakeCaliper, caliperPivots));

      parts.rearWheelPoints!.length = 0;
      const rearY = bodyWorldBox.min.y + 0.04;
      parts.rearWheelPoints!.push(
        new THREE.Vector3(centers.rearLeft.x, rearY, centers.rearLeft.z),
        new THREE.Vector3(centers.rearRight.x, rearY, centers.rearRight.z),
      );
    }

    // ---- Lamp anchors & BMW Laserlight LED matrix optics ------------------
    const glowTex = createLampGlowTexture();

    if (lightEmissiveMesh) {
      const anchors = findLampAnchors(lightEmissiveMesh, centerX, rearZ);
      [anchors.headlightL, anchors.headlightR].forEach((lamp) => {
        const spot = new THREE.SpotLight(0xdcebff, 0, 42, Math.PI / 7.5, 0.5, 1.1);
        spot.position.copy(lamp);
        const towardFront = Math.sign(frontZ - rearZ) || -1;
        spot.target.position.set(lamp.x * 1.3, 0.0, lamp.z + towardFront * 20);
        spot.castShadow = false;

        const beam = createBeamCone(8, 0.65);
        beam.position.copy(lamp);
        const beamDir = new THREE.Vector3(0, 0, towardFront);
        beam.lookAt(lamp.clone().sub(beamDir));

        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        glow.position.copy(lamp);
        glow.scale.setScalar(0.45);
        glow.renderOrder = 4;

        bodyAssemblyGroup.add(spot, spot.target, beam, glow);
        parts.headlights?.push(spot);
        parts.headlightBeams?.push(beam);
        parts.headlightGlows?.push(glow);
      });
    }

    // ---- Exhaust tips (quad) -----------------------------------------------
    const tips = findExhaustTips(exteriorMeshes, centerX, rearZ, frontZ, bodyWorldBox);
    parts.exhaustPoints!.length = 0;
    parts.exhaustPoints!.push(...tips);
    const towardRear = Math.sign(rearZ - frontZ) || 1;
    parts.exhaustDirection!.set(0, 0, towardRear);

    // ---- Livery axis config off the primary body mesh ----------------------
    if (primaryBodyMesh) configureLiveryAxes(primaryBodyMesh, liveryUniforms);

    isReady = true;
    readyCallbacks.splice(0).forEach((cb) => cb());
  });

  subAssemblies['BodyShellAssembly'] = {
    obj: bodyAssemblyGroup,
    homePos: new THREE.Vector3(0, 0, 0),
    explodePos: new THREE.Vector3(0, 0.55, 0),
    homeRot: new THREE.Euler(0, 0, 0),
    explodeRot: new THREE.Euler(0, 0, 0),
  };
  subAssemblies['WheelsAssembly'] = {
    obj: wheelsAssemblyGroup,
    homePos: new THREE.Vector3(0, 0, 0),
    explodePos: new THREE.Vector3(0, 0, 0),
    homeRot: new THREE.Euler(0, 0, 0),
    explodeRot: new THREE.Euler(0, 0, 0),
  };

  const setPreset = (p: PaintPreset) => {
    const entry = paintColors[p];
    matBodyPaint.color.setHex(entry?.body ?? 0xc8cccf);
    matBodyPaint.roughness = p === 'sapphireblack' ? 0.14 : 0.2;
    // Re-tint the headlight outline to this finish's accent.
    if (entry) headlightRim.color.value.setHex(entry.accent);
  };

  const setLivery = (print: LiveryPrint) => {
    liveryUniforms.uLiveryMode.value = LIVERY_MODES[print] ?? 0;
  };

  const setLiveryColor = (hex: number) => {
    liveryUniforms.uLiveryColor.value.setHex(hex);
  };

  const runtime: ProceduralModelRuntime = {
    parts,
    subAssemblies,
    setPreset,
    setLivery,
    setLiveryColor,
    onReady: (cb) => (isReady ? cb() : readyCallbacks.push(cb)),
  };

  root.userData = { sculptRuntime: runtime };
  return root;
}
