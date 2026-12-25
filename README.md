# M Drive

[Play](https://race.shxwat.com/) · [Sport mode](https://race.shxwat.com/?fps=120) · [M5 studio](https://race.shxwat.com/studio)

M Drive is a single-player browser racer built with TypeScript, Three.js and Rapier. Build a car in the garage, race eleven rivals across the World Tour or run a solo lap against your own ghost.

## Local development

Use Node.js 22.18 or newer and a WebGL 2 browser.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The garage runs at `/` and the standalone studio at `/studio.html`.

## Circuits and modes

| Circuit      | Local route      | Distance | Driving conditions                                                                                  |
| ------------ | ---------------- | -------- | --------------------------------------------------------------------------------------------------- |
| Alpine GP    | `/?track=alpine` | 3.38 km  | A permanent circuit with a pit straight, kerbs, grass and gravel traps                              |
| Old Town     | `/?track=city`   | 3.93 km  | Street racing past shuttered shops, crosswalks, lamp posts and concrete barriers                    |
| Ridge Rally  | `/?track=rally`  | 4.68 km  | Rutted gravel, five paved sections, two gorge bridges, two water crossings and five muddy stretches |
| Glacier Pass | `/?track=pass`   | 4.90 km  | Wet switchbacks, an avalanche gallery, ice walls and a 124 m climb                                  |

Select a circuit card to change location and the button above the circuit name to choose a format.

- **Quick Race** runs one lap and **Grand Prix** runs three. Earn one star for finishing, two for a podium and three for a win. The best finish at each venue counts towards the twelve available stars.
- **[Time Trial](https://race.shxwat.com/?track=pass&mode=trial)** saves your fastest solo lap for each circuit, car and tune. Follow your ghost on the next attempt and watch the live time difference. Open Records and choose Time Trial to check which ghosts are available for your current car.
- **[Stunt Run](https://race.shxwat.com/?track=alpine&mode=stunt)** on Alpine GP scores airtime, barrel rolls and clean landings over 90 seconds.
- **Watch lap** starts a practice run. Steer or press a pedal to take control. Practice runs do not award stars or replace personal bests.

After a finish, replay the last twelve seconds from three cameras. Drag the timeline to seek, press Space to play or pause, use C to change cameras and Escape to return to the results. Replays last until you leave the results screen.

The garage includes the M5 Competition, M4 Competition, Z4 GT3, E36 M3, E30 M3 and M3 GTR. Use the arrow keys to switch circuits on the race screen or cars in the garage. A fresh profile starts with a Sapphire Black M4. **Customize** saves paint, finish, wheels, race numbers and rear plates per model. The GTR keeps its factory #42 graphics. Builds, settings, records and ghosts stay in this browser.

## Controls

| Input         | Action                            |
| ------------- | --------------------------------- |
| WASD / arrows | Accelerate, brake/reverse, steer  |
| Space         | Handbrake / drift                 |
| Shift / N     | Nitro                             |
| C             | Chase, bonnet or cinematic camera |
| R             | Checkpoint recovery               |
| Hold V / H    | Look behind / sound the horn      |
| Escape        | Pause                             |
| L             | Optional racing line              |

Press Enter to skip the grid introduction. Hold the accelerator on the last light for a stronger launch. To reverse, stop, release the brake and press it again. Touch devices accelerate automatically until you brake.

With a standard controller, steer with the left stick or D-pad. The right trigger accelerates and the left trigger brakes. Use A for nitro, X for the handbrake, B for rear view, Y to change cameras, View to recover and Menu to start or pause.

Settings include steering response (Balanced, Direct or Smooth), rival pace (Club, Sport or Pro), camera motion, corner guidance and a racing line that changes colour as you approach the braking zone.

The graphics menu cycles through Auto, Sport, High, Medium and Low. Sport targets high refresh rates by limiting race resolution while keeping the garage preview sharp. Actual frame rate depends on the device.

## Code map

| Path                                      | Responsibility                                                 |
| ----------------------------------------- | -------------------------------------------------------------- |
| `race/game.ts`                            | Session lifecycle, fixed simulation steps and render loop      |
| `race/garage/`                            | Parallel model loading, player clones and paint materials      |
| `race/ui/`                                | Garage controls, setup dialogs, input, HUD, results and styles |
| `race/vehicle/`                           | Model imports, wheels, damage, liveries and saved builds       |
| `race/physics/`                           | Rapier world, wheel forces, handling and drivetrain            |
| `race/modes/`                             | Race rules, rival drivers, lap timing, World Tour, ghosts and replays |
| `race/track/`                             | Circuit definitions, track geometry, surfaces and scenery      |
| `race/fx/`, `race/camera/`, `race/audio/` | Rendering, camera movement and spatial audio                   |
| `src/`, `viewer/`                         | Shared M5 model and wheel helpers, standalone studio           |
| `tests/reference/`                        | Retired implementations used by regression tests only          |

Physics runs at 60 Hz. Rendering interpolates poses between simulation steps. Vehicle mass, gearing, grip and driver assists are game calibrations. The loader shares source geometry across cars and prepares switchable player models before enabling the grid.

## Verification

```sh
npm run check
npm run preview -- --port 5183
```

`check` runs formatting checks, TypeScript, tests and the production build. With preview running, use a second terminal for browser checks.

```sh
npx playwright install chromium
npm run verify:garage
npm run verify:studio
GAME_URL=http://127.0.0.1:5183 npm run verify:controls
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-quick GAME_MODE=quick GAME_CAR=m4 npm run verify:game
```

`npm run benchmark` measures 20 seconds of uncapped Sport rendering per track in a 1440 × 900 browser viewport. The report includes the GPU, actual resolution scale, average FPS and 95th percentile frame interval. Display refresh and the browser compositor limit the frame rate during normal play.

Set `GAME_BROWSER_CHANNEL=chrome` to use installed Chrome. Reports and screenshots go to `qa/verification/`. Add `?bench` to show frame diagnostics. See [model integration](docs/HERITAGE.md), [loading checks](docs/POLISH.md) and [historical test reports](docs/verification/).

## Deployment

`npm run deploy` builds both entry points and publishes `dist/` to Cloudflare Workers Static Assets at [race.shxwat.com](https://race.shxwat.com/). Authenticate with `npx wrangler@4.177.0 login` when needed. A Git push alone does not publish a build.

Only hashed Vite bundles under `/assets/` use immutable caching. The game revalidates HTML and unversioned media on subsequent visits.

## Credits and licences

The source code uses the [MIT licence](LICENSE). Models, recordings and environment assets have separate terms.

- The [M5 studio](docs/STUDIO.md) uses **BMW F90 M5 COMPETITON** by [Cascade Models](https://sketchfab.com/Cascade-Models) under CC Attribution.
- [BMW collection and model licences](public/cars/LICENSE.md)
- [Engine recordings and attribution](public/engines/credits.html)
- [HDR environment credits](public/environments/LICENSE.md)
- [Surface texture licences](public/textures/pbr/LICENSE.md) and [environment art](docs/environment-art.md)

The garage thumbnails were rendered from the bundled models. The venue backdrops, distant panoramas and pine cutout were generated with ImageGen. The Sound plugin produced the non-musical effects in `public/foley/`. The engine mix uses the credited recordings, including substitutes for models without an exact recording.

## Contributors

- [shxwat](https://github.com/shxwat) — Project creator and maintainer.
- OpenAI Codex — AI coding assistant for the four race environments, the garage and race interface, rendering optimizations, race timing and automated tests.
