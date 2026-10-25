# Vehicle presentation, loading and stunt direction

25 October 2026. Follow-up to the collection update recorded in [MOTORSPORT.md](MOTORSPORT.md).

## Root causes and changes

The old M4 CSL already showed dent-like bonnet and bumper highlights when rendered directly from its source GLB, before batching, livery or the damage rig. The release replaces that asset with an independently authored **M4 Competition M Package**, with source attribution and the derivative's hash recorded in [the asset credits](../public/cars/LICENSE.md). It remains one of four selectable models, not a fifth reskin. A new race still repairs actual contact damage.

M4 material binding separates the shell, shared body panels, grille, tyres, rims, calipers, lamps and glass. Lower rear aero and the roof use dark material regions instead of body-coloured chrome-like paint. Transparent physical materials are excluded from paint recolouring, including rival clones. Cars now contain a seated helmeted driver with arms, gloves and a harness, batched into four cabin draws with shared geometry. The garage uses native antialiasing; race postprocessing retains SMAA.

The selected M4 no longer waits for the original M5's Draco decoder. The editable M5 source loads separately from the persistent race actor. The physics/WASM implementation is a separate asynchronous chunk, while the shared fixed-step constant remains available immediately. The selected GLB has a high-priority preload and appears before the remaining grid finishes preparation.

Previously every selection cloned the model, rebuilt its damage panels, disposed materials, hid the canvas and warmed the whole field again. Four prepared player models now retain their own materials, livery, damage rig and measured rest height. Both race and garage shader variants are warmed once. Switching rebinds the physics wheel/chassis profile and exhaust anchors without fetching an asset or hiding the canvas. Rest height is measured before parenting; using a mounted world-space box had included the previous car's height and could sink tyres after repeated switches.

## Film direction and circuit presentation

Each of the six ramps has a distinct primary shot: rear-quarter launch tracking, lateral barrel profile, front-quarter tracking, rear barrel chase, wide gap reveal and an anchored telephoto flyby. Repeated attempts alternate angles. The camera follows the interpolated chassis centre, holds the horizon, stays above terrain and eases back to the unchanged chase spring. Barrel shots choose the side toward which the painted roof rotates, avoiding a close-up of the plain undertray. Foreground traffic triggers a damped camera lift so an opponent’s cabin cannot fill the lens. Rotation, airtime and landing still come from the physical car. A timed Stunt Run lets an already active final stunt reach real contact before results, with a five-second simulation cap; the clock stays capped at 90 seconds. Hot-lap stunt approaches centre the wheel pair on the ramp instead of holding a passing-line offset.

Braking boards and fence supports are moved out of the 32 m asphalt corridor to the widened barrier line. The generic box skyline is removed from the circuit. Terrain colour varies smoothly in world space and the grass texture has less contrast, reducing the oversized striped/checkered appearance. The circuit, road mesh, ramps and physical race rules are retained.

## Reproduction and evidence

Run the browser checks sequentially; concurrent GPU workloads and video encoding invalidate frame measurements:

```sh
npm test
npm run typecheck
npm run format:check
npm run build
npm run preview -- --host 127.0.0.1 --port 5183 --strictPort
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-refined-loading node scripts/verify-loading.mjs
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-refined-quick GAME_MODE=quick GAME_CAR=m4 npm run verify:game
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-refined-stunt GAME_MODE=stunt GAME_CAR=m4 npm run verify:game
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-refined-gp GAME_MODE=gp GAME_CAR=m5 npm run verify:game
GAME_URL=http://127.0.0.1:5183 node scripts/record-cinematics.mjs
```

The loading check cycles all four models twice, checks tyre clearance and visible/ready state, records handler and next-frame times, and rejects additional GLB requests. A second cold context delays the original M5 request by three seconds and requires the selected M4 to remain visible while the grid waits. Camera regressions check six distinct framed shots, safe clearance, roof-side framing on both kicker directions, foreground traffic clearance, repeated-attempt variation, continuous handoff and preservation of chase state. The existing physical suspension, collision, lap and stunt tests remain in the suite.

The gameplay runner records start, corner, takeoff, airborne, landing and finish, plus each distinct cinematic encountered in the actual lap. The Stunt Run gate requires a complete physical barrel roll. The montage is recorded separately from performance runs and cuts three five-second sections of actual gameplay; it does not animate the car for a trailer.

## Final verified build

All three modes, the cold-loading regression and the demo use **`/assets/main-GTmYJI7m.js`**. All required start/corner/takeoff/airborne/landing/finish captures were inspected, along with all four garage models. No browser errors occurred. **75 tests pass**, with typecheck, formatting and production build passing.

| Event / selected model | Average racing FPS | Worst racing frame | Worst full-run frame | Navigation to ready |
| --- | ---: | ---: | ---: | ---: |
| Quick Race / M4 Competition | 60.002 | 16.8 ms | 183.4 ms | 1739 ms |
| Grand Prix / M5 Competition | 59.957 | 33.4 ms | 166.7 ms | 1549 ms |
| Stunt Run / M4 Competition | 60.002 | 16.8 ms | 216.7 ms | 1950 ms |

Quick Race wins in **1:59.17**; the M5 completes all three GP laps in **5:40.82**. Stunt Run scores **4,075 points** from three landings; the first verified barrel rotation is **7.77 radians**, above a complete turn. The twelve-car field retains all four model IDs and the live classification retains its rows.

The separate cold-loading run renders the selected M4 at **870 ms**, with the entire grid ready at **1874 ms**. Eight repeated selections have handlers at or below **0.4 ms**, and no selection fetches another GLB. Its post-ready rAF window averages 60.003 FPS with a 16.8 ms maximum. With the M5 request deliberately delayed by three seconds, the M4 still appears at **512 ms**, before grid readiness at **4279 ms**. The delayed-load screenshot was inspected.

These are loopback measurements on **Apple M4 / ANGLE Metal, 1440×900, DPR 1**, not WAN loading times or a MacBook Air benchmark. The raw full-run maximum includes menu/countdown and synchronous initial grid settling. That one-time preparation can still hitch; the results do not claim zero stalls. The racing window excludes no active-race warm-up frames. All modes reach automatic high quality.

Reports: [Quick Race](verification/polish-quick.json), [Grand Prix](verification/polish-gp.json), [Stunt Run](verification/polish-stunt.json), [loading / delayed M5](verification/polish-loading.json). Screenshots remain under `qa/verification/phase5-refined-*/`.

The silent **15-second, 1440×900, 25 fps** gameplay montage contains three actual five-second clips: barrel profile, front-quarter jump and rear barrel chase. Video capture and encoding run after the benchmarks close. Its shot captures, handoffs and landings were inspected. Local files: `qa/demo/polish/m-drive-cinematics.mp4`, `capture.json`, the three source shot PNGs and inspection frames. No car animation is authored for the demo.

A failed earlier candidate froze a live barrel at the Stunt Run deadline; its failure report remains at `qa/verification/phase5-polish-release-stunt/failure.json`. The timed-flight grace regression and the later completed run address that failure; it is not counted as a passing run.
