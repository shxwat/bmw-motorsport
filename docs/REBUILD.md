# Racing foundation rebuild

Each phase is a separate commit. A phase must pass its automated checks and an inspected browser run before the next phase changes begin.

## Phase gates

0. **Refactor**: readable domain modules; unchanged legacy behaviour; existing 35 tests, typecheck, production build; baseline and refactored browser laps.
1. **Physics**: pinned Rapier 3D, dynamic chassis and raycast suspension, road trimesh and physical walls, all-car rigid-body contacts, 60 Hz interpolation, arcade assists and wheel poses. Retired planar code may remain as legacy regression fixtures but must not drive the game.
2. **Feel**: spring camera, speed/nitro FOV and shake, smoke/skids/scrapes, impact-local damage and crash feedback.
3. **Stunts**: 4–6 physical ramps, real airborne motion, cinematic slow motion, landing/rotation scoring and nitro rewards.
4. **Look**: bundled licensed CC0 HDRI, AgX, selective bloom/SMAA, physical road maps, wider road and measured automatic quality tiers.
5. **Modes/field**: one-lap Quick Race, three-lap Grand Prix, timed Stunt Run and seven physical AI rivals.

## Architecture

- `race/physics/`: collision and world-step code.
- `race/vehicle/`: driving state, wheel/model binding, damage and geometry batching.
- `race/track/`: path, ribbon geometry, venue, scenery and materials.
- `race/camera/`: intro and follow-camera controllers.
- `race/fx/`: pooled effects, contact shadows and render passes.
- `race/audio/`: synthesised driving audio.
- `race/ui/`: telemetry/minimap rendering and styles.
- `race/modes/`: race-field rules, traffic planning and showcase inputs.
- `race/game.ts`: orchestration; `race/main.ts` is the entry point.

`legacy-*` modules identify the current planar implementation explicitly. The physics phase replaces their runtime use, rather than disguising the old solver behind a new API.

## Browser verification

Run `GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase0-refactor npm run verify:game` against a production preview. The script owns an isolated Chromium instance and drives the same hot-lap controls available to a player. PNGs and a JSON frame-time report are saved in `qa/verification/<phase>/`.

The fixed test viewport is 1440 × 900 at DPR 1. The current machine reports Apple M4 (`Mac16,1`) with the ANGLE Metal renderer. This is not evidence of MacBook Air performance on every configuration.

Before stunts exist, takeoff/airborne/landing captures are explicitly unavailable, not fabricated. Once physical ramps and event telemetry exist, the same runner captures those milestones as well as race start, mid-corner and finish.

Phase 0 baseline: 59.75 average FPS, 416.7 ms worst frame, 16.7 ms p95; two laps finished in 4:00.31 with no browser errors. The worst frame is logged even though average FPS is close to 60. Subsequent physics/render work must address spikes, not hide them behind the average.

Phase 0 refactored build: 60.00 average FPS, 16.8 ms worst frame, 16.7 ms p95; two laps finished in 4:00.33 with no browser errors. Start, corner and finish PNGs were inspected. The 19 mechanically moved engine modules retain identical executable ASTs; all 35 legacy tests, typecheck, formatting and production build pass. The baseline and second run can differ in cache/warm-up effects; the refactor is not claimed as a fix for the underlying physics or rendering spikes.

## Phase 1 implementation

`@dimforge/rapier3d-compat` is pinned to **0.21.0**. `physics/engine.ts` owns a 60 Hz Rapier world, 1450 kg dynamic chassis bodies, CCD, compound chassis colliders and four native `DynamicRayCastVehicleController` suspension rays per car. All competitors run the same physical engine. The visual road and road collider use the shared `track/ribbon.ts` triangles; fixed wall colliders cover the entire circuit. There is no runtime SAT car separation, road-height pose clamp, kinematic rival movement or synthetic body roll.

The arcade layer applies forces, impulses and torques: lateral grip assistance, reduced rear friction during a drift, speed-dependent downforce, airborne pitch/roll input and a damped torque-based flip recovery. Render positions, quaternions, wheel travel, wheel rotation and steering interpolate between fixed snapshots. Wheel mount/radius data comes from the shipped model, with its measured axle/camber retained.

`tests/physics.test.ts` exercises suspension equilibrium, acceleration/braking pitch, corner roll, vertical falling/landing, car momentum transfer, 75 m/s wall contact with CCD, flip recovery, interpolation, a complete circuit and a physical four-car two-lap race. The original planar tests are retained as legacy regression fixtures; those solvers no longer drive gameplay.

Phase 1 browser gate: two laps finished in **3:29.08**, **60.00 average FPS**, **16.8 ms worst**, **16.7 ms p95**, no browser errors (Apple M4, 1440×900 DPR 1). Start, corner and finish images inspected. 42 tests pass. Stunt captures remain unavailable until Phase 3.

## Phase 2 implementation

The chase camera uses a critically damped spring with chassis-velocity feed-forward, preventing the old follow distance from growing with cruising speed. FOV grows from 60° to 85°, with a separate nitro punch, high-speed vibration and contact kick. The fixed physics step remains independent of camera rendering; heavy impacts briefly slow simulation to 0.2×.

Nitro now earns a much larger recharge from grounded drifting than passive recharge. Clean near misses award charge with a per-rival cooldown; stunt/landing rewards connect in Phase 3. Exhaust flames, animated peripheral speed streaks, radial sampling and an engine pitch jump accompany boost. Rear-wheel contact points emit pooled expanding smoke and connected tyre-mark ribbons; airborne wheels cannot leave marks. Rapier manifold contacts drive scrape sparks and impact-local panel/glass damage.

Additional checks cover spring stability at 30/60/120 Hz, nitro energy rules and smoke/ribbon emission from physical wheels with bounded buffers. The browser runner additionally captures and checks a manual nitro launch, handbrake drift and wall crash after its timed lap measurement.

Phase 2 browser gate: two laps finished in **3:34.42**, **60.00 average FPS**, **16.8 ms worst**, **16.7 ms p95**, no browser errors. Six captures inspected: grid, corner, finish, nitro, drift and a fresh heavy impact. The heavy-impact check observes active slow motion and new damage, rather than accepting old damage. 46 tests pass, including bounded drift yaw.

## Phase 3 implementation

Six curved, physical ramp decks share their geometry between rendering and collision: Air Gate, Roll Line, Sky Bridge, Sidewinder, Underpass Leap and Final Flight. Side kickers add a torque impulse for an exaggerated barrel roll. The underpass removes the actual road triangles and terrain cover; a raycast at its centre hits the lower underpass floor instead of an invisible road.

A takeoff requires a real loss of wheel contact, upward velocity and proximity to a ramp. The player gets 0.25× simulation speed for 1.2 real seconds, a separate orbit camera, letterbox bars and a bass sweep. The chase spring keeps running during the cut, blends back before landing, and tracks vertical aim immediately so the landing does not leave the car below the frame. Air control includes damped leveling assistance; the first second of a barrel roll preserves the trick momentum.

Airtime and completed rotations earn points. Four wheel contacts within 15° of level award PERFECT LANDING and 45% nitro. Other landings award a smaller recharge. All six launch/landing cases, both barrel rolls, the real gap and landing rewards have physics tests. Multi-car tests query solved shape poses rather than cached pre-solve manifold depths. Wheel rays ignore only their own chassis, allowing physical tyre contact with other cars. A blocked showcase driver reverses using normal controls, and resetting a car clears its recovery state.

The scripted driver limits its underpass approach speed so the landing zone ends before the following tight bend. The whole-circuit assertion allows lateral flight within the usable road width rather than demanding the earlier ground-only centreline tolerance; it still requires the entire car to fit on asphalt.

Phase 3 browser gate: two laps finished P3 in **4:07.27**, **60.00 average FPS**, **16.8 ms worst**, **16.7 ms p95**, no browser errors. All six required captures inspected. Live telemetry confirms zero wheel contacts during takeoff/flight and four contacts on a perfect landing; 1.98 s airtime earned 1,194 points. 50 tests pass.
