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

export function loadCollection() {
  // Start all downloads together, but let the garage show the M4 independently.
  const download = (id: Exclude<BmwModelId, 'm5'>) =>
    loadBmwModel(id).then(
      (model) => ({ model, error: null }),
      (error: unknown) => ({ model: null, error }),
    );
  const initial = download(defaultModel);
  const remaining = BMW_MODELS.flatMap(({ id }) =>
    id === defaultModel || id === 'm5' ? [] : [download(id)],
  );
  return { initial, remaining, m5: loadM5() };
}

export function preparePlayer(model: RaceModel) {
  const copy = cloneRaceModel(model);
  const handle = applyRaceLivery(copy.root, 'twin', '#e8edef', '01');
  // Measure an unparented rest pose once. A world-space box measured after
  // mounting includes the previous car's height and makes each switch sink.
  const restHeight = -new THREE.Box3().setFromObject(copy.root).min.y;
  return {
    paint: paintFor(model.id),
    applyPaint: preparePaint(copy.root),
    model: copy,
    damage: createDamageRig(copy.root),
    groundOffset: restHeight,
    livery: handle,
    rims: wheelFinish(copy),
    build: loadBuild(model.id),
  };
}

export type PreparedCar = ReturnType<typeof preparePlayer>;
