# V8 circular woodland campfire

The live scene uses the five retained identities around an inward-facing arc. The two side people stand nearer the camera; the centre figure stands behind the fire. This staging follows the user's new circular composition and replaces the earlier row without resizing or reshaping the actors.

## Native 4096 assets

- `world/v8/ground-earth-*`: retained Poly Haven [Forest Ground 05](https://polyhaven.com/a/forest_ground_05), CC0. Native 4096 colour, OpenGL normal, roughness and displacement; repeated at approximately four metres per tile. EXR normal/roughness converted to PNG, then 8-bit RGB without spatial resampling.
- `world/v8/ground-needles-diff.jpg`: retained [Forrest Ground 03](https://polyhaven.com/a/forrest_ground_03), CC0, 4096 colour used in irregular outer-clearing patches. Other converted maps are retained authoring support and are not packaged.
- `world/v8/ground-char-diff.jpg`: retained [Burned Ground 01](https://polyhaven.com/a/burned_ground_01), CC0, native 4096 colour on the ash/scorch footprint. Converted support maps are retained outside delivery.
- `world/v8/hearth-log-bed.glb`: [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02), CC0, original scanned mesh and UVs, 4096 colour/normal/roughness embedded as JPEG quality 92. Six large pieces (0.77–0.98 m), six medium (0.51–0.66 m), four small (0.29–0.38 m). Measured radius 0.648 m, peak 0.499 m. The placements use LOD0–3 of one scan with varied scale and orientation; they are not sixteen distinct scanned species.

Source downloads and licences are recorded in `Blender-Spell-Forge/assets/environment-library-2026-09-26/manifest.json`. Current map hashes and dimensions are in `reports/v8/ground-assets.json`; wood placement evidence is in `reports/v8-hearth-assets.json`.

## Retained live geometry and effects

- Fourteen side conifers reuse `world/v7/woodland-v7.glb`, with the full tree silhouette visible around an open central vista.
- `world/woodland-props.glb`: scanned fallen trunks, perimeter rocks and 180 smaller dark gravel instances.
- `world/v7/scanned-hearth.glb`: retained Poly Haven Stone Fire Pit mesh and 2K maps. Lowered and widened around the new wood pile.
- `world/scene-hearth.glb`: only the original coal transforms remain visible; obsolete log and stone meshes are hidden. Coals receive irregular higher-detail charcoal geometry.
- Live ground cover: 10,080 tapered grass blades, 108 ferns with curved serrated leaflets, 1,250 cupped leaves, 220 twigs and exposed roots. Counts alone do not establish artistic fidelity.
- Fire: fourteen independent sources, 28 crossed textured slices, 80 smoke particles and 76 rising embers. Source height 1.1 m above the ember region; broader overlapping flame bodies avoid separated candle-like tongues. Uses the retained generated V7 flame atlas, procedural flow and local warm light. It is not a fluid simulation.
- Spells: irregular translucent point clouds, eleven open filaments, sparks and two moving hand connections per person. No opaque ball surface; agreed palettes retained.

## Generated assets and resolution limits

Two new built-in ImageGen images are used: `world/v8/chapel-woodland-imagegen.png` (1672×941) and `world/v8/willow-imagegen.png` (1254×1254 RGBA). The prompts requested 4K, but the tool returned these native sizes. They have not been upscaled or represented as native 4K. Exact prompts are in `imagegen-assets.md`.

The distant plate fills the whole camera frame without zoom-cropping. It is a static matte behind live trees and gently moving bowed willow cards. This is a camera-composed scene, not a fully explorable landscape. The baseline remains 1920×1080; native 4K applies to the new scanned ground and log maps, not every scene asset.

All procedural motion follows absolute time and freezes on pause. Main rendering uses separate post-processing targets and explicit resource disposal. Blender runs through the serialized CLI wrapper. No final movie queue was started. V7 source/assets are preserved in `archive/full-scene-v7.zip`.
