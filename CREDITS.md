# The Conclave credits

## Project materials

The retained environment exports and original spell definitions come from The Conclave revision `80b9c2709360d0e1b0e47178439d01af7e70be2a`. The original palette notice is in [assets/SPELLS-LICENSE.txt](assets/SPELLS-LICENSE.txt) and in both HTML editions. It covers only the spell palettes carried over from the earlier scene. The owner's original cast archive is included in the private source distribution. Only the adapted runtime materials ship in the player.

Both HTML editions also carry the [notice for the cast, ground and plants](assets/NOTICE.md). The [original asset list](assets/cast/WORLD-ASSETS.md) and [original notice](assets/cast/NOTICE.md) credit Poly Haven CC0 material. The ground collection includes [Forest Ground 05](https://polyhaven.com/a/forest_ground_05), [Forrest Ground 03](https://polyhaven.com/a/forrest_ground_03) and [Burned Ground 01](https://polyhaven.com/a/burned_ground_01). The rock and woodland collection includes [Boulder 01](https://polyhaven.com/a/boulder_01), [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02), Stone Fire Pit and Pine Sapling Medium. The vegetation includes [Grass Medium 02](https://polyhaven.com/a/grass_medium_02) by Rico Cilliers and [Fern 02](https://polyhaven.com/a/fern_02) by Rico Cilliers and Rob Tuytel.

| Included asset | Original project input under assets/world |
|---|---|
| earth.jpg, soil.jpg | v8 ground earth colour and OpenGL normal maps |
| terrain.jpg | v8 ground displacement and roughness, material-realism boulder roughness |
| stone.jpg, rock.jpg | material-realism boulder albedo and normal maps |
| bark.jpg, fibre.jpg | v11 hearth charred bark colour and OpenGL normal maps. Rights held by MAGRATHEAN UK LTD under licence |
| ash.jpg, slag.jpg | v11 hearth ash and coal colour and OpenGL normal maps. Rights held by MAGRATHEAN UK LTD under licence |
| coals.jpg | v11 bark roughness, crack emission and coal roughness. Rights held by MAGRATHEAN UK LTD under licence |
| sky.jpg, crag.jpg | Project blue-hour panorama and generated mountain face. Rights in sky.jpg held by MAGRATHEAN UK LTD under licence |
| pine.webp, needles.webp, grass.webp, fern.webp | Optimised conifer, grass and fern materials with their alpha masks |
| plants.json, plants.bin.gz | Quantised geometry from the balanced conifer, grass and fern GLBs |

The player synthesises its own audio. The browser build includes the [meshoptimizer](https://github.com/zeux/meshoptimizer) 1.3.0 decoder under its MIT licence. The licence text is embedded in each player, along with the original project and photo notices.

## Cast and source material

The original character archive records project revision `7841564981aa6c528471f2fefd693690adaaa440`.
It includes the five runtime models, the available earlier bodies and heads, an asset
manifest, spells and the original notice and licence. Those original files are unchanged.
See the [supplied notice](assets/cast/NOTICE.md) and [licence](assets/cast/LICENSE).

Use this SHA-256 checksum to verify `Conclave-original-cast.zip`.

```text
96f87dec8dcff0b35e234f98d730c8ed7def42b8a5553af17435bf9f9915a9a6
```

The five head projections in `references/casts/` preserve the original geometry for comparison. The eight photographic references, attributions, sources and licences are documented in [PHOTO-CREDITS.md](PHOTO-CREDITS.md). The exact reference set varies by face. All five new texture studies use the corresponding supplied model. Mark, Jensen and Dario each use a credited portrait as an image input. Sam’s new plate uses the Tokyo and New Delhi photographs with his original projected head. The Washington and TED photos serve as comparisons. Elon's photograph was used for visual comparison. OpenAI imagegen produced the five face studies recorded in [the prompt list](references/prompts.json). These studies are textures. The browser renders the character poses, clothes, eyes, glasses and lighting in 3D.

The owner supplied three screenshots of a penguin on 16 December 2026. The private guide keeps those images in `references/penguin/` as `front.png`, `back.png` and `face.png`. The penguin, laptop, stickers, red scarf, Christmas decorations and their motion are built in the C++ source. The screenshots and any audio from the original clip are absent from the website. The rights in the original clip are held by MAGRATHEAN UK LTD under licence. The footsteps, flight, landing, laptop tap and bells are synthesised locally.

The fifteen files in `references/renders/` are captures of the player made with [the still camera](tools/stills.mjs). It sets custom portrait framing and draws the WebGPU scene. The picture behind the loading screen and the preview for shared links, `assets/opening.webp` and `assets/preview.jpg`, are captures of the player too. The original casts, reference photographs, source prompts and comparison guide are kept separately from the website assets.

## Optional regeneration

For the character models and the comparison guide, see [Preparing the cast and artwork](docs/artwork.md).

The ready-to-build environment materials are checked in. The inputs are in `assets/world` at commit `80b9c2709360d0e1b0e47178439d01af7e70be2a`, which only the branch `legacy/vps-main` holds. Without that branch the woodland cannot be rebuilt. The download is about 600 MB. Unpack the inputs into `build/woodland` from the root of the checkout.

```sh
git fetch --depth 1 origin 80b9c2709360d0e1b0e47178439d01af7e70be2a
mkdir -p build/woodland
git archive 80b9c2709360d0e1b0e47178439d01af7e70be2a asset-manifest.json assets/world | tar -xf - -C build/woodland
```

The conifer, fern and grass models are split into parts. The joined parts of a model are one gzip stream, which the manifest does not say. Join and unpack them, then compare them with the SHA-256 values under `originals` in `asset-manifest.json`. All three lines must end with `OK`.

```sh
cd build/woodland
for name in conifer fern grass; do
  file=assets/world/optimized/$name-balanced-v1.glb
  cat $file.part-*.bin | gunzip > $file
done
node -p 'const {originals}=JSON.parse(fs.readFileSync("asset-manifest.json"));
  ["conifer","fern","grass"].map(name=>"world/optimized/"+name+"-balanced-v1.glb")
    .map(file=>originals[file].sha256+"  assets/"+file).join("\n")' | shasum -a 256 -c
cd ../..
```

Run these commands with ImageMagick and Node.js installed. They replace the corresponding files in assets.

```sh
sh tools/materials.sh build/woodland/assets/world
node tools/botany.mjs build/woodland/assets/world
npm run build
```
