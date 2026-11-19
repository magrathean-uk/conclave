# Historical Sam ground proof — v2

The current five-person scene supersedes this runtime inventory. See [world-scene.md](world-scene.md). These original asset credits remain applicable.

# Woodland ground and props — 27 September 2026

The Sam proof uses a textured forest floor, four grounded fallen-log instances and six small boulder instances around the clearing boundary. The central character and spell remain unobstructed. This is a sparse ground setting, not a completed enclosed woodland.

## Sources and licence

All three assets are retained Poly Haven **CC0** sources. Their original download records and hashes are in `Blender-Spell-Forge/assets/environment-library-2026-09-26/manifest.json`.

- [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03): `forrest_ground_03_diff_4k.jpg`, resampled from 4096 to 2048 pixels, JPEG quality 82.
- [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02): retained 4K blend and diffuse map; web diffuse resampled to 2048 pixels, JPEG quality 82. Mesh reduced from 155,864 to 21,998 triangles.
- [Boulder 01](https://polyhaven.com/a/boulder_01): retained 2K blend and diffuse map; web diffuse resampled to 1024 pixels, JPEG quality 80. Mesh reduced from 123,976 to 14,000 triangles.

`woodland-props.glb` embeds the bark and boulder images and contains 35,998 triangles. The Blender source copies were joined, normalized to a local ground origin and exported with Y-up conversion. The runtime preserves the GLB ancestor transform when instancing each scanned mesh. Sources were read only; no new network asset was acquired.

| Derivative | Bytes | SHA-256 |
| --- | ---: | --- |
| `forest-ground.jpg` | 2,691,628 | `86b46a24373d7740bfc2814b109964be16ff999cd472b166abc0ea21d20b5dfb` |
| `dead-bark.jpg` | 1,687,700 | `f67e10c41999a1f02c75cb47e6cd177b45143bd654a730788b1fe7daac12c9a7` |
| `boulder.jpg` | 471,371 | `4603e60dcf27b6e5f913ae6cf8f9351282a974f39f97f05a04e2e151f10d4f1a` |
| `woodland-props.glb` | 3,257,956 | `eb836df09abc757231bb3215a4f81841f1d37235db3f6a214c76ee7ad67a6fe5` |

Export command: `python3 web-conjuring/tools/run_blender.py web-conjuring/tools/export_world.py`, using Blender 5.2.2 LTS under the project render-device lock. No movie render is involved.

## Runtime and scope

`WorldStage.create(assetUrl, groundLevelCenter)` loads `world/forest-ground.jpg` and `world/woodland-props.glb`. `update(time)` is intentionally static; `dispose()` releases meshes, materials and textures. The scene owner supplies lights, fog, shadows and the camera. Individual bark/boulder JPEG derivatives remain beside the GLB for re-export.

The pine experiment was excluded after visual inspection showed broken leaf silhouettes under bounded simplification. Its temporary derivatives were removed; the retained original library remains untouched. No procedural cylinders or broken foliage are included. Final integrated screenshots are under `reports/v2/sam-1080-*.png`.
