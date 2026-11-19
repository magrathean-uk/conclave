# V7 dense woodland and hearth assets

External source assets were already retained in the Poly Haven CC0 library. Its manifest records URLs and download hashes. Three new ImageGen assets are documented, with exact prompts, in `imagegen-asset.md`.

## Sources

- `world/v7/woodland-v7.glb`: read-only export of V46c's seven `ENV V40 enclosure pine` objects, retaining mesh, UVs and packed materials; 867,825 source polygons. This GLB contains seven trees only. The worker's intermediate claim of additional stump/trunk export was incorrect.
- `world/woodland-props.glb`: retained normalized Poly Haven Dead Tree Trunk 02 and Boulder 01 derivatives, supplying six fallen trunks and 42 varied perimeter rocks.
- `world/scene-hearth.glb`: retained V46c split logs and coals. Its old polygonal stones are hidden in V7.
- `world/v7/scanned-hearth.glb`: Poly Haven Stone Fire Pit, original UVs and 2K base colour, normal and roughness maps. Runtime scaling fits the small approved hearth footprint.
- `world/v7/burned-ground.jpg`: Burned Ground 01 derivative, blended into the floor through an irregular soft opacity transition.
- `world/v7/forest-rough.png`: Forest Ground 03 roughness. `forest-nor_gl.png` is retained authoring support, unused in the final runtime.
- `world/v7/forest-floor-imagegen.png`: generated leaf-litter base colour with restrained shader bump, layered with geometric roots, leaves and twigs.

## Live environment

The seven retained trees are layered with nine distant instances and four smaller side conifers. A generated distant woodland image sits behind the live geometry, with a blended ground transition. This is arranged for the approved group camera; the image is a static backdrop, not a freely explorable 3D forest.

`undergrowth.ts` creates 10,080 segmented grass blades, 108 pinnate ferns with multiple fronds and paired leaflets, roots, 1,250 cupped leaf instances and 220 forked twig instances. Deterministic placement leaves the cast's ankle corridor and hearth visible. Restrained absolute-time deformation animates the plants.

The hearth has nine independently placed flame sources (27 crossed textured slices), 76 smoke particles, 125 rising embers, textured split logs with animated hot fissures, scanned stone geometry and two local warm lights. Four generated flame shapes are warped and masked by live procedural flow; they are not a fluid simulation or captured flipbook. Opaque stones occlude the fire.

The renderer retains its bounded 1920x1080 target, shared bloom, separate post-processing buffers, shader diagnostics and WebGL error reporting. All motion follows absolute scene time and respects pause, reduced motion and background suspension. World geometry, materials, textures and effect resources have explicit disposal.

## Authoring

Blender CLI uses `tools/run_blender.py` for serialization. Scripts: `export_woodland_v7.py`, `export_hearth_v7.py`, `export_ground_maps_v7.py`. Source scenes are read-only; no movie queue or fluid bake was started. The woodland exporter has been corrected to the completed seven-tree scope.
