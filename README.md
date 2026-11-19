# The Conclave

A self-contained source package for the interactive live scene. The original art and authoring files are maintained separately. This package targets the fixed native-QHD balanced rendering path. The browser streams large models in gzip chunks. It loads the cast and woodland together.

Use Node.js 20 or later:

```sh
npm ci
npm run verify
npm run build
```

The output is `public/`. For a separate output location, set `CONCLAVE_OUTDIR` to a new directory before running the build. The target directory must not already exist. Serve the directory over HTTP; opening the page as a local file is not supported. A current browser with WebGL 2 and `DecompressionStream` is needed. The application works at a domain root or under a project path such as `/conclave/`.

The source manifest records the decoded size and SHA-256 of each packaged asset. `npm run verify` decompresses the models and checks their digests. The build checks the full asset inventory and writes content-addressed browser objects so a returning visitor can reuse downloaded files across releases.

The five actor packages use the balanced body sidecars before measuring or displaying the actors. Their original body meshes contain small placeholders for this fixed rendering mode. Sam's package also omits unreferenced buffers and redacts two authoring paths. The head geometry, skinning, animation and facial texture samples are preserved. Dario's largest geometry buffers use lossless meshopt encoding.

The cast shadow indices are precomputed. The player checks the geometry against the sidecar and can rebuild shadows if the geometry changes. Woodland textures retain their dimensions. The GPU-compressed maps include mipmaps and have image fallbacks.
