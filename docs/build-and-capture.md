# Building, capturing and checking

## Build the player

The `main` branch includes the prepared cast, motion, lighting and textures. Cloning
just this branch skips the older scene and its large source assets. The tested Mac
toolchain is Node.js 26.15 and Zig 0.14.1. Zig 0.17.1 gives the same forest, cast and
weather to the last bit. Zig compiles C++20 to WebAssembly. Python 3 coordinates
builds that share a checkout.

```sh
git clone --single-branch --branch main https://github.com/magrathean-uk/conclave.git
cd conclave
npm ci
npm run build
```

If you need Zig, run the following after `npm ci`. [The build script](../tools/compile.sh)
looks for Zig 0.17.1 or 0.14.1 in `.venv`, then on `PATH`, and stops if neither has one.
Set `ALLOW_ZIG=1` to use the first Zig it finds, whatever the version.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ziglang==0.17.1
npm run build
```

| Output | Use |
| --- | --- |
| `build/scene.wasm` | Compiled scene used by the player and engine tests |
| `build/scene.json` | Source and engine digests used by the freshness checks |
| `dist/index.html` | Open directly in Chrome or Safari, including offline |
| `dist/site/` | Serve this directory over HTTPS |

Builds in one checkout run in sequence. Both editions are staged and replaced
together. If a build is interrupted during replacement, the next build recovers
the previous output before continuing. If an input changes during the build,
rerun the build after the edit finishes.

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

The page loads 41 images and eight binary streams from `assets/objects/`: the engine,
the plants, the motion and the five performers. The folder also holds the preview picture
for shared links. Each filename is the full SHA-256 of the file, 64 hex digits, then
`.jpg`, `.webp` or `.bin`.

The server must send these headers:

| Files | Headers |
| --- | --- |
| `index.html` | `Content-Type: text/html; charset=utf-8`<br>`Cache-Control: no-cache` together with an `ETag`<br>`Content-Security-Policy: frame-ancestors 'none'`<br>`X-Frame-Options: DENY` |
| `assets/objects/` | `Content-Type: image/jpeg`, `image/webp` or `application/octet-stream`<br>`Cache-Control: public, max-age=31536000, immutable` |

- With `no-cache` the browser keeps the page but asks on each visit whether it has
  changed. A request with a matching `If-None-Match` must get a short `304` answer.
  `no-store` would send the whole page every time.
- The two framing headers stop other websites from showing the scene inside their own
  pages. Browsers ignore `frame-ancestors` in the policy tag of the page, so it has to
  be a header. The tag stays, and browsers apply both.
- On the live site, the website Worker caches only files that match
  `/conclave/assets/objects/<64 hex digits>.<ext>` at the edge for one year. Keep
  this layout.
- Send no `Content-Encoding` header with `.bin` files. The player decompresses the
  gzip bytes itself.
- Upload new assets before switching the HTML. Leave previous assets available for
  people who still have an older page open. [Publishing](publishing.md) has the steps
  and the way back.
- Keep the checkout, source ZIP, reference guide and comparison players private.
  The player needs no application server or upload endpoint.

Before an upload, build the site and run both checks. The first needs Chrome. The
second also needs [Playwright WebKit](checks.md).

```sh
npm run build
npm run test:site
npm run test:hosted
```

After an upload, `npm run check:live` compares the live page with the checkout. It only
reads.

The build recreates `dist/site/` each time. It stops if an image is missing from
`assets/` or `assets/cast/`, or if either folder holds a `.jpg` or `.webp` that the
player does not use.

## Film a camera path

1. Choose a view and press the sliders button. In **Film**, press **Add position**.
2. Move the camera and add another position. You can keep up to 48. **Undo** removes
   the most recent one. A position keeps the place, lens and focus of the camera. The
   stronger background blur of close-ups and of Ping's shots stays with those cameras.
3. Set **Path length** between 2 and 120 seconds. **Play path** travels there and
   back. **Save** downloads a JSON copy. Use **Load** to restore it in another
   browser or after clearing local storage. If the browser cannot save a change,
   the edited path stays available on the current page. Use **Save** to keep a copy.
4. Choose **Saved path**, select the shape of the picture and 1080p, 1440p or 4K, then
   press **Export MP4**. A film can be wide, upright at 9:16 or square. The film makes
   one trip. Use **Cancel** or **Escape** to return to the scene during preparation,
   rendering or audio mixing.

| Film | What the export contains |
| --- | --- |
| Director | The full 56-second sequence, or 39 seconds with **Penguin in Director** off. Shorter clips are available |
| Penguin visit | The final 17 seconds, starting at the same cast pose as in Director |
| Current view | The selected camera from the current scene time. Use it to keep filming after Ping lands |
| Saved path | One pass through the saved positions over the chosen path length |

The browser encodes H.264 at 30 fps. Sound in the live player can stay muted. The
exporter mixes stereo audio separately and adds a 48 kHz AAC track when supported.
If the browser cannot encode at 4K, try a smaller size. A long film can use several
hundred megabytes of memory before it downloads. Where the browser can share files, a
button beside the export button offers the finished film to other apps.

## Capture from the command line

Install Chrome, build the player and choose a fresh filename in an existing folder for
each film. The final two arguments are the width in pixels and the length in seconds.
These films are wide.

```sh
npm run film -- build/scene-4k.mp4 3840 56
ENDING=1 npm run film -- build/penguin-4k.mp4 3840 17
```

Set `BROWSER=webkit` for Playwright WebKit or `BROWSER=chrome` for Chrome, `CAMERA_PATH` to a saved JSON file or
`WEATHER` to `0` for clear, `1` for rain, `2` for storm or `3` for snow. Other values are
refused. A saved path is filmed over the length stored in its file, so leave out the last
argument. `CAMERA_PATH` and `ENDING=1` cannot be combined.

The command checks the frame count and requires stereo audio. It reserves `<name>.partial`
during capture and saves the completed film only if the final filename is still available.
`npm run film`, `npm run stills` and `npm run study` stop
if `dist/index.html` was not built from the current files. Then run `npm run build` first.
