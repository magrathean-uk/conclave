# Local verification on 16 December 2026

The test machine was a Mac with an Apple M3 Pro, 36 GB of unified memory and macOS 27.2. The only browser targets were current Chrome and Safari. WebKit automation and direct Safari checks are listed separately.

## Drawing speed

The standalone HTML ran on hardware WebGPU with BC1 textures. Each run used 15 warm-up frames. The camera moved across the clearing. Every third frame waited for GPU completion. These figures measure the number of frames rendered per second, independent of the display refresh rate.

| Engine | Weather | Measured frames per size | 2560 × 1440 | 3840 × 2160 |
|---|---|---|---|---|
| Chrome 159 | Clear | 240 | 110.2 | 66.3 |
| Playwright WebKit | Clear | 240 | 105.7 | 65.5 |
| Chrome 159 | Rain | 210 | 108.4 | 64.7 |
| Playwright WebKit | Rain | 210 | 104.5 | 56.9 |

A separate 450-frame WebKit run at 4K averaged 61.7 fps in rain and 65.5 fps in clear weather. Performance varies with weather, camera position, GPU load and browser scheduling. Automatic resolution is the default.

Installed Safari 27.2 ran the packaged site on a temporary local server. It showed 58 fps at 2924 × 1457 in the wide view and 60 fps at 3143 × 1566 during rain in the emerald portrait. The snow run showed 61 and 60 fps respectively. These are brief playback readings at automatic resolution. First visits can take several seconds while shaders compile.

## Checks performed

- The C++ engine tests covered finite vertices, topology reuse, bounds, fixed poses, camera angles, spatial ranges, 71,640 pine sprays, probe data, compression, weather transitions and the five light colours.
- Both automated engines exercised the WebGPU scene, WebGL fallback, reduced motion, camera controls, responsive layouts, path persistence, invalid files and high-resolution wet ground. Two repeated camera sequences produced the same final pixels within each engine.
- Chrome also exercised touch drag, pinch, GPU device loss, restored WebGL state and unavailable graphics APIs.
- Both automated engines downloaded 144-frame 1080p films using the player controls. Cancelling an export restored the previous scene. Chrome, WebKit and installed Safari exported 24-frame 4K films from a hosted subdirectory. All 16 material images loaded once and the cache served a repeated read.
- The full director film rendered 936 frames over 39 seconds in Chrome. FFmpeg decoded the H.264 video and 48 kHz stereo AAC tracks. Automatic checks found no black sections or freezes. All nine shots received a visual review.
- The source built cleanly with Zig 0.14.1 and Node.js 26.15. The WebAssembly binary, standalone player and site contents matched the original build byte for byte.

## Limits

Physical testing covered one Mac. Phone input and viewport checks used emulation. This build retains the masked cast. The original rigged figures are in a separate archive. The live website was unchanged.
