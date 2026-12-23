# M Drive

[Play](https://race.shxwat.com/) · [Sport mode](https://race.shxwat.com/?fps=120) · [M5 studio](https://race.shxwat.com/studio)

M Drive is a single-player browser racer built with TypeScript, Three.js and Rapier. Choose one of six BMWs, tune it in the garage and race eleven computer-controlled drivers.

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

Quick Race runs one lap and Grand Prix runs three. Alpine GP also offers a [90-second Stunt Run](https://race.shxwat.com/?track=alpine&mode=stunt). Airtime, barrel rolls and clean landings earn points.

The garage includes the M5 Competition, M4 Competition, Z4 GT3, E36 M3, E30 M3 and M3 GTR. Use the arrow keys to switch cars. **Customize** saves paint, finish, wheels and race numbers per model in this browser. The GTR keeps its factory #42 graphics.

## Controls

| Input         | Action                            |
| ------------- | --------------------------------- |
| WASD / arrows | Accelerate, brake/reverse, steer  |
| Space         | Handbrake / drift                 |
| Shift / N     | Nitro                             |
| C             | Chase, bonnet or cinematic camera |
| R             | Checkpoint recovery               |
| H             | Dual-tone horn                    |
| Escape        | Pause                             |
| L             | Optional racing line              |

Touch devices accelerate automatically until you brake. **Watch Hot Lap** lets the computer drive until you take over. Press Enter to skip the grid introduction.

The graphics menu cycles through Auto, Sport, High, Medium and Low. Sport targets high refresh rates by limiting race resolution while keeping the garage preview sharp. Actual frame rate depends on the device.

## Code map

| Path                                      | Responsibility                                                 |
| ----------------------------------------- | -------------------------------------------------------------- |
| `race/game.ts`                            | Session lifecycle, fixed simulation steps and render loop      |
| `race/garage/`                            | Parallel model loading, player clones and paint materials      |
| `race/ui/`                                | Garage controls, setup dialogs, input, HUD, results and styles |
| `race/vehicle/`                           | Model imports, wheels, damage, liveries and saved builds       |
| `race/physics/`                           | Rapier world, wheel forces, handling and drivetrain            |
| `race/modes/`                             | Race rules, rival drivers, recovery, timing and stunt scoring  |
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
GAME_URL=http://127.0.0.1:5183 GAME_PHASE=phase5-quick GAME_MODE=quick GAME_CAR=m4 npm run verify:game
```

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

The garage thumbnails were rendered from the bundled models. The pine cutout in `public/textures/stone-pine.png` was generated with ImageGen.

## Contributors

- [shxwat](https://github.com/shxwat) — Project creator and maintainer.
- OpenAI Codex — AI coding assistant for the four race environments, the garage and race interface, rendering optimizations, race timing and automated tests.
