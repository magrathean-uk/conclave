# The Conclave

Open the supplied HTML file in a WebGL 2 browser. Everything runs locally. The scene uses five original masked conjurers, a woodland clearing and a ruined arcade. No network requests, account, plug-in or local server are needed after the file is saved.

## Controls

| Action | Input |
|---|---|
| Look around | Drag, touch, or arrow keys |
| Zoom | Scroll, pinch, + or − |
| Whole circle or hearth | 1 or 2 |
| Alder, Ember, Sol, Tide and Vesper | 3 through 7 |
| Moving camera | 8 |
| Play or pause | Space |
| Start again at the circle | R |
| Sound | M |
| Fullscreen when supported | F |
| Hide or restore controls | H or double-tap the scene |
| Save the scene without its controls | Display menu → Save frame |

Sound starts muted. The scene starts paused if the device requests reduced motion. Camera changes then snap into place. The five conjurers raise their hands together once every 24 seconds. The first peak occurs about four seconds after starting. The other motions follow independent clocks.

Automatic resolution follows the viewport, display density and measured browser frame cadence. The display menu also offers fixed ceilings up to 3840 × 2160. Lower the resolution on slower machines. Portrait mode widens the field of view to keep all five figures in frame. A saved PNG uses the current render size.

## Build

Use Node.js 20 or later and Zig 0.14.1 on a POSIX shell. If Zig is already on PATH, skip the Python commands.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ziglang==0.14.1
npm run build
```

The build invokes Zig's C++ compiler, then Node inlines the Wasm, shaders, scripts, styles and four textures in `dist/index.html`. Runtime JavaScript has no package dependencies. To host this version, serve that file as HTML on a static site, including under a subdirectory. No server-side code is needed. A host that imposes an additional Content Security Policy must permit the embedded scripts, styles, data images and WebAssembly compilation.

## Test

```sh
npm ci
npm test
npx playwright-core install webkit firefox
npm run test:engines
npm run bench
```

The Chrome tests and film exporter use an installed Chrome. WebKit and Firefox use Playwright builds. The engine tests check memory bounds, finite vertices, indices, repeated poses, fixed topology and camera state. The browser tests cover controls, touch emulation, context restoration and fallback. The benchmark samples requestAnimationFrame intervals over 4.2 seconds per resolution. It measures browser cadence, which can differ from GPU completion and physical display rate.

## Reproduce the 16-second preview

A machine with Chrome, Playwright Core, FFmpeg with libx264 and AAC, and sufficient free space can render the film from the built page. Run these from this directory after building and installing test dependencies. The tools refuse to replace existing MP4s.

```sh
npm run film -- build/preview.mp4 3840
sh tools/finish.sh build/preview.mp4 build/The-Conclave.mp4
```

The first step samples the browser simulation at fixed 1/24-second intervals. The second adds an offline render of the same sound engine. Camera samples and the random seeds are fixed. Colour, antialiasing and encoded bytes can vary across drivers and codecs.

## Implementation

- `src/mesh.hpp` builds indexed geometry in fixed WebAssembly memory. Each vertex has position, normal, colour and a material index. The JavaScript bridge reads a six-word mesh descriptor and a 40-float scene state.
- `src/woodland.hpp` builds terrain, plants, the broken arcade and the stone fireplace from a fixed seed.
- `src/circle.hpp` models the five figures, articulated hands, folded cloth, masks and floating orbs. The cloth is animated procedurally. The bodies and costumes are original geometry.
- `src/scene.cpp` drives the choreography, light intensity, camera interpolation and orbit limits.
- `shaders/` contains the WebGL 2 passes for surface shading, moon and fire shadows, volumetric fire and smoke, atmospheric scattering, magical particles, bloom and final colour.
- `web/` handles WebGL resource management, loading, audio, accessibility and input. The static moon shadow is baked on the first frame. The moving fire shadow cube includes the hearth and the five conjurers.
- `tools/` contains the compiler invocation, single-file packer and offline film exporter.

The original browser player, the VPS repository and The Pearl remain separate. No original likeness meshes, Pearl code or proprietary engines are required. See CREDITS.md for the four texture sources.
