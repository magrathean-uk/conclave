# The Conclave verification results

[Running the checks](docs/checks.md) covers the test commands, browser setup and benchmark settings.

## Continuous playback in 2.2.1

The standalone player runs through the former 17-second pause and the 56-second Director restart. The browser checks exercise pause, resume, single-frame stepping, dismissal, restart, switching to Sam, free flight and a saved camera path. The optional 39-second Director loop and the fixed 17-second and 56-second film choices remain available.

The engine check sampled 420 consecutive frames starting at 17 seconds, both sides of the cast loop and individual times up to four hours. The camera stayed wide while the penguin moved, the fire varied and the laptop stayed fixed. The rider stayed within 0.1 mm of his place on Sam’s upper spine joint. The guest test now measures against the skinned jacket instead. Over the 48 start times his body sat 69 to 78 mm inside it. At 48 start times both heads fit Sam’s standard view and close-up at phone, square and landscape aspect ratios.

Hosted playback ran past the old stop in Chrome, Playwright WebKit and installed Safari. Each browser loaded all 47 assets and exported a one-second 4K clip with stereo sound.

## Compact motion and texture experiments

On Linux Cloud with Node.js 26.15.1 and Zig 0.17.1, both cast builds regenerated
from the recorded archive. The default RIG1 motion matched the decoded tracked
stream. Every other cast file matched byte for byte between the builds. Both
formats produced identical cast, engine, guest, motion and gesture test logs,
and identical sampled scene state, joint palettes, ranges and geometry across
120 poses in the current engine. The earlier palm-reading engine accepted the
regenerated RIG1 and rejected the versioned RIG2.

| Compact motion output | Bytes saved |
|---|---:|
| Decoded motion stream | 345,660 |
| Gzip motion stream | 122,619 |
| Standalone HTML | 163,492 |
| Hosted folder | 122,619 |

Two alternating bind trials on the same Cloud AMD EPYC machine used four warm-up
calls and 16 measured calls per format in each trial. The RIG1 and RIG2 medians
were 4.99 and 4.43 ms in the first trial, then 4.13 and 3.96 ms. File reads,
inflation and copying into WebAssembly memory were outside these timings.
SwiftShader WebGL matched ten standalone frames and three frames supplied to
the H.264 encoder. RIG1 remains the default for shipped builds.

The [BC1 startup probe](docs/checks.md#bc1-startup-profiling) passed simulated
full-size and resized uploads, including the RGBA control, compressed byte
checks, stopping queued work on failure and closing owned bitmaps. Timing to
the first usable frame remains open on BC-capable hardware.

The [WebGL cast study](docs/checks.md#compare-webgl-cast-texture-sampling) matched
all six full-frame comparisons and baseline repeats in Chromium 156 using
SwiftShader. The study also exercised cast-pass timer queries and separate
frame-cadence runs. Physical desktop and mobile shader timing remains open.

## Earlier 2.2 release measurements

Checked on 16 December 2026 with an Apple M3 Pro Mac, 36 GB of unified memory and macOS 27.2. The build used Node.js 26.15.0 and Zig 0.14.1. The player and films use standard dynamic range.

### The cast in motion

The comparison uses the WebAssembly, performance tracks and body transforms of the 2.1 and 2.2 standalone editions. It samples the four-minute performance at 30 fps including the loop boundary. Each figure below is the maximum across all five actors. The turn is the angle between consecutive poses. The second measure compares the two most recent turns as vectors, so a sudden reversal counts even at constant speed.

| Joint | Measure | 2.1 | 2.2 |
|---|---|---:|---:|
| Head | Degrees per frame | 9.9406 | 2.5832 |
| Head | Change in degrees per frame² | 9.8550 | 0.3082 |
| Wrist | Degrees per frame | 3.7613 | 3.9025 |
| Wrist | Change in degrees per frame² | 1.3579 | 0.4508 |

The sharpest changes fell by 96.9% for heads and 66.8% for wrists. The fastest wrist movement is slightly quicker. These are measures of continuity. The side-by-side film is the visual check for acting, timing and likeness.

- The motion test checks the union of three timelines at 24, 30 and 60 fps. The largest measured drift of a planted ankle along any axis was 0.0075 mm. The preview checks include two landings that cross the four-minute loop.
- The old collar and ring could change their orientation abruptly when a finger passed a particular angle. The two close checks now measure 0.0262 mm and 0.0318 mm of maximum vertex travel across those instants.
- The gesture test samples each actor at 60 Hz, giving 72,000 poses in total. It measures the nearest skin or nail vertex against the outermost point on the moving crystal. The glow, trails and sparks can touch the hand.
- The framing check uses the actual peak of each spell in the director edit. It projects every finger and crystal vertex for 25 frames around each release in tall, square, widescreen and ultrawide views. The smallest margin is the distance to the nearest image edge as a percentage of the relevant dimension.

| Performer | Minimum finger gap | Release | Smallest frame margin |
|---|---:|---:|---:|
| Elon | 9.8 mm | 12.30 s | 5.5% |
| Mark | 5.2 mm | 15.10 s | 4.2% |
| Jensen | 5.7 mm | 20.27 s | 6.3% |
| Sam | 11.3 mm | 23.33 s | 6.1% |
| Dario | 5.5 mm | 27.87 s | 13.3% |

The five pairs of body and head meshes contain 997,693 skinned vertices. Their close, wide and shadow levels contain 1,132,460, 307,107 and 59,244 triangles. The cast checks cover joint indices, weights, blinking, portrait framing, colour assignments and rejection of a truncated motion stream. The private guide has 36 images, including four photographs for Sam. Both its embedded and folder versions passed a check in Chrome and Playwright WebKit at desktop width and at 375 pixels.

### Guest and clearing

The full edit has 16 shots. The 17-second ending begins after 39 seconds. The guest test checks all 510 frames in four aspect ratios and a further 48 starting times across the cast loop. Each of the 26 footprints was checked against actual toe positions. The laptop stays grounded after 5.52 seconds. The penguin reaches 1.629 metres at 12.40 seconds and is locked to Sam’s upper spine from 12.67 seconds. Cancelling the preview restores the underlying cast pose.

Overhead captures at the same camera and clock show that the straight shadow edge below the fire has gone. The clearing was checked in snow, rain and clear weather. The foliage check counts 71,640 anchored forest sprays, 12,804 attached to the two firs and 435 fixed to the wreath. In both Chrome and Playwright WebKit a GPU test used the production vertex functions to compare two gusts. The sampled fir moved 34.19 mm, a free tip moved 24.78 mm and the grass moved 2.30 mm. The fixed points stayed still. Decoration alignment and previous wind positions agreed within one micrometre. Turning off the wind removed all movement in the probe.

### Native 4K playback

The timing page uses the production animation loop on a local copy of the player. It fixes the drawing surface and internal resolution at 3840 × 2160 with snow, wind, the guest and normal motion enabled. Each browser ran alone. The full edit ran for 56 seconds. The orbit and the close-up of Sam ran for six seconds each. Intervals include initial presentation and shot changes. The figures describe browser animation callbacks and can vary with system load and display scheduling.

| Browser | Full edit | Orbit | Face | Full edit p95 | Full edit p99 | Gaps over 50 ms |
|---|---:|---:|---:|---:|---:|---:|
| Chrome 159 headless | 55.91 fps | 53.15 fps | 60.00 fps | 20.7 ms | 22.4 ms | 3 |
| Safari 27.2 installed | 56.63 fps | 53.11 fps | 60.01 fps | 26 ms | 33 ms | 7 |

4 of 3,132 Chrome intervals and 27 of 3,176 Safari intervals exceeded the 33.33 ms budget for 30 fps. The longest gap in each full run immediately followed the switch to 4K. Three extra native Safari passes over the overhead shot averaged 53.81 to 54.78 fps without a gap over 50 ms. One separate 1620p reconstruction trial had a 1.203-second pause. Four more 1620p runs through that section averaged 58.89 to 60.06 fps and two native runs averaged 55.06 to 55.38 fps. All six repeat runs had zero gaps over 50 ms. The cause of the single long pause remains unresolved. The 1620p figures come from one-off manual runs, because the test could only play at full resolution. `SCALE=1620/2160` now repeats them.

#### Internal resolution

This second test measures time per completed frame in milliseconds. The player still produces a 3840 × 2160 picture at each setting. Each run drew 15 warm-up frames and 90 measured frames, waiting for the GPU after each batch of three. These are throughput measurements independent of the screen refresh rate. They cover the wide shot, Sam’s spell and the guest landing.

| Engine and shot | Native 2160p | 1800p | 1620p | 1440p |
|---|---:|---:|---:|---:|
| Chrome, wide | 16.76 | 14.68 | 11.74 | 10.55 |
| Chrome, Sam | 16.53 | 13.74 | 11.22 | 10.42 |
| Chrome, guest | 17.15 | 14.38 | 13.13 | 12.71 |
| Playwright WebKit, wide | 17.59 | 13.59 | 12.11 | 10.77 |
| Playwright WebKit, Sam | 17.08 | 13.02 | 11.88 | 10.39 |
| Playwright WebKit, guest | 18.30 | 16.11 | 13.69 | 13.76 |

Rendering at 1620p and reconstructing the 4K output saved 23–32% of frame time across these six runs. The lowest resolution did little for the guest shot in WebKit. Automatic quality starts at native on desktop WebGPU and waits for sustained slow readings before stepping down.

### Playback and export checks

Chrome and Playwright WebKit exercised WebGPU and WebGL 2, the five views and portraits, the guest button, the scene toggle, playback, frame stepping, saved paths, weather controls and narrow screens. The tests also covered touch input, graphics device loss, WebGL recovery and unsupported APIs in Chrome. The WebGPU pixel checks confirmed that camera cuts start from a clean frame, resizing the internal surface keeps the presented picture, and reduced motion suppresses blur. A separate test fed slow and fast timings to the production quality controller. It exercised each internal scale in both directions, checked the resolution readout and kept the output dimensions constant.

Chrome, Playwright WebKit and installed Safari opened the website build from a subdirectory on a temporary local server. Each requested all 47 files once and loaded a texture and the motion stream again from local cache. Each exported the first 30 frames of the ending as 3840 × 2160 video with stereo sound. The hosted test uses the browser window size and includes UI interaction. During one Safari run its short FPS readout fell to 19 in Jensen’s portrait. A follow-up at the same 3785 × 2160 canvas size measured 59.01 fps over 16 seconds. Its longest interval was 33 ms.

Chrome and Playwright WebKit downloaded six seconds of 1080p video, cancelled a separate export and restored the original player state. They checked that each output frame uses two spatial samples and that a shutter crossing a cut stays on the same shot. They reproduced the same pixels on repeated playback from a clean start within each browser. The exported standalone HTML also ran offline with sound on. Chrome looped the director sequence after 56.03 seconds. Playwright WebKit completed the guest preview after 17.03 seconds and held the ending. The shoulder contact check passed in both, with no external requests.

| Film | Format | Frames | Duration |
|---|---|---:|---:|
| Full edit | 3840 × 2160, H.264, AAC stereo | 1,680 | 56 s |
| Penguin | 3840 × 2160, H.264, AAC stereo | 510 | 17 s |
| Comparison | 1920 × 1080, H.264, silent | 1,470 | 49 s |

All three films use 30 fps. Both stereo mixes use 48 kHz. FFmpeg decoded all three in full. It reported no freeze of half a second or longer and no black interval of a tenth of a second or longer. Sample frames from all shots were inspected. The comparison disables motion blur in both players. Its last 23 seconds sample 120 distinct poses per second of source time and play them at quarter speed.

### Limits

Only one Mac was measured. Phone widths and touch input were emulated. Playwright WebKit is a separate build from installed Safari. WebGL 2 keeps the performance, decorations and guest but omits advanced weather and lens effects. Likeness remains a visual judgement. The 2.2 measurements used local builds.
