import * as THREE from 'three';
import { readSetting, saveSetting } from '../storage.ts';

type Pose = { position: THREE.Vector3; rotation: THREE.Quaternion };
const pose = (): Pose => ({ position: new THREE.Vector3(), rotation: new THREE.Quaternion() });

// Equal distance samples make the time comparison independent of render rate.
// 18 bytes per point (milliseconds, xyz in 1/32 m, unit quaternion). A 5 km
// run takes 30 KB after base64, including slow runs and time spent in reverse.
const STRIDE = 18;

export function readGhost(key: string, length: number) {
  return GhostLap.decode(readSetting('ghost-v1-' + key), length);
}

export class GhostLap {
  readonly count: number;
  private readonly spacing: number;
  private readonly data: DataView;
  private readonly from = pose();
  private readonly to = pose();

  constructor(length: number) {
    this.count = Math.ceil(length / 4) + 1;
    this.spacing = length / (this.count - 1);
    this.data = new DataView(new ArrayBuffer(this.count * STRIDE));
  }

  private time(i: number) {
    return this.data.getUint32(i * STRIDE) * 0.001;
  }
  get duration() {
    return this.time(this.count - 1);
  }
  distance(i: number) {
    return this.spacing * i;
  }

  sample(i: number, t: number, location: Pose) {
    const offset = i * STRIDE;
    this.data.setUint32(offset, Math.round(t * 1000));
    const { position: p, rotation: q } = location;
    this.data.setInt16(offset + 4, Math.round(p.x * 32));
    this.data.setInt16(offset + 6, Math.round(p.y * 32));
    this.data.setInt16(offset + 8, Math.round(p.z * 32));
    this.data.setInt16(offset + 10, Math.round(q.x * 32767));
    this.data.setInt16(offset + 12, Math.round(q.y * 32767));
    this.data.setInt16(offset + 14, Math.round(q.z * 32767));
    this.data.setInt16(offset + 16, Math.round(q.w * 32767));
  }

  private read(i: number, location: Pose) {
    const at = i * STRIDE;
    const value = (field: number) => this.data.getInt16(at + field);
    location.position.set(value(4) / 32, value(6) / 32, value(8) / 32);
    location.rotation.set(value(10), value(12), value(14), value(16)).normalize();
  }

  timeAt(distance: number) {
    const index = THREE.MathUtils.clamp(distance / this.spacing, 0, this.count - 1);
    const i = Math.min(this.count - 2, Math.floor(index));
    return THREE.MathUtils.lerp(this.time(i), this.time(i + 1), index - i);
  }

  sectorTime(i: number) {
    const third = this.distance(this.count - 1) / 3;
    return this.timeAt((i + 1) * third) - this.timeAt(i * third);
  }

  poseAt(seconds: number, position: THREE.Vector3, rotation: THREE.Quaternion) {
    let lo = 0,
      hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.time(mid) <= seconds) lo = mid;
      else hi = mid;
    }
    const alpha = THREE.MathUtils.inverseLerp(this.time(lo), this.time(hi), seconds);
    this.read(lo, this.from);
    this.read(hi, this.to);
    const f = THREE.MathUtils.clamp(alpha, 0, 1);
    position.lerpVectors(this.from.position, this.to.position, f);
    rotation.slerpQuaternions(this.from.rotation, this.to.rotation, f);
  }

  encode() {
    return btoa(String.fromCharCode(...new Uint8Array(this.data.buffer)));
  }

  static decode(value: string | null, length: number) {
    if (!value) return;
    const lap = new GhostLap(length);
    if (value.length !== Math.ceil(lap.data.byteLength / 3) * 4) return;
    try {
      const bytes = atob(value);
      if (bytes.length !== lap.data.byteLength) return;
      for (let i = 0; i < bytes.length; i++) lap.data.setUint8(i, bytes.charCodeAt(i));
      if (lap.time(0) !== 0) return;
      for (let i = 1; i < lap.count; i++) if (lap.time(i) <= lap.time(i - 1)) return;
      return lap;
    } catch {
      return;
    }
  }
}

/** Only the first crossing of a station counts. An excursion may cost time
 * but cannot rewrite an earlier split or cause the ghost to run backwards. */
export class TimeTrial {
  readonly best?: GhostLap;
  private readonly key: string;
  private readonly current: GhostLap;
  private readonly samplePose = pose();
  private next = 1;
  constructor(key: string, length: number, grid: Pose) {
    this.key = 'ghost-v1-' + key;
    this.best = readGhost(key, length);
    this.current = new GhostLap(length);
    this.current.sample(0, 0, grid);
  }
  record(
    before: number,
    after: number,
    seconds: number,
    dt: number,
    previous: Pose,
    current: Pose,
  ) {
    if (after <= before) return;
    while (this.next < this.current.count && this.current.distance(this.next) <= after + 1e-6) {
      const f = THREE.MathUtils.clamp(
        (this.current.distance(this.next) - before) / (after - before),
        0,
        1,
      );
      this.samplePose.position.lerpVectors(previous.position, current.position, f);
      this.samplePose.rotation.slerpQuaternions(previous.rotation, current.rotation, f);
      this.current.sample(this.next++, seconds - dt * (1 - f), this.samplePose);
    }
  }
  save() {
    if (this.next < this.current.count) return 'incomplete';
    if (this.best && this.current.duration >= this.best.duration) return 'slower';
    const data = this.current.encode();
    saveSetting(this.key, data);
    return readSetting(this.key) === data ? 'saved' : 'storage-full';
  }
}
