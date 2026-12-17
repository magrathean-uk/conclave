# The Conclave 2.2.1 · Christmas

An interactive 3D clearing for current Chrome and Safari on recent hardware. C++20 builds the scene in WebAssembly. WebGPU renders the full scene in standard sRGB. The browser handles input, sound and video capture. No account or game engine required.

The [private 2.2.1 release](https://github.com/magrathean-uk/conclave/releases/tag/v2.2.1) includes the standalone player, website ZIP and complete source package. Publish only the website files from `dist/site/`. The source archive contains private artwork and original models.

## Open the player

Open the standalone HTML file directly. It contains the code, cast, motion, textures, foliage, shaders and sound synthesis. It makes no network requests. Press **3–7** to choose a performer. Press the same number again for a close-up. Press **P** or choose **Penguin** to invite the penguin. Press **9** for Director, which brings him in after 39 seconds. Press **M** for sound. With reduced motion enabled the scene opens paused.

Once he lands on Sam’s shoulder, the camera pulls back to the circle and the scene keeps playing. Switch cameras freely. Press **6** twice to see the pair up close. Press **P** to dismiss him or **R** to restart the scene. Turn off **Scene → Penguin visit** for the original 39-second Director loop. You can still invite him with **P**.

For a website, serve the contents of `dist/site/` together over HTTPS. This edition also works in a subdirectory. Keep the relative `assets/` path. The 41 images and six binary streams have content hashes in their filenames. Cache the assets for long periods and revalidate the HTML on each visit. Where available, Cache Storage retains loaded assets. Serve the `.bin` files as `application/octet-stream`. They contain gzip data that the player decompresses itself. Keep the original payload intact and leave `Content-Encoding` unset for those files. There is no server programme, telemetry or upload endpoint.

WebGPU requires browser and GPU support. The WebGL 2 fallback retains the five animated figures, the penguin visit, the Christmas decorations, spell colours, fire, cameras and audio. It disables the advanced weather and lens effects. The Display panel identifies the active renderer. For testing, append `?renderer=gpu` or `?renderer=gl` to the URL to request a specific renderer.

## Cast

The five characters use the owner’s four-minute motion and casting tracks. Preparation repairs seven abrupt turns on each head track. During playback the eyes lead, the head turns and the shoulders follow. The elbows and wrists guide the palms while each finger curls and releases at its own time. Each has a newly shaped face and eye sockets, moving eyelids, a separate gaze and hands fitted to his wrist motion. Jensen and Dario wear individually modelled frames. Each wears blue jeans and a different black leather jacket. Jensen’s jacket has a raised collar, metal zips and a black T-shirt underneath. Decorated trees, parcels, a wreath and warm lights surround the fire. Snow is on by default.

The guest is a separate C++ model built from three supplied stills. He shivers on the way in, puts down his laptop, warms his flippers and takes a running jump onto Sam’s shoulder. On WebGPU, his breath hangs briefly in the cold air and his feet leave prints in the snow. The landing follows Sam’s moving upper spine. After the landing, both Penguin and Director continue in the wide shot until you change the view. The penguin stays on Sam’s shoulder as the others cast.

Open [the comparison guide](references/index.html) from the checkout or extracted private source to see the new portraits alongside the originals. Select a face for the reference photo, profile or texture. Sam’s detail view includes Tokyo, New Delhi and Washington. Choose **Penguin** for three source comparisons and the shoulder shot. The images are local. Author and licence links are in the guide and [photo credits](PHOTO-CREDITS.md). The hosted edition only needs the contents of `dist/site`.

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
| 3 to 7 | Select a performer, left to right. Select again to switch between spell and face |
| 8, 9, 0 | Drift, director, free flight |
| P | Invite or dismiss the penguin |
| Drag, scroll, pinch | Orbit or look around, zoom or move |
| Arrow keys, plus, minus | Orbit and zoom |
| W A S D, Q E, Shift | Fly, descend or climb, go faster |
| Space, comma, full stop | Play or pause, step back or forward by 1/30 second |
| M, F, H | Sound, fullscreen when available, hide controls |
| Double tap or Escape | Toggle controls or restore them |
| R | Restart the scene clock and return to the circle |

Use the sliders button to open four panels.

- **Scene** controls the penguin visit, weather, light, wind and playback speed. Storm includes lightning flashes. Snow builds up and melts. The rain leaves wet ground that dries over time.
- **Camera** controls flight, focal length, focus, depth of field and motion blur. Motion blur starts at 35% and respects reduced motion. Set it to zero to inspect the animation. Save frame writes a PNG at the current drawing resolution.
- **Film** saves up to 48 positions in browser storage. Add two or more positions, set the path length and press Play path. Live playback goes there and back. An export makes one trip. Save and Load transfer positions as JSON between browsers. Keep a saved copy if browser storage may be cleared.
- **Display** controls resolution, exposure and performance figures. Automatic quality starts at native resolution on desktop WebGPU, up to 4K. It measures frame cadence and GPU time where available. At 4K it targets at least 30 fps and can render at 1800p, 1620p or 1440p, then reconstruct the picture at 2160p. The performance readout shows both sizes during reconstruction. Manual choices keep the scene at the selected cap or the display’s pixel budget, whichever is lower.

## Film

Choose Director, Penguin visit, Current view or Saved path. Select 1080p, 1440p or 4K and press Export MP4. A full director export runs for 56 seconds with the penguin or 39 seconds without him. The separate 17-second visit starts from the same cast pose as the full edit. To film the group after the landing, use Current view. It starts at the current scene time and keeps the penguin on Sam’s shoulder. Saved paths use the chosen path duration. Press Escape or Cancel to return to the scene.

The exporter advances in fixed 30 fps steps and writes H.264 video in memory. WebGPU renders two samples per output frame at the chosen resolution and averages the light before applying the film curve. The shutter closes at camera cuts. With motion blur turned off, both samples use the same time. It synthesises the soundtrack independently of live mute and adds AAC stereo at 48 kHz when the browser supports it. The result downloads locally. A long 4K export can use several hundred megabytes. A smaller size or shorter path reduces memory use. The encoder and GPU can differ between machines. The camera timeline and simulation time are fixed.

## Build from source

The `main` branch includes the prepared models, lighting data, motion streams and reference guide. For a smaller download, clone just this branch.

```sh
git clone --single-branch --branch main https://github.com/magrathean-uk/conclave.git
cd conclave
```

The [original scene](https://github.com/magrathean-uk/conclave/tree/legacy/vps-main) is on `legacy/vps-main` with its original history. The deployed 2.2.1 player was built from `e4dd1f6` on `cast-restoration`. The earlier C++ versions remain on `conclave-2` and at the `v1.0.0` tag.

Use Node.js and Zig. The tested toolchain was Node.js 26.15 and Zig 0.14.1 on macOS. A Zig installation on PATH takes precedence. Alternatively install the compiler inside the project.

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install ziglang==0.14.1
npm run build
```

The build writes `build/scene.wasm`, `dist/index.html` and `dist/site/`. The normal build reads the prepared files directly from the checkout.

### Rebuild the cast or guide

For changes to the sculpt, motion or textures, extract the original models from the private release. The same package contains the old player used by the motion comparison. From the repository root with the GitHub CLI signed in, run these commands.

```sh
gh release download v2.2.1 --pattern 'The-Conclave-2.2.1-source.zip' --skip-existing
unzip -jn The-Conclave-2.2.1-source.zip 'The-Conclave-2.2.1/Conclave-original-cast.zip'
unzip -jn The-Conclave-2.2.1-source.zip 'The-Conclave-2.2.1/comparison/*.html' -d comparison
shasum -a 256 Conclave-original-cast.zip
```

Compare the hash with [the recorded original](CREDITS.md#cast-and-source-material). Rebuilding the cast also needs `unzip`, a C++17 compiler and `cwebp` from libwebp. Set `CXX` to select another compiler. The supplied face studies provide the skin and hair detail. There is no image generation or network step during the build.

```sh
npm run cast
npm run build
npm run stills
```

The first command also accepts `npm run cast -- /path/to/Conclave-original-cast.zip`. It verifies the source revision, cast order, original spell definitions and runtime model hashes. It remakes the geometry, bakes occlusion, encodes three detail levels and compresses the four-minute animation into a single stream. See [credits and preparation](CREDITS.md) for provenance.

The last command uses installed Chrome to capture fifteen WebGPU stills and regenerate the comparison guide. Run `npm run gallery` to reuse the supplied stills and write `references/index.html`, `references/SHA256SUMS` and the single-file `dist/cast.html`. Keep the guide, source archive and the earlier player in `comparison/` private. The comparison copy shows the restored rigs before the new faces and clothing.

| Reference folder | Contents |
|---|---|
| `photos/` and `photos.json` | Five photographs as published, with credit and licence URLs |
| `portraits/` | Three more Sam Altman reference photographs as published |
| `casts/` | Five head projections from the supplied models |
| `plates/` | Five face textures |
| `penguin/` | The three supplied screenshots, unedited |
| `prompts.json` | Exact prompts and source image names for the five synthetic studies |
| `renders/` | Five portraits, five profiles, the 4K circle and four moments from the ending |

## Checks

After the build, install Chrome and use Playwright's WebKit for repeatable checks alongside installed Safari.

```sh
npx playwright-core install webkit
npm test
npm run test:engines
npm run test:gestures
npm run test:gallery
npm run test:pacing -- chrome
EXPORT_WIDTH=3840 npm run test:hosted
```

`npm run test:motion` checks angular velocity and changes of direction across the full four-minute loop at 24, 30 and 60 fps. The gesture test measures finger clearance against the moving sphere on all 14,400 poses per actor at 60 Hz. It also checks that both hands and the spell stay in frame for 25 frames around each release on four screen shapes. Use `npm run test:guest` to check the footfalls, camera framing and shoulder contact against the entire 17-second animation.

The pacing test uses a local copy of the standalone player with an added measurement script. It observes frame callbacks at native 4K through the director edit, orbit and portrait. It saves results and matched 4K captures in `build/pacing/`. Run it with one browser at a time. `IMAGES_ONLY=1` skips the timed portion. `npm run test:pacing -- safari` uses installed Safari on macOS.

On macOS, `EXPORT_WIDTH=3840 npm run test:safari` opens one temporary loopback test page in installed Safari. It uses no browser automation permissions. The page drives only its own copy of the static site and returns test results and a one-second MP4 to the local test server.

```sh
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- chrome
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- webkit
WEATHER=3 HEIGHTS=1440,2160 SAMPLES=210 npm run bench -- chrome
ENDING=1 WEATHER=3 HEIGHTS=1440,2160 SAMPLES=510 npm run bench -- chrome
VIEW=portrait WEATHER=3 OUTPUT_HEIGHT=2160 HEIGHTS=2160,1800,1620,1440 SAMPLES=90 npm run bench -- chrome
npm run film -- build/scene-4k.mp4 3840 56
ENDING=1 npm run film -- build/penguin-4k.mp4 3840 17
npm run test:motion -- comparison/The-Conclave-2.1.html
npm run study -- comparison/The-Conclave-2.1.html build/motion-study.mp4
```

Passing the 2.1 player to the motion check compares the two sets of joint transforms at 30 fps. The study renders the old and new players side by side. The last 23 seconds evaluate 120 poses per second and play them at 30 fps with motion blur off. The command requires the previous standalone edition.

The benchmark waits for each group of three GPU submissions after 15 warm-up frames. Set `ENDING=1` with `SAMPLES=510` to measure every frame of the 17-second ending. Set `OUTPUT_HEIGHT=2160` to keep a 4K output while varying the internal resolution. `VIEW` accepts `wide`, `portrait` or `guest`. Results measure rendering throughput. The display refresh rate, window size and browser scheduling also affect live playback. Weather values 0 to 3 select clear, rain, storm and snow. The film command accepts `BROWSER=webkit`, `WEATHER`, `ENDING=1` and `CAMERA_PATH` as environment variables. Give it a fresh output filename.

## Engine notes

- C++ samples 205 skeletal joints, five head transforms and five expression vectors. The browser shares one set of vertices between close, wide and shadow passes. WebGPU and WebGL 2 skin those vertices on the GPU.
- C++ creates the terrain, ruins, woodland, cast and camera transforms. A SIMD light grid stores sky irradiance and the contribution from reflected firelight. The browser uploads compact scanned plants, pine sprays and material mipmaps. Supported adapters use BC1 for opaque colour maps.
- WebGPU generates visibility commands from scene bounds. The renderer uses normal and roughness maps, parallax on the soil, anisotropic GGX, approximate foliage scattering, moon shadows, six fire shadow faces and five projections for the spells.
- Each spell uses a small depth-tested volume and the actor’s current hand charge. The blue arcs and violet tendrils use the actual index tips. The six fire shadow projections share a consistent surface offset, and taps crossing a face edge use the adjacent projection.
- Pine tips have individual flexibility and phase. The renderer prepares grass and fern weights once, then uses one travelling gust for the forest, loose snow, scarf and embers. It evaluates the previous wind and skeletal pose to follow motion on screen.
- A 3D compute grid transports fuel, heat, smoke and velocity at 30 Hz. Ten burning logs settle independently. Advected gas, heat distortion, ash, sparks and wind use the same scene clock. Seeking reconstructs the local fire field, so stepping backwards can give different flames.
- The renderer integrates mist and light shafts, estimates ambient occlusion from depth, traces reflections on screen and uses per-surface motion and depth to resolve recent frames at display resolution. Camera edits reset history. Fire and fine particles reduce its weight. Skinning, displaced foliage and procedural meshes supply their own previous positions. Screen-space reflections lose objects outside the frame. Live rendering shortens some filter passes. Film export uses full sampling. All output is SDR.
- The guest mesh keeps the same index list for the whole shot. The hidden guest takes no per-frame geometry work after the first allocation. A knitted scarf, eyelids, bill, snow flecks, laptop and feet respond to the same timeline in the live player and the export.
- Web Audio builds the fire, wind, weather, five spell voices, soft footsteps, bells and the landing locally. Distance and camera direction drive stereo placement. The offline mix uses the same sources and an impulse response generated from a fixed seed.
