# How the scene runs

The [scene entry point](../src/scene.cpp) builds the terrain, ruins, woodland, cast and
camera transforms in C++20. [The compiler](../tools/compile.sh) targets WebAssembly
with SIMD. [The packer](../tools/pack.mjs) combines the module, shaders and browser
code into the standalone player and the website.

## Loading and storage

The standalone HTML embeds the images and compressed motion and mesh data. The
website loads those files separately. [The loader](../web/resources.js) checks the
browser’s Cache Storage for each asset URL before fetching it, then decompresses
the binary streams. The files have content hashes so an unchanged texture can be
reused across releases.

The engine keeps its meshes in fixed memory, and `streams()` splits them into
positions, normals and colours for the upload. The renderers upload the forest once.
From then on the BC1 encoder uses that memory for its pixels, so `gpu.js` starts the
textures after the forest.

The [camera controller](../web/director.js) saves path positions and duration in
local browser storage when available. Save a JSON copy before clearing browser data.
The player has no account, telemetry or upload endpoint.

## Motion and cameras

- [Rig preparation](../tools/rig.mjs) and [performance processing](../tools/performance.mjs)
  repair seven abrupt turns in each head track. The runtime samples 205 skeletal
  joints, five head transforms and five sets of expression weights.
- [The acting code](../src/acting.hpp) leads a head turn with the eyes, then brings the
  shoulders round. Elbows and wrists guide the palms. Each finger curls and releases
  separately. Both renderers apply the joint transforms to shared vertices on the GPU.
- [Ping’s motion](../src/guest-motion.hpp) follows the same clock as the cast. His
  landing follows Sam’s upper spine. Each foot keeps its place and angle from the
  strike until toe-off, so a turn on the spot becomes a few small steps. The cut
  times of his cameras stand in this file only, and `guestShot()` gives the number
  of the shot. The geometry keeps a fixed index list. His single guard hairs come
  last, from `guestHairStart()`, so that small shadow maps can leave them out.
  Hiding Ping skips the per-frame geometry work after the initial allocation.
  His fur keeps its shape, so it is built once and then only turned with his body.
- Each frame uploads only the positions and normals of the hands, the spells and Ping.
  Colours and materials never change and go up once. So do the positions at time 0:
  the grain of leather, metal, skin, wool, feathers and beak is read there, so it
  moves with the surface.
- `frame()` takes a 64-bit time and removes whole cycles from it before it changes
  to 32 bits. Motion stays smooth after the scene has run for days.
- The camera controller measures the Director cuts in tenths of a second. With the
  visit enabled, the last wide shot continues while Ping rides on Sam’s shoulder.
  The [player](../web/player.js) keeps the visit clock when you change cameras.
- A narrow window opens the lens so that the subject still fits. `viewLens()` and
  `viewFit()` give the lens and the fit that the last `camera()` call aims for, and
  `viewPitch()` gives the tilt that its limits allow.

## Rendering

The [WebGPU renderer](../web/gpu.js) uses [WGSL shaders](../gpu/). The
[WebGL 2 renderer](../web/renderer.js) uses [GLSL shaders](../shaders/) and keeps
the cast, fire, spells, decorations, cameras and sound. To test either renderer,
append `?renderer=gpu` or `?renderer=gl` to the player URL. The default tries WebGPU
first and falls back to WebGL 2.

### Light and fire

A SIMD grid stores light from the sky and fire reflected by nearby surfaces.
WebGPU culls the forest, each scanned pine and the needle sprays from their bounds.
Ferns and grass are always drawn. It samples normal and roughness maps,
soil parallax and directional reflections on materials. Light passes through
leaves. Supported devices use BC1 compression for opaque colour maps.

The renderer draws one shadow map for the moon, six around the fire and one per spell.
Live playback fills the next moon map in five frames, a fifth of the triangles in each,
with the cast last. Until then the old map stays in use, so there are two. Films, cuts
and a stopped clock draw the whole map in one frame at the exact time.
Samples that cross the edge of a fire shadow map use the neighbouring face.
Each [spell](../gpu/spells.wgsl)
uses a small volume, the performer’s hand position and the strength of the charge.
The blue arcs and violet tendrils start at the index fingertips.

[Combustion](../gpu/combustion.wgsl) moves fuel, heat, smoke and velocity through a
3D grid at 30 Hz. Then a [small pass](../gpu/bricks.wgsl) marks the parts of the grid
that hold heat or smoke. The march through the fire skips the samples in the other
parts and leaves the rest where they are, so the picture stays the same. Each skip
still moves the sample on, even when the brick ends less than one step ahead. Ten logs
settle independently. Seeking rebuilds the nearby fire field, so stepping backwards
can produce different flames.

### Wind and frame timing

Pine tips have individual flexibility and timing. A blade of grass bends with its
height above the soil, and ivy stays on the wall. [The builder](../src/woodland.hpp)
stores this weight in the fraction of a leaf's material number, so shaders take the
integer part as the material. A travelling gust moves the vegetation, loose snow,
scarf and embers. When the weather changes, `conditions()` blends the rain, the
snowfall and the strength of the wind from their last values in 1.6 seconds of scene
time, because the wind decides where a plant stands. `guestCue()` takes that strength
and the settled snow for Ping’s scarf and the snow on his head. Without them he
keeps the look of the default snow. The renderer keeps the previous wind and
joint positions so it can track moving leaves and hands across frames.

The [temporal pass](../gpu/temporal.wgsl) uses motion and depth to combine recent
frames at display resolution. Camera cuts discard earlier frames. Fire and fine
particles use less history. The renderer also uses depth for ambient occlusion,
mist and light shafts. Screen-space reflections lose objects outside the frame.

At 4K, automatic quality targets 30 fps. It measures frame cadence and GPU time
where available. Sustained load can reduce the internal height from 2160 to 1800,
1620 or 1440 pixels. With WebGPU the output stays at 2160. WebGL 2 scales its
canvas itself, so its output size drops with the internal size. See the
[measurement method](checks.md#measure-playback-and-rendering) before comparing runs.

## Sound and film

[Web Audio](../web/audio.js) synthesises fire, wind, weather, five spell voices,
footsteps, bells and the landing. Distance and camera direction place them in stereo.
The offline mix uses the same sources and a room response generated from a fixed seed.

The [exporter](../web/export.js) advances at 30 fixed steps per second. For each
WebGPU frame it averages two light samples before applying the film curve. The
shutter closes at cuts. With motion blur off, both samples use the same time.
Live playback shortens some filter passes. Film capture uses full sampling.
Both output standard dynamic range.
