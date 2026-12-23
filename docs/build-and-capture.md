# Building, capturing and checking

## Build the player

The `main` branch includes the prepared cast, motion, lighting and textures. Cloning
just this branch skips the older scene and its large source assets. The tested Mac
toolchain is Node.js 26.15 and Zig 0.14.1. Zig compiles C++20 to WebAssembly.

```sh
git clone --single-branch --branch main https://github.com/magrathean-uk/conclave.git
cd conclave
npm ci
npm run build
```

If you need Zig, run the following after `npm ci`. [The build script](../tools/compile.sh)
uses the `ziglang` package in `.venv` first, then `zig` on `PATH`. It stops if the
version is not 0.14.1. Set `ALLOW_ZIG=1` to try another version.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ziglang==0.14.1
npm run build
```

| Output | Use |
| --- | --- |
| `build/scene.wasm` | Compiled scene used by the player and engine tests |
| `dist/index.html` | Open directly in Chrome or Safari, including offline |
| `dist/site/` | Serve this directory over HTTPS |

The normal build needs no source ZIP. To change a face, rig or animation, see
[Preparing the cast and artwork](artwork.md). For the browser and engine tests,
see [Running the checks](checks.md).

## Host the website

Serve the contents of `dist/site/` together. Keep `index.html` and its `assets/`
directory at the same level, even in a subdirectory such as `/conclave/`. For a
local preview, start a server from the checkout and visit `http://127.0.0.1:8000/`.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/site
```

- Revalidate the HTML on each visit. The 41 images and six binary streams are in
  `assets/objects/`. Each filename is the full SHA-256 of the file, 64 hex digits,
  then `.jpg`, `.webp` or `.bin`. Unchanged files can stay cached.
- On the live site, the website Worker caches only files that match
  `/conclave/assets/objects/<64 hex digits>.<ext>` at the edge for one year. Keep
  this layout.
- Serve `.bin` files as `application/octet-stream` with no `Content-Encoding` header.
  The player decompresses the gzip bytes itself.
- Upload new assets before switching the HTML. Leave previous assets available for
  people who still have an older page open.
- Keep the checkout, source ZIP, reference guide and comparison players private.
  The player needs no application server or upload endpoint.

Before an upload, build the site and run both checks. The first needs Chrome. The
second also needs [Playwright WebKit](checks.md).

```sh
npm run build
npm run test:site
npm run test:hosted
```

The build recreates `dist/site/` each time. It stops if an image is missing from
`assets/` or `assets/cast/`, or if either folder holds a `.jpg` or `.webp` that the
player does not use.

## Film a camera path

1. Choose a view and press the sliders button. In **Film**, press **Add position**.
2. Move the camera and add another position. You can keep up to 48. **Undo** removes
   the most recent one.
3. Set **Path length** between 2 and 120 seconds. **Play path** travels there and
   back. **Save** downloads a JSON copy. Use **Load** to restore it in another
   browser or after clearing local storage.
4. Choose **Saved path**, select 1080p, 1440p or 4K, then press **Export MP4**.
   The film makes one trip. Use **Cancel** or **Escape** to return to the scene.

| Film | What the export contains |
| --- | --- |
| Director | The full 56-second sequence, or 39 seconds with the penguin switched off for Director. Shorter clips are available |
| Penguin visit | The final 17 seconds, starting at the same cast pose as in Director |
| Current view | The selected camera from the current scene time. Use it to keep filming after Ping lands |
| Saved path | One pass through the saved positions over the chosen path length |

The browser encodes H.264 at 30 fps. Sound in the live player can stay muted. The
exporter mixes stereo audio separately and adds a 48 kHz AAC track when supported.
If the browser cannot encode at 4K, try a smaller size. A long film can use several
hundred megabytes of memory before it downloads.

## Capture from the command line

Install Chrome and choose a fresh filename for each film. The final two arguments
are the width in pixels and the length in seconds.

```sh
npm run film -- build/scene-4k.mp4 3840 56
ENDING=1 npm run film -- build/penguin-4k.mp4 3840 17
```

Set `BROWSER=webkit` for Playwright WebKit, `CAMERA_PATH` to a saved JSON file or
`WEATHER` to `0` for clear, `1` for rain, `2` for storm or `3` for snow. For a saved
path, use its duration in seconds as the last argument. The command checks the frame
count and requires stereo audio before writing the film.
