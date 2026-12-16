# The Conclave 2 credits

## Project materials

The retained environment exports and original spell definitions come from The Conclave revision `80b9c2709360d0e1b0e47178439d01af7e70be2a`. The original palette notice is in [assets/SPELLS-LICENSE.txt](assets/SPELLS-LICENSE.txt) and in both HTML editions. Character likenesses and the separately packaged GLBs are outside this source distribution.

The project's original WORLD-ASSETS.md and NOTICE.md credit Poly Haven CC0 material. The ground collection includes [Forest Ground 05](https://polyhaven.com/a/forest_ground_05), [Forrest Ground 03](https://polyhaven.com/a/forrest_ground_03) and [Burned Ground 01](https://polyhaven.com/a/burned_ground_01). The rock and woodland collection includes [Boulder 01](https://polyhaven.com/a/boulder_01), [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02), Stone Fire Pit and Pine Sapling Medium. The vegetation includes [Grass Medium 02](https://polyhaven.com/a/grass_medium_02) by Rico Cilliers and [Fern 02](https://polyhaven.com/a/fern_02) by Rico Cilliers and Rob Tuytel.

| Included asset | Original project input under assets/world |
|---|---|
| earth.jpg, soil.jpg | v8 ground earth colour and OpenGL normal maps |
| terrain.jpg | v8 ground displacement and roughness, material-realism boulder roughness |
| stone.jpg, rock.jpg | material-realism boulder albedo and normal maps |
| bark.jpg, fibre.jpg | v11 hearth charred bark colour and OpenGL normal maps |
| ash.jpg, slag.jpg | v11 hearth ash and coal colour and OpenGL normal maps |
| coals.jpg | v11 bark roughness, crack emission and coal roughness |
| sky.jpg, crag.jpg | Project blue-hour panorama and generated mountain face |
| pine.webp, needles.webp, grass.webp, fern.webp | Optimised conifer, grass and fern materials with their alpha masks |
| plants.json, plants.bin.gz | Quantised geometry from the balanced conifer, grass and fern GLBs |

The player synthesises its own audio. No third-party audio recording, video, game engine or runtime library is bundled.

## Optional regeneration

The ready-to-build materials are checked in. To regenerate them from the older environment archive, first unpack that project's texture files and reconstruct the split GLBs according to its manifest. The input directory must contain the original v8, v9, v11, material-realism, generated-woodland, sky and optimized directories. Run these commands with ImageMagick and Node.js installed. They replace the corresponding files in assets.

```sh
sh tools/materials.sh /path/to/assets/world
node tools/botany.mjs /path/to/assets/world
npm run build
```
