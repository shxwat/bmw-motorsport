import * as THREE from 'three';

interface Actor {
  root: THREE.Object3D;
  wheels: THREE.Object3D[];
  shadow: THREE.Object3D;
  brake?: THREE.MeshStandardMaterial;
}

export interface ReplayFrame {
  speed: number;
  rpm: number;
  gear: number;
  throttle: number;
  boost: number;
  distance: number;
}

const frameRate = 30;
const seconds = 12;
const capacity = seconds * frameRate + 2;
const header = 7; // clock, speed, rpm, gear, throttle, boost, lap distance
const stride = 7 + 4 * 5 + 1 + 8; // chassis pose, four wheel heights and rotations, brake, shadow

/** A rolling twelve-second buffer of the rendered field. Playback never steps
 * Rapier, calls a race trigger or changes a timing record. One allocation per
 * grid for the entire race, including a long Grand Prix. */
export class ReplayBuffer {
  private actors: Actor[];
  private width: number;
  private samples: Float32Array;
  private next = 0;
  private count = 0;
  private due = 0;
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();

  constructor(actors: Actor[]) {
    this.actors = actors;
    this.width = header + actors.length * stride;
    this.samples = new Float32Array(capacity * this.width);
  }

  private row(index: number) {
    return ((this.next - this.count + capacity + index) % capacity) * this.width;
  }

  get duration() {
    return this.count < 2
      ? 0
      : Math.min(seconds, this.samples[this.row(this.count - 1)] - this.samples[this.row(0)]);
  }

  record(time: number, frame: ReplayFrame, finish = false) {
    if (!finish && time + 0.00001 < this.due) return;
    if (this.count && time <= this.samples[this.row(this.count - 1)]) return;
    this.due = (Math.floor(time * frameRate + 0.0001) + 1) / frameRate;
    const data = this.samples;
    let offset = this.next * this.width;
    data[offset++] = time;
    data[offset++] = frame.speed;
    data[offset++] = frame.rpm;
    data[offset++] = frame.gear;
    data[offset++] = frame.throttle;
    data[offset++] = frame.boost;
    data[offset++] = frame.distance;
    for (const { root, wheels, shadow, brake } of this.actors) {
      root.position.toArray(data, offset);
      root.quaternion.toArray(data, offset + 3);
      offset += 7;
      for (let i = 0; i < 4; i++) {
        const wheel = wheels[i];
        if (wheel) {
          data[offset] = wheel.position.y;
          wheel.quaternion.toArray(data, offset + 1);
        }
        offset += 5;
      }
      data[offset++] = brake?.emissiveIntensity ?? 0;
      data[offset++] = Number(shadow.visible);
      shadow.position.toArray(data, offset);
      shadow.quaternion.toArray(data, offset + 3);
      offset += 7;
    }
    this.next = (this.next + 1) % capacity;
    this.count = Math.min(capacity, this.count + 1);
  }

  private pair(time: number) {
    if (this.count < 2) throw new Error('Replay needs two frames');
    const data = this.samples;
    const target =
      data[this.row(this.count - 1)] +
      THREE.MathUtils.clamp(time, 0, this.duration) -
      this.duration;
    let lo = 0,
      hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (data[this.row(mid)] <= target) lo = mid;
      else hi = mid;
    }
    const a = this.row(lo),
      b = this.row(hi);
    const alpha = THREE.MathUtils.inverseLerp(data[a], data[b], target);
    return { a, b, alpha };
  }

  station(time: number) {
    const { a, b, alpha } = this.pair(time);
    return THREE.MathUtils.lerp(this.samples[a + 6], this.samples[b + 6], alpha);
  }

  apply(time: number): ReplayFrame {
    const { a, b, alpha } = this.pair(time);
    const data = this.samples;
    const value = (i: number) => THREE.MathUtils.lerp(data[a + i], data[b + i], alpha);
    const orient = (object: THREE.Object3D, i: number) => {
      object.quaternion.fromArray(data, a + i).slerp(this.q.fromArray(data, b + i), alpha);
    };
    const pose = (object: THREE.Object3D, i: number) => {
      object.position.fromArray(data, a + i).lerp(this.v.fromArray(data, b + i), alpha);
      orient(object, i + 3);
    };
    for (let index = 0; index < this.actors.length; index++) {
      const actor = this.actors[index];
      let i = header + index * stride;
      pose(actor.root, i);
      i += 7;
      for (let k = 0; k < 4; k++) {
        const wheel = actor.wheels[k];
        if (wheel) {
          wheel.position.y = value(i);
          orient(wheel, i + 1);
        }
        i += 5;
      }
      if (actor.brake) actor.brake.emissiveIntensity = value(i);
      actor.root.visible =
        actor.root.position.distanceToSquared(this.actors[0].root.position) < 180 ** 2;
      actor.shadow.visible = actor.root.visible && value(i + 1) > 0.5;
      pose(actor.shadow, i + 2);
    }
    return {
      speed: value(1),
      rpm: value(2),
      gear: Math.round(value(3)),
      throttle: value(4),
      boost: value(5),
      distance: value(6),
    };
  }
}
