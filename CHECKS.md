# The Conclave 2.1 verification

Checked locally on 16 December 2026. The test machine was an Apple M3 Pro Mac with 36 GB of unified memory and macOS 27.2. Chrome and Safari were the two target browsers.

## Cast and comparison guide

- The private source rebuilt the scene with Node.js 26.15.0 and Zig 0.14.1. The runtime assets were also regenerated separately from the original cast ZIP, five face studies and the brocade atlas using libwebp 1.6.0 and a native C++ compiler.
- All five body and head pairs decoded. Together they have 997,699 skinned vertices. The close, wide and shadow index lists contain 1,132,460, 307,104 and 59,251 triangles respectively across the five performers. The renderer selects a level for each view.
- The checks covered joint indices, skin weights, head positions, blink shapes, the 240-second loop, camera framing, all five original spell palettes and rejection of a truncated motion file.
- The finger test sampled each actor eight times per second for four minutes. The smallest gap between a sampled finger vertex and its own spell core was 12.4 mm. The test excludes the surrounding light trails and particles.
- A speed improvement shares each path tangent across a ring of stitching. All vertex and index bytes matched the previous calculation at 120 sampled poses with three wind settings.
- Chrome and Playwright WebKit loaded both editions of the guide, displayed all 27 images, switched comparison views and checked the credit links and a 375-pixel layout. The five embedded photographs matched the source files byte for byte.

## Browser checks

Chrome 159 and Playwright WebKit ran the WebGPU and WebGL 2 checks. They covered both costumes, each portrait and close-up, reduced motion, controls, responsive layouts, saved camera paths and invalid files. Chrome also exercised touch drag, pinch, device loss, restored WebGL state and unavailable graphics APIs.

Chrome, Playwright WebKit and installed Safari 27.2 opened the hosted build from a subdirectory on a temporary local server. Each engine requested all 48 assets once and read a texture and the motion stream back from Cache Storage. The checks switched the central character to close-up, changed both outfits and exported 24 frames at 3840 × 2160 with stereo audio. Safari ran in rain. Chrome and automated WebKit ran in snow.

## Rendering throughput

The standalone file used WebGPU with BC1 textures and a moving wide camera. Each result covers 210 timed frames after 15 warm-up frames. The benchmark waited for GPU completion every three submissions. The values are frames per second.

| Engine | Weather | 2560 × 1440 | 3840 × 2160 |
|---|---|---:|---:|
| Chrome 159 | Clear | 74.5 | 51.1 |
| Playwright WebKit | Clear | 82.9 | 50.8 |
| Chrome 159 | Rain | 72.7 | 48.9 |
| Playwright WebKit | Rain | 72.8 | 48.3 |

Installed Safari gave brief playback readings of 60 fps at 2720 × 1356 in the wide shot and 57 fps at 3143 × 1566 in the rainy close-up with automatic resolution. Playwright WebKit is a separate browser build. Refresh rate, camera position, other work on the Mac and browser scheduling affect playback.

## Film

Chrome and Playwright WebKit downloaded 144-frame 1080p films from the player. Cancelling an export restored the previous view. Replaying the same camera sequence twice produced matching final pixels within each engine.

The director film has nine shots, 936 frames at 24 fps, 3840 × 2160 H.264 video and 48 kHz AAC stereo. FFmpeg decoded both tracks over the full 39 seconds. Black-frame and freeze checks raised no events. One frame from each shot was reviewed visually.

## Limits

Hardware coverage was one Mac. Mobile touch and viewport checks used emulation. The close-ups are synthetic 3D renditions based on the supplied rigs. WebGL 2 has fewer weather and lens effects. The live website was left untouched.
