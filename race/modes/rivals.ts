import { fitRunningLights } from '../vehicle/trim.ts';
import * as THREE from 'three';
import { resetWheel } from '../../src/wheel-motion.ts';
import { createExhaust } from '../fx/exhaust.ts';
import { nextFrame } from '../fx/texture-upload.ts';
import type { RacePhysics } from '../physics/engine.ts';
import type { SurfaceZone } from '../track/circuits.ts';
import type { Track } from '../track/path.ts';
import { createDamageRig } from '../vehicle/damage.ts';
import { prepareDetail } from '../vehicle/detail.ts';
import { applyRaceLivery } from '../vehicle/livery.ts';
import {
  BMW_MODELS,
  cloneRaceModel,
  configureChassis,
  type BmwModelId,
  type RaceModel,
} from '../vehicle/roster.ts';
import { LapProgress } from '../vehicle/state.ts';
import { CheckpointRecovery, restoreCheckpoint, moveProgressToCheckpoint } from './checkpoint.ts';
import { RACE_GRID, RIVAL_SPECS } from './config.ts';
import { RacingDriver, type RaceTraffic } from './racing-driver.ts';
import { crossingTime } from './sectors.ts';

export async function prepareRivals(
  models: ReadonlyMap<BmwModelId, RaceModel>,
  zones: SurfaceZone[],
) {
  const rivals = [];
  const rivalModels = [...BMW_MODELS].reverse();
  for (const [i, spec] of RIVAL_SPECS.entries()) {
    const { color } = spec;
    const modelId = rivalModels[i % rivalModels.length].id;
    const model = cloneRaceModel(models.get(modelId)!, color);
    const clone = model.root;
    applyRaceLivery(clone, spec.livery, spec.accent, spec.number, spec.accent2);
    const shadowMeshes: THREE.Mesh[] = [];
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh && o.castShadow) shadowMeshes.push(o);
    });
    rivals.push({
      root: clone,
      wheels: model.wheels,
      distance: RACE_GRID[i].distance,
      speed: 0,
      lane: RACE_GRID[i].lane,
      name: spec.name,
      finished: false,
      finishTime: 0,
      color,
      tune: spec.tune,
      driver: new RacingDriver(i + 1, RACE_GRID[i].lane, spec.pace, zones),
      recovery: new CheckpointRecovery(),
      shadowMeshes,
      castingShadow: true,
      brakeMaterial: model.brake,
      modelId,
      mounts: model.mounts,
      damage: createDamageRig(clone),
      detail: await prepareDetail(clone),
      exhaust: createExhaust(clone, model.exhaust, -1),
    });
    fitRunningLights(model);
    await nextFrame();
  }
  return rivals;
}

// The world must exist before we can bind rigid bodies. Only bound cars enter the simulation.
export function bindRivals(
  ready: Awaited<ReturnType<typeof prepareRivals>>,
  dynamics: RacePhysics,
  track: Track,
) {
  return ready.map((r, i) => {
    // The last race may have culled this shared model at the finish.
    r.root.visible = true;
    r.detail(0, 32);
    for (const mesh of r.shadowMeshes) mesh.castShadow = true;
    const physical = dynamics.addCar(i + 1, r.mounts);
    configureChassis(physical, r.modelId, r.mounts);
    return { ...r, physical, lap: new LapProgress(track.length, 0) };
  });
}
export type Rival = ReturnType<typeof bindRivals>[number];

export function resetRivals(rivals: Rival[], track: Track, scene: THREE.Scene) {
  rivals.forEach((r, i) => {
    r.distance = RACE_GRID[i].distance;
    r.speed = 0;
    r.finished = false;
    r.finishTime = 0;
    r.lane = RACE_GRID[i].lane;
    r.exhaust.reset();
    r.driver.reset(r.lane);
    r.recovery.reset();
    r.wheels.forEach(resetWheel);
    scene.add(r.root);
    r.physical.reset(r.distance, r.lane);
    r.lap = new LapProgress(track.length, track.at(r.distance).distance);
    r.lap.progress = r.distance;
  });
}

export function rivalCommands(
  rivals: Rival[],
  track: Track,
  traffic: RaceTraffic[],
  playerDistance: number,
  dt: number,
) {
  return rivals.map((r) => {
    const c = r.physical,
      recovery = r.recovery.update(c, track, dt, true);
    if (recovery !== null) {
      restoreCheckpoint(c, recovery);
      moveProgressToCheckpoint(r.lap, recovery);
      r.distance = r.lap.progress;
      r.driver.reset(0);
    }
    const command = r.driver.command(track, c.state, r.distance, playerDistance, traffic, dt);
    if (r.brakeMaterial) r.brakeMaterial.emissiveIntensity = command.brake > 0 ? 7.5 : 0.85;
    return command;
  });
}

export function updateRivalProgress(
  rivals: Rival[],
  track: Track,
  laps: number,
  time: number,
  dt: number,
) {
  for (const r of rivals) {
    const c = r.physical,
      q = track.nearest(c.state.x, c.state.z);
    const before = r.distance;
    r.lap.update(q.distance);
    r.distance = r.lap.progress;
    r.speed = c.state.speed;
    r.lane = q.offset;
    if (!r.finished && laps > 0 && r.distance >= track.length * laps) {
      r.finished = true;
      r.finishTime = crossingTime(before, r.distance, track.length * laps, time, dt);
    }
  }
}
