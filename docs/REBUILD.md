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
