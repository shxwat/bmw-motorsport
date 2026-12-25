import { contactSlip, corneringStiffness, slideFraction } from './tyres.ts';
import { rackAngle, raceMass, tyreFriction } from './handling.ts';
import { paved } from '../track/sections.ts';
import { Powertrain, engines, wheelSteer } from './powertrain.ts';
import { terrainGeometry } from '../track/terrain.ts';
import { resetDriver } from '../modes/driver-recovery.ts';
import { StuntTracker } from '../modes/stunts.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { rampGeometry } from '../track/ramps.ts';
import { RAMPS, STUNT_GAP } from '../track/stunt-layout.ts';
import { PROP_SHAPES, type PropKind, type PropSpec } from '../track/props.ts';
import { shortcutRibbon, type CircuitRuntime, type SurfaceKind } from '../track/runtime.ts';
import { roadRibbon } from '../track/ribbon.ts';
import {
  ROAD_HALF,
  SHOULDER_EDGE,
  BARRIER_OFFSET,
  ESCAPE_EDGE,
  GRAVEL_EDGE,
  type Track,
} from '../track/path.ts';
import { makeVehicle, type DriveInput, type Tune } from '../vehicle/state.ts';
import { updateNitro } from '../vehicle/nitro.ts';
import { setWheelMotion } from '../../src/wheel-motion.ts';

import { PHYSICS_STEP } from './constants.ts';
export { PHYSICS_STEP } from './constants.ts';
const MASS = 1450;
// Preload equals static sag. At rest the wheel centres sit at their authored
// mounts, with usable droop over crests and bump travel under braking.
const SPRING = 34;
const LOADED_LENGTH = 0.32;
const FREE_LENGTH = LOADED_LENGTH + 9.81 / (4 * SPRING);
const VISUAL_OFFSET = new THREE.Vector3(0, -0.5, 0);
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const UP = new THREE.Vector3(0, 1, 0);
const init = RAPIER.init();
const SURFACE_DRAG: Record<SurfaceKind, number> = {
  mud: 0.26,
  water: 0.34,
  dirt: 0.07,
  broken: 0.03,
};
const SURFACE_GRIP: Record<SurfaceKind, number> = { mud: 0.35, water: 0.5, dirt: 0.6, broken: 0.9 };
/**
 * Collision groups (membership << 16 | filter). Ramp decks are ridden on the suspension only:
 * the chassis box never touches them, so a compressed car cannot snag the deck at speed.
 */
const CHASSIS_GROUPS = (0x0001 << 16) | (0xffff & ~0x0002),
  RAMP_GROUPS = (0x0002 << 16) | 0xffff;
/** Collider owner id for loose trackside props; never a car, never a barrier impact. */
export const PROP_OWNER = -2;
export interface PhysicalImpact {
  a: number;
  b: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  speed: number;
}
export interface WheelMount {
  x: number;
  y: number;
  z: number;
  radius: number;
}
export const DEFAULT_MOUNTS: WheelMount[] = [
  { x: -0.83, y: 0.2, z: 1.6, radius: 0.35 },
  { x: 0.83, y: 0.2, z: 1.6, radius: 0.35 },
  { x: -0.83, y: 0.2, z: -1.38, radius: 0.35 },
  { x: 0.83, y: 0.2, z: -1.38, radius: 0.35 },
];
export class PhysicsCar {
  readonly body: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly state = makeVehicle();
  readonly powertrain = new Powertrain();
  private wheelbase = 2.98;
  private mass = MASS;
  private inertia = [3100, 3400, 700];
  readonly wheelSpeed = new Float64Array(4);
  private handbrake = false;
  get handbrakeEngaged() {
    return this.handbrake;
  }
  // Surface speed above rolling speed, in m/s at each tyre.
  readonly wheelSpin = new Float32Array(4);
  private readonly wheelGrip = new Float64Array(4);
  readonly slipAngles = new Float32Array(4);
  private readonly wheelLoad = new Float64Array(4);
  lateralG = 0;
  private readonly lastVelocity = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  readonly stunt: StuntTracker;
  readonly previous = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  readonly current = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  readonly wheelLength = new Float32Array(4).fill(LOADED_LENGTH);
  readonly previousWheelLength = new Float32Array(4).fill(LOADED_LENGTH);
  readonly angles = new Float64Array(4);
  readonly previousAngles = new Float64Array(4);
  readonly velocity = new THREE.Vector3();
  readonly forward = new THREE.Vector3();
  readonly right = new THREE.Vector3();
  readonly up = new THREE.Vector3();
  previousSteer = 0;
  grounded = 0;
  flippedTime = 0;
  recovering = false;
  airborneTime = 0;
  airTrick = false;
  /** Loose or wet surface under the chassis this step, if any. */
  surface: SurfaceKind | undefined;
  private surfaceHint: number | undefined;
  readonly engine: RacePhysics;
  readonly id: number;
  readonly mounts: WheelMount[];
  /** Seconds the current guided barrel roll should take; 0 when no roll is planned. */
  rollDuration = 0;
  rollSign = 1;
  private airHint: number | undefined;
  /**
   * Airborne attitude control: the nose follows the flight path, the roof stays up and the
   * heading lines up with the direction of travel, so jumps land on four wheels. A planned
   * barrel roll is tracked as a smooth 360° about the launch axis, finished before touchdown.
   */
  airStabilise(flying = true, steer = 0) {
    const v = this.velocity,
      flat = new THREE.Vector3(v.x, 0, v.z);
    const heading =
      flat.lengthSq() > 9 ? flat.normalize() : this.forward.clone().setY(0).normalize();
    if (heading.dot(this.forward) < 0) heading.negate();
    if (flying && steer) {
      // Air steering: the car yaws toward the held direction and bends its flight path with it.
      const side = heading.clone().applyAxisAngle(UP, Math.PI / 2);
      this.body.addForce(side.multiplyScalar(steer * this.mass * 6), true);
      heading.applyAxisAngle(UP, steer * 0.32);
    }
    // Rising, the nose follows the flight path; falling, it settles onto the road's own slope
    // so all four tyres meet the ground together.
    const flight = THREE.MathUtils.clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)) * 0.55, -0.3, 0.22);
    this.airHint = this.engine.track.nearest(
      this.current.position.x,
      this.current.position.z,
      this.airHint,
    ).index;
    const roadSlope = this.engine.track.samples[this.airHint].t;
    const roadPitch =
      Math.atan2(roadSlope.y, Math.hypot(roadSlope.x, roadSlope.z)) *
      Math.sign(roadSlope.x * heading.x + roadSlope.z * heading.z || 1);
    const pitch = THREE.MathUtils.lerp(flight, roadPitch, THREE.MathUtils.smoothstep(-v.y, -1, 4));
    const targetForward = heading
      .clone()
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(UP, Math.sin(pitch));
    const targetUp = UP.clone().addScaledVector(targetForward, -UP.dot(targetForward)).normalize();
    let rollRate = 0;
    const rolling = this.airTrick && this.rollDuration > 0 && this.airborneTime < this.rollDuration;
    if (rolling) {
      // Smootherstep angle profile: zero rate at both ends, one full turn in between.
      const u = this.airborneTime / this.rollDuration,
        ease = u * u * u * (u * (u * 6 - 15) + 10),
        easeRate = (30 * u * u * (u - 1) * (u - 1)) / this.rollDuration;
      const angle = this.rollSign * (Math.PI * 2 + 0.12) * ease;
      rollRate = this.rollSign * (Math.PI * 2 + 0.12) * easeRate;
      targetUp.applyAxisAngle(targetForward, angle);
    }
    const error = new THREE.Vector3()
      .crossVectors(this.forward, targetForward)
      .add(new THREE.Vector3().crossVectors(this.up, targetUp));
    // Near 180° the cross products vanish; keep turning about the roll axis.
    if (this.up.dot(targetUp) < -0.3) error.addScaledVector(this.forward, this.rollSign * 2);
    const inverse = this.current.rotation.clone().invert();
    const localError = error.applyQuaternion(inverse),
      localRate = new THREE.Vector3().copy(this.body.angvel()).applyQuaternion(inverse);
    localRate.z -= rollRate;
    // Critically damped per axis, scaled by the chassis inertia (pitch, yaw, roll).
    const inertia = this.inertia,
      // On one wheel (a drift, a kerb) only keep the roof up; heading belongs to the tyres.
      stiffness = rolling
        ? [26, steer ? 16 : 9, 90]
        : flying
          ? [26, steer ? 16 : 9, 34]
          : [14, 0, 20],
      damping = rolling ? [9, 5, 18] : flying ? [9, 5, 10] : [6, 0, 7];
    const torque = new THREE.Vector3(
      inertia[0] * (stiffness[0] * localError.x - damping[0] * localRate.x),
      inertia[1] * (stiffness[1] * localError.y - damping[1] * localRate.y),
      inertia[2] * (stiffness[2] * localError.z - damping[2] * localRate.z),
    );
    torque.x = THREE.MathUtils.clamp(torque.x, -90000, 90000);
    torque.y = THREE.MathUtils.clamp(torque.y, -60000, 60000);
    torque.z = THREE.MathUtils.clamp(torque.z, -60000, 60000);
    this.body.addTorque(torque.applyQuaternion(this.current.rotation), true);
  }
  configureBody(length: number, halfWidth: number, roof: number) {
    this.mass = raceMass[this.powertrain.model];
    const scale = this.mass / MASS;
    const wheelbaseScale = scale * (this.wheelbase / 2.98) ** 2;
    this.inertia = [
      3100 * wheelbaseScale,
      3400 * wheelbaseScale,
      700 * scale * (halfWidth / 0.96) ** 2,
    ];
    this.body.setAdditionalMassProperties(
      this.mass,
      { x: 0, y: -0.22, z: 0 },
      { x: this.inertia[0], y: this.inertia[1], z: this.inertia[2] },
      IDENTITY,
      true,
    );
    this.body.recomputeMassPropertiesFromColliders();
    this.body.collider(0).setHalfExtents({ x: halfWidth, y: 0.28, z: length / 2 - 0.04 });
    this.body.collider(1).setHalfExtents({
      x: halfWidth * 0.81,
      y: Math.max(0.2, roof - 0.5 - 0.43),
      z: length * 0.26,
    });
  }
  configureWheels(mounts: WheelMount[]) {
    if (mounts.length !== 4)
      throw new Error('A racing chassis requires four measured wheel mounts');
    this.wheelbase = Math.max(...mounts.map((m) => m.z)) - Math.min(...mounts.map((m) => m.z));
    mounts.forEach((m, i) => {
      this.mounts[i] = { ...m };
      this.controller.setWheelChassisConnectionPointCs(i, {
        x: m.x,
        y: m.y + VISUAL_OFFSET.y + LOADED_LENGTH,
        z: m.z,
      });
      this.controller.setWheelRadius(i, m.radius);
    });
    this.wheelLength.fill(LOADED_LENGTH);
    this.previousWheelLength.fill(LOADED_LENGTH);
    this.angles.fill(0);
    this.previousAngles.fill(0);
    this.wheelSpeed.fill(0);
    this.wheelSpin.fill(0);
    this.slipAngles.fill(0);
  }
  constructor(engine: RacePhysics, id: number, mounts: WheelMount[]) {
    this.stunt = new StuntTracker(engine.track);
    this.engine = engine;
    this.id = id;
    this.mounts = mounts.map((mount) => ({ ...mount }));
    this.wheelbase = Math.max(...mounts.map((m) => m.z)) - Math.min(...mounts.map((m) => m.z));
    this.body = engine.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 4, 0)
        .setCcdEnabled(true)
        .setCanSleep(false)
        .setLinearDamping(0.015)
        .setAngularDamping(0.65)
        .setAdditionalSolverIterations(6)
        .setAdditionalMassProperties(
          MASS,
          { x: 0, y: -0.22, z: 0 },
          { x: 3100, y: 3400, z: 700 },
          IDENTITY,
        ),
    );
    for (const [half, center] of [
      [
        [0.96, 0.28, 2.45],
        [0, -0.1, 0],
      ],
      [
        [0.78, 0.28, 1.28],
        [0, 0.43, -0.18],
      ],
    ]) {
      const collider = engine.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...(half as [number, number, number]))
          .setTranslation(...(center as [number, number, number]))
          .setDensity(0)
          .setFriction(0.22)
          .setRestitution(0.08)
          .setContactSkin(0.04)
          .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(1000)
          .setCollisionGroups(CHASSIS_GROUPS),
        this.body,
      );
      engine.owners.set(collider.handle, id);
    }
    this.controller = engine.world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    for (const [i, m] of mounts.entries()) {
      // At static equilibrium the axle sits at its authored height relative to the shell.
      this.controller.addWheel(
        { x: m.x, y: m.y + VISUAL_OFFSET.y + LOADED_LENGTH, z: m.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        FREE_LENGTH,
        m.radius,
      );
      this.controller.setWheelSuspensionStiffness(i, SPRING);
      this.controller.setWheelSuspensionCompression(i, 4.8);
      this.controller.setWheelSuspensionRelaxation(i, 3.4);
      this.controller.setWheelMaxSuspensionTravel(i, 0.24);
      this.controller.setWheelMaxSuspensionForce(i, 70000);
      this.controller.setWheelFrictionSlip(i, 4.5);
      this.controller.setWheelSideFrictionStiffness(i, 1.5);
    }
  }
  reset(distance: number, lane: number, height = 0) {
    const q = this.engine.track.at(distance);
    const pos = q.p.clone().addScaledVector(q.right, lane);
    pos.y += 0.75 + height;
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), q.t);
    this.body.setTranslation(pos, true);
    this.body.setRotation(rotation, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    Object.assign(this.state, makeVehicle(pos.x, pos.z, Math.atan2(-q.t.x, -q.t.z)));
    this.flippedTime = this.airborneTime = 0;
    this.airTrick = false;
    this.rollDuration = 0;
    this.powertrain.reset();
    this.surfaceHint = undefined;
    this.stunt.reset();
    resetDriver(this.state);
    this.recovering = false;
    this.angles.fill(0);
    this.previousAngles.fill(0);
    this.wheelSpeed.fill(0);
    this.wheelSpin.fill(0);
    this.slipAngles.fill(0);
    this.lastVelocity.set(0, 0, 0);
    this.handbrake = false;
    this.previousSteer = this.lateralG = 0;
    this.capture();
    this.previousWheelLength.set(this.wheelLength);
    this.previous.position.copy(this.current.position);
    this.previous.rotation.copy(this.current.rotation);
  }
  before(input: DriveInput, tune: Tune, dt: number) {
    this.previous.position.copy(this.current.position);
    this.previous.rotation.copy(this.current.rotation);
    this.previousWheelLength.set(this.wheelLength);
    this.previousAngles.set(this.angles);
    this.previousSteer = this.state.steer;
    const s = this.state,
      speed = Math.abs(s.speed);
    this.velocity.copy(this.body.linvel());
    this.forward.set(0, 0, 1).applyQuaternion(this.current.rotation);
    this.right.set(1, 0, 0).applyQuaternion(this.current.rotation);
    this.up.copy(UP).applyQuaternion(this.current.rotation);
    s.wrecked = Math.max(0, s.wrecked - dt);
    const boosting = updateNitro(s, input, dt, this.grounded);
    this.handbrake = input.handbrake;
    const wet = this.engine.runtime?.def.theme === 'pass';
    const profile = engines[this.powertrain.model];
    const frontShare = tune.id === 'drift' ? 0 : profile.drive;
    const drive = this.powertrain.step(
      s,
      Math.max(input.throttle, Number(boosting)),
      input.brake,
      THREE.MathUtils.lerp(this.mounts[2].radius, this.mounts[0].radius, frontShare),
      this.grounded >= 2,
      dt,
      !input.brakeToStop,
    );
    const thrust =
      (drive * tune.acceleration * (1 - s.damage * 0.22) + s.boost * 18) *
      this.mass *
      (drive > 0
        ? Math.max(0, 1 - (Math.max(0, s.speed) / (tune.topSpeed * (1 + s.boost * 0.28))) ** 2.3)
        : 1);
    const braking =
      s.gear < 0 ? 0 : s.speed < -0.3 && input.throttle ? input.throttle : input.brake;
    const { track, runtime } = this.engine;
    const q =
      runtime && this.grounded >= 2
        ? track.nearest(this.current.position.x, this.current.position.z, this.surfaceHint)
        : undefined;
    const adhesion = track.offroad ? (q && paved(q.distance) ? 0.93 : 0.67) : wet ? 0.74 : 1;
    // Use the remaining cornering grip for keyboard lock as well as tyre
    // force. Leave some margin for load transfer between inside and outside.
    // AI drivers already request geometric angles for their racing line.
    const brakeDemand = 0.75 * braking;
    const combined = Math.sqrt(1 - brakeDemand * brakeDemand);
    const tyreGrip = (tyreFriction[this.powertrain.model] * tune.grip) / 18.5;
    // Rapier expects a per-wheel impulse. Split the available force across
    // left and right before applying the front/rear brake bias.
    const brakePerSide = 0.5 * brakeDemand * 9.81 * tyreGrip * adhesion;
    const lateralLimit =
      adhesion * (input.digitalSteer ? 0.86 * 9.81 * tyreGrip * combined : tune.grip * 0.79);
    const countersteer =
      input.steer * this.velocity.dot(this.right) > 0
        ? Math.atan2(Math.max(0, s.slip - 1), Math.max(speed, 8))
        : 0;
    const lock = rackAngle(
      input.steer,
      speed,
      this.wheelbase,
      lateralLimit,
      input.handbrake,
      input.digitalSteer,
      countersteer,
    );
    // Digital input has already ramped in DriverControls. Let the rack follow it
    // closely, especially when the driver reverses steering through centre.
    const response = input.digitalSteer ? (s.steer * lock < 0 ? 48 : 32) : 10;
    s.steer = THREE.MathUtils.damp(s.steer, lock, response, dt);
    const nominalLoad = (this.mass * 9.81) / 4;
    const yawRate = this.up.dot(this.body.angvel());
    const sideSpeed = this.velocity.dot(this.right);
    const loose = track.offroad && adhesion < 0.9;
    const relaxation = 1 - Math.exp(-dt * Math.max(12, speed / 0.62));
    for (let i = 0; i < 4; i++) {
      const m = this.mounts[i],
        rear = m.z < 0;
      this.controller.setWheelBrake(
        i,
        this.mass * dt * (brakePerSide * (rear ? 0.38 : 0.62) + (input.handbrake && rear ? 7 : 0)),
      );
      const wheelAngle = rear ? 0 : wheelSteer(s.steer, m.x, this.wheelbase);
      this.controller.setWheelSteering(i, wheelAngle);
      const slip = contactSlip(s.speed - yawRate * m.x, sideSpeed + yawRate * m.z, wheelAngle);
      this.slipAngles[i] = THREE.MathUtils.lerp(this.slipAngles[i], slip, relaxation);
      const slide = slideFraction(this.slipAngles[i], loose);
      // Rapier already scales the impulse limit by normal force. Taper the
      // coefficient as the outside contact patch takes more of the weight.
      this.wheelLoad[i] = this.controller.wheelSuspensionForce(i) ?? 0;
      const load = this.wheelLoad[i] / nominalLoad;
      this.controller.setWheelSideFrictionStiffness(
        i,
        corneringStiffness(speed, load, slide, rear),
      );
      const sensitivity = 1 - 0.11 * THREE.MathUtils.clamp(load - 1, -0.5, 1);
      const slidingGrip =
        1 - slide * (loose ? 0.13 : 0.22) * THREE.MathUtils.smoothstep(speed, 4, 10);
      this.wheelGrip[i] =
        adhesion *
        sensitivity *
        slidingGrip *
        combined *
        (rear && input.handbrake
          ? 0.64
          : tyreGrip *
            (rear && tune.id === 'drift'
              ? 1 - 0.43 * THREE.MathUtils.smoothstep(s.slip, 3.5, 8)
              : 1));
    }
    this.surface = undefined;

    let looseness = adhesion;
    if (q && runtime) {
      const p = this.body.translation();

      this.surfaceHint = q.index;
      this.surface = runtime.shortcuts.length
        ? runtime.surfaceAt(p.x, p.z, q.index)
        : runtime.surfaceOnRoad(q.distance, q.offset);
      // Project each contact into the local road frame. A single wheel in
      // the mud loses grip without taking the other three with it.
      let drag = 0;
      for (let i = 0; i < 4; i++) {
        let kind = this.surface;
        if (!this.controller.wheelIsInContact(i)) continue;
        if (!runtime.shortcuts.length) {
          const m = this.mounts[i];
          const x = m.x * this.right.x + m.z * this.forward.x;
          const z = m.x * this.right.z + m.z * this.forward.z;
          kind = runtime.surfaceOnRoad(
            q.distance + x * q.t.x + z * q.t.z,
            q.offset + x * q.right.x + z * q.right.z,
          );
        }
        if (!kind) continue;
        // Each wheel brakes on its own patch, including two wheels on grass.
        const brakeGrip =
          kind === 'mud'
            ? 0.44
            : kind === 'water'
              ? 0.62
              : kind === 'broken'
                ? 0.84
                : track.offroad
                  ? 0.88
                  : 0.58;
        this.controller.setWheelBrake(i, (this.controller.wheelBrake(i) ?? 0) * brakeGrip);
        looseness -= adhesion * (1 - SURFACE_GRIP[kind]) * 0.25;
        drag += (track.offroad && kind === 'dirt' ? 0.032 : SURFACE_DRAG[kind]) * 0.25;
        this.wheelGrip[i] *= track.offroad && kind === 'dirt' ? 0.86 : SURFACE_GRIP[kind];
      }
      if (drag)
        this.body.addForce(
          this.velocity
            .clone()
            .setY(0)
            .multiplyScalar(-drag * this.mass),
          true,
        );
    }
    // Limit propulsion at each contact after applying the local surface.
    // A driven wheel can spin on a wet patch while its partner still bites.
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelFrictionSlip(i, this.wheelGrip[i]);
      const rear = this.mounts[i].z < 0;
      const share = rear ? 1 - frontShare : frontShare;
      const request =
        s.wrecked || braking > 0 || (rear && input.handbrake) ? 0 : thrust * share * 0.5;
      const sideForce = Math.abs(this.controller.wheelSideImpulse(i) ?? 0) / dt;
      const capacity = Math.max(0, this.wheelLoad[i] * this.wheelGrip[i]);
      const fraction = Math.min(1, sideForce / Math.max(capacity, 1));
      // The traction controller reserves steering authority under power.
      const available = capacity * Math.sqrt(1 - 0.85 * fraction * fraction);
      const force = THREE.MathUtils.clamp(request, -available, available);
      // Keep the optional nitro burst at its arcade calibration.
      const limited = THREE.MathUtils.lerp(force, request, s.boost);
      this.controller.setWheelEngineForce(i, limited);
      const contact = this.controller.wheelIsInContact(i);
      const spin = contact ? THREE.MathUtils.clamp((request - limited) / nominalLoad, -1, 1) : 0;
      this.wheelSpin[i] = THREE.MathUtils.damp(
        this.wheelSpin[i],
        spin * (tune.id === 'drift' ? 13 : 6),
        16,
        dt,
      );
    }
    if (this.grounded >= 2) {
      // Arcade assists are impulses/forces. They never overwrite a pose or bypass contacts.
      const stability = input.handbrake ? 1 : THREE.MathUtils.smoothstep(s.slip, 1.5, 4);
      if (stability > 0 && speed > 7) {
        const maxYaw = (tune.grip * 1.25 * looseness) / Math.max(8, speed);
        const targetYaw = THREE.MathUtils.clamp(
          (s.speed / this.wheelbase) * Math.tan(s.steer),
          -maxYaw,
          maxYaw,
        );
        this.body.addTorque(
          {
            x: 0,
            y:
              stability *
              THREE.MathUtils.clamp((targetYaw - this.body.angvel().y) * 37500, -82000, 82000),
            z: 0,
          },
          true,
        );
      }
      // The raycast solver applies lateral impulses close to the roll centre.
      // Model the remaining sprung-mass lever arm as torque, allowing the
      // actual springs/dampers to compress and settle the outside tyres.
      const lever = tune.id === 'clubsport' ? 0.15 : 0.225;
      if (this.grounded >= 3)
        this.body.addTorque(
          this.offset
            .copy(this.forward)
            .multiplyScalar(
              this.mass * lever * 9.81 * THREE.MathUtils.clamp(this.lateralG, -1.65, 1.65),
            ),
          true,
        );
      // The tyres carry small corrections on their own. Progressively bring
      // in the stability assist near a spin to keep a slide recoverable.
      const lateral = sideSpeed;
      const stabilityGain = THREE.MathUtils.lerp(
        0.55,
        input.handbrake ? 1.2 : 3.8,
        THREE.MathUtils.smoothstep(s.slip, 1, 4),
      );
      const correction = THREE.MathUtils.clamp(
        -lateral * this.mass * (1 - Math.exp(-stabilityGain * looseness * dt)),
        -this.mass * dt * looseness * 3,
        this.mass * dt * looseness * 3,
      );
      this.body.applyImpulse(this.right.clone().multiplyScalar(correction), true);
      this.body.addForce({ x: 0, y: -0.65 * speed * speed, z: 0 }, true);
      this.body.addForce(
        this.forward
          .clone()
          .multiplyScalar(-Math.sign(s.speed) * this.mass * (0.18 + speed * speed * 0.0007)),
        true,
      );
    } else this.airStabilise(this.grounded === 0, input.steer);
    if (this.up.y < 0.15 && speed < 6) this.flippedTime += dt;
    else this.flippedTime = 0;
    if (this.flippedTime > 1.2) this.recovering = true;
    if (this.recovering && this.up.y > 0.96 && this.grounded >= 3) this.recovering = false;
    if (this.recovering) {
      const axis = this.up.clone().cross(UP);
      if (axis.lengthSq() < 0.0001) axis.copy(this.forward);
      axis.normalize().multiplyScalar(Math.acos(THREE.MathUtils.clamp(this.up.y, -1, 1)) * 6500);
      const angular = new THREE.Vector3().copy(this.body.angvel());
      angular.addScaledVector(UP, -angular.dot(UP));
      axis.addScaledVector(angular, -2500);
      this.body.addTorque(axis, true);
    }
    this.controller.updateVehicle(
      dt,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      (collider) => {
        const owner = this.engine.owners.get(collider.handle);
        return owner !== this.id && owner !== PROP_OWNER;
      },
    );
  }
  capture() {
    this.current.position.copy(this.body.translation());
    this.current.rotation.copy(this.body.rotation());
    this.velocity.copy(this.body.linvel());
    this.forward.set(0, 0, 1).applyQuaternion(this.current.rotation);
    this.right.set(1, 0, 0).applyQuaternion(this.current.rotation);
    const s = this.state,
      old = s.speed;
    s.x = this.current.position.x;
    s.z = this.current.position.z;
    s.yaw = Math.atan2(-this.forward.x, -this.forward.z);
    s.vx = this.velocity.x;
    s.vz = this.velocity.z;
    s.speed = this.velocity.dot(this.forward);
    s.slip = Math.abs(this.velocity.dot(this.right));
    s.acceleration = THREE.MathUtils.lerp(s.acceleration, (s.speed - old) / PHYSICS_STEP, 0.12);

    const sideAccel =
      this.offset.subVectors(this.velocity, this.lastVelocity).dot(this.right) / PHYSICS_STEP;
    this.lastVelocity.copy(this.velocity);
    this.lateralG = THREE.MathUtils.damp(
      this.lateralG,
      THREE.MathUtils.clamp(sideAccel / 9.81, -2, 2),
      10,
      PHYSICS_STEP,
    );
    const yawRate = this.up.copy(UP).applyQuaternion(this.current.rotation).dot(this.body.angvel());
    const lateral = this.velocity.dot(this.right);
    this.grounded = 0;
    for (let i = 0; i < 4; i++) {
      this.wheelLength[i] = this.controller.wheelSuspensionLength(i) ?? FREE_LENGTH;
      const mount = this.mounts[i];
      const locked = this.handbrake && mount.z < 0;
      if (this.controller.wheelIsInContact(i)) {
        this.grounded++;
        // Project each hub's rigid body velocity onto its steered rolling direction.
        const angle = mount.z > 0 ? wheelSteer(s.steer, mount.x, this.wheelbase) : 0;
        const rolling =
          (s.speed - yawRate * mount.x) * Math.cos(angle) +
          (lateral + yawRate * mount.z) * Math.sin(angle);
        this.wheelSpeed[i] = (rolling + this.wheelSpin[i]) / mount.radius;
      } else this.wheelSpeed[i] *= Math.exp(-0.24 * PHYSICS_STEP);
      if (locked) {
        this.wheelSpeed[i] = 0;
        this.wheelSpin[i] = 0;
      }
      this.angles[i] += this.wheelSpeed[i] * PHYSICS_STEP;
    }
    // Touchdown after real flight: the suspension takes the hit instead of bouncing the car.
    if (this.grounded >= 2 && this.airborneTime > 0.45) {
      const w = this.body.angvel(),
        lv = this.body.linvel();
      this.body.setAngvel({ x: w.x * 0.25, y: w.y * 0.6, z: w.z * 0.25 }, true);
      if (lv.y < -2) this.body.setLinvel({ x: lv.x, y: lv.y * 0.35, z: lv.z }, true);
      this.velocity.copy(this.body.linvel());
    }
    this.airborneTime = this.grounded ? 0 : this.airborneTime + PHYSICS_STEP;
  }
  render(root: THREE.Object3D, wheels: THREE.Object3D[], alpha: number) {
    root.quaternion.slerpQuaternions(this.previous.rotation, this.current.rotation, alpha);
    root.position
      .lerpVectors(this.previous.position, this.current.position, alpha)
      .add(this.offset.copy(VISUAL_OFFSET).applyQuaternion(root.quaternion));
    wheels.forEach((wheel, i) => {
      const mount = this.mounts[i];
      if (!mount) return;
      wheel.position.y =
        mount.y +
        LOADED_LENGTH -
        THREE.MathUtils.lerp(this.previousWheelLength[i], this.wheelLength[i], alpha);
      setWheelMotion(
        wheel,
        THREE.MathUtils.lerp(this.previousAngles[i], this.angles[i], alpha),
        mount.z > 0
          ? wheelSteer(
              THREE.MathUtils.lerp(this.previousSteer, this.state.steer, alpha),
              mount.x,
              this.wheelbase,
            )
          : 0,
      );
    });
  }
}
export class RacePhysics {
  readonly world: RAPIER.World;
  readonly queue: RAPIER.EventQueue;
  readonly cars: PhysicsCar[] = [];
  readonly owners = new Map<number, number>();
  onImpact?: (event: PhysicalImpact) => void;
  /** First real knock on a resting prop: kind, layout index and speed in m/s. */
  onPropHit?: (kind: PropKind, index: number, speed: number) => void;
  readonly props: {
    body: RAPIER.RigidBody;
    spec: PropSpec;
    hit: boolean;
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[] = [];
  /** Indices of props that moved during the last step(), for instanced pose upload. */
  readonly movedProps = new Set<number>();
  readonly track: Track;
  readonly runtime?: CircuitRuntime;
  constructor(track: Track, terrain?: THREE.BufferGeometry, runtime?: CircuitRuntime) {
    this.track = track;
    this.runtime = runtime;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = PHYSICS_STEP;
    this.world.numSolverIterations = 8;
    this.queue = new RAPIER.EventQueue(true);
    const boundary = runtime?.barrier ?? BARRIER_OFFSET;
    for (const [a, b, h] of boundary < ROAD_HALF
      ? [[-boundary, boundary, 0]]
      : [
          [-ROAD_HALF, ROAD_HALF, 0],
          [-SHOULDER_EDGE, -ROAD_HALF, -0.012],
          [-ESCAPE_EDGE, -SHOULDER_EDGE, -0.018],
          [ROAD_HALF, SHOULDER_EDGE, -0.012],
          [SHOULDER_EDGE, ESCAPE_EDGE, -0.018],
          [-GRAVEL_EDGE, -ESCAPE_EDGE, -0.07],
          [ESCAPE_EDGE, GRAVEL_EDGE, -0.07],
        ]) {
      const geometry = roadRibbon(track, a, b, h);
      this.world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(geometry.attributes.position.array),
          new Uint32Array(geometry.index!.array),
        )
          .setFriction(0.8)
          .setRestitution(0),
      );
      geometry.dispose();
    }
    for (const ramp of RAMPS) {
      const g = rampGeometry(track, ramp);
      this.world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(g.attributes.position.array),
          new Uint32Array(g.index!.array),
        )
          .setFriction(0.9)
          .setCollisionGroups(RAMP_GROUPS),
      );
      g.dispose();
    }
    if (STUNT_GAP.end > STUNT_GAP.start) {
      const gap = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(32, 0.25, 32)
          .setTranslation(gap.p.x, gap.p.y - 6, gap.p.z)
          .setRotation(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(gap.t.x, gap.t.z))),
      );
    }
    for (const path of runtime?.shortcuts ?? []) {
      const g = shortcutRibbon(
        path,
        -path.spec.width / 2 - 4,
        path.spec.width / 2 + 4,
        -0.02,
        0.25,
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(g.attributes.position.array),
          new Uint32Array(g.index!.array),
        ).setFriction(0.8),
      );
      g.dispose();
    }
    const earth = terrain || terrainGeometry(track);
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        new Float32Array(earth.attributes.position.array),
        new Uint32Array(earth.index!.array),
      ).setFriction(0.85),
    );
    if (!terrain) earth.dispose();
    // Continuous full-height walls, including the space beneath the visible metal rails.
    for (let d = 0; d < track.length; d += 6) {
      const a = track.at(d),
        b = track.at(Math.min(d + 6, track.length));
      for (const side of [-1, 1]) {
        if (runtime?.barrierOpen(d, side) || runtime?.barrierOpen(d + 6, side)) continue;
        const start = a.p.clone().addScaledVector(a.right, side * boundary),
          end = b.p.clone().addScaledVector(b.right, side * boundary);
        const center = start.clone().add(end).multiplyScalar(0.5);
        center.y += 0.5;
        const rotation = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          end.clone().sub(start).normalize(),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.25, 0.65, start.distanceTo(end) / 2 + 0.08)
            .setTranslation(center.x, center.y, center.z)
            .setRotation(rotation)
            .setFriction(0.15)
            .setRestitution(0.08),
        );
      }
    }
  }
  addProps(layout: PropSpec[]) {
    for (const spec of layout) {
      const rotation = new THREE.Quaternion().setFromAxisAngle(UP, spec.yaw);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spec.position.x, spec.position.y, spec.position.z)
          .setRotation(rotation)
          .setCanSleep(true)
          .setSleeping(true)
          .setLinearDamping(0.05)
          .setAngularDamping(0.25),
      );
      const [x, y, z] = PROP_SHAPES[spec.kind].half,
        shape =
          spec.kind === 'cone'
            ? RAPIER.ColliderDesc.cone(y, x)
            : spec.kind === 'drum'
              ? RAPIER.ColliderDesc.cylinder(y, x)
              : RAPIER.ColliderDesc.cuboid(x, y, z);
      const collider = this.world.createCollider(
        shape
          .setMass(PROP_SHAPES[spec.kind].mass)
          .setFriction(0.65)
          .setRestitution(spec.kind === 'cone' ? 0.35 : 0.15),
        body,
      );
      this.owners.set(collider.handle, PROP_OWNER);
      this.props.push({
        body,
        spec,
        hit: false,
        position: spec.position.clone(),
        rotation,
      });
    }
  }
  resetProps() {
    this.props.forEach((p, i) => {
      p.body.setTranslation(p.spec.position, false);
      p.body.setRotation(new THREE.Quaternion().setFromAxisAngle(UP, p.spec.yaw), false);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      p.body.sleep();
      p.hit = false;
      p.position.copy(p.spec.position);
      p.rotation.setFromAxisAngle(UP, p.spec.yaw);
      this.movedProps.add(i);
    });
  }
  addCar(id: number, mounts = DEFAULT_MOUNTS) {
    const car = new PhysicsCar(this, id, mounts);
    this.cars.push(car);
    return car;
  }
  step(inputs: DriveInput[], tunes: Tune[]) {
    for (const [i, car] of this.cars.entries()) {
      car.body.resetForces(true);
      car.body.resetTorques(true);
      car.before(inputs[i], tunes[i], PHYSICS_STEP);
    }
    this.world.step(this.queue);
    this.queue.drainContactForceEvents((event) => {
      const c1 = this.world.getCollider(event.collider1()),
        c2 = this.world.getCollider(event.collider2());
      const a = this.owners.get(c1.handle) ?? -1,
        b = this.owners.get(c2.handle) ?? -1;
      if ((a < 0 && b < 0) || a === PROP_OWNER || b === PROP_OWNER) return;
      const inverseMass = (c1.parent()?.invMass() ?? 0) + (c2.parent()?.invMass() ?? 0);
      const speed = event.totalForceMagnitude() * PHYSICS_STEP * inverseMass;
      if (speed < 0.3) return;
      this.world.contactPair(c1, c2, (manifold) => {
        if (!manifold.numSolverContacts()) return;
        const point = manifold.solverContactPoint(0),
          normal = manifold.normal();
        if (!point || Math.abs(normal.y) > 0.75) return;
        this.onImpact?.({
          a,
          b,
          x: point.x,
          y: point.y,
          z: point.z,
          nx: normal.x,
          nz: normal.z,
          speed,
        });
      });
    });
    for (const car of this.cars) {
      car.capture();
      car.stunt.step(car, PHYSICS_STEP);
    }
    this.props.forEach((p, i) => {
      if (p.body.isSleeping()) return;
      p.position.copy(p.body.translation());
      p.rotation.copy(p.body.rotation());
      this.movedProps.add(i);
      if (p.hit) return;
      const v = p.body.linvel(),
        speed = Math.hypot(v.x, v.y, v.z);
      if (speed > 2.5) {
        p.hit = true;
        this.onPropHit?.(p.spec.kind, i, speed);
      }
    });
  }
  dispose() {
    this.queue.free();
    this.world.free();
  }
}
export async function createRacePhysics(
  track: Track,
  terrain?: THREE.BufferGeometry,
  runtime?: CircuitRuntime,
) {
  await init;
  return new RacePhysics(track, terrain, runtime);
}
