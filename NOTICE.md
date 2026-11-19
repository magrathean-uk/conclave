# The Conclave live scene — source and notices

The five characters—Elon, Mark, Jensen, Sam and Dario—are derived from the user-retained Meshy identities in `Blender-Spell-Forge/cast-production-2026-09-26/delivery/working-conjuring-v46c/scene.blend` (SHA-256 ca51316bee8dfe9238630a73fa97cb1bd710fdf6b0c421d54231d2efc478e518). Exact original GLB sources are recorded in `Blender-Spell-Forge/cast-production-2026-09-26/characters/assembly/source-manifest.json`. The derivatives add per-person 21-bone full-body rigs, baked two-handed casting and planted balance shifts. V8 applies rigid scene placement to form an inward-facing circle while preserving each identity’s source proportions and animation. Viewport copies use moderate body reduction and reduced head meshes for the wide camera; full original geometry remains in the source. Dario V8 restores the retained 7.7-million-triangle source head with original UVs/material maps on the existing Head bone. No likeness sculpting was performed. Sam retains the preceding 4K texture proof; the other four use original source maps at 2K for the 1080p group view. Asset and likeness rights are not granted by the code licence. See the original package LICENSING.md and NOTICE.md for existing provenance boundaries.

Motion was visually studied from the user-provided WOTLK gameplay recording dated 27 September 2026. No game model, animation file, footage or texture is embedded in this runtime.

V8 adds native 4096 ground/log maps from retained Poly Haven CC0 sources and two new ImageGen images: a chapel valley (1672×941) and willow cutout (1254×1254). Exact prompts and resolution limits are in `reports/v8/imagegen-assets.md`; current asset records are in `reports/v8/world-assets.md`. The user-supplied Diablo screenshots are local art-direction references only and are not packaged.

V7 retained detailed pines, scanned stone hearth and woodland props are documented in `reports/v7/world-assets.md` (included with packaged credits). Earlier candidate provenance remains in the historical reports. Woodland assets are derived from the retained Poly Haven CC0 library. `WORLD-ASSETS.md` in the packaged directory, or `reports/world-assets.md` in the source, identifies sources, licences and derivative work. The standalone HTML also embeds those notices. The earlier V7 package did not include reference photographs or fire footage; the V10 historical proof used the modified flame sequence credited below. Three new raster assets were generated with the built-in ImageGen tool: a static distant woodland backdrop, leaf-litter ground colour, and a transparent flame atlas. Exact prompts and saved paths are documented in `reports/v7/imagegen-asset.md`, included in packaged credits.

V9 adds Poly Haven Grass Medium 02 (Rico Cilliers) and Fern 02 (Rico Cilliers and Rob Tuytel), CC0. Native 4K maps and original UVs are retained; a lighter grass mesh supports repeated scene placement. Source URLs, download hashes and derivative details are in `reports/v9/world-assets.md`, `grass-source.json`, `fern-source.json` and `grass-lod.json`. No Crysis artwork or game assets are included.

V10 rebuilds Elon and Mark browser heads from their retained source surfaces, welding 10 micrometre seams before reducing to approximately one million triangles. Sam removes exact duplicate head triangles while preserving vertex attributes and animation. Original character files remain intact. No new identity sculpt or texture replacement was used.

The historical V10 fire used a modified 128-frame flame atlas derived from “Campfire in Close Up” by Nothing Ahead, Pexels video 11210466: https://www.pexels.com/video/campfire-in-close-up-11210466/ . The Pexels licence permits use and modification: https://www.pexels.com/license/ . Cropping, exposure-preserving alpha extraction, common framing and atlas assembly are recorded in `reports/v10/fire-assets.md` and `fire-atlas-v10.json`. This 1440p edition renders the flames procedurally. Its web assets exclude the V10 atlas and footage. No JangaFX, Diablo or Crysis asset was added in V10.

Spell geometry, shaders, animation authoring and runtime additions are project code. Root project LICENSE applies to original software within its stated scope.

## Three.js 0.180.0

The MIT License

Copyright © 2010-2025 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
