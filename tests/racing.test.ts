import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeVehicle, stepVehicle, TUNES, LapProgress } from '../race/vehicle/legacy-model.ts';
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
test('car accelerates, brakes and has bounded top speed', () => {
  const s = makeVehicle();
  for (let i = 0; i < 600; i++) stepVehicle(s, { ...idle, throttle: 1 }, TUNES[0], 1 / 120);
  assert(s.speed > 35 && s.speed < 55);
  const fast = s.speed;
  for (let i = 0; i < 240; i++) stepVehicle(s, { ...idle, brake: 1 }, TUNES[0], 1 / 120);
  assert(s.speed < fast - 20);
  for (let i = 0; i < 10000; i++) stepVehicle(s, { ...idle, throttle: 1 }, TUNES[0], 1 / 120);
  assert(s.speed < TUNES[0].topSpeed);
});
test('steering needs motion and handbrake increases slip', () => {
  const a = makeVehicle(),
    b = makeVehicle();
  stepVehicle(a, { ...idle, steer: 1 }, TUNES[0], 1 / 60);
  assert.equal(a.yaw, 0);
  a.vz = b.vz = -25;
  for (let i = 0; i < 90; i++) {
    stepVehicle(a, { ...idle, steer: 0.8 }, TUNES[0], 1 / 120);
    stepVehicle(b, { ...idle, steer: 0.8, handbrake: true }, TUNES[0], 1 / 120);
  }
  assert(b.slip > a.slip);
  assert(a.x < 0);
});
test('grass slows the car', () => {
  const a = makeVehicle(),
    b = makeVehicle();
  a.vz = b.vz = -35;
  for (let i = 0; i < 120; i++) {
    stepVehicle(a, idle, TUNES[0], 1 / 120);
    stepVehicle(b, idle, TUNES[0], 1 / 120, true);
  }
  assert(b.speed < a.speed * 0.7);
});
test('lap requires a full forward circuit; reversing at start cannot award a lap', () => {
  const p = new LapProgress(1000, 0);
  for (let i = 0; i < 4; i++) {
    p.update(990);
    p.update(0);
  }
  assert.equal(p.laps, 0);
  for (let i = 10; i <= 1000; i += 10) p.update(i % 1000);
  assert.equal(p.laps, 1);
});
const { makeTrack } = await import('../race/track/world.ts');
test('circuit has no overlapping non-adjacent road sections', () => {
  const track = makeTrack();
  const samples = track.samples.filter((_, i) => i % 10 === 0);
  let separation = Infinity;
  for (let i = 0; i < samples.length; i++)
    for (let j = i + 1; j < samples.length; j++) {
      const diff = Math.min(j - i, samples.length - (j - i));
      if (diff < 4) continue;
      separation = Math.min(
        separation,
        Math.hypot(samples[i].p.x - samples[j].p.x, samples[i].p.z - samples[j].p.z),
      );
    }
  assert(separation > 22, `road sections only ${separation.toFixed(1)}m apart`);
  assert(track.length > 2000);
});
test('track projection wraps and finds the same elevation along the loop', () => {
  const track = makeTrack();
  for (let d = 0; d < track.length; d += 17) {
    const p = track.at(d);
    const q = track.nearest(p.p.x, p.p.z);
    assert(q.error < 1.5);
    assert(Math.abs(q.p.y - p.p.y) < 0.3);
    const wrapped = track.at(d + track.length);
    assert(p.p.distanceTo(wrapped.p) < 0.0001);
  }
});
test('a driver can complete two physical laps without leaving the circuit', () => {
  const track = makeTrack(),
    q = track.at(0),
    s = makeVehicle(q.p.x, q.p.z, Math.atan2(-q.t.x, -q.t.z)),
    laps = new LapProgress(track.length, 0);
  let road = track.nearest(s.x, s.z),
    furthest = 0;
  for (let frame = 0; frame < 120 * 420 && laps.laps < 2; frame++) {
    const target = track.at(road.distance + 6 + Math.abs(s.speed) * 0.25),
      ahead = track.at(road.distance + 25);
    const desired = Math.atan2(-(target.p.x - s.x), -(target.p.z - s.z));
    const error = Math.atan2(Math.sin(desired - s.yaw), Math.cos(desired - s.yaw));
    const curvature = Math.max(
      road.t.angleTo(ahead.t) / 25,
      ...[15, 35, 55].map(
        (d) => track.at(road.distance + d).t.angleTo(track.at(road.distance + d + 15).t) / 15,
      ),
    );
    const speed = Math.min(30, Math.sqrt(4 / Math.max(0.002, curvature)));
    stepVehicle(
      s,
      {
        throttle: s.speed < speed ? 1 : 0,
        brake: s.speed > speed + 1 ? 0.55 : 0,
        steer: Math.max(-1, Math.min(1, error * 5)),
        handbrake: false,
      },
      TUNES[0],
      1 / 120,
    );
    road = track.nearest(s.x, s.z, road.index);
    furthest = Math.max(furthest, Math.abs(road.offset));
    laps.update(road.distance);
  }
  assert.equal(laps.laps, 2);
  assert(furthest < 8.2, `driver left road by ${furthest.toFixed(2)}m`);
});
const { roadPose, interpolateHeading } = await import('../race/vehicle/road-pose.ts');
const contacts = [
  { x: -0.82, y: -0.15, z: 1.47 },
  { x: 0.82, y: -0.15, z: 1.47 },
  { x: -0.82, y: -0.15, z: -1.47 },
  { x: 0.82, y: -0.15, z: -1.47 },
];
test('road height is continuous through every sample, including the start line', () => {
  const track = makeTrack();
  let maxJump = 0;
  for (let i = 0; i < track.samples.length; i++) {
    const d = (i / track.samples.length) * track.length;
    for (const lane of [-6, 0, 6]) {
      const a = track.at(d - 0.002),
        b = track.at(d + 0.002);
      const x = a.p.clone().addScaledVector(a.right, lane),
        y = b.p.clone().addScaledVector(b.right, lane);
      maxJump = Math.max(maxJump, Math.abs(track.heightAt(x.x, x.z) - track.heightAt(y.x, y.z)));
    }
  }
  assert(maxJump < 0.008, `height discontinuity ${maxJump.toFixed(4)}m`);
});
test('four wheel contacts stay above the mesh on slopes and at sideways headings', () => {
  const track = makeTrack();
  let worst = Infinity,
    biggestGap = 0;
  for (let d = 0; d < track.length; d += 9) {
    const q = track.at(d);
    for (const turn of [-0.65, 0, 0.65]) {
      const yaw = Math.atan2(-q.t.x, -q.t.z) + turn;
      const p = q.p.clone().addScaledVector(q.right, 5);
      const pose = roadPose(track, p.x, p.z, yaw, contacts, q.index);
      for (const c of contacts) {
        const v = q.p
          .clone()
          .set(c.x, c.y, c.z)
          .applyQuaternion(pose.quaternion)
          .add(pose.position);
        const gap = v.y - track.heightAt(v.x, v.z, q.index);
        worst = Math.min(worst, gap);
        biggestGap = Math.max(biggestGap, gap);
      }
    }
  }
  assert(worst >= 0.0079, `wheel penetrated road: ${worst}m`);
  assert(biggestGap < 0.16, `car floats ${biggestGap}m`);
});
test('render interpolation crosses the heading wrap without a spin', () => {
  assert(Math.abs(interpolateHeading(Math.PI - 0.01, -Math.PI + 0.01, 0.5) - Math.PI) < 1e-9);
});
const { arcadeShowcaseInput: showcaseInput } = await import('../race/modes/showcase-driver.ts');
test('the visible hot-lap driver completes two laps using the playable physics', () => {
  const track = makeTrack(),
    q = track.at(0),
    s = makeVehicle(q.p.x, q.p.z, Math.atan2(-q.t.x, -q.t.z)),
    laps = new LapProgress(track.length, 0);
  let road = track.nearest(s.x, s.z),
    maxOffset = 0;
  for (let i = 0; i < 120 * 350 && laps.laps < 2; i++) {
    stepVehicle(s, showcaseInput(track, s, road.distance), TUNES[0], 1 / 120);
    road = track.nearest(s.x, s.z, road.index);
    maxOffset = Math.max(maxOffset, Math.abs(road.offset));
    laps.update(road.distance);
  }
  assert.equal(laps.laps, 2);
  assert(maxOffset < 7.2, `showcase ran off track ${maxOffset.toFixed(2)}m`);
});
const THREE = await import('three');
const { batchCarBody } = await import('../race/vehicle/batching.ts');
test('race batching preserves exterior paint and transformed body bounds', () => {
  const root = new THREE.Group(),
    body = new THREE.Group();
  body.name = 'BodyShellAssembly';
  root.add(body);
  const material = new THREE.MeshStandardMaterial();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), material);
    m.name = i === 0 ? 'f_bmw_119_Carpaint_0' : 'exterior_trim';
    m.position.set(i * 1.2, 0.5, i * 0.7);
    m.rotation.y = i * 0.3;
    body.add(m);
  }
  root.updateMatrixWorld(true);
  const before = new THREE.Box3().setFromObject(root);
  batchCarBody(root);
  const after = new THREE.Box3().setFromObject(root);
  assert(before.min.distanceTo(after.min) < 1e-6);
  assert(before.max.distanceTo(after.max) < 1e-6);
  let visibleMeshes = 0;
  root.traverseVisible((o) => {
    if (o instanceof THREE.Mesh) visibleMeshes++;
  });
  assert.equal(visibleMeshes, 1);
});
const { resolveCarContact } = await import('../race/physics/legacy-collision.ts');
test('side contact separates car bodies without destroying forward momentum', () => {
  const s = makeVehicle(1.5, 0, 0);
  s.vx = -3;
  s.vz = -30;
  assert(resolveCarContact(s, { x: 0, z: 0, yaw: 0, speed: 30 }));
  assert(s.x > 1.88);
  assert.equal(s.vz, -30);
  const velocity = s.vz;
  assert.equal(resolveCarContact(s, { x: 0, z: 0, yaw: 0, speed: 30 }), false);
  assert.equal(s.vz, velocity);
});
test('nose contact uses full car length, and stops closing velocity', () => {
  const s = makeVehicle(0, 4, 0);
  s.vz = -35;
  assert(resolveCarContact(s, { x: 0, z: 0, yaw: 0, speed: 20 }));
  assert(s.z > 4.72);
  assert(s.vz >= -20);
});
const { GRID, crowdLayout, CROWD_ROWS, CROWD_COLUMNS } = await import('../race/track/venue.ts');
const { startLightCount, LIGHTS_SECONDS, INTRO_SECONDS, introShot } =
  await import('../race/camera/start-sequence.ts');
test('the starting grid has two separated rows and every car fits on the road', () => {
  assert.equal(GRID.length, 4);
  for (const [i, p] of GRID.entries()) {
    assert(Math.abs(p.lane) + 1 < 8.2);
    for (const q of GRID.slice(i + 1)) {
      assert(Math.abs(p.distance - q.distance) > 5 || Math.abs(p.lane - q.lane) > 2);
    }
  }
});
test('grandstand population is deterministic and stays outside the racing footprint', () => {
  const a = crowdLayout(),
    b = crowdLayout();
  assert.deepEqual(a, b);
  assert(a.length > 1000 && a.length < CROWD_ROWS * CROWD_COLUMNS);
  for (const p of a) {
    assert(p.x < -20);
    assert(p.y > 1 && p.y < 8);
    assert(Number.isFinite(p.z));
  }
});
test('the 3-2-1 countdown builds monotonically before the start', () => {
  let old = 0;
  const seen = new Set();
  for (let t = 0; t < LIGHTS_SECONDS; t += 0.025) {
    const n = startLightCount(LIGHTS_SECONDS - t);
    assert(n >= old && n <= 3);
    seen.add(n);
    old = n;
  }
  assert.equal(seen.size, 3);
  assert.equal(old, 3);
});
test('every cinematic shot has a valid, separated camera and hands off at chase height', () => {
  for (let t = 0; t <= INTRO_SECONDS; t += 0.05) {
    const car = new THREE.Vector3(3, 2, 23),
      shot = introShot(t, car, 0);
    assert(shot.position.distanceTo(shot.target) > 1);
    assert(shot.position.y > car.y + 0.5);
    assert(shot.fov >= 30 && shot.fov <= 65);
    assert(shot.position.toArray().every(Number.isFinite));
  }
  // The swoop ends exactly where the chase camera snaps: 6.15 m behind, 1.85 m up.
  const last = introShot(INTRO_SECONDS, new THREE.Vector3(0, 2, 0), 0);
  assert(Math.abs(last.position.y - 3.85) < 0.01);
  assert(Math.abs(last.position.z - 6.15) < 0.01);
});
const { planTraffic } = await import('../race/modes/traffic.ts');
test('front row stays in separate lanes when the player starts behind them', () => {
  const cars = [
    { id: 0, distance: -12, lane: -3, speed: 0 },
    { id: 1, distance: -12, lane: 3, speed: 0 },
  ];
  const player = { distance: -23, lane: 3 };
  const a = planTraffic(cars[0], cars, player),
    b = planTraffic(cars[1], cars, player);
  assert(a.targetLane < -2);
  assert(b.targetLane > 2);
});
test('a following rival slows until its passing lane is clear', () => {
  const a = { id: 1, distance: 20, lane: 2.5, speed: 30 },
    b = { id: 0, distance: 24, lane: 2.6, speed: 22 };
  const p = planTraffic(a, [a, b], { distance: -50, lane: 0 });
  assert(p.targetLane < -2);
  assert(p.speedLimit < 22);
});
const { wheelFrame, setWheelMotion, advanceWheel, resetWheel } =
  await import('../src/wheel-motion.ts');
const { loadWheelAsset } = await import('./wheel-asset.ts');
test('shipped M5 tyres keep their cambered axles and contact height through full revolutions and steering', async () => {
  const wheels = await loadWheelAsset();
  assert.equal(wheels.length, 4);
  for (const data of wheels) {
    const frame = wheelFrame(data.tyre, data.disc),
      wheel = new THREE.Group();
    wheel.userData.rollAxis = frame.axis.toArray();
    wheel.userData.rollingRadius = frame.radius;
    assert(frame.radius > 0.34 && frame.radius < 0.36);
    assert(Math.abs(frame.axis.y) > 0.01, 'fixture must retain authored camber');
    let low = Infinity,
      high = -Infinity;
    for (let angle = 0; angle < Math.PI * 2; angle += 0.04) {
      setWheelMotion(wheel, angle, 0.35);
      const axle = frame.axis.clone().applyQuaternion(wheel.quaternion),
        expected = frame.axis.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35);
      assert(axle.distanceTo(expected) < 1e-10, 'spin must not precess the axle');
      const bottom = Math.min(
        ...data.tyre.map((p) => p.clone().sub(frame.center).applyQuaternion(wheel.quaternion).y),
      );
      low = Math.min(low, bottom);
      high = Math.max(high, bottom);
    }
    assert(high - low < 0.001, `tyre changes contact height by ${(high - low) * 1000}mm`);
    advanceWheel(wheel, frame.radius * Math.PI * 2, 0.2);
    assert(Math.abs(wheel.userData.rollAngle) < 1e-8);
    resetWheel(wheel);
    assert(wheel.quaternion.angleTo(new THREE.Quaternion()) < 1e-8);
  }
});
const { carContact, solveCarContacts } = await import('../race/physics/legacy-collision.ts');
const { stepRaceField } = await import('../race/modes/legacy-race-field.ts');
test('AI-to-AI side contact separates both cars and preserves forward momentum', () => {
  const a = { x: 0.9, z: 0, yaw: 0, vx: -4, vz: -30 },
    b = { x: -0.9, z: 0, yaw: 0, vx: 4, vz: -30 };
  assert(solveCarContacts([a, b]) > 0);
  assert.equal(carContact(a, b), null);
  assert(a.x > 0.9 && b.x < -0.9);
  assert(Math.abs(a.vx + b.vx) < 1e-9);
  assert.equal(a.vz, -30);
  assert.equal(b.vz, -30);
});
test('multi-car contact against a track boundary does not push cars into each other', () => {
  const bodies = [
    { x: 0, z: 0, yaw: 0.1, vx: 0, vz: -22 },
    { x: 1.5, z: 0, yaw: 0, vx: -2, vz: -22 },
    { x: -1.5, z: 0, yaw: 0, vx: 2, vz: -22 },
    { x: 0, z: 3.7, yaw: -0.1, vx: 0, vz: -28 },
  ];
  solveCarContacts(bodies, (b) => {
    b.x = Math.max(-3.8, Math.min(3.8, b.x));
  });
  for (let i = 0; i < bodies.length; i++)
    for (const b of bodies.slice(i + 1)) assert((carContact(bodies[i], b)?.depth || 0) < 0.002);
});
test('head-on cars at game top speed cannot pass through each other', () => {
  const a = { x: 0, z: 10, yaw: 0, vx: 0, vz: -90 },
    b = { x: 0, z: -10, yaw: Math.PI, vx: 0, vz: 90 };
  for (let i = 0; i < 120; i++) {
    for (const body of [a, b]) {
      body.x += body.vx / 120;
      body.z += body.vz / 120;
    }
    solveCarContacts([a, b]);
    assert(a.z > b.z);
    assert.equal(carContact(a, b), null);
  }
});
test('lapped traffic respects the same occupied lane across the finish-line seam', () => {
  const a = { id: 0, distance: 998, lane: 2.6, speed: 30 },
    b = { id: 1, distance: 1003, lane: 2.6, speed: 20 };
  const lapped = { ...b, distance: 3 };
  assert.deepEqual(
    planTraffic(a, [a, b], { distance: 500, lane: 0 }, 1000),
    planTraffic(a, [a, lapped], { distance: 500, lane: 0 }, 1000),
  );
});
test('all four cars and their interpolated render poses stay separated over two physical race laps', () => {
  const track = makeTrack(),
    rivals = GRID.slice(0, 3).map((p) => {
      const q = track.at(p.distance),
        yaw = Math.atan2(-q.t.x, -q.t.z);
      return {
        distance: p.distance,
        lane: p.lane,
        speed: 0,
        laneVelocity: 0,
        headingOffset: 0,
        yaw,
        previousYaw: yaw,
        previousDistance: p.distance,
        previousLane: p.lane,
        aiTimer: 1,
        targetLane: p.lane,
        targetSpeed: 0,
      };
    });
  const q = track.at(GRID[3].distance),
    s = makeVehicle(
      q.p.x + q.right.x * GRID[3].lane,
      q.p.z + q.right.z * GRID[3].lane,
      Math.atan2(-q.t.x, -q.t.z),
    );
  const progress = new LapProgress(track.length, q.distance);
  progress.progress = GRID[3].distance;
  let contacts = 0,
    worst = 0;
  for (let frame = 0; frame < 120 * 320 && progress.laps < 2; frame++) {
    const previous = { ...s };
    let road = track.nearest(s.x, s.z, track.at(progress.progress).index);
    stepVehicle(s, showcaseInput(track, s, road.distance), TUNES[0], 1 / 120);
    contacts += stepRaceField(track, s, progress.progress, rivals, 1 / 120);
    road = track.nearest(s.x, s.z, road.index);
    progress.update(road.distance);
    for (const alpha of [0, 0.5, 1]) {
      const bodies = [
        {
          x: THREE.MathUtils.lerp(previous.x, s.x, alpha),
          z: THREE.MathUtils.lerp(previous.z, s.z, alpha),
          yaw: interpolateHeading(previous.yaw, s.yaw, alpha),
        },
        ...rivals.map((r) => {
          const p = track.at(THREE.MathUtils.lerp(r.previousDistance, r.distance, alpha)),
            lane = THREE.MathUtils.lerp(r.previousLane, r.lane, alpha);
          return {
            x: p.p.x + p.right.x * lane,
            z: p.p.z + p.right.z * lane,
            yaw: interpolateHeading(r.previousYaw, r.yaw, alpha),
          };
        }),
      ];
      for (let a = 0; a < 4; a++)
        for (let b = a + 1; b < 4; b++)
          worst = Math.max(worst, carContact(bodies[a], bodies[b])?.depth || 0);
    }
  }
  assert.equal(progress.laps, 2);
  assert(contacts > 0, 'race must exercise real contacts');
  assert(worst < 0.002, `rendered cars overlap by ${worst}m`);
  assert(
    rivals.every((r) => r.distance > track.length),
    'all AI drivers must continue racing',
  );
});
const { resolveTrackBarrier, BARRIER_INNER } = await import('../race/physics/legacy-barriers.ts');
const { CAR_HALF_LENGTH, CAR_HALF_WIDTH } = await import('../race/physics/legacy-collision.ts');
function wallPenetration(
  track: ReturnType<typeof makeTrack>,
  body: { x: number; z: number; yaw: number },
  hint?: number,
) {
  let penetration = 0;
  const fx = -Math.sin(body.yaw),
    fz = -Math.cos(body.yaw),
    rx = Math.cos(body.yaw),
    rz = -Math.sin(body.yaw);
  for (const f of [-CAR_HALF_LENGTH, 0, CAR_HALF_LENGTH])
    for (const r of [-CAR_HALF_WIDTH, 0, CAR_HALF_WIDTH])
      penetration = Math.max(
        penetration,
        Math.abs(track.nearest(body.x + fx * f + rx * r, body.z + fz * f + rz * r, hint).offset) -
          BARRIER_INNER,
      );
  return penetration;
}
test('the full car perimeter stays outside both barriers at every heading around the circuit', () => {
  const track = makeTrack();
  let worst = 0;
  for (let d = 0; d < track.length; d += 19) {
    const q = track.at(d);
    for (const side of [-1, 1])
      for (const angle of [0, 0.35, 0.8, 1.57, 2.2, Math.PI]) {
        const body = {
          x: q.p.x + q.right.x * side * 11.9,
          z: q.p.z + q.right.z * side * 11.9,
          yaw: Math.atan2(-q.t.x, -q.t.z) + angle,
          vx: 0,
          vz: 0,
        };
        resolveTrackBarrier(track, body, q.index);
        worst = Math.max(worst, wallPenetration(track, body, q.index));
      }
  }
  assert(worst < 0.0002, `bumper/corner penetrated barrier by ${worst}m`);
});
test('a boosted head-on wall crash reports its actual normal speed and cannot tunnel through the rail', () => {
  const track = makeTrack(),
    q = track.at(90),
    s = makeVehicle(q.p.x, q.p.z, Math.atan2(-q.right.x, -q.right.z));
  s.vx = q.right.x * 80;
  s.vz = q.right.z * 80;
  s.speed = 80;
  let impact = 0;
  for (let i = 0; i < 120; i++) {
    stepVehicle(s, { ...idle, throttle: 1, nitro: true }, TUNES[0], 1 / 120);
    stepRaceField(track, s, q.distance, [], 1 / 120, (event) => {
      impact = Math.max(impact, event.speed);
    });
    assert(wallPenetration(track, s, q.index) < 0.0002);
  }
  assert(impact > 60);
  assert(s.x * q.right.x + s.z * q.right.z < 30);
});
test('a glancing wall contact keeps tangential momentum instead of stopping the car', () => {
  const track = makeTrack(),
    q = track.at(100),
    s = {
      x: q.p.x + q.right.x * 11.8,
      z: q.p.z + q.right.z * 11.8,
      yaw: Math.atan2(-q.t.x, -q.t.z),
      vx: q.t.x * 40 + q.right.x * 4,
      vz: q.t.z * 40 + q.right.z * 4,
    };
  const impact = resolveTrackBarrier(track, s, q.index);
  assert(impact && impact.speed > 3);
  assert(s.vx * q.t.x + s.vz * q.t.z > 38);
  assert(wallPenetration(track, s, q.index) < 0.0002);
});
test('nitro gives real acceleration, drains the tank, locks when empty and recharges after release', () => {
  const normal = makeVehicle(),
    boosted = makeVehicle();
  for (let i = 0; i < 240; i++) {
    stepVehicle(normal, { ...idle, throttle: 1 }, TUNES[0], 1 / 120);
    stepVehicle(boosted, { ...idle, throttle: 1, nitro: true }, TUNES[0], 1 / 120);
  }
  assert(boosted.speed > normal.speed + 15);
  assert(boosted.nitro < 0.55 && boosted.boost > 0.9);
  for (let i = 0; i < 1200; i++)
    stepVehicle(boosted, { ...idle, throttle: 1, nitro: true }, TUNES[0], 1 / 120);
  assert(boosted.boostLocked);
  assert(boosted.boost < 0.001);
  for (let i = 0; i < 360; i++) stepVehicle(boosted, idle, TUNES[0], 1 / 120);
  assert(!boosted.boostLocked && boosted.nitro > 0.12);
  stepVehicle(boosted, { ...idle, throttle: 1, nitro: true }, TUNES[0], 1 / 60);
  assert(boosted.boost > 0);
});
const { registerCrash } = await import('../race/vehicle/legacy-model.ts');
test('damage follows closing speed, heavy crashes cut power temporarily, and grazing does not wreck', () => {
  const s = makeVehicle();
  assert(!registerCrash(s, 2));
  assert.equal(s.damage, 0);
  registerCrash(s, 30);
  assert(s.damage > 0.2 && s.wrecked > 1);
  const charge = s.nitro;
  stepVehicle(s, { ...idle, throttle: 1, nitro: true }, TUNES[0], 1 / 120);
  assert.equal(s.boost, 0);
  assert(s.nitro >= charge);
  for (let i = 0; i < 10; i++) registerCrash(s, 40);
  assert.equal(s.damage, 1);
  assert(Number.isFinite(s.nitro));
});
const { createDamageRig } = await import('../race/vehicle/damage.ts');
test('impact dents and scratches are local, bounded and unique per car, and reset restores the panels', () => {
  const original = new THREE.BoxGeometry(2, 1, 5, 12, 6, 24).toNonIndexed(),
    root = new THREE.Group(),
    body = new THREE.Group();
  body.name = 'BodyShellAssembly';
  root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ clearcoat: 1 }),
    mesh = new THREE.Mesh(original, paint);
  body.add(mesh);
  const untouched = new Float32Array(original.getAttribute('position').array),
    rig = createDamageRig(root);
  for (let i = 0; i < 15; i++)
    rig.hit(new THREE.Vector3(0.9, 0.1, 2.35), new THREE.Vector3(-1, 0, -0.3).normalize(), 35);
  const pos = mesh.geometry.getAttribute('position'),
    color = mesh.geometry.getAttribute('color');
  let changed = 0,
    scratched = 0;
  for (let i = 0; i < pos.count; i++) {
    const k = i * 3,
      d = Math.hypot(
        pos.getX(i) - untouched[k],
        pos.getY(i) - untouched[k + 1],
        pos.getZ(i) - untouched[k + 2],
      );
    if (d > 1e-5) changed++;
    assert(d <= 0.320001);
    if (color.getX(i) < 0.9) scratched++;
  }
  assert(changed > 0 && changed < pos.count * 0.3);
  assert(scratched > 0);
  assert.deepEqual(original.getAttribute('position').array, untouched);
  rig.reset();
  assert.deepEqual(mesh.geometry.getAttribute('position').array, untouched);
  assert([...color.array].every((v) => v === 1));
});
const { createRaceEffects } = await import('../race/fx/effects.ts');
test('nitro flames remain anchored at exhausts and impact particles stay in a fixed-size pool', () => {
  const scene = new THREE.Scene(),
    car = new THREE.Group();
  scene.add(car);
  const tips = [new THREE.Vector3(-0.7, 0.2, -2.4), new THREE.Vector3(0.7, 0.2, -2.4)],
    fx = createRaceEffects(scene, car, tips, -1);
  fx.update(1 / 60, 1);
  const flame = car.getObjectByName('NitroExhaust')!;
  assert(flame.visible);
  assert.equal(flame.children[0].position.z, -2.4);
  assert(new THREE.Box3().setFromObject(flame).min.z < -3.8);
  for (let i = 0; i < 1000; i++)
    fx.impact(new THREE.Vector3(1, 2, 3), new THREE.Vector3(1, 0, 0), 40);
  fx.update(1 / 60, 0);
  const particles = scene.children.find((o) => o instanceof THREE.Points) as THREE.Points;
  assert.equal(particles.geometry.getAttribute('position').count, 260);
  assert([...particles.geometry.getAttribute('position').array].every(Number.isFinite));
  fx.reset();
  assert(!flame.visible);
});
test('a four-car pileup against the curved barrier resolves both wall and car penetration', () => {
  const track = makeTrack(),
    q = track.at(100);
  const bodies = [9.5, 10.5, 11.6, 12].map((lane, i) => ({
    x: q.p.x + q.right.x * lane,
    z: q.p.z + q.right.z * lane + (i === 3 ? 2 : 0),
    yaw: Math.atan2(-q.t.x, -q.t.z) + (i === 3 ? 0.1 : 0),
    vx: 3,
    vz: -35,
  }));
  solveCarContacts(bodies, (b) => resolveTrackBarrier(track, b, q.index));
  for (const [i, body] of bodies.entries()) {
    assert(wallPenetration(track, body, q.index) < 0.002);
    for (const other of bodies.slice(i + 1)) assert((carContact(body, other)?.depth || 0) < 0.002);
  }
});
test('glass cracking is driven by hard impacts and resets with a new race', () => {
  const root = new THREE.Group(),
    body = new THREE.Group();
  body.name = 'BodyShellAssembly';
  root.add(body);
  const material = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.4 }),
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  body.add(mesh);
  const rig = createDamageRig(root);
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>',
  };
  material.onBeforeCompile(shader, undefined);
  assert.equal(shader.uniforms.uCrackStrength.value, 0);
  rig.hit(new THREE.Vector3(0, 1, 1), new THREE.Vector3(0, 0, -1), 30);
  assert(shader.uniforms.uCrackStrength.value > 0);
  rig.reset();
  assert.equal(shader.uniforms.uCrackStrength.value, 0);
});
