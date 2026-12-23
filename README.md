# M / DRIVE — BMW Motorsport Unleashed

[Play on Cloudflare](https://bmw-motorsport.shashwat11muz.workers.dev/) · [Sport mode](https://bmw-motorsport.shashwat11muz.workers.dev/?fps=120) · [Car studio](https://bmw-motorsport.shashwat11muz.workers.dev/studio)

A Three.js arcade racer with a Rapier 3D vehicle foundation. The original interactive car studio remains at `/studio.html`.

## Garage and race setup

Choose a BMW from the collection or use the left and right arrow keys. Select **Rev engine** to hear the current car. Drag the car to orbit, scroll to zoom and use **Reset view** to restore the camera. **Race setup** shows the route and length of each circuit. Changing tracks reloads the world and restores the selected car, tune, paint, livery and supported mode.

The race display follows the five positions around your car. Each lap has three equal-distance sectors. After the first lap, the split compares your time with your fastest previous time in that sector during the race. The results show the last lap’s splits and finish times to the millisecond. Finish order uses the estimated crossing time within the physics step.

The WebP thumbnails in `public/garage` were rendered from the bundled car models with studio lighting and paint changes. See the [model credits](public/cars/LICENSE.md).

## Race modes

Choose from six actual BMW model assets — F90 M5 Competition, G82 M4 Competition, E89 Z4 GT3, E36 M3, E30 M3 and 2001 E46 M3 GTR — with three arcade setups and six finishes. Race eleven AI rivals. The garage remembers the last circuit you chose. New players start on Alpine GP.

| Circuit | Local route | Distance | Driving conditions |
| --- | --- | --- | --- |
| Alpine GP | `/?track=alpine` | 3.38 km | A permanent circuit with a pit straight, kerbs, grass and gravel traps |
| Old Town | `/?track=city` | 3.93 km | Street racing past shuttered shops, crosswalks, lamp posts and concrete barriers |
| Ridge Rally | `/?track=rally` | 4.68 km | Rutted gravel, five paved sections, two gorge bridges, two water crossings and five muddy stretches |
| Glacier Pass | `/?track=pass` | 4.90 km | Wet switchbacks, an avalanche gallery, ice walls and a 124 m climb |

Ridge Rally has a steel truss bridge and a cable-stayed crossing. Surface grip changes at each wheel, and the tyre ruts affect suspension travel. The co-driver display counts down to turns and recommends a line around mud. The distant ridges and town elevations use [original environment textures](docs/environment-art.md).

Quick Race and Grand Prix run on all four routes. Stunt Run loads a dedicated obstacle layout on Alpine GP at `/?track=alpine&mode=stunt`.

- **Quick Race**: one lap, twelve cars, finish classification.
- **Grand Prix**: three laps with lap timing and a final result.
- **Stunt Run**: a 90-second score attack for airtime, complete barrel rolls and clean landings.

The mixed twelve-car field uses all six distinct GLBs with independent paints and tunes. The E30 defaults to M-colour stripes; the GTR retains its authored #42 race livery. Each model has measured wheel centres, axle orientation and rolling radii, plus a matching chassis footprint. The Z4 importer recovers complete tyre islands from a material merged with the chassis. Clubsport and Drift Works are fictional game setups. This is a single-player browser game with computer rivals.

Selected cars are prepared once and switch without another asset download or shader preparation. The current presentation/loading changes and reproducible checks are documented in [POLISH.md](docs/POLISH.md).

**Customize** opens the selected car's paint, finish, wheel and door number controls. The browser remembers changes separately for each model. The GTR retains its factory #42 artwork. Changing circuit also changes the garage view, lighting and reflections.

Use the top graphics button to cycle through Auto, Sport, High, Medium and Low. **Sport** targets high-refresh displays and can be opened directly with `/?fps=120`. It keeps the full player car, HDR lighting, bloom and wet-road reflections, uses FXAA and limits the race render to about 925,000 pixels. The garage uses High preview resolution. Actual FPS depends on the display, browser and GPU.

## Driving

| Input         | Action                            |
| ------------- | --------------------------------- |
| WASD / arrows | Accelerate, brake/reverse, steer  |
| Space         | Handbrake / drift                 |
| Shift / N     | Nitro                             |
| C             | Chase, bonnet or cinematic camera |
| R             | Checkpoint recovery               |
| H             | Dual-tone horn      |
| Escape        | Pause                             |
| L             | Optional racing line              |

Touch controls provide steering, brake, accelerator, handbrake and nitro. **Watch Hot Lap** uses the same physical car and normal driving commands; a driving input takes control immediately. A short camera orbit introduces the grid before the countdown. Enter / Skip Cinematic skips the camera sequence while preserving the lights.

## Physics and feedback

The race uses pinned **Rapier 0.21.0**: dynamic 1450 kg compound chassis, four native raycast suspension wheels, actual road/terrain trimeshes, fixed barrier colliders, CCD and physical car contacts. Physics runs at 60 Hz; position, orientation and wheel motion interpolate for rendering. No planar bicycle solver, road-height pose clamp or hand-written car separation drives gameplay.

Each car has a calibrated automatic drivetrain with gear and final drive ratios, throttle-dependent shifts, coasting resistance and a launch clutch. Front brake bias, Ackermann steering and rear or split axle drive affect wheel forces. The gearing and torque curves are game approximations.

Glacier Pass has a 16.9 m wet racing surface, gravel runoff, snow cover and tyre spray. A short screen-space reflection pass uses scene depth on medium and high settings. Low quality retains environment reflections.

Arcade forces add grip, drift assistance, speed-dependent downforce, air control and torque-based flip recovery. Body pitch/roll comes from the rigid body and suspension. Wheel axes and mounting points are measured from the model.

In Stunt Run, six physical ramps use anti-slip steel deck panels, bolted seams, hazard edges and batched structural braces, with side kickers and a leap across a real gap above a lower underpass. Takeoff triggers 0.25× simulation for 1.2 real seconds, six ramp-specific film shots with alternate takes, a stable horizon and eased entry/exit, letterbox bars and a bass sweep. Touchdown adds a short bass thump, camera kick and contact-only tyre dust. Airtime stops on real tyre/chassis contact. Four wheels landing within 15° of level earn PERFECT LANDING and extra nitro.

Follow a moving rival closely on a straight to earn up to 14% extra nitro per second. The slipstream fades as you pull alongside, brake or boost. Nitro also earns charge from drifting, clean near misses, stunts and landings. Exhaust jets, speed streaks, radial motion, engine load and camera FOV respond to boost. Tyre smoke, connected skid ribbons, scrape sparks, impact-local dents and glass cracks follow physical contacts. Damage is a bounded arcade deformation effect. A reset preserves damage, charge and earned score; a new race repairs the cars. Out-of-bounds or prolonged stuck recovery applies a time penalty and cannot advance lap progress.

Rivals plan a racing line, select passing lanes, brake for traffic and use nitro on clear straights. Bounded rubber-banding changes target pace through normal controls; rivals are dynamic bodies throughout the race.

## Rendering

Additional BMW model attribution, source URLs and file hashes are in [public/cars/LICENSE.md](public/cars/LICENSE.md); the in-game credits link opens `/cars/credits.html`. Source GLBs remain unmodified. Runtime normalization, wheel separation, material changes and racing graphics are documented there.

Bundled CC0 **Kloppenheim 06 (Pure Sky)** by Greg Zaal and Jarod Guest supplies HDR lighting and paint reflections through RGBELoader/PMREM. [Environment credits and content hash](public/environments/LICENSE.md) ship with the asset. Paint uses physical clearcoat and restrained roughness; glass is tinted.

The pinned **postprocessing 6.39.5** pipeline uses AgX, HDR highlight bloom, SMAA, subtle vignette and radial speed sampling. A tight directional shadow follows the player. The 32 m wide circuit has repeating asphalt normal/roughness maps, kerbs, runoff, Armco, catch fencing, skyline, pit garages and a grandstand with 1,174 instanced spectators. The fictional track is an original layout.

Race-body batching, shared model geometry, independent impact panels, spatial damage queries, instanced scenery, distance-based meshoptimizer triangle reduction, distant-car culling and shadow distance limits bound rendering work. Measured sustained frame time controls high/medium/low quality; slow tiers have increasing retry backoff. Car/effect shaders are prepared while the circuit loads.

The local pine cutout at `public/textures/stone-pine.png` was generated with imagegen. Race engines use edited BMW recordings with RPM crossfades, filtered throttle response, shift cuts and stereo positioning for the nearest three opponents. Wind, tyre, horn and impact effects are generated. See [recording credits and substitutions](public/engines/credits.html) for authors, sources and licences. Each audio file retains its separate Creative Commons licence. Audio unlocks after a start/sound gesture and can be muted in the top bar.

## Deploy to Cloudflare

Production uses Cloudflare Workers Static Assets. From a clean checkout of `main`, run `npm ci` and sign in to the hosting account with `npx wrangler@4.177.0 login` if needed. Run `npm run deploy` to build and publish `dist/`. Deployments are manual. Pushing to GitHub alone won't update the Worker.

Vite gives files under `/assets/` content hashes, so browsers can cache them for a year. Keep HTML, models, textures and audio outside that rule so edits at the same URL are revalidated.

## Run and verify

```sh
npm install
npm run dev
npm run typecheck
npm test              # Node 22.18+ / TypeScript stripping
npm run format:check
npm run build         # Includes the race and original studio
npm run preview -- --port 5183
```

Install Playwright Chromium once with `npx playwright install chromium`, then run a real browser race:

```sh
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-quick GAME_MODE=quick GAME_CAR=m4 npm run verify:game
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-gp GAME_MODE=gp GAME_CAR=m3 npm run verify:game
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-stunt GAME_MODE=stunt GAME_CAR=z4 npm run verify:game
```

The runner switches through every garage model and saves live start/corner/ramp-approach/takeoff/airborne/landing/finish PNGs, frame times, long tasks, quality changes and browser errors under ignored `qa/verification/`. Optional `GAME_PROFILE=1` saves a Chrome CPU profile. Bench reports also retain slow-frame stage costs. `/?bench` exposes local diagnostic telemetry and does not transmit it. Source verification reports and the phase history are in [docs/REBUILD.md](docs/REBUILD.md). Historic-model integration, asset preparation and current collection verification are in [docs/HERITAGE.md](docs/HERITAGE.md).

With `ffmpeg` installed, `GAME_URL=http://127.0.0.1:5183 node scripts/record-demo.mjs` records actual Stunt Run gameplay and exports a silent 10-second barrel-roll MP4 in `qa/demo/`. Video encoding runs separately from the frame-time benchmark.

The local GLB, Draco decoder and HDRI need no external asset service. Optional Google Fonts fall back to system fonts. Best laps stay in the current browser/device. The physics is tuned for an arcade game, not validated vehicle simulation.

## Contributors

- [shxwat](https://github.com/shxwat) — Project creator and maintainer.
- OpenAI Codex — AI coding assistant for the four race environments, the garage and race interface, rendering optimizations, race timing and automated tests.

## Original studio and asset credits

# BMW F90 M5 Competition — Interactive 3D Studio

A browser-based 3D car studio built with **Three.js**, **TypeScript** and **Vite** — the second car in the same procedural-studio pipeline as [ferrari-458-threejs](https://github.com/shxwat/ferrari-458-threejs).

---

## What this actually is

Same rule as the Ferrari build, and worth repeating because the source asset here made it harder to hold to:

**The car geometry is a 3D model file, not code.** `public/car.glb` is a Draco-compressed glTF, sourced from a free Sketchfab model and stripped of every embedded texture at build time — `0` images, `0` texture maps ship in the repo.

**Everything you see on the surface of that geometry is generated in code.** Metallic flake, clearcoat orange-peel, tyre tread, the studio reflection environment, and the M Motorsport livery are all drawn or shaded at load time, exactly as in the Ferrari build.

The difference is what was _underneath_ that geometry. The Ferrari GLB was a hand-rigged export: named wheel pivots, sensible material names, one clean body mesh. This M5's source export is a raw asset-store FBX→glTF conversion — **all four tires are one merged mesh, all four rims are another**, node names are auto-generated (`f_bmw_f90_m5_130_EXT_Tyre_0`), and there's no tailpipe mesh at all. None of Ferrari's per-wheel pivot logic could be reused as-is; it had to be extended one level deeper.

---

## Sourced asset & licence

The model is **"BMW F90 M5 COMPETITON"** by [Cascade Models](https://sketchfab.com/Cascade-Models) on Sketchfab, licensed **CC Attribution** (commercial use allowed, credit required). It is **not** covered by this repo's MIT licence — see below.

---

## Features

**Interactive actions**

- **Rev V8** — S63 twin-turbo shake and a haze of unburnt fuel from all four tips. Stationary, on the brakes.
- **Drift Mode** — rear wheels only break traction, with tyre smoke and a weight-transfer squat. M xDrive has a genuine 2WD mode that decouples the front axle, so this isn't a simplification borrowed from the Ferrari's RWD layout — it's accurate to the car.
- **Exhaust Flame** — additive backfire from all four measured tip points, cooling through the same colour ramp as the Ferrari build.
- **Headlights** — LED-tint spotlights, lens emissive, additive lamp bloom, fake volumetric low beam.
- **Disassemble** — the body shell lifts off while all four wheels stay planted, with a dashed blueprint guideline tracing it home.

**Customisation**

- Four factory finishes: Alpine White, Sapphire Black Metallic, Brooklyn Grey Metallic, Isle of Man Green Metallic.
- Four M Motorsport graphic placements — Bonnet Stripe, Roof Stripe, Side Blade (adjustable colour) — plus a fixed-identity Tri-Color M Sash (blue/violet/red, not user-recolourable, same as the real livery kit isn't).
- Camera presets: Hero 3/4, Side Profile, Front End, Engine Bay (front hood — F90 is front-engine, unlike the Ferrari's mid-engine deck view).
- Slow-motion FX and auto-turntable.

---

## Implementation notes

Where this build had to diverge from the Ferrari pipeline, and why:

**Merged wheels are split at runtime by measuring the gaps in their own vertex distribution, not by assuming a pivot exists.** The tire mesh's vertices are clustered into two z-groups at the widest gap in sorted z (front axle vs rear axle — there's a real gap here, wheelbase is ~3m and wheel diameter is ~0.7m), then each z-group is split left/right by sign of x. That gives four measured wheel centres. Every tire- and rim-tagged mesh is then re-triangulated into four buckets by nearest centre, each bucket's vertices are re-expressed in that wheel's local space, and the result becomes a child of a pivot `Group` sitting exactly at the measured centre — so `wheelGroup.rotateX()` spins the right geometry around the right axis. Brake discs and calipers are left static rather than split; discs technically spin with the wheel on a real car, but the visual difference at animation speed through a rim's spokes wasn't worth doubling the split logic's scope.

**"Front" and "rear" are measured off the front-indicator and tail-light meshes, not assumed.** With named node hierarchies gone, there's no `nodeName.includes('front')` to lean on for orientation. The blinker and tail-lamp meshes are unambiguous by name, though, so their world-space z becomes the reference the wheel-splitter and lamp/exhaust anchors all check against.

**Quad exhaust tips are found by scanning every trim-tagged mesh for the rear-most, lowest vertices, then splitting twice.** First split is left/right by sign of x; each side is split again at its own widest x-gap to separate the inner and outer pipe of that pair. There's no dedicated tailpipe mesh in this asset the way the Ferrari's chrome mesh gave one directly — the fallback (four estimated points if fewer than 24 vertices are found near the rear face) exists for the same reason the Ferrari's does: a rear-mounted diffuser or bumper trim variant could plausibly hide the tips from this heuristic entirely.

**One mesh (`...LightEmissiveA_Material`) holds both the headlight and tail-light glow geometry.** Rather than trust another loosely-named material, it's split the same way the wheels are: by measured front/rear z, then by x sign, giving four lamp anchors (headlight L/R, tail-light L/R) from a single clustering pass.

**A stray "motion-blur" decal plane had to be explicitly excluded.** The source asset ships a `Rim_Blurred` mesh — a flat plane meant to fake spin on a _static_ wheel display. With real per-wheel rotation that trick is not just redundant, its geometry sits far enough from the actual rim cluster that the nearest-wheel classifier swept its vertices into the rear wheels' split, rendering as a stray fragment hanging below the car. It's hidden outright rather than classified.

**Autoscale is computed off the primary body mesh, not the whole scene.** A dashboard gauge-needle mesh in this asset carries one degenerate vertex several metres outside the car's real extent — a whole-scene bounding box would have picked it up and scaled the entire car down to compensate for a single stray vertex. The `Carpaint` body mesh is a reliable stand-in for the car's true extent instead.

**The livery shader is the same object-space technique as the Ferrari's**, with new band math for a sedan's proportions and one addition: the Tri-Color M Sash mode renders a fixed blue/violet/red identity rather than the adjustable single colour the other three modes use, matching how the real livery kit isn't recolourable either.

---

## Running locally

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # production build into dist/
npm run preview  # serve the built output
```

The original studio uses `three`; the race additionally uses the pinned Rapier and postprocessing packages listed above.

---

## Controls

| Input   | Action                   |
| ------- | ------------------------ |
| Drag    | Orbit                    |
| Scroll  | Zoom                     |
| `E`     | Disassemble / reassemble |
| `Space` | Rev V8                   |
| `F`     | Exhaust flame            |
| `H`     | Headlights               |
| `1`–`4` | Factory paint finishes   |

---

## Licence

Source code is MIT licensed — see [LICENSE](LICENSE).

`public/car.glb` is derived from a third-party asset licensed **CC Attribution** by Cascade Models on Sketchfab — see [Sourced asset & licence](#sourced-asset--licence) above. It is not covered by the MIT licence; check the original terms before reusing or redistributing it.
