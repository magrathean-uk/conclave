#!/bin/sh
# Make the files of a release from a clean checkout of its tag. It uploads nothing.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p 'JSON.parse(fs.readFileSync("package.json")).version')
name=The-Conclave-$version
if [ -n "$(git status --porcelain)" ]; then
  echo 'The checkout has local changes. Use a clean one.' >&2
  exit 1
fi
if ! git tag --points-at HEAD | grep -qxF "v$version"; then
  echo "Check out the tag v$version first. The files must match it." >&2
  exit 1
fi
npm run build
out=dist/release
rm -rf "$out"
mkdir -p "$out"
cp dist/index.html "$out/$name.html"
(cd dist/site && zip -qrX "../release/$name-site.zip" index.html assets)
git archive --format=zip --prefix="$name/" -o "$out/$name-source.zip" HEAD
(cd "$out" && shasum -a 256 "$name.html" "$name-site.zip" "$name-source.zip" > SHA256SUMS)
echo "Release files in $out:"
cat "$out/SHA256SUMS"
