# Racing foundation rebuild

The subsequent [Motorsport collection update](MOTORSPORT.md) adds four selectable BMW assets in total, a twelve-car field, a 32 m circuit and revised stunt presentation. Its release validation and model credits are recorded separately below the original phase history.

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

`legacy-*` modules preserve the old planar implementation only as regression fixtures. The physics phase removes their runtime use; the game uses the native Rapier vehicle controller.

## Browser verification

Run `GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase0-refactor npm run verify:game` against a production preview. The script owns an isolated Chromium instance and drives the same hot-lap controls available to a player. PNGs and a JSON frame-time report are saved in `qa/verification/<phase>/`.

The fixed test viewport is 1440 × 900 at DPR 1. The current machine reports Apple M4 (`Mac16,1`) with the ANGLE Metal renderer. This is not evidence of MacBook Air performance on every configuration.

The current runner reports three explicit measurement windows. `fullRun` retains every sampled frame after circuit/shader prewarming, including the intro, countdown and screenshot overhead. `racing` contains every active racing frame, without a warm-up exclusion. `steady` preserves the historical calculation that drops the first 120 samples for comparison only. The headline `averageFps` uses `racing`, while headline `worstFrameMs` uses `fullRun`, so startup spikes cannot disappear from the worst-frame result. The report also records navigation-to-ready time, hardware, quality transitions, long tasks and individual slow frames. Loading before prewarming completes is represented by `readyMs`, not included in the frame-rate window. Earlier phase reports retain their original measurement semantics.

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

## Phase 4 implementation

The local CC0 **Kloppenheim 06 (Pure Sky)** HDRI by Greg Zaal and Jarod Guest is loaded with RGBELoader, convolved with PMREM, and used for the sky and real-time material reflection sampling. Source/license/hash are bundled in `public/environments/LICENSE.md`; no external asset host is needed during gameplay. The race defaults to Marina Bay Blue, with restrained paint micro-normals, clearcoat 1, roughness 0.11 and tinted glass.

`postprocessing` is pinned to **6.39.5**. The HDR pipeline has explicitly selected light/flame bloom, a radial-motion effect, AgX tone mapping, SMAA and subtle vignette/contrast. Paint meshes are not selected for bloom. The SMAA shader variant stays compiled while quality tiers change, avoiding quality-switch shader compilation. The player-following directional shadow snaps in light-space texels rather than a coarse world grid.

The road is 24 m wide. Kerbs, painted edge lines, runoff, physical barriers, fencing and the venue gantry share the wider corridor dimensions. The asphalt repeats every 8 m and has separate tangent-space normal and roughness maps. High/medium/low settings adapt to sustained measured frame time, with a ceiling after a tier fails so the game does not repeatedly oscillate into an expensive tier.

The long browser regression exposed an off-track failure that unit laps had missed: cars launched over a barrier could fall through the visual ground. Rendering and collision now share the physical terrain triangles, including the excavation for the underpass. A car thrown beyond the barrier has a dedicated terrain-landing regression. Genuine out-of-bounds cases use checkpoint recovery; this does not clamp normal driving poses to the road. The player receives a visible 3 s penalty; rivals use the same recovery boundary.

The scripted driver uses speed-scaled pure-pursuit steering, instead of applying a fixed heading-error gain to the native suspension vehicle. Side-kicker air leveling waits for a complete roll (with a safety timeout) so wider-road surface variations do not prematurely cancel a barrel roll.

Phase 4 browser gate: two laps finished in **4:10.72**, **60.00 average gameplay FPS**, **16.8 ms worst gameplay frame**, **16.7 ms p95**, no browser errors. The separate startup log records a **500 ms frame at race time 0**, before the two-second warm-up exclusion; it is not counted as smooth gameplay. Auto quality advanced from medium to high without an in-race spike. All six required screenshots inspected; 55 tests pass.

## Phase 5 implementation

Quick Race ends after one lap; Grand Prix after three; Stunt Run ranks banked stunt points after a 90-second race clock. The garage selects the event, and the HUD/results show the matching lap target, remaining time or score. All modes use an eight-car physical grid with seven named rivals, independent paint/number liveries, three tunes, brake lamps and per-car nitro exhausts.

Rivals issue normal steering, throttle, brake and nitro commands to their dynamic Rapier cars. Speed-scaled pursuit follows the racing line, traffic planning chooses an available passing lane, and rubber-banding adjusts target pace within a bounded range. Ramp approaches keep both wheel pairs on the deck or fully clear of its side. Stunt showcase controls deliberately choose the side kickers; manual driving remains available at any time.

Checkpoint recovery preserves earned score, damage and nitro. Backward recovery subtracts distance from lap progress, preventing repeated resets from farming laps. A stalled car has a timed recovery only when attempting to drive. Stunt airtime stops at the first physical tyre or chassis/roof contact; a flipped car cannot collect airtime while resting on the track. Body contact uses Rapier geometric contact distances, including contact skin, rather than relying on transient solver-contact arrays.

The enlarged grid compiles its complete car/effect shaders while the circuit is loading. Exhaust cross-planes are merged by outlet, distant rivals stop casting dynamic shadows, and impact damage queries a rest-mesh spatial index and updates only touched triangle normals. The shadow/render quality controller can cautiously retry a failed tier after an increasing 45–180 second backoff, so an expensive start does not lock the entire race to low quality.

66 tests cover the preserved legacy cases plus physical suspension/contact, every ramp, barrel completion using the actual GLB wheel mounts, roof-contact scoring, eight-car three-lap races, passing/pace rules, mode completion, checkpoint accounting and rendering assets. The browser runner drives real controls and records the live takeoff/airborne/landing states; Stunt Run additionally requires a complete scored barrel roll before touchdown.

Profiling the enlarged field identified a 25 ms garbage-collection pause. The live classification now retains its eight DOM rows across reordering, and hidden/unchanged stunt text no longer rebuilds DOM every frame. AI look-ahead reuses tangent vectors instead of creating full road points, and each driver reuses its traffic records. A regression checks exact angle equivalence across circuit wrap. Bench-only per-stage timings preserve evidence of any remaining slow frame; normal gameplay does not allocate profiling records.

Phase 5 browser gate: all three modes finish with eight dynamic cars, retained classification rows and no browser errors. All six required live screenshots in every mode were inspected; Stunt Run additionally captures a scored barrel roll (9.86 radians before touchdown). Quick Race finishes in **2:12.83**, Grand Prix in **6:15.32**, and Stunt Run ends at **90.00 s** with **3,621 points**.

| Mode                | Average FPS | Worst gameplay frame | p95 frame |
| ------------------- | ----------: | -------------------: | --------: |
| Quick Race / 1 lap  |      59.996 |              33.4 ms |   16.7 ms |
| Grand Prix / 3 laps |      59.992 |              33.3 ms |   16.7 ms |
| Stunt Run / 90 s    |      60.002 |              16.8 ms |   16.7 ms |

These are unprofiled runs on Apple M4, 1440×900 DPR 1. The first 120 rAF samples are excluded from the gameplay statistics; the separate spike log retains the approximately **200 ms startup frame** and the startup main-thread tasks. No gameplay main-thread task above 50 ms is observed in these final runs. The earlier GP had a 133.4 ms gameplay spike; after allocation reductions the repeated full GP records 33.3 ms worst. This is measured evidence on the current machine, not a claim of zero dropped frames or verified performance on an untested MacBook Air. All 66 tests, typecheck, formatting and production build pass.

Final video inspection exposed a units mismatch: the chase spring advanced in real seconds while velocity feed-forward still used unscaled simulation velocity during slow motion. Feed-forward now scales with the physics time scale. A regression checks camera stand-off at 1×, 0.25× and 0.2×. Subsequent Quick Race and Stunt Run browser runs pass; video frames through the cinematic-to-chase handoff retain the full car in frame. The three-lap GP benchmark above precedes this camera-only correction; its mode/physics logic is unchanged. The final silent H.264 demo is approximately 10 seconds at 1440×900/25 fps, recorded separately from performance measurement in `qa/demo/m-drive-stunt-10s.mp4`.

## Fresh final-build verification — 24 October 2026

The complete final game at `6152d0a`, including the slow-motion camera correction, was rebuilt and verified again in all three modes. All 66 tests, typecheck, formatting and production build pass. This verification changes reporting only; the phase implementation commits remain intact.

| Mode                | Average racing FPS | Worst racing frame | Worst full-run frame | Racing p95 | Navigation to ready |
| ------------------- | -----------------: | -----------------: | -------------------: | ---------: | ------------------: |
| Quick Race / 1 lap  |             59.915 |            50.0 ms |             183.4 ms |    16.8 ms |              5.20 s |
| Grand Prix / 3 laps |             59.997 |            33.4 ms |             166.7 ms |    16.7 ms |              5.13 s |
| Stunt Run / 90 s    |             60.002 |            16.8 ms |             183.3 ms |    16.8 ms |              5.54 s |

These racing figures exclude no active-race warm-up frames. The full-run worst includes countdown/startup after circuit prewarming; loading before measurement is recorded separately. Quick Race contains a 65 ms main-thread task around race time 58.77 s and a 50 ms rAF interval; that hitch remains in the report. GP and Stunt Run contain no observed racing main-thread task above 50 ms. All runs begin on medium and advance to high quality, at 1440×900 DPR 1 on Apple M4/ANGLE Metal. They meet the average 60 FPS target on this machine; they do not establish zero dropped frames or MacBook Air performance.

Quick Race completes in **2:12.83**, GP completes all three laps in **6:15.32**, and Stunt Run ends at **90.00 s** with **3,621 points**, three landings and a **9.86-radian scored barrel roll**. All three retain eight physical cars and eight classification rows and finish without browser errors. All six required screenshots in each run were inspected, plus the Stunt Run barrel-roll image. Captured flight has zero wheel contacts; the perfect landing has four. The complete car remains visible through the cinematic and return to chase view.

Reports with raw spikes, hardware and inspection notes: [Quick Race](verification/phase5-recheck-quick.json), [Grand Prix](verification/phase5-recheck-gp.json), [Stunt Run](verification/phase5-recheck-stunt.json). Live PNGs remain under `qa/verification/phase5-recheck-{quick,gp,stunt}/`. The separately recorded 10-second clip and its airborne/camera-handoff frames were also inspected; video encoding was never run alongside these benchmarks.
