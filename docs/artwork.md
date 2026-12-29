# Preparing the cast and artwork

For a normal build, use the prepared files on `main`. Open
[the comparison guide](../references/index.html) from a local checkout to compare the
models, reference photographs, face textures and finished portraits. GitHub displays
the HTML source. The guide runs locally.

Select a face for its profile and source images. Sam’s page also includes the Tokyo,
New Delhi and Washington photographs. Choose **Penguin** for the three supplied
stills and the shoulder shot. See [photo credits](../PHOTO-CREDITS.md) for the sources.

## Recover the original models

The [private Christmas release](https://github.com/magrathean-uk/conclave/releases/tag/v2.2.1)
has a separate `The-Conclave-2.2.1-source.zip` attachment. It includes the original
cast archive and earlier comparison players. GitHub’s automatic source download
contains only the files tracked at the tag.

Sign in to the GitHub CLI and download the archive from the checkout.

```sh
gh release download v2.2.1 --pattern 'The-Conclave-2.2.1-source.zip' --skip-existing
unzip -jn The-Conclave-2.2.1-source.zip 'The-Conclave-2.2.1/Conclave-original-cast.zip'
unzip -jn The-Conclave-2.2.1-source.zip 'The-Conclave-2.2.1/comparison/*.html' -d comparison
shasum -a 256 Conclave-original-cast.zip
```

Compare the SHA-256 with the [recorded original](../CREDITS.md#cast-and-source-material).
These commands leave existing files in place. Keep the archives, `comparison/` and
the reference collection private.

## Rebuild the cast

Start with the [build dependencies](build-and-capture.md#build-the-player). Also
install `unzip`, a C++17 compiler, `cwebp` from libwebp and ImageMagick. Set `CXX` to select the
compiler. The preparation step replaces files in `assets/cast/` at the end, so save any
local edits first.

```sh
npm run cast
npm run build
```

To keep the original archive elsewhere, pass its location with
`npm run cast -- /path/to/Conclave-original-cast.zip`. The [cast tool](../tools/cast.mjs)
compares the archive with the recorded SHA-256 and stops on a difference. For a source
that you changed on purpose, add `--new-archive` and record the new checksum in the tool
and in the credits. It then checks the revision, model hashes, cast order and spell
definitions.

The tool stages the cast under `build/`. It compiles a matching engine to validate
the motion and decodes every texture before replacing the cast files. If replacement fails,
it restores the previous files. `git restore assets/cast` brings back the committed files.

The tool rebuilds the geometry, bakes occlusion and encodes close, wide and shadow detail
levels one model at a time. The five performances share a compressed four-minute motion
stream.

The standard cast build writes `RIG1` motion. An experimental rebuild can use
`npm run cast -- --compact-motion /path/to/Conclave-original-cast.zip` to write `RIG2`.
It keeps the first position of each palm anchor and omits its animated samples. Build
the player again to use it. Current engines read both versions. Older engines that
read `RIG1` alone reject `RIG2`. Keep distributed cast files on `RIG1` until playback
and film output have been verified in both renderers with the compact stream.

The face studies supply skin and hair detail. The models have separate eyes and
eyelids. Jensen and Dario wear individually fitted spectacles. All five performers
wear jeans and different black leather jackets. Jensen’s has a raised collar and
metal zips over a black T-shirt. The build uses the supplied textures offline.

## Refresh the comparison guide

Run `npm run gallery` to reuse the existing stills. Run `npm run stills` after a
player build to replace all 15 stills in installed Chrome with WebGPU and rebuild
the guide. The command checks reference order and original checksums before opening
Chrome. It stages all 15 stills, both guides and the new checksums under `build/` and
restores the previous set if replacement fails.

The photographs, portraits, casts, plates and penguin pictures are originals that no
command makes. If one of them is new or differs from its recorded checksum, the command
names it and stops. Restore the file, or run `npm run gallery -- --accept` if you
changed it on purpose. `npm run test:gallery` only compares the tracked files. You can
also check the folder copy against its saved hashes from the checkout.

```sh
(cd references && shasum -a 256 -c SHA256SUMS)
```

| Under [references](../references/) | Contents |
| --- | --- |
| `photos/` and `photos.json` | Five photographs with authors, sources and licences |
| `portraits/` | Three further photographs of Sam |
| `casts/` | Five head projections from the original models |
| `plates/` and `prompts.json` | Five texture studies, their inputs and preparation prompts |
| `penguin/` | Three supplied screenshots |
| `renders/` | Five portraits, five profiles, the full circle and four moments from Ping’s visit |

The [environment credits](../CREDITS.md#optional-regeneration) explain how to regenerate
the woodland materials from the original project exports.
