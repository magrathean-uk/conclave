# The Conclave

A winter woodland scene that people explore and film in the browser. A C++20 engine, compiled to WebAssembly with Zig, builds and animates the scene. The web player draws it with WebGPU, or with WebGL 2 where WebGPU is missing. Smooth, steady playback is the product.

## Layout

| Path | Contents |
| --- | --- |
| `src/` | The engine: terrain, forest, cast, Ping the penguin, cameras. `scene.cpp` holds the exports |
| `gpu/` | WGSL shaders for WebGPU |
| `shaders/` | GLSL shaders for WebGL 2 |
| `web/` | The page and player: renderers, sound, camera paths, film export |
| `tools/` | Compiler script, packer, capture commands, artwork preparation |
| `tests/` | Engine tests in Node and browser tests with Playwright |
| `assets/` | Runtime textures, models and motion. Every image, model and motion file ships |
| `references/` | Private photographs, plates and stills. None of it ships |
| `docs/` | Guides. `docs/README.md` is the index |

## Build and run

Needs Node.js 26 and Zig 0.14.1. Other Zig versions are untested, and the build turns every compiler warning into an error. `docs/build-and-capture.md` shows how to install Zig into `.venv`.

```sh
npm ci
npm run build
```

- `build/scene.wasm` is the engine. The Node tests read it.
- `dist/index.html` is the standalone player. Open it directly.
- `dist/site/` is the website. Serve it: `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/site`
- Add `?renderer=gpu` or `?renderer=gl` to the address to choose a renderer.

`build/` and `dist/` are ignored by Git and survive a branch switch, so build again before you test or capture.

## Check

There is no linter and no CI. Run the smallest check that covers the change, then `npm test` before a merge.

| Change | Command |
| --- | --- |
| Main check, in installed Chrome | `npm test` (builds first) |
| Cast files, engine | `node tests/cast.mjs`, `node tests/engine.mjs` |
| Ping | `npm run test:guest` |
| Heads, wrists, feet | `npm run test:motion` |
| Fingers, cuffs, framing | `npm run test:gestures` |
| Controls, layout | `node tests/browser.mjs chrome` |
| WebGL fallback | `MODE=gl node tests/browser.mjs chrome` |
| Frame reconstruction, automatic quality | `node tests/temporal.mjs chrome` |
| Device loss, recovery | `node tests/resilience.mjs` |
| Film export | `node tests/film.mjs chrome` |
| Packer, website edition | `npm run test:site`, and `npm run test:hosted` before an upload |
| Speed | `npm run bench -- chrome`, `npm run test:pacing -- chrome` |

`npm test` leaves out the WebGL fallback and speed checks and does not cover everything else in the table. Its script in `package.json` lists what it runs. Run the others yourself when they apply. `npm run test:engines`, `test:hosted`, `test:temporal` and `test:gallery` also need Playwright's WebKit. `npm run test:safari` opens a page in the installed Safari. Run one browser check at a time, because they share the GPU and disturb each other's timing. `docs/checks.md` explains the setup and settings.

## What must stay true

- **Only the contents of `dist/site/` are published.** The packer works from a fixed list and stops when `assets/` or `assets/cast/` holds any other `.jpg` or `.webp`. Add a new image to that list on purpose, and never loosen the check.
- **The page makes no request to another host.** It has no account, telemetry or upload, and its security policy enforces that. The standalone file must work offline.
- **Files in `web/` are not modules.** `tools/pack.mjs` joins the scripts into one in a fixed order. All top-level names share one scope, and a new file must be added to that list.
- **Tests and capture tools use the player's own names**, such as `renderer`, `settings`, `recording`, `sceneTime` and `encodeMovie`. Search `tests/` and `tools/` before you rename one.
- **Both renderers show the same cast, clearing and cameras.** WebGL leaves out the advanced lighting, weather and lens effects. Check a change to geometry, cameras or materials in WebGL too, because a wrong picture there raises no error.
- **Material numbers come from the enum in `src/mesh.hpp`** and are written as plain numbers in both shader sets and some tests. Add new ones at the end. Inserting one gives other objects the wrong surface.
- **Ping's camera cut times are repeated**: all in `src/guest-motion.hpp` and `web/director.js`, and some in `web/gpu.js` for focus and shadows. Change them together, or film frames blend across a cut and focus changes at the wrong moment.
- **The frame data in `writeFrame()` in `web/gpu.js` matches the struct in `gpu/common.wgsl`.** `tests/temporal.mjs` fills the same block by hand.
- **Poses depend only on the scene clock, the clock of Ping's visit and the wind setting.** The same values give the same pose, which films and tests rely on. Do not let a pose depend on earlier frames.
- **Films are rendered frame by frame at 30 fixed steps a second, not in real time.** A shortcut for live speed must not reach them.
- **Claims about speed need numbers.** Give the same benchmark before and after, with the machine and browser.
- **Every new asset needs its source and licence** in `CREDITS.md` or `PHOTO-CREDITS.md`. The photograph credits are packed into the page.

## Commands that replace tracked files

The guide here is `references/index.html`, a private page that compares the cast with its sources.

- `npm run cast` rewrites `assets/cast/` and needs the private archive of original models. Save local edits first.
- `tools/materials.sh` and `tools/botany.mjs` rewrite textures and plants in `assets/` and need the older environment files.
- `npm run stills` rewrites `references/renders/`, the guide and its checksums. Committing a run can add about 13 MB to the history, so run it only when the pictures must change.
- `npm run gallery` and `npm run test:gallery` rewrite the guide and its checksums.

## Needs separate approval

- Publishing `dist/site/`, and any change to the host or its cache: it is live for visitors at once.
- Tags, releases and their files.
- Deleting branches or rewriting history. `legacy/vps-main` holds the older environment files for rebuilding the woodland, and `main` has no copy of them.
- Changes to licences, notices, credits, or how the page describes the real people it shows.
- Sharing anything from `references/`, the source archive or the original models.

## Where things are recorded

- `docs/engine.md`: how the scene works and why.
- `CHECKS.md`: measured results, with hardware and limits. Change a figure only after measuring again.
- `docs/artwork.md` and `CREDITS.md`: where models, photographs and textures come from.
- `docs/play.md`: what visitors are told. Keep it in step with the controls.

## Done means

- The build passes, and so do the checks for the files you changed. Say which ones did not run.
- A visible change was looked at in WebGPU and in WebGL, wide and on a narrow screen.
- The guide in `docs/` that describes the changed behaviour is correct.
- `git status` shows only the files you meant to change.
