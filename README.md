# The Conclave

A self-contained source package for the interactive live scene. The original art and authoring files are maintained separately. This package targets the fixed native-QHD balanced rendering path. Its runtime assets retain the source rendering data: large assets are stored as gzip chunks and streamed by the browser before use.

Use Node.js 20 or later:

```sh
npm ci
npm run verify
npm run build
```

The output is `public/`. For a separate output location, set `CONCLAVE_OUTDIR` to a new directory before running the build. The target directory must not already exist. Serve the directory over HTTP; opening the page as a local file is not supported. A current browser with WebGL 2 and `DecompressionStream` is needed. The application works at a domain root or under a project path such as `/conclave/`.

The manifest records original byte lengths and SHA-256 values and maps packed models to same-origin chunks. `npm run verify` decodes each asset and compares it against its recorded digest. The build checks the complete packaged asset inventory. If the fixed rendering mode changes, update the asset closure before building.

The Sam model has two non-rendering `source_glb` metadata paths replaced with null. All other glTF fields and the complete binary data are unchanged; the manifest records both the upstream and packaged hashes.
