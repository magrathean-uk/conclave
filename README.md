<p align="center">
  <img src=".github/icon.png" width="96" height="96" alt="">
</p>

<h1 align="center">The Conclave</h1>

<p align="center">A winter woodland scene you can explore and film in your browser.</p>

<p align="center">The figures are computer-made. The people they resemble did not take part and do not endorse this scene.</p>

<p align="center">
  <a href="https://magrathean.uk/conclave/">Website</a> ·
  <a href="https://github.com/magrathean-uk/conclave/tree/main/docs">Documentation</a> ·
  <a href="https://github.com/magrathean-uk/conclave/releases">Releases</a>
</p>

This repository is private. The playing guide and the standalone player for offline use
are for people with access to it. Everyone else can only open the website.

- Runs in **Chrome and Safari** on recent hardware, with WebGPU and a WebGL fallback.
- The **C++** engine builds the clearing and animates the cast in WebAssembly.
- The **standalone player** works offline from a single HTML file.
- **Camera paths** stay in the browser. Stills and films download to your device.

> [!NOTE]
> Publish only the contents of `dist/site/` to the website.
> Keep the source archive, original models and reference images private.

## Documentation

[Playing The Conclave](docs/play.md) covers the cameras, spell colours and penguin visit.
[Building, capturing and checking](docs/build-and-capture.md) covers the player, website
and film exports. [Publishing](docs/publishing.md) covers uploads, going back and release
files. The [documentation index](docs/README.md) links the engine notes,
artwork and performance results.

For offline play, open the standalone HTML file from the
[latest release](https://github.com/magrathean-uk/conclave/releases/latest).
Building from source needs Node.js 26 or later and Zig 0.17.1.
The [build guide](docs/build-and-capture.md#build-the-player) shows how to install Zig.

```sh
git clone --single-branch --branch main https://github.com/magrathean-uk/conclave.git
cd conclave
npm ci
npm run build
```

Open `dist/index.html` to play the local build.

## Features

- Follow five performers around the fire, each with a distinct spell colour and gesture.
- Watch the Director sequence, orbit the circle or fly freely between the trees.
- Invite Ping to warm his flippers by the fire and ride on Sam’s shoulder.
- Change the light from moonlight to dawn and switch between clear skies, rain, storms and snow.
- Adjust focus and focal length, save camera paths and export films up to 4K.

## Screenshots

<p>
  <img src="references/renders/circle.jpg" width="280" alt="Five performers casting coloured spells around the fire">
  <img src="references/renders/warm.jpg" width="280" alt="Ping warming his flippers beside the fire">
  <img src="references/renders/landing.jpg" width="280" alt="Ping perched on Sam’s shoulder">
</p>

[More views and portraits](references/renders/)

## Licence

The Conclave. Copyright © 2026 MAGRATHEAN UK LTD. All rights reserved.
[The package manifest](package.json) marks the current source as `UNLICENSED`.
The [original software](assets/cast/LICENSE) of the earlier scene and the
[spell palettes](assets/SPELLS-LICENSE.txt) carried over from it have MIT notices.
See the [notice](assets/NOTICE.md) and
[photograph credits](PHOTO-CREDITS.md) for artwork and likeness terms.

## Credits

Built by [Magrathean UK](https://magrathean.uk) with surfaces and plants from
[Poly Haven](https://polyhaven.com/) and mesh compression from
[meshoptimizer](https://github.com/zeux/meshoptimizer). See the [full credits](CREDITS.md).
