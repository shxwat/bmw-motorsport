# Historic BMW collection

Added two independently authored classic BMWs to the selectable collection and the 12-car race field:

- **M3 E30**: the original M3 road shape with Group A roots. White paint and procedural M-colour stripes by default. The source's posed front-wheel steering is baked out while preserving its measured axles and camber.
- **2001 M3 GTR E46**: wide body, bonnet vents, wing and authored blue/silver **#42** race livery. The procedural #01 stripes/door plate are deliberately omitted on this model. Its displayed 444 hp is the race-trim figure; gameplay remains the shared arcade tuning system.

The existing M5 F90, M4 G82, Z4 GT3 and E36 M3 remain available. Every model now appears among the rivals. Collection loading counts, garage numbering and browser verification derive their IDs from the collection instead of a fixed four-model list. Model paint choices persist independently while switching. On portrait phones the compact car heading and raised preview leave the six-model selector unobstructed.

## Asset preparation

The CC BY 4.0 source authors, links and derivative descriptions are in `public/cars/LICENSE.md`, `manifest.json` and the in-game credits page. Embedded author metadata is retained in both GLBs. New models total approximately **2.14 MB**, reduced from **13.91 MB**. WebP textures are capped at 1024 px and geometry uses Meshopt compression without polygon simplification. Source node names and material names are preserved for reproducible wheel binding.

Reproducible preparation (glTF Transform CLI 4.5.1):

```sh
npx --yes @gltf-transform/cli@4.5.1 optimize SOURCE.glb OUTPUT.glb \
  --compress meshopt --flatten false --join false --instance false \
  --palette false --simplify false --texture-compress webp --texture-size 1024
```

The GTR export contains repeated coplanar copies of some parts. The importer removes only instances sharing the same geometry, material and world transform; transformed wheel instances remain distinct. Imported materials carry an explicit paint role so clearcoated rims are neither recoloured nor decorated as body panels. Livery hooks run once per shared material, preventing duplicate shader declarations.

Imported non-paint finishes use standard PBR materials; clearcoat is reserved for body paint and glazing. Only the dominant shell and wheel meshes enter the shadow pass. Rival distance culling restores only those eligible shadow casters. In the same starting-grid view this reduced rendering from 1,415 draw calls / 3.41M submitted triangles to 838 / 1.85M.

The E30 source combined front indicators and rear lamps in one 10× white emissive material. Those triangles are separated into subdued amber front indicators and red rear lights driven by the brake input.

Each new car has its own chassis length/roof, four geometry-measured suspension mounts, tyre radii, wheel rotation axes, damage rig and cached player model. All models are prepared once before the race controls unlock; selecting a cached car does not fetch a GLB or rebuild a damage rig.

## Historical references

- [BMW M — M3 E30 profile](https://www.bmw-m.com/en/topics/magazine-article-pool/bmw-m3-e30-portraet.html)
- [BMW M Motorsport — E30 touring-car history](https://www.bmw-m.com/en/topics/about-bmw-m-gmbh/motorsport.html)
- [BMW PressClub — 2001 M3 GTR race and road cars, including 444 hp race trim](https://www.press.bmwgroup.com/usa/article/detail/T0229402EN_US/2001-bmw-m3-gtr-race-and-road-cars-to-be-presented-at-legends-of-the-autobahn-concours-d%E2%80%99elegance)

## Verification

Measured mounts are recorded in `tests/fixtures/bmw-wheel-mounts.json`. The physics regression tests exercise every selectable layout settling on four wheels, jumping, landing, and completing a physical barrel roll on each side kicker. Material regressions cover shared paint shaders, untouched rim finishes and the preserved GTR livery.

Production build: `/assets/main-BWaVPbOc.js`. All final browser runs use this exact build, isolated Playwright Chromium, 1440×900 and ANGLE Metal on an Apple M4. The phone layout was inspected at 390×844. MacBook Air hardware was not separately measured.

| Check          | Result                                               | Racing average | Racing worst frame | Full-run worst frame |
| -------------- | ---------------------------------------------------- | -------------- | ------------------ | -------------------- |
| GTR Quick Race | Victory, 1:57.48, all six models in the 12-car field | 59.994 FPS     | 33.3 ms            | 166.6 ms             |
| E30 Stunt Run  | 5,431 points, four landings, full barrel rotations   | 60.002 FPS     | 16.8 ms            | 183.3 ms             |

Auto quality increased from medium to high at about 11 seconds and stayed high in both runs. Racing averages include all measured active-race frames; full-run maxima retain garage selection/start preparation. The synchronous initial grid-settling hitch remains visible in the full-run figures; these results do not claim zero stalls.

Cold local loading showed the selected M4 after **794.7 ms**, with the entire circuit/grid ready after **2,019.3 ms**. Repeated forward/reverse collection switches took at most **0.5 ms** in the selection handler, fetched no additional GLBs, and retained all tyre bottoms within the ground-clearance tolerance. Post-ready switching frames averaged 60.003 FPS, worst 16.8 ms. With the M5 request intentionally held for three seconds, the M4 was still visible at 641.5 ms.

All 78 tests, TypeScript checking, formatting and the production build pass. Both browser runs report zero errors. Required start, mid-corner, takeoff, airborne, landing and finish screenshots were opened and visually inspected, along with E30 barrel-roll shots and desktop/phone garages. Exact reports and inspection notes are committed in `docs/verification/heritage-{gtr,e30,loading}.json`; full PNGs remain under ignored `qa/verification/phase5-heritage-final-*`.

The first collection candidate missed the frame gate at 57.44 FPS; its unmodified failure report remains in local `qa/verification/phase5-heritage-gtr`. Material/shadow work and source-light calibration preceded the final passing runs above.

```sh
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-heritage-final-loading node scripts/verify-loading.mjs
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-heritage-final-gtr GAME_MODE=quick GAME_CAR=gtr npm run verify:game
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-heritage-final-e30 GAME_MODE=stunt GAME_CAR=e30 npm run verify:game
```
