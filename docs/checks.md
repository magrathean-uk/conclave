# Running the checks

Start with a [built checkout](build-and-capture.md#build-the-player) and installed
Chrome. Run these commands from the repository root. Playwright WebKit is a separate
browser build. The Safari checks below use the installed Mac app.

```sh
npx playwright-core install webkit
npm test
npm run test:engines
npm run test:gallery
EXPORT_WIDTH=3840 npm run test:hosted
```

| Command | What to check |
| --- | --- |
| `npm test` | Rebuilds the scene and both editions. Checks the cast, engine, visit, motion, gestures and website edition, then Chrome playback, temporal rendering, recovery and film export in the standalone player |
| `npm run test:site` | Opens the website edition in Chrome from a local subdirectory. Checks that it starts without errors, requests every asset of the scene once and contacts no other host |
| `npm run test:engines` | WebKit playback, frame reconstruction and film export, then WebGL 2 in Chrome and WebKit |
| `npm run test:gestures` | Finger clearance over 14,400 poses per actor. Checks framing for 25 frames around each spell release in four aspect ratios |
| `npm run test:gallery` | Compares the guide and its images with the recorded checksums, writes `dist/cast.html` and checks both editions at desktop and phone widths in Chrome and WebKit |
| `npm run test:hosted` | Serves the website in a local subdirectory, loads the assets and exports a one-second clip in Chrome and WebKit |
| `npm run check:live` | Compares the published page with this checkout and its current build, including policy, build digest, engine bytes and every content-addressed asset. It only reads. See [Publishing](publishing.md) |
| `npm run test:build` | Exercises concurrent and interrupted builds, output rollback and stale inputs in a disposable checkout copy. Run `npm run build` first. |

On a Mac, `EXPORT_WIDTH=3840 npm run test:safari` opens a temporary page on the
loopback interface in Safari. The page controls its own copy of the scene and returns
the results and a one-second film to the local test server.

## Check motion and the visit

`npm run test:motion` measures head and wrist rotation across the four-minute loop at
24, 30 and 60 fps. `npm run test:guest` checks footfalls, framing, shoulder contact
and continued playback after the 17-second visit. Both run as part of `npm test`,
along with `npm run test:gestures` and `npm run test:site`.

To compare against the earlier player, first [extract the comparison files](artwork.md#recover-the-original-models).
Use a fresh output filename for the film.

```sh
npm run test:motion -- comparison/The-Conclave-2.1.html
npm run study -- comparison/The-Conclave-2.1.html build/motion-study.mp4
```

The first command compares joint transforms at 30 fps. The second shows the two
players side by side with motion blur and depth of field off. Each side is labelled with
the version in its page, or with the filename if the page has none. The last 23 seconds
sample 120 poses per second and show them at 30 fps so you can inspect a turn or a
release.

## Compare WebGL cast texture sampling

Build the player and generate the cast shader study. It compares the current shader
with a version that selects just the clothing or head textures and skips the portrait
sample where its weight is zero. Open the generated page on the desktop or phone you
want to measure and select **Run WebGL cast study**.

```sh
npm run build
node tests/cast-shader.mjs
python3 -m http.server 8300 --bind 0.0.0.0 --directory build/cast-shader-study
```

To test a phone, open the build machine’s local network address at port 8300 from the
phone. Use the same `height`, `samples` and `pairs` query values for each comparison.
The defaults are 480 lines on the short side, 30 frames per run and three pairs.
Use `view=wide` or `view=portrait` to choose the timing sequence. Keep the page in
the foreground during each run.

The report compares every RGBA byte in wide, upright, moving and close-eye frames.
It also compares each baseline with a repeat of itself. When all pairs match, it
reports cast-pass timings from the WebGL timer extension where available and frame
intervals from separate runs without timer queries. Each pair repeats the same
sequence and alternates the order. Measure on at least one physical desktop and one
mobile adapter. Save the reports with the device and browser details. Keep the current
shader if pixels differ or timing is inconclusive.

## Measure playback and rendering

Use the pacing test for the frame intervals a viewer sees. Run one browser at a time.

```sh
npm run test:pacing -- chrome
npm run test:pacing -- webkit
npm run test:pacing -- safari
```

A local copy of the player records animation callbacks at native 4K through Director,
an orbit and a portrait. Results and matching stills go to `build/pacing/`. Set
`IMAGES_ONLY=1` to skip the timed portion. The Safari command needs macOS.

`SCALE=1620/2160` plays at that internal resolution and `SCALE=auto` lets the player
choose. `START` and `SECONDS` play one stretch of Director. The report names the longest
gap and the scene time at which it ended. Each of these runs has its own folder, such as
`build/pacing/chrome-1620/`.

Use the benchmark for rendering throughput. It draws 15 warm-up frames and waits for
each group of up to three GPU submissions. `SAMPLES` takes a positive integer. Display refresh, window size and browser
scheduling also affect live playback.

On a 4K display, automatic quality steps through 2160, 1800, 1620 and 1440 lines. In
WebGL mode it can go further down, to 1080 and 720.

```sh
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- chrome
HEIGHTS=1080,1440,2160 SAMPLES=210 npm run bench -- webkit
WEATHER=3 HEIGHTS=1440,2160 SAMPLES=210 npm run bench -- chrome
ENDING=1 WEATHER=3 HEIGHTS=1440,2160 SAMPLES=510 npm run bench -- chrome
VIEW=portrait WEATHER=3 OUTPUT_HEIGHT=2160 HEIGHTS=2160,1800,1620,1440 SAMPLES=90 npm run bench -- chrome
```

`ENDING=1` with 510 samples covers the complete visit. `VIEW` accepts `wide`,
`portrait` or `guest`. Set `OUTPUT_HEIGHT=2160` to compare internal resolutions with
the same 4K output. The [film settings](build-and-capture.md#capture-from-the-command-line)
list the weather numbers.

`SCALE=1620/2160` draws each height at that internal resolution. `PROFILE=1` adds the mean
and the longest GPU time of every pass, where the browser has a GPU clock.

The [recorded results](../CHECKS.md) separate the continuous playback checks from
the earlier measurements on one Mac. They include frame intervals, joint angles,
finger clearance, film formats and the unresolved pause in one 1620p run.

## BC1 startup profiling

After `npm run build`, run `node tests/startup-profile.mjs` and serve the directory
it prints under `build/startup-profile/` on loopback. The generated standalone
and hosted pages use the same build and keep the probe outside `dist/site/`.

Open `/standalone.html?renderer=gpu&variant=bc` or
`/hosted/?renderer=gpu&variant=bc` on a BC-capable WebGPU device. The `bc` variant
uses the ordinary BC1 startup, `yield` gives the browser a task between BC1
uploads, and `rgba` requests the ordinary RGBA path on the same adapter.
Use loopback on the test device or a private HTTPS origin so WebGPU is available.

Alternate the three variants with the same viewport, pointer type and browser
settings. Measure cold hosted runs in fresh browser contexts and keep warm runs
separate. The page reports time to the first usable frame, supported long-task
entries, texture work and two seconds of frame intervals. JS heap samples cover
startup observation points and texture uploads. Use browser or device tooling
for process memory and GPU memory.

Repeat with `&verify=1` to compare complete BC1 mip hashes and a fixed rendered
frame between `bc` and `yield`. Verification runs copy data for hashing, so use
the ordinary runs for timing. Compare upload order across paired runs where
loads become ready in the same order. Test both editions and both pointer sizes
before choosing a startup change.
