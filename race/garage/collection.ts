import { fitTag, fitRunningLights } from '../vehicle/trim.ts';
import * as THREE from 'three';
import { createM5BossModel, type ProceduralModelRuntime } from '../../src/createM5Model.ts';
import { batchCarBody } from '../vehicle/batching.ts';
import { addRaceDriver } from '../vehicle/driver.ts';
import {
  BMW_MODELS,
  loadBmwModel,
  measureMounts,
  cloneRaceModel,
  type BmwModelId,
  type RaceModel,
} from '../vehicle/roster.ts';
import { applyRaceLivery } from '../vehicle/livery.ts';
import { createDamageRig } from '../vehicle/damage.ts';
import { wheelFinish, loadBuild } from '../vehicle/individual.ts';
import { preparePaint, paintFor } from './paint.ts';

function loadM5() {
  const m5Source = createM5BossModel({
    preset: 'marinabayblue',
    castShadow: true,
    receiveShadow: false,
  });
  const sourceRuntime = m5Source.userData.sculptRuntime as ProceduralModelRuntime;
  return new Promise<RaceModel>((resolve) =>
    sourceRuntime.onReady(() => {
      batchCarBody(m5Source);
      // Runtime tables contain the editable studio object graph. Race templates
      // need only meshes, not a serialized copy of that graph.
      const sourceData = m5Source.userData;
      m5Source.userData = {};
      const m5Root = m5Source.clone(true);
      m5Source.userData = sourceData;
      addRaceDriver(m5Root);
      const m5Wheels = (sourceRuntime.parts.wheels || []).map((w) =>
        m5Root.getObjectByName(w.name)!,
      );
      resolve({
        id: 'm5',
        root: m5Root,
        wheels: m5Wheels,
        mounts: measureMounts(m5Wheels),
        exhaust: sourceRuntime.parts.exhaustPoints || [],
        brake: sourceRuntime.parts.taillightMaterial,
      });
    }),
  );
}

export const defaultModel = 'm4';

export function loadCollection(selected: BmwModelId = defaultModel) {
  // The last selected car owns the first frame. All six load concurrently.
  const download = (id: BmwModelId) =>
    (id === 'm5' ? loadM5() : loadBmwModel(id)).then(
      (model) => ({ model, error: null }),
      (error: unknown) => ({ model: null, error }),
    );
  const initial = download(selected);
  const remaining = BMW_MODELS.filter(({ id }) => id !== selected).map(({ id }) => download(id));
  return { initial, remaining };
}

export function preparePlayer(model: RaceModel) {
  const copy = cloneRaceModel(model);
  const handle = applyRaceLivery(copy.root, 'twin', '#e8edef', '01');
  // Measure an unparented rest pose once. A world-space box measured after
  // mounting includes the previous car's height and makes each switch sink.
  const restHeight = -new THREE.Box3().setFromObject(copy.root).min.y;
  const build = loadBuild(model.id);
  const damage = createDamageRig(copy.root);
  const applyPaint = preparePaint(copy.root);
  fitRunningLights(copy);
  const setTag = fitTag(copy);
  setTag(build.tag);
  return {
    paint: paintFor(model.id),
    applyPaint,
    setTag,
    model: copy,
    damage,
    groundOffset: restHeight,
    livery: handle,
    rims: wheelFinish(copy),
    build,
  };
}

export type PreparedCar = ReturnType<typeof preparePlayer>;
