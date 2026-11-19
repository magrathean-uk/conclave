# Five-cast woodland scene assets

`assets/world/scene-hearth.glb` is a selective, read-only export from retained
V46c `scene.blend`: 17 original hearth stones, 7 named `Charred split log
layout` meshes, and 35 named `Coal layout` meshes, normalized to the hearth
centre at world origin. It has 2,158 triangles and is 269,172 bytes.

The exporter, `tools/export_scene_environment.py`, was run through
`python3 web-conjuring/tools/run_blender.py` using Blender 5.2.2 LTS. It opens
the source without saving and creates only the GLB. The V46c source remains
unchanged.

`WorldStage.create(assetUrl, new Vector3(0, 0, 0))` loads
`world/forest-ground.jpg`, `world/boulder.jpg`, `world/scene-hearth.glb`, and
`world/pine-twigs-rgba.png`. The V46c charred-log and coal meshes supply the
hearth interior; runtime scan-log copies were replaced with these original
hearth meshes during integrated camera refinement.

The fire uses three crossed, depth-tested procedural shader wisps. The fragment
noise advects upward with absolute `update(time)` and clips a tapered flame;
42 deterministic point-sprite embers rise above it. Both use `depthWrite:
false`, while the opaque V46c stones retain depth writing, so the pit occludes
the lower flame and prevents visual leakage through the ring. `fireLight` is a
warm internal point light with a repeatable, low-amplitude time variation.

The canopy uses shared alpha-tested pine sprigs in three visible tiers across
eight trees, with thin bark-textured trunks and branches. The 460×895 RGBA
texture is cropped from retained Poly Haven CC0 Pine Sapling Medium:
`pine_sapling_medium_twig_diff_2k.png` with its paired alpha map. Opaque packing
islands touching the crop boundary are removed using a connected flood fill;
the isolated sprig and its original alpha remain. The crop is (30, 40) to
(490, 935) in the 2048-pixel atlas. No network asset was acquired.
`pine-twigs-rgba.png` has SHA-256 `3802ab560c06dd675e5895d97926549f60ac0d08f2475ff5eb3ec22444f91a01`.
Canopy height is chosen for the retained camera; subtle cool emission keeps
background foliage readable without increasing character illumination.

`update(time)` has no random input. `dispose()` releases runtime resources and
also traverses the loaded hearth/prop GLBs to dispose their unique geometry,
materials, and textures.

The coordinator must package `world/scene-hearth.glb` alongside the existing
world assets, then inspect the integrated 1080p camera view. This export is
component evidence only; it does not prove five-cast visual acceptance.
