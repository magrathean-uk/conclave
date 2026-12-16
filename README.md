# The Conclave 2

An interactive 3D clearing for current Chrome and Safari on recent hardware. C++20 builds the scene in WebAssembly. WebGPU renders the full scene in standard sRGB. The browser handles input, sound and video capture. No account or game engine required.

## Open the player

Open the standalone HTML file directly. It contains the code, textures, foliage, shader sources and sound synthesis. It makes no network requests. Press **9** for the 39-second sequence and **M** for sound. With reduced motion enabled the scene opens paused.

For a website, serve the contents of `dist/site/` together over HTTPS. This edition also works in a subdirectory. Keep the relative `assets/` path. The 16 images have content hashes in their filenames. Cache those images for long periods and revalidate the HTML on each visit. Where available, Cache Storage retains loaded images. There is no server programme, telemetry or upload endpoint.

WebGPU requires browser and GPU support. The WebGL 2 fallback retains the five animated figures, spell colours, fire, cameras and audio. It disables the advanced weather and lens effects. The Display panel identifies the active renderer. For testing, append `?renderer=gpu` or `?renderer=gl` to the URL to request a specific renderer.

## Cast

This edition uses the five original masked figures from the C++ scene. Each position uses the corresponding colour, palette, particle behaviour and sound. The separate original cast archive contains the older rigged models. Those likenesses are pending the owner's upload and are absent from this build.

| Position from the opening camera | Original assignment | Spell | Light |
|---|---|---|---|
| Left | Elon | Shadow Bolt | `#8b35ff` |
| Centre left | Mark | Ivory | `#dfe8ff` |
| Centre | Jensen | Emerald | `#45ff78` |
| Centre right | Sam | Electric Blue | `#268cff` |
| Right | Dario | Terracotta | `#ff9a3d` |

## Controls

| Input | Action |
|---|---|
| 1, 2 | Circle, hearth |
| 3 to 7 | Five portraits, left to right |
| 8, 9, 0 | Drift, director, free flight |
| Drag, scroll, pinch | Orbit or look around, zoom or move |
| Arrow keys, plus, minus | Orbit and zoom |
| W A S D, Q E, Shift | Fly, descend or climb, go faster |
| Space, comma, full stop | Play or pause, step back or forward by 1/24 second |
| M, F, H | Sound, fullscreen when available, hide controls |
| Double tap or Escape | Toggle controls or restore them |
| R | Restart the scene clock and return to the circle |

Use the sliders button to open four panels.

- **Scene** controls weather, light, wind and playback speed. Storm includes lightning flashes. Snow builds up and melts. The rain leaves wet ground that dries over time.
- **Camera** controls flight, focal length, focus, depth of field and motion blur. Save frame writes a PNG at the current drawing resolution.
- **Film** saves up to 48 positions in browser storage. Add two or more positions, set the path length and press Play path. Live playback goes there and back. An export makes one trip. Save and Load transfer positions as JSON between browsers. Keep a saved copy if browser storage may be cleared.
- **Display** controls resolution, exposure and performance figures. Automatic quality measures frame cadence and GPU time where available. It can change resolution while playing. A manual choice caps resolution at that size and the display's pixel budget.

## Film

Choose Director, Current view or Saved path. Select 1080p, 1440p or 4K and press Export MP4. The director runs for 39 seconds at normal speed. Current view starts at the current scene time. Saved paths use the chosen path duration. Press Escape or Cancel to return to the scene.

The exporter advances in fixed 24 fps steps and writes H.264 video in memory. It synthesises the soundtrack independently of live mute and adds AAC stereo at 48 kHz when the browser supports it. The result downloads locally. A long 4K export can use several hundred megabytes. A smaller size or shorter path reduces memory use. The encoder and GPU can differ between machines. The camera timeline and simulation time are fixed.

## Build from source

Use Node.js and Zig. The tested toolchain was Node.js 26.15 and Zig 0.14.1 on macOS. A Zig installation on PATH takes precedence. Alternatively install the compiler inside the project.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ziglang==0.14.1
npm run build
```

The build writes `build/scene.wasm`, `dist/index.html` and `dist/site/`. All required materials are included. Optional asset preparation is documented in [CREDITS.md](CREDITS.md).

## Checks

Install Chrome and the development dependency. Use Playwright's WebKit for repeatable checks alongside installed Safari.

```sh
npm ci
npx playwright-core install webkit
npm test
npm run test:engines
EXPORT_WIDTH=3840 npm run test:hosted
```

On macOS, `EXPORT_WIDTH=3840 npm run test:safari` opens one temporary loopback test page in installed Safari. It uses no browser automation permissions. The page drives only its own copy of the static site and returns test results and a one-second MP4 to the local test server.

```sh
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- chrome
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- webkit
WEATHER=1 HEIGHTS=1440,2160 SAMPLES=210 npm run bench -- chrome
npm run film -- build/scene-4k.mp4 3840 39
```

The benchmark waits for each group of three GPU submissions after 15 warm-up frames. Results measure rendering throughput. The display refresh rate, window size and browser scheduling also affect live playback. Weather values 0 to 3 select clear, rain, storm and snow. The film command accepts `BROWSER=webkit`, `WEATHER` and `CAMERA_PATH` as environment variables. Give it a fresh output filename.

## Engine notes

- C++ creates the terrain, ruins, woodland, cast and camera transforms. A SIMD light grid stores sky irradiance and the contribution from reflected firelight. The browser uploads compact scanned plants, pine sprays and material mipmaps. Supported adapters use BC1 for opaque colour maps.
- WebGPU generates visibility commands from scene bounds. The renderer uses normal and roughness maps, parallax on the soil, anisotropic GGX, approximate foliage scattering, moon shadows, six fire shadow faces and five projections for the spells.
- A 3D compute grid transports fuel, heat, smoke and velocity at 30 Hz. Ten burning logs settle independently. Advected gas, heat distortion, ash, sparks and wind use the same scene clock. Seeking reconstructs the local fire field, so stepping backwards can give different flames.
- The renderer integrates mist and light shafts, estimates ambient occlusion from depth, traces reflections on screen and resolves history against the previous camera. Screen-space reflections lose objects outside the frame. Live rendering shortens some filter passes. Film export uses full sampling. All output is SDR.
- Web Audio builds the fire, wind, weather and five spell voices locally. Distance and camera direction drive stereo placement. The offline mix uses the same sources and an impulse response generated from a fixed seed.
