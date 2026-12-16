# The Conclave 2.1 · Christmas verification

The test machine on 16 December 2026 was an Apple M3 Pro Mac with 36 GB of unified memory and macOS 27.2. The targets were current Chrome and Safari on recent hardware. All output was SDR.

## Cast and comparison guide

- Node.js 26.15.0 and Zig 0.14.1 built the C++ and browser code. The original cast ZIP, five texture studies, libwebp 1.6.0 and the native C++ compiler supplied the character pipeline.
- All five body and head pairs decoded. Together they have 997,699 skinned vertices. The close, wide and shadow levels contain 1,132,460, 307,104 and 59,251 triangles respectively across the five performers.
- The checks covered joint indices, weights, head positions, blink shapes, the 240-second loop, portrait framing, all five original spell palettes and rejection of a truncated motion file.
- The finger test sampled each actor eight times per second for four minutes. The smallest gap between a sampled finger vertex and its own spell core was 12.4 mm. The test excludes light trails and particles.
- Chrome and Playwright WebKit loaded both editions of the guide, decoded all 33 images, switched comparison views and checked the credit links and a 375-pixel layout. All five embedded photographs and three penguin screenshots matched the supplied files byte for byte. The website excludes the guide and private source images.

## Penguin ending

- The preview lasts 17 seconds. **P** plays it, a second press during playback leaves it, and the final shot holds for replay. The director has a 56-second and a 39-second edit. Switching between them preserves the playhead during their shared segment.
- The C++ test covered all 408 frames at 24 fps with four camera aspect ratios. It checked world coordinates for the head and eyes, fixed index counts and stable camera framing. It also sampled 48 separate launch times across the four-minute cast loop to check contact and framing on Sam’s shoulder.
- The 26 footprint positions were compared with the actual foot geometry. The laptop stayed on the ground after 5.52 seconds. The penguin’s root peaked at 1.63 metres, then tracked Sam’s upper spine from 12.67 seconds. Turning the effect off restored the original poses.
- Chrome and Playwright WebKit exercised preview, cancellation, hold, replay, frame stepping, toggling either side of the director cut and the film duration selector on WebGPU and WebGL 2.

## Browser checks

Chrome 159 and Playwright WebKit covered portraits and close-ups, reduced motion, weather controls, screen layouts, saved camera paths and invalid files. Chrome also exercised touch drag, pinch, device loss, restored WebGL state and unavailable graphics APIs.

Chrome, Playwright WebKit and installed Safari 27.2 opened the hosted build in a subdirectory on a temporary local server. Each requested all 47 assets once and read a texture and the motion stream back from Cache Storage. The checks changed Jensen’s framing, turned the ending off and on, played the preview and exported its first 24 frames at 3840 × 2160 with stereo audio.

## Rendering throughput

WebGPU with BC1 textures. The moving wide camera ran for 210 measured frames. The ending ran through its 408 frames. Both tests warmed up for 15 frames, then waited for the GPU every three submissions. The table gives completed frames per second.

| Engine | Scene | 2560 × 1440 | 3840 × 2160 |
|---|---|---:|---:|
| Chrome 159 | Clear wide shot | 107.1 | 63.6 |
| Playwright WebKit | Clear wide shot | 100.0 | 59.5 |
| Chrome 159 | Snowy wide shot | 100.9 | 51.4 |
| Playwright WebKit | Snowy wide shot | 98.8 | 57.8 |
| Chrome 159 | Penguin ending in snow | 77.5 | 51.1 |
| Playwright WebKit | Penguin ending in snow | 69.9 | 46.4 |

One Safari test timed out during initial loading after six asset requests. A traced rerun and an untraced rerun both passed with the unchanged player. The cause of that one timeout remains unknown. On the last pass, installed Safari 27.2 showed 60 fps at 2983 × 1428 in the snowy wide shot and 57 fps at 3448 × 1650 in the close-up with automatic resolution. Playwright WebKit is a separate browser build. Refresh rate, camera, other work on the Mac and browser scheduling affect playback.

## Film

Chrome and Playwright WebKit downloaded 144-frame 1080p films from the player. Cancelling an export restored the previous view. Replaying the same camera sequence twice produced matching final pixels within each engine.

The full film has 16 shots over 56 seconds, with 1,344 frames. The separate ending has seven shots over 17 seconds, with 408 frames. Both use 3840 × 2160 H.264 at 24 fps and 48 kHz AAC stereo. FFmpeg decoded both tracks in full. Black-frame and freeze checks raised no events. Frames from all shots were reviewed visually.

## Limits

Hardware coverage was one Mac. Mobile touch and viewport checks used emulation. The characters are synthetic 3D renditions built around the supplied rigs. The WebGL 2 fallback retains the guest animation and scene decorations. Advanced weather, snow tracks, breath and lens effects need WebGPU. The live site was left unchanged.
