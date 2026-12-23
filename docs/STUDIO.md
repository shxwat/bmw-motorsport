# BMW F90 M5 Competition studio

Run `npm run dev` and open `/studio.html`. The studio shares the race game's M5 model and wheel motion helpers. It has independent lighting, sound, camera presets and animation controls. The original studio grew out of [ferrari-458-threejs](https://github.com/shxwat/ferrari-458-threejs).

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

The toolbar also includes drift mode, slow motion, automatic camera rotation and livery controls. The four number keys select Alpine White, Sapphire Black, Brooklyn Grey and Isle of Man Green.

## Asset pipeline

- `src/createM5Model.ts` loads the Draco-compressed model, builds the material library and assembles the car. Body bounds determine the scale to avoid outliers in the dashboard mesh.
- `src/m5-geometry.ts` locates axles by gaps in tyre vertices. It assigns triangles to wheel centres and measures anchors for lights and exhaust effects. The source model uses merged meshes with a shared origin.
- `src/m5-textures.ts` generates flake and clearcoat normals, tread, roundels and lamp glow. `src/m5-shaders.ts` applies graphics in object space.
- `viewer/studio-lighting.ts` builds the studio environment. `viewer/main.ts` handles input, animations and effects.

## Licence

`public/car.glb` derives from **BMW F90 M5 COMPETITON** by [Cascade Models](https://sketchfab.com/Cascade-Models) on Sketchfab, licensed under CC Attribution. The [MIT licence](../LICENSE) covers the source code. Retain the model attribution when redistributing the asset.
