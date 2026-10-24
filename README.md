# M / DRIVE — BMW M5 Alpine GP

A playable Three.js racing game built on the original M5 interactive studio. The studio remains at `/studio.html`.

## Race

Choose one of three M5 setups and six factory paint finishes, then race three computer drivers over two laps of a procedural GP circuit. All selections use the same F90 model; Clubsport and Drift Works are fictional game tunes, not additional BMW production cars.

- Keyboard: **WASD / arrows** to drive, **Space** for handbrake, **C** for camera, **R** to reset to the road, **Escape** to pause, **L** to toggle the optional racing line, **Shift / N** for nitro.
- Touch: steering, brake, accelerator, nitro and handbrake buttons.
- Speed-dependent steering/grip, momentum, braking, rear slip, road barriers and car contacts.
- Animated wheel pivots, body pitch/roll, brake lights, tyre marks, continuous synthesised engine and road audio.
- Chase, bonnet and cinematic cameras; race order, lap timer, local best laps and finish classification.
- Seeded terrain, forest, mountain ridges, asphalt, kerbs and guardrails. Single-player, browser-local; no multiplayer backend.

```sh
npm install
npm run dev
npm run typecheck
npm test              # Node 22.18+ / TypeScript stripping
npm run build        # Includes racing and the original studio
```

The driving model is an approachable game simulation; it is not a validated vehicle dynamics model. Best laps stay on the current browser/device and setup.

The car GLB and required Draco decoder ship locally. Optional Google Fonts fall back to system fonts when unavailable. Audio starts after the race-start or sound-button gesture. Sound is enabled by default and can be muted from the top bar.

## Driving and rendering update

The race now projects onto the exact road triangles continuously instead of snapping elevation to sample points. Four tyre contact patches set the chassis position and orientation; fixed-step physics is interpolated for display, and both camera position and aim are damped. Tighter turns were rounded and keyboard steering now uses progressive corner drag and a smooth grip limit. Oriented car footprints resolve contacts without repeatedly erasing forward momentum.

Race-only batching combines body meshes by material, omits small hidden interior details and shares geometry with rivals. Distant rivals are culled, AI speed planning runs at 10 Hz, foliage uses shared, instanced canopy geometry, car and venue shadows use a local shadow map, and Auto graphics adjusts resolution under load. High and Performance graphics are selectable.

**Watch Hot Lap** drives the actual car with the same physics; press a driving key or touch a driving control to take over. **C** cycles chase, bonnet and a low cinematic camera. The racing line is off by default; **L** toggles the optional corner guide. The main straight now has a permanent pit complex and a covered grandstand.

`/?bench` exposes local frame timing, draw calls and triangle counts for development QA. It does not send telemetry. Tests cover continuous road seams, wheel contact on hills and sideways headings, heading-wrap interpolation, two-lap driving, batching bounds and car contacts.

## GP venue and race-start sequence

The fictional **Alpine Motorsport Park** is a 3.38 km permanent circuit with a long main straight, hairpins, esses, painted runoff, Armco and catch fencing. It is an original layout rather than a reconstruction of a named real-world circuit.

A covered grandstand on one side holds **1,174 deterministic spectators**. The people, seats and structure are instanced, with crowd/flag movement in vertex shaders. Opposite it are pit garages, the pit apron and race control. The grid uses two staggered rows, matching the physical car spawn points.

Starting a race plays a venue flyover, a low M5 hero shot and a rear-grid camera handoff. Five red start lights build up, hold, then release the race. **Enter / Skip Cinematic** skips the camera sequence while preserving the lights. Race timing begins at the green signal, and input cannot move cars before it.

Car paint and glass use a single precomputed environment capture of the actual venue. It is prepared while the garage loads, not rendered again every frame. Small static minimap strokes are cached. Cinematic shots and moving gameplay are checked in the browser as well as with the automated driving/contact tests.

## Track-day presentation

The race uses a warm afternoon sun, an HDR colour resolve, restrained highlight bloom, peripheral motion sampling, worn aggregate/rubber textures and generated photographic pine cutouts with GPU billboarding. Static venue reflections are still captured once. Auto uses a two-sample render target, High uses four, and Performance bypasses the finish pass and shadows. The pine texture is generated with imagegen and shipped locally at `public/textures/stone-pine.png`; every tree shares a single instanced plane batch.

A lower chase camera follows the car without climbing above opponents unless the camera itself would intersect a roof. The compact classification shows real race order and estimated time gaps calculated from distance and speed. The lap progress strip follows signed track progress. Exhaust harmonics, shift cuts, tyre scrub, road noise and wind respond to the actual driving state. The engine audio is synthesised; it is not a recording of a BMW engine.

## Arcade boost, damage and full-body barriers

Hold **Shift / N** (or the touch **NITRO** button) for additional thrust and a higher speed ceiling. A full tank supports roughly four seconds of continuous boost, then recharges while inactive; tyre slip earns extra recharge. The meter, exhaust jets, wind, FOV and peripheral motion follow the actual boost state. The showcase uses nitro on safe straights with over 100 metres of clear approach.

Barriers resolve all eight perimeter samples of the oriented 5.02 × 2.14 m collision body against the actual curved track, rather than clamping the car centre. The same boundary solver is used for player and AI contacts; iterative car and wall solving handles pileups. Render-time interpolation also checks the player perimeter. Glancing impacts preserve tangential motion.

Closing speed drives bounded, impact-local body dents and paint abrasion on cloned panels, shader cracks in glass, pooled sparks, crash audio and a body-condition meter. Heavy impacts briefly cut power and reduce nitro charge. Wear reduces acceleration. **R** recovers to the road without refilling nitro or repairing damage; restarting the race repairs the cars. This is an arcade damage model using local deformation, not a soft-body crash simulator.

The circuit now includes concrete overpasses, cyan chevrons, a distant skyline and rock outcrops; all decorative obstacles sit outside the driving corridor. The tree cutout replaces the prior faceted canopy shapes. Procedural track geometry, physics and original car credits remain intact.

## Original studio and asset credits

# BMW F90 M5 Competition — Interactive 3D Studio

A browser-based 3D car studio built with **Three.js**, **TypeScript** and **Vite** — the second car in the same procedural-studio pipeline as [ferrari-458-threejs](https://github.com/shxwat/ferrari-458-threejs).

---

## What this actually is

Same rule as the Ferrari build, and worth repeating because the source asset here made it harder to hold to:

**The car geometry is a 3D model file, not code.** `public/car.glb` is a Draco-compressed glTF, sourced from a free Sketchfab model and stripped of every embedded texture at build time — `0` images, `0` texture maps ship in the repo.

**Everything you see on the surface of that geometry is generated in code.** Metallic flake, clearcoat orange-peel, tyre tread, the studio reflection environment, and the M Motorsport livery are all drawn or shaded at load time, exactly as in the Ferrari build.

The difference is what was *underneath* that geometry. The Ferrari GLB was a hand-rigged export: named wheel pivots, sensible material names, one clean body mesh. This M5's source export is a raw asset-store FBX→glTF conversion — **all four tires are one merged mesh, all four rims are another**, node names are auto-generated (`f_bmw_f90_m5_130_EXT_Tyre_0`), and there's no tailpipe mesh at all. None of Ferrari's per-wheel pivot logic could be reused as-is; it had to be extended one level deeper.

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

**A stray "motion-blur" decal plane had to be explicitly excluded.** The source asset ships a `Rim_Blurred` mesh — a flat plane meant to fake spin on a *static* wheel display. With real per-wheel rotation that trick is not just redundant, its geometry sits far enough from the actual rim cluster that the nearest-wheel classifier swept its vertices into the rear wheels' split, rendering as a stray fragment hanging below the car. It's hidden outright rather than classified.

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

Only runtime dependency is `three`.

---

## Controls

| Input | Action |
| --- | --- |
| Drag | Orbit |
| Scroll | Zoom |
| `E` | Disassemble / reassemble |
| `Space` | Rev V8 |
| `F` | Exhaust flame |
| `H` | Headlights |
| `1`–`4` | Factory paint finishes |

---

## Licence

Source code is MIT licensed — see [LICENSE](LICENSE).

`public/car.glb` is derived from a third-party asset licensed **CC Attribution** by Cascade Models on Sketchfab — see [Sourced asset & licence](#sourced-asset--licence) above. It is not covered by the MIT licence; check the original terms before reusing or redistributing it.
