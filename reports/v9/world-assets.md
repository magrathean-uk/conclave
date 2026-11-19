# V9 photographed vegetation and edge treatment

The user asked for a substantial improvement over the artificial, low-detail grass and a more cinematic finish. This pass replaces the grass and fern artwork; blur and grain are only restrained finishing treatments.

## Sources and derivatives

- [Grass Medium 02](https://polyhaven.com/a/grass_medium_02), Rico Cilliers, Poly Haven CC0. Five curved plant variants, native 4096 colour, alpha, normal and packed AO/roughness/metal maps, plus a native 4096 dry colour variant. Downloaded from the file URLs embedded in the public asset page. All downloads were checked against its published MD5 values and recorded with SHA-256 in `grass-source.json`.
- [Fern 02](https://polyhaven.com/a/fern_02), Rico Cilliers and Rob Tuytel, Poly Haven CC0. Four plant variants, native 4096 colour, alpha, normal and packed AO/roughness/metal maps. Download hashes and provenance are in `fern-source.json`.
- Authoring source glTFs and their original maps remain under `assets/world/v9/source-grass/` and `source-fern/`. Native dimensions were inspected. No texture was spatially resampled.
- Grass and fern glTF buffers and JPEG images are packed into self-contained GLBs. Their original grayscale cutout maps are bound separately in the renderer. The grass uses a lighter geometry derivative documented in `grass-lod.json`; the original full geometry remains available.

## Live treatment

The scene uses five grass forms and four fern forms with uneven density, rotation, scale and height. Placement avoids the fire and soles, favors foreground growth and maintains a sparse trampled clearing. Root shading, AO, dry-tip variation and thin-leaf transmitted light are driven by the actual scene lights. Wind bends the upper blade while leaving its base planted and uses absolute scene time.

Vegetation uses alpha-tested depth-writing material, alpha-to-coverage, mipmaps and 16× requested anisotropic filtering. It does not use sorting-dependent blended rectangles. Existing source UVs, normal maps and cutout silhouettes supply the leaf detail.

Rendering combines 2× offscreen MSAA with SMAA before the output transform. The latter blends detected edges instead of blurring the whole scene. A final pass adds less-than-one-pixel frame-edge softness and grain with a peak below half an 8-bit display level. It is not a depth-of-field or temporal antialiasing implementation. Softening is disabled in the close-up camera. The grain is deterministic in scene time and freezes when paused.

## Scope and limits

The 1920×1080 drawing buffer, identities, casting choreography, staging, spell colours, enlarged fire and logs remain from V8. New foliage and post-processing resources have explicit disposal. The old V8 runtime source and checks are archived in `archive/v8-source.zip`; its assets remain untouched in their versioned paths.

This is an improved working candidate, not a verified Crysis-equivalent renderer. The backdrop, other retained props, scanned characters and existing fire still carry their documented V8 limitations. The Crysis comparison is the user's artistic target, not a measured acceptance result.
