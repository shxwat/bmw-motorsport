import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padControls, stickAxis } from '../race/ui/gamepad.ts';
import { cornerAdvice, surveyCorners } from '../race/modes/corner-guide.ts';
import { racePlan } from '../race/modes/racing-line.ts';
import { makeTrack } from '../race/track/path.ts';
import { CIRCUITS } from '../race/track/circuits.ts';
import { makeVehicle } from '../race/vehicle/state.ts';
import { roadLevels } from '../race/audio/road-mix.ts';
import { contactSlip, slideFraction, corneringStiffness } from '../race/physics/tyres.ts';
import { DriverControls } from '../race/physics/handling.ts';

test('a centred controller stays neutral, positive x is right and triggers use partial travel', () => {
  assert.equal(stickAxis(0.065), 0);
  assert.equal(stickAxis(-1), -1);
  assert.equal(stickAxis(1.1), 1);
  const buttons = Array.from({ length: 16 }, () => ({ value: 0, pressed: false, touched: false }));
  const pad = { axes: [0.002], buttons };
  assert.equal(padControls(pad).active, false);
  pad.axes[0] = 0.7;
  buttons[7].value = 0.5;
  const { drive } = padControls(pad);
  assert.ok(drive.steer < -0.6 && drive.steer > -0.7);
  assert.ok(drive.throttle < 0.5 && drive.throttle > 0.45);
  assert.equal(drive.analog, true);
  buttons[14].pressed = true;
  assert.equal(padControls(pad).drive.steer, 1);
  assert.equal(padControls(pad).drive.analog, false);
});

test('steering preferences change the build-up of lock without changing left and right symmetry', () => {
  const step = (response: DriverControls['response'], steer: number, analog = false) => {
    const driver = new DriverControls();
    driver.response = response;
    return driver.step({ throttle: 1, brake: 0, steer, handbrake: false, analog }, 22, 1 / 60)
      .steer;
  };
  assert.ok(step('direct', 1) > step('balanced', 1));
  assert.ok(step('balanced', 1) > step('smooth', 1));
  assert.ok(step('balanced', 1, true) > step('direct', 1));
  assert.equal(step('balanced', 1), -step('balanced', -1));
});

test('the tyre frame follows steering and has compliant, load-sensitive breakaway', () => {
  const a = 0.17;
  for (const speed of [-18, 0, 11, 38]) {
    assert.ok(Math.abs(contactSlip(speed * Math.cos(a), speed * Math.sin(a), a)) < 1e-9);
  }
  assert.ok(contactSlip(30, 0, a) < 0);
  assert.ok(slideFraction(0.18, true) < slideFraction(0.18, false));
  assert.equal(slideFraction(-0.17, false), slideFraction(0.17, false));
  assert.ok(corneringStiffness(32, 1.2, 0, true) > corneringStiffness(32, 0.6, 0, true));
  assert.ok(corneringStiffness(32, 1, 0, true) > corneringStiffness(32, 1, 1, true));
});

test('road sound follows traction, standing water, loose ground and suspension contact', () => {
  const car: Parameters<typeof roadLevels>[0] = {
    state: makeVehicle(),
    grounded: 4,
    wheelSpin: new Float32Array(4),
    slipAngles: new Float32Array(4),
    lateralG: 0,
    surface: undefined,
    handbrakeEngaged: false,
  };
  assert.ok(Object.values(roadLevels(car, false)).every((v) => v === 0));
  car.state.speed = 33;
  const dry = roadLevels(car, false);
  assert.ok(dry.tarmac > 0 && dry.wind > 0 && dry.spray === 0 && dry.gravel === 0);
  assert.ok(roadLevels(car, true).spray > 0);
  car.slipAngles[2] = 0.24;
  assert.ok(roadLevels(car, false).skid > 0);
  car.surface = 'dirt';
  assert.ok(roadLevels(car, false).gravel > dry.tarmac);
  assert.equal(roadLevels(car, false).skid, 0);
  car.surface = 'water';
  assert.ok(roadLevels(car, false).spray > roadLevels({ ...car, surface: undefined }, true).spray);
  car.grounded = 0;
  assert.deepEqual(roadLevels(car, true), {
    wind: dry.wind,
    tarmac: 0,
    skid: 0,
    gravel: 0,
    spray: 0,
  });
});

test('corner coach calls the right turn on the GP straight and accounts for grip', () => {
  const track = makeTrack();
  const corners = surveyCorners(track, 'alpine');
  const first = corners.find((c) => c.distance > 100)!;
  assert.equal(first.direction, 'right');
  const dry = cornerAdvice(corners, track.length, first.distance - 20, 42)!;
  const wet = cornerAdvice(corners, track.length, first.distance - 20, 42, 0.74)!;
  assert.equal(dry.brake, true);
  assert.ok(wet.kph < dry.kph);
  assert.equal(cornerAdvice(corners, track.length, first.distance - 20, 12)?.brake, false);
});

test('each course carries a bounded racing line and braking profile across the finish', () => {
  for (const circuit of CIRCUITS) {
    const track = makeTrack(circuit.points, circuit.theme === 'rally');
    const plan = (d: number) => racePlan(track, d, circuit.theme === 'pass');
    const first = plan(0),
      last = plan(track.length - 0.001);
    assert.ok(Math.abs(first.speed - last.speed) < 0.05);
    assert.ok(Math.abs(first.lane - last.lane) < 0.05);
    let braking = 0;
    for (let d = -40; d < track.length; d += 4) {
      const s = plan(d);
      assert.ok(s.speed > 4 && s.speed <= 59);
      assert.ok(Math.abs(s.lane) < 3.401);
      assert.ok(s.speed ** 2 - plan(d + 4).speed ** 2 < 2 * 4 * 10);
      if (s.braking > 1) braking++;
    }
    assert.ok(braking > 10);
  }
});
