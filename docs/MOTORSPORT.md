# Motorsport collection update

Historical verification for commit `c6e2449` (24 October). The current M4 Competition, cached loading and six-shot film direction are described in [POLISH.md](POLISH.md).

This pass adds three distinct authored BMW assets to the existing M5: the G82 M4 CSL, E89 Z4 GT3 and E36 M3. All four can be selected in the garage and driven. The twelve-car single-player field mixes all four models, with eleven AI drivers and independent paint/livery materials. Arcade setups remain fictional game tuning.

## Vehicle binding

`race/vehicle/roster.ts` loads the locally bundled Meshopt GLBs. It decodes quantized vertex attributes before baking transforms, preserves mirrored-node winding, removes the E36's original display floor, and batches compatible geometry by material. Each wheel is split from its source geometry and gets a measured centre, cambered axle and rolling radius. The Z4 shares outer tyres with its chassis material; connected-island extraction recovers the four complete tyres without cutting body panels or rotating nearby air ducts.

Garage selection rebinds the raycast controller's connection points and radii and adjusts the chassis footprint. Each chassis owns its mount data, so changing one car cannot mutate the defaults or another car. The persistent player root keeps exhaust/effect anchors attached; old per-car damage geometry, materials and livery textures are disposed. Selecting another model warms its full race/shadow/post shaders before Start unlocks. Best-lap keys are separate per model, setup and event.

Additional model sources, authors, licence links and SHA-256 hashes ship in [the asset credits](../public/cars/LICENSE.md) and the in-game credits page. Source GLBs are unchanged; normalization, wheel separation, material tuning, liveries and damage are runtime adaptations.

## Circuit and stunts

The asphalt corridor is now **32 m wide**. Kerbs, runoff, barrier colliders, fencing, advertising and overpass supports follow the wider corridor. AI has six passing-lane targets. The venue uses Motorsport gantry/pit signage, lower distant buildings and restrained tunnel lighting; the oversized procedural rock towers and cyan ramp lighting are removed.

All six ramp surfaces still share their triangles with Rapier collision. Their presentation now uses anti-slip steel decks, bolted panel seams, tyre deposits, painted arrows, hazard edges and instanced steel bracing. Decorative bracing stays below/outside the usable deck.

Jump and barrel shots use different lenses and eased entry/exit. The target follows the interpolated chassis centre, keeping the car framed while it rotates. Barrel shots use a low hero angle with a track-height camera floor; the horizon stays upright. Flight remains physical. A bounded roll-rate torque assist helps complete the first barrel rotation, then hands back to leveling; actual contact ends airtime and partial rotations cannot earn a completed-roll reward. Landing adds a bass thump, camera kick and pooled dust only from contacting tyres.

## Validation

The suite now contains 69 tests. Additional regressions cover complete wheel-island extraction without rotating body/duct geometry, every measured BMW layout settling/jumping/landing, both barrel kickers for all four layouts, and preserving other cars' wheel defaults during a garage swap. The full twelve-car three-lap physical race is also exercised.

The browser runner selects and captures all four garage models, then drives the chosen car with the normal hot-lap controls. It captures start, corner, ramp approach, takeoff, flight, landing and finish; Stunt Run additionally requires a genuinely completed scored barrel roll. Reports include the built entry filename, selected/field model IDs, average racing FPS, unfiltered worst frames, quality transitions, slow stages and browser errors. Benchmarks run sequentially without video encoding.

The first Z4 browser attempt exposed an incomplete roll and a 264 ms first-use render stall. That failed attempt is preserved under `qa/verification/phase5-motorsport-stunt-final/`; it is not reported as a pass. Subsequent changes add roll-rate assistance and selected-model shader prewarming. Final run results and screenshot inspection notes are recorded below once the release gates complete.

## Release browser results — 24 October 2026

All three runs use the same built entry, `/assets/main-3XqVccg1.js`, with 12 physical cars and all four BMW model IDs present. All six required screenshots in every mode were inspected, plus the Stunt Run barrel roll. All four garage model captures were inspected separately. No browser errors occurred.

| Event / selected car | Average racing FPS | Worst racing frame | Worst full-run frame | Navigation to ready |
| -------------------- | -----------------: | -----------------: | -------------------: | ------------------: |
| quick / M4           |             60.002 |            16.8 ms |             349.9 ms |             3364 ms |
| gp / M3              |             60.002 |            16.8 ms |             316.7 ms |             3155 ms |
| stunt / Z4           |             60.002 |            16.8 ms |             450.0 ms |             3190 ms |

M4 Quick Race finishes P4 in **2:05.57**. M3 E36 wins all three GP laps in **5:48.25**. Z4 GT3 wins Stunt Run with **5,217 points**, four landings and a **8.47-radian completed barrel roll**. Every run reaches high automatic quality. The racing window excludes no active-race warm-up frames. The full-run maximum includes cycling through all four garage models, shader preparation and countdown; those pauses remain visible in the raw report. No active-racing rAF interval exceeds 16.8 ms in these release runs.

Hardware: Apple M4, ANGLE Metal, 1440×900 DPR 1. This is measured evidence on this machine, not a MacBook Air benchmark or a guarantee of zero dropped frames. Final tests: **69 passed**, with typecheck, formatting and production build passing.

Source reports: [Quick Race](verification/motorsport-quick.json), [Grand Prix](verification/motorsport-gp.json), [Stunt Run](verification/motorsport-stunt.json). PNGs remain under `qa/verification/phase5-motorsport-*-release/`.

The new silent M4 CSL demo is actual gameplay, recorded separately from benchmarking, at 1440×900 H.264/25 fps for approximately 10 seconds. Takeoff/barrel, camera handoff and landing frames were inspected. Files: `qa/demo/motorsport/m-drive-stunt-10s.mp4`, `capture.json` and the extracted inspection frames.
