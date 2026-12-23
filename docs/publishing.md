# Publishing, going back and releases

Publishing changes the page for visitors at once. It needs the owner's approval each
time. None of the commands here runs by itself, and no script uploads anything.

The host and its folder are not written down in this repository. Set both in the
terminal before you start. The commands need SSH access to the host and `rsync` on
both sides.

```sh
export CONCLAVE_HOST='SSH name of the media host'
export CONCLAVE_DIR='folder on that host that holds index.html'
```

The host must send the [headers listed for the website](build-and-capture.md#host-the-website).

## Publish

1. Take a clean checkout of the tag, build it and run both checks. The WebKit check
   needs [Playwright WebKit](checks.md).

   ```sh
   git fetch --tags
   git switch --detach vX.Y.Z
   git status --short
   npm ci
   npm run build
   npm run test:site
   npm run test:hosted
   ```

   Replace `vX.Y.Z` with the tag you want to publish. `git status` must print nothing.

2. Copy the new assets. The names come from the content, so nothing that visitors use
   now is replaced.

   ```sh
   rsync -rtc dist/site/assets/ "$CONCLAVE_HOST:$CONCLAVE_DIR/assets/"
   ```

3. Compare the copies. This must print nothing.

   ```sh
   rsync -rcni dist/site/assets/ "$CONCLAVE_HOST:$CONCLAVE_DIR/assets/"
   ```

4. Copy the new page beside the old one, keep the old one and switch last. The rename
   replaces the page in one step, so a visitor gets either the old or the new one. If
   the page is already the new one, nothing happens and the kept page stays.

   ```sh
   rsync -tc dist/site/index.html "$CONCLAVE_HOST:$CONCLAVE_DIR/index.html.new"
   ssh "$CONCLAVE_HOST" "cd '$CONCLAVE_DIR' && test -f index.html.new && ! cmp -s index.html.new index.html && cp -p index.html index.html.previous && mv index.html.new index.html"
   ```

5. Check the live page, then open it in Chrome and Safari.

   ```sh
   npm run check:live
   ```

The check only reads. It compares the page's policy, version and build digest with the
checkout and downloads every asset to compare it with its name. It ends with an error if
any of these differ. Server headers that differ from the guide are listed, but do not
count as an error. Pass another address after `--` to check a different copy, for example
`npm run check:live -- http://127.0.0.1:8000/`.

Leave the assets of earlier editions on the host. Pages that are still open need them,
and so does the way back.

## Go back

One command restores the previous page. Its assets are still there.

```sh
ssh "$CONCLAVE_HOST" "cd '$CONCLAVE_DIR' && cp -p index.html.previous index.html.new && mv index.html.new index.html"
```

To check it, switch to the tag of that edition, then run `npm ci` and
`npm run check:live`. Tags up to `v2.2.1` do not have this check, so open the page in
Chrome and Safari instead. For an edition older than the previous one, publish its tag
again from step 1.

## Make the files of a release

A release needs its own approval. In a clean checkout of the tag:

```sh
npm ci
npm run release
```

The [release script](../tools/release.sh) stops if the checkout has local changes or if
the current commit does not carry the tag of the version in `package.json`. It builds and
writes these files to `dist/release/`:

| File | Contents |
| --- | --- |
| `The-Conclave-<version>.html` | The standalone player |
| `The-Conclave-<version>-site.zip` | The contents of `dist/site/`, the same files that step 2 and step 4 publish |
| `The-Conclave-<version>-source.zip` | The files tracked at the tag, with the private references |
| `SHA256SUMS` | Checksums of the three files |

Check them with `(cd dist/release && shasum -a 256 -c SHA256SUMS)`. Attach them to the
release by hand. The source ZIP does not repeat the original cast archive and the
comparison players. They stay with the
[2.2.1 release](artwork.md#recover-the-original-models).
